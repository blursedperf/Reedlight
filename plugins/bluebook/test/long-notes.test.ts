import { expect, it } from 'vitest';
import { scanFootnotes } from '../src/footnotes';

it('skips a footnote in code that crosses a comment before a code block', () => {
	const doc = 'A[^1] %%b%% `[^2]` c\n\n```\n[^3]\n```\n\n[^1]: Note.\n';
	expect(scanFootnotes(doc).refs.map((r) => r.label)).toEqual(['1']);
});

it('reads a very long note in good time', () => {
	const doc = Array.from({ length: 6000 }, () => 'Words with `code` and a footnote[^1].').join('\n\n') + '\n\n[^1]: Note.\n';
	const from = performance.now();
	expect(scanFootnotes(doc).refs).toHaveLength(6000);
	expect(performance.now() - from).toBeLessThan(150);
});
