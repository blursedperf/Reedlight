/**
 * The Jetty's decisions that do not need a screen, kept pure so they are unit-tested: reading the prefix
 * off the input, choosing the plank to open from where the cursor is, and grouping results.
 */
import type { SearchResult } from './jetty-registry';
import type { HeadingHit, IndexedHeading, NameHit, TextHit } from './search-index';

export const JETTY_PREFIXES = ['>', '@', '#', '/', '?', '+', ','] as const;

/** A plugin's own prefix: one character that is not a letter, digit or space, and not one of the Jetty's. */
export const isPluginPrefix = (p: string): boolean => p.length === 1 && !/[\p{L}\p{N}\s]/u.test(p) && !(JETTY_PREFIXES as readonly string[]).includes(p);

/** "> new note" → { prefix: '>', text: 'new note' }. `extra`: prefixes plugins' search providers answer. */
export function parsePrefix(input: string, extra: readonly string[] = []): { prefix: string; text: string } {
	const first = input.charAt(0);
	if ((JETTY_PREFIXES as readonly string[]).includes(first) || (isPluginPrefix(first) && extra.includes(first))) return { prefix: first, text: input.slice(1).trim() };
	return { prefix: '', text: input.trim() };
}

/** Words that start a sentence before a case name, not part of it. */
const LEAD_WORDS = new Set(['In', 'See', 'Cf', 'Also', 'But', 'And', 'As', 'Following', 'Unlike', 'Like', 'Under', 'Applying', 'Compare', 'Contra', 'Since', 'After', 'Before', 'Per']);
const NAME_WORD = String.raw`(?:[A-Z][\w'’&.()-]*|of|the|and|for|de|van|von)`;
const CASE_NAME = new RegExp(String.raw`${NAME_WORD}(?: ${NAME_WORD}){0,6} v ${NAME_WORD}(?: (?:${NAME_WORD}|\[No \d+\]))*`, 'g');

/** The case name ("Mabo v Queensland [No 2]") at `ch` in `line`, if the cursor is on one. */
export function caseNameAt(line: string, ch: number): string | null {
	for (const m of line.matchAll(CASE_NAME)) {
		const from = m.index;
		const to = from + m[0].length;
		if (ch < from || ch > to) continue;
		const words = m[0].split(' ');
		while (words.length > 3 && LEAD_WORDS.has(words[0]!)) words.shift();
		while (words.length > 3 && /^[a-z]/.test(words[words.length - 1]!)) words.pop();
		const name = words.join(' ');
		return / v /.test(name) && !name.startsWith('v ') ? name : null;
	}
	return null;
}

/** Whether the cursor is in a footnote: a definition line ("[^1]: …") or an inline footnote (^[…]). */
export function inFootnote(line: string, ch: number): boolean {
	if (/^ {0,3}\[\^[^\]\n]+\]:/.test(line)) return true;
	for (const m of line.matchAll(/\^\[[^\]\n]*\]?/g)) if (ch > m.index && ch <= m.index + m[0].length) return true;
	return false;
}

/** Which plank to open from the cursor: Authorities on a case name, Cite in a footnote, else none. */
export function contextPlank(line: string, ch: number): { plank: 'authorities'; focus: string } | { plank: 'cite' } | null {
	if (inFootnote(line, ch)) return { plank: 'cite' };
	const name = caseNameAt(line, ch);
	return name ? { plank: 'authorities', focus: name } : null;
}

/** Group heading order for the unprefixed search. Other types follow, alphabetically. */
const TYPE_ORDER = ['In the Jetty', 'In Trove', 'Prefixes', 'Recently used', 'Notes', 'Folders', 'Headings', 'Authorities', 'In notes', 'Commands', 'Tags', 'Settings', 'Search', 'Jetty', 'Edit', 'View', 'Layout', 'Trove', 'App', 'Shortcuts', 'New note'];

/**
 * Results grouped by type, best first within a group, groups in a fixed order; `perGroup` limits each
 * group (the unprefixed search shows a few of each).
 */
export function groupResults(results: SearchResult[], perGroup = Infinity, totals: Record<string, number> = {}): { type: string; items: SearchResult[]; total: number }[] {
	const by = new Map<string, SearchResult[]>();
	for (const r of results) {
		const list = by.get(r.type) ?? [];
		list.push(r);
		by.set(r.type, list);
	}
	// Known groups in order, then any others A–Z, then "New note" last of all.
	const rank = (t: string) => (t === 'New note' ? TYPE_ORDER.length + 1 : (() => { const i = TYPE_ORDER.indexOf(t); return i === -1 ? TYPE_ORDER.length : i; })());
	return [...by.entries()]
		.sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
		.map(([type, items]) => {
			const sorted = [...items].sort((x, y) => (y.score ?? 0) - (x.score ?? 0));
			return { type, items: sorted.slice(0, perGroup), total: Math.max(items.length, totals[type] ?? 0) };
		});
}

/** Clamp the Jetty's height (a fraction of the window) to 20–60 %. */
export function clampHeight(f: number): number {
	return Math.min(0.8, Math.max(0.2, Math.round(f * 100) / 100));
}

/** Merge what providers returned (plain lists or lists with totals). */
export function mergeResults(lists: (SearchResult[] | { results: SearchResult[]; totals?: Record<string, number> })[]): { results: SearchResult[]; totals: Record<string, number> } {
	const results: SearchResult[] = [];
	const totals: Record<string, number> = {};
	for (const l of lists) {
		if (Array.isArray(l)) { results.push(...l); continue; }
		results.push(...l.results);
		for (const [k, v] of Object.entries(l.totals ?? {})) totals[k] = (totals[k] ?? 0) + v;
	}
	return { results, totals };
}

/** One deduplicated note match in the Jetty's unified Notes group (best match for that note wins). */
export type ConsolidatedNoteHit =
	| { kind: 'name'; path: string; score: number }
	| { kind: 'heading'; path: string; score: number; heading: IndexedHeading }
	| { kind: 'text'; path: string; score: number; line: number; snippet: string; ranges: [number, number][] };

export interface ConsolidateNoteInput {
	names?: { hits: NameHit[]; total: number };
	headings?: { hits: HeadingHit[]; total: number };
	text?: { hits: TextHit[]; total: number };
}

/**
 * Consolidate title, heading and full-text matches into one list with at most one row per note.
 * Tiers keep direct title matches first, then heading matches, then full-text matches, then weak fuzzy title matches.
 */
export function consolidateNoteHits(input: ConsolidateNoteInput): { hits: ConsolidatedNoteHit[]; total: number } {
	const byPath = new Map<string, ConsolidatedNoteHit>();
	const put = (hit: ConsolidatedNoteHit) => {
		const prev = byPath.get(hit.path);
		if (!prev || hit.score > prev.score) byPath.set(hit.path, hit);
	};
	for (const h of input.names?.hits ?? []) {
		const score = h.score >= 500 ? 30_000 + h.score : h.score;
		put({ kind: 'name', path: h.path, score });
	}
	for (const h of input.headings?.hits ?? []) {
		put({ kind: 'heading', path: h.path, score: 20_000 + h.score, heading: h.heading });
	}
	for (const h of input.text?.hits ?? []) {
		put({ kind: 'text', path: h.path, score: 10_000 + h.score, line: h.line, snippet: h.snippet, ranges: h.ranges });
	}
	const hits = [...byPath.values()].sort((a, b) => b.score - a.score);
	const total = Math.max(byPath.size, input.names?.total ?? 0, input.text?.total ?? 0);
	return { hits, total };
}
