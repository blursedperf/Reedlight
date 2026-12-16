/**
 * The trove's list of authorities (Authorities.md), kept by Cite: every source cited, under Cases, Legislation,
 * Treaties or Secondary sources, in alphabetical order, each once, with the notes that cite it:
 *
 *   ## Cases
 *
 *   - *Donoghue v Stevenson* [1932] AC 562 — [[Negligence essay]], [[Duty of care]]
 *
 * It is an ordinary note: lines and sections added by hand are kept, and only the line for the source cited is
 * changed or added. And a citation as it is pasted elsewhere: italics as formatting, not asterisks.
 */
import type { SourceKind } from './types';

export const AUTHORITIES_FILE = 'Authorities.md';

const GROUPS = ['Cases', 'Legislation', 'Treaties', 'Secondary sources'] as const;
export type AuthorityGroup = typeof GROUPS[number];

/** The section a kind of source is listed under. */
export function authorityGroup(kind: SourceKind): AuthorityGroup {
	if (kind === 'case-reported' || kind === 'case-mnc') return 'Cases';
	if (kind === 'legislation') return 'Legislation';
	if (kind === 'treaty') return 'Treaties';
	return 'Secondary sources';
}

const SEP = ' — ';
const HEADING = /^#{1,6}\s/;

/** The same source however it was typed: no italics, quotes or case, single spaces. */
function sameKey(citation: string): string {
	return citation.replace(/\*/g, '').replace(/[‘’']/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Where it sorts: as sameKey, without a leading "The" or quote. */
function sortKey(citation: string): string {
	return sameKey(citation).replace(/^['"‘“]/, '').replace(/^the /, '');
}

function splitEntry(line: string): { citation: string; links: string } {
	const body = line.replace(/^\s*[-*+]\s+/, '');
	const at = body.lastIndexOf(SEP);
	return at === -1 || !body.slice(at).includes('[[') ? { citation: body, links: '' } : { citation: body.slice(0, at), links: body.slice(at + SEP.length) };
}

/**
 * The list with one more citation: added in its place (and its section made if need be), or, when the source is
 * there already, given the citing note if it is not listed yet. `citation` is the full citation (Markdown, no
 * pinpoint); `note` the citing note's link text, if any.
 */
export function addToAuthorities(text: string, entry: { kind: SourceKind; citation: string; note?: string }): string {
	const group = authorityGroup(entry.kind);
	const link = entry.note ? `[[${entry.note}]]` : '';
	const line = `- ${entry.citation.trim()}${link ? `${SEP}${link}` : ''}`;
	const lines = text.replace(/\s+$/, '').split('\n');
	if (lines.length === 1 && lines[0] === '') lines.length = 0;
	const headingAt = lines.findIndex((l) => new RegExp(`^##\\s+${group}\\s*$`, 'i').test(l.trim()));

	if (headingAt === -1) {
		// A new section, before the first that comes after it in the usual order (or at the end).
		const later = GROUPS.slice(GROUPS.indexOf(group) + 1);
		const before = lines.findIndex((l) => later.some((g) => new RegExp(`^##\\s+${g}\\s*$`, 'i').test(l.trim())));
		const block = [`## ${group}`, '', line, ''];
		if (before === -1) {
			if (lines.length) lines.push('');
			lines.push(...block);
		} else lines.splice(before, 0, ...block);
		return `${lines.join('\n').replace(/\n+$/, '')}\n`;
	}

	let end = lines.length;
	for (let i = headingAt + 1; i < lines.length; i++) if (HEADING.test(lines[i]!)) { end = i; break; }
	const entries: number[] = [];
	for (let i = headingAt + 1; i < end; i++) if (/^\s*[-*+]\s+/.test(lines[i]!)) entries.push(i);

	const key = sameKey(entry.citation);
	const found = entries.find((i) => sameKey(splitEntry(lines[i]!).citation) === key);
	if (found !== undefined) {
		if (!link) return text;
		const { citation, links } = splitEntry(lines[found]!);
		if (links.includes(link)) return text;
		lines[found] = `- ${citation}${SEP}${links ? `${links}, ${link}` : link}`;
		return `${lines.join('\n')}\n`;
	}
	const sk = sortKey(entry.citation);
	const after = entries.find((i) => sortKey(splitEntry(lines[i]!).citation) > sk);
	if (after !== undefined) lines.splice(after, 0, line);
	else if (entries.length) lines.splice(entries[entries.length - 1]! + 1, 0, line);
	else {
		// An empty section: under its heading, with a blank line either side.
		lines.splice(headingAt + 1, 0, '', line);
		if (headingAt + 3 < lines.length && lines[headingAt + 3]!.trim() !== '') lines.splice(headingAt + 3, 0, '');
	}
	return `${lines.join('\n')}\n`;
}

/** A citation (Markdown with *italics*) as plain text: the words without the asterisks. */
export function citationText(markdown: string): string {
	return markdown.replace(/\*/g, '');
}

/** A citation as HTML for pasting into a word processor: its *italics* in italics. */
export function citationHtml(markdown: string): string {
	const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	return markdown.split('*').map((part, i) => (i % 2 ? `<em>${esc(part)}</em>` : esc(part))).join('');
}
