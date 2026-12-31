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
	app.host.app.smokeReport?.({ ok: problems.length === 0, checks: problems, notices: [] });
}
