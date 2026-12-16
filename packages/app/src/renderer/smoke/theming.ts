/** Smoke checks: theming: icons, palettes, snippets, themes and density. */
import { type App, MarkdownView } from '@fen/api';
import { type CheckFn, sleep } from './harness';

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
	await check('palettes: 18 built in, switching applies', async () => {
		if (app.customCss.getPalettes().length !== 18) return `${app.customCss.getPalettes().length} palettes`;
		await app.setConfig('theme', 'dark');
		await app.setConfig('darkPalette', 'dracula');
		const bg = cssVar('--fen-bg');
		const primary = cssVar('--background-primary');
		await app.setConfig('darkPalette', 'crisp-dark');
		return (bg === '#282a36' && primary === '#282a36') || `${bg} ${primary}`;
	});
	await check('light mode uses the light palette', async () => {
		await app.setConfig('theme', 'light');
		await app.setConfig('lightPalette', 'solarized-light');
		const ok = document.body.hasClass('theme-light') && cssVar('--fen-bg') === '#fdf6e3';
		await app.setConfig('lightPalette', 'crisp-light');
		await app.setConfig('theme', 'dark');
		return ok || cssVar('--fen-bg');
	});
	await check('accent colour override', async () => {
		await app.setConfig('accentColor', '#ff8800');
		const ok = cssVar('--fen-blue') === '#ff8800' && cssVar('--interactive-accent') === '#ff8800';
		await app.setConfig('accentColor', '');
		return ok || `${cssVar('--fen-blue')} ${cssVar('--interactive-accent')}`;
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
	await check("the question whether to trust a trove's plugins is drawn without the trove's own CSS", async () => {
		const css = app.customCss;
		const problems: string[] = [];
		await vault.adapter.write(`${css.snippetsFolder}/hide-buttons.css`, '.modal-button-container { display: none !important; }');
		await css.load();
		await css.setSnippetEnabled('hide-buttons', true);
		const style = () => document.querySelector('style[data-snippet="hide-buttons"]');
		if (!style()) problems.push('the snippet did not load to begin with');
		app.plugins.waitingForTrust = ['not-a-real-plugin'];
		const modal = app.plugins.askToTrust();
		await sleep(30);
		const row = modal.contentEl.querySelector<HTMLElement>('.modal-button-container');
		if (style()) problems.push("the trove's snippet stayed on while the question was open");
		if (!row || getComputedStyle(row).display === 'none') problems.push('the buttons were hidden');
		if (document.activeElement?.textContent !== 'Keep them off') problems.push(`focus was on ${document.activeElement?.textContent}`);
		modal.close();
		app.plugins.waitingForTrust = [];
		await sleep(30);
		if (!style()) problems.push('the snippet did not come back after the question closed');
		await css.setSnippetEnabled('hide-buttons', false);
		await vault.adapter.remove(`${css.snippetsFolder}/hide-buttons.css`);
		return problems.length === 0 || problems.join('; ');
	});
	await check('CSS theme from a starter template', async () => {
		const css = app.customCss;
		const name = await css.createThemeTemplate();
		await vault.adapter.write(`${css.themesFolder}/${name}/theme.css`, 'body.theme-dark { --fen-bg: #010203; }');
		await css.load();
		await css.setTheme(name);
		const ok = cssVar('--fen-bg') === '#010203';
		await css.setTheme('');
		return ok || cssVar('--fen-bg');
	});
	await check('headings: the default palettes colour each level; Coloured headings off puts them in the text colour', async () => {
		const was = app.config.colouredHeadings;
		const h = (n: number) => cssVar(`--h${n}-color`);
		const fg = cssVar('--fen-fg');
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
		return (hasCompact && compactPad === '4px' && hasSpacious && spaciousPad === '12px')
			|| `compact=${compactPad}(${hasCompact}) spacious=${spaciousPad}(${hasSpacious})`;
	});
}
