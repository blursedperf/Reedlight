/**
 * Every palette in both styles (npm run looks): three screens of each, and what can be measured on them: words and icons
 * too faint for what is behind them, words out of the middle of their control, edges too faint to see.
 */
import { type App, Menu, Notice } from '@ragstone/api';
import { enableSuitePlugins, sleep, until } from './harness';

let pen: CanvasRenderingContext2D | null = null;
/** Any CSS colour, as red, green, blue and opacity (0 to 255). */
export function rgba(colour: string): number[] {
	pen ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
	pen.clearRect(0, 0, 1, 1);
	pen.fillStyle = colour;
	pen.fillRect(0, 0, 1, 1);
	return [...pen.getImageData(0, 0, 1, 1).data];
}
const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i]! * (top[3]! / 255) + under[i]! * (1 - top[3]! / 255));
const luminance = (c: number[]) => {
	const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
	return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: number[], b: number[]) => {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
	return (hi + 0.05) / (lo + 0.05);
};

/** The colour behind an element: its ancestors', and what is drawn beside its words (the shown tab's frame, a title bar). */
function behind(el: Element | null): number[] {
	const layers: number[][] = [];
	for (let at = el; at; at = at.parentElement) {
		const frame = at.matches('.modal-close-button') ? at.parentElement!.querySelector('.settings-titlebar') : at.querySelector(':scope > .tab-frame');
		for (const e of frame && getComputedStyle(frame).display !== 'none' ? [frame, at] : [at]) layers.push(rgba(getComputedStyle(e).backgroundColor));
	}
	return layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255]);
}
const shows = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
const called = (el: Element) => `${el.getAttribute('class') || el.tagName.toLowerCase()} “${(el.textContent ?? '').trim().slice(0, 20)}”`;

/** Words under 4.5:1 and icons under 3:1 against what is behind them, in these parts of the window. */
export function unreadable(roots: string): string[] {
	const found = new Set<string>();
	for (const root of document.querySelectorAll(roots)) for (const el of root.querySelectorAll<HTMLElement>('*')) {
		const icon = el.matches('.svg-icon');
		if (!icon && ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
		if (!shows(el) || el.closest('.is-disabled, [disabled], .color-picker, .tab-frame')) continue;
		const back = behind(el);
		const r = ratio(back, over(rgba(getComputedStyle(el).color), back));
		if (r < (icon ? 3 : 4.5)) found.add(`${icon ? `icon in ${called(el.parentElement!)}` : called(el)} ${r.toFixed(1)}`);
	}
	return [...found];
}

/** Tabs, buttons and drop-downs whose words or icon are more than a pixel from the middle of the shape they are in. */
export function offCentre(roots: string): string[] {
	const found = new Set<string>();
	for (const root of document.querySelectorAll(roots)) {
		for (const el of root.querySelectorAll<HTMLElement>('.workspace-tab-header, .jetty-tab, .jetty-pinned-tab, .toolbar-button, .segment, .status-bar-item, .jetty-handle-button, .jetty-option, .menu-item, .vertical-tab-nav-item')) {
			if (!shows(el)) continue;
			const frame = el.querySelector(':scope > .tab-frame');
			const pill = el.matches('.workspace-tab-header, .jetty-tab, .jetty-pinned-tab') && !(frame && shows(frame)) ? getComputedStyle(el, '::after') : null;
			const own = el.getBoundingClientRect();
			const box = frame && shows(frame) ? frame.getBoundingClientRect() : own;
			const edge = parseFloat(getComputedStyle(el).borderTopWidth) || 0;
			const middle = pill ? (own.top + edge + parseFloat(pill.top) + own.bottom - (parseFloat(getComputedStyle(el).borderBottomWidth) || 0) - parseFloat(pill.bottom)) / 2 : (box.top + box.bottom) / 2;
			for (const part of el.querySelectorAll('.tab-title, .workspace-tab-header-inner-title, .jetty-tab-title, .toolbar-button-label, .jetty-option-title, .menu-item-title, .svg-icon')) {
				if (!shows(part) || part.closest('.jetty-option.mod-tree, .mod-two-line, .tab-frame')) continue;
				const r = part.getBoundingClientRect();
				const off = (r.top + r.bottom) / 2 - middle;
				if (r.height && Math.abs(off) > 1) found.add(`${called(el)}: ${part.classList[0]} ${off > 0 ? 'low' : 'high'} by ${Math.abs(off).toFixed(1)}`);
			}
		}
	}
	// Along a bar, everything on one line: the shown tab's middle, or the bar's.
	for (const root of document.querySelectorAll(roots)) for (const bar of root.querySelectorAll<HTMLElement>('.workspace-tab-header-container:not(:has(.is-column)), .jetty-tabs:not(.is-column), .jetty-pinned-head, .status-bar, .view-toolbar, .view-header, .jetty-head, .jetty-handle, .settings-titlebar')) {
		if (!shows(bar)) continue;
		const style = getComputedStyle(bar);
		const own = bar.getBoundingClientRect();
		const lead = bar.querySelector('.is-active .tab-title, .is-active .workspace-tab-header-inner-title, .is-active .jetty-tab-title')?.getBoundingClientRect();
		const middle = lead ? (lead.top + lead.bottom) / 2 : (own.top + parseFloat(style.borderTopWidth) + own.bottom - parseFloat(style.borderBottomWidth)) / 2;
		for (const part of bar.querySelectorAll('.svg-icon, .status-bar-badge, .keycap, input, .toolbar-text, .view-header-title')) {
			if (!shows(part)) continue;
			const r = part.getBoundingClientRect();
			const off = (r.top + r.bottom) / 2 - middle;
			if (r.height && Math.abs(off) > 1) found.add(`${bar.classList[0]}: ${called(part.matches('.svg-icon') ? part.parentElement! : part)} ${off > 0 ? 'low' : 'high'} by ${Math.abs(off).toFixed(1)}`);
		}
	}
	return [...found];
}

/** Controls and floating things that neither their colour nor their line sets apart from what they stand on. */
export function faintEdges(roots: string, least: number): string[] {
	const found = new Set<string>();
	for (const root of document.querySelectorAll(roots)) {
		for (const el of root.querySelectorAll<HTMLElement>('button:not(.clickable-icon, .segment, .jetty-item, .jetty-tab, .jetty-pinned-tab, .jetty-prefix, .workspace-tab-header), select, input:not([type="checkbox"], [type="range"], [type="color"], .jetty-input, .note-find-input), .note-find, .segments, .checkbox-container, .tab-frame, .menu, .notice, .tooltip')) {
			const style = getComputedStyle(el);
			if (!shows(el) || (style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.borderTopWidth === '0px') || el.closest('.color-picker')) continue;
			const outside = behind(el.matches('.tab-frame') ? el.parentElement!.parentElement : el.parentElement);
			const fill = over(rgba(style.backgroundColor), outside);
			const line = parseFloat(style.borderTopWidth) ? over(rgba(style.borderTopColor), fill) : fill;
			const best = Math.max(ratio(line, outside), ratio(line, fill));
			if (best < least) found.add(`${called(el.matches('.tab-frame') ? el.parentElement! : el)} ${best.toFixed(2)}`);
		}
	}
	return [...found];
}

/**
 * What has the keyboard, and how it is marked (styles/keyboard.css): nothing if it has its 2px ring in the one colour, clear
 * against what is beside it (3:1), and a tint unless it is typed in. Otherwise what is wrong.
 */
export function keyboardMark(): string | null {
	const el = document.activeElement as HTMLElement | null;
	if (!el || el === document.body) return 'nothing has the keyboard';
	if (el.closest('.cm-content') && el.isContentEditable) return null;
	const box = (el.matches('.metadata-toggle') ? el.closest<HTMLElement>('.metadata-header')
		: el.matches('input:not([type="checkbox"])') ? el.closest<HTMLElement>('.note-find, .database-table td.is-editing, .metadata-property-key, .metadata-property-value') : null) ?? el;
	const list = el.querySelector<HTMLElement>(':scope.aglc-hist-list .aglc-hist-row.is-selected') ?? box;
	const name = `${document.body.hasClass('style-air') ? 'air' : 'focus'} ${called(el)}`;
	if (el.matches('.workspace-leaf-resize-handle, .jetty-resize, .jetty-pinned-resize')) return null;
	const styles = [getComputedStyle(list), getComputedStyle(list, '::after')];
	const expectedRing = rgba(styles[0]!.getPropertyValue('--marker-ring')).join();
	const accentFill = rgba(styles[0]!.getPropertyValue('--interactive-accent')).slice(0, 3).join();
	const inset = (s: CSSStyleDeclaration) => /(.+?) 0px 0px 0px 2px inset/.exec(s.boxShadow)?.[1];
	const ring = styles.map((s) => (s.outlineStyle !== 'none' && s.outlineWidth === '2px' ? s.outlineColor : inset(s))).find(Boolean);
	// Focus list rows use a clean solid accent fill alone (no outer border/gap) while the window is active.
	const bg = rgba(styles[0]!.backgroundColor);
	const solidRow = !ring && !document.body.hasClass('window-away') && bg[3]! > 200 && bg.slice(0, 3).join() === accentFill
		&& list.matches('.jetty-option.is-selected, .jetty-item:not(.jetty-chip), .suggestion-item.is-selected, .menu-item, .new-tab-item, .aglc-hist-row.is-selected');
	if (solidRow) {
		const clear = ratio(bg, behind(list.parentElement));
		if (clear < 3) return `${name} has a faint fill ${clear.toFixed(1)}`;
		return null;
	}
	if (!ring) return `${name} has no ring`;
	const colour = rgba(ring);
	if (colour.join() !== expectedRing) return `${name} has a ring of another colour`;
	const typed = el.matches('input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"]), textarea');
	const outside = parseFloat(styles[0]!.outlineOffset) > 0;
	// On something filled, a gap in the surface's colour is between the two; the ring is measured against that, and what is outside.
	const gap = /(?:^|inset, )([^,]*(?:\([^)]*\))?) 0px 0px 0px [34]px inset/.exec(styles[0]!.boxShadow)?.[1];
	const inner = gap ? over(rgba(gap), behind(list)) : behind(outside ? list.parentElement : list);
	const clear = gap ? Math.min(ratio(colour, inner), ratio(colour, behind(list.parentElement))) : ratio(colour, inner);
	if (clear < 3) return `${name} has a faint ring ${clear.toFixed(1)}`;
	const tinted = styles.some((s) => s.backgroundImage.includes('gradient') || !['rgba(0, 0, 0, 0)', 'transparent'].includes(s.backgroundColor));
	if (typed ? styles[0]!.backgroundImage !== 'none' : !outside && !gap && !tinted) return `${name} ${typed ? 'is tinted, though typed in' : 'has no tint'}`;
	return null;
}

/**
 * Each kind of control in each state, side by side: at rest, pointed at, chosen, with the keyboard, chosen with the keyboard, pressed,
 * disabled. Only one thing at a time can be pointed at or have the focus, so the stylesheets' own rules are copied with a class in
 * place of :hover, :focus-visible and :active.
 */
async function stateSheets(app: App, shot: (name: string) => Promise<void>): Promise<void> {
	// Each copy goes straight after its rule, so the order they win in is the same.
	const undo: [CSSStyleSheet | CSSGroupingRule, number][] = [];
	const walk = (list: CSSStyleSheet | CSSGroupingRule) => {
		for (let i = list.cssRules.length - 1; i >= 0; i--) {
			const r = list.cssRules[i]!;
			if (r instanceof CSSStyleRule && /:(?:hover|focus|active)\b/.test(r.selectorText) && !r.selectorText.includes('::-webkit-')) {
				const as = r.selectorText.replace(/:hover\b/g, '.as-hover').replace(/:focus(?:-visible)?\b(?!-)/g, '.as-focus').replace(/:active\b/g, '.as-active');
				list.insertRule(r.cssText.replace(r.selectorText, as), i + 1);
				undo.push([list, i + 1]);
			} else if (r instanceof CSSMediaRule && matchMedia(r.conditionText).matches) walk(r);
		}
	};
	for (const sheet of document.styleSheets) walk(sheet);
	const el = (tag: 'button' | 'div' | 'input' | 'select', cls: string, text = '') => {
		const made = document.createElement(tag);
		made.className = cls;
		if (made instanceof HTMLSelectElement) made.createEl('option', { text });
		else if (made instanceof HTMLInputElement) { if (text) { made.type = 'text'; made.value = text; made.style.width = '90px'; } else made.type = 'checkbox'; }
		else if (text) made.createSpan({ cls: /jetty-item/.test(cls) ? 'jetty-option-title' : '', text });
		return made;
	};
	const kinds: [string, () => HTMLElement, string?][] = [
		['Button', () => el('button', '', 'Button')], ['Main button', () => el('button', 'mod-cta', 'Main')], ['Deletes', () => el('button', 'mod-warning', 'Delete')],
		['Icon', () => el('button', 'clickable-icon', '◆'), 'is-active'], ['Tab', () => el('div', 'workspace-tab-header', 'Negligence'), 'is-active'],
		['Plank tab', () => el('button', 'jetty-tab', 'Trove'), 'is-active'], ['Field', () => el('input', '', 'A field')], ['Drop-down', () => el('select', '', 'Light')],
		['Checkbox', () => el('input', ''), 'checked'], ['Switch', () => el('div', 'checkbox-container'), 'is-enabled'],
		['Slider', () => { const r = document.createElement('input'); r.type = 'range'; r.className = 'slider'; r.value = '60'; r.style.setProperty('--slider-pct', '60%'); r.style.maxWidth = '96px'; return r; }],
		['Jetty row', () => el('button', 'jetty-item', 'Negligence')], ['Menu row', () => el('div', 'menu-item', 'Rename…')],
		['Settings page', () => el('div', 'vertical-tab-nav-item', 'Editor'), 'is-active'], ['Segment', () => el('button', 'jetty-item jetty-chip', 'Open'), 'is-active'],
	];
	const states: [string, string[]][] = [['At rest', []], ['Pointed at', ['as-hover']], ['Chosen', ['chosen']], ['Keyboard', ['as-focus']], ['Chosen, keyboard', ['chosen', 'as-focus']], ['Pressed', ['as-hover', 'as-active']], ['Disabled, keyboard', ['disabled', 'as-focus']]];
	for (const look of ['focus', 'air'] as const) for (const mode of ['light', 'dark'] as const) {
		await app.setConfig('style', look);
		await app.setConfig(mode === 'dark' ? 'darkPalette' : 'lightPalette', `${look}-${mode}`);
		await app.setConfig('theme', mode);
		document.body.classList.remove('keys-lead', 'keys-away');
		const page = document.body.createDiv({ attr: { style: 'position: fixed; inset: 0; z-index: 999; display: grid; grid-template-columns: 110px repeat(7, 1fr); gap: 10px 14px; align-content: start; align-items: center; padding: 14px; background: var(--rs-bg); font-size: 12px; --jetty-row: 30px; --tree-pad-x: var(--space-2); --tab-fill: var(--rs-bg-alt); --tab-line: var(--rs-line)' } });
		for (const head of ['', ...states.map(([name]) => name)]) page.createDiv({ text: head });
		for (const [kind, make, chosen] of kinds) {
			page.createDiv({ text: kind });
			for (const [, classes] of states) {
				const cell = page.createDiv({ attr: { style: 'position: relative; min-width: 0; height: 32px; display: flex; align-items: center' } });
				const el = make();
				cell.append(el);
				for (const c of classes) {
					if (c === 'disabled') { if (el.matches('button, input, select')) (el as HTMLButtonElement).disabled = true; else el.classList.add('is-disabled'); }
					else if (c !== 'chosen') el.classList.add(c);
					else if (chosen === 'checked') (el as HTMLInputElement).checked = true;
					else if (chosen) { el.classList.add(chosen); if (/tab/i.test(el.className) && !el.matches('.vertical-tab-nav-item')) el.createDiv({ cls: 'tab-frame' }); }
				}
			}
		}
		await sleep(200);
		await shot(`look-states-${look}-${mode}`);
		page.remove();
	}
	for (const [list, i] of undo.reverse()) list.deleteRule(i);
}

const NOTE = `---
status: draft
tags: [torts, exam]
---
# Negligence

A person owes a **duty of care** to anyone they can *reasonably foresee* harming.[^1] See [[Welcome]] and ==the test==.

## Elements

> [!note] In an exam
> Take each element in turn.

| Element | Leading case |
|---|---|
| Duty | *Donoghue v Stevenson* |
| Breach | *Wyong v Shirt* |

- [ ] Brief the case
- [x] Read the chapter

### Damage

\`causation\` and #remoteness

[^1]: A footnote.
`;

export async function runLooks(app: App): Promise<void> {
	const { workspace } = app;
	const jetty = (app as unknown as { jettyUI: { open(o?: { plank?: string; query?: string }): number; close(hide?: boolean): void; dismissHint(): void } }).jettyUI;
	await enableSuitePlugins(app);
	jetty.dismissHint();
	const note = await app.vault.create('Negligence.md', NOTE);
	await app.vault.create('Torts cards.md', '---\ndeck: Torts\n---\nWhat are the elements of negligence? :: Duty, breach, damage.\n\nWho decided it? :: The House of Lords.\n');
	await workspace.getLeaf(false).openFile(note);
	const first = workspace.activeLeaf!;
	for (const name of ['Welcome.md', 'Torts cards.md']) { const f = app.vault.getFileByPath(name); if (f) await workspace.getLeaf('tab').openFile(f); }
	const cards = app.plugins.getPlugin('pomodoro-flashcards') as unknown as { cards: unknown[]; studyDeck(d: string, m: string): Promise<void> } | null;
	await until(() => (cards?.cards.length ?? 0) >= 2, 4000);
	await cards?.studyDeck('ALL', 'due');
	await sleep(300);
	if (workspace.activeLeaf && workspace.activeLeaf !== first) workspace.moveLeafToPane(workspace.activeLeaf, 'right');
	workspace.setActiveLeaf(first, { focus: false });
	document.querySelectorAll('.notice').forEach((n) => n.detach());

	const shot = async (name: string) => { await sleep(120); await app.host.app.capture?.(name); };
	const problems: { name: string; ok: boolean; detail: string }[] = [];
	const only = new Set<string>();
	const measure = (look: string, roots: string) => {
		for (const [kind, list] of [['faint', unreadable(roots)], ['off centre', offCentre(roots)], ['no edge', faintEdges(roots, 1.2)]] as const) {
			for (const detail of list) if (!only.has(`${look} ${kind} ${detail}`)) { only.add(`${look} ${kind} ${detail}`); problems.push({ name: `${look}: ${kind}`, ok: false, detail }); }
		}
	};
	for (const p of app.customCss.getPalettes()) for (const style of ['focus', 'air'] as const) {
		const look = `${p.id}-${style}`;
		await app.setConfig('style', style);
		await app.setConfig(p.mode === 'dark' ? 'darkPalette' : 'lightPalette', p.id);
		await app.setConfig('theme', p.mode);
		// A note, a study view, and what floats over them: a menu, a notice and a tooltip.
		const menu = new Menu();
		for (const [title, icon] of [['Open to the right', 'columns-2'], ['Rename…', 'pencil'], ['Encrypt note', 'lock']] as const) menu.addItem((i) => i.setTitle(title).setIcon(icon));
		menu.addSeparator();
		menu.addItem((i) => i.setTitle('Delete…').setIcon('trash-2').setWarning(true));
		menu.showAtPosition({ x: 420, y: 330 });
		document.querySelectorAll<HTMLElement>('.menu .menu-item')[1]?.focus();
		const notice = new Notice('Saved to Torts cards.', 0);
		const tip = document.body.createDiv({ cls: 'tooltip', text: 'Split right' });
		tip.createSpan({ cls: 'keycap', text: '⌘\\' });
		tip.style.left = '420px';
		tip.style.top = '300px';
		await sleep(200);
		measure(look, 'body');
		await shot(`look-${look}-1`);
		tip.remove();
		notice.hide();
		menu.hide();
		jetty.open({ query: 'note' });
		await until(() => !!document.querySelector('.jetty-option.is-selected'), 2000);
		await sleep(150);
		measure(look, '.jetty');
		await shot(`look-${look}-2`);
		jetty.close(true);
		app.setting.open();
		app.setting.openTabById('appearance');
		await sleep(150);
		measure(look, '.modal.mod-settings');
		await shot(`look-${look}-3`);
		app.setting.close();
	}
	// The other places tabs can be, in each style's own palettes: the Jetty's planks along the top, then every row down a side.
	for (const style of ['focus', 'air'] as const) for (const mode of ['light', 'dark'] as const) {
		const look = `${style}-${mode}-tabs`;
		await app.setConfig('style', style);
		await app.setConfig(mode === 'dark' ? 'darkPalette' : 'lightPalette', `${style}-${mode}`);
		await app.setConfig('theme', mode);
		for (const [i, vertical] of [false, true].entries()) {
			await app.setConfig('verticalTabs', vertical);
			await app.setConfig('jettyVerticalTabs', vertical);
			jetty.open({ plank: 'core:trove' });
			await sleep(300);
			measure(look, 'body');
			await shot(`look-${look}-${i + 1}`);
			jetty.close(true);
		}
		await app.setConfig('verticalTabs', false);
	}
	await stateSheets(app, shot);
	// Where the keyboard is: everything it can be on, on each screen, in both styles; pictures of the main kinds.
	const key = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F13' }));
	const reach = '.workspace-tab-header, button, a[href], input:not([type="file"]), select, textarea, [tabindex]';
	const tour = async (look: string, roots: string, pictures: [string, string][] = []) => {
		for (const root of document.querySelectorAll(roots)) for (const el of root.querySelectorAll<HTMLElement>(reach)) {
			if (!el.isConnected || !shows(el) || el.matches('[disabled], .cm-content, .cm-scroller, .modal, .jetty, .jetty-plank, .workspace-leaf, .view-content, [aria-hidden="true"]')) continue;
			el.focus({ preventScroll: true });
			key();
			if (document.activeElement !== el) continue;
			const wrong = keyboardMark();
			if (wrong) problems.push({ name: `${look}: keyboard`, ok: false, detail: wrong });
		}
		for (const [name, selector] of pictures) {
			const el = [...document.querySelectorAll<HTMLElement>(selector)].find(shows);
			if (!el) { problems.push({ name: `${look}: keyboard`, ok: false, detail: `no ${name} to show` }); continue; }
			el.focus();
			key();
			await shot(`look-${look}-${name}`);
			// Drawn again meanwhile, its new self must have the keyboard.
			const now = document.activeElement;
			if (now !== el && (el.isConnected || now?.className !== el.className || now.getAttribute('aria-label') !== el.getAttribute('aria-label'))) problems.push({ name: `${look}: keyboard`, ok: false, detail: `${name} lost the keyboard to ${called(document.activeElement ?? document.body)}${el.isConnected ? '' : ', drawn again'}` });
		}
	};
	for (const style of ['focus', 'air'] as const) for (const mode of ['light', 'dark'] as const) {
		const look = `keys-${style}-${mode}`;
		await app.setConfig('style', style);
		await app.setConfig('jettyVerticalTabs', style === 'focus');
		await app.setConfig(mode === 'dark' ? 'darkPalette' : 'lightPalette', `${style}-${mode}`);
		await app.setConfig('theme', mode);
		await tour(look, '.workspace-split.mod-root, .status-bar, .jetty-handle', [
			['tab', '.workspace-tab-header.is-active'], ['find', '.note-find-input'], ['value', '.metadata-property-value'], ['cta', '.pomo-fc-view-root button.mod-cta'], ['button', '.pomo-fc-view-root button:not(.mod-cta, .clickable-icon)'], ['status', '.status-bar-item[tabindex]'],
		]);
		jetty.open({ plank: 'core:trove' });
		await sleep(300);
		await tour(look, '.jetty', [['jetty-field', '.jetty-input'], ['plank-tab', '.jetty-tab:not(.is-active)'], ['plank-row', '.jetty-plank .jetty-item:not(.jetty-chip)']]);
		jetty.open({ query: 'note' });
		await until(() => !!document.querySelector('.jetty-option.is-selected'), 2000);
		document.querySelector<HTMLElement>('.jetty-input')!.focus();
		await shot(`look-${look}-jetty-row`);
		jetty.close(true);
		app.setting.open();
		app.setting.openTabById('appearance');
		await sleep(150);
		await tour(look, '.modal.mod-settings', [['page', '.vertical-tab-nav-item:not(.is-active)'], ['select', '.modal.mod-settings select, .modal.mod-settings .select-button'], ['switch', '.checkbox-container'], ['field', '.modal.mod-settings input[type="text"], .modal.mod-settings input[type="search"]']]);
		app.setting.close();
	}
	// The plugins' own pages: the planner, and tasks as a list and a board.
	workspace.setActiveLeaf(first, { focus: false });
	await app.plugins.enablePlugin('daily-planner');
	await app.vault.create('Tasks.md', '- [ ] Read Donoghue v Stevenson #torts\n- [ ] Moot submissions ⏫\n- [/] Tutorial problem\n');
	for (const style of ['focus', 'air'] as const) {
		await app.setConfig('style', style);
		await app.setConfig('theme', 'light');
		await app.setConfig('lightPalette', `${style}-light`);
		app.commands.executeCommandById('daily-planner:open-planner');
		await until(() => !!document.querySelector('.dp-view .dp-input'), 4000);
		await sleep(300);
		await tour(`keys-${style}-planner`, '.dp-view', [['input', '.dp-view .dp-input'], ['day', '.dp-mini-cal-day.is-selected'], ['button', '.dp-view button:not(.clickable-icon)']]);
		app.commands.executeCommandById('tasks:open-tab');
		const tasks = () => workspace.getLeavesOfType('tasks-view')[0]?.view.containerEl;
		await until(() => (tasks()?.querySelectorAll('tr[data-row]').length ?? 0) >= 3, 4000);
		await tour(`keys-${style}-tasks`, '.database-view', [['cell', '.database-view td[data-col]:nth-child(2)'], ['first-cell', '.database-view td[data-col]:first-child']]);
		tasks()?.querySelector<HTMLElement>('[data-focus-key="view-1"]')?.click();
		await until(() => !!tasks()?.querySelector('.database-board'), 3000);
		await tour(`keys-${style}-board`, '.database-view', [['card', '.database-card']]);
		tasks()?.querySelector<HTMLElement>('[data-focus-key="view-0"]')?.click();
	}
	app.host.app.smokeReport?.({ ok: problems.length === 0, checks: problems, notices: [] });
}
