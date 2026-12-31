/** Where each built-in palette comes from, in a line, for Settings › Appearance (palettes.ts is generated). */
import type { Palette } from './palettes';

const DOOM = 'From the DoomEsque theme.';

const ABOUT: Record<string, string> = {
	'ragstone-dark': 'Ragstone\'s own, the default: deep slate with near-white text at high contrast and a light moss accent.',
	'ragstone-light': 'Ragstone\'s own, the default: near-white limestone with black text at high contrast, moss green bars and a deep green accent.',
	'plain-dark': 'Ragstone\'s own: very dark grey with light text at high contrast and a green accent.',
	'plain-light': 'Ragstone\'s own: white with dark text at high contrast, very light chrome and a green accent.',
	'contrast-dark': 'Ragstone\'s own, the highest contrast: bright white on black, with strong lines and an azure blue accent.',
	'contrast-light': 'Ragstone\'s own, the highest contrast: black on white, with strong lines and an azure blue accent.',
	'reeds-night': 'Deep blue water by night, with a timber Jetty.',
	'reeds-day': 'White notes among fresh green reeds, with a rich walnut Jetty and sharp gold.',
	'reeds-young': 'Light blue water by day, with a new timber Jetty (Reeds Day until 2.4).',
	'crisp-dark': 'Ragstone\'s own: quiet greys with a hint of teal.',
	'crisp-light': 'Ragstone\'s own: quiet greys with a hint of teal.',
	one: 'After Doom One, from Doom Emacs.',
	'one-light': 'After Doom One Light, from Doom Emacs.',
	vibrant: 'After Doom Vibrant, from Doom Emacs.',
	dracula: 'After the Dracula colour scheme.',
	'tokyo-night': 'After the Tokyo Night colour scheme.',
	gruvbox: 'After the Gruvbox colour scheme.',
	'gruvbox-light': 'After the Gruvbox colour scheme.',
	'nord-light': 'After the Nord colour scheme.',
	'solarized-light': 'After the Solarized colour scheme.',
	'tomorrow-day': 'After the Tomorrow colour scheme.',
	cyberpunk: DOOM,
	'retro-terminal': DOOM,
	'suit-and-tie': DOOM,
	'suit-and-tie-light': DOOM,
	'chambers-dark': DOOM,
	'chambers-light': DOOM,
};

/** A line on where `p` comes from: its own `about`, a built-in's, or nothing (a plugin's or custom palette). */
export function paletteAbout(p: Palette | null | undefined): string {
	if (!p) return '';
	return p.about ?? ABOUT[p.id] ?? '';
}
