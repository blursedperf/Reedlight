/**
 * Opening a Word document (.docx) someone else may have made: the zip file and the XML in it, with limits, so a file
 * built to do harm is refused instead of filling the memory or stopping the app. Every import goes through here (the
 * AGLC4 and Bluebook plugins'); what the document says is for them to read.
 *
 * Kept free of the app so it can be tested with plain Node.
 */
import { strFromU8, unzipSync } from 'fflate';

/** Far above what any real document needs (a long thesis has a few megabytes of text parts, packed). */
export const WORD_LIMITS = {
	/** The file itself, pictures included. */
	file: 200 * 1024 * 1024,
	/** Files inside it, pictures included. */
	parts: 10_000,
	/** Its text parts (XML) as packed, all together: this bounds the time to unpack them, whatever size they claim. */
	packed: 10 * 1024 * 1024,
	/** The same, unpacked. */
	unpacked: 64 * 1024 * 1024,
	/** Elements inside elements. */
	depth: 256,
} as const;

const TOO_BIG = 'This Word document is too large or complex to import safely.';
const NOT_WORD = 'This is not a Word document (.docx), or it is damaged.';

class RefusedError extends Error {}

/** The text parts (.xml and .rels) of a .docx file, by path. Pictures and other media are never unpacked. */
export function readWordPackage(data: Uint8Array): Record<string, Uint8Array> {
	if (data.length > WORD_LIMITS.file) throw new Error(TOO_BIG);
	let parts = 0;
	let packed = 0;
	let unpacked = 0;
	try {
		return unzipSync(data, {
			filter: (f) => {
				if (++parts > WORD_LIMITS.parts) throw new RefusedError(TOO_BIG);
				if (!/\.(?:xml|rels)$/i.test(f.name)) return false;
				packed += f.size;
				unpacked += f.originalSize;
				if (packed > WORD_LIMITS.packed || unpacked > WORD_LIMITS.unpacked) throw new RefusedError(TOO_BIG);
				return true;
			},
		});
	} catch (e) {
		throw new Error(e instanceof RefusedError ? TOO_BIG : NOT_WORD);
	}
}

export interface XmlElement {
	name: string;
	attrs: Record<string, string>;
	children: XmlNode[];
}

export type XmlNode = XmlElement | string;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };

function decode(s: string): string {
	return s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (m, e: string) => {
		// A reference to no character at all (past U+10FFFF) is left as written rather than stopping the import.
		if (e.startsWith('#')) {
			const code = e.startsWith('#x') ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
			return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
		}
		return Object.hasOwn(ENTITIES, e) ? ENTITIES[e]! : m;
	});
}

/**
 * Parse a part's XML. Word's is machine-written and well formed, so this handles elements, attributes, text, CDATA and
 * the predefined and numeric entities; comments, processing instructions and a DOCTYPE are skipped, and it defines no
 * entities. Each piece must start where the last ended ('y'): anything else is damage, and searching on past it could
 * take for ever.
 */
export function parseWordXml(part: Uint8Array | string): XmlElement {
	const xml = typeof part === 'string' ? part : strFromU8(part);
	const root: XmlElement = { name: '#root', attrs: {}, children: [] };
	const stack: XmlElement[] = [root];
	const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/gy;
	while (re.lastIndex < xml.length) {
		const m = re.exec(xml);
		if (!m) throw new Error(NOT_WORD);
		const top = stack[stack.length - 1]!;
		if (m[1] !== undefined) {
			top.children.push(m[1]);
		} else if (m[2] !== undefined) {
			if (stack.length > 1) stack.pop();
		} else if (m[3] !== undefined) {
			const attrs: Record<string, string> = {};
			for (const a of m[4]!.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]!] = decode(a[2] ?? a[3] ?? '');
			const el: XmlElement = { name: m[3], attrs, children: [] };
			top.children.push(el);
			if (m[5] !== '/') {
				stack.push(el);
				if (stack.length > WORD_LIMITS.depth) throw new Error(TOO_BIG);
			}
		} else if (m[6] !== undefined) {
			top.children.push(decode(m[6]));
		}
	}
	return root;
}
