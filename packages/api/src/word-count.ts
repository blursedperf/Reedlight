/**
 * The status bar's word count, and what plugins may leave out of it (Plugin.registerWordCountFilter): AGLC4, for
 * one, can leave footnotes out, as word limits for law assignments often do.
 */
import type { TFile } from './files';

/** Text to count in `file` (or in a selection of it): return it with whatever should not count taken out. */
export type WordCountFilter = (text: string, file: TFile | null) => string;

const filters = new Set<WordCountFilter>();

/** Add a filter; the returned function takes it away again. */
export function addWordCountFilter(filter: WordCountFilter): () => void {
	filters.add(filter);
	return () => { filters.delete(filter); };
}

/** `text` with every filter applied (a filter that fails is skipped, so the count still shows). */
export function countableText(text: string, file: TFile | null): string {
	let out = text;
	for (const f of filters) {
		try { out = f(out, file); } catch (e) { console.error('A word count filter failed', e); }
	}
	return out;
}

/** The words in `text`: runs of letters and digits, with apostrophes and hyphens inside them. */
export function countWords(text: string): number {
	return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
}
