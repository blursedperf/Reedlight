/**
 * What plugins draw in place of Markdown: fenced code blocks in a language of theirs (```base, as Obsidian's
 * `registerMarkdownCodeBlockProcessor`), and `![[file]]` embeds of a file type of theirs. Both views use these:
 * the reading view as it renders, live preview as block widgets (the block's text shows while the cursor is in it).
 */
import { syntaxTree } from '@codemirror/language';
import { type EditorState, type Extension, Facet, Prec, RangeSetBuilder, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType, keymap } from '@codemirror/view';
import { Component } from './component';
import { editorInfoField } from './editor';
import type { TFile } from './files';
import { setIcon } from './icons';
import type { MarkdownPostProcessorContext } from './markdown-render';
import { parseFrontMatter } from './metadata';

/** Draws a code block's text into `el` (a fresh element where the block was). */
export type CodeBlockProcessor = (source: string, el: HTMLElement, ctx: MarkdownPostProcessorContext) => Promise<unknown> | void;

const codeBlocks = new Map<string, CodeBlockProcessor>();

export function addCodeBlockProcessor(language: string, p: CodeBlockProcessor): () => void {
	const lang = language.toLowerCase();
	codeBlocks.set(lang, p);
	return () => { if (codeBlocks.get(lang) === p) codeBlocks.delete(lang); };
}

export function codeBlockProcessor(language: string): CodeBlockProcessor | undefined {
	return codeBlocks.get(language.trim().split(/\s+/)[0]?.toLowerCase() ?? '');
}

/** An embed of a file a plugin draws: the file, what follows `#` in the link, the note it is in, a width if given. */
export interface EmbedContext {
	file: TFile;
	subpath: string;
	sourcePath: string;
	width: number | null;
}

/** Makes what an embed shows, with what to do when it goes away. */
export type EmbedCreator = (ctx: EmbedContext) => { el: HTMLElement; dispose(): void };

const embedCreators = new Map<string, EmbedCreator>();

export function addEmbedCreator(extensions: string[], c: EmbedCreator): () => void {
	const exts = extensions.map((e) => e.toLowerCase().replace(/^\./, ''));
	for (const e of exts) embedCreators.set(e, c);
	return () => { for (const e of exts) if (embedCreators.get(e) === c) embedCreators.delete(e); };
}

export function embedCreator(extension: string): EmbedCreator | undefined {
	return embedCreators.get(extension.toLowerCase());
}

// -------------------------------------------------------------------------------------------------
// Live preview

/** On in an editor showing live preview (source mode shows every block as written). */
export const livePreviewActive = Facet.define<boolean, boolean>({ combine: (v) => v.some(Boolean) });

/** A plugin's code block drawn in the editor; its own Component, unloaded with the widget. */
class CodeBlockWidget extends WidgetType {
	constructor(readonly language: string, readonly source: string, readonly from: number) { super(); }
	override eq(other: WidgetType): boolean {
		return other instanceof CodeBlockWidget && other.language === this.language && other.source === this.source;
	}
	toDOM(view: EditorView): HTMLElement {
		const wrap = document.createElement('div');
		wrap.className = `cm-code-block-widget block-language-${this.language}`;
		const edit = wrap.createEl('button', { cls: 'cm-embed-edit clickable-icon', attr: { type: 'button', 'aria-label': 'Show the block\'s text', title: 'Show the block\'s text' } });
		setIcon(edit, 'code');
		edit.addEventListener('mousedown', (e) => e.preventDefault());
		edit.addEventListener('click', (e) => {
			e.preventDefault();
			let pos: number;
			try { pos = view.posAtDOM(wrap); } catch { return; }
			// Into the block's first line of text: the block shows as written while the cursor is in it.
			const line = view.state.doc.lineAt(Math.min(pos, view.state.doc.length));
			const next = line.number < view.state.doc.lines ? view.state.doc.line(line.number + 1).from : line.to;
			view.dispatch({ selection: { anchor: next }, scrollIntoView: true });
			view.focus();
		});
		const body = wrap.createDiv({ cls: 'cm-code-block-body' });
		listenForLeave(view, wrap);
		const component = new Component();
		component.load();
		components.set(wrap, component);
		const info = view.state.field(editorInfoField, false);
		const ctx: MarkdownPostProcessorContext = {
			sourcePath: info?.file?.path ?? '',
			frontmatter: parseFrontMatter(view.state.doc.sliceString(0, Math.min(view.state.doc.length, 20000))),
			docId: String(Math.random()),
			addChild: (c) => component.addChild(c),
			keepDrawn: (next) => { ownWrites.set(wrap, next.trimEnd()); },
		};
		const p = codeBlockProcessor(this.language);
		if (p) {
			try {
				const r = p(this.source, body, ctx);
				if (r instanceof Promise) r.catch((e) => console.error('Code block processor failed', e));
			} catch (e) { console.error('Code block processor failed', e); }
		}
		return wrap;
	}
	/** The block rewritten by its own processor (ctx.keepDrawn): what is drawn stays. */
	override updateDOM(dom: HTMLElement): boolean {
		if (!(dom instanceof HTMLElement) || ownWrites.get(dom) !== this.source.trimEnd() || !dom.classList.contains(`block-language-${this.language}`)) return false;
		ownWrites.delete(dom);
		return true;
	}
	override destroy(dom: HTMLElement): void {
		components.get(dom)?.unload();
		components.delete(dom);
		ownWrites.delete(dom);
	}
	override get estimatedHeight(): number { return 200; }
	/** What the plugin draws handles its own clicks and keys. */
	override ignoreEvent(): boolean { return true; }
}

const components = new WeakMap<HTMLElement, Component>();
/** The text a processor said it is rewriting its block to (ctx.keepDrawn), by the block's element. */
const ownWrites = new WeakMap<HTMLElement, string>();

function build(state: EditorState, language: string): DecorationSet {
	if (!state.facet(livePreviewActive) || !codeBlockProcessor(language)) return Decoration.none;
	const builder = new RangeSetBuilder<Decoration>();
	const doc = state.doc;
	const sel = state.selection.ranges;
	syntaxTree(state).iterate({
		enter: (node) => {
			if (node.name !== 'FencedCode') return;
			const info = node.node.getChild('CodeInfo');
			const lang = info ? doc.sliceString(info.from, info.to).trim().split(/\s+/)[0]!.toLowerCase() : '';
			if (lang !== language) return false;
			const from = doc.lineAt(node.from).from;
			const to = doc.lineAt(node.to).to;
			// While the cursor is in the block (or the selection touches it), its text shows as written. A cursor just
			// before or after it is outside it: a note that starts with a block opens with the cursor there.
			if (sel.some((r) => r.from <= to && r.to >= from && !(r.empty && (r.head === from || r.head === to)))) return false;
			// A block not closed yet is still being written.
			const last = doc.lineAt(node.to).text.trim();
			if (doc.lineAt(node.to).number === doc.lineAt(node.from).number || !/^(`{3,}|~{3,})$/.test(last)) return false;
			const text = node.node.getChild('CodeText');
			const source = text ? doc.sliceString(text.from, text.to) : '';
			builder.add(from, to, Decoration.replace({ widget: new CodeBlockWidget(lang, source, from), block: true }));
			return false;
		},
	});
	return builder.finish();
}

/** A plugin's code blocks in `language` drawn in the editor (live preview). */
export function codeBlockWidgets(language: string): Extension {
	const lang = language.toLowerCase();
	return StateField.define<DecorationSet>({
		create: (state) => build(state, lang),
		update(deco, tr) {
			if (tr.docChanged || tr.selection || tr.reconfigured || syntaxTree(tr.state) !== syntaxTree(tr.startState)) return build(tr.state, lang);
			return deco;
		},
		provide: (f) => EditorView.decorations.from(f),
	});
}

// -------------------------------------------------------------------------------------------------
// The arrow keys, into and out of what a plugin draws

/**
 * The cursor just before or after a drawn block would be drawn as tall as the block, beside it. Instead it is a short
 * line along the block's top or bottom edge (where typing will start a line), and the tall caret is hidden.
 */
const caretBesideBlock = ViewPlugin.fromClass(class {
	private marked: HTMLElement | null = null;
	constructor(private readonly view: EditorView) { this.schedule(); }
	update(u: ViewUpdate): void {
		if (u.selectionSet || u.docChanged || u.focusChanged || u.geometryChanged || u.viewportChanged) this.schedule();
	}
	private schedule(): void {
		this.view.requestMeasure({
			key: this,
			read: (view) => {
				const sel = view.state.selection;
				if (sel.ranges.length !== 1 || !sel.main.empty) return null;
				const edge = blockEdge(view, sel.main.head);
				if (!edge) return null;
				const d = drawn(view).find((x) => x.block && x.from === edge.from);
				const el = d?.content.closest<HTMLElement>('.cm-code-block-widget') ?? null;
				return el ? { el, side: edge.side } : null;
			},
			write: (m) => this.mark(m),
		});
	}
	private mark(m: { el: HTMLElement; side: 'before' | 'after' } | null): void {
		if (this.marked && this.marked !== m?.el) this.marked.classList.remove('is-caret-before', 'is-caret-after');
		this.marked = m?.el ?? null;
		this.view.dom.classList.toggle('cm-caret-beside-block', !!m);
		if (m) {
			m.el.classList.toggle('is-caret-before', m.side === 'before');
			m.el.classList.toggle('is-caret-after', m.side === 'after');
		}
	}
	destroy(): void { this.mark(null); }
});

/**
 * ↑ and ↓ in the text, at a code block or an embed a plugin draws, ask what it drew to take the keyboard: a
 * `reedlight-enter` event (cancellable, `detail.from` 'above' or 'below') on the element the plugin was given. Cancel it
 * to take the keyboard; left alone, the cursor moves on as it would have. To give the keyboard back, dispatch a
 * bubbling, cancellable `reedlight-leave` event (`detail.down`) from inside: the cursor goes to the line after (or before).
 */
export const embedArrowKeys: Extension = [
	Prec.high(keymap.of([
		{ key: 'ArrowDown', run: (v) => enterDrawn(v, true) },
		{ key: 'ArrowUp', run: (v) => enterDrawn(v, false) },
		{ key: 'Enter', run: (v) => atEdge(v, 'enter') },
		{ key: 'Backspace', run: (v) => atEdge(v, 'backspace') },
		{ key: 'Delete', run: (v) => atEdge(v, 'delete') },
	])),
	caretBesideBlock,
	// Typing just before or after a drawn block starts a line of its own, rather than writing into its fences.
	EditorView.inputHandler.of((view, from, to, text) => {
		if (from !== to || !text) return false;
		const edge = blockEdge(view, from);
		if (!edge) return false;
		if (edge.side === 'before') view.dispatch({ changes: { from, insert: `${text}\n` }, selection: { anchor: from + text.length }, scrollIntoView: true, userEvent: 'input.type' });
		else view.dispatch({ changes: { from, insert: `\n${text}` }, selection: { anchor: from + 1 + text.length }, scrollIntoView: true, userEvent: 'input.type' });
		return true;
	}),
];

/** A drawn code block the cursor `pos` is just before (at its first character) or just after (its last). */
function blockEdge(view: EditorView, pos: number): { side: 'before' | 'after'; from: number; to: number } | null {
	for (const d of drawn(view)) {
		if (!d.block) continue;
		if (pos === d.from) return { side: 'before', from: d.from, to: d.to };
		if (pos === d.to) return { side: 'after', from: d.from, to: d.to };
	}
	return null;
}

/**
 * Enter, Backspace and Delete with the cursor just before or after a drawn block: Enter makes a line there (the
 * cursor on it); Backspace after it, or Delete before it, opens its text rather than taking a character of its
 * fences; Backspace before it, or Delete after it, joins a blank line only, else steps to the text beside.
 */
function atEdge(view: EditorView, key: 'enter' | 'backspace' | 'delete'): boolean {
	const sel = view.state.selection.main;
	if (!sel.empty) return false;
	const edge = blockEdge(view, sel.head);
	if (!edge) return false;
	const doc = view.state.doc;
	const at = sel.head;
	if (key === 'enter') {
		if (edge.side === 'before') view.dispatch({ changes: { from: at, insert: '\n' }, selection: { anchor: at }, scrollIntoView: true, userEvent: 'input' });
		else view.dispatch({ changes: { from: at, insert: '\n' }, selection: { anchor: at + 1 }, scrollIntoView: true, userEvent: 'input' });
		return true;
	}
	const into = (key === 'backspace') === (edge.side === 'after');
	if (into) {
		// Into the block's text: the end of its last line of YAML, or of its opening fence.
		const line = edge.side === 'after' ? doc.lineAt(edge.to) : doc.lineAt(edge.from);
		const anchor = edge.side === 'after' ? Math.max(edge.from, line.from - 1) : line.to;
		view.dispatch({ selection: { anchor }, scrollIntoView: true, userEvent: 'select' });
		return true;
	}
	// Out of the block, to the line beside it: a blank one goes, text is only stepped to.
	if (edge.side === 'before') {
		if (at === 0) return true;
		const prev = doc.lineAt(at - 1);
		if (prev.length === 0) view.dispatch({ changes: { from: prev.from, to: at }, selection: { anchor: prev.from }, userEvent: 'delete.backward' });
		else view.dispatch({ selection: { anchor: prev.to }, userEvent: 'select' });
		return true;
	}
	if (at === doc.length) return true;
	const next = doc.lineAt(at + 1);
	if (next.length === 0) view.dispatch({ changes: { from: at, to: next.to }, selection: { anchor: at }, userEvent: 'delete.forward' });
	else view.dispatch({ selection: { anchor: next.from }, userEvent: 'select' });
	return true;
}

/** What a plugin drew in this editor, where it is in the text, and the element the plugin was given. */
function drawn(view: EditorView): { from: number; to: number; content: HTMLElement; block: boolean }[] {
	const out: { from: number; to: number; content: HTMLElement; block: boolean }[] = [];
	for (const el of view.contentDOM.querySelectorAll<HTMLElement>(':scope > .cm-code-block-widget, :scope > .cm-media-embed')) {
		let pos: number;
		try { pos = view.posAtDOM(el); } catch { continue; }
		const block = el.classList.contains('cm-code-block-widget');
		const content = block ? el.querySelector<HTMLElement>(':scope > .cm-code-block-body') : el.firstElementChild instanceof HTMLElement && !el.firstElementChild.classList.contains('cm-embed-edit') ? el.firstElementChild : null;
		if (!content) continue;
		// A code block stands in for its lines; an embed sits below the end of its line.
		if (block) { const b = view.lineBlockAt(pos); out.push({ from: b.from, to: b.to, content, block }); }
		else out.push({ from: pos, to: pos, content, block });
	}
	return out;
}

function enterDrawn(view: EditorView, down: boolean): boolean {
	const sel = view.state.selection.main;
	if (!sel.empty) return false;
	const head = sel.head;
	const target = view.moveVertically(sel, down).head;
	if (target === head) return false;
	const crossed = drawn(view)
		// ↑ from just after a block (its last character) goes into it too.
		.filter((d) => {
			if (!down) return (d.block ? head >= d.to : head > d.to) && target <= d.to;
			if (d.block) return head <= d.from && target >= d.from;
			// An embed sits below its line, whose text is hidden while the cursor is off it: from above that line, ↓
			// goes straight in rather than onto it.
			const line = view.state.doc.lineAt(d.from);
			return head <= d.from && (target > d.from || (head < line.from && target >= line.from));
		})
		.sort((a, b) => (down ? a.from - b.from : b.to - a.to));
	for (const d of crossed) {
		const ask = new CustomEvent('reedlight-enter', { cancelable: true, detail: { from: down ? 'above' : 'below' } });
		if (!d.content.dispatchEvent(ask)) return true;
		break;
	}
	return false;
}

/** `reedlight-leave` from inside `wrap`: the cursor to the line after it (or before), made if the note ends there. */
export function listenForLeave(view: EditorView, wrap: HTMLElement): void {
	wrap.addEventListener('reedlight-leave', (e) => {
		const down = !!(e as CustomEvent<{ down?: boolean }>).detail?.down;
		let pos: number;
		try { pos = view.posAtDOM(wrap); } catch { return; }
		const block = wrap.classList.contains('cm-code-block-widget');
		const range = block ? view.lineBlockAt(pos) : { from: pos, to: pos };
		const doc = view.state.doc;
		e.preventDefault();
		e.stopPropagation();
		if (down) {
			if (range.to < doc.length) view.dispatch({ selection: { anchor: range.to + 1 }, scrollIntoView: true, userEvent: 'select' });
			else view.dispatch({ changes: { from: doc.length, insert: '\n' }, selection: { anchor: doc.length + 1 }, scrollIntoView: true });
		} else if (!block) {
			// Above an embed: the line before its own (whose text shows only with the cursor on it), if there is one.
			const line = doc.lineAt(range.from);
			view.dispatch({ selection: { anchor: line.from > 0 ? line.from - 1 : line.from }, scrollIntoView: true, userEvent: 'select' });
		} else if (range.from > 0) {
			view.dispatch({ selection: { anchor: range.from - 1 }, scrollIntoView: true, userEvent: 'select' });
		} else {
			view.dispatch({ changes: { from: 0, insert: '\n' }, selection: { anchor: 0 }, scrollIntoView: true });
		}
		view.focus();
	});
}
