/**
 * Keeping the page preview and the note in step: where in the pages the cursor is, and where in the note a
 * click on a page goes.
 *
 * The two are matched by footnotes, which both number in reading order (the preview, like Word, gives every
 * reference its own footnote), and by a paragraph's opening words for text without footnotes.
 */
import { type FootnoteScan, scanFootnotes } from '../footnotes';

/** What the preview shows for a place in the note: a footnote, and the paragraph's opening words. */
export interface PreviewTarget {
	/** Index of the footnote (0 = footnote 1) the place is in, or the last one referred to before it. */
	note: number | null;
	/** Whether the place is in the footnote's own text, rather than in the body near its reference. */
	inNote: boolean;
	/** Plain words of the paragraph at the place, to find it in the pages (body text only). */
	words: string | null;
}

/** References as the preview numbers them: in reading order, each its own footnote, those with text only. */
function previewRefs(scan: FootnoteScan): { from: number; to: number; contentFrom: number }[] {
	const out: { from: number; to: number; contentFrom: number }[] = [];
	for (const r of scan.refs) {
		const note = scan.notes.find((n) => n.label === r.label);
		if (note?.def) out.push({ from: r.from, to: r.to, contentFrom: note.def.contentFrom });
	}
	for (const i of scan.inlines) out.push({ from: i.from, to: i.to, contentFrom: i.contentFrom });
	return out.sort((a, b) => a.from - b.from);
}

/** Markdown reduced to its words, as the preview shows them: no marks, references or link targets. */
export function plainWords(s: string): string {
	return s
		.replace(/\[\^[^\]\s]+\]|\^\[[^\]]*\]/g, '')
		.replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[.\]\s+)?|\d+[.)]\s+)/, '')
		.replace(/\\(?=[^\s\w])/g, '')
		.replace(/[*_`~=]+/g, '')
		.replace(/['‘’]/g, '\'')
		.replace(/["“”]/g, '"')
		.replace(/\s+/g, ' ')
		.trim();
}

/** The place in the pages for `offset` in the note. */
export function previewTarget(text: string, offset: number, scan: FootnoteScan = scanFootnotes(text)): PreviewTarget {
	const refs = previewRefs(scan);
	// In a footnote's text: that footnote (the first reference to it).
	const def = scan.defs.find((d) => offset >= d.from && offset <= d.to);
	const inline = scan.inlines.find((i) => offset >= i.from && offset <= i.to);
	const contentFrom = def?.contentFrom ?? inline?.contentFrom;
	if (contentFrom !== undefined) {
		const n = refs.findIndex((r) => r.contentFrom === contentFrom);
		return { note: n >= 0 ? n : null, inNote: true, words: null };
	}
	// In the body: the last reference at or before the cursor, and the paragraph's words.
	let note: number | null = null;
	refs.forEach((r, i) => { if (r.from <= offset) note = i; });
	const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
	const lineEnd = text.indexOf('\n', offset);
	const words = plainWords(text.slice(lineStart, lineEnd < 0 ? text.length : lineEnd));
	return { note, inNote: false, words: words.length >= 12 ? words : null };
}

/** Where the cursor goes for footnote `note` (0 = footnote 1): its text, and the reference to it. */
export function noteSource(text: string, note: number, scan: FootnoteScan = scanFootnotes(text)): { content: number; ref: number } | null {
	const r = previewRefs(scan)[note];
	return r ? { content: r.contentFrom, ref: r.to } : null;
}

/**
 * Where the cursor goes for a paragraph whose text in the preview starts with `words`: the start of the line
 * in the note with the same words. Null if no line matches.
 */
export function paragraphSource(text: string, words: string, scan: FootnoteScan = scanFootnotes(text)): number | null {
	const want = plainWords(words).slice(0, 60);
	if (want.length < 3) return null;
	let at = 0;
	for (const line of text.split('\n')) {
		const inExcluded = scan.excluded.some(([a, b]) => at >= a && at < b);
		const inDef = scan.defs.some((d) => at >= d.from && at <= d.to);
		if (!inExcluded && !inDef && plainWords(line).startsWith(want)) return at + (/^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)?/.exec(line)?.[0].length ?? 0);
		at += line.length + 1;
	}
	return null;
}

/** A paragraph's place in both: its offset in the note, and how far down the pages it is. */
export interface Anchor {
	offset: number;
	y: number;
}

/**
 * Where each paragraph of the pages is in the note, by its opening words: the start of its line, or null if it has
 * none there (an embedded note's, say). Both are in reading order, so words used twice are matched in turn.
 */
export function paragraphSources(text: string, words: string[], scan: FootnoteScan = scanFootnotes(text)): (number | null)[] {
	const lines: { at: number; words: string }[] = [];
	let at = 0;
	for (const line of text.split('\n')) {
		const from = at;
		at += line.length + 1;
		if (scan.excluded.some(([a, b]) => from >= a && from < b) || scan.defs.some((d) => from >= d.from && from <= d.to)) continue;
		const plain = plainWords(line);
		if (plain) lines.push({ at: from, words: plain });
	}
	let next = 0;
	return words.map((w) => {
		const want = plainWords(w).slice(0, 60);
		if (!want) return null;
		const i = lines.findIndex((l, n) => n >= next && l.words.startsWith(want));
		if (i < 0) return null;
		next = i + 1;
		return lines[i]!.at;
	});
}

/** The value of `to` where `from` is `value`, in proportion between the anchors either side. Null with no anchors. */
export function between(anchors: Anchor[], from: keyof Anchor, to: keyof Anchor, value: number): number | null {
	const after = anchors.findIndex((a) => a[from] > value);
	const last = anchors[anchors.length - 1];
	if (!last) return null;
	if (after < 0) return last[to];
	const b = anchors[after]!;
	const a = anchors[after - 1] ?? { offset: 0, y: 0 };
	const span = b[from] - a[from];
	return a[to] + (span > 0 ? (value - a[from]) / span : 0) * (b[to] - a[to]);
}
