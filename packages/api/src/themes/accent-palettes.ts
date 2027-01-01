/**
 * Additional Ragstone palettes:
 * - Azure Dark & Azure Light: clean, modern azure blue themes with crisp azure-tinted chrome.
 * - Accent Tint Dark & Accent Tint Light: dynamic palettes that shade chrome, surfaces, lines
 *   and headings in OKLCH from the user's chosen Accent colour (Settings › Appearance).
 */
import { fromOklch, parseHex, toHex, toOklch } from './contrast';
import type { Palette } from './palettes';

/** Semantic colours shared by the tinted dark surfaces (all ≥ 4.5:1 on dark bg, bg-alt, base0..2). */
const TINT_SEMANTIC_DARK: Record<string, string> = {
	'rs-red': '#f29b94',
	'rs-orange': '#eeaf7e',
	'rs-green': '#9ed698',
	'rs-teal': '#89d6ce',
	'rs-yellow': '#ebd075',
	'rs-magenta': '#ebaacb',
	'rs-violet': '#c6b5f5',
	'rs-cyan': '#8fd0ea',
	'rs-magenta-rgb': '235, 170, 203',
	'rs-green-rgb': '158, 214, 152',
	'rs-yellow-rgb': '235, 208, 117',
	'rs-red-rgb': '242, 155, 148',
	'rs-orange-rgb': '238, 175, 126',
	'rs-cyan-rgb': '143, 208, 234',
	'rs-violet-rgb': '198, 181, 245',
	'rs-red-text': '#f29b94',
	'rs-orange-text': '#eeaf7e',
	'rs-yellow-text': '#ebd075',
	'rs-green-text': '#9ed698',
	'rs-teal-text': '#b7e3de',
	'rs-magenta-text': '#ebaacb',
	'rs-violet-text': '#c6b5f5',
	'rs-cyan-text': '#8fd0ea',
	'rs-highlight-bg': '#665a22',
	'color-blue': '#8cc0f7',
	'color-blue-rgb': '140, 192, 247',
};

/** Semantic colours shared by the tinted light surfaces (all ≥ 4.5:1 on light bg, bg-alt, base0..2). */
const TINT_SEMANTIC_LIGHT: Record<string, string> = {
	'rs-red': '#9e2620',
	'rs-orange': '#854312',
	'rs-green': '#1f6138',
	'rs-teal': '#125e5c',
	'rs-yellow': '#634604',
	'rs-magenta': '#7c2b59',
	'rs-violet': '#4f3a8f',
	'rs-cyan': '#135772',
	'rs-magenta-rgb': '124, 43, 89',
	'rs-green-rgb': '31, 97, 56',
	'rs-yellow-rgb': '99, 70, 4',
	'rs-red-rgb': '158, 38, 32',
	'rs-orange-rgb': '133, 67, 18',
	'rs-cyan-rgb': '19, 87, 114',
	'rs-violet-rgb': '79, 58, 143',
	'rs-red-text': '#9e2620',
	'rs-orange-text': '#854312',
	'rs-yellow-text': '#5c4104',
	'rs-green-text': '#1f6138',
	'rs-teal-text': '#125755',
	'rs-magenta-text': '#762653',
	'rs-violet-text': '#4f3a8f',
	'rs-cyan-text': '#135772',
	'rs-highlight-bg': '#f6dd86',
	'color-blue': '#1d5da8',
	'color-blue-rgb': '29, 93, 168',
};

/**
 * Build a complete palette shaded from `accentHex` in OKLCH: the note stays crisp and readable,
 * while chrome, popups, surface steps, borders, inks and headings carry a refined tint of the accent's hue.
 * A neutral grey/black/white accent yields a clean monochrome neutral palette.
 */
export function tintPaletteVars(mode: 'dark' | 'light', accentHex: string): Record<string, string> {
	const parsed = parseHex(accentHex) ?? parseHex(mode === 'dark' ? '#63a4ff' : '#2563eb')!;
	const [, rawChroma, hue] = toOklch(parsed);
	const chroma = rawChroma < 0.015 ? 0 : rawChroma;
	const shade = (L: number, maxC: number): string => toHex(fromOklch([L, Math.min(chroma, maxC), hue]));

	if (mode === 'dark') {
		const fg = shade(0.955, 0.008);
		const muted = shade(0.865, 0.015);
		const faint = shade(0.77, 0.018);
		const chrome = shade(0.285, 0.036);
		return {
			...TINT_SEMANTIC_DARK,
			'rs-bg': shade(0.195, 0.016),
			'rs-bg-alt': shade(0.23, 0.022),
			'rs-base0': shade(0.165, 0.014),
			'rs-base1': shade(0.26, 0.028),
			'rs-base2': shade(0.31, 0.032),
			'rs-base3': shade(0.37, 0.034),
			'rs-base4': shade(0.57, 0.024),
			'rs-base5': shade(0.68, 0.02),
			'rs-base8': '#ffffff',
			'rs-fg': fg,
			'rs-fg-alt': muted,
			'rs-chrome': chrome,
			'rs-accent': toHex(parsed),
			'rs-modeline-bg': chrome,
			'rs-modeline-fg': fg,
			'rs-text-faint': faint,
			'rs-text-muted': muted,
			'rs-hairline': shade(0.305, 0.028),
			'rs-border-subtle': shade(0.365, 0.03),
			'rs-border-strong': shade(0.75, 0.022),
			'rs-comment': faint,
			'rs-title': '#ffffff',
			'rs-strong': fg,
			'rs-em': fg,
			'h1-color': '#ffffff',
			'h2-color': shade(0.97, 0.012),
			'h3-color': shade(0.942, 0.018),
			'h4-color': shade(0.914, 0.024),
			'h5-color': shade(0.886, 0.028),
			'h6-color': shade(0.858, 0.032),
		};
	}

	const fg = shade(0.195, 0.016);
	const muted = shade(0.33, 0.022);
	const faint = shade(0.425, 0.02);
	const chrome = shade(0.922, 0.032);
	return {
		...TINT_SEMANTIC_LIGHT,
		'rs-bg': shade(0.99, 0.004),
		'rs-bg-alt': shade(0.968, 0.013),
		'rs-base0': shade(0.954, 0.018),
		'rs-base1': shade(0.932, 0.024),
		'rs-base2': shade(0.89, 0.03),
		'rs-base3': shade(0.825, 0.032),
		'rs-base4': shade(0.62, 0.022),
		'rs-base5': shade(0.42, 0.02),
		'rs-base8': shade(0.12, 0.012),
		'rs-fg': fg,
		'rs-fg-alt': muted,
		'rs-chrome': chrome,
		'rs-accent': toHex(parsed),
		'rs-modeline-bg': chrome,
		'rs-modeline-fg': fg,
		'rs-text-faint': faint,
		'rs-text-muted': muted,
		'rs-hairline': shade(0.88, 0.026),
		'rs-border-subtle': shade(0.805, 0.028),
		'rs-border-strong': shade(0.43, 0.022),
		'rs-comment': faint,
		'rs-title': shade(0.225, 0.044),
		'rs-strong': fg,
		'rs-em': fg,
		'h1-color': shade(0.225, 0.044),
		'h2-color': shade(0.258, 0.044),
		'h3-color': shade(0.291, 0.042),
		'h4-color': shade(0.324, 0.04),
		'h5-color': shade(0.357, 0.038),
		'h6-color': shade(0.39, 0.036),
	};
}

/** Resolve a palette's tokens for a chosen accent (shading chrome and surfaces when `tintFromAccent` is set). */
export function effectivePaletteVars(palette: Palette, accentColor?: string): Record<string, string> {
	const chosen = accentColor && parseHex(accentColor) ? accentColor : palette.vars['rs-accent']!;
	if (palette.tintFromAccent) return tintPaletteVars(palette.mode, chosen);
	return { ...palette.vars, 'rs-accent': chosen };
}

export const EXTRA_PALETTES: Palette[] = [
	{
		// Clean, modern azure blue on deep midnight slate.
		id: 'azure-dark',
		name: 'Azure Dark',
		mode: 'dark',
		vars: {
			'rs-bg': '#10151f',
			'rs-bg-alt': '#151c29',
			'rs-base0': '#0c1018',
			'rs-base1': '#1a2334',
			'rs-base2': '#222f45',
			'rs-base3': '#2e3e59',
			'rs-base4': '#687d9a',
			'rs-base5': '#93a7c2',
			'rs-base8': '#ffffff',
			'rs-fg': '#eff4fb',
			'rs-fg-alt': '#cbd8ea',
			'rs-chrome': '#1d293e',
			'rs-red': '#f49995',
			'rs-orange': '#f0b17f',
			'rs-green': '#8fd6a4',
			'rs-teal': '#7dd6d2',
			'rs-yellow': '#edd174',
			'rs-accent': '#5ca8ff',
			'rs-magenta': '#ebaacd',
			'rs-violet': '#c4b5f7',
			'rs-cyan': '#7fd0f2',
			'rs-magenta-rgb': '235, 170, 205',
			'rs-green-rgb': '143, 214, 164',
			'rs-yellow-rgb': '237, 209, 116',
			'rs-red-rgb': '244, 153, 149',
			'rs-orange-rgb': '240, 177, 127',
			'rs-cyan-rgb': '127, 208, 242',
			'rs-violet-rgb': '196, 181, 247',
			'rs-modeline-bg': '#1d293e',
			'rs-modeline-fg': '#eff4fb',
			'rs-text-faint': '#a7b8cf',
			'rs-text-muted': '#cbd8ea',
			'rs-hairline': '#222f45',
			'rs-border-subtle': '#2e3e59',
			'rs-border-strong': '#9fb2cc',
			'rs-red-text': '#f49995',
			'rs-orange-text': '#f0b17f',
			'rs-yellow-text': '#edd174',
			'rs-green-text': '#8fd6a4',
			'rs-teal-text': '#b2e4e1',
			'rs-magenta-text': '#ebaacd',
			'rs-violet-text': '#c4b5f7',
			'rs-cyan-text': '#7fd0f2',
			'rs-comment': '#a7b8cf',
			'rs-highlight-bg': '#665a22',
			'rs-title': '#ffffff',
			'rs-strong': '#eff4fb',
			'rs-em': '#eff4fb',
			'h1-color': '#ffffff',
			'h2-color': '#eef5ff',
			'h3-color': '#dcebff',
			'h4-color': '#cadffb',
			'h5-color': '#b8d4f8',
			'h6-color': '#a6c8f5',
			'color-blue': '#7ab8ff',
			'color-blue-rgb': '122, 184, 255',
		},
	},
	{
		// Clean, modern azure blue on crisp sunlit alabaster.
		id: 'azure-light',
		name: 'Azure Light',
		mode: 'light',
		vars: {
			'rs-bg': '#fcfdfe',
			'rs-bg-alt': '#f3f7fc',
			'rs-base0': '#edf4fc',
			'rs-base1': '#e3eef9',
			'rs-base2': '#d2e3f4',
			'rs-base3': '#b9d2ec',
			'rs-base4': '#7c94b0',
			'rs-base5': '#42556b',
			'rs-base8': '#080e17',
			'rs-fg': '#111a28',
			'rs-fg-alt': '#2d3d53',
			'rs-chrome': '#dceafa',
			'rs-red': '#a1252c',
			'rs-orange': '#874510',
			'rs-green': '#1c633b',
			'rs-teal': '#0e5f63',
			'rs-yellow': '#634604',
			'rs-accent': '#1466d6',
			'rs-magenta': '#7c2b5d',
			'rs-violet': '#4d3b94',
			'rs-cyan': '#0e597a',
			'rs-magenta-rgb': '124, 43, 93',
			'rs-green-rgb': '28, 99, 59',
			'rs-yellow-rgb': '99, 70, 4',
			'rs-red-rgb': '161, 37, 44',
			'rs-orange-rgb': '135, 69, 16',
			'rs-cyan-rgb': '14, 89, 122',
			'rs-violet-rgb': '77, 59, 148',
			'rs-modeline-bg': '#dceafa',
			'rs-modeline-fg': '#111a28',
			'rs-text-faint': '#45576d',
			'rs-text-muted': '#2d3d53',
			'rs-hairline': '#d2e3f4',
			'rs-border-subtle': '#b9d2ec',
			'rs-border-strong': '#45576d',
			'rs-red-text': '#a1252c',
			'rs-orange-text': '#874510',
			'rs-yellow-text': '#5c4104',
			'rs-green-text': '#1c633b',
			'rs-teal-text': '#0e585c',
			'rs-magenta-text': '#762657',
			'rs-violet-text': '#4d3b94',
			'rs-cyan-text': '#0e597a',
			'rs-comment': '#45576d',
			'rs-highlight-bg': '#f6dd86',
			'rs-title': '#0c254a',
			'rs-strong': '#111a28',
			'rs-em': '#111a28',
			'h1-color': '#0c254a',
			'h2-color': '#122f59',
			'h3-color': '#193968',
			'h4-color': '#204478',
			'h5-color': '#284f88',
			'h6-color': '#305a98',
			'color-blue': '#1466d6',
			'color-blue-rgb': '20, 102, 214',
		},
	},
	{
		// Dynamically shades dark chrome, surfaces and headings from the user's chosen Accent colour.
		id: 'accent-tint-dark',
		name: 'Accent Tint Dark',
		mode: 'dark',
		tintFromAccent: true,
		vars: tintPaletteVars('dark', '#63a4ff'),
	},
	{
		// Dynamically shades light chrome, surfaces and headings from the user's chosen Accent colour.
		id: 'accent-tint-light',
		name: 'Accent Tint Light',
		mode: 'light',
		tintFromAccent: true,
		vars: tintPaletteVars('light', '#2563eb'),
	},
];
