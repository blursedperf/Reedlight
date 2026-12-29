/**
 * Live preview: Markdown is shown formatted while you write. Formatting marks are hidden, links show
 * their text, bullets, task boxes and rules are drawn. Only what the cursor (or a selection) touches shows
 * its Markdown as written, so it can be edited: one **bold** word, one link, one list marker — the rest of
 * its line stays formatted. A mark shows when the cursor is next to one of its characters and hides once it moves
 * away: line-start marks (# and >) too, so a heading being written reads as a heading. Rules show on the lines that
 * hold the cursor.
 *
 * List items are laid out as in reading view: each level indented by --list-indent, the marker in the
 * space before the text, and wrapped lines under the text (not under the marker).
 *
 * A footnote's reference ([^1]) shows as its number, raised, as in reading view, until the cursor touches it; a
 * footnote's own text starts "1." in place of "[^1]:" in the same way (its text is left as written: the AGLC4 plugin
 * underlines and edits it).
 *
 * Only the pane being worked in shows Markdown at its cursor: a note in another pane is fully formatted, wherever
 * its cursor was left. An editor outside the panes (a hover preview) counts as being worked in.
 */
import { parseCallout } from './callouts';
import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import { type EditorState, type Extension, StateEffect } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
import { isImage } from './attachments';
import { isMedia } from './media';
import { type PropertySource, propertiesPreview } from './properties-editor';
import { tablePreview } from './tables-editor';
import { livePreviewActive } from './code-blocks';
import { createTaskBox, nextTaskState, taskState } from './task-states';

export interface LivePreviewOptions {
	/** Open a link clicked in the formatted text. */
	onOpenLink(link: { type: 'wiki' | 'url'; target: string }, newLeaf: boolean): void;
	/**
	 * Whether an `![[embed]]` shows something below its line (a picture or a player whose file exists). Only
	 * then is its text hidden; an embed of a missing file stays as written, so it can be seen and fixed.
	 * Without it, pictures and recordings are assumed to show.
	 */
	embedShows?(target: string): boolean;
	/** Property names and values used in the trove, suggested while editing a note's properties. */
	properties?: PropertySource;
}

const hide = Decoration.replace({});
/**
 * Hidden syntax with text straight after it ("]]." or "**,"). A replacement leaves CodeMirror's widget buffers
 * (inline images) in the line, where the browser may break it, so the full stop wraps onto a line of its own.
 * A hidden mark leaves nothing to break at. Only on lines not being edited, so the cursor never meets it.
 */
const hideInline = Decoration.mark({ class: 'cm-lp-hidden' });
/** A line holding only embeds (and spaces). */
const EMBEDS_ONLY = /^\s*(?:!\[\[[^\]\n]+\]\]\s*)+$/;

/** A footnote's reference, drawn as its number (the order its first reference has in the note), raised. */
class FootnoteRefWidget extends WidgetType {
	constructor(readonly n: number, readonly label: string) { super(); }
	override eq(other: FootnoteRefWidget): boolean { return other.n === this.n && other.label === this.label; }
	toDOM(): HTMLElement {
		const el = document.createElement('sup');
		el.className = 'cm-lp-footnote';
		el.textContent = String(this.n);
		el.title = `Footnote ${this.n}`;
		return el;
	}
	override ignoreEvent(): boolean { return false; }
}

/** The start of a footnote's own text ("[^1]: "), drawn as its number: "1.". */
class FootnoteDefWidget extends WidgetType {
	constructor(readonly n: number) { super(); }
	override eq(other: FootnoteDefWidget): boolean { return other.n === this.n; }
	toDOM(): HTMLElement {
		const el = document.createElement('span');
		el.className = 'cm-lp-footnote-def';
		el.textContent = `${this.n}.`;
		return el;
	}
	override ignoreEvent(): boolean { return false; }
}

/** Footnote numbers by label, in the order of each label's first reference, per immutable document. */
const footnoteCache = new WeakMap<EditorState['doc'], Map<string, number>>();

function footnoteNumbers(doc: EditorState['doc']): Map<string, number> {
	let nums = footnoteCache.get(doc);
	if (!nums) {
		nums = new Map();
		for (const m of doc.toString().matchAll(/\[\^([^\]\s]+)\](?!:)/g)) if (!nums.has(m[1]!)) nums.set(m[1]!, nums.size + 1);
		footnoteCache.set(doc, nums);
	}
	return nums;
}

/** Reading view's bullets, by level: disc, circle, square, then again. */
const BULLETS = ['•', '◦', '▪'];

class BulletWidget extends WidgetType {
	constructor(readonly depth: number) { super(); }
	override eq(o: BulletWidget): boolean { return o.depth === this.depth; }
	toDOM(): HTMLElement {
		const s = document.createElement('span');
		s.className = 'cm-lp-bullet cm-lp-list-slot';
		s.textContent = BULLETS[(this.depth - 1) % BULLETS.length]!;
		return s;
	}
}

/** A list item's indentation, drawn as its levels (whatever mix of tabs and spaces it was typed with). */
class IndentWidget extends WidgetType {
	constructor(readonly levels: number) { super(); }
	override eq(o: IndentWidget): boolean { return o.levels === this.levels; }
	toDOM(): HTMLElement {
		const s = document.createElement('span');
		s.className = 'cm-lp-list-indent';
		s.style.setProperty('--lp-levels', String(this.levels));
		return s;
	}
}

class CheckboxWidget extends WidgetType {
	/** `ch` is the character between the brackets: the box draws its state, and a click moves it to the next. */
	constructor(readonly ch: string, readonly pos: number) { super(); }
	override eq(o: CheckboxWidget): boolean { return o.ch === this.ch && o.pos === this.pos; }
	toDOM(view: EditorView): HTMLElement {
		// In the list marker's place, as a bullet is.
		const slot = document.createElement('span');
		slot.className = 'cm-lp-list-slot cm-lp-task-slot';
		const box = slot.appendChild(createTaskBox(this.ch, 'cm-lp-task'));
		box.title = `${taskState(this.ch).name}: click for ${taskState(nextTaskState(this.ch)).name.toLowerCase()}`;
		box.addEventListener('mousedown', (e) => e.preventDefault());
		box.addEventListener('click', (e) => {
			e.preventDefault();
			// The marker is "[c]" at pos: change the middle character.
			view.dispatch({ changes: { from: this.pos + 1, to: this.pos + 2, insert: nextTaskState(this.ch) }, userEvent: 'input.toggle' });
		});
		return slot;
	}
	override ignoreEvent(): boolean { return false; }
}

/** The heading of a callout with no title of its own: its kind. */
class CalloutNameWidget extends WidgetType {
	constructor(readonly name: string) { super(); }
	override eq(o: CalloutNameWidget): boolean { return o.name === this.name; }
	toDOM(): HTMLElement {
		const s = document.createElement('span');
		s.textContent = this.name;
		return s;
	}
	override ignoreEvent(): boolean { return false; }
}

class RuleWidget extends WidgetType {
	override eq(): boolean { return true; }
	toDOM(): HTMLElement {
		const s = document.createElement('span');
		s.className = 'cm-lp-hr';
		return s;
	}
}

/** Lines that hold the cursor or part of a selection: shown as written. */
function activeLines(state: EditorState): Set<number> {
	const lines = new Set<number>();
	for (const r of state.selection.ranges) {
		const a = state.doc.lineAt(r.from).number;
		const b = state.doc.lineAt(r.to).number;
		for (let n = a; n <= b; n++) lines.add(n);
	}
	return lines;
}

/** Cached %% comment %% ranges per immutable CodeMirror document, avoiding doc.toString() on cursor moves. */
const commentCache = new WeakMap<EditorState['doc'], [number, number][]>();

function commentRanges(doc: EditorState['doc']): [number, number][] {
	let comments = commentCache.get(doc);
	if (!comments) {
		comments = [];
		const all = doc.toString();
		for (const m of all.matchAll(/%%[\s\S]*?(?:%%|$)/g)) if (m[0].length) comments.push([m.index, m.index + m[0].length]);
		commentCache.set(doc, comments);
	}
	return comments;
}

/** Sent to every note's editor when the active pane changes, so each redraws as worked in or not. */
export const paneChanged = StateEffect.define<null>();

/** Whether `view` is in the pane being worked in (or in no pane at all, as a hover preview's editor is). */
export function inActivePane(view: EditorView): boolean {
	const leaf = view.dom.closest('.workspace-leaf');
	return !leaf || leaf.classList.contains('mod-active');
}

function build(view: EditorView, opts: LivePreviewOptions): DecorationSet {
	const { state } = view;
	const doc = state.doc;
	const worked = inActivePane(view);
	// In another pane nothing counts as touched by the cursor, so everything shows formatted.
	const active = worked ? activeLines(state) : new Set<number>();
	const ranges = worked ? state.selection.ranges : [];
	/** Whether the cursor or a selection touches from..to (its edges included): then it shows as written. */
	const touches = (from: number, to: number) => ranges.some((r) => r.from <= to && r.to >= from);
	const lineActive = (pos: number) => active.has(doc.lineAt(pos).number);
	// %% comments %% are shown as written.
	const comments = commentRanges(doc);
	const inComment = (pos: number) => comments.some(([a, b]) => pos >= a && pos < b);
	const items: { from: number; to: number; deco: Decoration }[] = [];
	const lines = new Map<number, { cls: string[]; style: string[] }>();
	/**
	 * A line-start mark ("# ", "> "): hidden unless the cursor touches it. On a line being edited it is replaced, not
	 * hidden by a mark, so the cursor beside it is drawn where the text starts.
	 */
	const lineStart = (from: number, to: number) => {
		if (touches(from, to)) return;
		if (lineActive(from)) items.push({ from, to, deco: hide });
		else add(from, to, hide);
	};
	const add = (from: number, to: number, deco: Decoration) => {
		if (!(to > from || (to === from && (deco.spec as { widget?: unknown }).widget))) return;
		// Hidden syntax with text straight after it: a mark, not a replacement (see hideInline). The cursor never
		// meets it, as what it belongs to shows as written once the cursor touches it.
		if (deco === hide && to < doc.length && /\S/.test(doc.sliceString(to, to + 1))) deco = hideInline;
		items.push({ from, to, deco });
	};
	const line = (pos: number, cls: string, style?: string) => {
		const at = doc.lineAt(pos).from;
		const l = lines.get(at) ?? { cls: [], style: [] };
		if (!l.cls.includes(cls)) l.cls.push(cls);
		if (style) l.style.push(style);
		lines.set(at, l);
	};

	for (const { from, to } of view.visibleRanges) {
		syntaxTree(state).iterate({
			from,
			to,
			enter: (node) => {
				const name = node.name;
				if (name === 'Frontmatter' || name === 'FencedCode' || name === 'CodeBlock' || name === 'Table') return false;
				// The larger headings' lines: room under them, and a rule if Settings asks (also while being edited).
				const level = /^ATXHeading([1-3])$/.exec(name)?.[1];
				if (level) line(node.from, `cm-lp-h${level}`);
				if (inComment(node.from)) return;
				switch (name) {
					case 'HeaderMark': {
						// "# " before the heading text.
						const after = doc.sliceString(node.to, node.to + 1) === ' ' ? 1 : 0;
						lineStart(node.from, node.to + after);
						break;
					}
					case 'EmphasisMark':
					case 'StrikethroughMark':
					case 'CodeMark': {
						const parent = node.node.parent;
						if (!parent || parent.name === 'FencedCode') break;
						if (!touches(parent.from, parent.to)) add(node.from, node.to, hide);
						break;
					}
					case 'Blockquote':
						callout(node.node);
						break;
					case 'QuoteMark': {
						line(node.from, 'cm-lp-quote');
						const after = doc.sliceString(node.to, node.to + 1) === ' ' ? 1 : 0;
						lineStart(node.from, node.to + after);
						break;
					}
					case 'ListMark':
						listItem(node.node);
						break;
					case 'TaskMarker': {
						const ch = doc.sliceString(node.from + 1, node.from + 2);
						const state = taskState(ch);
						if (state.closed) add(node.to, doc.lineAt(node.to).to, Decoration.mark({ class: state.cancelled ? 'cm-lp-task-done is-cancelled' : 'cm-lp-task-done' }));
						if (touches(node.from, node.to)) break;
						add(node.from, node.to, Decoration.replace({ widget: new CheckboxWidget(ch, node.from) }));
						// The space after the box: the box fills the marker's place, as a bullet does.
						if (doc.sliceString(node.to, node.to + 1) === ' ') add(node.to, node.to + 1, hide);
						break;
					}
					case 'HorizontalRule':
						if (!lineActive(node.from)) add(node.from, node.to, Decoration.replace({ widget: new RuleWidget() }));
						break;
					case 'Link': {
						if (touches(node.from, node.to)) return false;
						// [text](url "title"): show the text as a link.
						const marks = node.node.getChildren('LinkMark');
						const url = node.node.getChild('URL');
						if (marks.length >= 2 && url) {
							const open = marks[0]!;
							const close = marks[1]!;
							const href = doc.sliceString(url.from, url.to);
							add(open.from, open.to, hide);
							add(open.to, close.from, Decoration.mark({ class: 'cm-lp-link', attributes: { 'data-href': href, 'data-kind': /^[a-z][a-z0-9+.-]*:/i.test(href) ? 'url' : 'wiki' } }));
							add(close.from, node.to, hide);
						}
						return false;
					}
					case 'Image': {
						if (touches(node.from, node.to)) return false;
						const url = node.node.getChild('URL');
						if (url && (isImage(doc.sliceString(url.from, url.to)) || isMedia(doc.sliceString(url.from, url.to)))) add(node.from, node.to, hide);
						return false;
					}
				}
				return undefined;
			},
		});

		// Things the Markdown parser does not know: [[wikilinks]], ![[embeds]], ==highlights==, footnote references.
		const text = doc.sliceString(from, to);
		const numbers = footnoteNumbers(doc);
		for (const m of text.matchAll(/\[\^([^\]\s]+)\](?!:)/g)) {
			const start = from + m.index;
			const end = start + m[0].length;
			const n = numbers.get(m[1]!);
			if (!n || touches(start, end) || inComment(start) || insideCode(state, start)) continue;
			add(start, end, Decoration.replace({ widget: new FootnoteRefWidget(n, m[1]!) }));
		}
		// A footnote's own text: "[^1]:" shows as "1." (a footnote nothing refers to keeps its label, as written).
		for (const m of text.matchAll(/^\[\^([^\]\s]+)\]:/gm)) {
			const start = from + m.index;
			const end = start + m[0].length;
			const n = numbers.get(m[1]!);
			if (!n || doc.lineAt(start).from !== start || touches(start, end) || inComment(start) || insideCode(state, start)) continue;
			add(start, end, Decoration.replace({ widget: new FootnoteDefWidget(n) }));
		}
		for (const m of text.matchAll(/(!?)\[\[([^\]\n|]+)(?:\|([^\]\n]*))?\]\]|==([^=\n]+)==/g)) {
			const start = from + m.index;
			const end = start + m[0].length;
			if (inComment(start) || insideCode(state, start)) continue;
			if (m[4] !== undefined) {
				if (touches(start, end)) continue;
				add(start, start + 2, hide);
				add(end - 2, end, hide);
				continue;
			}
			const target = m[2]!.trim();
			if (m[1] === '!') {
				// A picture or a player shows below the line: hide its embed text, and when the line holds
				// nothing else, the empty line too (the player then sits where the line was). That line shows
				// again while it holds the cursor.
				const bare = target.replace(/[#^].*$/, '');
				const shows = opts.embedShows ? opts.embedShows(target) : isImage(bare) || isMedia(bare);
				if (!shows) continue;
				const l = doc.lineAt(start);
				if (EMBEDS_ONLY.test(l.text)) {
					if (lineActive(start)) continue;
					// Nothing else on the line: hide it without widget buffers, so it takes no height at all.
					add(start, end, hideInline);
					line(start, 'cm-lp-embed-line');
				} else if (!touches(start, end)) add(start, end, hide);
				continue;
			}
			if (touches(start, end)) continue;
			const textFrom = m[3] !== undefined ? start + 2 + m[2]!.length + 1 : start + 2;
			add(start, textFrom, hide);
			add(textFrom, end - 2, Decoration.mark({ class: 'cm-lp-link cm-lp-wikilink', attributes: { 'data-href': target, 'data-kind': 'wiki' } }));
			add(end - 2, end, hide);
		}
	}

	/** A quote that is a callout: its lines in the kind's colour, its first line as a heading. */
	function callout(quote: SyntaxNode) {
		const first = doc.lineAt(quote.from);
		const mark = /^>[ \t]?/.exec(doc.sliceString(quote.from, first.to));
		if (!mark) return;
		const at = quote.from + mark[0].length;
		const found = parseCallout(doc.sliceString(at, first.to));
		if (!found) return;
		for (let n = first.number; n <= doc.lineAt(quote.to).number; n++) line(doc.line(n).from, `cm-lp-callout mod-${found.kind}`);
		line(first.from, 'cm-lp-callout-title');
		const end = at + found.length;
		if (touches(at, end)) return;
		// No title: the kind stands for one.
		if (doc.sliceString(end, first.to).trim() === '') add(at, end, Decoration.replace({ widget: new CalloutNameWidget(found.name) }));
		else add(at, end, hide);
	}

	/**
	 * A list item's line: its indentation drawn as levels, its marker in the space before the text (a bullet
	 * for the level, the number as written, or the task box), and wrapped lines under the text. The marker
	 * shows as written while the cursor touches it, in the same space, so the text does not move.
	 */
	function listItem(mark: SyntaxNode) {
		const item = mark.parent;
		const list = item?.parent;
		if (!item || !list || (list.name !== 'BulletList' && list.name !== 'OrderedList')) return;
		const l = doc.lineAt(mark.from);
		const lead = doc.sliceString(l.from, mark.from);
		// Inside a quote ("> - item") the quote's own marks come first: leave the line's layout alone.
		if (/\S/.test(lead)) {
			if (list.name === 'BulletList' && !touches(mark.from, mark.to) && !item.getChild('Task')) add(mark.from, mark.to, Decoration.replace({ widget: new BulletWidget(1) }));
			return;
		}
		let depth = 0;
		for (let n: SyntaxNode | null = list; n; n = n.parent) if (n.name === 'BulletList' || n.name === 'OrderedList') depth++;
		const task = list.name === 'BulletList' && !!item.getChild('Task');
		line(l.from, 'cm-lp-li', `--lp-depth: ${depth}`);
		if (lead.length > 0) add(l.from, mark.from, Decoration.replace({ widget: new IndentWidget(depth - 1) }));
		const space = doc.sliceString(mark.to, mark.to + 1) === ' ' ? 1 : 0;
		if (touches(mark.from, mark.to) || list.name === 'OrderedList') {
			// As written ("- ", "1. "), in the marker's space.
			add(mark.from, mark.to + space, Decoration.mark({ class: `cm-lp-list-slot${list.name === 'OrderedList' ? ' cm-lp-list-number' : ''}` }));
		} else if (task) add(mark.from, mark.to + space, hide);
		else add(mark.from, mark.to + space, Decoration.replace({ widget: new BulletWidget(depth) }));
	}

	for (const [pos, l] of lines) {
		const spec: { class: string; attributes?: Record<string, string> } = { class: l.cls.join(' ') };
		if (l.style.length) spec.attributes = { style: l.style.join('; ') };
		items.push({ from: pos, to: pos, deco: Decoration.line(spec) });
	}
	// CodeMirror orders them (line decorations, widgets and marks at one position) itself.
	return Decoration.set(items.map((it) => it.deco.range(it.from, it.to)), true);
}

function insideCode(state: EditorState, pos: number): boolean {
	let n: { name: string; parent: unknown } | null = syntaxTree(state).resolveInner(pos, 1) as unknown as { name: string; parent: unknown };
	while (n) {
		if (n.name === 'InlineCode' || n.name === 'FencedCode' || n.name === 'CodeBlock' || n.name === 'Frontmatter') return true;
		n = n.parent as typeof n;
	}
	return false;
}

/** The live preview extension. */
/**
 * Scrolling to a line that holds only embeds (hidden under its picture, player or database, with no height):
 * CodeMirror finds no place on screen for it and does not scroll at all. This scrolls by the line's place in the
 * document instead. Every other line is left to CodeMirror. (A scroll handler runs while the editor is being laid
 * out, so it may not ask for screen positions: the line's block and the document's top are what it can read.)
 */
const scrollToEmbedLine = EditorView.scrollHandler.of((view, range, options) => {
	if (!EMBEDS_ONLY.test(view.state.doc.lineAt(range.head).text)) return false;
	const block = view.lineBlockAt(range.head);
	const scroller = view.scrollDOM;
	// The line's top within the scroller's content.
	const top = view.documentTop - scroller.getBoundingClientRect().top + scroller.scrollTop + block.top;
	const bottom = top + block.height;
	const height = scroller.clientHeight;
	const margin = options.yMargin;
	let to: number | null;
	switch (options.y) {
		case 'start': to = top - margin; break;
		case 'end': to = bottom - height + margin; break;
		case 'center': to = (top + bottom) / 2 - height / 2; break;
		default: to = top < scroller.scrollTop ? top - margin : bottom > scroller.scrollTop + height ? bottom - height + margin : null;
	}
	if (to !== null) scroller.scrollTop = Math.max(0, to);
	return true;
});

export function livePreview(opts: LivePreviewOptions): Extension {
	const plugin = ViewPlugin.fromClass(class {
		decorations: DecorationSet;
		constructor(view: EditorView) { this.decorations = build(view, opts); }
		update(u: ViewUpdate) {
			if (u.docChanged || u.viewportChanged || u.selectionSet || syntaxTree(u.startState) !== syntaxTree(u.state)
				|| u.transactions.some((t) => t.effects.some((e) => e.is(paneChanged)))) {
				this.decorations = build(u.view, opts);
			}
		}
	}, { decorations: (v) => v.decorations });

	const clicks = EditorView.domEventHandlers({
		mousedown(e) {
			// A plain click on a formatted link opens it (Ctrl/Cmd for a new tab).
			// Ctrl/Cmd-click is the editor's own link handler (it works in source mode too).
			if (e.button !== 0 || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return false;
			const el = (e.target as HTMLElement).closest<HTMLElement>('.cm-lp-link');
			if (!el?.dataset.href) return false;
			e.preventDefault();
			opts.onOpenLink({ type: el.dataset.kind === 'url' ? 'url' : 'wiki', target: el.dataset.href }, false);
			return true;
		},
	});

	return [plugin, clicks, propertiesPreview(opts.properties), tablePreview(opts.onOpenLink), livePreviewActive.of(true), EditorView.editorAttributes.of({ class: 'is-live-preview' }), scrollToEmbedLine];
}
