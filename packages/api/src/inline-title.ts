/**
 * The note's name as a title above its text (in the editor and the reading view). It is not part of the
 * file: editing it and pressing Enter (or moving away) renames the file, and links follow. Esc puts the
 * name back; Enter or ↓ goes into the text; ↑ on the first line of the text comes back up.
 *
 * A note whose text starts with a heading of the same name ("# Contract law" in Contract law.md) would show its name
 * twice: that heading is hidden under the title, in the editor until the cursor is on it and in reading view. It is
 * still in the file and in exports.
 */
import { type EditorState, type Extension, Prec, StateEffect, StateField, type Text } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType, keymap } from '@codemirror/view';
import { inActivePane, paneChanged } from './live-preview';

export interface TitleHandlers {
	/** Rename the note to `name`; resolves whether it was renamed. */
	rename(name: string): Promise<boolean>;
	/** Leave the title for the text. */
	toText(): void;
}

/** Set (or clear, with null) the title shown above the text. */
export const setTitle = StateEffect.define<string | null>();

const titleObservers = new WeakMap<HTMLElement, ResizeObserver>();

/** Disconnect any fallback ResizeObserver attached to an inline-title wrapper. */
export function destroyTitleElement(wrap: HTMLElement): void {
	titleObservers.get(wrap)?.disconnect();
	titleObservers.delete(wrap);
}

/**
 * The editable title (also used by the reading view): a name, styled as a title, that wraps onto more lines as a
 * heading would (a text area as tall as its text) but is edited as one line: Enter renames, and line breaks
 * pasted in become spaces.
 */
export function titleElement(name: string, h: TitleHandlers): HTMLElement {
	const wrap = document.createElement('div');
	wrap.className = 'inline-title-wrap';
	const el = document.createElement('textarea');
	el.rows = 1;
	el.className = 'inline-title';
	el.spellcheck = false;
	el.autocomplete = 'off';
	el.setAttribute('aria-label', 'Note name: edit to rename the note');
	el.value = name;
	wrap.appendChild(el);
	// As tall as its text, at whatever width it is given: by the browser where it can (field-sizing), otherwise
	// measured, again whenever the width changes (not the height, which fitting changes).
	const sized = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');
	const fit = () => { if (sized) return; el.style.height = 'auto'; if (el.scrollHeight) el.style.height = `${el.scrollHeight}px`; };
	if (!sized) {
		let width = 0;
		const ro = new ResizeObserver(() => {
			if (!el.isConnected) { ro.disconnect(); titleObservers.delete(wrap); return; }
			const w = el.clientWidth;
			if (w === width) return;
			width = w;
			requestAnimationFrame(fit);
		});
		ro.observe(el);
		titleObservers.set(wrap, ro);
	}
	el.addEventListener('input', () => {
		if (/[\r\n]/.test(el.value)) { const at = el.selectionStart; el.value = el.value.replace(/[\r\n]+/g, ' '); el.setSelectionRange(at, at); }
		fit();
	});
	let committing = false;
	const current = () => el.value.replace(/\s+/g, ' ').trim();
	const commit = async () => {
		if (committing) return;
		const next = current();
		if (!next || next === name) { el.value = name; fit(); return; }
		committing = true;
		const ok = await h.rename(next).catch(() => false);
		committing = false;
		if (!ok) { el.value = name; fit(); }
	};
	el.addEventListener('keydown', (e) => {
		e.stopPropagation(); // the editor's keys do not apply here
		if (e.isComposing) return;
		if (e.key === 'Enter' || e.key === 'ArrowDown') {
			e.preventDefault();
			void commit();
			// ↓ goes to the properties (their heading, or the button that adds the first) when the note shows them; Enter
			// goes to the text.
			const add = e.key === 'ArrowDown'
				? wrap.closest('.cm-editor')?.querySelector<HTMLElement>('.cm-properties:not(.is-empty) .metadata-toggle, .cm-add-property')
				: null;
			if (add) add.focus();
			else h.toText();
		} else if (e.key === 'Escape') {
			e.preventDefault();
			el.value = name;
			fit();
			h.toText();
		} else if (e.key === 'ArrowUp' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && el.selectionStart === el.selectionEnd && !el.value.slice(0, el.selectionStart ?? 0).includes('\n') && atFirstLine(el)) {
			// ↑ on the title's first line: up to the note's header (its Back button), then the tab.
			const up = new CustomEvent('reedlight-header-up', { bubbles: true, cancelable: true });
			wrap.dispatchEvent(up);
			if (up.defaultPrevented) { e.preventDefault(); void commit(); }
		}
	});
	el.addEventListener('blur', () => { void commit(); });
	// Clicking the empty space below the title (between title and a top-of-note table/line) puts the caret at the top of the note.
	wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) { e.preventDefault(); h.toText(); } });
	return wrap;
}

class TitleWidget extends WidgetType {
	constructor(readonly name: string, readonly h: TitleHandlers) { super(); }
	override eq(other: TitleWidget): boolean { return other.name === this.name; }
	/** About one line of title text and its margin, so positions below are right before it is measured. */
	override get estimatedHeight(): number { return 58; }
	toDOM(): HTMLElement { return titleElement(this.name, this.h); }
	override destroy(dom: HTMLElement): void { destroyTitleElement(dom); }
	/** The title handles its own typing and clicks; the editor leaves them alone. */
	override ignoreEvent(): boolean { return true; }
}

/** A heading's text and a note's name, compared as a reader would: case and runs of spaces aside. */
export function sameTitle(heading: string, name: string): boolean {
	const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
	return norm(heading) !== '' && norm(heading) === norm(name);
}

/**
 * Where the text's first heading repeats the note's name: from the heading to the end of the blank lines after it
 * (properties first are skipped). Null when the text starts otherwise.
 */
export function titleHeading(doc: Text, name: string): { from: number; to: number } | null {
	let n = 1;
	if (doc.line(1).text === '---') {
		for (let i = 2; i <= doc.lines; i++) if (/^(---|\.\.\.)\s*$/.test(doc.line(i).text)) { n = i + 1; break; }
		if (n === 1) return null;
	}
	while (n <= doc.lines && doc.line(n).text.trim() === '') n++;
	if (n > doc.lines) return null;
	const head = doc.line(n);
	const m = /^# +(.*?)(?:\s+#+)?\s*$/.exec(head.text);
	if (!m || !sameTitle(m[1]!, name)) return null;
	let end = n;
	while (end < doc.lines && doc.line(end + 1).text.trim() === '') end++;
	return { from: head.from, to: doc.line(end).to };
}

/** Whether the editor is in the pane being worked in (live preview's rule: only there does the cursor show Markdown). */
const setWorkedIn = StateEffect.define<boolean>();
const workedIn = StateField.define<boolean>({
	create: () => true,
	update(value, tr) {
		for (const e of tr.effects) if (e.is(setWorkedIn)) value = e.value;
		return value;
	},
});
/** Keeps `workedIn` up to date as the active pane changes. */
const watchPane = ViewPlugin.fromClass(class {
	constructor(view: EditorView) { this.sync(view); }
	update(u: ViewUpdate) {
		if (u.transactions.some((t) => t.effects.some((e) => e.is(paneChanged))) || u.focusChanged) this.sync(u.view);
	}
	sync(view: EditorView) {
		queueMicrotask(() => {
			if (!view.dom.isConnected) return;
			const w = inActivePane(view);
			if (view.state.field(workedIn, false) !== undefined && view.state.field(workedIn) !== w) view.dispatch({ effects: setWorkedIn.of(w) });
		});
	}
});

function hiddenHeading(state: EditorState, name: string | null): DecorationSet {
	if (name === null) return Decoration.none;
	const r = titleHeading(state.doc, name);
	if (!r) return Decoration.none;
	// Shown as written while the cursor (or a selection) is in it, in the pane being worked in, so it can be edited.
	if (state.field(workedIn) && state.selection.ranges.some((s) => s.from <= r.to && s.to >= r.from)) return Decoration.none;
	return Decoration.set([Decoration.replace({ block: true }).range(r.from, r.to)]);
}

/** The title above the text, with ↑ on the first line going up into it. */
export function inlineTitle(h: TitleHandlers): Extension {
	const field = StateField.define<string | null>({
		create: () => null,
		update(value, tr) {
			for (const e of tr.effects) if (e.is(setTitle)) value = e.value;
			return value;
		},
		provide: (f) => EditorView.decorations.from(f, (name) => (name === null ? Decoration.none
			: Decoration.set([Decoration.widget({ widget: new TitleWidget(name, h), block: true, side: -1 }).range(0)]))),
	});
	// Before the editor's own ↑ (which moves within the text).
	const up = Prec.high(keymap.of([{
		key: 'ArrowUp',
		run: (view) => {
			const sel = view.state.selection.main;
			if (!sel.empty || view.state.doc.lineAt(sel.head).number !== 1 || view.state.field(field) === null) return false;
			const el = view.dom.querySelector<HTMLTextAreaElement>('textarea.inline-title');
			if (!el) return false;
			el.focus();
			el.setSelectionRange(el.value.length, el.value.length);
			return true;
		},
	}]));
	// The text's first heading, when it only repeats the title.
	const repeated = StateField.define<DecorationSet>({
		create: (state) => hiddenHeading(state, state.field(field, false) ?? null),
		update(value, tr) {
			if (!tr.docChanged && !tr.selection && !tr.effects.some((e) => e.is(setTitle) || e.is(setWorkedIn))) return value;
			return hiddenHeading(tr.state, tr.state.field(field));
		},
		provide: (f) => EditorView.decorations.from(f),
	});
	return [field, workedIn, repeated, watchPane, up];
}

/** Whether the caret is on the first line the title wraps to (so ↑ has nowhere to go within it). */
function atFirstLine(el: HTMLTextAreaElement): boolean {
	const line = parseFloat(getComputedStyle(el).lineHeight) || 0;
	if (!line || el.scrollHeight <= line * 1.5) return true;
	// A wrapped title: measure the caret's line with a mirror of the text up to it.
	const mirror = document.createElement('div');
	const cs = getComputedStyle(el);
	mirror.style.cssText = `position:absolute;visibility:hidden;white-space:pre-wrap;overflow-wrap:break-word;box-sizing:${cs.boxSizing};width:${el.clientWidth}px;font:${cs.font};letter-spacing:${cs.letterSpacing};padding:${cs.padding};line-height:${cs.lineHeight}`;
	mirror.textContent = el.value.slice(0, el.selectionStart ?? 0) || '\u200b';
	document.body.appendChild(mirror);
	const h = mirror.scrollHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
	mirror.remove();
	return h <= line * 1.5;
}
