/**
 * Embeds set inline, for what lays a note out as pages (the AGLC4 and Bluebook page previews and their exports):
 * an embedded note, section or block becomes its text, with its footnotes; a picture becomes `![[path]]` with the
 * picture's own path in the trove, on a line of its own, for the page to draw. Other embeds (a PDF, a database, a
 * player) are left as written. A locked note, a note embedding itself, and embeds deeper than three are left out.
 * pagePicture loads a picture for such a page.
 */
import type { App } from './app';
import { isImage } from './attachments';
import { TFile } from './files';
import { blockOf, sectionOf, withFootnotes } from './markdown-render';
import { splitFrontMatter } from './metadata';

/** A line that is only an embed: `![[target|alias]]`. */
const EMBED_LINE = /^\s*!\[\[([^\]|\n]+)(?:\|[^\]\n]*)?\]\]\s*$/;
/** A line that is only a Markdown picture: `![alt](path)`. */
const IMAGE_LINE = /^\s*!\[[^\]\n]*\]\(<?([^)>\n]+)>?\)\s*$/;

/**
 * `markdown` with each embed on a line of its own set inline (see above). `keepPictures` leaves the note's own
 * pictures as written, with their sizes and captions.
 */
export async function expandEmbeds(app: App, markdown: string, sourcePath: string, { keepPictures = false } = {}): Promise<string> {
	let n = 0;
	const expand = async (text: string, from: string, depth: number, seen: Set<string>): Promise<string> => {
		const out: string[] = [];
		let fence: string | null = null;
		for (const line of text.split('\n')) {
			const f = /^\s*(`{3,}|~{3,})/.exec(line);
			if (f) fence = fence === null ? f[1]! : line.trim().startsWith(fence) ? null : fence;
			const m = fence === null && !f ? EMBED_LINE.exec(line) ?? IMAGE_LINE.exec(line) : null;
			if (!m) { out.push(line); continue; }
			let target = m[1]!.trim();
			try { target = decodeURI(target); } catch { /* a name with a % in it */ }
			const hash = target.search(/[#^]/);
			const dest = app.metadataCache.getFirstLinkpathDest(hash === -1 ? target : target.slice(0, hash), from);
			if (!(dest instanceof TFile)) { out.push(line); continue; }
			if (isImage(dest.path)) { if (keepPictures && depth === 0) out.push(line); else out.push(`![[${dest.path}]]`); continue; }
			if (dest.extension !== 'md' || !EMBED_LINE.test(line)) { out.push(line); continue; }
			if (depth >= 3 || seen.has(dest.path) || app.isLocked(dest)) continue;
			const whole = splitFrontMatter(await app.vault.cachedRead(dest)).body;
			let part: string | null = whole;
			if (hash !== -1 && target[hash + 1] === '^') part = blockOf(whole, target.slice(hash + 2).trim());
			else if (hash !== -1) part = sectionOf(whole, target.slice(hash + 1));
			if (part === null) continue;
			// Its footnotes take labels of their own, so they never meet the note's ("[^1]" in both).
			const tag = `e${++n}`;
			const inner = withFootnotes(part, whole).replace(/\[\^([^\]\s]+)\]/g, (_s, id: string) => `[^${tag}-${id}]`);
			out.push(await expand(inner.trim(), dest.path, depth + 1, new Set([...seen, dest.path])));
		}
		return out.join('\n');
	};
	return expand(markdown, sourcePath, 0, new Set([sourcePath]));
}

/** A picture as pages need it: PNG, JPEG or GIF bytes (other kinds turned into PNG) and its size in pixels. */
export interface PagePicture {
	data: Uint8Array;
	type: 'png' | 'jpg' | 'gif';
	width: number;
	height: number;
	/** The same bytes as a data: URL, for a page drawn in HTML (which must stand alone and is printed offline). */
	url: string;
}

/** Pictures loaded, by path, while unchanged (a page preview is drawn again as you type). */
const pictureCache = new Map<string, { mtime: number; picture: PagePicture | null }>();

/** Drop the pictures of these files from memory (locked now). */
export function forgetPictures(paths: Iterable<string>): void {
	for (const p of paths) pictureCache.delete(p);
}

/** A picture in the trove, for a page (Word takes PNG, JPEG and GIF); null if it cannot be read. */
export async function pagePicture(app: App, path: string): Promise<PagePicture | null> {
	const file = app.vault.getFileByPath(path);
	if (!file) return null;
	if (app.isLocked(file)) return null;
	const cached = pictureCache.get(path);
	if (cached && cached.mtime === file.stat.mtime) return cached.picture;
	let picture: PagePicture | null = null;
	try {
		let data = new Uint8Array(await app.vault.readBinary(file));
		const ext = file.extension.toLowerCase();
		const bitmap = await createImageBitmap(new Blob([data]));
		let type: PagePicture['type'] = ext === 'jpg' || ext === 'jpeg' ? 'jpg' : ext === 'gif' ? 'gif' : 'png';
		if (!['png', 'jpg', 'jpeg', 'gif'].includes(ext)) {
			// WebP, SVG, BMP and the rest: drawn again as PNG, which Word and every browser read.
			const canvas = document.createElement('canvas');
			canvas.width = bitmap.width;
			canvas.height = bitmap.height;
			canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
			const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
			if (!blob) throw new Error('it could not be drawn as PNG');
			data = new Uint8Array(await blob.arrayBuffer());
			type = 'png';
		}
		const blob = new Blob([data], { type: `image/${type === 'jpg' ? 'jpeg' : type}` });
		const url = await new Promise<string>((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(String(reader.result));
			reader.onerror = () => reject(reader.error);
			reader.readAsDataURL(blob);
		});
		picture = { data, type, width: bitmap.width, height: bitmap.height, url };
		bitmap.close();
	} catch (e) {
		console.warn(`The picture ${path} could not be read`, e);
	}
	// Locked while it was being read: not kept.
	if (app.isLocked(file)) return null;
	pictureCache.set(path, { mtime: file.stat.mtime, picture });
	return picture;
}
