/** Notes made to be slow: a trove reads every note when it opens, so none may hold it up. */
import { describe, expect, it } from 'vitest';
import { parseMetadata } from '../src/metadata';

const fill = (s: string, n: number) => s.repeat(Math.ceil(n / s.length));

describe('reading hostile notes', () => {
	const hostile: Record<string, (n: number) => string> = {
		'open brackets': (n) => fill('[', n),
		'open wikilinks': (n) => fill('![[', n),
		'unfinished links': (n) => fill('[a](<', n),
		'unfinished link titles': (n) => `${fill('[a](b "', n)}`,
		'unfinished footnotes': (n) => fill('[^', n),
		'footnotes on one line': (n) => fill('[^1]:', n),
		'spaces in a heading': (n) => `# a${fill(' \t', n)}x`,
		'#s in a heading': (n) => `# a${fill(' #', n)}x`,
		'code and links': (n) => fill('`a` [[b]] ', n),
		'open code': (n) => fill('`a', n),
		'open fences': (n) => fill('```\na\n', n),
		'nested lists': (n) => fill('- ', n),
		'nested quotes': (n) => fill('>', n),
		'nested properties': (n) => `---\na: ${fill('[', n)}\n---\n`,
		'nested lists in properties': (n) => `---\na:\n  ${fill('- ', n)}b\n---\n`,
	};
	// A pattern that takes the square of the length would need far longer than this, even on a fast computer.
	it.each(Object.entries(hostile))('%s', (_name, make) => {
		const text = make(100_000);
		const start = performance.now();
		parseMetadata(text);
		expect(performance.now() - start).toBeLessThan(5000);
	});

	it('refuses properties that repeat themselves without end', () => {
		const lines = ['a0: &a0 [x, x, x, x, x, x, x, x, x, x]'];
		for (let i = 1; i < 12; i++) lines.push(`a${i}: &a${i} [${Array(10).fill(`*a${i - 1}`).join(', ')}]`);
		expect(parseMetadata(`---\n${lines.join('\n')}\n---\n`).frontmatter).toBeUndefined();
	});
});

describe('ordinary notes read as before', () => {
	const headings = (s: string) => parseMetadata(s).headings?.map((h) => h.heading);
	it('headings, with and without closing #s', () => {
		expect(headings('# Facts\n## Facts ##\n## C#\n## C# ##  \n# #\n### a # b\n# a \t \r\n')).toEqual(['Facts', 'Facts', 'C#', 'C#', '#', 'a # b', 'a']);
	});
	it('links, embeds and footnotes, but none in code', () => {
		const m = parseMetadata('[[A|b]] ![[c.png]] [d](e.md "title") `[[no]]`\n\n```\n[[no]]\n```\n\n[[F]][^1]\n\n[^1]: Text [^2]\n');
		expect(m.links?.map((l) => l.link)).toEqual(['A', 'F', 'e.md']);
		expect(m.embeds?.map((l) => l.link)).toEqual(['c.png']);
		expect(m.footnotes?.map((f) => f.id)).toEqual(['1']);
		expect(m.footnoteRefs?.map((f) => f.id)).toEqual(['1', '2']);
	});
	it('nested properties', () => {
		expect(parseMetadata('---\na: [[1, 2], {b: [3]}]\n---\n').frontmatter).toEqual({ a: [[1, 2], { b: [3] }] });
	});
});
