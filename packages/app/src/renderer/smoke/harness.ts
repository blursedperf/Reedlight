/** What every smoke check set shares: the check type, the checks a narrow window skips, waiting, key presses and test files. */
import { type App, defaultJettyKey, defaultPlankKey, Platform } from '@ragstone/api';

export const splitCells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|');

/** A check's result; `ms` is how long it took, so a slow or stuck one can be found. */
export interface Check { name: string; ok: boolean; detail?: string; skipped?: string; ms?: number }

/**
 * What a check returns: true when it passes, text saying what went wrong, or `{ skip }` when it tests a host feature
 * this host does not have (desktop has them all; the iOS run skips, for instance, printing to PDF). A skipped check
 * is reported with its reason and is not a failure.
 */
export type CheckResult = boolean | string | { skip: string };

/**
 * Checks of what a narrow window (one pane at a time: the compact layout, an iPhone) leaves out on purpose, by the
 * start of their names, and why. The rest of the suite runs on a narrow window as on a wide one.
 */
export const WIDE_ONLY: [string, string][] = [
	['keyboard: the arrows go from every control', 'a phone has one pane, and its Jetty and Settings are laid out for touch'],
	['hotkeys:', 'the hotkey editor is not on a phone'],
	['AGLC4: Insert blank footnote opens the footnote pane', 'a phone writes footnotes in the note itself'],
	['AGLC4: the page preview and Word export show embeds', 'the page preview needs a page\'s width beside the note'],
	['AGLC4: page preview', 'the page preview needs a page\'s width beside the note'],
	['AGLC4: the footnote pane is a strip', 'a phone writes footnotes in the note itself'],
	['AGLC4: the footnote pane lets go', 'a phone writes footnotes in the note itself'],
	['AGLC4: the footnote pane round trip', 'a phone writes footnotes in the note itself, and has no page preview'],
	['AGLC4: the page preview follows', 'the page preview needs a page\'s width beside the note'],
	['AGLC4: the page preview follows a note', 'the page preview needs a page\'s width beside the note'],
	['AGLC4: the pages and the note scroll together', 'the page preview needs a page\'s width beside the note'],
	['AGLC4: the bottom bar', 'the page preview needs a page\'s width beside the note'],
	['header bands line up across columns', 'one column at a time'],
	['custom planks:', 'planks are arranged and made on a wider window'],
	['drag and drop:', 'planks are arranged on a wider window'],
	['list fixes:', 'it closes a split'],
	['Back and Forward in a pane', 'looseleaf tabs need several panes'],
	['layout: open panes listed', 'one pane at a time'],
	['journey (keyboard only)', 'it works side by side'],
	['tiling', 'one pane at a time'],
	['settings controls share one column', 'on a phone a control goes below its words, full width'],
	['tab menus:', 'the tab bar is hidden, and its pane items with it'],
	['jetty sidebars:', 'sidebars belong on a wider window'],
	['jetty: at the top it is readable width', 'on a phone the Jetty is a sheet from the bottom'],
	['arrows from a note up to its Back and Forward, its tab', 'the tab bar is hidden'],
	['menu key: Shift+F10', 'the tab bar is hidden, and a phone has no menu key'],
	['tabs: ⌥← ⌥→ on a tab', 'the tab bar is hidden'],
	['too many tabs to fit', 'the tab bar is hidden'],
	['links: a note opens in a new tab', 'on a phone a link opens in the same tab (the compact layout\'s check)'],
	['new tab: a list of things to open or make', 'the tab bar is hidden (the compact layout has a check of its own)'],
	['a pane without the focus', 'one pane at a time'],
	['jetty: it comes down from the top bar as a blind', 'on a phone the Jetty is a sheet from the bottom'],
	['vertical tabs:', 'the tab bar is hidden'],
	['vertical plank tabs:', 'on a phone the plank tabs stay along the top'],
];

/**
 * Wait `ms`, and for the frames that time should hold (up to four): much of the page is drawn, and the keyboard put back
 * after a redraw, a frame or two later, and on a busy computer (the iPhone simulator) frames come late. Gives up on them
 * after two seconds.
 */
export const sleep = (ms: number) => new Promise<void>((done) => {
	const want = Math.min(4, Math.floor(ms / 17));
	let frames = 0, timeUp = false;
	const look = () => { if (timeUp && frames >= want) done(); };
	const frame = () => { frames++; look(); if (frames < want) requestAnimationFrame(frame); };
	if (want) requestAnimationFrame(frame);
	window.setTimeout(() => { timeUp = true; look(); }, ms);
	window.setTimeout(done, ms + 2000);
});

/** Watches the page's frames, so a check that fails can say how late they came. `take` gives the longest wait since it was last asked, in ms. */
export function watchFrames(): { take(): number; stop(): void } {
	let last = performance.now(), longest = 0, on = true;
	const frame = () => { const t = performance.now(); longest = Math.max(longest, t - last); last = t; if (on) requestAnimationFrame(frame); };
	requestAnimationFrame(frame);
	return {
		take() { const ms = Math.round(Math.max(longest, performance.now() - last)); longest = 0; return ms; },
		stop() { on = false; },
	};
}

/** A narrow window (a phone): one pane, no tab bar, and none of what COMPACT_HIDDEN leaves out (arranging planks, splits). */
export const isCompact = () => document.body.classList.contains('is-compact');

/**
 * A check that records what happens step by step (the checks written for SPLIT_PLAN.md): passes when `seen` is `want`.
 * With `want` empty it fails with the steps as they are, to be read and pinned; otherwise it names the first step that
 * differs (short enough for the iOS test runner, which keeps 300 characters of a failure).
 */
export function sameSteps(seen: string[], want: string[]): true | string {
	if (want.length === 0) return `recorded:\n${JSON.stringify(seen, null, 1)}`;
	const i = seen.findIndex((s, n) => s !== want[n]);
	if (i === -1 && seen.length === want.length) return true;
	const at = i === -1 ? Math.min(seen.length, want.length) : i;
	return `step ${at + 1} of ${want.length} differs: got ${JSON.stringify(seen[at] ?? '(none)')}, want ${JSON.stringify(want[at] ?? '(none)')}`;
}

/** The same JSON value, whatever the order of object keys (a host may store settings in an unordered map). */
export function sameJSON(a: unknown, b: unknown): boolean {
	const norm = (v: unknown): unknown => Array.isArray(v) ? v.map(norm)
		: v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, norm((v as Record<string, unknown>)[k])])) : v;
	return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/**
 * Put any on-screen keyboard away and wait until it has gone. A check that leaves a field or the editor focused
 * can bring up the simulator's real keyboard, which covers the bottom of a phone-sized page: checks of what sits at
 * the bottom (the Jetty button, the sheet, the keyboard toolbar) start with this.
 */
export async function keyboardAway(): Promise<void> {
	(document.activeElement as HTMLElement | null)?.blur();
	await until(() => !document.body.classList.contains('has-keyboard'), 3000);
}

/**
 * In a database scrolled sideways, what shows beside and on its first column (the notes' names, as a rule), which stays put: only
 * that column (or the background), in the strip to its left and on it, with the pointer over a row and with the keyboard on a
 * name. Anything else is a cell scrolling past, showing through.
 */
export async function namesCovered(app: App, root: HTMLElement, scroller: HTMLElement, label: string): Promise<string[]> {
	const problems: string[] = [];
	const cells = [...root.querySelectorAll<HTMLElement>('tbody td[data-col]:first-child')];
	if (!cells.length) return [`${label}: no names`];
	const box = scroller.getBoundingClientRect();
	// A colour's alpha, as Chromium writes it: rgb(…), rgba(…, a) or color(srgb … / a).
	const opaque = (el: HTMLElement) => {
		const c = getComputedStyle(el).backgroundColor;
		const a = /\/\s*([\d.]+)\s*\)$/.exec(c)?.[1] ?? /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/.exec(c)?.[1];
		return a === undefined ? c !== 'transparent' : Number(a) >= 0.999;
	};
	const strip = () => {
		const seen = new Set<string>();
		for (const cell of cells) {
			const r = cell.getBoundingClientRect();
			for (const y of [r.top + 2, r.top + r.height / 2, r.bottom - 2]) {
				for (let x = Math.ceil(box.left); x <= r.left + 4; x++) {
					const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>('td, th');
					if (hit && hit.dataset.col !== cells[0]!.dataset.col) seen.add(`${Math.round(x - box.left)}px:${hit.dataset.col}`);
				}
			}
		}
		return [...seen];
	};
	// From a little way along to the far end: a column passes every pixel of the strip on the way.
	const max = scroller.scrollWidth - scroller.clientWidth;
	for (const x of [...new Set([8, 40, Math.round(max / 2), max - 20, max].filter((x) => x > 0 && x <= max))]) {
		scroller.scrollLeft = x;
		await sleep(20);
		const left = strip();
		if (left.length) { problems.push(`${label}: scrolled ${x}px, cells show left of the names at ${left.slice(0, 6).join(', ')}`); break; }
	}
	scroller.scrollLeft = Math.min(40, max);
	await sleep(20);
	if (!opaque(cells[0]!)) problems.push(`${label}: a name's background lets cells show through (${getComputedStyle(cells[0]!).backgroundColor})`);
	const r = cells[0]!.getBoundingClientRect();
	if (app.host.app.pointerAt) {
		await app.host.app.pointerAt(r.left + r.width / 2, r.top + r.height / 2);
		await sleep(60);
		if (!cells[0]!.matches(':hover')) problems.push(`${label}: the pointer did not reach the row`);
		else if (!opaque(cells[0]!)) problems.push(`${label}: with the pointer on its row, a name lets cells show through (${getComputedStyle(cells[0]!).backgroundColor})`);
		await app.host.app.pointerAt(1, 1);
	}
	cells[0]!.focus({ preventScroll: true });
	await sleep(30);
	if (!opaque(cells[0]!)) problems.push(`${label}: a name with the keyboard lets cells show through (${getComputedStyle(cells[0]!).backgroundColor})`);
	cells[0]!.blur();
	return problems;
}

export async function until(cond: () => boolean | Promise<boolean>, ms = 5000): Promise<boolean> {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		if (await cond()) return true;
		await sleep(50);
	}
	return false;
}

/** `seconds` of 8 kHz 16-bit mono silence as a WAV file. */
export function silentWav(seconds: number): ArrayBuffer {
	const rate = 8000, data = rate * seconds * 2;
	const wav = new DataView(new ArrayBuffer(44 + data));
	const ascii = (at: number, s: string) => { for (let i = 0; i < s.length; i++) wav.setUint8(at + i, s.charCodeAt(i)); };
	ascii(0, 'RIFF'); wav.setUint32(4, 36 + data, true); ascii(8, 'WAVE'); ascii(12, 'fmt ');
	wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, rate, true);
	wav.setUint32(28, rate * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); ascii(36, 'data'); wav.setUint32(40, data, true);
	return wav.buffer;
}

/** A small PDF: one line of Helvetica on each page; printed page labels start at `firstLabel`. */
export function tinyPdf(pages: string[], firstLabel: number): ArrayBuffer {
	const objs: string[] = [];
	const ids = pages.map((_, i) => 4 + i * 2);
	objs[1] = `<< /Type /Catalog /Pages 2 0 R /PageLabels << /Nums [0 << /S /D /St ${firstLabel} >>] >> >>`;
	objs[2] = `<< /Type /Pages /Kids [${ids.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
	objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
	pages.forEach((text, i) => {
		const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
		objs[4 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`;
		objs[5 + i * 2] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
	});
	let out = '%PDF-1.4\n';
	const offsets: number[] = [];
	for (let id = 1; id < objs.length; id++) { offsets[id] = out.length; out += `${id} 0 obj\n${objs[id]}\nendobj\n`; }
	const xref = out.length;
	out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
	out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return new TextEncoder().encode(out).buffer as ArrayBuffer;
}

/** Built-in plugins exercised by the smoke and screenshot suites (new troves start with them off). */
export const SUITE_PLUGINS = ['aglc-citations', 'tasks', 'whole-tree-search', 'pomodoro-flashcards', 'database'] as const;

export async function enableSuitePlugins(app: App): Promise<void> {
	for (const id of SUITE_PLUGINS) await app.plugins.enablePlugin(id);
	app.workspace.updateOptions();
}

/** When each start-up step ended, in ms after the page began to load (the marks App.start makes). */
export function startupTimes(): Record<string, number> {
	const marks = performance.getEntriesByType('mark').filter((m) => m.name.startsWith('ragstone:'));
	return Object.fromEntries(marks.map((m) => [m.name.slice('ragstone:'.length), Math.round(m.startTime)]));
}

export type CheckFn = (name: string, fn: () => Promise<CheckResult> | CheckResult) => Promise<void>;

/** Press a key where the keyboard is (the window's capture handlers see it too). */
/** Press the Jetty key as it comes on this system (Super+J; Ctrl+P on Windows), with Shift for peek/pinned. */
export function pressJettyKey(shift = false): void {
	const k = defaultJettyKey(Platform);
	const mod = k.modifiers.includes('Mod');
	const target = document.activeElement ?? document.body;
	target.dispatchEvent(new KeyboardEvent('keydown', {
		key: k.key, code: `Key${k.key.toUpperCase()}`, shiftKey: shift,
		ctrlKey: mod && !Platform.isMacOS, metaKey: k.modifiers.includes('Meta') || (mod && Platform.isMacOS),
		bubbles: true, cancelable: true,
	}));
}

/** The modifier keys for Mod as this system has it: ⌘ on macOS, Ctrl elsewhere. */
export function modKeys(): { ctrlKey: boolean; metaKey: boolean } {
	return { ctrlKey: !Platform.isMacOS, metaKey: Platform.isMacOS };
}

/** Press the key of the Jetty's `n`th plank (⌘2; Alt+2 on Windows). The first has none: open the Jetty and click its tab. */
export function pressPlankKey(n: number): void {
	if (n === 1) {
		if (!document.querySelector('.jetty.is-open')) pressSearchKey();
		document.querySelector<HTMLElement>('.jetty-tabs .jetty-tab')?.click();
		return;
	}
	const alt = defaultPlankKey(Platform, n).modifiers.includes('Alt');
	press(String(n), { mod: !alt, alt });
}

/** Press the key to the Jetty's search (⌘1; Alt+1 on Windows). */
export function pressSearchKey(): void {
	const alt = defaultPlankKey(Platform, 1).modifiers.includes('Alt');
	press('1', { mod: !alt, alt });
}

/** Press a key where the keyboard is. `mod` is Mod (⌘ on macOS, Ctrl elsewhere); `ctrl` is the Ctrl key itself. */
export function press(key: string, mods: { mod?: boolean; ctrl?: boolean; shift?: boolean; alt?: boolean } = {}): void {
	const target = document.activeElement ?? document.body;
	const mod = mods.mod ? modKeys() : { ctrlKey: false, metaKey: false };
	target.dispatchEvent(new KeyboardEvent('keydown', {
		key, ctrlKey: mod.ctrlKey || !!mods.ctrl, metaKey: mod.metaKey, shiftKey: !!mods.shift, altKey: !!mods.alt, bubbles: true, cancelable: true,
	}));
}
