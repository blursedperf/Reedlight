import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { WORD_LIMITS, parseWordXml, readWordPackage } from '../src/word-package';

const TOO_BIG = /too large or complex/;
const NOT_WORD = /not a Word document/;
const MB = 1024 * 1024;

/** Change the sizes a zip file claims its only entry unpacks to, in both of its headers. */
function claim(zip: Uint8Array, size: number): Uint8Array {
	const out = zip.slice();
	const view = new DataView(out.buffer);
	view.setUint32(22, size, true);
	for (let i = 0; i < out.length - 4; i++) if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, size, true);
	return out;
}

describe('opening a Word document', () => {
	it('unpacks the text parts and leaves pictures alone', () => {
		const files = readWordPackage(zipSync({ 'word/document.xml': strToU8('<a/>'), '_rels/.rels': strToU8('<b/>'), 'word/media/image1.png': new Uint8Array(10) }));
		expect(Object.keys(files).sort()).toEqual(['_rels/.rels', 'word/document.xml']);
	});
	it('refuses what is not a zip file, or is cut short', () => {
		const zip = zipSync({ 'word/document.xml': strToU8('<a/>') });
		for (const bad of [new Uint8Array(0), new Uint8Array([1, 2, 3]), zip.slice(0, zip.length / 2)]) expect(() => readWordPackage(bad)).toThrow(NOT_WORD);
	});
	it('refuses a zip bomb', () => {
		const bomb = zipSync({ 'word/document.xml': new Uint8Array(WORD_LIMITS.unpacked + 1) });
		expect(bomb.length).toBeLessThan(MB);
		expect(() => readWordPackage(bomb)).toThrow(TOO_BIG);
	});
	it('refuses one spread over many parts', () => {
		const part = new Uint8Array(WORD_LIMITS.unpacked / 8 + 1);
		expect(() => readWordPackage(zipSync(Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`word/${i}.xml`, part]))))).toThrow(TOO_BIG);
	});
	it('never makes more than a bomb that lies about its size claims', () => {
		const files = readWordPackage(claim(zipSync({ 'word/document.xml': new Uint8Array(50 * MB) }), 100));
		expect(files['word/document.xml']!.buffer.byteLength).toBeLessThanOrEqual(100);
	});
	it('refuses more packed text than it could unpack in good time', () => {
		const noise = new Uint8Array(WORD_LIMITS.packed + 1);
		expect(() => readWordPackage(zipSync({ 'word/document.xml': [noise, { level: 0 }] }))).toThrow(TOO_BIG);
	});
	it('refuses too many parts', () => {
		const none = new Uint8Array(0);
		expect(() => readWordPackage(zipSync(Object.fromEntries(Array.from({ length: WORD_LIMITS.parts + 1 }, (_, i) => [`${i}.png`, none]))))).toThrow(TOO_BIG);
	});
});

describe('reading its XML', () => {
	it('reads elements, attributes, text, CDATA and entities', () => {
		expect(parseWordXml('\ufeff<?xml version="1.0"?>\n<a x="1 &amp; 2"><!-- no --><b/>t&#233;xt<![CDATA[<raw>]]></a>').children.at(-1)).toEqual({
			name: 'a', attrs: { x: '1 & 2' }, children: [{ name: 'b', attrs: {}, children: [] }, 'téxt', '<raw>'],
		});
	});
	it('defines no entities, so none can grow', () => {
		const xml = parseWordXml('<!DOCTYPE a><a>&lol;&constructor;&#x110000;</a>');
		expect(xml.children).toEqual([{ name: 'a', attrs: {}, children: ['&lol;&constructor;&#x110000;'] }]);
	});
	it('refuses elements nested without end', () => {
		expect(() => parseWordXml('<a>'.repeat(1_000_000))).toThrow(TOO_BIG);
		expect(() => parseWordXml('<a>'.repeat(200) + '</a>'.repeat(200))).not.toThrow();
	});
	it('stops at once at damage, however much follows', () => {
		for (const bad of ['<!--', '<![CDATA[', '<?', '<a b="', '<a ', '<']) {
			const start = performance.now();
			expect(() => parseWordXml(`<w>${bad.repeat(1_000_000)}`), bad).toThrow();
			expect(performance.now() - start, bad).toBeLessThan(2000);
		}
	});
	it('takes names an object already has as ordinary ones', () => {
		const el = parseWordXml('<__proto__ constructor="x"/>').children[0];
		expect(el).toMatchObject({ name: '__proto__', attrs: { constructor: 'x' } });
	});
});

