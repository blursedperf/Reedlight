import { describe, expect, it } from 'vitest';
import { addFootnote, scanFootnotes } from '../src/footnotes';

const OPTS = { renumber: true, convertInline: false, syncCrossRefs: true };
const added = (text: string, at: number, opts = OPTS) => {
	const r = addFootnote(text, at, opts);
	if (typeof r === 'string') throw new Error(r);
	return r;
};

describe('adding a footnote', () => {
	it('numbers it after the punctuation, and moves the ones after it on', () => {
		const text = 'First. Second.[^1]\n\n[^1]: One; see above (n 1).\n';
		const r = added(text, text.indexOf('.'));
		expect(r).toEqual({ text: 'First.[^1] Second.[^2]\n\n[^1]: \n[^2]: One; see above (n 2).\n', label: '1' });
	});

	it('adds nothing inside another footnote, or at the start of its line', () => {
		const text = 'Text.[^1]\n\n[^1]: One.\n';
		for (const at of [text.indexOf('[^1]:'), text.indexOf('One'), text.indexOf('One.') + 4]) expect(addFootnote(text, at, OPTS)).toBe('in-footnote');
		const inline = 'Text.^[One two] More.\n';
		expect(addFootnote(inline, inline.indexOf('two'), OPTS)).toBe('in-footnote');
		expect(added(inline, inline.indexOf(' More')).text).toBe('Text.^[One two][^1] More.\n\n[^1]: \n');
	});

	it('adds nothing where an open comment or code would hide it', () => {
		expect(addFootnote('First.[^1] Second.\n\n[^1]: Half %% open.\n', 18, OPTS)).toBe('open-comment');
		expect(addFootnote('First. %% open\n\nSecond.\n', 6, OPTS)).toBe('open-comment');
		expect(addFootnote('Some `code here` now.\n', 8, OPTS)).toBe('open-comment');
	});

	it('loses no footnote, wherever it is added', () => {
		const parts = ['Text.', ' ', '\n', '\n\n', '[^1]', '[^2]', '[^a]', '\n[^1]: One.', '\n[^2]: Two (n 1).\n    more', '\n[^a]: A (n 2).\n', '^[in *one*]', '`c [^1]`', '\n```\n', '%%', '\n# Bibliography\n', '- item'];
		// The same notes each time.
		let seed = 7;
		const random = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
		let made = 0;
		for (let i = 0; i < 4000; i++) {
			const text = Array.from({ length: 1 + random(16) }, () => parts[random(parts.length)]).join('');
			const r = addFootnote(text, random(text.length + 1), OPTS);
			if (typeof r === 'string') continue;
			made++;
			expect(scanFootnotes(r.text).defs.length, JSON.stringify([text, r.text])).toBe(scanFootnotes(text).defs.length + 1);
			expect(scanFootnotes(r.text).defs.some((d) => d.label === r.label && d.content.trim() === ''), JSON.stringify([text, r])).toBe(true);
		}
		expect(made).toBeGreaterThan(500);
	});
});
