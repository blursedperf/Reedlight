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

import { cssProblems } from '../src/themes/manager';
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
	it('has complete palettes', () => {
		expect(BUILTIN_PALETTES).toHaveLength(23);
		// Optional: heading colours (without them, the accent, magenta, violet, orange, green and teal), a chrome colour of its own (without it, worked out), lines of its own (without them, worked out), a note title colour (without it, the text's), and a Jetty button's colours, and bold and italic colours (without them, orange and green).
		const tokens = (vars: Record<string, string>) => Object.keys(vars).filter((k) => !/^(?:h[1-6]-color|rs-chrome|rs-line|rs-title|rs-jetty-button(?:-fg|-line|-hover|-key)?|rs-strong|rs-em)$/.test(k)).sort();
		const keys = tokens(BUILTIN_PALETTES[0]!.vars);
		for (const p of BUILTIN_PALETTES) expect(tokens(p.vars)).toEqual(keys);
		expect(BUILTIN_PALETTES.filter((p) => p.mode === 'dark')).toHaveLength(14);
	});

	it('a palette\'s own chrome (Ragstone\'s timber Jetty) is readable and has firm lines', async () => {
		const { contrastRatio, parseHex } = await import('../src/themes/contrast');
		const withChrome = BUILTIN_PALETTES.filter((p) => p.chrome);
		expect(withChrome.map((p) => p.id)).toEqual(['reeds-night']);
		for (const p of withChrome) {
			const c = (k: string) => parseHex(p.chrome![k]!)!;
			const ratio = (a: string, b: string) => contrastRatio(c(a), c(b));
			for (const surface of ['rs-bg', 'rs-bg-alt', 'rs-chrome']) {
				expect(ratio('rs-fg', surface)).toBeGreaterThanOrEqual(7);
				expect(ratio('rs-text-muted', surface)).toBeGreaterThanOrEqual(6);
				expect(ratio('rs-text-faint', surface)).toBeGreaterThanOrEqual(4.5);
			}
			expect(ratio('rs-line', 'rs-bg')).toBeGreaterThanOrEqual(3);
		}
		// A palette's note title colour: as readable as body text on the note.
		for (const p of BUILTIN_PALETTES.filter((q) => q.vars['rs-title'])) {
			expect(contrastRatio(parseHex(p.vars['rs-title']!)!, parseHex(p.vars['rs-bg']!)!), p.id).toBeGreaterThanOrEqual(7);
		}
		// A palette's Jetty button: its text and key readable on it.
		for (const p of BUILTIN_PALETTES.filter((q) => q.vars['rs-jetty-button'])) {
			const v = (k: string) => parseHex(p.vars[k]!)!;
			expect(contrastRatio(v('rs-jetty-button-fg'), v('rs-jetty-button')), p.id).toBeGreaterThanOrEqual(7);
			expect(contrastRatio(v('rs-jetty-button-key'), v('rs-jetty-button')), p.id).toBeGreaterThanOrEqual(4.5);
			expect(contrastRatio(v('rs-jetty-button-fg'), v('rs-jetty-button-hover')), p.id).toBeGreaterThanOrEqual(7);
			expect(contrastRatio(v('rs-jetty-button-key'), v('rs-jetty-button-hover')), p.id).toBeGreaterThanOrEqual(4.5);
		}
	});

	it('a palette\'s own heading colours are readable and all different', async () => {
		const { contrastRatio, parseHex } = await import('../src/themes/contrast');
		for (const p of BUILTIN_PALETTES) {
			const own = Object.entries(p.vars).filter(([k]) => /^h[1-6]-color$/.test(k)).map(([, v]) => v);
			if (!own.length) continue;
			const bg = parseHex(p.vars['rs-bg']!)!;
			for (const c of own) expect(contrastRatio(parseHex(c)!, bg), `${p.id} ${c}`).toBeGreaterThanOrEqual(4.5);
			expect(new Set([...own, finishPalette(p.vars, p.strong)['rs-accent-text']]).size, p.id).toBe(own.length + 1);
		}
	});
});

import { effectivePaletteVars, tintPaletteVars } from '../src/themes/accent-palettes';
import { BAR_PAGES, BARS, CHROME_SURFACES, SURFACE_BAR_PAGES, SURFACE_BARS } from '../src/themes/manager';
import { accentColours, CHROME_STEP, CONTRAST_PAIRS, contrastFixes, contrastRatio, finishPalette, fromOklch, LINE_CONTRAST, lightness, parseHex, resolveToken, surfaceVars, toHex, toOklch } from '../src/themes/contrast';
import { readFileSync } from 'node:fs';

describe('contrast', () => {
	const check = (vars: Record<string, string>) => CONTRAST_PAIRS.filter(([t, s, min]) => {
		const a = parseHex(resolveToken(vars, t) ?? '');
		const b = parseHex(resolveToken(vars, s) ?? '');
		return !a || !b || contrastRatio(a, b) < min - 0.01;
	}).map(([t, s]) => `${t} on ${s}`);

	it('every built-in palette meets every pairing once the guard is applied', () => {
		for (const p of BUILTIN_PALETTES) expect(check(finishPalette(p.vars, p.strong)), p.id).toEqual([]);
	});
	it('every built-in palette meets the targets as written, without the guard changing it', () => {
		for (const p of BUILTIN_PALETTES) {
			const v = { ...p.vars, ...surfaceVars(p.vars) };
			expect(contrastFixes({ ...v, ...accentColours(v, p.strong) }), p.id).toEqual({});
		}
	});
	it('the keyboard\'s ring stands out on every surface it is drawn on, and the words in its tint are readable', () => {
		const over = (top: [number, number, number], under: [number, number, number], a: number) => top.map((x, i) => x * a + under[i]! * (1 - a)) as [number, number, number];
		for (const { name, v } of everySurface()) {
			const c = (k: string) => parseHex(resolveToken(v, k) ?? '')!;
			for (const surface of ['rs-bg', 'rs-bg-alt', 'rs-chrome', 'rs-base1'].filter(c)) {
				expect(contrastRatio(c('rs-accent-text'), c(surface)), `${name} ring on ${surface}`).toBeGreaterThanOrEqual(4.5);
				expect(contrastRatio(c('rs-fg'), over(c('rs-accent-text'), c(surface), 0.16)), `${name} words on ${surface}`).toBeGreaterThanOrEqual(4.5);
			}
		}
	});
	it('the keyboard marker is 3:1 against both sides, whatever accent is chosen: the surface outside it, and its fill or the gap inside', () => {
		for (const { name, v } of everySurface(['#fff3a0', '#111111', '#808080', '#ffffff', '#1b2a6b'])) {
			const c = (k: string) => parseHex(resolveToken(v, k) ?? '')!;
			for (const surface of ['rs-bg', 'rs-bg-alt', 'rs-chrome', 'rs-base1'].filter(c)) expect(contrastRatio(c('rs-accent-text'), c(surface)), `${name} ring on ${surface}`).toBeGreaterThanOrEqual(3);
			// Focus's row and a main button: the gap is the page's colour or a popup's, and the fill has to stand out from it too.
			for (const gap of ['rs-bg', 'rs-bg-alt']) expect(contrastRatio(c('rs-accent-fill'), c(gap)), `${name} fill beside ${gap}`).toBeGreaterThanOrEqual(3);
		}
	});
	/** Every set of surfaces the accent is worked out on: each palette's page, bars and Jetty; with the palettes' accents, or these. */
	function* everySurface(accents?: string[]) {
		for (const p of BUILTIN_PALETTES) for (const [part, own] of Object.entries({ page: p.vars, bars: p.bars, Jetty: p.chrome })) {
			if (own) for (const accent of accents ?? [p.vars['rs-accent']!]) yield { name: `${p.id} ${part} ${accent}`, accent, v: finishPalette({ ...own, 'rs-accent': accent }, p.strong) };
		}
	}
	it('a palette has one accent: nothing else in it is written by hand, on its bars and Jetty neither', () => {
		for (const p of BUILTIN_PALETTES) {
			const all = [p.vars, p.bars, p.chrome].flatMap((v) => Object.keys(v ?? {}));
			expect(all.filter((k) => /^rs-(?:accent|on-accent|modeline-ba|selected|hover)|^(?:interactive|text)-/.test(k)), p.id).toEqual(['rs-accent']);
		}
	});
	it('the accent keeps its hue on every surface, and is clear there, whatever colour is chosen', () => {
		// As designed, then awkward ones: pale yellow, near black, mid grey, white, navy.
		for (const list of [undefined, ['#fff3a0', '#111111', '#808080', '#ffffff', '#1b2a6b']]) for (const { name, accent, v } of everySurface(list)) {
			const c = (k: string) => parseHex(v[k]!)!;
			const [, chroma, hue] = toOklch(parseHex(accent)!);
			for (const k of ['rs-accent', 'rs-accent-text', 'rs-accent-fill']) {
				const [, c1, h1] = toOklch(c(k));
				// A grey has no hue: it stays grey. So has a colour taken nearly to white.
				if (chroma < 0.02) expect(c1, `${name} ${k} stays grey`).toBeLessThan(0.02);
				else if (c1 > 0.03) expect(Math.min(Math.abs(h1 - hue), 360 - Math.abs(h1 - hue)), `${name} ${k} hue`).toBeLessThanOrEqual(8);
				expect(contrastRatio(c(k), c('rs-bg')), `${name} ${k}`).toBeGreaterThanOrEqual(3);
			}
			expect(v['rs-accent-rgb'], name).toBe(c('rs-accent').join(', '));
			expect(contrastRatio(c('rs-on-accent'), c('rs-accent-fill')), `${name} words on a button`).toBeGreaterThanOrEqual(4.5);
			expect(check(v).filter((x) => x.startsWith('rs-accent-text') && !x.includes('null')), name).toEqual([]);
		}
	});
	it('gives every palette the same structure: chrome a clear step from the note, lines at 3:1', () => {
		for (const p of BUILTIN_PALETTES) {
			const v = finishPalette(p.vars);
			const [bg, chrome, line] = ['rs-bg', 'rs-chrome', 'rs-line'].map((t) => parseHex(resolveToken(v, t) ?? '')!);
			// Plain Light's near white and Air Light's pale green are close to the note (the owner's choices): set apart from it by their lines.
			if (!['plain-light', 'air-light'].includes(p.id)) expect(Math.abs(lightness(chrome!) - lightness(bg!)), p.id).toBeGreaterThanOrEqual(CHROME_STEP - 0.01);
			else expect(Math.abs(lightness(chrome!) - lightness(bg!)), p.id).toBeGreaterThan(0);
			expect(contrastRatio(line!, bg!), p.id).toBeGreaterThanOrEqual(LINE_CONTRAST - 0.01);
			// Raised in a dark palette, set back in a light one.
			expect(lightness(chrome!) > lightness(bg!), p.id).toBe(p.mode === 'dark');
		}
	});
	it('keeps the default palettes at high contrast: text 14:1 on the note and 12:1 on the chrome, quiet text 7:1 on the note', () => {
		for (const id of ['focus-light', 'focus-dark']) {
			const v = finishPalette(BUILTIN_PALETTES.find((p) => p.id === id)!.vars);
			const ratio = (a: string, b: string) => contrastRatio(parseHex(resolveToken(v, a)!)!, parseHex(resolveToken(v, b)!)!);
			expect(ratio('rs-fg', 'rs-bg'), id).toBeGreaterThan(14);
			expect(ratio('rs-fg', 'rs-chrome'), id).toBeGreaterThan(12);
			expect(ratio('rs-text-faint', 'rs-bg'), id).toBeGreaterThan(7);
		}
	});
	it('the High Contrast palettes: pure black and white, all text 7:1 or more wherever it is, lines 7:1', () => {
		for (const [id, bg, fg] of [['contrast-dark', '#000000', '#ffffff'], ['contrast-light', '#ffffff', '#000000']] as const) {
			const v = finishPalette(BUILTIN_PALETTES.find((p) => p.id === id)!.vars, true);
			const ratio = (a: string, b: string) => contrastRatio(parseHex(resolveToken(v, a)!)!, parseHex(resolveToken(v, b)!)!);
			expect([v['rs-bg'], v['rs-fg']]).toEqual([bg, fg]);
			for (const [text, surface] of CONTRAST_PAIRS) expect(ratio(text, surface), `${id} ${text} on ${surface}`).toBeGreaterThanOrEqual(text === 'rs-fg' ? 15 : 7 - 0.01);
			expect(ratio('rs-line', 'rs-bg'), id).toBeGreaterThanOrEqual(7);
			expect(ratio('rs-hairline', 'rs-bg'), id).toBeGreaterThanOrEqual(3);
			expect(ratio('rs-fg', 'rs-highlight-bg'), id).toBeGreaterThanOrEqual(7);
		}
	});
	it("the stylesheet's own defaults are the default palettes', as worked out", () => {
		const css = readFileSync(new URL('../../app/src/renderer/styles/tokens.css', import.meta.url), 'utf8');
		for (const mode of ['dark', 'light'] as const) {
			const block = new RegExp(`body\\.theme-${mode} \\{([^}]*)\\}`).exec(css)![1]!;
			const own = finishPalette(BUILTIN_PALETTES.find((p) => p.id === `focus-${mode}`)!.vars);
			for (const [, k, v] of block.matchAll(/--(rs-[\w-]+): ([^;]+);/g)) if (own[k!]) expect(v, `${mode} --${k}`).toBe(own[k!]);
			expect(block).toContain(`--rs-accent-text: ${own['rs-accent-text']};`);
		}
	});
	it('the two styles have the same tokens, and work their colours out again on every surface', () => {
		const read = (style: string) => readFileSync(new URL(`../../app/src/renderer/styles/style-${style}.css`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
		const tokens = (style: string) => [...read(style).matchAll(/([^{}]+)\{([^}]*)\}/g)].slice(0, 2).map((m) => [...m[2]!.matchAll(/(?:^|[;\s])(--[\w-]+):/g)].map((d) => d[1]!));
		expect(tokens('air')).toEqual(tokens('focus'));
		expect(tokens('focus').flat().length).toBeGreaterThan(40);
		const every = [...CHROME_SURFACES, ...BARS, ...BAR_PAGES, ...SURFACE_BARS, ...SURFACE_BAR_PAGES].join(', ');
		for (const style of ['focus', 'air']) expect(read(style)).toContain(`:where(body.style-${style}, body.style-${style} :is(${every})) {`);
	});
	it('list rows paint their highlight inside the inset, so neighbours\' highlights never touch', () => {
		const rows = /\.(?:jetty-item|jetty-option|suggestion-item|menu-item|open-tabs-item|aglc-hist-row)\b/;
		const files = ['app/src/renderer/styles/jetty.css', 'app/src/renderer/styles/popups.css', 'app/src/renderer/styles/compact.css', '../plugins/aglc4/styles.css'];
		const bleeding: string[] = [];
		for (const f of files) {
			const css = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
			for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
				const [sel, body] = [m[1]!.trim(), m[2]!];
				// Only rules that colour a row itself: the last part of a selector (not a badge or key inside it).
				const subjects = sel.split(/,(?![^(]*\))/).map((part) => part.trim().split(/\s*[\s>+~]\s*(?![^(]*\))/).pop()!);
				if (!subjects.some((x) => rows.test(x) && !/jetty-chip/.test(x))) continue;
				for (const d of body.matchAll(/(?:^|;)\s*background:\s*([^;]+)/g)) {
					if (!/^(?:none|transparent)$/.test(d[1]!.trim()) && !/padding-box/.test(d[1]!)) bleeding.push(`${f}: ${sel}`);
				}
			}
		}
		expect(bleeding).toEqual([]);
	});
	it('a palette\'s own bars meet every pairing as designed, and stand well apart from its page', () => {
		const own = BUILTIN_PALETTES.filter((p) => p.bars);
		expect(own.map((p) => p.id)).toEqual(['focus-dark', 'focus-light']);
		for (const p of own) {
			const bars = { ...p.bars!, 'rs-accent': p.vars['rs-accent']! };
			const v = finishPalette(bars);
			expect(check(v).filter((x) => !x.startsWith('rs-comment')), p.id).toEqual([]); // no comments on a bar
			const made = { ...bars, ...surfaceVars(bars) };
			expect(contrastFixes({ ...made, ...accentColours(made) }), p.id).toEqual({});
			// Every colour the bars use is their own: none is left to the page's.
			expect(Object.keys(finishPalette(BUILTIN_PALETTES.find((q) => q.id === 'plain-dark')!.vars)).filter((k) => /^rs-(?!base[4-8]|modeline|highlight|comment|fg-alt|title|strong|em)/.test(k) && !(k in v)), p.id).toEqual([]);
		}
	});
	it('the stylesheet works its colours out again on every bar a palette may colour', () => {
		const css = readFileSync(new URL('../../app/src/renderer/styles/tokens.css', import.meta.url), 'utf8');
		for (const list of [`body.has-bars :is(${[...BARS, ...BAR_PAGES].join(', ')}),`, `body.has-surface-bars :is(${[...SURFACE_BARS, ...SURFACE_BAR_PAGES].join(', ')}),`]) {
			expect(css.split(list).length - 1, list).toBe(2);
		}
	});
	it('the stylesheet colours the same surfaces as the Jetty as the palettes do', () => {
		const styles = (f: string) => readFileSync(new URL(`../../app/src/renderer/styles/${f}`, import.meta.url), 'utf8');
		const jetty = styles('jetty.css');
		// Where they have colours of their own, the shared variables are worked out again there.
		const surfaces = `:is(${CHROME_SURFACES.join(', ')})`;
		expect(jetty).toContain(`body.light-chrome-in-dark ${surfaces}`);
		expect(styles('tokens.css')).toContain(`body.theme-dark, body.theme-light,\nbody.own-chrome ${surfaces} {\n\t--background-primary: var(--rs-bg);`);
		const tints = /\n([^{}\n]*) \{\n\t--rs-accent-wash:/.exec(styles('tokens.css'))![1]!.split(', ');
		for (const s of CHROME_SURFACES) expect(tints, s).toContain(s);
	});
	it('Accent Tint palettes shade chrome and surfaces from any chosen accent colour while meeting every contrast target', () => {
		const accents = [
			...Array.from({ length: 24 }, (_, i) => toHex(fromOklch([0.58, 0.17, i * 15]))),
			'#fff3a0', '#111111', '#808080', '#ffffff', '#000000', '#1b2a6b', '#e11d48', '#10b981', '#7c3aed',
		];
		for (const id of ['accent-tint-dark', 'accent-tint-light'] as const) {
			const p = BUILTIN_PALETTES.find((q) => q.id === id)!;
			expect(p.tintFromAccent).toBe(true);
			for (const accent of accents) {
				const raw = effectivePaletteVars(p, accent);
				const v = finishPalette(raw);
				expect(check(v), `${id} ${accent}`).toEqual([]);
				const bg = parseHex(v['rs-bg']!)!;
				const chrome = parseHex(v['rs-chrome']!)!;
				expect(Math.abs(lightness(chrome) - lightness(bg)), `${id} ${accent} chrome step`).toBeGreaterThanOrEqual(CHROME_STEP - 0.01);
				expect(lightness(chrome) > lightness(bg), `${id} ${accent} chrome polarity`).toBe(p.mode === 'dark');
				const [, inC, inH] = toOklch(parseHex(accent)!);
				const [, chC, chH] = toOklch(chrome);
				if (inC < 0.015) expect(chC, `${id} ${accent} neutral chrome`).toBeLessThan(0.01);
				else {
					expect(chC, `${id} ${accent} tinted chrome`).toBeGreaterThan(0.01);
					expect(Math.min(Math.abs(chH - inH), 360 - Math.abs(chH - inH)), `${id} ${accent} chrome hue`).toBeLessThanOrEqual(10);
				}
			}
			// Changing accent colour visibly changes chrome colour.
			expect(tintPaletteVars(p.mode, '#e11d48')['rs-chrome']).not.toBe(tintPaletteVars(p.mode, '#10b981')['rs-chrome']);
		}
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
