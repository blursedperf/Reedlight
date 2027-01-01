/** Smoke checks: theming: icons, palettes, snippets, themes and density. */
import { type App, MarkdownView } from '@ragstone/api';
import { noteToPrintHtml } from '../export-pdf';
import { type CheckFn, sleep, until } from './harness';
import { faintEdges, offCentre, unreadable } from './looks';

/** Theming: icons, palettes, snippets, themes and density. */
export async function themingChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace } = app;
	// Theming.
	const cssVar = (name: string) => getComputedStyle(document.body).getPropertyValue(name).trim();
	await check('trove is the vault', () => app.trove === app.vault);
	await check('icons drawn from Phosphor by default', () => {
		const svg = document.querySelector('.workspace-tab-header .svg-icon');
		return svg?.getAttribute('viewBox') === '0 0 256 256' || `${svg?.getAttribute('class')} ${svg?.getAttribute('viewBox')}`;
	});
	await check('icon set switch redraws icons on screen', async () => {
		await app.setConfig('iconSet', 'lucide');
		const lucide = document.querySelector('.workspace-tab-header .svg-icon')?.getAttribute('viewBox');
		await app.setConfig('iconWeight', 'bold');
		await app.setConfig('iconSet', 'phosphor');
		const back = document.querySelector('.workspace-tab-header .svg-icon')?.getAttribute('viewBox');
		await app.setConfig('iconWeight', 'regular');
		return (lucide === '0 0 24 24' && back === '0 0 256 256') || `${lucide} / ${back}`;
	});
	await check('palettes: 23 built in, switching applies and Accent Tint shades chrome from accent', async () => {
		if (app.customCss.getPalettes().length !== 23) return `${app.customCss.getPalettes().length} palettes`;
		await app.setConfig('theme', 'dark');
		await app.setConfig('darkPalette', 'dracula');
		const bg = cssVar('--rs-bg');
		const primary = cssVar('--background-primary');
		await app.setConfig('darkPalette', 'accent-tint-dark');
		await app.setConfig('accentColor', '#e11d48');
		const roseChrome = cssVar('--rs-chrome');
		await app.setConfig('accentColor', '#10b981');
		const emeraldChrome = cssVar('--rs-chrome');
		await app.setConfig('accentColor', '');
		await app.setConfig('darkPalette', 'focus-dark');
		return (bg === '#282a36' && primary === '#282a36' && roseChrome !== emeraldChrome) || `${bg} ${primary} ${roseChrome}/${emeraldChrome}`;
	});
	await check('Settings shows every colour of a palette in its swatches, and its accent in the colour picker', async () => {
		app.setting.open();
		app.setting.openTabById('appearance');
		await until(() => !!document.querySelector('.palette-chip'), 3000);
		const empty = [...document.querySelectorAll<HTMLElement>('.palette-chip')].filter((x) => !x.style.background || x.style.background === 'transparent').map((x) => x.title);
		const picked = document.querySelector<HTMLInputElement>('.modal.mod-settings input[type="color"]')?.value;
		app.setting.close();
		const accent = app.customCss.getPalette('focus-dark')!.vars['rs-accent'];
		return (!empty.length && picked === accent) || `empty: ${empty.join(', ')}; the picker shows ${picked}, not ${accent}`;
	});
	await check('light mode uses the light palette', async () => {
		await app.setConfig('theme', 'light');
		await app.setConfig('lightPalette', 'solarized-light');
		const ok = document.body.hasClass('theme-light') && cssVar('--rs-bg') === '#fdf6e3';
		await app.setConfig('lightPalette', 'focus-light');
		await app.setConfig('theme', 'dark');
		return ok || cssVar('--rs-bg');
	});
	await check('what is pointed at in the Jetty and dialogs is readable: in light mode, light in dark mode, and on a palette\'s own', async () => {
		// Chromium writes colours as rgb(…), rgba(…) or, mixed, color(srgb r g b).
		const rgb = (c: string): number[] => {
			const srgb = /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/.exec(c);
			if (srgb) return srgb.slice(1, 4).map((v) => Number(v) * 255);
			return (/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(c) ?? []).slice(1, 4).map(Number);
		};
		const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
		const problems: string[] = [];
		const was = app.config.darkPalette;
		for (const [theme, chromeColoursDark, darkPalette] of [['light', 'theme', was], ['dark', 'light', was], ['dark', 'theme', 'reeds-night']] as const) for (const cls of ['modal', 'jetty']) {
			await app.setConfig('theme', theme);
			await app.setConfig('chromeColoursDark', chromeColoursDark);
			await app.setConfig('darkPalette', darkPalette);
			const host = document.body.createDiv({ cls });
			const probe = host.createDiv();
			probe.style.background = 'var(--rs-chrome-hover)';
			probe.style.color = 'var(--text-normal)';
			const { backgroundColor: back, color: text } = getComputedStyle(probe);
			const [bg, fg] = [rgb(back), rgb(text)];
			host.remove();
			if (bg.length !== 3 || fg.length !== 3) { problems.push(`${theme}, ${chromeColoursDark}, ${cls}: unread colours ${back} / ${text}`); continue; }
			const [hi, lo] = [lum(bg), lum(fg)].sort((a, b) => b - a) as [number, number];
			const ratio = (hi + 0.05) / (lo + 0.05);
			if (ratio < 4.5) problems.push(`${theme}, ${chromeColoursDark}, ${cls}: text on a pointed-at control is ${ratio.toFixed(1)}:1 (${text} on ${back})`);
		}
		await app.setConfig('chromeColoursDark', 'theme');
		await app.setConfig('darkPalette', was);
		return problems.length ? problems.join('; ') : true;
	});
	await check('Jetty and popups: light in light mode and dark in dark mode, where they can be light too', async () => {
		const surface = () => { const m = document.body.createDiv({ cls: 'modal' }); const bg = getComputedStyle(m).getPropertyValue('--rs-bg').trim(); m.remove(); return bg; };
		const seen: string[] = [];
		await app.setConfig('theme', 'light');
		seen.push(surface());
		await app.setConfig('theme', 'dark');
		seen.push(surface());
		await app.setConfig('chromeColoursDark', 'light');
		seen.push(surface());
		await app.setConfig('chromeColoursDark', 'theme');
		return seen.join(' ') === '#fdfcfa #151817 #fdfcfa' || seen.join(' ');
	});
	await check('Style: Focus and Air change the shapes and keep the palette you chose; their own palettes change with them', async () => {
		const problems: string[] = [];
		const choose = async (style: string) => {
			app.setting.open();
			app.setting.openTabById('appearance');
			const select = [...document.querySelectorAll<HTMLElement>('.mod-settings .setting-item')].find((s) => s.querySelector('.setting-item-name')?.textContent === 'Style')?.querySelector('select');
			if (!select) { problems.push('no Style setting'); return; }
			select.value = style;
			select.dispatchEvent(new Event('change', { bubbles: true }));
			await until(() => document.body.hasClass(`style-${style}`) && app.config.lightPalette !== (style === 'air' ? 'focus-light' : 'air-light'), 2000);
			app.setting.close();
		};
		await app.setConfig('darkPalette', 'dracula');
		await choose('air');
		if (app.config.darkPalette !== 'dracula' || app.config.lightPalette !== 'air-light') problems.push(`Air: ${app.config.darkPalette}, ${app.config.lightPalette}`);
		if (cssVar('--rs-bg') !== '#282a36' || document.body.hasClass('style-focus')) problems.push('Air does not show the palette chosen');
		await choose('focus');
		if (app.config.darkPalette !== 'dracula' || app.config.lightPalette !== 'focus-light') problems.push(`Focus: ${app.config.darkPalette}, ${app.config.lightPalette}`);
		await app.setConfig('darkPalette', 'focus-dark');
		return problems.length === 0 || problems.join('; ');
	});
	await check('Style: words and icons are readable, in the middle of their controls, and every control has an edge, in both styles and any palette', async () => {
		const problems = new Set<string>();
		const scan = (label: string, roots: string) => { for (const p of [...unreadable(roots), ...offCentre(roots), ...faintEdges(roots, 1.2)]) problems.add(`${label}: ${p}`); };
		const jetty = (app as unknown as { jettyUI: { open(o?: { query?: string }): number; close(hide?: boolean): void } }).jettyUI;
		const looks = [['focus', 'light', 'focus-light'], ['focus', 'dark', 'focus-dark'], ['air', 'light', 'air-light'], ['air', 'dark', 'air-dark'], ['air', 'light', 'focus-light'], ['focus', 'light', 'nord-light'], ['focus', 'dark', 'dracula'], ['focus', 'dark', 'contrast-dark'], ['air', 'light', 'contrast-light']] as const;
		for (const [style, mode, palette] of looks) {
			await app.setConfig('style', style);
			await app.setConfig(mode === 'light' ? 'lightPalette' : 'darkPalette', palette);
			await app.setConfig('theme', mode);
			const label = `${style}, ${palette}`;
			jetty.open({ query: 'note' });
			await until(() => !!document.querySelector('.jetty-option.is-selected'), 3000);
			await sleep(200);
			scan(label, '.jetty-handle, .workspace-tab-header-container, .status-bar, .jetty');
			jetty.close(true);
			app.setting.open();
			app.setting.openTabById('appearance');
			await sleep(200);
			scan(label, '.modal.mod-settings');
			app.setting.close();
		}
		await app.setConfig('style', 'focus');
		await app.setConfig('lightPalette', 'focus-light');
		await app.setConfig('darkPalette', 'focus-dark');
		await app.setConfig('theme', 'dark');
		return problems.size === 0 || [...problems].slice(0, 14).join('; ');
	});
	await check('highlights: keyboard row keeps its fill while mouse hover stays quiet and yields to keys', async () => {
		// In the Jetty: a window without the keyboard matches no :focus, and its rows are marked by a class.
		const jetty = (app as unknown as { jettyUI: { open(o?: { query?: string }): number; close(hide?: boolean): void } }).jettyUI;
		jetty.open({ query: 'note' });
		await until(() => document.querySelectorAll('.jetty-option').length > 2 && !!document.querySelector('.jetty-option.is-selected'), 3000);
		const input = document.querySelector<HTMLInputElement>('.jetty-input')!;
		const key = (k: string) => input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
		const current = () => document.querySelector<HTMLElement>('.jetty-option.is-selected')!;
		const other = () => [...document.querySelectorAll<HTMLElement>('.jetty-option:not(.is-selected)')].at(-1)!;
		const back = (el: HTMLElement) => getComputedStyle(el).backgroundColor;
		const move = (el: HTMLElement, movementX: number) => el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', movementX }));
		const problems: string[] = [];
		key('ArrowDown');
		await sleep(250);
		const led = back(current());
		if (!document.body.hasClass('keys-lead')) problems.push('a key does not set keys-lead');
		if (led === 'rgba(0, 0, 0, 0)') problems.push('the keyboard\'s row is not highlighted');
		move(other(), 0);
		if (!document.body.hasClass('keys-lead')) problems.push('a mouse lying still clears keys-lead');
		move(other(), 3);
		await sleep(250);
		if (document.body.hasClass('keys-lead')) problems.push('moving the mouse does not clear keys-lead');
		if (back(current()) !== led) problems.push('moving the mouse strips the keyboard row\'s fill');
		jetty.close(true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('accent colour override', async () => {
		await app.setConfig('accentColor', '#ff8800');
		const ok = cssVar('--rs-accent') === '#ff8800' && cssVar('--interactive-accent') === '#ff8800';
		// On the bars too, which have colours of their own in the default palettes.
		const bar = getComputedStyle(document.querySelector('.status-bar')!).getPropertyValue('--rs-accent').trim();
		await app.setConfig('accentColor', '');
		if (bar !== '#ff8800') return `on the bars: ${bar}`;
		return ok || `${cssVar('--rs-accent')} ${cssVar('--interactive-accent')}`;
	});
	await check('CSS snippet applies; one that loads from the web is refused', async () => {
		const css = app.customCss;
		await vault.adapter.write(`${css.snippetsFolder}/wide.css`, 'body { --smoke-snippet: 1; }');
		await vault.adapter.write(`${css.snippetsFolder}/remote.css`, 'body { background: url(https://example.com/x.png); }');
		await css.load();
		await css.setSnippetEnabled('wide', true);
		await css.setSnippetEnabled('remote', true);
		const applied = cssVar('--smoke-snippet') === '1';
		const refused = css.refusal('snippet', 'remote')?.join(', ') ?? 'not refused';
		const loaded = !!document.querySelector('style[data-snippet="remote"]');
		await css.setSnippetEnabled('wide', false);
		await css.setSnippetEnabled('remote', false);
		return (applied && !loaded && refused.includes('url(https')) || `applied=${applied} loaded=${loaded} refused=${refused}`;
	});
	await check('CSS theme from a starter template', async () => {
		const css = app.customCss;
		const name = await css.createThemeTemplate();
		await vault.adapter.write(`${css.themesFolder}/${name}/theme.css`, 'body.theme-dark { --rs-bg: #010203; --rs-chrome: #040506; }');
		await css.load();
		await css.setTheme(name);
		const ok = cssVar('--rs-bg') === '#010203';
		const bar = getComputedStyle(document.querySelector('.status-bar')!).backgroundColor;
		await css.setTheme('');
		if (bar !== 'rgb(4, 5, 6)') return `the theme's bars: ${bar}`;
		return ok || cssVar('--rs-bg');
	});
	await check('headings: the default palettes colour each level; Coloured headings off puts them in the text colour', async () => {
		const was = app.config.colouredHeadings;
		const h = (n: number) => cssVar(`--h${n}-color`);
		const fg = cssVar('--rs-fg');
		const problems: string[] = [];
		await app.setConfig('colouredHeadings', true);
		const on = [1, 2, 3, 4, 5, 6].map(h);
		if (new Set(on).size !== 6) problems.push(`on, not all different: ${on.join(' ')}`);
		if (on.includes(fg)) problems.push(`on, one is the text colour: ${on.join(' ')}`);
		await app.setConfig('colouredHeadings', false);
		const off = [1, 2, 3, 4, 5, 6].map(h);
		if (off.some((c) => c !== fg)) problems.push(`off: ${off.join(' ')} (text ${fg})`);
		await app.setConfig('colouredHeadings', was ?? true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('Depth: raised gives buttons, fields and keys a shadow, flat takes it away, in the note and in popups', async () => {
		const was = app.config.depth;
		const problems: string[] = [];
		const page = document.body.createDiv();
		const popup = document.body.createDiv({ cls: 'modal' });
		const parts = [page, popup].flatMap((at) => [at.createEl('button', { text: 'x' }), at.createEl('input', { type: 'text' }), at.createSpan({ cls: 'keycap', text: 'K' })]);
		// Buttons and fields fade from one shadow to the next: measured without that.
		for (const el of parts) el.style.transition = 'none';
		const [chromeWas, themeWas] = [app.config.chromeColoursDark, app.config.theme];
		await app.setConfig('theme', 'dark');
		for (const chrome of ['theme', 'light'] as const) {
			await app.setConfig('chromeColoursDark', chrome);
			for (const depth of ['raised', 'flat'] as const) {
				await app.setConfig('depth', depth);
				for (const el of parts) {
					const shadow = getComputedStyle(el).boxShadow;
					if ((shadow === 'none') !== (depth === 'flat')) problems.push(`${depth}, ${chrome}: ${el.parentElement === popup ? 'popup' : 'page'} ${el.tagName.toLowerCase()} has ${shadow}`);
				}
				if (getComputedStyle(popup).getPropertyValue('--rs-shadow').trim() === '') problems.push(`${depth}, ${chrome}: popups have no shadow of their own`);
				if ([page, popup].some((at) => /^(none)?$/.test(getComputedStyle(at).getPropertyValue('--rs-shadow-card').trim()))) problems.push(`${depth}, ${chrome}: boxes have no shadow`);
			}
		}
		page.remove();
		popup.remove();
		await app.setConfig('chromeColoursDark', chromeWas);
		await app.setConfig('theme', themeWas);
		await app.setConfig('depth', was ?? 'flat');
		return problems.length === 0 || problems.join('; ');
	});
	await check('density changes spacing', async () => {
		// The density this screen uses (a touch screen has its own); put back as it was.
		const key = app.densityKey();
		const was = app.config[key];
		await app.setConfig(key, 'compact');
		const compact = cssVar('--row-h');
		await app.setConfig(key, was ?? (key === 'density' ? 'comfortable' : undefined));
		return compact === '22px' || compact;
	});
	await check('table handles: a dragged row lands where the line shows, Esc cancels, the handles are grips', async () => {
		const problems: string[] = [];
		const note = await vault.create('Table handles.md', '| Name | N |\n| --- | --- |\n| A | 1 |\n| B | 2 |\n| C | 3 |\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		await sleep(200);
		const view = leaf.view as MarkdownView;
		const wrap = view.contentEl.querySelector<HTMLElement>('.cm-table-widget');
		const cell = (r: number, c: number) => wrap?.querySelector<HTMLElement>(`[data-row="${r}"][data-col="${c}"]`);
		const order = () => view.editor.getValue().split('\n').slice(2, 5).map((l) => l.split('|')[1]!.trim()).join('');
		const mouse = (el: EventTarget, type: string, x: number, y: number) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1 }));
		/** Drag row `from`'s handle to the vertical middle between rows (or past the last), at `y`. */
		const dragRow = async (from: number, y: number) => {
			const c = cell(from, 0)!;
			c.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			const h = wrap!.querySelector<HTMLElement>('.cm-table-row-handle')!;
			const hr = h.getBoundingClientRect();
			mouse(h, 'mousedown', hr.left + 4, hr.top + 4);
			mouse(document, 'mousemove', hr.left + 4, hr.top + 20);
			mouse(document, 'mousemove', hr.left + 4, y);
			const line = wrap!.querySelector('.cm-table-drop-line.is-visible');
			const dimmed = wrap!.querySelectorAll('.is-moving').length;
			mouse(document, 'mouseup', hr.left + 4, y);
			await sleep(150);
			return { line: !!line, dimmed };
		};
		if (!wrap) problems.push('no table');
		else {
			const handleIcon = !!wrap.querySelector('.cm-table-row-handle svg.icon-grip-vertical') && !!wrap.querySelector('.cm-table-col-handle svg.icon-grip-horizontal');
			if (!handleIcon) problems.push('handles are not grip icons');
			// The row handle sits centred on the table's left border, placed without a transform (a held button's
			// shrink would otherwise replace it and drop the handle into the cell), and stays there while dragging.
			cell(0, 0)!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			const rh = wrap.querySelector<HTMLElement>('.cm-table-row-handle')!;
			const tableLeft = wrap.querySelector('table')!.getBoundingClientRect().left;
			const r0 = rh.getBoundingClientRect();
			if (Math.abs((r0.left + r0.right) / 2 - tableLeft) > 1.5) problems.push(`row handle not on the border: centre ${((r0.left + r0.right) / 2).toFixed(1)}, border ${tableLeft.toFixed(1)}`);
			if (getComputedStyle(rh).transform !== 'none') problems.push(`row handle placed by a transform (${getComputedStyle(rh).transform})`);
			mouse(rh, 'mousedown', r0.left + 4, r0.top + 4);
			mouse(document, 'mousemove', r0.left + 4, r0.top + 30);
			const r1 = rh.getBoundingClientRect();
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
			mouse(document, 'mouseup', r0.left + 4, r0.top + 30);
			if (Math.abs(r1.left - r0.left) > 0.5 || Math.abs(r1.top - r0.top) > 0.5) problems.push('the row handle moved when the drag began');
			// A down to the gap between B and C: A lands there (B A C), not below C.
			const bc = (cell(1, 0)!.getBoundingClientRect().bottom + 2);
			const first = await dragRow(0, bc);
			if (order() !== 'BAC') problems.push(`after dragging A between B and C: ${order()}`);
			if (!first.line) problems.push('no drop line');
			if (first.dimmed < 2) problems.push('the moving row is not dimmed');
			// Esc cancels: nothing moves.
			const wrap2 = view.contentEl.querySelector<HTMLElement>('.cm-table-widget')!;
			const last = wrap2.querySelector<HTMLElement>('tbody tr:last-child')!.getBoundingClientRect().bottom + 4;
			const before = order();
			const c0 = wrap2.querySelector<HTMLElement>('[data-row="0"][data-col="0"]')!;
			c0.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			const h = wrap2.querySelector<HTMLElement>('.cm-table-row-handle')!;
			const hr = h.getBoundingClientRect();
			mouse(h, 'mousedown', hr.left + 4, hr.top + 4);
			mouse(document, 'mousemove', hr.left + 4, hr.top + 20);
			mouse(document, 'mousemove', hr.left + 4, last);
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
			mouse(document, 'mouseup', hr.left + 4, last);
			await sleep(150);
			if (order() !== before) problems.push(`Esc did not cancel: ${before} → ${order()}`);
			if (document.body.classList.contains('is-dragging-table-part')) problems.push('still dragging after Esc');
		}
		leaf.detach();
		await sleep(80);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('table density adjusts table cell spacing', async () => {
		const was = app.config.tableDensity ?? 'compact';
		await app.setConfig('tableDensity', 'compact');
		const compactPad = cssVar('--table-pad-y');
		const hasCompact = document.body.classList.contains('table-density-compact');
		await app.setConfig('tableDensity', 'spacious');
		const spaciousPad = cssVar('--table-pad-y');
		const hasSpacious = document.body.classList.contains('table-density-spacious');
		await app.setConfig('tableDensity', was);
		return (hasCompact && compactPad === '6px' && hasSpacious && spaciousPad === '14px')
			|| `compact=${compactPad}(${hasCompact}) spacious=${spaciousPad}(${hasSpacious})`;
	});

	await check("tooltips: an icon button shows Ragstone's own, in the Jetty's colours, with its key; never the system's", async () => {
		const point = (el: Element) => el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
		const gear = document.querySelector<HTMLElement>('.status-bar-item.mod-settings');
		if (!gear) return 'no settings gear';
		point(gear);
		await sleep(650);
		const tip = document.querySelector<HTMLElement>('.tooltip');
		const text = tip?.querySelector('.tooltip-text')?.textContent;
		const key = tip?.querySelector('.keycap')?.textContent;
		const titled = !!gear.getAttribute('title');
		// A title set the old way is taken over the first time the pointer comes to it.
		const back = document.querySelector<HTMLElement>('.view-header .view-action');
		back?.setAttribute('title', 'Back');
		if (back) point(back);
		await sleep(650);
		const second = document.querySelector('.tooltip .tooltip-text')?.textContent;
		const backTitled = back?.hasAttribute('title');
		document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		const gone = !document.querySelector('.tooltip');
		return (text === 'Settings' && !!key && !titled && second === 'Back' && !backTitled && gone)
			|| `text=${text} key=${key} titled=${titled} second=${second} backTitled=${backTitled} gone=${gone}`;
	});

	await check('tooltips: a plank tab that shows its name has none; one with its icon alone, or its name cut short, does', async () => {
		const jetty = (app as unknown as { jettyUI?: { open(o?: object): void; close(restore?: boolean): void } }).jettyUI;
		jetty?.open({ plank: 'core:trove' });
		await sleep(300);
		const tab = document.querySelector<HTMLElement>('.jetty-tab:not(.is-active)'), name = tab?.querySelector<HTMLElement>('.jetty-tab-title');
		if (!tab || !name) { jetty?.close(true); return 'no plank tab'; }
		const said = async () => {
			document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
			tab.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
			await sleep(650);
			return document.querySelector('.tooltip .tooltip-text')?.textContent ?? '';
		};
		const problems: string[] = [];
		if (name.offsetWidth) {
			const whole = await said();
			if (whole) problems.push(`"${whole}" on a tab that says so`);
			if (tab.hasAttribute('title')) problems.push('the system\'s own would show');
			name.setAttribute('style', 'flex: none; width: 12px; overflow: hidden; white-space: nowrap');
			if (await said() !== name.textContent) problems.push('none on a name cut short');
		}
		name.setAttribute('style', 'display: none');
		if (await said() !== name.textContent) problems.push('none on an icon alone');
		name.removeAttribute('style');
		document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		jetty?.close(true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('small things line up: status bar icons with their words, About last in Settings; exported properties are side by side', async () => {
		const problems: string[] = [];
		const middle = (el: Element) => { const r = el.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
		for (const item of document.querySelectorAll<HTMLElement>('.status-bar-item')) {
			for (const icon of item.querySelectorAll('.svg-icon')) if (icon.getBoundingClientRect().height && Math.abs(middle(icon) - middle(item)) > 1) problems.push(`the icon by "${item.textContent}" is ${(middle(icon) - middle(item)).toFixed(1)}px off`);
		}
		const pages = (app.setting as unknown as { coreTabs: { id: string }[] }).coreTabs;
		if (pages.at(-1)?.id !== 'about') problems.push(`Settings ends with ${pages.at(-1)?.id}`);
		const file = await vault.create('Lines up.md', '---\ntopics: [duty, breach]\ncourse: Torts\n---\nText.\n');
		const page = new DOMParser().parseFromString(await noteToPrintHtml(app, file), 'text/html');
		const host = document.body.createDiv();
		const root = host.attachShadow({ mode: 'open' });
		root.append(...page.querySelectorAll('style'), page.querySelector('article')!);
		const key = root.querySelector('.metadata-property-key')!.getBoundingClientRect();
		const value = root.querySelector('.metadata-property-value')!.getBoundingClientRect();
		if (Math.abs(key.top - value.top) > 2 || value.left <= key.right) problems.push('an exported property\'s value is not beside its name');
		if (!getComputedStyle(root.querySelector('.metadata-chip')!, '::after').content.includes(',')) problems.push('an exported list runs together');
		host.remove();
		await vault.delete(file);
		return problems.length === 0 || problems.join('; ');
	});
}
