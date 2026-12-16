import { describe, expect, it, vi } from 'vitest';
import { debounce, fuzzyScore, normalizePath } from '../src/util';
import { minimalChange } from '../src/editor';
import { parseFrontMatter, parseLinktext, parseMetadata, splitFrontMatter, updateFrontMatter, withFrontMatter } from '../src/metadata';
import { Events } from '../src/events';
import { Component } from '../src/component';

describe('paths', () => {
	it('normalises', () => {
		expect(normalizePath('/a//b/')).toBe('a/b');
		expect(normalizePath('a\\b')).toBe('a/b');
		expect(normalizePath('')).toBe('/');
		expect(normalizePath('/')).toBe('/');
	});
});

describe('frontmatter', () => {
	const note = '---\ntags: [a, b]\naglc: true\n---\n\n# Title\n';
	it('splits and parses', () => {
		expect(splitFrontMatter(note).yaml).toBe('tags: [a, b]\naglc: true');
		expect(parseFrontMatter(note)).toEqual({ tags: ['a', 'b'], aglc: true });
		expect(parseFrontMatter('# No frontmatter')).toBeUndefined();
	});
	it('round-trips a change and keeps the body', () => {
		const fm = parseFrontMatter(note)!;
		fm.aglc = false;
		const next = withFrontMatter(note, fm);
		expect(next.endsWith('\n# Title\n')).toBe(true);
		expect(parseFrontMatter(next)).toEqual({ tags: ['a', 'b'], aglc: false });
	});
	it('adds and removes the block', () => {
		const added = withFrontMatter('Body\n', { aglc: true });
		expect(added).toBe('---\naglc: true\n---\n\nBody\n');
		expect(withFrontMatter(added, {})).toBe('Body\n');
	});
	it('tolerates invalid YAML', () => {
		expect(parseFrontMatter('---\n: : :\n  - [\n---\n')).toBeUndefined();
	});
	it('changes only what a change touches: order, quoting and comments kept', () => {
		const text = '---\n# The case\ncourt: "HCA"   # High Court\nyear: 1992\ntopics: [duty, breach]\n---\nBody\n';
		const next = updateFrontMatter(text, (fm) => { fm.year = 1993; fm.status = 'briefed'; });
		expect(next).toBe('---\n# The case\ncourt: "HCA" # High Court\nyear: 1993\ntopics: [ duty, breach ]\nstatus: briefed\n---\nBody\n');
		expect(updateFrontMatter(text, (fm) => { delete fm.court; delete fm.year; delete fm.topics; })).toBe('Body\n');
		expect(updateFrontMatter('Body\n', (fm) => { fm.done = true; })).toBe('---\ndone: true\n---\n\nBody\n');
	});
	it('refuses to change properties it cannot read', () => {
		expect(() => updateFrontMatter('---\n: : :\n  - [\n---\nBody\n', (fm) => { fm.a = 1; })).toThrow(/not valid YAML/);
	});
});

describe('metadata', () => {
	const text = [
		'---', 'title: x', '---', '# One', 'See [[Other note|alias]] and [md](Folder/Third.md) and https://x.y #tag.',
		'```', '[[not a link]] #nottag [^9]', '```', '## Two', 'A footnote.[^1] ![[image.png]]', '', '[^1]: The note.',
	].join('\n');
	const m = parseMetadata(text);
	it('finds headings outside code', () => {
		expect(m.headings?.map((h) => [h.level, h.heading])).toEqual([[1, 'One'], [2, 'Two']]);
		expect(m.headings?.[0]?.position.start.line).toBe(3);
	});
	it('finds links, embeds and tags', () => {
		expect(m.links?.map((l) => l.link)).toEqual(['Other note', 'Folder/Third.md']);
		expect(m.links?.[0]?.displayText).toBe('alias');
		expect(m.embeds?.map((l) => l.link)).toEqual(['image.png']);
		expect(m.tags?.map((t) => t.tag)).toEqual(['#tag']);
	});
	it('finds footnotes', () => {
		expect(m.footnotes?.map((f) => f.id)).toEqual(['1']);
		expect(m.footnoteRefs?.map((f) => f.id)).toEqual(['1']);
	});
	it('splits link text', () => {
		expect(parseLinktext('Note#Heading')).toEqual({ path: 'Note', subpath: '#Heading' });
		expect(parseLinktext('Note')).toEqual({ path: 'Note', subpath: '' });
	});
});

describe('helpers', () => {
	it('computes minimal changes', () => {
		expect(minimalChange('abcdef', 'abXYef')).toEqual({ from: 2, to: 4, insert: 'XY' });
		expect(minimalChange('same', 'same')).toBeNull();
		expect(minimalChange('aaa', 'aaaa')).toEqual({ from: 3, to: 3, insert: 'a' });
	});
	it('fuzzy matches', () => {
		expect(fuzzyScore('cnt', 'Create new note')).not.toBeNull();
		expect(fuzzyScore('zzz', 'Create new note')).toBeNull();
		expect(fuzzyScore('note', 'note')!).toBeGreaterThan(fuzzyScore('note', 'a long name with note in it')!);
	});
	it('debounces, with reset and cancel', () => {
		vi.useFakeTimers();
		const fn = vi.fn();
		const d = debounce(fn, 100, true);
		d(1); vi.advanceTimersByTime(60); d(2); vi.advanceTimersByTime(60);
		expect(fn).not.toHaveBeenCalled();
		vi.advanceTimersByTime(50);
		expect(fn).toHaveBeenCalledWith(2);
		d(3); d.cancel(); vi.advanceTimersByTime(200);
		expect(fn).toHaveBeenCalledTimes(1);
		vi.useRealTimers();
	});
	it('undoes registrations when a component unloads', () => {
		const ev = new Events();
		const fn = vi.fn();
		const c = new Component();
		c.load();
		c.registerEvent(ev.on('x', fn));
		ev.trigger('x');
		c.unload();
		ev.trigger('x');
		expect(fn).toHaveBeenCalledTimes(1);
	});
});

import { accentVars, cssProblems, darkChromeAccentVars } from '../src/themes/manager';
import { BUILTIN_PALETTES } from '../src/themes/palettes';

describe('themes', () => {
	it('refuses CSS that loads from outside the app', () => {
		expect(cssProblems('body { color: red; }')).toEqual([]);
		expect(cssProblems('body { background: url(data:image/png;base64,AAA); }')).toEqual([]);
		expect(cssProblems('@import "x.css";')).toContain('@import');
		expect(cssProblems('body { background: url(https://e.com/a.png) }')).toEqual(['url(https://e.com/a.png)']);
		expect(cssProblems('@font-face { src: url("fonts/a.woff2") }')).toEqual(['url(fonts/a.woff2)']);
		expect(cssProblems('/* see https://example.com */ body {}')).toEqual([]);
		expect(cssProblems('a::after { content: "https://x.y" }')).toEqual(['a web address']);
	});
	it('derives accent tokens with readable text on the accent', () => {
		expect(accentVars('#ffffff')?.['rl-on-accent']).toBe('#0b1018');
		expect(accentVars('#1b55d6')?.['rl-on-accent']).toBe('#ffffff');
		expect(accentVars('#f80')?.['rl-blue-rgb']).toBe('255, 136, 0');
		expect(accentVars('not a colour')).toBeNull();
	});
	it('gives light mode\'s dark Jetty and dialogs the same accent, made readable there', () => {
		const surface = parseHex('#13252c')!;
		// Already clear on the dark chrome: kept exactly.
		expect(darkChromeAccentVars('#2dd4bf')?.['rl-blue-fill']).toBe('#2dd4bf');
		// A dark accent (good on white) is lightened until it stands out: 3:1 for fills, 4.5:1 for text.
		const navy = darkChromeAccentVars('#1b2a6b')!;
		expect(contrastRatio(parseHex(navy['rl-blue-fill']!)!, surface)).toBeGreaterThanOrEqual(3);
		expect(contrastRatio(parseHex(navy['rl-blue-text']!)!, surface)).toBeGreaterThanOrEqual(4.5);
		expect(navy['interactive-accent']).toBe(navy['rl-blue-fill']);
		expect(darkChromeAccentVars('nope')).toBeNull();
	});
	it('has complete palettes', () => {
		expect(BUILTIN_PALETTES).toHaveLength(18);
		// Optional: heading colours (without them, the accent, magenta, violet, orange, green and teal) and a blue for
		// plugins apart from the accent (without it, the accent).
		const tokens = (vars: Record<string, string>) => Object.keys(vars).filter((k) => !/^(?:h[1-6]-color|color-blue(?:-rgb)?)$/.test(k)).sort();
		const keys = tokens(BUILTIN_PALETTES[0]!.vars);
		for (const p of BUILTIN_PALETTES) expect(tokens(p.vars)).toEqual(keys);
		expect(BUILTIN_PALETTES.filter((p) => p.mode === 'dark')).toHaveLength(10);
	});

	it('a palette\'s own heading colours are readable and all different', async () => {
		const { contrastRatio, parseHex } = await import('../src/themes/contrast');
		for (const p of BUILTIN_PALETTES) {
			const own = Object.entries(p.vars).filter(([k]) => /^h[1-6]-color$/.test(k)).map(([, v]) => v);
			if (!own.length) continue;
			const bg = parseHex(p.vars['rl-bg']!)!;
			for (const c of own) expect(contrastRatio(parseHex(c)!, bg), `${p.id} ${c}`).toBeGreaterThanOrEqual(4.5);
			expect(new Set([...own, p.vars['rl-blue-text']]).size, p.id).toBe(own.length + 1);
		}
	});
});

import { CONTRAST_PAIRS, contrastFixes, contrastRatio, parseHex, resolveToken } from '../src/themes/contrast';

describe('contrast', () => {
	const check = (vars: Record<string, string>) => CONTRAST_PAIRS.filter(([t, s, min]) => {
		const a = parseHex(resolveToken(vars, t) ?? '');
		const b = parseHex(resolveToken(vars, s) ?? '');
		return !a || !b || contrastRatio(a, b) < min - 0.01;
	}).map(([t, s]) => `${t} on ${s}`);

	it('every built-in palette meets every pairing once the guard is applied', () => {
		for (const p of BUILTIN_PALETTES) {
			const vars = { ...p.vars, ...contrastFixes(p.vars) };
			expect(check(vars), p.id).toEqual([]);
		}
	});
	it('leaves palettes that already pass untouched', () => {
		const dark = BUILTIN_PALETTES.find((p) => p.id === 'crisp-dark')!;
		const light = BUILTIN_PALETTES.find((p) => p.id === 'crisp-light')!;
		expect(contrastFixes(dark.vars)).toEqual({});
		expect(contrastFixes(light.vars)).toEqual({});
	});
	it('fixes a custom accent that is too light for its text', () => {
		const crisp = BUILTIN_PALETTES.find((p) => p.id === 'crisp-light')!;
		const vars = { ...crisp.vars, ...accentVars('#ffee88')! };
		expect(check({ ...vars, ...contrastFixes(vars) })).toEqual([]);
	});
});

import { wordMatch } from '../src/util';

describe('word matching', () => {
	it('matches letters that run on or start words', () => {
		expect(wordMatch('ntab', 'New tab')).not.toBeNull();
		expect(wordMatch('spl', 'Split right')).not.toBeNull();
		expect(wordMatch('srig', 'Split right')).not.toBeNull();
		expect(wordMatch('mabo', 'Move tab to the pane left')).toBeNull();
		expect(wordMatch('tab', 'New tab')!).toBeGreaterThan(wordMatch('ntab', 'New tab')!);
	});
});

describe('word matching speed', () => {
	it('stays fast on long queries that nearly match', () => {
		const text = 'a '.repeat(60) + 'b';
		const t = performance.now();
		expect(wordMatch('a'.repeat(40) + 'c', text)).toBeNull();
		expect(performance.now() - t).toBeLessThan(50);
	});
});
