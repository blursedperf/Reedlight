/**
 * The text of a note's export: words blacked out, and links to its attachments led to the copies exported beside it.
 * No interface and no files, so it can be tested on its own. export-note.ts does the rest.
 */
import { type EmbedCache, parseMetadata } from '@ragstone/api';

export interface RedactOptions { comments: boolean; frontmatter: boolean; words: string[] }

/** Black out the listed words or phrases. */
export function blackOut(text: string, words: string[]): string {
	let out = text;
	for (const w of words.map((x) => x.trim()).filter(Boolean)) {
		const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
		out = out.replace(re, (m) => '█'.repeat(Math.max(3, m.length)));
	}
	return out;
}

/** Leave out the frontmatter and comments, as chosen. */
export function strip(text: string, o: RedactOptions): string {
	let out = text;
	if (o.frontmatter) out = out.replace(/^---\n[\s\S]*?\n---\n?/, '');
	if (o.comments) out = out.replace(/%%[\s\S]*?(?:%%|$)/g, '').replace(/<!--[\s\S]*?-->/g, '');
	return out;
}

/** What a link leads to: an attachment (its path in the trove), something else that cannot be shown there, or a note or nothing. */
export type Target = { attachment: string } | 'other' | null;

export interface ExportLink { link: EmbedCache; embed: boolean; path: string; subpath: string; shown: string }

/** The links in `text` to attachments, and the embeds of anything else, in order. */
export function exportLinks(text: string, find: (path: string) => Target): ExportLink[] {
	const meta = parseMetadata(text);
	const out: ExportLink[] = [];
	const add = (link: EmbedCache, embed: boolean) => {
		const cut = link.link.search(/[#^]/);
		const target = find(cut === -1 ? link.link : link.link.slice(0, cut));
		if (target === null || (target === 'other' && !embed)) return;
		const alias = link.displayText ?? '';
		out.push({
			link, embed, path: target === 'other' ? '' : target.attachment, subpath: cut === -1 ? '' : link.link.slice(cut),
			// A size ("300") or the link itself is not a caption.
			shown: /^\d+(x\d+)?$/.test(alias.trim()) || alias.trim() === link.link ? '' : alias,
		});
	};
	for (const l of meta.embeds ?? []) add(l, true);
	for (const l of meta.links ?? []) add(l, false);
	out.sort((a, b) => a.link.position.start.offset - b.link.position.start.offset);
	// A picture inside a link's text ("[![](a.png)](b.pdf)") is not matched as two links that overlap.
	return out.filter((l, i) => i === 0 || l.link.position.start.offset >= out[i - 1]!.link.position.end.offset);
}

/** Stands for a link while words are blacked out around it: a character no note has. */
const MARK = 0xe000;
const MARKS = /[\ue000-\uf8ff]/g;

/**
 * `text` with `words` blacked out and each of `links` written by `write`, which is given what it shows with the
 * words blacked out in that too. Where a link leads is never blacked out, or it would lead nowhere.
 */
export function exportText(text: string, links: ExportLink[], words: string[], write: (l: ExportLink, shown: string) => string): string {
	// More links than there are marks: done in parts, each on its own.
	const room = 6000;
	if (links.length > room) {
		const at = links[room]!.link.position.start.offset;
		const rest = links.slice(room).map((l) => ({ ...l, link: { ...l.link, position: { start: { ...l.link.position.start, offset: l.link.position.start.offset - at }, end: { ...l.link.position.end, offset: l.link.position.end.offset - at } } } }));
		return exportText(text.slice(0, at), links.slice(0, room), words, write) + exportText(text.slice(at), rest, words, write);
	}
	let out = '';
	let from = 0;
	const clean = (s: string) => s.replace(MARKS, '');
	links.forEach((l, i) => {
		out += clean(text.slice(from, l.link.position.start.offset)) + String.fromCharCode(MARK + i);
		from = l.link.position.end.offset;
	});
	out += clean(text.slice(from));
	return blackOut(out, words).replace(MARKS, (c) => { const l = links[c.charCodeAt(0) - MARK]!; return write(l, blackOut(l.shown, words)); });
}

/** Names for the copies of `paths` in one folder: their own, unless taken, or holding a word to black out. */
export function exportNames(paths: string[], words: string[]): Map<string, string> {
	const out = new Map<string, string>();
	const taken = new Set<string>();
	let hidden = 0;
	for (const path of paths) {
		const name = path.slice(path.lastIndexOf('/') + 1);
		const dot = name.lastIndexOf('.');
		const ext = dot > 0 ? name.slice(dot) : '';
		const base = blackOut(name, words) === name ? name.slice(0, name.length - ext.length) : `Attachment ${++hidden}`;
		let free = base + ext;
		for (let n = 1; taken.has(free.toLowerCase()); n++) free = `${base} ${n}${ext}`;
		taken.add(free.toLowerCase());
		out.set(path, free);
	}
	return out;
}
