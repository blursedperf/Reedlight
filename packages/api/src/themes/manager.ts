import { errorSummary } from '../util';
import type { App } from '../app';
import { Events, type EventRef } from '../events';
import { getActiveIconPack, setIconPack } from '../icons';
import { Notice } from '../ui';
import { BUILTIN_PALETTES, type Palette } from './palettes';
import { finishPalette, meetContrast, parseHex, resolveToken, toHex } from './contrast';

export type { Palette };

/** What a CSS theme or snippet may not contain: everything that could load something from elsewhere. */
export function cssProblems(css: string): string[] {
	const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
	const problems: string[] = [];
	if (/@import\b/i.test(text)) problems.push('@import');
	for (const m of text.matchAll(/url\(\s*(['"]?)([^'")\s]*)/gi)) {
		const target = m[2] ?? '';
		if (!/^(?:data:|#)/i.test(target)) problems.push(`url(${target})`);
	}
	if (/\b(?:https?|wss?|ftp):\/\//i.test(text.replace(/url\([^)]*\)/gi, ''))) problems.push('a web address');
	if (/expression\s*\(|behavior\s*:|-moz-binding/i.test(text)) problems.push('script in CSS');
	return [...new Set(problems)];
}

function hexToRgb(hex: string): [number, number, number] | null {
	const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
	if (!m) return null;
	let h = m[1]!;
	if (h.length === 3) h = h.split('').map((c) => c + c).join('');
	return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
	const [rr, gg, bb] = [r / 255, g / 255, b / 255];
	const max = Math.max(rr, gg, bb);
	const min = Math.min(rr, gg, bb);
	const l = (max + min) / 2;
	if (max === min) return [0, 0, l * 100];
	const d = max - min;
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	const h = max === rr ? (gg - bb) / d + (gg < bb ? 6 : 0) : max === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4;
	return [h * 60, s * 100, l * 100];
}

/** Relative luminance (WCAG). */
function luminance([r, g, b]: [number, number, number]): number {
	const c = [r, g, b].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
	return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

/** Tokens that follow the accent colour, for an accent chosen in Appearance. */
export function accentVars(hex: string): Record<string, string> | null {
	const rgb = hexToRgb(hex);
	if (!rgb) return null;
	const [h, s, l] = rgbToHsl(rgb);
	const onAccent = luminance(rgb) > 0.45 ? '#0b1018' : '#ffffff';
	const c = `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
	return {
		'rs-accent': c, 'rs-accent-rgb': rgb.join(', '), 'rs-accent-text': c, 'rs-accent-fill': c,
		'ragstone-accent-h': h.toFixed(1), 'ragstone-accent-s': `${s.toFixed(1)}%`, 'ragstone-accent-l': `${l.toFixed(1)}%`,
		'rs-on-accent': onAccent, 'rs-modeline-bar': c, 'rs-modeline-badge-bg': c, 'rs-modeline-badge-fg': onAccent,
		'ragstone-table-header-text': c,
	};
}

/**
 * The surfaces in the Jetty's colours: the Jetty and its sidebars, dialogs, and everything that floats over a note
 * (menus, suggestion lists, notices, hover previews, editor tooltips such as citation problems, hints). The app's
 * stylesheet lists the same ones (jetty.css, tokens.css); a unit test keeps them in step.
 */
export const CHROME_SURFACES = ['.jetty', '.jetty-sidebar-rail', '.jetty-pinned-sidebar', '.modal', '.menu', '.suggestion-container', '.notice', '.hover-popover', '.cm-tooltip', '.jetty-hint', '.shortcuts-tooltip', '.tooltip'] as const;
/** The bars, which a palette may give colours of their own (`Palette.bars`): the window's, and those of the surfaces above. */
export const BARS = ['.jetty-handle', '.workspace-tab-header-container', '.workspace-leaf-spine', '.status-bar', '.compact-jetty-button'] as const;
export const SURFACE_BARS = ['.jetty-head', '.jetty-tabs', '.jetty-pinned-head', '.jetty-sidebar-rail', '.settings-titlebar', '.mod-settings > .modal-close-button', '.vertical-tab-sidebar'] as const;
/** What stands on a bar in the page's colours: the shown tab, which opens onto the page. */
export const BAR_PAGES = ['.workspace-tab-header.is-active'] as const;
export const SURFACE_BAR_PAGES = ['.jetty-tabs:not(.is-searching) > .jetty-tab.is-active', '.jetty-pinned-tab.is-active'] as const;
/** Light mode's dark Jetty and floating surfaces (the app's stylesheet gives them their own dark tokens), unless they take the theme's colours. */
const DARK_CHROME = `body.theme-light:not(.light-chrome) :is(${CHROME_SURFACES.join(', ')})`;
/** In dark mode, where a dark palette's own chrome (Reeds Night's timber) goes. */
const DARK_MODE_CHROME = `body.theme-dark :is(${CHROME_SURFACES.join(', ')})`;
/** In dark mode, the same surfaces in the light palette's colours, when Settings asks for them light. */
const LIGHT_CHROME_IN_DARK = `body.theme-dark.light-chrome-in-dark :is(${CHROME_SURFACES.join(', ')})`;
/** The lightest of those surfaces, which the accent must stand out on. */
const DARK_CHROME_SURFACE: [number, number, number] = [0x13, 0x25, 0x2c];

/** The accent for the dark chrome in light mode: the same colour, lightened only as far as reading it there needs. */
export function darkChromeAccentVars(hex: string, surface: [number, number, number] = DARK_CHROME_SURFACE): Record<string, string> | null {
	const rgb = parseHex(hex);
	if (!rgb) return null;
	const fill = meetContrast(rgb, surface, 3);
	const text = meetContrast(rgb, surface, 4.5);
	const hover = meetContrast(text, surface, 7);
	const on = luminance(fill) > 0.45 ? '#061b1e' : '#ffffff';
	const [f, t, h] = [toHex(fill), toHex(text), toHex(hover)];
	return {
		'rs-accent': f, 'rs-accent-rgb': fill.map(Math.round).join(', '), 'rs-accent-fill': f, 'rs-accent-text': t,
		'rs-on-accent': on, 'text-on-accent': on, 'text-accent': t, 'text-accent-hover': h,
		'interactive-accent': f, 'interactive-accent-hover': h,
	};
}

function block(selector: string, vars: Record<string, string>): string {
	const lines: string[] = [];
	for (const [k, v] of Object.entries(vars)) lines.push(`\t--${k}: ${v};`);
	return `${selector} {\n${lines.join('\n')}\n}\n`;
}

/**
 * The app's appearance: light or dark, the palette for each, accent colour, fonts, icon set, an
 * installed CSS theme and CSS snippets. Settings are kept in the trove's app.json; themes and
 * snippets are files in `.ragstone/themes/<name>/theme.css` and `.ragstone/snippets/<name>.css`.
 */
/** CSS generic families, used as they are ("system-ui" is the system's font, not a font named so). */
const GENERIC_FONTS = new Set(['system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'sans-serif', 'serif', 'monospace']);

/** The font-family value for a font setting: the family named (quoted), then a fallback; '' for none. */
export function fontStack(name: string, mono: boolean): string {
	const n = name.trim().replace(/"/g, '');
	if (!n) return '';
	const fallback = mono ? 'monospace' : 'sans-serif';
	return GENERIC_FONTS.has(n) ? `${n}, ${fallback}` : `"${n}", ${fallback}`;
}

export class CustomCss extends Events {
	/** Installed CSS themes (folder names) and snippets (file names without .css). */
	themes: string[] = [];
	snippets: string[] = [];
	private extraPalettes: Palette[] = [];
	private paletteEl: HTMLStyleElement | null = null;
	private themeEl: HTMLStyleElement | null = null;
	private snippetEls = new Map<string, HTMLStyleElement>();
	private refused = new Map<string, string[]>();

	constructor(private app: App) {
		super();
	}

	get themesFolder(): string { return `${this.app.vault.configDir}/themes`; }
	get snippetsFolder(): string { return `${this.app.vault.configDir}/snippets`; }

	// ---------------------------------------------------------------------------------------------
	// Palettes

	getPalettes(mode?: 'dark' | 'light'): Palette[] {
		const all = [...BUILTIN_PALETTES, ...this.extraPalettes];
		return mode ? all.filter((p) => p.mode === mode) : all;
	}

	getPalette(id: string): Palette | null {
		return this.getPalettes().find((p) => p.id === id) ?? null;
	}

	/** Add a palette (from a plugin); returns a function that removes it. */
	registerPalette(p: Palette): () => void {
		this.extraPalettes.push(p);
		this.apply();
		return () => {
			this.extraPalettes = this.extraPalettes.filter((x) => x !== p);
			this.apply();
		};
	}

	/**
	 * The bars' own colours: of the palette showing, and of the one the Jetty and dialogs are in (null: the dark ones, which
	 * have none). A chosen accent shows on them too, made readable there. A CSS theme colours the bars itself, with `rs-chrome`.
	 */
	private barsCss(page: Palette, surface: Palette | null, finish: (vars: Record<string, string>) => Record<string, string>): string {
		const css = (cls: string, p: Palette | null, bars: readonly string[], pages: readonly string[]) => {
			const own = this.app.config.cssTheme ? undefined : p?.bars;
			document.body.toggleClass(cls, !!own);
			const accent = own && this.app.config.accentColor ? darkChromeAccentVars(String(this.app.config.accentColor), parseHex(own['rs-chrome']!)!) : null;
			return p && own ? block(`body.${cls} :is(${bars.join(', ')})`, finishPalette({ ...own, ...(accent ?? {}) })) + block(`body.${cls} :is(${pages.join(', ')})`, finish(p.vars)) : '';
		};
		return css('has-bars', page, BARS, BAR_PAGES) + css('has-surface-bars', surface, SURFACE_BARS, SURFACE_BAR_PAGES);
	}

	isDark(): boolean {
		const scheme = this.app.config.theme;
		return scheme === 'dark' || (scheme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
	}

	/** Apply everything: mode, palettes, accent, fonts, icons. */
	apply(): void {
		const c = this.app.config;
		const body = document.body;
		const dark = this.isDark();
		body.toggleClass('theme-dark', dark);
		body.toggleClass('theme-light', !dark);

		const darkP = this.getPalette(String(c.darkPalette)) ?? this.getPalette('focus-dark')!;
		const lightP = this.getPalette(String(c.lightPalette)) ?? this.getPalette('focus-light')!;
		const accent = c.accentColor ? accentVars(String(c.accentColor)) : null;
		// Each mode's tokens, with the accent and the shared surfaces, then nudged where a pairing would fall short of WCAG AA.
		const finish = (vars: Record<string, string>) => finishPalette({ ...vars, ...(accent ?? {}) });
		const light = finish(lightP.vars);
		// The dark chrome in light mode takes the light mode's accent too (yours, or the palette's).
		// A palette may bring its own chrome for the Jetty and dialogs (Ragstone's timber), with an accent of its own
		// (gold); a chosen accent colour wins. The accent is measured against that chrome.
		const ownChrome = (p: typeof lightP, fallback: string): Record<string, string> => {
			const own = p.chrome ?? {};
			const surface = parseHex(own['rs-bg'] ?? '') ?? DARK_CHROME_SURFACE;
			return { ...own, ...(darkChromeAccentVars(String(c.accentColor || own['rs-accent'] || fallback), surface) ?? {}) };
		};
		const chrome = ownChrome(lightP, resolveToken(light, 'rs-accent') ?? '');
		const darkChrome = darkP.chrome ? ownChrome(darkP, '') : null;
		const css = block('body.theme-dark', finish(darkP.vars)) + block('body.theme-light', light)
			+ (Object.keys(chrome).length ? block(DARK_CHROME, chrome) : '') + (darkChrome ? block(DARK_MODE_CHROME, darkChrome) : '')
			// Light Jetty and dialogs in dark mode: the light palette as it is, with its accent (tokens.css works out the rest there).
			+ block(LIGHT_CHROME_IN_DARK, light)
			+ this.barsCss(dark ? darkP : lightP, dark && c.chromeColoursDark === 'light' ? lightP : !dark && c.chromeColours !== 'theme' ? null : dark ? darkP : lightP, finish);
		if (!this.paletteEl) this.paletteEl = document.head.createEl('style', { attr: { id: 'ragstone-palette' } });
		this.paletteEl.textContent = css;
		body.dataset.paletteDark = darkP.id;
		body.dataset.paletteLight = lightP.id;

		const font = (prop: string, value: unknown) => {
			const stack = typeof value === 'string' ? fontStack(value, prop === '--font-monospace') : '';
			if (stack) body.style.setProperty(prop, stack);
			else body.style.removeProperty(prop);
		};
		font('--font-interface', c.interfaceFont);
		font('--font-text-override', c.textFont);
		font('--font-monospace', c.monospaceFont);
		body.style.setProperty('--font-text-size', `${c.fontSize}px`);
		body.toggleClass('is-readable-line-width', !!c.readableLineLength);
		// Off only when switched off: settings saved before there was a choice keep coloured headings.
		body.toggleClass('plain-headings', c.colouredHeadings === false);
		body.toggleClass('heading-rules', c.headingRules === true);
		body.toggleClass('looseleaf-tab-strip', c.looseleafTabStrip === true);
		body.toggleClass('vertical-tabs', c.verticalTabs === true);
		body.toggleClass('light-chrome', c.chromeColours === 'theme');
		body.toggleClass('light-chrome-in-dark', c.chromeColoursDark === 'light');
		body.toggleClass('style-focus', c.style !== 'air');
		body.toggleClass('style-air', c.style === 'air');
		body.toggleClass('flat-depth', c.depth !== 'raised');
		const density = this.app.density();
		for (const d of ['compact', 'comfortable', 'spacious']) body.toggleClass(`density-${d}`, density === d);
		const tableDensity = c.tableDensity ?? 'compact';
		for (const d of ['compact', 'comfortable', 'spacious']) body.toggleClass(`table-density-${d}`, tableDensity === d);

		const before = getActiveIconPack();
		setIconPack(String(c.iconSet || 'phosphor'), String(c.iconWeight || 'regular'));
		const after = getActiveIconPack();
		body.dataset.iconSet = after.id;
		body.dataset.iconWeight = after.weight;
		void before;

		this.app.workspace?.trigger('css-change');
		this.trigger('css-change');
	}

	// ---------------------------------------------------------------------------------------------
	// CSS themes and snippets (files in the trove)

	/** Find installed themes and snippets, and load the chosen ones. */
	async load(): Promise<void> {
		const { adapter } = this.app.vault;
		this.themes = [];
		this.snippets = [];
		if (await adapter.exists(this.themesFolder)) {
			for (const folder of (await adapter.list(this.themesFolder)).folders) {
				if (await adapter.exists(`${folder}/theme.css`)) this.themes.push(folder.slice(folder.lastIndexOf('/') + 1));
			}
		}
		if (await adapter.exists(this.snippetsFolder)) {
			this.snippets = (await adapter.list(this.snippetsFolder)).files.filter((f) => f.endsWith('.css')).map((f) => f.slice(f.lastIndexOf('/') + 1, -4));
		}
		this.themes.sort((a, b) => a.localeCompare(b));
		this.snippets.sort((a, b) => a.localeCompare(b));
		await this.loadTheme();
		await this.loadSnippets();
		this.trigger('css-change');
	}

	/** Why a theme or snippet was not loaded, if it was refused. */
	refusal(kind: 'theme' | 'snippet', name: string): string[] | null {
		return this.refused.get(`${kind}:${name}`) ?? null;
	}

	private async readChecked(kind: 'theme' | 'snippet', name: string, path: string): Promise<string | null> {
		let css: string;
		try {
			css = await this.app.vault.adapter.read(path);
		} catch (e) {
			console.error(`Could not read a ${kind}:`, errorSummary(e));
			return null;
		}
		const problems = cssProblems(css);
		this.refused.delete(`${kind}:${name}`);
		if (problems.length) {
			this.refused.set(`${kind}:${name}`, problems);
			new Notice(`The ${kind} “${name}” was not loaded: it refers to something outside the app (${problems.join(', ')}), which Ragstone does not allow.`, 10000);
			return null;
		}
		return css;
	}

	private async loadTheme(): Promise<void> {
		const name = String(this.app.config.cssTheme ?? '');
		this.themeEl?.detach();
		this.themeEl = null;
		document.body.toggleClass('has-css-theme', false);
		if (!name || !this.themes.includes(name)) return;
		const css = await this.readChecked('theme', name, `${this.themesFolder}/${name}/theme.css`);
		if (css === null) return;
		this.themeEl = document.head.createEl('style', { attr: { 'data-theme': name } });
		this.themeEl.textContent = css;
		document.body.toggleClass('has-css-theme', true);
	}

	private async loadSnippets(): Promise<void> {
		for (const el of this.snippetEls.values()) el.detach();
		this.snippetEls.clear();
		for (const name of this.enabledSnippets()) {
			if (!this.snippets.includes(name)) continue;
			const css = await this.readChecked('snippet', name, `${this.snippetsFolder}/${name}.css`);
			if (css === null) continue;
			const el = document.head.createEl('style', { attr: { 'data-snippet': name } });
			el.textContent = css;
			this.snippetEls.set(name, el);
		}
	}

	enabledSnippets(): string[] {
		const v = this.app.config.enabledSnippets;
		return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
	}

	async setTheme(name: string): Promise<void> {
		await this.app.setConfig('cssTheme', name);
		await this.loadTheme();
		this.trigger('css-change');
	}

	async setSnippetEnabled(name: string, enabled: boolean): Promise<void> {
		const set = new Set(this.enabledSnippets());
		if (enabled) set.add(name); else set.delete(name);
		await this.app.setConfig('enabledSnippets', [...set]);
		await this.loadSnippets();
		this.trigger('css-change');
	}

	/** Write a starter theme to edit, and return its folder name. */
	async createThemeTemplate(): Promise<string> {
		const { adapter } = this.app.vault;
		let name = 'my-theme';
		for (let n = 2; await adapter.exists(`${this.themesFolder}/${name}`); n++) name = `my-theme-${n}`;
		await adapter.write(`${this.themesFolder}/${name}/theme.css`, THEME_TEMPLATE);
		await adapter.write(`${this.themesFolder}/${name}/manifest.json`, JSON.stringify({ name, version: '0.1.0', author: '' }, null, '\t'));
		await this.load();
		return name;
	}

	override on(name: 'css-change', callback: () => unknown, ctx?: unknown): EventRef;
	override on(name: string, callback: (...data: any[]) => unknown, ctx?: unknown): EventRef;
	override on(name: string, callback: (...data: any[]) => unknown, ctx?: unknown): EventRef {
		return super.on(name, callback, ctx);
	}
}

const THEME_TEMPLATE = `/*
 * A Ragstone theme. It is loaded after the app's stylesheet, so anything here wins.
 *
 * Quickest change: override the palette tokens for dark and/or light mode. Every colour in the app
 * comes from these (see packages/api/src/themes/palettes.ts for the full list):
 *   --rs-bg, --rs-bg-alt, --rs-base0 … --rs-base8        surfaces, darkest to lightest (dark mode)
 *   --rs-fg, --rs-text-muted, --rs-text-faint             text
 *   --rs-accent (accent), --rs-red, --rs-orange, --rs-yellow, --rs-green,
 *   --rs-teal, --rs-cyan, --rs-violet, --rs-magenta      and their *-rgb and *-text forms
 *   --rs-hairline, --rs-border-subtle, --rs-border-strong
 *   --h1-color … --h6-color                                  heading colours
 *
 * Themes cannot load anything from outside the app: @import and url() other than data: are refused.
 */

body.theme-dark {
	/* --rs-bg: #101010; */
}

body.theme-light {
	/* --rs-bg: #fffdf7; */
}
`;
