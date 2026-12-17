/**
 * Contrast guard. Every text colour the stylesheet puts on a surface is listed here with the WCAG
 * minimum it must meet (4.5:1 for text, 7:1 for body text, 3:1 for icons). When a palette — built in,
 * from a plugin, or with a custom accent — falls short, the text colour is moved toward black or white
 * until it passes. Keep this list in step with the app's stylesheet (packages/app/src/renderer/styles) when a new pairing is added.
 */

/** [text token, surface token, minimum ratio, where it is used]. */
export const CONTRAST_PAIRS: [string, string, number, string][] = [
	['rl-fg', 'rl-bg', 7, 'note text'],
	['rl-fg', 'rl-bg-alt', 7, 'file tree, popups'],
	['rl-fg', 'rl-base1', 7, 'buttons'],
	['rl-fg', 'rl-chrome', 4.5, 'controls, menus on the chrome'],
	['rl-text-muted', 'rl-bg', 7, 'header line, breadcrumbs'],
	['rl-text-muted', 'rl-bg-alt', 7, 'descriptions, popups'],
	['rl-text-muted', 'rl-chrome', 6, 'tabs, bottom bar, settings navigation'],
	['rl-text-faint', 'rl-chrome', 4.5, 'unfocused tabs, prompt instructions'],
	['rl-text-faint', 'rl-bg', 4.5, 'placeholders, counts'],
	['rl-text-faint', 'rl-bg-alt', 4.5, 'suggestion notes, command prefixes'],
	['rl-blue-text', 'rl-bg', 4.5, 'active tab, links'],
	['rl-blue-text', 'rl-bg-alt', 4.5, 'folders, selected rows'],
	['rl-blue-text', 'rl-base0', 4.5, 'prompt label, key hints'],
	['rl-blue-text', 'rl-chrome', 4.5, "the iPhone's Jetty button, key hints in the top bar"],
	['rl-magenta-text', 'rl-bg-alt', 4.5, 'trove title'],
	['rl-magenta-text', 'rl-base0', 4.5, 'settings group titles'],
	['rl-magenta-text', 'rl-base1', 4.5, 'property keys'],
	['rl-comment', 'rl-bg', 4.5, '%% comments'],
	['rl-comment', 'rl-base1', 4.5, 'frontmatter'],
	['rl-teal-text', 'rl-base1', 4.5, 'inline code'],
	['rl-yellow-text', 'rl-base2', 4.5, 'hotkeys, file-type tags'],
	['rl-yellow-text', 'rl-bg-alt', 4.5, 'search highlights in popups'],
	['rl-orange-text', 'rl-bg', 4.5, 'bold'],
	['rl-orange-text', 'rl-bg-alt', 4.5, 'warnings in popups'],
	['rl-red-text', 'rl-bg', 4.5, 'errors'],
	['rl-red-text', 'rl-bg-alt', 4.5, 'errors in popups'],
	['rl-green-text', 'rl-bg', 4.5, 'italic'],
	['rl-violet-text', 'rl-bg', 4.5, 'footnotes'],
	['rl-modeline-badge-fg', 'rl-modeline-badge-bg', 4.5, 'modeline badge'],
	['rl-on-accent', 'rl-blue-fill', 4.5, 'primary buttons'],
];

type RGB = [number, number, number];

export function parseHex(hex: string): RGB | null {
	const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
	if (!m) return null;
	let h = m[1]!;
	if (h.length === 3) h = h.split('').map((c) => c + c).join('');
	return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function toHex(c: RGB): string {
	return `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
}

export function luminance([r, g, b]: RGB): number {
	const lin = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
	return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: RGB, b: RGB): number {
	const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
	return (x + 0.05) / (y + 0.05);
}

/** Follow `var(--x)` references to a colour, within one palette's tokens. */
export function resolveToken(vars: Record<string, string>, token: string): string | null {
	let v = vars[token];
	for (let i = 0; v !== undefined && i < 6; i++) {
		const m = /^var\(--([a-z0-9-]+)(?:,[^)]*)?\)$/i.exec(v.trim());
		if (!m) return v;
		v = vars[m[1]!];
	}
	return v ?? null;
}

/** `fg` moved toward black or white (whichever the surface contrasts with) until it meets `min`. */
export function meetContrast(fg: RGB, bg: RGB, min: number): RGB {
	if (contrastRatio(fg, bg) >= min) return fg;
	const target: RGB = luminance(bg) > 0.18 ? [0, 0, 0] : [255, 255, 255];
	for (let t = 0.05; t <= 1.0001; t += 0.05) {
		const c = fg.map((v, i) => v + (target[i]! - v) * t) as RGB;
		if (contrastRatio(c, bg) >= min) return c;
	}
	return target;
}

/**
 * Overrides that make a palette meet every pair. Returns only the tokens that changed, so palettes that
 * already pass are left exactly as designed.
 */
export function contrastFixes(vars: Record<string, string>): Record<string, string> {
	const fixed: Record<string, string> = {};
	const current = (t: string) => fixed[t] ?? resolveToken(vars, t);
	for (const [text, surface, min] of CONTRAST_PAIRS) {
		const fg = parseHex(current(text) ?? '');
		const bg = parseHex(current(surface) ?? '');
		if (!fg || !bg) continue;
		const better = meetContrast(fg, bg, min);
		if (better !== fg) fixed[text] = toHex(better);
	}
	return fixed;
}

/** CIE L* (0 black to 100 white) of a colour: steps in it look alike whatever the palette. */
export function lightness(c: RGB): number {
	const y = luminance(c);
	return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
}

function mix(a: RGB, b: RGB, t: number): RGB {
	return a.map((v, i) => v + (b[i]! - v) * t) as RGB;
}

/** `from` moved toward `to` in small steps until `done` says it has gone far enough. */
function stepToward(from: RGB, to: RGB, done: (c: RGB) => boolean): RGB {
	for (let t = 0.01; t <= 1.0001; t += 0.01) {
		// Rounded as it will be written, so the colour kept is the one that was measured.
		const c = mix(from, to, t).map(Math.round) as RGB;
		if (done(c)) return c;
	}
	return to;
}

/** How far the chrome (tab strips, the bottom bar, settings' page list, controls) stands from the note, in L*. */
export const CHROME_STEP = 6;
/** Structural lines (under the tab strip, between panes, around boxes and popups): WCAG's 3:1 for UI against the note. */
export const LINE_CONTRAST = 3;
/** Minor separators (menu dividers, rows within a list): visible, quieter than a structural line. */
export const HAIRLINE_CONTRAST = 1.9;

/**
 * The surfaces and lines every palette shares, worked out from its note background and text so that each palette
 * has the same crisp structure: the chrome a clear step from the note (lighter in a dark palette, darker in a light
 * one, toward the text colour so it keeps the palette's tint), and lines at fixed contrasts against the note.
 */
export function surfaceVars(vars: Record<string, string>): Record<string, string> {
	const bg = parseHex(resolveToken(vars, 'rl-bg') ?? '');
	const fg = parseHex(resolveToken(vars, 'rl-fg') ?? '');
	if (!bg || !fg) return {};
	const base = lightness(bg);
	const chrome = stepToward(bg, fg, (c) => Math.abs(lightness(c) - base) >= CHROME_STEP);
	const line = stepToward(bg, fg, (c) => contrastRatio(c, bg) >= LINE_CONTRAST);
	const hairline = stepToward(bg, fg, (c) => contrastRatio(c, bg) >= HAIRLINE_CONTRAST);
	return {
		// A palette may choose its own chrome (Reedlight's deeper blue); lines are worked out for every palette.
		'rl-chrome': parseHex(vars['rl-chrome'] ?? '') ? vars['rl-chrome']! : toHex(chrome), 'rl-line': toHex(line), 'rl-hairline': toHex(hairline), 'rl-border-subtle': toHex(line),
	};
}

/** A palette's tokens as the app applies them: its shared surfaces, then nudged where a pairing falls short. */
export function finishPalette(vars: Record<string, string>): Record<string, string> {
	const v = { ...vars, ...surfaceVars(vars) };
	// Every palette has a fill for primary buttons and chosen chips: its accent, unless it brings one of its own.
	if (!v['rl-blue-fill'] && v['rl-blue']) v['rl-blue-fill'] = v['rl-blue'];
	return { ...v, ...contrastFixes(v) };
}
