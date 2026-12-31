/**
 * The palettes made for the two styles (Settings › Appearance › Style): Focus, with deep green bars round a bright page,
 * and Air, with pale, fresh ones that fall back. Each is Ragstone Light or Dark with other surfaces. Any palette can be
 * used with either style.
 */
import type { Palette } from './palettes';

/** Focus's bars: near-white text and a bright leaf accent on deep green, a shade apart in light and dark mode. */
const deepBars = (bg: string, chrome: string, base: [string, string, string]): Record<string, string> => ({
	'rs-bg': bg, 'rs-bg-alt': bg, 'rs-base0': bg, 'rs-base1': base[0], 'rs-base2': base[1], 'rs-base3': base[2],
	'rs-chrome': chrome, 'rs-fg': '#f3f8ef', 'rs-text-muted': '#d7e6db', 'rs-text-faint': '#b9d0c1', 'rs-border-strong': '#a3c2b1', 'rs-comment': '#b9d0c1',
	'rs-blue': '#b9e986', 'rs-blue-rgb': '185, 233, 134', 'rs-blue-text': '#b9e986', 'rs-blue-fill': '#b9e986', 'rs-on-accent': '#10261e',
	'rs-red': '#ffb4a8', 'rs-red-rgb': '255, 180, 168', 'rs-red-text': '#ffb4a8', 'rs-orange': '#f3c08f', 'rs-orange-rgb': '243, 192, 143', 'rs-orange-text': '#f3c08f',
	'rs-yellow': '#f2db8d', 'rs-yellow-rgb': '242, 219, 141', 'rs-yellow-text': '#f2db8d', 'rs-green': '#b9e986', 'rs-green-rgb': '185, 233, 134', 'rs-green-text': '#b9e986',
	'rs-teal': '#a9e0d6', 'rs-teal-text': '#a9e0d6', 'rs-cyan': '#a9daec', 'rs-cyan-rgb': '169, 218, 236', 'rs-cyan-text': '#a9daec',
	'rs-violet': '#d2c5f5', 'rs-violet-rgb': '210, 197, 245', 'rs-violet-text': '#d2c5f5', 'rs-magenta': '#f0bcd4', 'rs-magenta-rgb': '240, 188, 212', 'rs-magenta-text': '#f0bcd4',
	'rs-modeline-badge-bg': '#b9e986', 'rs-modeline-badge-fg': '#10261e',
});

export function stylePalettes(base: Palette[]): Palette[] {
	const from = (id: string, own: Omit<Palette, 'mode'>): Palette => {
		const p = base.find((x) => x.id === id)!;
		return { ...p, ...own, vars: { ...p.vars, ...own.vars } };
	};
	return [
		from('ragstone-dark', {
			id: 'focus-dark', name: 'Focus Dark',
			vars: { 'rs-bg-alt': '#19211e' },
			bars: deepBars('#0a2119', '#0d2a20', ['#1a4031', '#24503f', '#2f6150']),
		}),
		from('ragstone-light', {
			id: 'focus-light', name: 'Focus Light',
			vars: { 'rs-bg-alt': '#f2f5eb', 'rs-base0': '#e9eee0', 'rs-base1': '#e3e9d8', 'rs-chrome': '#dfe7d3', 'rs-modeline-bg': '#dfe7d3', 'ragstone-stripe': '#f2f5eb' },
			bars: deepBars('#173a2f', '#1d4638', ['#2c5a49', '#376a57', '#447a66']),
		}),
		from('ragstone-dark', {
			id: 'air-dark', name: 'Air Dark',
			vars: {
				'rs-bg-alt': '#1a2521', 'rs-chrome': '#2c5847', 'rs-modeline-bg': '#2c5847', 'rs-text-muted': '#dce8e0', 'rs-text-faint': '#c0cfc5',
				'rs-blue-text': '#a9e6d0',
			},
		}),
		from('ragstone-light', {
			id: 'air-light', name: 'Air Light',
			vars: {
				'rs-bg-alt': '#f8fced', 'rs-base0': '#f1f9e1', 'rs-base1': '#ebf6d6', 'rs-base2': '#dbeebc', 'rs-base3': '#c3dca0',
				'rs-chrome': '#e5f8c4', 'rs-modeline-bg': '#e5f8c4', 'ragstone-stripe': '#f8fced',
			},
		}),
	];
}
