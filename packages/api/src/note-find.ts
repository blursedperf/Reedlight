/**
 * Finding words in the open note: the field beside Back and Forward in its header (Mod+F). Every match is marked, in the
 * editor and in reading view alike, and Enter goes from one to the next. Replacing is the editor's own search bar.
 */
import { openSearchPanel, SearchQuery, setSearchQuery } from '@codemirror/search';
import { type EditorState, type Extension, StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, type ViewUpdate } from '@codemirror/view';
import { setIcon } from './icons';
import { frontmatterRange } from './properties-editor';

export interface Match { from: number; to: number }

/** The most matches marked: past this the count is of little use, and a single letter in a long note stays quick. */
const MAX_MATCHES = 5000;

/** Where `query` is in `text`, whatever its capitals, from `start` on. */
export function matchesIn(text: string, query: string, start = 0): Match[] {
	const out: Match[] = [];
	if (!query) return out;
	const re = new RegExp(query.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'), 'giu');
	re.lastIndex = start;
	for (let m = re.exec(text); m && out.length < MAX_MATCHES; m = re.exec(text)) out.push({ from: m.index, to: m.index + m[0].length });
	return out;
}

interface Found { query: string; matches: Match[]; at: number }
const NONE: Found = { query: '', matches: [], at: -1 };
const setFound = StateEffect.define<Found>();
const mark = Decoration.mark({ class: 'cm-searchMatch' });
const markAt = Decoration.mark({ class: 'cm-searchMatch cm-searchMatch-selected' });

/** The note's text, without its properties: they are drawn as a table, where a match could not be shown. */
const matchesInNote = (state: EditorState, query: string) => matchesIn(state.doc.toString(), query, frontmatterRange(state)?.to ?? 0);

/** What is found in an editor, kept up to date as the note is written in. */
const found = StateField.define<Found>({
	create: () => NONE,
	update(value, tr) {
		for (const e of tr.effects) if (e.is(setFound)) return e.value;
		if (!tr.docChanged || !value.query) return value;
		const matches = matchesInNote(tr.state, value.query);
		const was = value.matches[value.at];
		const from = was ? tr.changes.mapPos(was.from) : 0;
		const at = matches.findIndex((m) => m.from >= from);
		return { query: value.query, matches, at: at < 0 ? matches.length - 1 : at };
	},
	provide: (f) => EditorView.decorations.from(f, (v) => Decoration.set(v.matches.map((m, i) => (i === v.at ? markAt : mark).range(m.from, m.to)))),
});

/** Reading views' matches, by view: the page has one list of highlights, which every pane's go into. */
const readingMatches = new Map<NoteFind, { ranges: Range[]; at: number }>();
function drawReadingMatches(): void {
	if (typeof Highlight === 'undefined' || !CSS.highlights) return;
	const all: Range[] = [], current: Range[] = [];
	for (const { ranges, at } of readingMatches.values()) ranges.forEach((r, i) => (i === at ? current : all).push(r));
	CSS.highlights.set('note-find', new Highlight(...all));
	CSS.highlights.set('note-find-current', new Highlight(...current));
}

/** `query` in what `root` shows: words may run through bold or a link, but not from one paragraph into the next. The
 * properties are left out, as in the editor. */
function rangesIn(root: HTMLElement, query: string): Range[] {
	const nodes: { node: Text; start: number }[] = [];
	let text = '', block: Element | null = null, seen = true;
	const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
		const parent = n.parentElement;
		if (!parent || parent.closest('textarea, script, style, button, .metadata-container')) continue;
		const b = parent.closest('p, li, h1, h2, h3, h4, h5, h6, td, th, pre, dt, dd, summary, figcaption, div');
		if (b !== block) { block = b; text += '\n'; seen = !!b && b.getClientRects().length > 0; }
		if (!seen) continue;
		nodes.push({ node: n, start: text.length });
		text += n.data;
	}
	let i = 0;
	const place = (pos: number, end: boolean) => {
		while (i + 1 < nodes.length && (end ? nodes[i + 1]!.start < pos : nodes[i + 1]!.start <= pos)) i++;
		return nodes[i]!;
	};
	return matchesIn(text, query).map((m) => {
		const r = document.createRange();
		const a = place(m.from, false);
		r.setStart(a.node, m.from - a.start);
		const b = place(m.to, true);
		r.setEnd(b.node, m.to - b.start);
		return r;
	});
}

/** What the field needs of the note's view. */
export interface NoteFindHost {
	cm(): EditorView;
	/** The reading view's scroller while it shows, else null. */
	reading(): HTMLElement | null;
	/** The keyboard back into the note. */
	focusNote(): void;
	/** ← from the field's start: the button before it. ↑: the tab. */
	focusBefore(): void;
	focusAbove(): void;
}

export class NoteFind {
	readonly el: HTMLElement;
	private readonly inputEl: HTMLInputElement;
	private readonly countEl: HTMLElement;
	/** Where the cursor was when the search began: matches are looked for from there on. */
	private from = 0;

	constructor(parent: HTMLElement, private readonly host: NoteFindHost) {
		this.el = parent.createDiv({ cls: 'note-find', attr: { role: 'search' } });
		setIcon(this.el.createSpan({ cls: 'note-find-icon' }), 'search');
		this.inputEl = this.el.createEl('input', { cls: 'note-find-input', attr: { type: 'text', placeholder: 'Find in this note', 'aria-label': 'Find in this note', spellcheck: 'false', autocomplete: 'off' } });
		this.countEl = this.el.createSpan({ cls: 'note-find-count', attr: { 'aria-live': 'polite' } });
		const button = (icon: string, label: string, run: () => void) => {
			const b = this.el.createEl('button', { cls: 'clickable-icon note-find-button', attr: { type: 'button', 'aria-label': label, title: label } });
			setIcon(b, icon);
			b.addEventListener('click', run);
		};
		button('chevron-up', 'Previous match', () => this.step(-1));
		button('chevron-down', 'Next match', () => this.step(1));
		button('x', 'Clear the search', () => { this.clear(); this.inputEl.focus(); });
		// Anywhere on the field, its icon included, is the field.
		this.el.addEventListener('mousedown', (e) => { if (!(e.target as Element).closest('input, button')) { e.preventDefault(); this.inputEl.focus(); } });
		this.inputEl.addEventListener('focus', () => { if (!this.inputEl.value) this.from = this.host.cm().state.selection.main.from; });
		this.inputEl.addEventListener('input', () => this.run());
		this.inputEl.dataset.arrowsLeave = '';
		this.inputEl.addEventListener('keydown', (e) => this.keys(e));
	}

	/** For the note's editor: marks the matches, and keeps the count right as the note changes. */
	get extension(): Extension {
		return [found, EditorView.updateListener.of((u: ViewUpdate) => { if (u.docChanged && u.state.field(found).query) this.showCount(); })];
	}

	get focused(): boolean { return document.activeElement === this.inputEl; }

	/** The keyboard to the field, its words selected; words selected in the note go into it. False when it does not show. */
	focus(): boolean {
		if (!this.el.getClientRects().length) return false;
		const { state } = this.host.cm();
		const { from, to } = state.selection.main;
		const words = this.host.reading() ? window.getSelection()?.toString() ?? '' : state.sliceDoc(from, to);
		this.inputEl.focus();
		if (words.trim() && words.length <= 200 && !words.includes('\n') && words !== this.inputEl.value) {
			this.inputEl.value = words;
			this.from = from;
			this.run();
		}
		this.inputEl.select();
		return true;
	}

	/** The editor's own search bar, which replaces as well, with the field's words in it. */
	replace(): void {
		const cm = this.host.cm();
		const search = this.inputEl.value;
		this.clear();
		openSearchPanel(cm);
		if (search) cm.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search, literal: true })) });
	}

	/** Forget what was looked for (another note is shown). */
	clear(): void {
		this.inputEl.value = '';
		this.run();
	}

	/** Look again: the reading view has been drawn, or the note has gone between it and the editor. */
	refresh(): void { if (this.inputEl.value) this.run(); else this.dropReading(); }

	destroy(): void { this.dropReading(); }

	private dropReading(): void { if (readingMatches.delete(this)) drawReadingMatches(); }

	/** Mark what the field asks for, and bring the first match from the cursor on into view. */
	private run(): void {
		const query = this.inputEl.value;
		const cm = this.host.cm(), reading = this.host.reading();
		this.el.toggleClass('has-query', !!query);
		this.dropReading();
		if (reading && query) {
			cm.dispatch({ effects: setFound.of(NONE) });
			const ranges = rangesIn(reading, query);
			const top = reading.getBoundingClientRect().top;
			const at = ranges.findIndex((r) => r.getBoundingClientRect().bottom > top);
			readingMatches.set(this, { ranges, at: at < 0 ? ranges.length - 1 : at });
			this.showReading();
		} else {
			const matches = matchesInNote(cm.state, query);
			const next = matches.findIndex((m) => m.from >= this.from);
			const at = next < 0 && matches.length ? 0 : next;
			const m = matches[at];
			cm.dispatch({ effects: [setFound.of({ query, matches, at }), ...(m ? [EditorView.scrollIntoView(m.from, { y: 'center' })] : [])] });
		}
		this.showCount();
	}

	/** The next match (1) or the one before (-1), round from the last to the first. */
	step(by: 1 | -1): void {
		const reading = readingMatches.get(this);
		if (reading?.ranges.length) {
			reading.at = (reading.at + by + reading.ranges.length) % reading.ranges.length;
			this.showReading();
		} else {
			const cm = this.host.cm(), now = cm.state.field(found);
			if (!now.matches.length) return;
			const at = (now.at + by + now.matches.length) % now.matches.length;
			const m = now.matches[at]!;
			// The cursor goes with it, so the note can be written in from there.
			cm.dispatch({ selection: { anchor: m.from, head: m.to }, effects: [setFound.of({ ...now, at }), EditorView.scrollIntoView(m.from, { y: 'center' })] });
			this.from = m.from;
		}
		this.showCount();
	}

	private showReading(): void {
		drawReadingMatches();
		const now = readingMatches.get(this), scroller = this.host.reading();
		const r = now?.ranges[now.at]?.getBoundingClientRect();
		if (!r || !scroller) return;
		const box = scroller.getBoundingClientRect();
		if (r.top < box.top + 20 || r.bottom > box.bottom - 20) scroller.scrollTop += r.top - box.top - box.height / 2;
	}

	private showCount(): void {
		const reading = readingMatches.get(this), now = this.host.cm().state.field(found, false);
		const n = reading ? reading.ranges.length : now?.matches.length ?? 0;
		const at = reading ? reading.at : now?.at ?? -1;
		this.countEl.setText(!this.inputEl.value ? '' : !n ? 'None' : `${at + 1} of ${n}${n === MAX_MATCHES ? '+' : ''}`);
	}

	/** Out of the field into the note, at the match it was on. */
	private leave(clear: boolean): void {
		const cm = this.host.cm(), now = cm.state.field(found), m = now.matches[now.at];
		if (m && !this.host.reading()) cm.dispatch({ selection: { anchor: m.from, head: m.to } });
		if (clear) this.clear();
		this.host.focusNote();
	}

	private keys(e: KeyboardEvent): void {
		if (e.isComposing) return;
		const plain = !e.altKey && !e.ctrlKey && !e.metaKey;
		const atStart = this.inputEl.selectionStart === 0 && this.inputEl.selectionEnd === 0;
		let done = true;
		if (e.key === 'Enter' && plain) this.step(e.shiftKey ? -1 : 1);
		else if (e.key === 'Escape') this.leave(true);
		else if (e.key === 'ArrowDown' && plain) this.leave(false);
		else if (e.key === 'ArrowUp' && plain) this.host.focusAbove();
		else if (e.key === 'ArrowLeft' && plain && !e.shiftKey && atStart) this.host.focusBefore();
		else done = false;
		if (done) { e.preventDefault(); e.stopPropagation(); }
	}
}
