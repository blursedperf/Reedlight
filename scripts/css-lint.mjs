#!/usr/bin/env node
/*
 * Design-token lint for the app stylesheet and the built-in plugins' (docs/design/polish-plan.md §3.1):
 * spacing (padding, margin, gap) must use --space-* tokens (or values worked out from them and the density
 * tokens), and font sizes --text-* tokens or em. Tokens are what the Density setting changes, so a raw value
 * would not follow it. Small values that are
 * part of a shape, not spacing (0, 1–3px nudges), are allowed; anything else needs an entry in ALLOW.
 *
 *   node scripts/css-lint.mjs
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** The stylesheets checked: the app's (one file for each part), and each built-in plugin's that is written on the tokens. */
const STYLES = 'packages/app/src/renderer/styles';
const FILES = [
	...readdirSync(join(ROOT, STYLES)).filter((f) => f.endsWith('.css')).sort().map((f) => `${STYLES}/${f}`),
	'plugins/pomodoro-flashcards/styles.css',
	'plugins/database/styles.css',
	'plugins/daily-planner/styles.css',
	'plugins/tasks/styles.css',
	'plugins/aglc4/styles.css',
	'plugins/bluebook/styles.css',
];
/** Selector fragments allowed a raw value, with why. */
const ALLOW = [
	['body.is-frameless', 'padding', 'room for the window buttons: sized by the system (env) or the macOS traffic lights'],
	['.welcome h1', 'font-size', 'display heading, one-off'],
	['.cm-panel.cm-search [name=close]', 'font-size', 'CodeMirror close glyph'],
	['.markdown-rendered .task-list-item-checkbox', 'margin', 'aligns the checkbox to the text baseline'],
	['.prompt-input-container::before', 'padding', 'key-cap shape'],
	['.cm-inline-code', 'padding', 'inline code shape'],
	['.markdown-rendered code', 'padding', 'inline code shape'],
	['input.color-picker', 'padding', 'native colour swatch inset'],
	['.app-container', 'padding', 'iPhone and iPad: clear of the status bar, home indicator and rounded corners, sized by the system (env)'],
	['.jetty-handle', 'padding', 'iPad: top bar extends behind the status bar, sized by the system (env)'],
	['.is-compact .compact-jetty-button', 'padding', 'clear of the home indicator, sized by the system (env)'],
	['.is-compact .compact-jetty-grab', 'padding', 'full-screen compact Jetty extends behind the status bar (env)'],
	['.is-compact .jetty-head', 'padding', 'clear of landscape rounded corners and Dynamic Island (env)'],
	['.is-compact .jetty.is-peek', 'padding', 'clear of the home indicator unless the keyboard covers it (env)'],
	['.welcome', 'padding', 'the welcome screen on iPhone and iPad: clear of the status bar, notch and home indicator (env)'],
	['.is-compact .settings-titlebar', 'padding', 'full-screen compact Settings titlebar extends behind the Dynamic Island (env)'],
	['.modal-container.mod-prompt', 'padding', 'prompt modal clears the status bar and Dynamic Island (env)'],
	['.is-compact .pomo-fc-view-root', 'padding', 'Pomodoro Flashcards on a phone: clear of the home indicator (env)'],
	['.mod-mobile .pomo-fc-modal-dialog .pomo-fc-modal-header', 'padding', 'Pomodoro Flashcards on a phone: clear of the Dynamic Island (env)'],
	['.is-compact .dp-body', 'padding', 'Daily Planner on a phone: clear of the home indicator (env)'],
	['.is-compact .vertical-tab-content-container', 'padding', 'clear of the home indicator, sized by the system (env)'],
	['.bb-pv-', 'font-size', 'printed page preview uses physical typographic points'],
];

const problems = [];
for (const file of FILES) {
	const css = readFileSync(join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
	const ok = (v) => /^(?:0|auto|inherit|0 auto|-?[0-3]px)$/.test(v) || !/\d(?:px|rem)\b/.test(v.replace(/var\([^)]*\)/g, '').replace(/calc\([^)]*\)/g, (c) => (/--space-|--status-h|--header-band|--control-h/.test(c) ? '' : c)));
	for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		const selector = m[1].trim().replace(/\s+/g, ' ');
		if (/^body(?:\.density-\w+|\.theme-\w+(?:, body\.theme-\w+)?)?$/.test(selector) || selector.startsWith('@keyframes') || /^(from|to)$/.test(selector)) continue;
		for (const decl of m[2].split(';')) {
			const d = /^\s*([a-z-]+)\s*:\s*(.+?)\s*$/s.exec(decl);
			if (!d) continue;
			const [, prop, value] = d;
			const kind = /^(?:padding|margin|gap|row-gap|column-gap)(?:-|$)/.test(prop) ? 'spacing' : prop === 'font-size' ? 'font-size' : null;
			if (!kind) continue;
			const fine = kind === 'font-size' ? /var\(--text-|var\(--h[1-6]-size\)|em\b|inherit|var\(--font-text-size\)/.test(value) : value.split(/\s+(?![^(]*\))/).every(ok);
			if (fine) continue;
			if (ALLOW.some(([sel, p]) => selector.includes(sel) && prop.startsWith(p))) continue;
			const line = css.slice(0, m.index).split('\n').length;
			problems.push(`${file}:${line} ${selector} { ${prop}: ${value} }`);
		}
	}
}
/*
 * Colours in the built-in plugins: only Ragstone's own --rs-* tokens (docs/design/crisp.md). A colour written into a
 * plugin, or taken from an Obsidian alias (--text-muted, --background-primary, --interactive-accent…), or a tint of
 * the accent mixed by hand, drifts from the app as palettes change; the tokens for tints are --rs-accent-wash, -wash-strong,
 * -line, -line-strong, --rs-red-wash and --rs-green-wash. The printed page in the page previews is exempt: paper is
 * black on white whatever the palette.
 */
const PLUGIN_STYLES = readdirSync(join(ROOT, 'plugins')).map((p) => `plugins/${p}/styles.css`)
	.filter((f) => { try { readFileSync(join(ROOT, f)); return true; } catch { return false; } });
const PRINTED_PAGE = /\.(?:aglc|bb)-pv-(?:page|content|clip|current|measure|para|marker|hnum-[a-z]+|code|codeblock|table|hr|separator|pagenum|slot|body|block|sc|fnref|fnnum|footnotes|fn-rule|footnote|footer)(?![\w-])/;
const OBSIDIAN_COLOUR = /var\(--(?:background-[a-z-]+|text-(?:normal|muted|faint|accent(?:-hover)?|error|warning|success|on-accent|selection|highlight-bg)|interactive-[a-z-]+|color-[a-z]+(?:-rgb)?|h[1-6]-color)\b/;
const LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgb|hsl)a?\(\s*[\d.]/;
const HAND_TINT = /rgba?\(\s*var\(--rs-[a-z]+-rgb\)|color-mix\([^;]*var\(--rs-accent(?:-fill|-text)?\)/;
for (const file of PLUGIN_STYLES) {
	const css = readFileSync(join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
	for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		const selector = m[1].trim().replace(/\s+/g, ' ');
		if (PRINTED_PAGE.test(selector)) continue;
		for (const decl of m[2].split(';')) {
			const d = /^\s*([a-z-]+)\s*:\s*(.+?)\s*$/s.exec(decl);
			if (!d || d[1].startsWith('--') && !/color|bg|accent|line|fg/.test(d[1])) continue;
			const why = OBSIDIAN_COLOUR.test(d[2]) ? 'an Obsidian colour alias' : LITERAL.test(d[2]) ? 'a colour literal' : HAND_TINT.test(d[2]) ? 'a tint mixed by hand' : null;
			if (!why) continue;
			const line = css.slice(0, m.index + m[1].length).split('\n').length;
			problems.push(`${file}:${line} ${selector} { ${d[1]}: ${d[2]} } uses ${why}; use an --rs-* token`);
		}
	}
}

/*
 * The keyboard marker is drawn in keyboard.css alone, one way everywhere: no other stylesheet gives what has the keyboard (:focus,
 * a list's chosen row, the classes keyboard-lead.ts sets) a ring, a shadow, a border or a fill, nor takes one away.
 */
const KEYBOARD = /:focus(?:-visible)?\b(?!-)|\.(?:jetty-option|suggestion-item|aglc-hist-row)\.is-selected|\.keeps-marker|\.(?:keys-lead|keys-away|window-away)\b|\[data-keyboard-region/;
/** Selector fragments let off, with why. */
const KEYBOARD_ALLOW = [
	['.cm-content :focus::selection', "selected words in a table's cell, not where the keyboard is"],
	['.aglc-hist-row.is-selected', "the version shown is chosen, whether or not the list has the keyboard (keyboard.css marks it when it does)"],
];
for (const file of new Set([...FILES, ...PLUGIN_STYLES])) {
	if (file.endsWith('/keyboard.css')) continue;
	const css = readFileSync(join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
	for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		const selector = m[1].trim().replace(/\s+/g, ' ');
		if (!KEYBOARD.test(selector.replace(/:not\([^)]*\)/g, '')) || !/(?:^|;)\s*(?:outline|box-shadow|border|background)(?:-[a-z-]+)?\s*:/.test(m[2])) continue;
		if (KEYBOARD_ALLOW.some(([part]) => selector.includes(part))) continue;
		problems.push(`${file}:${css.slice(0, m.index + m[1].length).split('\n').length} ${selector} draws on what has the keyboard; keyboard.css does`);
	}
}

/*
 * Nothing else may look like the marker: no solid ring in the accent, 2px or more, in another stylesheet (a place something dragged would go
 * is dashed, and what is chosen has a wash or a hairline). And keyboard.css wins by its place in the order, never by !important.
 */
const ACCENT = String.raw`var\(--(?:rs-accent(?:-text|-fill)?|interactive-accent|marker-(?:line|ring))\)`;
const RING = new RegExp(String.raw`(?:^|;)\s*(?:outline|border)\s*:\s*(?:[2-9]px|var\(--marker-width\))\s+solid\s+${ACCENT}|(?:^|[\s,:])0 0 0 (?:1\.5|[2-9])px ${ACCENT}`);
for (const file of new Set([...FILES, ...PLUGIN_STYLES])) {
	const css = readFileSync(join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
	const at = (i) => `${file}:${css.slice(0, i).split('\n').length}`;
	if (file.endsWith('/keyboard.css')) {
		for (const m of css.matchAll(/!important/g)) problems.push(`${at(m.index)} uses !important; remove the rule in the marker's way`);
		continue;
	}
	for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
		if (RING.test(m[2])) problems.push(`${at(m.index + m[1].length)} ${m[1].trim().replace(/\s+/g, ' ')} draws a solid accent ring, which only the keyboard has; use a dashed line, a wash or a hairline`);
	}
}

/*
 * What differs between the styles (Focus, Air) is a token that both set, in style-focus.css and style-air.css: no other stylesheet
 * names a style, so neither is the other with exceptions.
 */
for (const file of new Set([...FILES, ...PLUGIN_STYLES])) {
	if (/\/style-(?:focus|air)\.css$/.test(file)) continue;
	const css = readFileSync(join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
	for (const m of css.matchAll(/\.style-(?:focus|air)\b/g)) problems.push(`${file}:${css.slice(0, m.index).split('\n').length} names a style; give both style files a token for it`);
}

if (problems.length) {
	console.error(`Design-token lint: ${problems.length} problem(s); use --space-* / --text-* / --rs-* tokens or add to ALLOW:`);
	for (const p of problems) console.error(`  ${p}`);
	process.exit(1);
}
console.log(`Design-token lint passed: spacing and font sizes use tokens (${FILES.length} stylesheets); plugins' colours are --rs-* tokens (${PLUGIN_STYLES.length}).`);
