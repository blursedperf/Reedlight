/**
 * The website's guide (site/), as notes in the example trove, so Reedlight can be learnt without going online. Built from
 * the same pages as the website every time the app is built, in the website's order (its sidebar), so the two never
 * drift apart. VitePress's extras become plain Markdown Reedlight shows: links between pages become note links (an anchor
 * becomes its heading), screenshots become embedded pictures, and tip, warning and details boxes become quotes.
 */
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, '..', '..', '..');
export const SITE = join(ROOT, 'site');
export const SCREENSHOTS = join(ROOT, 'test', 'visual', 'linux');
export const WEBSITE = 'https://blursedperf.github.io/Reedlight';
export const GUIDE_FOLDER = 'Reedlight guide';
export const PICTURES = 'pictures';

/** Pages that are about getting Reedlight or giving to it, not using it: they stay on the website. */
const ONLINE_ONLY = new Set(['/download', '/support']);

/** The website's sidebar: its groups, each with its pages' titles and paths ('/guide/jetty'), in order. */
export function readSidebar(config) {
	const start = config.indexOf('sidebar:');
	if (start < 0) throw new Error('The website config has no sidebar');
	const groups = [];
	const re = /text:\s*'([^']+)'\s*,\s*(items|link)\s*:\s*(?:'([^']+)')?/g;
	re.lastIndex = start;
	for (let m = re.exec(config); m; m = re.exec(config)) {
		if (m[2] === 'items') groups.push({ title: m[1], pages: [] });
		else if (groups.length) groups.at(-1).pages.push({ title: m[1], path: m[3] });
	}
	return groups.filter((g) => g.pages.length);
}

/** VitePress's heading anchor ('#the-menu'), from the heading's text. */
export function slugify(text) {
	return text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u0000-\u001f]/g, '')
		.replace(/[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'“”‘’<>,.?/]+/g, '-').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '')
		.replace(/^(\d)/, '_$1').toLowerCase();
}

/** A heading's text as it reads (VitePress makes the anchor from this): no Markdown marks or links. */
function plainHeading(text) {
	return text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').trim();
}

/** Each heading of a page by its anchor, as written (Reedlight matches a [[Note#Heading]] by the heading's text). */
export function headings(markdown) {
	const out = new Map();
	let fenced = false;
	for (const line of markdown.split('\n')) {
		if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
		const m = !fenced && /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
		if (m) out.set(slugify(plainHeading(m[1])), m[1].trim());
	}
	return out;
}

/** A page's path on the website, from a link on the page at `from` ('/guide/jetty'); null for another site. */
export function sitePath(target, from) {
	if (/^[a-z]+:/i.test(target)) return null;
	const [raw, hash = ''] = target.split('#');
	if (!raw) return { path: from, hash };
	let path = raw.startsWith('/') ? raw : posix.join(posix.dirname(from), raw);
	path = path.replace(/\.(md|html)$/, '').replace(/\/index$/, '/').replace(/\/$/, '') || '/';
	return { path, hash };
}

/** A line that starts a block of its own (a list item, heading, table row, quote, box, picture or HTML). */
const BLOCK_START = /^\s*(?:[-*+]\s|\d+[.)]\s|#|\||>|:::|```|~~~|!\[|<|---\s*$)/;

/**
 * The website's pages are wrapped at 120 characters, and the editor shows a note's lines as they are: each
 * paragraph and list item is joined back into one line.
 */
export function unwrap(markdown) {
	const out = [];
	let fenced = false;
	for (const line of markdown.split('\n')) {
		if (/^\s*(```|~~~)/.test(line)) { fenced = !fenced; out.push(line); continue; }
		const prev = out.at(-1);
		const joins = !fenced && prev !== undefined && prev.trim() !== '' && line.trim() !== '' && !BLOCK_START.test(line)
			&& !/^\s*(#|\||```|~~~|:::|<|!\[[^\]]*\]\([^)]*\)(\{[^}]*\})?\s*$)/.test(prev);
		if (joins) out[out.length - 1] = `${prev.replace(/\s+$/, '')} ${line.trim()}`;
		else out.push(line);
	}
	return out.join('\n');
}

/**
 * One website page as a note. `pages` maps each page in the guide to its note's name and headings; `pictures`
 * collects the screenshots it shows.
 */
export function convertPage(markdown, from, pages, pictures) {
	const out = [];
	let fenced = false;
	let box = null;
	for (const line of unwrap(markdown.replace(/^---\n[\s\S]*?\n---\n/, '')).split('\n')) {
		if (/^\s*(```|~~~)/.test(line)) {
			fenced = !fenced;
			out.push(box && box !== 'v-pre' ? `> ${line}` : line);
			continue;
		}
		if (fenced) { out.push(box && box !== 'v-pre' ? `> ${line}` : line); continue; }
		// ::: v-pre only stops the website reading {{…}} as code: the text is kept as it is.
		if (/^:::\s*v-pre\s*$/.test(line)) { box = 'v-pre'; continue; }
		// A tip, warning or details box: a quote, its title in bold.
		const open = /^:::\s*(tip|warning|danger|info|details|note)\s*(.*)$/.exec(line);
		if (open) {
			box = open[1];
			out.push(`> **${open[2].trim() || box[0].toUpperCase() + box.slice(1)}**`, '>');
			continue;
		}
		if (box && /^:::\s*$/.test(line)) { box = null; continue; }
		// Layout the website needs and a note does not.
		if (/^\s*<\/?div\b[^>]*>\s*$/.test(line)) continue;
		const text = convertLine(line, from, pages, pictures);
		out.push(box && box !== 'v-pre' ? (text ? `> ${text}` : '>') : text);
	}
	// The page's title: Reedlight shows the note's name above it already.
	return out.join('\n').replace(/\n{3,}/g, '\n\n').trim().replace(/^# [^\n]*\n+/, '');
}

/** A line's screenshots, links and attributes, outside inline code. */
function convertLine(line, from, pages, pictures) {
	return line.split(/(`[^`]*`)/).map((part, i) => {
		if (i % 2) return part;
		return part
			.replace(/!\[([^\]]*)\]\(\/screenshots\/([^)\s]+)\)(\{[^}]*\})?/g, (_, _alt, file) => { pictures.add(file); return `![[${file}]]`; })
			.replace(/\{\.[\w-]+\}/g, '')
			.replace(/(?<!!)\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, text, target) => {
				const to = sitePath(target, from);
				if (!to) return whole;
				const page = pages.get(to.path);
				if (!page) return `[${text}](${WEBSITE}${to.path === '/' ? '/' : to.path}${to.hash ? `#${to.hash}` : ''})`;
				const heading = to.hash ? page.headings.get(to.hash) : undefined;
				if (to.hash && !heading) throw new Error(`${from}: no heading #${to.hash} in ${to.path}`);
				const link = `${page.note}${heading ? `#${heading.replace(/[[\]|#^]/g, ' ').trim()}` : ''}`;
				return `[[${link}|${text}]]`;
			});
	}).join('');
}

/** The guide's notes: their names and text, and the screenshots they show. */
export async function guideNotes(site = SITE) {
	const groups = readSidebar(await readFile(join(site, '.vitepress', 'config.mts'), 'utf8'));
	const list = groups.flatMap((g) => g.pages).filter((p) => !ONLINE_ONLY.has(p.path) && existsSync(join(site, `${p.path}.md`)));
	const pages = new Map();
	const sources = new Map();
	for (const [i, p] of list.entries()) {
		const text = await readFile(join(site, `${p.path}.md`), 'utf8');
		sources.set(p.path, text);
		pages.set(p.path, { note: `${String(i + 1).padStart(2, '0')} ${p.title}`, title: p.title, headings: headings(text) });
	}
	const pictures = new Set();
	const notes = [];
	for (const [i, p] of list.entries()) {
		const prev = list[i - 1], next = list[i + 1];
		const nav = [
			prev ? `← [[${pages.get(prev.path).note}|${prev.title}]]` : null,
			`[[${GUIDE_FOLDER}|Contents]]`,
			next ? `[[${pages.get(next.path).note}|${next.title}]] →` : null,
		].filter(Boolean).join(' · ');
		const body = convertPage(sources.get(p.path), p.path, pages, pictures);
		notes.push({ name: pages.get(p.path).note, text: `${body}\n\n---\n\n${nav}\n` });
	}
	const contents = [
		`How to use Reedlight: the guide from Reedlight's website (${WEBSITE}), kept here so it is with you offline. It is the guide for the version of Reedlight that made this trove. These are ordinary notes: search them from the Jetty, link to them, or delete the folder when you no longer need them.`,
		'',
		...groups.flatMap((g) => {
			const own = g.pages.filter((p) => pages.has(p.path));
			return own.length ? [`## ${g.title}`, '', ...own.map((p) => `- [[${pages.get(p.path).note}|${p.title}]]`), ''] : [];
		}),
		`Downloads and ways to support Reedlight are on the website: ${WEBSITE}.`,
		'',
	].join('\n');
	notes.unshift({ name: GUIDE_FOLDER, text: contents });
	return { notes, pictures: [...pictures].sort() };
}

/** Write the guide into `dir` (the trove's guide folder), with its pictures. */
export async function writeGuide(dir, site = SITE, screenshots = SCREENSHOTS) {
	const { notes, pictures } = await guideNotes(site);
	await mkdir(join(dir, PICTURES), { recursive: true });
	for (const n of notes) await writeFile(join(dir, `${n.name}.md`), n.text);
	for (const p of pictures) {
		if (!existsSync(join(screenshots, p))) throw new Error(`The guide shows ${p}, which is not among the screenshots`);
		await cp(join(screenshots, p), join(dir, PICTURES, p));
	}
	return { notes: notes.length, pictures: pictures.length };
}
