/** Pieces the Jetty planks share: keyboard-reachable rows, section titles, and the note being worked on. */
import { type App, MarkdownView, type OpenWhere, Platform, TFile, TFolder, setIcon, setTooltip } from '@ragstone/api';
import { EditorView } from '@codemirror/view';
import type { ActionItem, Jetty } from '../jetty';

export type Where = OpenWhere | 'insert';

export interface RowOptions {
	detail?: string | null;
	icon?: string | null;
	/** Shown after the title: "unconfirmed", "3×". */
	badge?: string;
	italic?: boolean;
	/** Indent, in levels. */
	level?: number;
	/** Actions for → or Mod+. */
	actions?: () => ActionItem[];
	cls?: string;
	/** The row's full name for screen readers and its tooltip, when the title leans on its indent ("New note in Torts"). */
	label?: string;
	/** What a command row does, shown as its tooltip (and read out) rather than beside its name. */
	tip?: string | null;
}

/**
 * Quiet "⋯" actions button on a row, shown while the row is highlighted or pointed at; a click or → opens its actions.
 * Its glyph is drawn in CSS so it is never part of the row's own text, and its tooltip notes the → shortcut.
 */
export function actionsHint(parent: HTMLElement, show: () => void): HTMLElement {
	const el = parent.createSpan({ cls: 'jetty-more-hint', attr: { 'aria-hidden': 'true' } });
	setTooltip(el, 'Actions', { hotkey: '→' });
	el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); show(); });
	return el;
}

/** Whether opening something there leaves the Jetty open for the next. Not on a phone, where the Jetty would cover it. */
export function opensBeside(where: Where): boolean {
	return (where === 'right' || where === 'below') && !document.body.hasClass('is-compact');
}

/** A row: arrows move between rows, Enter (and Mod/Alt/Shift+Enter) or a click runs it, → its actions. */
export function row(parent: HTMLElement, jetty: Jetty, title: string, run: (where: Where) => unknown, o: RowOptions = {}): HTMLElement {
	const el = parent.createEl('button', { cls: `jetty-item${o.cls ? ` ${o.cls}` : ''}`, attr: { type: 'button', 'data-jetty-item': '' } });
	if (o.level) {
		el.style.setProperty('--outline-level', String(o.level));
		el.dataset.level = String(o.level);
	}
	// A fuller name for screen readers and the tooltip, when the shown one leans on the row's place (its indent).
	if (o.label) { el.setAttribute('aria-label', o.label); el.title = o.label; }
	if (o.tip) { el.title = o.label ? `${o.label}: ${o.tip}` : o.tip; el.setAttribute('aria-description', o.tip); }
	if (o.icon) setIcon(el.createSpan({ cls: 'jetty-option-icon' }), o.icon);
	const text = el.createSpan({ cls: 'jetty-option-text' });
	const t = text.createSpan({ cls: 'jetty-option-title', text: title });
	if (o.italic) t.addClass('is-italic');
	if (o.detail) text.createSpan({ cls: 'jetty-option-detail', text: o.detail });
	if (o.badge) el.createSpan({ cls: 'jetty-badge', text: o.badge });
	const go = (where: Where) => { if (opensBeside(where)) void jetty.keepingRow(() => run(where)); else run(where); };
	el.addEventListener('click', (e) => {
		const where: Where = e.shiftKey ? 'insert' : (Platform.isMacOS ? e.metaKey : e.ctrlKey) ? 'right' : e.altKey ? 'below' : 'current';
		go(where);
	});
	el.addEventListener('jetty-choose', (e) => go((e as CustomEvent<Where>).detail));
	// Right-click: the row's actions as a menu; a file's row (data-path) offers opening it first.
	el.addEventListener('contextmenu', (e) => {
		const items: ActionItem[] = [];
		const file = el.dataset.path ? jetty.app.vault.getFileByPath(el.dataset.path) : null;
		if (file) {
			items.push({ title: 'Open', icon: 'arrow-right', run: () => run('current') });
			items.push({ title: 'Open to the right', icon: 'separator-vertical', run: () => go('right') });
			items.push({ title: 'Open below', icon: 'separator-horizontal', run: () => go('below') });
		}
		const more = o.actions?.() ?? [];
		items.push(...more.filter((a) => !(file && /^Open( to the right| below)?$/.test(a.title))));
		el.focus();
		jetty.showMenu(e, items);
	});
	if (o.actions) {
		el.dataset.jettyActions = '';
		el.setAttribute('aria-description', o.tip ? `${o.tip}. More actions: right arrow` : 'More actions: right arrow');
		const show = () => jetty.showActionList(title, o.actions!());
		el.addEventListener('jetty-actions', show);
		// On the row first: going back returns to what had the keyboard.
		actionsHint(el, () => { el.focus({ preventScroll: true }); show(); });
	}
	return el;
}

/** A titled section of a plank: the title and its rows share a box, so the title stays in view while its rows scroll. */
export function section(parent: HTMLElement, title: string, count?: number): HTMLElement {
	const wrap = parent.createDiv({ cls: 'jetty-section-wrap' });
	const head = wrap.createDiv({ cls: 'jetty-section-title' });
	head.createSpan({ text: title });
	if (count !== undefined) head.createSpan({ cls: 'jetty-group-more', text: String(count) });
	return wrap.createDiv({ cls: 'jetty-section', attr: { role: 'group', 'aria-label': title } });
}

export function empty(parent: HTMLElement, text: string): void {
	parent.createDiv({ cls: 'jetty-empty', text });
}

/** The note the Jetty was opened over: its file, its editor (in editing view) and its current text. */
export async function currentNote(app: App, jetty: Jetty): Promise<{ file: TFile; text: string; cm: EditorView | null } | null> {
	const file = app.workspace.getActiveFile();
	if (!file || file.extension !== 'md') return null;
	const view = app.workspace.getActiveViewOfType(MarkdownView);
	const cm = view?.file === file && view.getMode() === 'source' ? jetty.targetEditor ?? view.editor.cm : null;
	const text = cm ? cm.state.doc.toString() : await app.vault.cachedRead(file);
	return { file, text, cm };
}

/** How far below the editor's top a line jumped to `{ top: true }` sits, so it does not touch the edge. */
const TOP_MARGIN = 16;

/**
 * Put the cursor on a range in the editor and give it the keyboard. The editor scrolls only as far as it needs to
 * show the range, or with `top`, puts its line at the top (a heading, with its section below it).
 */
export function jumpTo(cm: EditorView, from: number, to = from, opts: { top?: boolean } = {}): void {
	cm.dispatch({ selection: { anchor: from, head: to }, effects: EditorView.scrollIntoView(from, { y: opts.top ? 'start' : 'nearest', yMargin: opts.top ? TOP_MARGIN : 5 }) });
	cm.focus();
}

/** A–Z, ignoring case, with numbers in order ("Week 2" before "Week 10"). */
export function byName(a: { name: string }, b: { name: string }): number {
	return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
}

/** Notes in a folder and every folder inside it. */
export function countNotes(folder: TFolder): number {
	let n = 0;
	for (const c of folder.children) n += c instanceof TFolder ? countNotes(c) : c instanceof TFile && c.extension === 'md' ? 1 : 0;
	return n;
}
