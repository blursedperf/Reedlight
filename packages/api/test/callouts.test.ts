import { describe, expect, it } from 'vitest';
import MarkdownIt from 'markdown-it';
import { parseCallout } from '../src/callouts';
import { callouts } from '../src/markdown-render';

describe('callouts', () => {
	it('reads the kind, and other names for it', () => {
		expect(parseCallout('[!tip] Water early')).toEqual({ kind: 'tip', name: 'Tip', length: 7 });
		expect(parseCallout('[!FAQ]- Folded')).toEqual({ kind: 'question', name: 'Faq', length: 8 });
		expect(parseCallout('[!key-point]')).toEqual({ kind: 'note', name: 'Key point', length: 12 });
		expect(parseCallout('[!constructor] x')!.kind).toBe('note');
		for (const text of ['[2020] HCA 3', '[!tip]Water', 'See [!tip]', '[!]', '']) expect(parseCallout(text)).toBeNull();
	});

	const html = (text: string) => { const md = new MarkdownIt(); md.use(callouts); return md.render(text).replace(/\n/g, ''); };
	it('reads as a quote with a heading', () => {
		expect(html('> [!tip] Water *early*\n> and often\n>\n> - daily')).toBe('<blockquote class="callout mod-tip"><p class="callout-title">Water <em>early</em></p><p>and often</p><ul><li>daily</li></ul></blockquote>');
		expect(html('> [!warning]\n> Mind the step')).toBe('<blockquote class="callout mod-warning"><p class="callout-title">Warning</p><p>Mind the step</p></blockquote>');
		expect(html('> [!note] <b>x</b>')).toBe('<blockquote class="callout mod-note"><p class="callout-title">&lt;b&gt;x&lt;/b&gt;</p></blockquote>');
		expect(html('> [2020] HCA 3')).toBe('<blockquote><p>[2020] HCA 3</p></blockquote>');
	});
});
