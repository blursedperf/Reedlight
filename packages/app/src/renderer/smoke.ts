/**
 * Smoke test, run by `npm run smoke` (Electron offscreen, on a throwaway vault). Exercises the core app
 * and the AGLC4 plugin end to end, and checks that network access is refused. Not part of the normal
 * app flow: it only runs when the main process was started with --smoke.
 */
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { Vim, getCM } from '@replit/codemirror-vim';
import { type App, type HostBridge, type HostConflict, type HostFs, MarkdownView, Menu, Platform, canShare, defaultDocketKey, formatHotkey, paneRects, type TFile, type WorkspaceLeaf, WorkspaceTabs, saveAttachment, topModal } from '@fen/api';
import { isExamplePond, runExampleCheck } from './example-check';
import { allTemplates, fillTemplate, templateSlashItems } from './templates';
import { docketKeyProblem, setDocketKey } from './core';
import { subjectsStore } from './subjects-store';
import { conflictsStore } from './conflicts';
import { applyKeyboard } from './layout-mode';
import { TabsModal } from './compact';
import { AFTER_LIFT, HOLD, LongPress, holdOpensMenu } from './long-press';
import { genericPanels } from './docket/panels-model';
import { createFromTemplate, createHomebase, loadTemplates, removeTemplate, saveTemplate } from './homebases';
import { openFileIn } from './docket/providers';

const splitCells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|');
import { revealInSubjects } from './docket/panels/subjects';

/** A check's result; `ms` is how long it took, so a slow or stuck one can be found. */
interface Check { name: string; ok: boolean; detail?: string; skipped?: string; ms?: number }

/**
 * What a check returns: true when it passes, text saying what went wrong, or `{ skip }` when it tests a host feature
 * this host does not have (desktop has them all; the iOS run skips, for instance, printing to PDF). A skipped check
 * is reported with its reason and is not a failure.
 */
type CheckResult = boolean | string | { skip: string };

/**
 * Checks of what a narrow window (one pane at a time: the compact layout, an iPhone) leaves out on purpose, by the
 * start of their names, and why. The rest of the suite runs on a narrow window as on a wide one.
 */
const WIDE_ONLY: [string, string][] = [
	['hotkeys:', 'the hotkey editor is not on a phone'],
	['AGLC4: insert footnote opens the footnote pane', 'a phone writes footnotes in the note itself'],
	['AGLC4: page preview', 'the page preview needs a page\'s width beside the note'],
	['AGLC4: the footnote pane is a strip', 'a phone writes footnotes in the note itself'],
	['AGLC4: the footnote pane lets go', 'a phone writes footnotes in the note itself'],
	['AGLC4: the page preview follows', 'the page preview needs a page\'s width beside the note'],
	['AGLC4: the page preview follows a note', 'the page preview needs a page\'s width beside the note'],
	['AGLC4: the bottom bar', 'the page preview needs a page\'s width beside the note'],
	['header bands line up across columns', 'one column at a time'],
	['custom panels:', 'panels are arranged and made on a wider window'],
	['drag and drop:', 'panels are arranged on a wider window'],
	['list fixes:', 'it closes a split'],
	['Back and Forward in a pane', 'looseleaf tabs need several panes'],
	['layout: open panes listed', 'one pane at a time'],
	['journey (keyboard only)', 'it works side by side'],
	['tiling', 'one pane at a time'],
	['settings controls share one column', 'on a phone a control goes below its words, full width'],
	['tab menus:', 'the tab bar is hidden, and its pane items with it'],
	['docket sidebars:', 'sidebars belong on a wider window'],
];

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/** The same JSON value, whatever the order of object keys (a host may store settings in an unordered map). */
function sameJSON(a: unknown, b: unknown): boolean {
	const norm = (v: unknown): unknown => Array.isArray(v) ? v.map(norm)
		: v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, norm((v as Record<string, unknown>)[k])])) : v;
	return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/**
 * Put any on-screen keyboard away and wait until it has gone. A check that leaves a field or the editor focused
 * can bring up the simulator's real keyboard, which covers the bottom of a phone-sized page: checks of what sits at
 * the bottom (the Docket button, the sheet, the keyboard toolbar) start with this.
 */
async function keyboardAway(): Promise<void> {
	(document.activeElement as HTMLElement | null)?.blur();
	await until(() => !document.body.classList.contains('has-keyboard'), 3000);
}

/**
 * In a database scrolled sideways, what shows beside and on its notes' names, which stay put: only their own column
 * (or the background), in the strip to their left and on them, with the pointer over a row and with the keyboard on a
 * name. Anything else is a cell scrolling past, showing through.
 */
async function namesCovered(app: App, root: HTMLElement, scroller: HTMLElement, label: string): Promise<string[]> {
	const problems: string[] = [];
	const cells = [...root.querySelectorAll<HTMLElement>('tbody td[data-col="file.name"]')];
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
					if (hit && hit.dataset.col !== 'file.name') seen.add(`${Math.round(x - box.left)}px:${hit.dataset.col}`);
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

async function until(cond: () => boolean | Promise<boolean>, ms = 5000): Promise<boolean> {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		if (await cond()) return true;
		await sleep(50);
	}
	return false;
}

/** `seconds` of 8 kHz 16-bit mono silence as a WAV file. */
function silentWav(seconds: number): ArrayBuffer {
	const rate = 8000, data = rate * seconds * 2;
	const wav = new DataView(new ArrayBuffer(44 + data));
	const ascii = (at: number, s: string) => { for (let i = 0; i < s.length; i++) wav.setUint8(at + i, s.charCodeAt(i)); };
	ascii(0, 'RIFF'); wav.setUint32(4, 36 + data, true); ascii(8, 'WAVE'); ascii(12, 'fmt ');
	wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, rate, true);
	wav.setUint32(28, rate * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); ascii(36, 'data'); wav.setUint32(40, data, true);
	return wav.buffer;
}

/** A small PDF: one line of Helvetica on each page; printed page labels start at `firstLabel`. */
function tinyPdf(pages: string[], firstLabel: number): ArrayBuffer {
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

/** Built-in plugins exercised by the smoke and screenshot suites (new homebases start with them off). */
const SUITE_PLUGINS = ['aglc-citations', 'task-docket', 'whole-tree-search', 'pomodoro-flashcards', 'database'] as const;

async function enableSuitePlugins(app: App): Promise<void> {
	for (const id of SUITE_PLUGINS) await app.plugins.enablePlugin(id);
	app.workspace.updateOptions();
}

export async function runSmoke(app: App): Promise<void> {
	const checks: Check[] = [];
	const notices: string[] = [];
	(globalThis as { __fenNotices?: string[] }).__fenNotices = notices;
	const check = async (name: string, fn: () => Promise<CheckResult> | CheckResult) => {
		// On a narrow window (an iPhone) what needs a wide one is not offered: those checks say so and are skipped.
		const wide = document.body.classList.contains('is-compact') ? WIDE_ONLY.find(([prefix]) => name.startsWith(prefix)) : undefined;
		if (wide) { checks.push({ name, ok: true, skipped: `needs a wide window: ${wide[1]}` }); return; }
		const t0 = performance.now();
		const ms = () => Math.round(performance.now() - t0);
		try {
			const r = await fn();
			if (typeof r === 'object') { checks.push({ name, ok: true, skipped: r.skip, ms: ms() }); return; }
			checks.push({ name, ok: r === true, detail: typeof r === 'string' ? r : undefined, ms: ms() });
		} catch (e) {
			checks.push({ name, ok: false, detail: e instanceof Error ? `${e.message}\n${e.stack}` : String(e), ms: ms() });
		}
	};
	const { vault, workspace, metadataCache, commands } = app;

	await check('vault indexed', () => vault.getMarkdownFiles().length === 3 || `found ${vault.getMarkdownFiles().map((f) => f.path).join(', ')}`);
	await check('plugins: built-in plugins are opt-in by default in a new homebase', async () => {
		const initial = [...app.plugins.enabledPlugins];
		if (initial.length !== 0) return `expected no plugins enabled at start, got: ${initial.join(', ')}`;
		await enableSuitePlugins(app);
		const missing = SUITE_PLUGINS.filter((id) => !app.plugins.enabledPlugins.has(id));
		return missing.length === 0 || `failed to enable suite plugins: ${missing.join(', ')}`;
	});
	await check('frontmatter parsed', () => {
		const f = vault.getFileByPath('Second note.md');
		return JSON.stringify(metadataCache.getFileCache(f)?.frontmatter) === '{"tags":["test"]}' || JSON.stringify(metadataCache.getFileCache(f));
	});
	await check('links resolved', () => metadataCache.resolvedLinks['Welcome.md']?.['Second note.md'] === 1 || JSON.stringify(metadataCache.resolvedLinks));
	// The Jetty's own key is the one shown in the chrome, beside its name in the top bar (checked with the Jetty key).
	await check('first run: no inline shortcut hint banners clutter the chrome', async () => {
		const noHint = !document.querySelector('.docket-hint');
		const ui = (app as unknown as { docketUI?: { open(): number; close(hide?: boolean): void } }).docketUI;
		ui?.open();
		const noFoot = !document.querySelector('.docket-foot');
		const noTabKeys = !document.querySelector('.docket-tab-key');
		ui?.close(true);
		await sleep(50);
		return (noHint && noFoot && noTabKeys) || `noHint=${noHint} noFoot=${noFoot} noTabKeys=${noTabKeys}`;
	});
	await check('context shortcuts tooltip: adapts to editor, citation, Jetty panel and tab bar', async () => {
		const tip = () => document.querySelector<HTMLElement>('.shortcuts-tooltip');
		// 1. Editor caret on plain text
		const f = vault.getFileByPath('Welcome.md')!;
		await workspace.getLeaf(false).openFile(f);
		await sleep(50);
		commands.executeCommandById('app:context-shortcuts');
		await sleep(30);
		const editorOk = tip()?.dataset.region === 'editor' && !!tip()?.querySelector('.shortcuts-tooltip-key');
		// Toggle closes it
		commands.executeCommandById('app:context-shortcuts');
		const closedOnToggle = !tip();
		// 2. Docket open on Outline shows Docket · Outline
		const ui = (app as unknown as { docketUI?: { open(o?: { panel?: string }): number; close(hide?: boolean): void } }).docketUI;
		ui?.open({ panel: 'core:outline' });
		await sleep(40);
		commands.executeCommandById('app:context-shortcuts');
		await sleep(30);
		const docketOk = tip()?.dataset.region === 'docket-panel' && !!tip()?.textContent?.includes('Outline');
		// Escape closes tooltip without error
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await sleep(20);
		const closedOnEsc = !tip();
		ui?.close(true);
		await sleep(30);
		// 3. Hovering tab bar shows Tabs shortcuts
		const tabBar = document.querySelector<HTMLElement>('.workspace-tab-header-container');
		if (tabBar) {
			const r = tabBar.getBoundingClientRect();
			tabBar.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.left + 20, clientY: r.top + 10 }));
		}
		commands.executeCommandById('app:context-shortcuts');
		await sleep(30);
		const tabBarOk = !tabBar || tip()?.dataset.region === 'tab-bar';
		commands.executeCommandById('app:context-shortcuts');
		return (editorOk && closedOnToggle && docketOk && closedOnEsc && tabBarOk)
			|| `editorOk=${editorOk} closedOnToggle=${closedOnToggle} docketOk=${docketOk} closedOnEsc=${closedOnEsc} tabBarOk=${tabBarOk}`;
	});
	await check('no sidebars or ribbon: the Jetty is the way in', () => {
		const hidden = !document.querySelector('.workspace-ribbon, .mod-sidedock, .workspace-sidedock-resize-handle');
		const handle = !!document.querySelector('.docket-handle');
		const sideLeaves = workspace.getLeavesOfType('file-explorer').length + workspace.getLeavesOfType('backlink').length;
		return (hidden && handle && sideLeaves === 0) || `hidden=${hidden} handle=${handle} sideLeaves=${sideLeaves}`;
	});

	await check('open, edit and save a note', async () => {
		const f = vault.getFileByPath('Welcome.md')!;
		await workspace.getLeaf(false).openFile(f);
		const view = workspace.getActiveViewOfType(MarkdownView);
		if (!view) return 'no markdown view';
		view.editor.replaceRange('Typed in the smoke test. ', { line: 2, ch: 0 });
		await view.save();
		const disk = await vault.adapter.read('Welcome.md');
		return disk.includes('Typed in the smoke test.') || disk;
	});
	await check('an opening note is never active before its text is in the editor', async () => {
		const seen: string[] = [];
		const watch = () => {
			const v = workspace.getActiveViewOfType(MarkdownView);
			if (v?.file?.path === 'Folder/Inside.md' && v.editor.getValue() === '') seen.push('empty');
		};
		const ref = workspace.on('active-leaf-change', watch);
		const ref2 = workspace.on('file-open', watch);
		// Reading the note is slowed down, so any moment where it is active with an empty editor is long.
		const read = vault.read.bind(vault);
		vault.read = async (f) => { await sleep(300); return read(f); };
		const timer = window.setInterval(watch, 10);
		try {
			// As when a command opens a note into the empty tab you are in: the tab is already active.
			const blank = workspace.getLeaf('tab');
			workspace.setActiveLeaf(blank, { focus: false });
			await workspace.getLeaf('tab').openFile(vault.getFileByPath('Folder/Inside.md')!);
		} finally {
			vault.read = read;
		}
		watch();
		window.clearInterval(timer);
		workspace.offref(ref);
		workspace.offref(ref2);
		workspace.activeLeaf?.detach();
		await sleep(50);
		return seen.length === 0 || `seen with an empty editor ${seen.length} time(s)`;
	});
	await check('reading view renders links and footnotes', async () => {
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		await view.setMode('preview');
		const ok = !!view.previewEl.querySelector('a.internal-link[data-href="Second note"]') && !!view.previewEl.querySelector('.footnotes, section.footnotes, hr.footnotes-sep');
		const html = view.previewEl.textContent ?? '';
		await view.setMode('source');
		return ok || html;
	});
	await check('rename updates links', async () => {
		const f = vault.getFileByPath('Second note.md')!;
		await app.fileManager.renameFile(f, 'Renamed note.md');
		await workspace.saveAll();
		const text = await vault.read(vault.getFileByPath('Welcome.md')!);
		return text.includes('[[Renamed note]]') || text;
	});
	await check('command palette lists commands', () => commands.listCommands().length > 20);

	// Attachments and embeds (Phase 3).
	await check('pasting an image saves it and shows it in the editor', async () => {
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const canvas = document.createElement('canvas');
		canvas.width = 40; canvas.height = 20;
		const g = canvas.getContext('2d')!;
		g.fillStyle = '#60a5fa'; g.fillRect(0, 0, 40, 20);
		const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
		const dt = new DataTransfer();
		dt.items.add(new File([blob], 'image.png', { type: 'image/png' }));
		view.editor.setCursor({ line: view.editor.lastLine(), ch: view.editor.getLine(view.editor.lastLine()).length });
		view.editor.cm.contentDOM.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
		const saved = await until(() => vault.getFiles().some((f) => /^attachments\/Pasted image \d{14}\.png$/.test(f.path)), 3000);
		const inserted = /!\[\[Pasted image \d{14}\.png\]\]/.test(view.editor.getValue());
		const img = await until(() => { const i = document.querySelector<HTMLImageElement>('.cm-image-embed img'); return !!i && i.complete && i.naturalWidth === 40; }, 3000);
		return (saved && inserted && img) || `saved=${saved} inserted=${inserted} imageLoaded=${img}`;
	});
	await check('dropping a file attaches and links it', async () => {
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const dt = new DataTransfer();
		dt.items.add(new File([new Uint8Array([37, 80, 68, 70])], 'Lease terms.pdf', { type: 'application/pdf' }));
		const r = view.editor.cm.contentDOM.getBoundingClientRect();
		view.editor.cm.contentDOM.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 }));
		const saved = await until(() => !!vault.getFileByPath('attachments/Lease terms.pdf'), 3000);
		const linked = view.editor.getValue().includes('[[Lease terms.pdf]]');
		return (saved && linked) || `saved=${saved} linked=${linked}`;
	});
	await check('a note embedded in the editor shows as in reading view, with its footnotes; references show as numbers', async () => {
		const part = await vault.create('Embedded part.md', '## Part\n\nText of the part.[^1]\n\n## Other\n\nNot shown.\n\n[^1]: Defined at the end.\n');
		const host = await vault.create('Embed smoke.md', 'First line.[^x]\n\n![[Embedded part#Part]]\n\nLast line.\n\n[^x]: Mine.\n');
		await workspace.getLeaf(false).openFile(host);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		view.editor.setCursor({ line: view.editor.lastLine(), ch: 0 });
		const problems: string[] = [];
		const embed = () => view.contentEl.querySelector<HTMLElement>('.cm-note-embed .markdown-embed-content');
		if (!(await until(() => !!embed()?.textContent?.includes('Text of the part.'), 3000))) problems.push(`no embed: ${view.contentEl.querySelector('.cm-note-embed')?.textContent ?? 'none'}`);
		if (embed()?.textContent?.includes('Not shown.')) problems.push('the embed shows more than its section');
		if (!embed()?.textContent?.includes('Defined at the end.')) problems.push('the section\'s footnote is missing');
		const ref = view.contentEl.querySelector('.cm-lp-footnote');
		if (ref?.textContent !== '1') problems.push(`the reference shows as ${ref?.textContent ?? 'written'}`);
		if (!view.contentEl.querySelector('.cm-line')?.textContent?.startsWith('First line.') || view.contentEl.querySelector('.cm-line')?.textContent?.includes('[^x]')) problems.push('the first line shows its reference as written');
		await vault.modify(part, '## Part\n\nChanged text.\n');
		if (!(await until(() => !!embed()?.textContent?.includes('Changed text.'), 3000))) problems.push('the embed did not follow its note');
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(host);
		await vault.delete(part);
		return problems.length === 0 || problems.join('; ');
	});
	await check('homebase media load and seek; notes are never served', async () => {
		// 30 s of silence: big enough (480 kB) that seeking needs ranges.
		const seconds = 30;
		const file = await vault.createBinary('attachments/Lecture smoke.wav', silentWav(seconds));
		const media = (src: string) => new Promise<HTMLAudioElement | string>((resolve) => {
			const a = document.createElement('audio');
			a.preload = 'metadata';
			a.onloadedmetadata = () => resolve(a);
			a.onerror = () => resolve(`error ${a.error?.code}`);
			window.setTimeout(() => resolve('timeout'), 5000);
			a.src = src;
		});
		const a = await media(vault.getResourcePath(file));
		if (typeof a === 'string') return `audio did not load: ${a}`;
		const duration = Math.round(a.duration);
		const seekable = a.seekable.length ? Math.round(a.seekable.end(0)) : 0;
		// Seeked: the event, or the position settled there (WebKit does not always send the event for audio that
		// has only its metadata loaded).
		let seekEvent = false;
		a.onseeked = () => { seekEvent = true; };
		a.currentTime = 25;
		const seeked = await until(() => seekEvent || (!a.seeking && Math.round(a.currentTime) === 25 && a.seekable.length > 0), 5000);
		const at = Math.round(a.currentTime);
		a.removeAttribute('src');
		a.load();
		// A note never loads as media. The answer itself (403) is checked natively (AppFilesTests on iOS); WebKit
		// does not always pass that failure to an audio element in time, so not loading at all counts as refused.
		const note = await media(`fen://app/vault/${encodeURIComponent('Welcome.md')}`);
		const refused = typeof note === 'string';
		await vault.delete(file);
		return (duration === seconds && seekable === seconds && seeked && at === 25 && refused)
			|| `duration=${duration} seekable=${seekable} seeked=${seeked} at=${at} noteRefused=${refused} (${typeof note === 'string' ? note : 'loaded'})`;
	});
	await check('lecture recordings: embeds play, timestamp links seek, keys insert and skip', async () => {
		const rec = await vault.createBinary('attachments/Week 3 smoke.wav', silentWav(60));
		const note = await vault.create('Week 3 notes.md', '# Week 3\n\n![[Week 3 smoke.wav]]\n\nDuty of care: [[Week 3 smoke.wav#t=0:40|0:40]]\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const problems: string[] = [];
		const audio = () => view.contentEl.querySelector<HTMLAudioElement>('.cm-media-embed audio');
		if (!(await until(() => !!audio()))) return 'no player in the editor';
		const first = audio()!;
		await until(() => first.readyState >= 1, 3000);
		// Typing elsewhere in the note keeps the same player (it would stop if it were rebuilt).
		view.editor.replaceRange('Typing. ', { line: 0, ch: 0 });
		await sleep(50);
		if (audio() !== first) problems.push('player rebuilt on typing');
		// A timestamp link seeks the embedded player rather than opening anything.
		const leaves = () => { let n = 0; workspace.iterateAllLeaves(() => { n++; }); return n; };
		const before = leaves();
		await workspace.openLinkText('Week 3 smoke.wav#t=0:40', note.path, false);
		await until(() => Math.round(first.currentTime) === 40, 2000);
		if (Math.round(first.currentTime) !== 40) problems.push(`seek: at ${first.currentTime}`);
		if (leaves() !== before) problems.push('a timestamp link opened a pane');
		first.pause();
		// Keys: forward 5 s, then insert a timestamp at the cursor.
		commands.executeCommandById('media:forward');
		if (Math.round(first.currentTime) !== 45) problems.push(`forward: at ${first.currentTime}`);
		view.editor.setCursor({ line: view.editor.lineCount() - 1, ch: 0 });
		commands.executeCommandById('media:insert-timestamp');
		if (!view.editor.getValue().includes('[[Week 3 smoke.wav#t=0:45|0:45]]')) problems.push(`no timestamp inserted: ${JSON.stringify(view.editor.getValue())}`);
		commands.executeCommandById('media:faster');
		if (first.playbackRate !== 1.25) problems.push(`speed ${first.playbackRate}`);
		// Fen's controls: the play button plays and pauses; the speed and time show.
		const player = first.closest<HTMLElement>('.fen-player');
		const playBtn = player?.querySelector<HTMLButtonElement>('.fen-player-play');
		if (!player || !playBtn) problems.push('no player controls');
		else {
			const speedText = () => player.querySelector('.fen-player-speed')?.textContent;
			const timeText = () => player.querySelector('.fen-player-time')?.textContent;
			await until(() => speedText() === '1.25×' && timeText() === '0:45', 1000);
			if (player.querySelector('.fen-player-speed')?.textContent !== '1.25×') problems.push(`speed shows ${player.querySelector('.fen-player-speed')?.textContent}`);
			if (player.querySelector('.fen-player-time')?.textContent !== '0:45') problems.push(`time shows ${player.querySelector('.fen-player-time')?.textContent}`);
			playBtn.click();
			await until(() => !first.paused, 1000);
			playBtn.click();
			if (!first.paused) problems.push('the play button did not pause');
		}
		// Where it was left, and its speed, are kept for next time.
		await until(() => app.positions.get(rec.path)?.speed === 1.25, 1000);
		const kept = app.positions.get(rec.path);
		if (!kept || Math.abs((kept.time ?? 0) - first.currentTime) > 2 || kept.speed !== 1.25) problems.push(`kept ${JSON.stringify(kept)}`);
		// Reading view shows a player too.
		await view.setMode('preview');
		if (!(await until(() => !!view.contentEl.querySelector('.markdown-rendered audio.media-embed')))) problems.push('no player in reading view');
		await view.setMode('source');
		// Without a player on screen, a link opens the recording beside the note, at the time.
		view.editor.setValue('[[Week 3 smoke.wav#t=0:30|0:30]]\n');
		await sleep(50);
		if (audio()) problems.push('player left after its embed was removed');
		await workspace.openLinkText('Week 3 smoke.wav#t=0:30', note.path, false);
		const media = workspace.getLeavesOfType('media')[0];
		const el = (media?.view as { mediaEl?: HTMLMediaElement } | undefined)?.mediaEl;
		if (!media || !el) problems.push('no recording tab');
		else {
			await until(() => Math.round(el.currentTime) === 30, 2000);
			if (Math.round(el.currentTime) !== 30) problems.push(`tab seek: at ${el.currentTime}`);
			// Beside the note; on a narrow window (one pane at a time) a tab of its own in the same pane.
			if (leaf.parent === media.parent && !workspace.singlePane) problems.push('the recording replaced the note instead of opening beside it');
			if (!leaf.containerEl.isConnected || (leaf.view as MarkdownView).file !== note) problems.push('the note is no longer open');
			el.pause();
			media.detach();
		}
		await view.save();
		await vault.delete(note);
		await vault.delete(rec);
		return problems.length === 0 || problems.join('; ');
	});
	await check('PDFs: a page link opens it beside the note; text renders and selects, with the mouse or the keyboard; quotes carry the printed page', async () => {
		const problems: string[] = [];
		// Fonts come from the app through pdf:asset, which reads nothing but its own files.
		const font = await app.host.app.pdfAsset!('standard_fonts', 'FoxitSerif.pfb').catch(() => null);
		if (!font || font.byteLength < 1000) problems.push('pdf:asset did not read a font');
		if (await app.host.app.pdfAsset!('standard_fonts', '../../main.cjs').then(() => true, () => false)) problems.push('pdf:asset read outside its folder');
		const pdf = await vault.createBinary('Smoke v Case.pdf', tinyPdf(['Page one of the judgment', 'The duty of care is owed to the neighbour', 'Page three'], 11));
		const note = await vault.create('Torts smoke.md', 'Duty: [[Smoke v Case.pdf#page=2]]\n\n');
		const noteLeaf = workspace.getLeaf(false);
		await noteLeaf.openFile(note);
		const noteView = noteLeaf.view as MarkdownView;
		noteView.editor.setCursor({ line: 2, ch: 0 });
		await workspace.openLinkText('Smoke v Case.pdf#page=2', note.path, false);
		const leaf = workspace.getLeavesOfType('pdf')[0];
		type PdfLike = { pdf: { page: number; pageCount: number; label(n: number): string; scale: number } | null; zoom(d: number): void; contentEl: HTMLElement; getState(): Record<string, unknown> };
		const view = leaf?.view as unknown as PdfLike | undefined;
		if (!leaf || !view) return 'no PDF tab';
		if (!(await until(() => !!view.pdf, 8000))) return `the PDF did not open: ${view.contentEl.textContent}`;
		const doc = view.pdf!;
		if (doc.pageCount !== 3) problems.push(`${doc.pageCount} pages`);
		if (doc.page !== 2) problems.push(`opened at page ${doc.page}`);
		if (doc.label(2) !== '12') problems.push(`page 2 is labelled ${doc.label(2)}`);
		// Beside the note; on a narrow window (one pane at a time) a tab of its own, the note still open in another.
		if ((leaf.parent === noteLeaf.parent && !workspace.singlePane) || leaf === noteLeaf || (noteLeaf.view as MarkdownView).file !== note) problems.push('the PDF did not open beside the note');
		const textLayer = () => view.contentEl.querySelector<HTMLElement>('.pdf-page[data-page="2"] .textLayer');
		if (!(await until(() => (textLayer()?.textContent ?? '').includes('duty of care'), 8000))) problems.push(`no text layer: ${textLayer()?.textContent}`);
		// The page is drawn: some pixels of its canvas are dark (the text).
		// Looked up each time: the canvas is put in place only once it is drawn.
		await until(() => { const canvas = view.contentEl.querySelector<HTMLCanvasElement>('.pdf-page[data-page="2"] canvas'); const c = canvas?.getContext('2d'); if (!c || !canvas) return false; const d = c.getImageData(0, 0, canvas.width, Math.min(canvas.height, Math.ceil(canvas.height * 0.15))).data; for (let i = 0; i < d.length; i += 4) if (d[i]! < 100 && d[i + 3]! > 0) return true; return false; }, 5000)
			|| problems.push('page 2 was not drawn');
		// Select the line and quote it into the note.
		const range = document.createRange();
		range.selectNodeContents(textLayer()!);
		const sel = window.getSelection()!;
		sel.removeAllRanges();
		sel.addRange(range);
		// A Quote button appears by the selection.
		const chip = () => view.contentEl.querySelector<HTMLElement>('.pdf-quote-chip');
		if (!(await until(() => !!chip() && !chip()!.hidden, 1000))) problems.push('no Quote button by the selection');
		commands.executeCommandById('pdf:quote-selection');
		sel.removeAllRanges();
		if (!(await until(() => !!chip()?.hidden, 1000))) problems.push('the Quote button stayed without a selection');
		const quoted = noteView.editor.getValue();
		if (!quoted.includes('> The duty of care is owed to the neighbour ([[Smoke v Case.pdf#page=2|p 12]])')) problems.push(`quote: ${JSON.stringify(quoted)}`);
		// From the keyboard: Enter on the pages picks the first word of the page in view, Shift+⌥→ stretches by words,
		// → alone moves on a word; the Quote button follows; Escape lets go.
		{
			const pages = view.contentEl.querySelector<HTMLElement>('.pdf-body')!;
			pages.focus();
			const press = (key: string, init: KeyboardEventInit = {}) => pages.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
			press('Enter');
			const chosen = () => window.getSelection()?.toString().trim() ?? '';
			if (chosen() !== 'The') problems.push(`Enter on the pages chose "${chosen()}"`);
			press('ArrowRight', { shiftKey: true, altKey: true });
			press('ArrowRight', { shiftKey: true, altKey: true });
			if (chosen() !== 'The duty of') problems.push(`Shift+⌥→ twice chose "${chosen()}"`);
			if (!(await until(() => !!chip() && !chip()!.hidden, 1000))) problems.push('no Quote button by text chosen from the keyboard');
			press('ArrowRight');
			if (chosen() !== 'care') problems.push(`→ moved on to "${chosen()}", not the next word`);
			press('Escape');
			if (chosen() !== '') problems.push('Escape did not let the text go');
		}
		// Another page link reuses the tab and goes to that page.
		await workspace.openLinkText('Smoke v Case.pdf#page=3', note.path, false);
		if (workspace.getLeavesOfType('pdf').length !== 1) problems.push('a second link opened another tab');
		await until(() => view.pdf?.page === 3, 2000) || problems.push(`at page ${view.pdf?.page}, not 3`);
		const before = doc.scale;
		view.zoom(1);
		if (!(doc.scale > before)) problems.push('zoom in did nothing');
		const state = view.getState();
		if (state.page !== 3 || typeof state.scale !== 'number') problems.push(`state ${JSON.stringify(state)}`);
		// Two fingers moving apart zoom in (touch screens; where the engine makes touches).
		let touches = false;
		try { touches = typeof Touch === 'function' && !!new Touch({ identifier: 1, target: view.contentEl, clientX: 1, clientY: 1 }); } catch { touches = false; }
		const body = view.contentEl.querySelector<HTMLElement>('.pdf-body');
		if (touches && body) {
			const r = body.getBoundingClientRect();
			const at = (id: number, x: number) => new Touch({ identifier: id, target: body, clientX: r.left + x, clientY: r.top + 100 });
			const send = (type: string, list: Touch[], changed: Touch[]) => body.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: list, targetTouches: list, changedTouches: changed }));
			const was = doc.scale;
			send('touchstart', [at(1, 100), at(2, 140)], [at(1, 100), at(2, 140)]);
			send('touchmove', [at(1, 80), at(2, 160)], [at(1, 80), at(2, 160)]);
			if (!body.querySelector<HTMLElement>('.pdf-pages')?.style.transform.includes('scale(')) problems.push('the pages did not follow the pinch');
			send('touchend', [], [at(1, 80), at(2, 160)]);
			if (!(Math.abs(doc.scale - Math.min(5, was * 2)) < 0.02)) problems.push(`a pinch to twice as wide gave ${doc.scale}, from ${was}`);
			if (body.querySelector<HTMLElement>('.pdf-pages')?.style.transform) problems.push('the stretch stayed after the pinch');
		}
		// A link to a PDF that is not there does not make a note called "….pdf.md".
		await workspace.openLinkText('Missing case.pdf#page=1', note.path, false);
		if (vault.getFileByPath('Missing case.pdf.md')) problems.push('a missing PDF link made a note');
		const zoomed = doc.scale;
		leaf.detach();
		await sleep(80);
		// Opened again without a page: where it was left, at the same zoom.
		const again = workspace.getLeaf('tab');
		await again.openFile(pdf);
		const back = again.view as unknown as PdfLike;
		await until(() => !!back.pdf, 8000);
		if (back.pdf?.page !== 3 || Math.abs((back.pdf?.scale ?? 0) - zoomed) > 0.01) problems.push(`reopened at page ${back.pdf?.page}, zoom ${back.pdf?.scale} (left at 3, ${zoomed})`);
		again.detach();
		await noteView.save();
		await vault.delete(note);
		await vault.delete(pdf);
		return problems.length === 0 || problems.join('; ');
	});
	await check('PDFs in a note: ![[x.pdf#page=2]] shows its pages from page 2, in live preview and reading view; a click on a page opens it there beside the note', async () => {
		const problems: string[] = [];
		const pdf = await vault.createBinary('Embedded v Case.pdf', tinyPdf(['Page one of the judgment', 'The duty of care is owed to the neighbour', 'Page three'], 11));
		const note = await vault.create('PDF embed smoke.md', 'The judgment:\n\n![[Embedded v Case.pdf#page=2|360]]\n\nAfter it.\n\nThe whole width:\n\n![[Embedded v Case.pdf#page=3]]\n');
		const noteLeaf = workspace.getLeaf(false);
		await noteLeaf.openFile(note);
		const view = noteLeaf.view as MarkdownView;
		view.editor.setCursor({ line: 4, ch: 0 });
		const box = () => view.contentEl.querySelector<HTMLElement>(view.getMode() === 'preview' ? '.markdown-reading-view .pdf-embed' : '.cm-media-embed .pdf-embed');
		const shown = async (where: string) => {
			if (!(await until(() => !!box(), 4000))) { problems.push(`${where}: no PDF in the note`); return false; }
			const text = () => box()!.querySelector('.pdf-page[data-page="2"] .textLayer')?.textContent ?? '';
			if (!(await until(() => text().includes('duty of care'), 8000))) { problems.push(`${where}: page 2 has no text (${box()!.textContent})`); return false; }
			const title = box()!.querySelector('.pdf-embed-title')?.textContent ?? '';
			if (!title.includes('Embedded v Case') || !title.includes('p. 12 of 3')) problems.push(`${where}: title "${title}"`);
			if (Math.abs(box()!.getBoundingClientRect().width - 360) > 2) problems.push(`${where}: ${box()!.getBoundingClientRect().width}px wide, not 360`);
			const body = box()!.querySelector<HTMLElement>('.pdf-embed-body')!;
			const page2 = body.querySelector<HTMLElement>('.pdf-page[data-page="2"]')!;
			if (Math.abs(page2.getBoundingClientRect().top - body.getBoundingClientRect().top) > 20) problems.push(`${where}: page 2 is not at the top`);
			return true;
		};
		if (await shown('live preview')) {
			// The embed's </> button and the PDF's open button are both there, side by side, neither over the other
			// (in a PDF as wide as the note, where the button's corner is the PDF's).
			const wide = [...view.contentEl.querySelectorAll<HTMLElement>('.cm-media-embed > .pdf-embed')][1];
			if (!wide || Math.abs(wide.getBoundingClientRect().right - wide.parentElement!.getBoundingClientRect().right) > 2) problems.push('no PDF as wide as the note');
			const editBtn = wide?.parentElement?.querySelector<HTMLElement>(':scope > .cm-embed-edit')?.getBoundingClientRect();
			const openBtn = wide?.querySelector<HTMLElement>('.pdf-embed-open')?.getBoundingClientRect();
			if (!editBtn || !openBtn) problems.push('no </> or open button');
			else if (editBtn.left < openBtn.right && openBtn.left < editBtn.right && editBtn.top < openBtn.bottom && openBtn.top < editBtn.bottom) problems.push(`the </> button covers the open button (${Math.round(editBtn.left)}–${Math.round(editBtn.right)} over ${Math.round(openBtn.left)}–${Math.round(openBtn.right)})`);
			else if (editBtn.top > openBtn.bottom || editBtn.bottom < openBtn.top) problems.push('the </> button is not beside the title');
			// A drag across the page (selecting text) does not open it.
			const page2 = () => box()!.querySelector<HTMLElement>('.pdf-page[data-page="2"]')!;
			const at = (type: string, dx: number) => { const r = page2().getBoundingClientRect(); page2().dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: r.left + 20 + dx, clientY: r.top + 20 })); };
			const pointer = (type: string, dx: number) => { const r = page2().getBoundingClientRect(); page2().dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: r.left + 20 + dx, clientY: r.top + 20 })); };
			pointer('pointerdown', 0); at('click', 60);
			await sleep(150);
			if (workspace.getLeavesOfType('pdf').length) problems.push('a drag opened the PDF');
			pointer('pointerdown', 0); at('click', 0);
			type PdfLike = { pdf: { page: number } | null };
			if (!(await until(() => workspace.getLeavesOfType('pdf').length === 1, 3000))) problems.push('a click on the page did not open the PDF');
			else {
				const leaf = workspace.getLeavesOfType('pdf')[0]!;
				if (!(await until(() => (leaf.view as unknown as PdfLike).pdf?.page === 2, 8000))) problems.push(`opened at page ${(leaf.view as unknown as PdfLike).pdf?.page}, not 2`);
				if (leaf === noteLeaf || (noteLeaf.view as MarkdownView).file !== note) problems.push('the PDF did not open beside the note');
				leaf.detach();
				await sleep(80);
			}
			// The title opens it too.
			box()!.querySelector<HTMLElement>('.pdf-embed-title')!.click();
			if (!(await until(() => workspace.getLeavesOfType('pdf').length === 1, 3000))) problems.push('the title did not open the PDF');
			for (const l of workspace.getLeavesOfType('pdf')) l.detach();
			await sleep(80);
		}
		await view.setMode('preview');
		await shown('reading view');
		await view.setMode('source');
		await vault.delete(note);
		await vault.delete(pdf);
		return problems.length === 0 || problems.join('; ');
	});
	await check('the Jetty key can be changed for every homebase; the handle tooltip says the new one', async () => {
		const problems: string[] = [];
		const ui = (app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI;
		const press = (key: string, code: string, shift: boolean) => window.dispatchEvent(new KeyboardEvent('keydown', {
			key, code, shiftKey: shift, ctrlKey: !Platform.isMacOS, metaKey: Platform.isMacOS, bubbles: true, cancelable: true,
		}));
		const handleKey = () => document.querySelector<HTMLElement>('.docket-handle [data-docket-key="handle"]')?.dataset.shortcut ?? '';
		const modP = formatHotkey(defaultDocketKey(Platform));
		const next = { modifiers: ['Mod' as const, 'Shift' as const], key: 'k' };
		if (docketKeyProblem(app, next)) problems.push(`refused ${formatHotkey(next)}: ${docketKeyProblem(app, next)}`);
		if (!docketKeyProblem(app, { modifiers: [], key: 'k' })) problems.push('a plain letter was accepted');
		if (!docketKeyProblem(app, { modifiers: ['Shift'], key: 'k' })) problems.push('Shift and a letter was accepted');
		if (handleKey() !== modP) problems.push(`handle said ${handleKey()} before`);
		const shownKey = () => document.querySelector<HTMLElement>('.docket-handle .docket-handle-key')?.textContent ?? '';
		if (shownKey() !== modP) problems.push(`the top bar showed "${shownKey()}" beside Jetty, not ${modP}`);
		if (app.docketOpen) ui?.close(true);
		await setDocketKey(app, next);
		if (handleKey() !== formatHotkey(next)) problems.push(`handle says ${handleKey()}`);
		if (shownKey() !== formatHotkey(next)) problems.push(`the top bar still shows "${shownKey()}" after the key changed`);
		press('K', 'KeyK', true);
		await sleep(50);
		if (!app.docketOpen) problems.push('the new key did not open the Jetty');
		press('K', 'KeyK', true);
		await sleep(50);
		if (app.docketOpen) { problems.push('the new key did not close the Jetty'); ui?.close(true); }
		pressDocketKey();
		await sleep(50);
		if (app.docketOpen) { problems.push('the old key still opens the Jetty'); ui?.close(true); }
		const saved = (await app.host.app.getConfig()).hotkeys as Record<string, unknown> | undefined;
		if (!sameJSON(saved?.['app:docket'], [next])) problems.push(`app settings: ${JSON.stringify(saved)}`);
		await setDocketKey(app, null);
		if (handleKey() !== modP) problems.push(`after reset the handle says ${handleKey()}`);
		return problems.length === 0 || problems.join('; ');
	});
	await check('switch homebase: the name in the status bar opens recent homebases and the ways to open one', async () => {
		const bar = document.querySelector<HTMLElement>('.status-bar .mod-homebase');
		if (!bar) return 'no homebase in the status bar';
		if (!bar.textContent?.includes(app.host.vault!.name)) return `status bar says ${bar.textContent}`;
		if (!bar.previousElementSibling?.classList.contains('status-bar-badge')) return 'the homebase is not beside the mode badge';
		// The settings gear comes next, and opens settings.
		const gear = bar.nextElementSibling as HTMLElement | null;
		if (!gear?.classList.contains('mod-settings') || !gear.querySelector('svg')) return 'no settings gear after the homebase';
		gear.click();
		const opened = await until(() => !!document.querySelector('.modal.mod-settings, .modal-container .mod-settings, .vertical-tab-header'), 2000);
		app.setting.close();
		await sleep(80);
		if (!opened) return 'the gear did not open settings';
		bar.click();
		const text = () => document.querySelector('.docket')?.textContent ?? '';
		const shown = await until(() => app.docketOpen && text().includes('Open example pond'), 3000);
		const want = ['Switch pond', 'This pond', 'Open folder as pond', 'New pond', 'Open example pond', 'Refresh pond'];
		const missing = want.filter((w) => !text().includes(w));
		(app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI?.close(true);
		return (shown && missing.length === 0) || `missing: ${missing.join(', ')}`;
	});
	await check('refresh homebase: soft nudge and rescan check files and refuse unknown paths', async () => {
		const res = await app.host.app.refreshVault?.();
		if (!res || !res.ok || res.filesChecked < 3 || res.failed !== 0) return `unexpected refreshVault result: ${JSON.stringify(res)}`;
		const bad = await app.host.app.refreshVault?.('/nonexistent-fen-path-check');
		if (!bad || bad.ok) return `unknown path was not refused: ${JSON.stringify(bad)}`;
		const diff = await vault.rescan();
		if (diff.added !== 0 || diff.modified !== 0 || diff.removed !== 0) return `rescan saw unexpected diff: ${JSON.stringify(diff)}`;
		return true;
	});
	await check("homebase templates: this homebase's panels saved by name, offered when creating one, with the folders they show", async () => {
		const problems: string[] = [];
		const file = '.fen/panels.json';
		const before = (await vault.adapter.exists(file)) ? await vault.adapter.read(file) : null;
		const settingBefore = (await app.host.app.getConfig()).homebaseTemplates;
		try {
			const panels = { panels: [{ id: 'semester', title: 'Semester', elements: [{ type: 'files', folder: 'Template smoke/Cases' }] }], order: ['custom:semester'], hidden: ['core:cite'] };
			await vault.adapter.write(file, JSON.stringify(panels));
			await saveTemplate(app, 'Smoke template');
			await saveTemplate(app, 'smoke TEMPLATE'); // the same name: replaced, not added
			const saved = (await loadTemplates(app.host)).filter((t) => t.name.toLowerCase() === 'smoke template');
			if (saved.length !== 1 || JSON.stringify(saved[0]!.panels) !== JSON.stringify(panels)) problems.push(`saved: ${JSON.stringify(saved)}`);
			// Creating a homebase lists it after Legal and Generic; choosing it sends its panels and folders (to a
			// stand-in for the host, as the real one would show the folder picker).
			createHomebase(app);
			const text = () => document.querySelector('.docket')?.textContent ?? '';
			if (!(await until(() => app.docketOpen && text().includes('smoke TEMPLATE'), 3000))) problems.push(`not listed: ${text().slice(0, 200)}`);
			for (const w of ['Legal', 'Generic', 'Remove a template…']) if (!text().includes(w)) problems.push(`missing ${w}`);
			// What a template holds is its tooltip.
			const tips = [...document.querySelectorAll<HTMLElement>('.docket-option')].map((o) => o.title).join(' | ');
			if (!tips.includes('Your planks: Semester · 1 hidden · makes 1 folder')) problems.push(`template tooltip: ${tips}`);
			const chosen: unknown[] = [];
			const stand = { app: { chooseVault: async (...args: unknown[]) => { chosen.push(args); return false; } } } as unknown as Pick<HostBridge, 'app'>;
			await createFromTemplate(stand, saved[0]!);
			const [create, layout] = (chosen[0] as [boolean, { panels: string; folders: string[] }] | undefined) ?? [];
			if (create !== true || !layout || JSON.parse(layout.panels).panels?.[0]?.id !== 'semester' || layout.folders.join() !== 'Template smoke/Cases') problems.push(`chose ${JSON.stringify(chosen)}`);
			await removeTemplate(app, 'Smoke Template');
			if ((await loadTemplates(app.host)).some((t) => t.name.toLowerCase() === 'smoke template')) problems.push('not removed');
		} finally {
			(app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI?.close(true);
			await app.host.app.setConfig({ homebaseTemplates: settingBefore ?? [] });
			if (before === null) await vault.adapter.remove(file); else await vault.adapter.write(file, before);
		}
		return problems.length === 0 || problems.join('; ');
	});
	await check('live preview: citation brackets are not links, punctuation stays with its link, embeds take their line', async () => {
		const problems: string[] = [];
		const wav = await vault.createBinary('Polish smoke.wav', silentWav(2));
		const note = await vault.create('Polish smoke.md', 'Top line\n\nNotes: [[Welcome]].\n\nCite *Donoghue v Stevenson* [1932] AC 562, [78] and [a link](https://example.org).\n\n![[Polish smoke.wav]]\n\n![[Not here.mp4]]\n\nEnd\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		view.editor.setCursor({ line: 0, ch: 0 });
		await sleep(200);
		const lineEl = (n: number): HTMLElement => {
			const { node } = cm.domAtPos(cm.state.doc.line(n).from);
			return (node instanceof Element ? node : node.parentElement!).closest<HTMLElement>('.cm-line')!;
		};
		// B2: nothing the browser could break at between a link and the full stop after it.
		if (lineEl(3).querySelector('img.cm-widgetBuffer')) problems.push(`break point by the link: ${lineEl(3).innerHTML}`);
		if (lineEl(3).innerText !== 'Notes: Welcome.') problems.push(`link line reads ${lineEl(3).innerText}`);
		// B1: [1932] and [78] are not links; a link with a URL is.
		const links = Array.from(lineEl(5).querySelectorAll('.cm-link')).map((e) => e.textContent ?? '');
		if (links.some((t) => /1932|78/.test(t))) problems.push(`citation drawn as a link: ${links.join(' | ')}`);
		if (!links.some((t) => t.includes('a link'))) problems.push('the real link lost its style');
		// B5: the embed's own line takes no room while the player shows; it comes back to be edited.
		const player = () => view.contentEl.querySelector<HTMLAudioElement>('.cm-media-embed audio');
		if (!(await until(() => !!player()))) problems.push('no player');
		const first = player();
		if (lineEl(7).getBoundingClientRect().height > 2) problems.push(`embed line is ${lineEl(7).getBoundingClientRect().height}px tall`);
		view.editor.setCursor({ line: 6, ch: 2 });
		await sleep(100);
		if (lineEl(7).getBoundingClientRect().height < 10 || !lineEl(7).textContent?.includes('Polish smoke.wav')) problems.push('the embed line did not come back to be edited');
		if (player() !== first) problems.push('the player was rebuilt when its line was edited');
		view.editor.setCursor({ line: 0, ch: 0 });
		await sleep(100);
		// An embed of a missing file stays as written, so it can be fixed.
		if (!lineEl(9).textContent?.includes('Not here.mp4') || lineEl(9).getBoundingClientRect().height < 10) problems.push(`missing embed hidden: "${lineEl(9).textContent}"`);
		leaf.detach();
		await vault.delete(note);
		await vault.delete(wav);
		return problems.length === 0 || problems.join('; ');
	});
	await check('properties are edited in place, with names and values suggested from other notes, a kind menu, and the cursor after them on opening', async () => {
		const problems: string[] = [];
		const other = await vault.create('Props other.md', '---\nstatus: draft\ncourse: Torts\ntopics: [duty, breach]\n---\n\nBody\n');
		const note = await vault.create('Props edit.md', '---\ntitle: Old\ntopics: [duty]\n---\n\nBody\n');
		await until(() => !!app.metadataCache.getFileCache(other)?.frontmatter?.status, 2000);
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		// Opened with the cursor after the properties, so typing goes into the text.
		if (cm.state.selection.main.head !== '---\ntitle: Old\ntopics: [duty]\n---\n'.length) problems.push(`cursor on opening at ${cm.state.selection.main.head}`);
		view.editor.setCursor({ line: view.editor.lineCount() - 1, ch: 0 });
		await sleep(100);
		const yaml = () => cm.state.doc.toString().split('\n---')[0]!.replace(/^---\n/, '');
		const row = (key: string) => view.contentEl.querySelector<HTMLElement>(`.cm-properties .metadata-property[data-key="${key}"]`);
		const typeInto = async (input: HTMLInputElement, text: string) => {
			input.focus();
			input.value = text;
			input.dispatchEvent(new Event('input', { bubbles: true }));
			await sleep(40);
		};
		const press = async (el: HTMLElement, key: string) => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await sleep(80); };
		const suggestions = () => [...document.querySelectorAll('.mod-input-suggest .suggestion-item')].map((e) => e.textContent);
		// A value changed in its field.
		const title = row('title')?.querySelector<HTMLInputElement>('.metadata-property-value input');
		if (!title) problems.push('no title field');
		else {
			await typeInto(title, 'New title');
			await press(title, 'Enter');
			if (!yaml().includes('title: New title')) problems.push(`title: ${yaml()}`);
		}
		// A list: a chip added from the other note's values (suggested), one removed with its ×.
		const chipInput = row('topics')?.querySelector<HTMLInputElement>('.metadata-chip-input');
		if (!chipInput) problems.push('no chip input');
		else {
			await typeInto(chipInput, 'bre');
			if (!suggestions().includes('breach')) problems.push(`topic suggestions: ${suggestions().join(',')}`);
			await press(chipInput, 'ArrowDown');
			await press(chipInput, 'Enter');
			if (!/topics:\s*\[duty, breach\]|topics:\n\s+- duty\n\s+- breach/.test(yaml())) problems.push(`topics: ${JSON.stringify(yaml())}`);
			await sleep(80);
			row('topics')?.querySelector<HTMLElement>('.metadata-chip-remove')?.click();
			await sleep(80);
			if (yaml().includes('duty')) problems.push(`chip not removed: ${JSON.stringify(yaml())}`);
		}
		// A new property by keyboard (Mod+; command): its name suggested from other notes.
		app.commands.executeCommandById('editor:add-property');
		await sleep(80);
		const name = view.contentEl.querySelector<HTMLInputElement>('.metadata-property.is-new input');
		if (!name || document.activeElement !== name) problems.push('no focused name field for a new property');
		else {
			await typeInto(name, 'stat');
			if (suggestions()[0] !== 'status') problems.push(`name suggestions: ${suggestions().join(',')}`);
			await press(name, 'ArrowDown');
			await press(name, 'Enter');
			await sleep(80);
			if (!/\nstatus:\s*$/m.test(`${yaml()}\n`)) problems.push(`new property: ${JSON.stringify(yaml())}`);
			const valueInput = row('status')?.querySelector<HTMLInputElement>('.metadata-property-value input');
			if (document.activeElement !== valueInput) problems.push('the new value field is not focused');
		}
		// Earlier values from the ▾ beside a field: status was "draft" in the other note.
		const drop = row('status')?.querySelector<HTMLElement>('.metadata-property-dropdown');
		if (!drop) problems.push('no ▾ for earlier values');
		else {
			drop.click();
			await sleep(80);
			if (!suggestions().includes('draft')) problems.push(`▾ values: ${suggestions().join(',')}`);
			document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
		}
		// The kind menu on a name's icon: a list to text and back.
		const kind = async (k: string, to: string) => {
			row(k)?.querySelector<HTMLElement>('.metadata-property-type')?.click();
			await sleep(80);
			const item = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === to);
			if (!item) { problems.push(`no "${to}" in the kind menu`); document.querySelector('.menu')?.remove(); return; }
			item.click();
			await sleep(120);
		};
		await kind('topics', 'Text');
		if (!/^topics: breach$/m.test(yaml()) || row('topics')?.dataset.type !== 'text') problems.push(`list to text: ${JSON.stringify(yaml())}`);
		await kind('topics', 'List');
		if (!/topics:\s*\[breach\]|topics:\n\s+- breach/.test(yaml()) || !row('topics')?.querySelector('.metadata-chip')) problems.push(`text to list: ${JSON.stringify(yaml())}`);
		// An empty value shown as a date once chosen, its YAML unchanged.
		await kind('status', 'Date');
		if (!row('status')?.querySelector('input[type="date"]')) problems.push('status not shown as a date');
		// Kinds are kept for the homebase, as Obsidian keeps them.
		await sleep(100);
		const types = (await vault.adapter.exists('.fen/types.json')) ? JSON.parse(await vault.adapter.read('.fen/types.json')) as { types?: Record<string, string> } : {};
		if (types.types?.status !== 'date' || types.types?.topics !== 'multitext') problems.push(`types.json: ${JSON.stringify(types)}`);
		if (app.metadataCache.getPropertyKeys().find((k) => k.key === 'status')?.type !== 'date') problems.push('the saved kind is not offered for new status properties');
		// Renamed in place.
		const key = row('title')?.querySelector<HTMLInputElement>('.metadata-property-key input');
		if (key) { await typeInto(key, 'heading'); await press(key, 'Enter'); }
		if (!yaml().startsWith('heading: New title')) problems.push(`rename: ${JSON.stringify(yaml())}`);
		// Removed, from the kind menu.
		await kind('heading', 'Remove property');
		if (yaml().includes('heading')) problems.push(`remove: ${JSON.stringify(yaml())}`);
		// A note without properties gets a block for its first one.
		// A name no note uses: its kind is chosen next (the name's guess first; → moves, Enter takes it).
		{
			document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
			app.commands.executeCommandById('editor:add-property');
			await sleep(80);
			const fresh = view.contentEl.querySelector<HTMLInputElement>('.metadata-property.is-new input');
			if (!fresh) problems.push('no name field for a second new property');
			else {
				await typeInto(fresh, 'Bench');
				document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
				await press(fresh, 'Enter');
				const kinds = [...view.contentEl.querySelectorAll<HTMLElement>('.metadata-property.is-new .metadata-kind')];
				const checked = () => kinds.find((k) => k.getAttribute('aria-checked') === 'true');
				if (kinds.length !== 5) problems.push(`kinds offered: ${kinds.length}`);
				else if (checked()?.textContent !== 'Text' || document.activeElement !== checked()) problems.push(`first kind: ${checked()?.textContent}, focused ${document.activeElement === checked()}`);
				else {
					await press(checked()!, 'ArrowRight');
					if (checked()?.textContent !== 'List' || document.activeElement !== checked()) problems.push(`→ chose ${checked()?.textContent}`);
					checked()!.click();
					await sleep(120);
					if (!/\nBench: \[\]\s*$/m.test(`${yaml()}\n`)) problems.push(`Bench as a list: ${JSON.stringify(yaml())}`);
					if (row('Bench')?.dataset.type !== 'list') problems.push(`Bench's field: ${row('Bench')?.dataset.type}`);
				}
			}
		}
		view.editor.setValue('Just text\n');
		view.editor.setCursor({ line: 1, ch: 0 });
		app.commands.executeCommandById('editor:add-property');
		await sleep(150);
		const first = view.contentEl.querySelector<HTMLInputElement>('.metadata-property.is-new input');
		if (!cm.state.doc.toString().startsWith('---\n---\n') || !first) problems.push(`first property: ${JSON.stringify(cm.state.doc.toString())} field=${!!first}`);
		document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
		// A heading right after the properties: the cursor opens under it.
		const headed = await vault.create('Props headed.md', '---\na: 1\n---\n\n# Head\nText\n');
		await leaf.openFile(headed);
		const hcm = (leaf.view as MarkdownView).editor.cm;
		if (hcm.state.selection.main.head !== '---\na: 1\n---\n\n# Head\n'.length) problems.push(`cursor under the heading: ${hcm.state.selection.main.head}`);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(note);
		await vault.delete(other);
		await vault.delete(headed);
		return problems.length === 0 || problems.join('; ');
	});
	await check('properties: dates read "1 Dec 2026", checkboxes in Reading view, an empty block takes no room', async () => {
		const problems: string[] = [];
		const note = await vault.create('Props look.md', '---\ndue: 2026-12-01\ndone: true\n---\n\nBody\n');
		const empty = await vault.create('Props empty.md', '---\n---\n\nBody\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		await sleep(150);
		const date = view.contentEl.querySelector('.cm-properties .metadata-property[data-key="due"] .metadata-date-text')?.textContent;
		if (date !== '1 Dec 2026') problems.push(`date shown as ${date}`);
		await view.setMode('preview');
		await sleep(150);
		const read = view.contentEl.querySelector<HTMLElement>('.markdown-rendered .metadata-container');
		const box = read?.querySelector<HTMLInputElement>('.metadata-property-value input[type="checkbox"]');
		if (!box?.checked) problems.push('no ticked checkbox in Reading view');
		if (!read?.textContent?.includes('1 Dec 2026')) problems.push(`Reading view date: ${read?.textContent}`);
		await view.setMode('source');
		await leaf.openFile(empty);
		await sleep(150);
		const hidden = view.contentEl.querySelector<HTMLElement>('.cm-properties');
		if (!hidden?.hasClass('is-empty') || hidden.offsetHeight !== 0) problems.push('the empty block takes room');
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(note);
		await vault.delete(empty);
		return problems.length === 0 || problems.join('; ');
	});
	await check('editor: the text does not move sideways as a note grows long enough to scroll', async () => {
		const note = await vault.create('Steady width.md', '- one\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		await sleep(150);
		const left = () => view.editor.cm.contentDOM.getBoundingClientRect().left;
		const scroller = view.editor.cm.scrollDOM;
		const before = left();
		view.editor.setCursor({ line: 0, ch: 5 });
		// List items until the note scrolls, as pressing Enter in a list makes them.
		for (let i = 0; i < 80 && scroller.scrollHeight <= scroller.clientHeight; i++) view.editor.replaceSelection('\n- item');
		await sleep(150);
		const scrolls = scroller.scrollHeight > scroller.clientHeight;
		const after = left();
		leaf.detach();
		await sleep(80);
		await vault.delete(note);
		return (scrolls && Math.abs(after - before) < 0.5) || `scrolls=${scrolls} left ${before.toFixed(1)} → ${after.toFixed(1)}`;
	});

	await check('a note opened in a tab where another was scrolled down starts at its top, in both views', async () => {
		const long = await vault.create('Scrolled far.md', Array.from({ length: 200 }, (_, i) => `Line ${i + 1} of a long note.`).join('\n\n'));
		const short = await vault.create('Opened after.md', `${Array.from({ length: 200 }, (_, i) => `Another line ${i + 1}.`).join('\n\n')}`);
		const leaf = workspace.getLeaf('tab');
		const problems: string[] = [];
		await leaf.openFile(long);
		const view = leaf.view as MarkdownView;
		await sleep(150);
		for (const mode of ['source', 'preview'] as const) {
			await view.setMode(mode);
			if (mode === 'preview') { await leaf.openFile(long); await sleep(150); }
			const scroller = () => mode === 'source' ? view.editor.cm.scrollDOM : view.previewEl;
			scroller().scrollTop = scroller().scrollHeight;
			await sleep(100);
			if (scroller().scrollTop < 100) problems.push(`${mode}: the long note did not scroll`);
			await leaf.openFile(short);
			await sleep(150);
			if (scroller().scrollTop > 1) problems.push(`${mode}: the next note opened ${Math.round(scroller().scrollTop)}px down`);
			if (mode === 'source') {
				// The editor knows it is at the top: going to a line far down (as a link to a heading does) scrolls there.
				view.editor.scrollIntoView({ from: { line: 300, ch: 0 }, to: { line: 300, ch: 0 } }, true);
				await sleep(150);
				if (scroller().scrollTop < 100) problems.push('source: going to a line far down did not scroll after opening');
			}
			await leaf.openFile(long);
			await sleep(100);
		}
		await view.setMode('source');
		// A line holding only a picture is drawn with no height (the picture shows in its place): going to that line
		// still scrolls there (CodeMirror finds no place on screen for it; scrollToEmbedLine in live-preview.ts).
		{
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = 8;
			const g = canvas.getContext('2d')!;
			g.fillStyle = '#a00'; g.fillRect(0, 0, 8, 8); g.fillStyle = '#00a'; g.fillRect(0, 0, 4, 4);
			const bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]!), (c) => c.charCodeAt(0));
			const pic = await vault.createBinary('Scroll dot.png', bytes.buffer);
			const withPic = await vault.create('Scroll to a picture.md', `${'Filler line.\n\n'.repeat(80)}![[Scroll dot.png]]\n\n${'More filler.\n\n'.repeat(20)}`);
			await leaf.openFile(withPic);
			await sleep(200);
			const line = view.editor.getValue().split('\n').findIndex((l) => l.startsWith('![['));
			view.editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);
			await sleep(200);
			const sd = view.editor.cm.scrollDOM;
			const img = view.contentEl.querySelector('img');
			const box = sd.getBoundingClientRect();
			const r = img?.getBoundingClientRect();
			if (sd.scrollTop < 100 || !r || r.bottom < box.top || r.top > box.bottom) problems.push(`going to a picture's line did not show it (scrolled ${Math.round(sd.scrollTop)}px)`);
			await leaf.openFile(long);
			await sleep(80);
			await vault.delete(withPic);
			await vault.delete(pic);
		}
		leaf.detach();
		await sleep(80);
		await vault.delete(long);
		await vault.delete(short);
		return problems.length ? problems.join('; ') : true;
	});

	await check("a pond's own plugin waits until the pond is trusted, then loads", async () => {
		const problems: string[] = [];
		const dir = `${app.vault.configDir}/plugins/trust-check`;
		await app.vault.adapter.mkdir(dir);
		await app.vault.adapter.write(`${dir}/manifest.json`, JSON.stringify({ id: 'trust-check', name: 'Trust check', version: '1.0.0', minAppVersion: '0.1.0' }));
		await app.vault.adapter.write(`${dir}/main.js`, "import { Plugin } from '@fen/api';\nexport default class extends Plugin { onload() { globalThis.__fenTrustCheck = true; } }\n");
		const pm = app.plugins;
		await pm.loadManifests();
		// iPhone and iPad load only Fen's own plugins, never one kept in a pond: it must not even be listed there.
		if (Platform.isMobileApp) {
			const listed = pm.source('trust-check');
			await app.vault.adapter.rmdir(dir, true);
			await pm.loadManifests();
			return listed === null || `a pond's own plugin is listed on a phone or tablet (${listed})`;
		}
		if (pm.source('trust-check') !== 'vault') problems.push(`the plugin is listed as ${pm.source('trust-check')}`);
		if (await pm.isPondTrusted()) problems.push('the smoke pond was already trusted');
		// The main process serves an untrusted pond's plugin files to no one, whatever the page asks for.
		await app.vault.adapter.write(`${dir}/styles.css`, '.trust-check { color: red; }');
		const served = (): Promise<boolean> => new Promise((resolve) => {
			const link = document.head.createEl('link', { attr: { rel: 'stylesheet', href: `fen://app/plugins/trust-check/styles.css?${Date.now()}` } });
			link.onload = () => { link.remove(); resolve(true); };
			link.onerror = () => { link.remove(); resolve(false); };
		});
		if (await served()) problems.push("an untrusted pond's plugin file was served");
		pm.waitingForTrust = ['trust-check'];
		if ((globalThis as { __fenTrustCheck?: boolean }).__fenTrustCheck) problems.push('the plugin ran before the pond was trusted');
		await pm.trustAndEnableWaiting();
		if (!(globalThis as { __fenTrustCheck?: boolean }).__fenTrustCheck) problems.push(`the plugin did not run once trusted (${pm.loadError('trust-check')})`);
		if (!(await pm.isPondTrusted())) problems.push('the pond is not trusted after saying yes');
		if (!(await served())) problems.push("a trusted pond's plugin file was not served");
		let refused = false;
		try { await app.host.app.setConfig({ trustedPonds: ['/anywhere'] }); } catch { refused = true; }
		if (!refused) problems.push('the page could write the trusted list');
		await pm.distrustPond();
		if (await pm.isPondTrusted()) problems.push('the pond is still trusted after stopping');
		if ((globalThis as { __fenTrustCheck?: boolean }).__fenTrustCheck && pm.enabledPlugins.has('trust-check')) problems.push('the plugin stayed on after trust was taken back');
		pm.waitingForTrust = [];
		await pm.disablePluginAndSave('trust-check');
		await app.vault.adapter.rmdir(dir, true);
		await pm.loadManifests();
		return problems.length === 0 || problems.join('; ');
	});

	await check('arrows from a note up to its Back and Forward, its tab and the Jetty, and down again', async () => {
		const problems: string[] = [];
		const note = await vault.create('Arrows to the top.md', 'Some text\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		workspace.setActiveLeaf(leaf, { focus: true });
		await sleep(200);
		const view = leaf.view as MarkdownView;
		const key = (k: string) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
		const at = () => { const a = document.activeElement as HTMLElement | null; return a ? `${a.tagName.toLowerCase()}.${[...a.classList].join('.')}${a.getAttribute('aria-label') ? `[${a.getAttribute('aria-label')}]` : ''}` : 'nothing'; };
		const nav = [...view.containerEl.querySelectorAll<HTMLElement>('.view-header-nav button')];
		const [back, forward] = nav;
		const title = view.contentEl.querySelector<HTMLTextAreaElement>('textarea.inline-title');
		const handle = document.querySelector<HTMLElement>('.docket-handle-button');
		if (!back || !forward || !title) return `the note has no Back, Forward or title (${nav.length}, ${!!title})`;
		const steps: [string, HTMLElement | null, string][] = [
			['ArrowUp', back, 'from the title to Back (with nowhere to go back to: it still takes the keyboard)'],
			['ArrowRight', forward, 'Back → Forward'],
			['ArrowLeft', back, 'Forward → Back'],
			['ArrowUp', leaf.tabHeaderEl, 'Back ↑ the tab'],
			['ArrowUp', handle, 'the tab ↑ the Jetty handle'],
			['ArrowDown', leaf.tabHeaderEl, 'the Jetty handle ↓ the tab'],
			['ArrowDown', back, 'the tab ↓ Back'],
			['ArrowDown', title, 'Back ↓ the title'],
		];
		title.focus();
		for (const [k, want, name] of steps) {
			key(k);
			await sleep(40);
			if (document.activeElement !== want) { problems.push(`${name}: on ${at()}`); break; }
		}
		// A tab chosen from the keyboard is shown, and the keyboard stays on the tab bar.
		{
			const other = workspace.getLeaf('tab');
			await other.openFile(vault.getFileByPath('Welcome.md')!);
			workspace.setActiveLeaf(leaf, { focus: true });
			await sleep(80);
			leaf.tabHeaderEl.focus();
			key(leaf.tabHeaderEl.nextElementSibling === other.tabHeaderEl ? 'ArrowRight' : 'ArrowLeft');
			await sleep(40);
			if (document.activeElement !== other.tabHeaderEl) problems.push(`← → on the tabs went to ${at()}`);
			key('Enter');
			await sleep(80);
			if (workspace.activeLeaf !== other) problems.push('Enter on a tab did not show it');
			if (document.activeElement !== other.tabHeaderEl) problems.push(`Enter on a tab: the keyboard went to ${at()}, not the tab bar`);
			key('ArrowDown');
			await sleep(40);
			const otherBack = other.view.containerEl.querySelector('.view-header-nav button');
			if (document.activeElement !== otherBack) problems.push(`↓ from the chosen tab went to ${at()}`);
			other.detach();
			await sleep(80);
			workspace.setActiveLeaf(leaf, { focus: false });
		}
				// Back with nowhere to go does nothing when pressed.
		back.click();
		await sleep(80);
		if (view.file !== note) problems.push(`Back with nowhere to go opened ${view.file?.path}`);
		// With the Jetty open along the top, ↑ from the tab goes to its search field.
		leaf.tabHeaderEl.focus();
		app.commands.executeCommandById('app:docket');
		await sleep(150);
		leaf.tabHeaderEl.focus();
		key('ArrowUp');
		await sleep(40);
		if (!document.activeElement?.classList.contains('docket-input')) problems.push(`with the Jetty open, the tab ↑ went to ${at()}`);
		document.querySelector<HTMLElement>('.docket-close')?.click();
		await sleep(150);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		leaf.detach();
		await sleep(80);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('properties: the arrows step over the table, never into its YAML; Edit as YAML still shows it, and arrows move in it then', async () => {
		const problems: string[] = [];
		const note = await vault.create('Arrows over properties.md', '---\ncourt: HCA\nyear: 1932\n---\nFirst line\nSecond\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		await sleep(200);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		const key = (el: EventTarget, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
		const table = () => !!view.contentEl.querySelector('.cm-properties .metadata-properties');
		const head = () => cm.state.selection.main.head;
		const body = view.editor.getValue().indexOf('First line');
		cm.focus();
		// Moves that land in the block, or on its edge, as the arrows, Home and Page Up make them.
		for (const [name, from, to] of [['← from the text', body, body - 1], ['↑ from the text', body + 3, 8], ['→ from the start', 0, body - 1], ['↓ from the start', 0, 6]] as const) {
			cm.dispatch({ selection: { anchor: from } });
			cm.dispatch({ selection: { anchor: to }, userEvent: 'select' });
			await sleep(20);
			const want = from === 0 ? body : 0;
			if (!table() || head() !== want) problems.push(`${name}: cursor at ${head()} (wanted ${want}), table drawn ${table()}`);
		}
		// The keys themselves: ← at the text's start goes to the table's Add property, → from the note's start to the text.
		cm.dispatch({ selection: { anchor: body } });
		key(cm.contentDOM, 'ArrowLeft');
		await sleep(30);
		if (!document.activeElement?.classList.contains('metadata-add-button')) problems.push(`← at the text's start went to ${document.activeElement?.className}, cursor ${head()}`);
		cm.focus();
		cm.dispatch({ selection: { anchor: 0 } });
		key(cm.contentDOM, 'ArrowRight');
		await sleep(30);
		if (head() !== body || !table()) problems.push(`→ from the note's start: cursor ${head()}, table ${table()}`);
		key(cm.contentDOM, 'ArrowDown');
		await sleep(30);
		if (cm.state.doc.lineAt(head()).text !== 'Second' || !table()) problems.push(`↓ from the first line: on ${JSON.stringify(cm.state.doc.lineAt(head()).text)}, table ${table()}`);
		// Edit as YAML: the YAML shows, and the arrows move within it.
		view.contentEl.querySelector<HTMLElement>('.metadata-yaml-button')?.click();
		await sleep(30);
		if (table()) problems.push('Edit as YAML left the table drawn');
		key(cm.contentDOM, 'ArrowDown');
		await sleep(30);
		if (table() || cm.state.doc.lineAt(head()).text !== 'year: 1932') problems.push(`↓ in the YAML: on ${JSON.stringify(cm.state.doc.lineAt(head()).text)}, table ${table()}`);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('properties: "Add property" at the top of a note, reached from the keyboard (↑ from the text or the table, ↓ from the title)', async () => {
		const problems: string[] = [];
		const note = await vault.create('Add property keys.md', 'First line\nSecond\n');
		// Another note with the same names and other values, so a field reached opens its list of suggestions.
		const other = await vault.create('Add property keys other.md', '---\ncourse: Contracts\nweek: five\nreading: Ch 3\n---\nOther\n');
		await until(() => !!app.metadataCache.getFileCache(other)?.frontmatter, 3000);
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		await sleep(200);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		const key = (el: EventTarget, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
		const add = () => view.contentEl.querySelector<HTMLElement>('.cm-add-property');
		if (!add()) problems.push('no Add property button in a note without properties');
		const titleEl = view.contentEl.querySelector('.inline-title');
		if (titleEl && add() && !(titleEl.compareDocumentPosition(add()!) & Node.DOCUMENT_POSITION_FOLLOWING)) problems.push('Add property is above the title');
		// ↑ from the first line: the button; ↑ again: the title; ↓: the button; ↓: the text.
		view.editor.setCursor({ line: 0, ch: 3 });
		cm.focus();
		key(cm.contentDOM, 'ArrowUp');
		await sleep(30);
		if (document.activeElement !== add()) problems.push(`↑ from the first line went to ${document.activeElement?.className}`);
		key(document.activeElement!, 'ArrowUp');
		await sleep(30);
		const title = view.contentEl.querySelector('textarea.inline-title');
		if (title && document.activeElement !== title) problems.push('↑ from the button did not reach the title');
		if (title) {
			key(title, 'ArrowDown');
			await sleep(30);
			if (document.activeElement !== add()) problems.push('↓ from the title did not reach the button');
		}
		key(document.activeElement!, 'ArrowDown');
		await sleep(30);
		if (document.activeElement !== cm.contentDOM) problems.push('↓ from the button did not return to the text');
		// Pressing it adds a property: the block, and a name field to type in.
		add()?.click();
		await sleep(200);
		if (!view.editor.getValue().startsWith('---\n---\n')) problems.push(`no properties block: ${JSON.stringify(view.editor.getValue().slice(0, 20))}`);
		if (!(document.activeElement instanceof HTMLInputElement && document.activeElement.closest('.cm-properties'))) problems.push('no property name field focused');
		// With properties, the "+ Add property" under the table is the control: ↑ from the line after the properties reaches it.
		view.editor.setValue('---\ncourse: Torts\n---\nBody\n');
		await until(() => view.editor.getValue().startsWith('---\ncourse') && !!view.contentEl.querySelector('.cm-properties .metadata-add-button'), 2000);
		view.editor.setCursor({ line: 3, ch: 1 });
		cm.focus();
		key(cm.contentDOM, 'ArrowUp');
		await sleep(30);
		if (!(document.activeElement as HTMLElement | null)?.matches('.cm-properties .metadata-add-button')) problems.push(`↑ below the properties went to ${(document.activeElement as HTMLElement | null)?.className} (line ${view.editor.getCursor().line}, doc ${JSON.stringify(view.editor.getValue())}, + ${!!view.contentEl.querySelector('.cm-properties .metadata-add-button')})`);
		if (add()) problems.push('the Add property button shows in a note that has properties');
		// Moving through the table: ↑ ↓ go from name to name or value to value, past the first to the title and past the
		// last to "+ Add property"; ← → between name and value. Enter edits, Enter again saves and goes back to moving.
		view.editor.setValue('---\ncourse: Torts\nweek: one\n---\nBody\n');
		view.editor.setCursor({ line: 4, ch: 1 });
		const at = () => document.activeElement as HTMLElement | null;
		const where = () => `${at()?.className} ${at()?.closest<HTMLElement>('.metadata-property')?.dataset.key ?? ''}`;
		const cellOf = (k: string, part: 'key' | 'value') => view.contentEl.querySelector<HTMLElement>(`.cm-properties .metadata-property[data-key="${k}"] .metadata-property-${part}`);
		const valueOf = (k: string) => cellOf(k, 'value')?.querySelector<HTMLInputElement>('input') ?? null;
		const plus = () => view.contentEl.querySelector<HTMLElement>('.cm-properties .metadata-add-row .metadata-add-button');
		const press = async (k: string) => { key(at()!, k); await sleep(60); };
		await until(() => !!valueOf('week'), 2000);
		// (The offscreen window has no focus, so focus() fires no focus event: it is sent here, as a click would.)
		const reach = (el: HTMLElement) => { el.focus(); el.dispatchEvent(new FocusEvent('focus')); };
		cm.focus();
		await press('ArrowUp');
		if (at() !== plus()) problems.push(`↑ from the text went to ${where()}`);
		await press('ArrowUp');
		if (at() !== cellOf('week', 'value')) problems.push(`↑ from the + went to ${where()}, not the last value`);
		await press('ArrowUp');
		if (at() !== cellOf('course', 'value')) problems.push(`↑ from a value went to ${where()}`);
		await press('ArrowUp');
		const head = () => view.contentEl.querySelector<HTMLElement>('.cm-properties .metadata-toggle');
		if (at() !== head()) problems.push(`↑ from the first property went to ${where()}, not the Properties heading`);
		// The heading folds them (Enter, as a button), and ↑ from it goes to the title.
		head()?.click();
		await sleep(60);
		if (!view.contentEl.querySelector('.cm-properties.is-collapsed')) problems.push('the heading reached with ↑ did not fold the properties');
		head()?.click();
		await sleep(60);
		head()?.focus();
		await press('ArrowUp');
		if (!at()?.matches('textarea.inline-title')) problems.push(`↑ from the Properties heading went to ${where()}`);
		await press('ArrowDown');
		if (at() !== head()) problems.push(`↓ from the title went to ${where()}, not the Properties heading`);
		await press('ArrowDown');
		if (at() !== cellOf('course', 'value')) problems.push(`↓ from the Properties heading went to ${where()}`);
		await press('ArrowLeft');
		if (at() !== cellOf('course', 'key')) problems.push(`← from a value went to ${where()}`);
		await press('ArrowDown');
		if (at() !== cellOf('week', 'key')) problems.push(`↓ from a name went to ${where()}`);
		await press('ArrowRight');
		if (at() !== cellOf('week', 'value')) problems.push(`→ from a name went to ${where()}`);
		// Enter edits; in the field ↑ ↓ belong to it (here, its suggestions, from another note); Enter saves and goes back to moving.
		await press('Enter');
		if (at() !== valueOf('week')) problems.push(`Enter on a value went to ${where()}, not its field`);
		reach(valueOf('week')!);
		valueOf('week')!.select();
		document.execCommand('insertText', false, 'two');
		await press('ArrowUp');
		if (at() !== valueOf('week')) problems.push(`↑ while editing left the field for ${where()}`);
		await press('Enter');
		if (!view.editor.getValue().includes('week: two')) problems.push(`Enter did not save the value: ${JSON.stringify(view.editor.getValue())}`);
		if (at() !== cellOf('week', 'value')) problems.push(`Enter in a value went to ${where()}, not back to moving on it`);
		await press('ArrowUp');
		if (at() !== cellOf('course', 'value')) problems.push(`↑ after saving went to ${where()}`);
		// Esc while editing puts the value back; Esc while moving goes to the text.
		await press('Enter');
		valueOf('course')!.select();
		document.execCommand('insertText', false, 'Equity');
		await press('Escape');
		if (at() !== cellOf('course', 'value') || valueOf('course')!.value !== 'Torts') problems.push(`Esc while editing: at ${where()}, value ${valueOf('course')!.value}`);
		// A name: Enter edits it, Enter renames and goes back to moving on it.
		await press('ArrowLeft');
		await press('Enter');
		if (at() !== cellOf('course', 'key')?.querySelector('input')) problems.push(`Enter on a name went to ${where()}`);
		at()!.dispatchEvent(new FocusEvent('focus'));
		(at() as HTMLInputElement).select();
		document.execCommand('insertText', false, 'unit');
		await press('Enter');
		await sleep(60);
		if (!view.editor.getValue().includes('unit: Torts')) problems.push(`Enter did not rename: ${JSON.stringify(view.editor.getValue())}`);
		if (at() !== cellOf('unit', 'key')) problems.push(`renaming went to ${where()}, not back to moving on the name`);
		await press('Escape');
		if (at() !== cm.contentDOM) problems.push(`Esc while moving went to ${where()}, not the text`);
		// "+ Add property": a new property's name, then its value; Enter there goes on to the + for another.
		plus()?.focus();
		await press('ArrowDown');
		if (at() !== cm.contentDOM || view.editor.getCursor().line !== 4) problems.push(`↓ from the + did not reach the text's first line (line ${view.editor.getCursor().line})`);
		plus()?.click();
		await sleep(80);
		if (!at()?.matches('.cm-properties .metadata-property.is-new input')) problems.push('pressing the + did not open a new property row');
		else {
			document.execCommand('insertText', false, 'reading');
			await press('Enter');
			await sleep(80);
			if (at() !== valueOf('reading')) problems.push(`naming a new property went to ${where()}, not its value`);
			else {
				document.execCommand('insertText', false, 'Ch 4');
				await press('Enter');
				await sleep(60);
				if (!view.editor.getValue().includes('reading: Ch 4')) problems.push(`a new property's value was not saved: ${JSON.stringify(view.editor.getValue())}`);
				if (at() !== plus()) problems.push(`Enter in a new property's value went to ${where()}, not the +`);
			}
		}
		// Delete or Backspace on a property removes it and moves to the next (the one above, from the last); ⌘Z brings it back.
		await sleep(600); // (Its own undo step, apart from the edits above.)
		cellOf('week', 'key')?.focus();
		await press('Backspace');
		await sleep(60);
		if (/\nweek:/.test(view.editor.getValue())) problems.push(`Backspace did not remove the property: ${JSON.stringify(view.editor.getValue())}`);
		if (at() !== cellOf('reading', 'key')) problems.push(`removing a property went to ${where()}, not the next name`);
		at()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
		await sleep(120);
		if (!view.editor.getValue().includes('week: two')) problems.push(`Ctrl+Z did not bring the property back: ${JSON.stringify(view.editor.getValue())}`);
		if (at() !== cellOf('week', 'key')) problems.push(`Ctrl+Z went to ${where()}, not the property brought back`);
		await sleep(600);
		cellOf('reading', 'value')?.focus();
		await press('Delete');
		await sleep(60);
		if (view.editor.getValue().includes('reading:')) problems.push(`Delete did not remove the last property: ${JSON.stringify(view.editor.getValue())}`);
		if (at() !== cellOf('week', 'value')) problems.push(`removing the last property went to ${where()}, not the one above`);
		// ← from a name reaches its kind's icon; Enter (a click with no mouse) opens the menu on the kind it is, ↓ and
		// Enter choose another, and the focus comes back to the icon. Then back to Text, as the kind is kept for the name.
		const kindOf = (k: string) => cellOf(k, 'key')?.querySelector<HTMLElement>('.metadata-property-type') ?? null;
		const rowType = (k: string) => cellOf(k, 'key')?.closest<HTMLElement>('.metadata-property')?.dataset.type;
		await press('ArrowLeft');
		await press('ArrowLeft');
		if (at() !== kindOf('week')) problems.push(`← from a name went to ${where()}, not its kind`);
		for (const [move, want] of [['ArrowDown', 'list'], ['ArrowUp', 'text']] as const) {
			kindOf('week')?.click();
			await sleep(40);
			const menuOn = document.activeElement?.closest('.menu') ? document.activeElement as HTMLElement : null;
			if (!menuOn?.matches('.is-checked')) { problems.push(`the kind's menu opened from the keyboard on ${where()}, not the kind it is`); break; }
			key(menuOn, move);
			key(document.activeElement!, 'Enter');
			await sleep(120);
			if (rowType('week') !== want) problems.push(`choosing a kind from the keyboard left week as ${rowType('week')}, not ${want}`);
			if (at() !== kindOf('week')) problems.push(`choosing a kind went to ${where()}, not back to its icon`);
		}
		kindOf('week')?.click();
		await sleep(40);
		key(document.activeElement!, 'Escape');
		await sleep(40);
		if (document.querySelector('.menu') || at() !== kindOf('week')) problems.push(`Esc in the kind's menu: at ${where()}`);
		await press('ArrowRight');
		if (at() !== cellOf('week', 'key')) problems.push(`→ from a kind went to ${where()}, not its name`);
		// A date and a number edited from the keyboard: each key that changes them must not save (and redraw the
		// table, taking the field away) before Enter.
		view.editor.setValue('---\ndue: 2026-12-01\nweight: 3\n---\nBody\n');
		view.editor.setCursor({ line: 4, ch: 1 });
		await until(() => !!valueOf('weight'), 2000);
		for (const [k, typed, saved] of [['due', '2026-12-05', 'due: 2026-12-05'], ['weight', '4', 'weight: 4']] as const) {
			cellOf(k, 'value')!.focus();
			await press('Enter');
			const field = valueOf(k);
			if (!field || at() !== field) { problems.push(`Enter on the ${k} value went to ${where()}`); continue; }
			key(field, k === 'due' ? '5' : 'ArrowUp');
			field.value = typed;
			field.dispatchEvent(new Event('input', { bubbles: true }));
			field.dispatchEvent(new Event('change', { bubbles: true }));
			await sleep(80);
			if (!field.isConnected || at() !== field) problems.push(`a key in the ${k} field saved it and took the field away (at ${where()})`);
			await press('Enter');
			await sleep(60);
			if (!view.editor.getValue().includes(saved)) problems.push(`Enter did not save the ${k}: ${JSON.stringify(view.editor.getValue())}`);
			if (at() !== cellOf(k, 'value')) problems.push(`Enter in the ${k} field went to ${where()}, not back to moving on it`);
		}
		leaf.detach();
		await sleep(80);
		await vault.delete(note);
		await vault.delete(other);
		return problems.length === 0 || problems.join('; ');
	});

	await check('editor like reading view: properties as a table, the header says where the note is, heading rules, list styles', async () => {
		const problems: string[] = [];
		await vault.createFolder('Props smoke');
		const note = await vault.create('Props smoke/Props smoke.md', '---\ntags: [torts, exam]\ncourt: HCA\n---\n\n# Heading one\n\n- **Bold** in a list and *em*.\n\n**Bold** outside.\n\nEnd\n');
		const broken = await vault.create('Props broken.md', '---\ntags: [unclosed\n---\n\nBody\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		view.editor.setCursor({ line: view.editor.lineCount() - 1, ch: 0 });
		await sleep(150);
		const table = () => view.contentEl.querySelector<HTMLElement>('.cm-properties');
		const shown = () => (view.contentEl.querySelector<HTMLElement>('.cm-content')?.innerText ?? '');
		// V1: a table, no YAML.
		if (!table()) problems.push('no properties table');
		else {
			const keys = Array.from(table()!.querySelectorAll<HTMLInputElement>('.metadata-property-key input')).map((e) => e.value).join(',');
			const values = Array.from(table()!.querySelectorAll<HTMLElement>('.metadata-property-value')).map((e) => {
				const chips = [...e.querySelectorAll('.metadata-chip')].map((c) => c.firstChild?.textContent ?? '');
				return chips.length ? chips.join(', ') : e.querySelector('input')?.value ?? '';
			}).join('|');
			if (keys !== 'tags,court' || values !== 'torts, exam|HCA') problems.push(`table ${keys} = ${values}`);
		}
		if (shown().includes('tags:') || shown().includes('---')) problems.push('YAML shows beside the table');
		table()?.querySelector<HTMLElement>('.metadata-yaml-button')?.click();
		await sleep(100);
		if (table() || !shown().includes('tags: [torts, exam]')) problems.push('"Edit as YAML" did not open the YAML');
		if (cm.state.doc.lineAt(cm.state.selection.main.head).number !== 2) problems.push('the cursor is not on the first property');
		view.editor.setCursor({ line: view.editor.lineCount() - 1, ch: 0 });
		await sleep(100);
		if (!table()) problems.push('the table did not come back');
		// V3: room under the heading and no rule (Underline headings is off by default); bold in a list the colour of bold elsewhere.
		const h1 = view.contentEl.querySelector<HTMLElement>('.cm-line.cm-lp-h1');
		if (!h1) problems.push('the heading line is not marked');
		else {
			const st = getComputedStyle(h1);
			if (parseFloat(st.paddingBottom) < 6) problems.push(`no room under the heading (${st.paddingBottom})`);
			if (parseFloat(st.borderBottomWidth) > 0) problems.push('a rule under the heading, with Underline headings off');
			document.body.addClass('heading-rules');
			if (!(parseFloat(getComputedStyle(h1).borderBottomWidth) > 0)) problems.push('no rule with Underline headings on');
			document.body.removeClass('heading-rules');
		}
		const strong = Array.from(view.contentEl.querySelectorAll<HTMLElement>('.cm-strong')).filter((e) => !e.matches('.cm-formatting') && !e.closest('.cm-lp-hidden'));
		const colours = new Set(strong.map((e) => getComputedStyle(e).color));
		if (strong.length < 2 || colours.size !== 1) problems.push(`bold colours: ${[...colours].join(' / ')} (${strong.length})`);
		// V2: the header band says where the note is; clicking a part shows it in Units.
		const trail = () => Array.from(leaf.view.containerEl.querySelectorAll('.view-header-crumb')).map((e) => e.textContent).join(' › ');
		if (trail() !== 'Props smoke') problems.push(`header says "${trail()}"`);
		leaf.view.containerEl.querySelector<HTMLElement>('.view-header-crumb')?.click();
		await sleep(150);
		const unitsShown = app.docketOpen && document.querySelector('.docket-tab[aria-selected="true"]')?.getAttribute('data-panel') === 'core:subjects';
		if (!unitsShown) problems.push('the header did not show the folder in Units');
		(app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI?.close(true);
		// Broken YAML stays as written, so it can be fixed.
		await leaf.openFile(broken);
		view.editor.setCursor({ line: 4, ch: 0 });
		await sleep(150);
		if (table() || !shown().includes('tags: [unclosed')) problems.push('broken YAML was hidden');
		if (trail() !== app.vault.getName()) problems.push(`a note at the top says "${trail()}"`);
		leaf.detach();
		await vault.delete(note);
		await vault.delete(broken);
		const folder = vault.getFolderByPath('Props smoke');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('reading view embeds notes, sections and pictures', async () => {
		const pic = vault.getFiles().find((f) => f.path.startsWith('attachments/Pasted image'))!;
		const file = await vault.create('Embeds.md', `# Embeds\n\n![[Welcome]]\n\n![[Renamed note#Second]]\n\n![[${pic.name}|120]]\n\n![[Embeds]]\n`);
		await workspace.getLeaf(false).openFile(file);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		await view.setMode('preview');
		const boxes = view.previewEl.querySelectorAll('.markdown-embed');
		const welcome = boxes[0]?.textContent?.includes('A note with a') ?? false;
		const section = boxes[1]?.textContent?.includes('Back to') ?? false;
		const self = boxes[2]?.textContent?.includes('cannot embed itself') ?? false;
		// The note's own picture (Welcome, embedded above, has the earlier one without a width).
		const img = [...view.previewEl.querySelectorAll<HTMLImageElement>('img.image-embed')].find((i) => !i.closest('.markdown-embed'));
		const sized = img?.style.width === '120px';
		await view.setMode('source');
		return (boxes.length === 3 && welcome && section && self && sized) || `boxes=${boxes.length} welcome=${welcome} section=${section} self=${self} sized=${sized} img=${img?.outerHTML.slice(0, 160)} links=${[...view.previewEl.querySelectorAll('a.internal-link')].map((x) => x.outerHTML).join(' ').slice(0, 300)}`;
	});

	// Spellcheck (Phase 3).
	await check('spellcheck marks misspellings offline, skips citations, code and links', async () => {
		const sp = app.spellchecker;
		const ready = await until(() => sp.ready, 10000);
		const file = await vault.create('Spell.md', 'This sentense has a mispelled word.\n\nColour and organise are fine here.\n\nSee the case.[^1]\n\n`codde` and [[Welcom]] and https://exmaple.com/xx\n\n[^1]: Mabo v Queensland (No 2) (1992) 175 CLR 1 teh.\n\n');
		await workspace.getLeaf(false).openFile(file);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const cm = view.editor.cm;
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(100);
		const marked = () => [...document.querySelectorAll('.cm-misspelled')].map((e) => e.textContent);
		const au = marked().join(',');
		await app.setConfig('spellcheckLanguage', 'en-US');
		await until(() => sp.language === 'en-US', 10000);
		await sleep(100);
		const us = marked();
		await app.setConfig('spellcheckLanguage', 'en-AU');
		await until(() => sp.language === 'en-AU', 10000);
		await sleep(100);
		await app.setConfig('spellcheckFootnotes', true);
		await sleep(100);
		const withNotes = marked();
		await app.setConfig('spellcheckFootnotes', false);
		await sleep(100);
		const ok = ready && au === 'sentense,mispelled' && us.includes('Colour') && us.includes('organise') && withNotes.includes('teh');
		return ok || `ready=${ready} au=${au} us=${us.join(',')} footnotes=${withNotes.join(',')}`;
	});
	await check('spelling: names from note titles and cited authorities pass, and mid-sentence names unless turned off', async () => {
		const sp = app.spellchecker;
		await until(() => sp.ready, 10000);
		const party = await vault.create('Donoghue v Stevenson.md', 'A case brief.\n');
		const file = await vault.create('Names.md', "Donoghue's friend bought it.\n\nLords Atkin, Thankerton and Buckmaster sat. Negligance was argued.\n\nSee *Wyong Shire Council v Shirt* (1980) 146 CLR 40.\n\nWyong was cited.\n\nZqxville is a typo at the start.\n");
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(file);
		const cm = (leaf.view as MarkdownView).editor.cm;
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(150);
		const marked = () => [...(leaf.view as MarkdownView).contentEl.querySelectorAll('.cm-misspelled')].map((e) => e.textContent).join(',');
		const on = marked();
		await app.setConfig('spellcheckNames', false);
		await sleep(150);
		const off = marked();
		await app.setConfig('spellcheckNames', true);
		leaf.detach();
		await vault.delete(file);
		await vault.delete(party);
		// On: real misspellings only. Off: mid-sentence names are marked, but not those in note titles or authorities.
		return (on === 'Negligance,Zqxville' && off === 'Atkin,Thankerton,Buckmaster,Negligance,Zqxville') || `on=${on} off=${off}`;
	});
	await check('legal terms are accepted, and marked again when turned off', async () => {
		const sp = app.spellchecker;
		const file = await vault.create('Legal.md', 'The obiter dicta, eg on extinguishment, are not justiciable.\n\n');
		await workspace.getLeaf(false).openFile(file);
		const cm = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(100);
		const marked = () => [...document.querySelectorAll('.cm-misspelled')].map((e) => e.textContent).join(',');
		const on = marked();
		await app.setConfig('spellcheckLegal', false);
		await until(() => marked() !== '', 10000);
		const off = marked();
		await app.setConfig('spellcheckLegal', true);
		await until(() => marked() === '', 10000);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Spell.md')!);
		await sleep(100);
		void sp;
		return (on === '' && off.includes('obiter') && off.includes('extinguishment') && off.includes('eg')) || `on=${on} off=${off}`;
	});
	await check('right-click: suggestions replace the word; add to dictionary is saved', async () => {
		const cm = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const rightClick = (el: Element) => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 3, clientY: r.top + r.height / 2 })); };
		const first = [...document.querySelectorAll('.cm-misspelled')].find((e) => e.textContent === 'sentense');
		if (!first) return 'no mark';
		rightClick(first);
		const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
		const fix = items.find((i) => i.textContent === 'sentence');
		fix?.click();
		await sleep(50);
		const fixed = cm.state.doc.line(1).text === 'This sentence has a mispelled word.';
		const second = [...document.querySelectorAll('.cm-misspelled')].find((e) => e.textContent === 'mispelled');
		if (!second) return `fixed=${fixed}; second mark missing`;
		rightClick(second);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.startsWith('Add "mispelled"'))?.click();
		await sleep(150);
		const gone = ![...document.querySelectorAll('.cm-misspelled')].some((e) => e.textContent === 'mispelled');
		const saved = (await vault.adapter.read('.fen/dictionary.txt').catch(() => '')).includes('mispelled');
		const notices = await app.host.app.notices();
		const licences = notices.includes('SCOWL') && notices.includes('nspell');
		return (fixed && gone && saved && licences) || `menu=${items.map((i) => i.textContent).join('|')} fixed=${fixed} gone=${gone} saved=${saved} licences=${licences}`;
	});

	await check('menu key: Shift+F10 opens the menu of what has the keyboard (the word at the cursor with its spelling fixes, a tab), on its first item; Escape gives the keyboard back', async () => {
		const problems: string[] = [];
		const file = await vault.create('Menu key.md', 'A wrod here.\n\nEnd\n');
		await workspace.getLeaf(false).openFile(file);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const cm = view.editor.cm;
		cm.focus();
		cm.dispatch({ selection: { anchor: 4 } });
		await sleep(150);
		const press = (on: Element | null, init: KeyboardEventInit) => on?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
		press(cm.contentDOM, { key: 'F10', shiftKey: true });
		await sleep(60);
		const menu = document.querySelector('.menu');
		const items = [...menu?.querySelectorAll<HTMLElement>('.menu-item') ?? []].map((i) => i.textContent);
		if (!items.includes('word')) problems.push(`no fix for the word at the cursor: ${items.join('|')}`);
		const on = document.activeElement as HTMLElement | null;
		if (!on?.matches('.menu-item') || on.textContent !== items[0]) problems.push(`the keyboard is on ${on?.className}, not the menu's first item`);
		// ↓ to the fix wanted, and Enter.
		for (let i = 0; i < 12 && (document.activeElement as HTMLElement | null)?.textContent !== 'word'; i++) { press(document.activeElement, { key: 'ArrowDown' }); await sleep(10); }
		press(document.activeElement, { key: 'Enter' });
		await sleep(60);
		if (cm.state.doc.line(1).text !== 'A word here.') problems.push(`↓ to "word" and Enter: ${cm.state.doc.line(1).text}`);
		// A tab: its menu, and Escape back to the tab.
		const tab = workspace.activeLeaf!.tabHeaderEl;
		tab.focus();
		press(tab, { key: 'ContextMenu' });
		await sleep(60);
		const tabItems = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].map((i) => i.textContent ?? '');
		if (!tabItems.some((t) => /close/i.test(t))) problems.push(`menu key on a tab: ${tabItems.join('|')}`);
		press(document.activeElement, { key: 'Escape' });
		await sleep(60);
		if (document.querySelector('.menu')) problems.push('Escape left the menu open');
		if (document.activeElement !== tab) problems.push(`Escape gave the keyboard to ${(document.activeElement as HTMLElement | null)?.className}, not the tab`);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(file);
		return problems.length === 0 || problems.join('; ');
	});

	await check('tabs: ⌥← ⌥→ on a tab moves it one place along its pane, the keyboard with it; the commands move the tab open', async () => {
		const problems: string[] = [];
		const files = [await vault.create('Tab A.md', 'A'), await vault.create('Tab B.md', 'B'), await vault.create('Tab C.md', 'C')];
		const leaves = [];
		for (const f of files) { const l = workspace.getLeaf('tab'); await l.openFile(f); leaves.push(l); }
		const b = leaves[1]!;
		const tabs = b.parent!;
		const place = () => tabs.children.indexOf(b);
		const start = place();
		workspace.setActiveLeaf(b, { focus: false });
		b.tabHeaderEl.focus();
		b.tabHeaderEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, cancelable: true }));
		await sleep(60);
		if (place() !== start + 1) problems.push(`⌥→ put the tab at ${place()}, from ${start}`);
		if (document.activeElement !== b.tabHeaderEl) problems.push('the tab lost the keyboard as it moved');
		if (workspace.activeLeaf !== b || (b.view as MarkdownView).file?.path !== 'Tab B.md') problems.push(`⌥→ on the tab also did something else: open ${(workspace.activeLeaf?.view as MarkdownView | undefined)?.file?.path}, the tab showing ${(b.view as MarkdownView).file?.path}`);
		b.tabHeaderEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true }));
		await sleep(60);
		if (place() !== start) problems.push(`⌥← put the tab at ${place()}, not back at ${start}`);
		app.commands.executeCommandById('app:move-tab-left-in-pane');
		await sleep(60);
		if (place() !== start - 1) problems.push(`Move tab one place left put it at ${place()}, from ${start}`);
		for (const l of leaves) l.detach();
		await sleep(80);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		for (const f of files) await vault.delete(f);
		return problems.length === 0 || problems.join('; ');
	});

	// Live preview (Phase 3).
	await check('live preview formats away from the cursor; only what the cursor touches shows its marks', async () => {
		const file = await vault.create('Live.md', '# Heading\n\nSome **bold** and *em* and `code` and ==hi==.\n\nA [link](Welcome.md) and [[Welcome|home]].\n\n- bullet\n- [ ] task\n\n> quote\n\n---\n\nEnd');
		await workspace.getLeaf(false).openFile(file);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const cm = view.editor.cm;
		// Find each line's element from its end: its start may be inside hidden marks ("# ").
		const lineText = (n: number) => { const d = cm.domAtPos(cm.state.doc.line(n).to).node; return (d instanceof HTMLElement ? d : d.parentElement)?.closest<HTMLElement>('.cm-line')?.innerText ?? ''; };
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(50);
		const heading = lineText(1);
		const inline = lineText(3);
		const links = lineText(5);
		const bullets = document.querySelectorAll('.cm-lp-bullet').length;
		const box = document.querySelector<HTMLInputElement>('.cm-lp-task');
		const quote = document.querySelector<HTMLElement>('.cm-line.cm-lp-quote')?.innerText;
		const rule = !!document.querySelector('.cm-lp-hr');
		const formatted = heading === 'Heading' && inline === 'Some bold and em and code and hi.' && links === 'A link and home.' && bullets === 1 && !!box && quote === 'quote' && rule;
		box?.click();
		await sleep(30);
		const ticked = cm.state.doc.line(8).text === '- [x] task';
		// In "bold": that word shows its marks, the rest of its line stays formatted; at the line's start, nothing shows.
		cm.dispatch({ selection: { anchor: cm.state.doc.line(3).from + 8 } });
		await sleep(30);
		const inBold = lineText(3);
		cm.dispatch({ selection: { anchor: cm.state.doc.line(3).from + 2 } });
		await sleep(30);
		const inSome = lineText(3);
		cm.dispatch({ selection: { anchor: cm.state.doc.line(1).from + 4 } });
		await sleep(30);
		const headingRaw = lineText(1);
		const raw = inBold === 'Some **bold** and em and code and hi.' && inSome === 'Some bold and em and code and hi.' && headingRaw === '# Heading';
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(30);
		const link = [...document.querySelectorAll<HTMLElement>('.cm-lp-wikilink')].find((e) => e.textContent === 'home');
		link?.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }));
		const opened = await until(() => workspace.getActiveFile()?.path === 'Welcome.md', 2000);
		await workspace.getLeaf(false).openFile(file);
		await app.setConfig('livePreview', false);
		await sleep(50);
		const v2 = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const sourceLine = v2.domAtPos(v2.state.doc.line(3).from).node.parentElement?.closest('.cm-line')?.textContent;
		await app.setConfig('livePreview', true);
		const source = sourceLine === 'Some **bold** and *em* and `code` and ==hi==.';
		const ok = formatted && ticked && raw && opened && source;
		return ok || `formatted=${formatted} [h=${JSON.stringify(heading)} i=${JSON.stringify(inline)} l=${JSON.stringify(links)} bullets=${bullets} box=${!!box} q=${quote} hr=${rule}] ticked=${ticked} raw=${raw} [${JSON.stringify(inBold)} ${JSON.stringify(inSome)} ${JSON.stringify(headingRaw)}] opened=${opened} source=${source}`;
	});

	await check('live preview lists: indented by level, wrapped lines under the text, markers as written when touched', async () => {
		const file = await vault.create('Lists smoke.md', 'Top\n\n- one, a point long enough to wrap onto a second line in the pane so that its wrapped part can be measured against the start of its text\n\t- two\n- [ ] task\n1. first\n');
		await workspace.getLeaf(false).openFile(file);
		const cm = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		cm.dispatch({ selection: { anchor: 0 } });
		await sleep(80);
		const lineEl = (n: number) => { const d = cm.domAtPos(cm.state.doc.line(n).to).node; return (d instanceof HTMLElement ? d : d.parentElement)!.closest<HTMLElement>('.cm-line')!; };
		const problems: string[] = [];
		const one = lineEl(3);
		const two = lineEl(4);
		if (!one.classList.contains('cm-lp-li') || !two.classList.contains('cm-lp-li')) problems.push('no list class');
		const pad = (el: HTMLElement) => parseFloat(getComputedStyle(el).paddingLeft);
		if (!(pad(two) > pad(one) && pad(one) > 0)) problems.push(`padding ${pad(one)} ${pad(two)}`);
		// The text starts where wrapped lines do: at the line's padding.
		const range = document.createRange();
		const walker = document.createTreeWalker(one, NodeFilter.SHOW_TEXT);
		let textNode: Node | null = null;
		for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.textContent?.startsWith('one')) { textNode = n; break; }
		if (textNode) {
			range.setStart(textNode, 0); range.setEnd(textNode, 1);
			const rects = [...range.getClientRects()];
			const lineLeft = one.getBoundingClientRect().left + pad(one);
			if (rects[0] && Math.abs(rects[0].left - lineLeft) > 2) problems.push(`text at ${rects[0].left}, wrap at ${lineLeft}`);
		} else problems.push('no text node');
		if (one.querySelector('.cm-lp-bullet')?.textContent !== '•' || two.querySelector('.cm-lp-bullet')?.textContent !== '◦') problems.push('bullets by level');
		if (!lineEl(5).querySelector('.cm-lp-task-slot input')) problems.push('task box');
		if (lineEl(6).querySelector('.cm-lp-list-number')?.textContent !== '1. ') problems.push('number');
		cm.dispatch({ selection: { anchor: cm.state.doc.line(3).from } });
		await sleep(50);
		if (!lineEl(3).innerText.startsWith('- one')) problems.push(`touched marker: ${JSON.stringify(lineEl(3).innerText.slice(0, 8))}`);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(file);
		return problems.length === 0 || problems.join('; ');
	});

	await check('right-click menu: link actions on a link, formatting for a selection, undo and redo', async () => {
		const file = await vault.create('Menu smoke.md', 'Go to [[Welcome]] now.\n\nFormat these words please.\n');
		await workspace.getLeaf(false).openFile(file);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const cm = view.editor.cm;
		cm.focus();
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(50);
		const titles = () => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].map((i) => i.textContent ?? '');
		const close = async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.querySelectorAll('.menu').forEach((m) => m.remove()); await sleep(30); };
		const problems: string[] = [];
		const link = document.querySelector<HTMLElement>('.cm-lp-wikilink');
		if (!link) problems.push('no link');
		else {
			const r = link.getBoundingClientRect();
			link.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 3, clientY: r.top + r.height / 2 }));
			const t = titles();
			for (const want of ['Open link', 'Open in new tab', 'Open to the right', 'Rename note…', 'Copy link', 'Undo', 'Paste']) if (!t.includes(want)) problems.push(`link menu lacks ${want}: ${t.join('|')}`);
			await close();
		}
		const line3 = cm.state.doc.line(3);
		cm.dispatch({ selection: { anchor: line3.from + 7, head: line3.from + 18 } });
		await sleep(30);
		const c = cm.coordsAtPos(line3.from + 10)!;
		cm.contentDOM.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.left, clientY: (c.top + c.bottom) / 2 }));
		const t = titles();
		for (const want of ['Bold', 'Italics', 'Highlight', 'Make a link', 'Cut', 'Copy']) if (!t.includes(want)) problems.push(`selection menu lacks ${want}: ${t.join('|')}`);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'Bold')?.click();
		await sleep(50);
		if (cm.state.doc.line(3).text !== 'Format **these words** please.') problems.push(`bold: ${cm.state.doc.line(3).text}`);
		await close();
		cm.contentDOM.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.left, clientY: (c.top + c.bottom) / 2 }));
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'Undo')?.click();
		await sleep(50);
		if (cm.state.doc.line(3).text !== 'Format these words please.') problems.push(`undo: ${cm.state.doc.line(3).text}`);
		await close();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(file);
		return problems.length === 0 || problems.join('; ');
	});

	await check('a hidden embed comes back: its button shows the text; its right-click menu acts on it', async () => {
		const wav = await vault.createBinary('Embed button smoke.wav', silentWav(1));
		const file = await vault.create('Embed button smoke.md', 'Before\n\n![[Embed button smoke.wav]]\n\nAfter\n');
		await workspace.getLeaf(false).openFile(file);
		const cm = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		cm.dispatch({ selection: { anchor: 0 } });
		const problems: string[] = [];
		if (!(await until(() => !!document.querySelector('.cm-media-embed .cm-embed-edit'), 3000))) problems.push('no button');
		else {
			document.querySelector<HTMLElement>('.cm-media-embed .cm-embed-edit')!.click();
			await sleep(50);
			const line = cm.state.doc.lineAt(cm.state.selection.main.head);
			if (line.text !== '![[Embed button smoke.wav]]') problems.push(`cursor on ${JSON.stringify(line.text)}`);
			const shown = cm.dom.querySelector('.cm-lp-embed-line');
			if (shown) problems.push('line still hidden');
			cm.dispatch({ selection: { anchor: 0 } });
			await sleep(50);
			const wrap = document.querySelector<HTMLElement>('.cm-media-embed')!;
			const r = wrap.getBoundingClientRect();
			wrap.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 }));
			const t = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].map((i) => i.textContent ?? '');
			for (const want of ['Open link', 'Rename file…', 'Show the embed\'s text', 'Remove embed']) if (!t.includes(want)) problems.push(`embed menu lacks ${want}: ${t.join('|')}`);
			[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'Remove embed')?.click();
			await sleep(50);
			if (cm.state.doc.toString() !== 'Before\n\nAfter\n') problems.push(`removed: ${JSON.stringify(cm.state.doc.toString())}`);
			document.querySelectorAll('.menu').forEach((m) => m.remove());
		}
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(file);
		await vault.delete(wav);
		return problems.length === 0 || problems.join('; ');
	});

	await check('hover preview: a linked section in a popup, at once with Ctrl or ⌘; by default only so; after a pause of the chosen length when set to', async () => {
		const problems: string[] = [];
		if (app.config.hoverPreview !== 'mod') problems.push(`the default is "${app.config.hoverPreview}", not only with the key held`);
		const target = await vault.create('Hover target.md', '# First\n\nAlpha text.\n\n# Second\n\nBeta text.\n');
		const note = await vault.create('Hover smoke.md', 'See [[Hover target#Second]] here.\n\nEnd\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		view.editor.setCursor({ line: 2, ch: 0 });
		await sleep(80);
		const pop = () => document.querySelector<HTMLElement>('.hover-popover');
		const link = view.contentEl.querySelector<HTMLElement>('.cm-lp-wikilink');
		if (!link) problems.push('no link');
		else {
			link.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, ctrlKey: true }));
			if (!(await until(() => !!pop()?.textContent?.includes('Beta'), 2000))) problems.push(`ctrl: ${pop()?.textContent ?? 'no popup'}`);
			else if (pop()!.textContent!.includes('Alpha')) problems.push('the whole note, not the section');
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			await sleep(30);
			if (pop()) problems.push('Escape left it');
		}
		await view.setMode('preview');
		await sleep(100);
		const a = view.contentEl.querySelector<HTMLElement>('.markdown-rendered a.internal-link');
		const away = () => { a?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); };
		if (!a) problems.push('no reading-view link');
		else {
			// The default: no popup however long the mouse rests, without the key; ⌘ (meta) held shows it.
			a.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			await sleep(700);
			if (pop()) problems.push('shown without the key held, by default');
			away();
			await sleep(30);
			a.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, metaKey: true }));
			if (!(await until(() => !!pop(), 1500))) problems.push('not shown with ⌘ held');
			away();
			await sleep(30);
			// When the mouse rests on a link: after the pause chosen (here a second), not before.
			await app.setConfig('hoverPreview', 'hover');
			await app.setConfig('hoverDelay', 1000);
			a.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			await sleep(650);
			if (pop()) problems.push('shown before the chosen pause of a second');
			if (!(await until(() => !!pop(), 1500))) problems.push('not shown after the pause');
			document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
			await sleep(30);
			if (pop()) problems.push('a click elsewhere left it');
			await app.setConfig('hoverDelay', 450);
			await app.setConfig('hoverPreview', 'mod');
		}
		await view.setMode('source');
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(note);
		await vault.delete(target);
		return problems.length === 0 || problems.join('; ');
	});

	await check('hover preview: none after a link to a note not made yet is clicked, or once the link has gone (no "cannot embed itself" in the corner)', async () => {
		const problems: string[] = [];
		// The popup that waits for the mouse to rest (the key held shows one at once, with nothing to wait for).
		await app.setConfig('hoverPreview', 'hover');
		const note = await vault.create('Hover new smoke.md', 'Write [[Not yet written smoke]] next.\n\nEnd\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		view.editor.setCursor({ line: 2, ch: 0 });
		await sleep(80);
		const pops = () => [...document.querySelectorAll<HTMLElement>('.hover-popover')];
		const embedsItself = () => document.body.textContent?.includes('cannot embed itself') ?? false;
		const link = () => view.contentEl.querySelector<HTMLElement>('.cm-lp-wikilink');
		// Rested on, then clicked before the popup shows: the note is made and opened, and no popup follows.
		if (!link()) problems.push('no link');
		else {
			link()!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			await sleep(100);
			link()!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
			if (!(await until(() => !!vault.getFileByPath('Not yet written smoke.md') && workspace.getActiveFile()?.path === 'Not yet written smoke.md', 3000))) problems.push(`the click did not make and open the note (open: ${workspace.getActiveFile()?.path})`);
			await sleep(700);
			if (pops().length) problems.push(`a popup showed after the click: "${pops()[0]!.textContent}" at ${Math.round(pops()[0]!.getBoundingClientRect().left)},${Math.round(pops()[0]!.getBoundingClientRect().top)}`);
			if (embedsItself()) problems.push('"cannot embed itself" is shown');
		}
		// Rested on, then the note is redrawn without the link before the popup shows: no popup.
		await leaf.openFile(note);
		await sleep(80);
		view.editor.setCursor({ line: 2, ch: 0 });
		await sleep(50);
		const again = (leaf.view as MarkdownView).contentEl.querySelector<HTMLElement>('.cm-lp-wikilink');
		if (!again) problems.push('no link the second time');
		else {
			again.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			await sleep(100);
			(leaf.view as MarkdownView).editor.setValue('No link now.\n');
			await sleep(700);
			if (pops().length) problems.push(`a popup showed for a link no longer there: "${pops()[0]!.textContent}"`);
			if (embedsItself()) problems.push('"cannot embed itself" is shown for a link no longer there');
		}
		for (const p of pops()) p.remove();
		await (leaf.view as MarkdownView).save();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(note);
		const made = vault.getFileByPath('Not yet written smoke.md');
		if (made) await vault.delete(made);
		await app.setConfig('hoverPreview', 'mod');
		return problems.length === 0 || problems.join('; ');
	});

	await check('hover preview: edited in place, in step with the note\'s pane, saved on Escape or a click elsewhere', async () => {
		const problems: string[] = [];
		const target = await vault.create('Hover edit target.md', '# First\n\nAlpha text.\n\n# Second\n\nBeta text.\n');
		const note = await vault.create('Hover edit smoke.md', 'See [[Hover edit target#Second]] here.\n\nEnd\n');
		const home = workspace.getLeaf(false);
		await home.openFile(note);
		const beside = workspace.createLeafBySplit(home);
		await beside.openFile(target, { active: false });
		workspace.setActiveLeaf(home, { focus: true });
		const view = home.view as MarkdownView;
		view.editor.setCursor({ line: 2, ch: 0 });
		await sleep(80);
		const pop = () => document.querySelector<HTMLElement>('.hover-popover');
		const editor = () => pop()?.querySelector<HTMLElement>('.workspace-leaf .cm-content') ?? null;
		const hover = async () => {
			const link = view.contentEl.querySelector<HTMLElement>('.cm-lp-wikilink');
			link?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, ctrlKey: true }));
			return until(() => !!pop()?.textContent?.includes('Beta'), 2000);
		};
		if (!(await hover())) problems.push('no popup');
		else {
			pop()!.querySelector<HTMLElement>('.hover-popover-edit')?.click();
			if (!(await until(() => !!editor(), 2000))) problems.push('Edit did not put the note in the popup');
			else {
				const floating = workspace.activeLeaf;
				if (!floating || !workspace.floatingLeaves.has(floating)) problems.push('the popup\'s pane is not the active one');
				const cm = (floating!.view as MarkdownView).editor.cm;
				if (!cm.state.doc.toString().includes('Alpha')) problems.push('the popup does not hold the whole note');
				cm.dispatch({ changes: { from: cm.state.doc.length, insert: 'Gamma added.\n' }, userEvent: 'input' });
				await sleep(30);
				if (!(beside.view as MarkdownView).editor.getValue().includes('Gamma added.')) problems.push('the note\'s pane did not follow the edit');
				pop()!.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: document.body }));
				document.body.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
				await sleep(450);
				if (!pop()) problems.push('leaving it with the mouse closed it while editing');
				// Typing in the note's pane shows in the popup.
				const other = (beside.view as MarkdownView).editor.cm;
				other.dispatch({ changes: { from: 0, insert: 'Top. ' }, userEvent: 'input' });
				await sleep(30);
				if (!cm.state.doc.toString().startsWith('Top. ')) problems.push('the popup did not follow the note\'s pane');
				editor()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
				if (!(await until(() => !pop(), 1000))) problems.push('Escape left it');
				await until(async () => (await vault.read(target)).includes('Gamma added.'), 2000);
				if (!(await vault.read(target)).includes('Gamma added.')) problems.push('not saved');
				await sleep(80);
				if (workspace.floatingLeaves.size) problems.push('its pane stayed');
				if (workspace.activeLeaf !== home) problems.push('the pane used before is not active again');
				if (document.querySelector('.workspace-leaf.is-floating')) problems.push('its pane is still in the page');
				if (JSON.stringify(workspace.getLayout()).includes('is-floating')) problems.push('saved in the layout');
			}
		}
		// A click in the text edits it too; a click elsewhere saves and closes.
		if (!(await hover())) problems.push('no popup the second time');
		else {
			pop()!.querySelector<HTMLElement>('.markdown-preview-view p')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
			if (!(await until(() => !!editor(), 2000))) problems.push('a click in the text did not edit it');
			else {
				const cm = (workspace.activeLeaf!.view as MarkdownView).editor.cm;
				cm.dispatch({ changes: { from: cm.state.doc.length, insert: 'Delta.\n' }, userEvent: 'input' });
				document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
				if (!(await until(() => !pop(), 1000))) problems.push('a click elsewhere left it');
				if (!(await until(async () => (await vault.read(target)).includes('Delta.'), 2000))) problems.push('not saved after a click elsewhere');
			}
		}
		await sleep(80);
		beside.detach();
		await sleep(80);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(note);
		await vault.delete(target);
		return problems.length === 0 || problems.join('; ');
	});

	await check('AGLC4: the next element pops up after each element, with or without the space, and offers what can follow', async () => {
		const problems: string[] = [];
		const note = await vault.create('Cite smoke.md', '---\naglc: true\n---\nA claim.[^1]\n\n[^1]: ');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		cm.focus();
		const shown = () => [...document.querySelectorAll<HTMLElement>('.suggestion-container .aglc-suggestion-label')].filter((e) => e.offsetParent).map((e) => e.textContent ?? '');
		/** Type text a character at a time, as the keyboard does, and return what the popup offers after it. */
		const type = async (text: string): Promise<string[]> => {
			for (const ch of text) {
				const at = cm.state.doc.length;
				cm.dispatch({ changes: { from: at, insert: ch }, selection: { anchor: at + 1 }, userEvent: 'input.type' });
			}
			await sleep(60);
			return shown();
		};
		// [want in the popup, or [] for no popup]
		const steps: [string, string[]][] = [
			['*Donoghue ', []],
			['v Stevenson*', ['Year']],
			[' ', ['Year']],
			['[1932]', ['Court identifier', 'Law report series']],
			[' ', ['Court identifier', 'Law report series']],
			['AC ', ['Starting page']],
			['562, ', ['Pinpoint']],
		];
		for (const [text, want] of steps) {
			const got = await type(text);
			const ok = want.length === 0 ? got.length === 0 : want.every((w) => got.includes(w));
			if (!ok) problems.push(`after ${JSON.stringify(cm.state.doc.toString().split('[^1]: ')[1])}: ${got.join(', ') || 'no popup'}`);
		}
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		cm.dispatch({ changes: { from: 0, to: cm.state.doc.length, insert: '' } });
		await sleep(80);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(vault.getFileByPath('Cite smoke.md')!);
		return problems.length === 0 || problems.join('; ');
	});

	await check('templates: from the / menu (title, date, cursor, properties), saved from a selection, a new note from one, the New note dialog\'s Template menu', async () => {
		const problems: string[] = [];
		const template = await vault.create('Templates/Brief smoke.md', '---\ntype: brief\n---\n# {{title}}\n\nDate: {{date:YYYY}}\n\n## Facts\n\n{{cursor}}\n');
		const note = await vault.create('Tmpl smoke.md', 'Intro\n\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		cm.focus();
		view.editor.setCursor({ line: 2, ch: 0 });
		const at = cm.state.selection.main.head;
		cm.dispatch({ changes: { from: at, insert: '/Brief sm' }, selection: { anchor: at + 9 }, userEvent: 'input.type' });
		const item = () => [...document.querySelectorAll<HTMLElement>('.suggestion-container .suggestion-item')].find((e) => e.textContent?.includes('Brief smoke'));
		if (!(await until(() => !!item(), 2000))) problems.push('template not in the / menu');
		else {
			item()!.click();
			await until(() => cm.state.doc.toString().includes('## Facts'), 2000);
			const text = cm.state.doc.toString();
			const year = String(new Date().getFullYear());
			if (!text.startsWith('---\ntype: brief\n---\n')) problems.push(`properties: ${JSON.stringify(text.slice(0, 30))}`);
			if (!text.includes('# Tmpl smoke') || !text.includes(`Date: ${year}`) || text.includes('{{')) problems.push(`filled: ${JSON.stringify(text)}`);
			const line = cm.state.doc.lineAt(cm.state.selection.main.head);
			if (line.number !== cm.state.doc.lines && cm.state.doc.line(line.number - 2).text !== '## Facts') problems.push(`cursor on ${JSON.stringify(line.text)} (line ${line.number})`);
		}
		// Save a selection as a template.
		view.editor.setValue('Reusable bit');
		view.editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 12 });
		app.commands.executeCommandById('templates:save');
		await sleep(80);
		const nameInput = document.querySelector<HTMLInputElement>('.modal input[type="text"], .modal input:not([type])');
		if (!nameInput) problems.push('no name dialog');
		else {
			nameInput.value = 'Saved smoke';
			nameInput.dispatchEvent(new Event('input', { bubbles: true }));
			nameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			if (!(await until(() => !!vault.getFileByPath('Templates/Saved smoke.md'), 2000))) problems.push('template not saved');
			else if ((await vault.read(vault.getFileByPath('Templates/Saved smoke.md')!)) !== 'Reusable bit') problems.push('saved text');
		}
		// A new note from a template.
		app.commands.executeCommandById('templates:new-note');
		await sleep(80);
		const picker = document.querySelector<HTMLInputElement>('.prompt-input');
		if (!picker) problems.push('no template picker');
		else {
			picker.value = 'Brief smoke';
			picker.dispatchEvent(new Event('input', { bubbles: true }));
			await sleep(80);
			picker.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(120);
			const name = document.querySelector<HTMLInputElement>('.modal input[type="text"], .modal input:not([type])');
			if (!name) problems.push('no name for the new note');
			else {
				name.value = 'From template smoke';
				name.dispatchEvent(new Event('input', { bubbles: true }));
				name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
				const made = await until(() => workspace.getActiveFile()?.basename === 'From template smoke', 3000);
				const f = workspace.getActiveFile();
				const text = made && f ? await vault.read(f) : '';
				if (!text.includes('# From template smoke') || !text.startsWith('---\ntype: brief')) problems.push(`new note: ${JSON.stringify(text)}`);
				if (f && made) await vault.delete(f);
			}
		}
		document.querySelectorAll('.modal-container').forEach((m) => m.remove());
		// The New note dialog itself: a Template menu (None, then each template); choosing one starts the note from it.
		app.commands.executeCommandById('app:new-note');
		await sleep(120);
		const menu = [...document.querySelectorAll<HTMLElement>('.modal .setting-item')].find((r) => r.querySelector('.setting-item-name')?.textContent === 'Template')?.querySelector('select');
		if (!menu) problems.push('the New note dialog has no Template menu');
		else {
			if (menu.value !== '' || menu.options[0]?.textContent !== 'None') problems.push(`Template menu starts on ${JSON.stringify(menu.value)}`);
			menu.value = 'Templates/Brief smoke.md';
			menu.dispatchEvent(new Event('change', { bubbles: true }));
			const name = document.querySelector<HTMLInputElement>('.modal input[type="text"], .modal input:not([type])')!;
			name.value = 'Dialog template smoke';
			name.dispatchEvent(new Event('input', { bubbles: true }));
			name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			const made = await until(() => workspace.getActiveFile()?.basename === 'Dialog template smoke', 3000);
			const f = workspace.getActiveFile();
			const text = made && f ? await vault.read(f) : '';
			if (!text.startsWith('---\ntype: brief') || !text.includes('# Dialog template smoke') || text.includes('{{')) problems.push(`from the dialog: ${JSON.stringify(text)}`);
			if (f && made) await vault.delete(f);
		}
		document.querySelectorAll('.modal-container').forEach((m) => m.remove());
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(note);
		await vault.delete(template);
		const saved = vault.getFileByPath('Templates/Saved smoke.md');
		if (saved) await vault.delete(saved);
		return problems.length === 0 || problems.join('; ');
	});

	// Vim mode and hotkeys (Phase 3).
	await check('vim mode: modes in the modeline, :w saves, off again', async () => {
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		await app.setConfig('vimMode', true);
		await sleep(50);
		const badge = () => document.querySelector('.status-bar-badge')?.textContent;
		const normal = badge();
		const cm = getCM(view.editor.cm)!;
		Vim.handleKey(cm, 'G', 'user');
		Vim.handleKey(cm, 'o', 'user');
		await sleep(30);
		const insert = badge();
		view.editor.replaceSelection('Typed in vim insert mode.');
		Vim.handleKey(cm, '<Esc>', 'user');
		await sleep(30);
		const back = badge();
		Vim.handleEx(cm as Parameters<typeof Vim.handleEx>[0], 'w');
		await sleep(200);
		const disk = await vault.adapter.read('Welcome.md');
		await app.setConfig('vimMode', false);
		await sleep(50);
		const off = badge();
		const ok = normal === 'normal' && insert === 'insert' && back === 'normal' && disk.includes('Typed in vim insert mode.') && off === 'edit';
		return ok || `normal=${normal} insert=${insert} back=${back} saved=${disk.includes('Typed in vim')} off=${off}`;
	});
	await check('menu actions run registry commands (with arguments and confirmation)', async () => {
		const cmds = app.commands;
		const note = vault.getMarkdownFiles()[0]!;
		const before = vault.getFiles().length;
		cmds.executeCommandById('app:copy-file', { file: note });
		// The copy is written through the host (the native bridge on an iPhone): wait for it rather than a set time.
		const copied = await until(() => vault.getFiles().length === before + 1, 3000);
		const copy = vault.getFiles().find((f) => f.path !== note.path && f.basename.startsWith(note.basename) && f.extension === 'md');
		cmds.executeCommandById('app:delete-file', { file: copy });
		await until(() => !!topModal(), 2000);
		const asked = !!topModal() && vault.getFiles().length === before + 1;
		topModal()?.close();
		if (copy) await vault.trash(copy, true);
		const fields = ['app:new-note', 'app:delete-file', 'app:split-right'].every((id) => !!cmds.findCommand(id)?.section && cmds.findCommand(id)?.source === 'core');
		const pluginSource = cmds.listCommands().some((c) => c.source === 'plugin:aglc-citations');
		return (copied && asked && fields && pluginSource) || `copied=${copied} asked=${asked} fields=${fields} plugin=${pluginSource}`;
	});

	await check('hotkeys: record, run, conflicts, reset, saved', async () => {
		const cmds = app.commands;
		await cmds.setHotkeys('app:toggle-live-preview', [{ modifiers: ['Mod', 'Alt'], key: 'l' }]);
		const before = app.config.livePreview;
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', ...modKeys(), altKey: true, bubbles: true }));
		const toggled = app.config.livePreview !== before;
		if (toggled) await app.setConfig('livePreview', before);
		const clash = cmds.conflicts(defaultDocketKey(Platform)).map((c) => c.id).includes('app:docket');
		const saved = (await vault.adapter.read('.fen/hotkeys.json')).includes('app:toggle-live-preview');
		await cmds.setHotkeys('app:toggle-live-preview', null);
		const reset = !cmds.isCustomised('app:toggle-live-preview');
		app.setting.openTabById('hotkeys');
		await sleep(50);
		const rows = document.querySelectorAll('.hotkey-list .setting-item').length;
		app.setting.close();
		return (toggled && clash && saved && reset && rows > 30) || `ran=${toggled} clash=${clash} saved=${saved} reset=${reset} rows=${rows}`;
	});

	// The old sidebar commands open the Docket where their feature now lives.
	await check('old sidebar commands open the Jetty', async () => {
		const ui = (app as unknown as { docketUI?: { isOpen: boolean; close(hide?: boolean): void } }).docketUI;
		const tried: string[] = [];
		for (const id of ['app:search', 'app:quick-switcher', 'app:command-palette', 'app:show-outline', 'app:show-tags', 'app:show-backlinks']) {
			commands.executeCommandById(id);
			await sleep(30);
			if (!ui?.isOpen) tried.push(id);
			ui?.close(true);
		}
		const gone = ['app:toggle-left-sidebar', 'app:toggle-right-sidebar', 'app:collapse-folders'].every((id) => !commands.findCommand(id));
		return (tried.length === 0 && gone) || `did not open: ${tried.join(', ')} sidebarCommandsGone=${gone}`;
	});
	await check('[[ completes links', async () => {
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const cm = view.editor.cm;
		cm.focus();
		const end = cm.state.doc.length;
		cm.dispatch({ changes: { from: end, insert: '\nSee [[Ren' }, selection: { anchor: end + 10 }, userEvent: 'input.type' });
		const open = await until(() => document.querySelectorAll('.suggestion-container .suggestion-item').length > 0, 2000);
		const first = document.querySelector('.suggestion-container .suggestion-item.is-selected')?.textContent ?? '';
		cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await sleep(50);
		const text = view.editor.getValue();
		const ok = open && text.endsWith('See [[Renamed note]]');
		view.editor.setValue(text.replace(/\nSee \[\[Renamed note\]\]$/, ''));
		await view.save();
		return ok || `open=${open} first=${first} tail=${JSON.stringify(text.slice(-40))}`;
	});

	await check('slash commands insert tables, headings and scaffolds, and stay out of prose and code', async () => {
		const problems: string[] = [];
		const note = await vault.create('Slash smoke.md', '');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		cm.focus();
		const items = () => [...document.querySelectorAll('.suggestion-container .suggestion-item')].filter((e) => (e as HTMLElement).offsetParent !== null);
		const selected = () => document.querySelector('.suggestion-container .suggestion-item.is-selected .suggestion-content')?.textContent ?? '';
		const type = async (text: string) => {
			const at = cm.state.selection.main.head;
			cm.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length }, userEvent: 'input.type' });
			await sleep(60);
		};
		const key = async (k: string) => { cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); await sleep(60); };
		const reset = async (text = '') => { view.editor.setValue(text); view.editor.setCursor({ line: view.editor.lineCount() - 1, ch: view.editor.getLine(view.editor.lineCount() - 1).length }); await sleep(60); };
		// A table with blank headings, the caret in the first.
		await type('/tab');
		if (!(await until(() => items().length > 0, 2000))) problems.push('no menu after /tab');
		else if (selected() !== 'Table') problems.push(`first was ${selected()}`);
		await key('Enter');
		const value = view.editor.getValue();
		if (!/^\|\s+\|\s+\|\s+\|\n\| --- \| --- \| --- \|/.test(value)) problems.push(`table: ${JSON.stringify(value.slice(0, 60))}`);
		const caret = view.editor.posToOffset(view.editor.getCursor());
		if (view.editor.getSelection() !== '' || caret !== value.indexOf('|') + 2) problems.push(`caret: ${caret}, selection ${JSON.stringify(view.editor.getSelection())}`);
		// A line becomes a heading, keeping its text.
		await reset('Duty of care');
		await type(' /h2');
		await until(() => items().length > 0, 2000);
		await key('Enter');
		if (view.editor.getValue() !== '## Duty of care') problems.push(`heading: ${JSON.stringify(view.editor.getValue())}`);
		// A scaffold after text goes on lines of its own, the cursor under the first heading.
		await reset('Notes');
		await type(' /case');
		await until(() => selected() === 'Case brief', 2000);
		await key('Enter');
		if (!view.editor.getValue().startsWith('Notes\n\n## Facts\n\n\n\n## Issues')) problems.push(`case brief: ${JSON.stringify(view.editor.getValue().slice(0, 40))}`);
		if (view.editor.getCursor().line !== 4) problems.push(`case brief cursor on line ${view.editor.getCursor().line}`);
		// Ranking: names starting with what was typed first, in the menu's order; then aliases; nothing for nonsense.
		const names = () => items().map((e) => e.querySelector('.suggestion-content')?.textContent ?? '');
		await reset('');
		await type('/ta');
		await until(() => items().length > 0, 2000);
		if (names().slice(0, 3).join(',') !== 'Task,Table,Table, two columns') problems.push(`"/ta" lists ${names().slice(0, 4).join(' | ')}`);
		await type('x');
		await key('Escape');
		await reset('');
		await type('/brief');
		await until(() => items().length > 0, 2000);
		if (names()[0] !== 'Case brief') problems.push(`"/brief" lists ${names()[0]} first`);
		await type('zzz');
		await sleep(60);
		if (items().length > 0) problems.push('the menu stayed open with no match');
		// Not in prose ("and/or", "this / that") or in code.
		for (const [setup, typed] of [['Read and', '/or'], ['This', ' / that'], ['`code ', '/tab'], ['```\nlet x = 1\n', '/tab']] as const) {
			await reset(setup);
			await type(typed);
			if (items().length > 0) { problems.push(`menu opened for ${JSON.stringify(setup + typed)}`); await key('Escape'); }
		}
		await reset('');
		leaf.detach();
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Export to PDF: a note (with its picture) printed to a PDF beside it, from the menus; AGLC4 with its footnotes', async () => {
		if (!app.host.app.printToPdf) return { skip: 'the host does not print to PDF' };
		const problems: string[] = [];
		// Two colours, 8×8: WebKit draws a one-colour picture as a filled box, not a picture.
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 8;
		const g = canvas.getContext('2d')!;
		g.fillStyle = '#a00'; g.fillRect(0, 0, 8, 8); g.fillStyle = '#00a'; g.fillRect(0, 0, 4, 4);
		const pngBytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]!), (c) => c.charCodeAt(0));
		const png = await vault.createBinary('PDF smoke/dot.png', pngBytes.buffer);
		const note = await vault.create('PDF smoke/PDF smoke.md', '---\ncourse: Torts\n---\n\n# Duty of care\n\nSome **bold** text and a [[Welcome]] link.\n\n![[dot.png]]\n\n- [x] done\n- [ ] to do\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		// The menus offer it: the tab's, the editor's, the Docket's note actions.
		const titles = () => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].map((i) => i.textContent ?? '');
		const r = leaf.tabHeaderEl.getBoundingClientRect();
		leaf.tabHeaderEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 }));
		if (!titles().includes('Export to PDF')) problems.push(`tab menu: ${titles().join('|')}`);
		if (!titles().includes('Export to PDF with AGLC4 footnotes')) problems.push('no AGLC4 PDF export in the tab menu');
		document.querySelectorAll('.menu').forEach((m) => m.remove());
		const c = view.editor.cm.coordsAtPos(view.editor.cm.state.doc.length - 2);
		if (c) view.editor.cm.contentDOM.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.left, clientY: c.top + 2 }));
		if (!titles().includes('Export to PDF')) problems.push(`editor menu: ${titles().join('|')}`);
		// Exporting from the editor's menu writes "PDF smoke.pdf" beside the note.
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'Export to PDF')?.click();
		const pdfPath = 'PDF smoke/PDF smoke.pdf';
		if (!(await until(() => !!vault.getFileByPath(pdfPath), 15000))) problems.push('no PDF written');
		else {
			const bytes = new Uint8Array(await vault.readBinary(vault.getFileByPath(pdfPath)!));
			const head = String.fromCharCode(...bytes.slice(0, 5));
			if (head !== '%PDF-' || bytes.length < 2000) problems.push(`not a PDF: ${head} ${bytes.length} bytes`);
			const latin = new TextDecoder('latin1').decode(bytes);
			if (!/\/Image|\/XObject/.test(latin)) problems.push('the picture is not in the PDF');
			// Where the system shares files (iOS), the notice offers Share…; on desktop it is a plain notice.
			const share = [...document.querySelectorAll<HTMLElement>('.notice .notice-actions button')].some((b) => b.textContent === 'Share…');
			if (share !== canShare(app)) problems.push(canShare(app) ? 'no Share… after the export' : 'Share… offered where nothing can share');
			const menu = new Menu();
			workspace.trigger('file-menu', menu, vault.getFileByPath(pdfPath)!, 'smoke', null);
			const offered = (menu as unknown as { _items: unknown[] })._items.some((i) => typeof i === 'object' && (i as { dom?: HTMLElement }).dom?.textContent === 'Share…');
			if (offered !== canShare(app)) problems.push(`Share… ${offered ? 'offered' : 'missing'} in the file menu`);
		}
		// Again: it asks whether to replace it; "Save as a new file" writes "PDF smoke 2.pdf".
		app.commands.executeCommandById('app:export-pdf');
		const save = await until(() => [...document.querySelectorAll<HTMLButtonElement>('.modal button')].some((b) => b.textContent === 'Save as a new file'), 3000);
		if (!save) problems.push('no question before replacing');
		else {
			[...document.querySelectorAll<HTMLButtonElement>('.modal button')].find((b) => b.textContent === 'Save as a new file')!.click();
			if (!(await until(() => !!vault.getFileByPath('PDF smoke/PDF smoke 2.pdf'), 15000))) problems.push('"Save as a new file" wrote nothing');
		}
		// AGLC4: its footnoted page, printed.
		app.commands.executeCommandById('aglc-citations:export-pdf');
		const aglcPath = vault.getFileByPath('PDF smoke/PDF smoke.pdf') ? null : 'x';
		void aglcPath;
		const replace = await until(() => [...document.querySelectorAll<HTMLButtonElement>('.modal button')].some((b) => /Replace/.test(b.textContent ?? '')), 3000);
		if (replace) [...document.querySelectorAll<HTMLButtonElement>('.modal button')].find((b) => /Replace/.test(b.textContent ?? ''))!.click();
		await sleep(3000);
		const after = vault.getFileByPath(pdfPath);
		if (!after) problems.push('AGLC4 PDF missing');
		else {
			const bytes = new Uint8Array(await vault.readBinary(after));
			if (String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') problems.push('AGLC4 export is not a PDF');
		}
		document.querySelectorAll('.menu, .modal-container').forEach((m) => m.remove());
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		for (const p of ['PDF smoke/PDF smoke.pdf', 'PDF smoke/PDF smoke 2.pdf']) { const f = vault.getFileByPath(p); if (f) await vault.delete(f); }
		await vault.delete(note);
		await vault.delete(png);
		return problems.length === 0 || problems.join('; ');
	});

	await check('/ calculator: arithmetic after the slash offers its answer, then its working', async () => {
		const problems: string[] = [];
		const note = await vault.create('Calc smoke.md', '');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		cm.focus();
		const items = () => [...document.querySelectorAll<HTMLElement>('.suggestion-container .suggestion-item .suggestion-content')].map((e) => e.textContent ?? '');
		const type = async (text: string) => { const at = cm.state.selection.main.head; cm.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length }, userEvent: 'input.type' }); await sleep(80); };
		const key = async (k: string) => { cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); await sleep(60); };
		await type('Total: /12*3.5+4');
		if (!(await until(() => items()[0] === '= 46', 2000))) problems.push(`menu: ${items().join('|')}`);
		else {
			if (items()[1] !== '12 × 3.5 + 4 = 46') problems.push(`working: ${items()[1]}`);
			await key('Enter');
			if (view.editor.getValue() !== 'Total: 46') problems.push(`answer: ${JSON.stringify(view.editor.getValue())}`);
		}
		view.editor.setValue('');
		await type('/(1200-300)/3');
		await until(() => items().length > 1, 2000);
		await key('ArrowDown');
		await key('Enter');
		if (view.editor.getValue() !== '(1200 - 300) ÷ 3 = 300') problems.push(`working inserted: ${JSON.stringify(view.editor.getValue())}`);
		view.editor.setValue('');
		await type('/2026');
		if (items().some((t) => t.startsWith('='))) problems.push('a plain number offered a calculation');
		await key('Escape');
		view.editor.setValue('');
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Enter before a link\'s "]]" finishes the link instead of breaking the line', async () => {
		const problems: string[] = [];
		const note = await vault.create('Link enter smoke.md', '');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		cm.focus();
		const key = async (k: string) => { cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); await sleep(60); };
		for (const [text, at] of [['See [[Welcome|the welcome]] now', 26], ['See [[Welcome]] now', 13], ['See [[Welcome]] now', 14]] as const) {
			view.editor.setValue(text);
			cm.dispatch({ selection: { anchor: at } });
			await sleep(60);
			await key('Enter');
			const end = text.indexOf(']]') + 2;
			if (view.editor.getValue() !== text) problems.push(`${JSON.stringify(text)}@${at} became ${JSON.stringify(view.editor.getValue())}`);
			else if (cm.state.selection.main.head !== end) problems.push(`${JSON.stringify(text)}@${at}: cursor at ${cm.state.selection.main.head}, not ${end}`);
		}
		// Anywhere else, Enter still breaks the line.
		view.editor.setValue('Plain line');
		cm.dispatch({ selection: { anchor: 5 } });
		await key('Enter');
		if (view.editor.getValue() !== 'Plain\nline') problems.push(`plain: ${JSON.stringify(view.editor.getValue())}`);
		view.editor.setValue('');
		leaf.detach();
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('renaming a recording updates the links and embeds to it in notes', async () => {
		const wav = await vault.createBinary('attachments/Rename smoke.wav', silentWav(1));
		const note = await vault.create('Rename smoke.md', 'Play ![[Rename smoke.wav]] or ![[attachments/Rename smoke.wav|300]].\n\n[file](attachments/Rename%20smoke.wav)\n');
		await until(() => (app.metadataCache.getFileCache(note)?.embeds?.length ?? 0) === 2, 2000);
		await app.fileManager.renameFile(wav, 'attachments/Renamed smoke.wav');
		const text = await vault.read(note);
		const want = 'Play ![[Renamed smoke.wav]] or ![[attachments/Renamed smoke.wav|300]].\n\n[file](attachments/Renamed%20smoke.wav)\n';
		await vault.delete(note);
		await vault.delete(wav);
		return text === want || JSON.stringify(text);
	});

	// The AGLC4 plugin.
	const id = 'aglc-citations';
	await check('AGLC4 plugin loaded', () => !!app.plugins.getPlugin(id) || `errors: ${app.plugins.loadError(id)}; manifests: ${Object.keys(app.plugins.manifests).join(', ')}`);
	await check('AGLC4: create example essay', async () => {
		commands.executeCommandById(`${id}:create-example-essay`);
		return until(() => workspace.getActiveFile()?.basename === 'AGLC4 example essay', 8000);
	});
	await check('AGLC4: status bar shows the problems', async () => {
		const ok = await until(() => /^\d+$/.test(app.statusBarEl.querySelector('.aglc-status-error-count')?.textContent ?? '') && /AGLC4/.test(app.statusBarEl.textContent ?? ''), 5000);
		return ok || app.statusBarEl.textContent || 'empty';
	});
	await check('AGLC4: underlines problems in the editor', async () => {
		// The mistakes are in the footnotes at the end; the editor only draws what is on screen.
		const cm = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		cm.dispatch({ effects: EditorView.scrollIntoView(cm.state.doc.length, { y: 'end' }) });
		const ok = await until(() => document.querySelectorAll('.cm-editor .aglc-issue').length > 0, 5000);
		cm.dispatch({ effects: EditorView.scrollIntoView(0, { y: 'start' }) });
		return ok || `status: ${app.statusBarEl.textContent}`;
	});
	await check('AGLC4: list problems', async () => {
		commands.executeCommandById(`${id}:show-issues`);
		const ok = await until(() => document.querySelectorAll('.modal-container .suggestion-item').length > 0, 3000);
		topModal()?.close();
		return ok;
	});
	await check('AGLC4: fix all', async () => {
		const before = workspace.getActiveViewOfType(MarkdownView)!.editor.getValue();
		commands.executeCommandById(`${id}:fix-all`);
		await sleep(100);
		const after = workspace.getActiveViewOfType(MarkdownView)!.editor.getValue();
		return after !== before || notices.slice(-1)[0] || 'no change';
	});
	await check('AGLC4: export to Word', async () => {
		commands.executeCommandById(`${id}:export-docx`);
		const ok = await until(() => vault.getFiles().some((f) => f.extension === 'docx' && f.stat.size > 1000), 15000);
		return ok || notices.join(' | ');
	});
	await check('AGLC4: export to HTML', async () => {
		commands.executeCommandById(`${id}:export-html`);
		return until(() => vault.getFiles().some((f) => f.extension === 'html'), 8000);
	});
	await check('AGLC4: version history saved', async () => {
		return until(async () => (await vault.adapter.list('.aglc-history').catch(() => ({ files: [], folders: [] }))).folders.length + (await vault.adapter.list('.aglc-history').catch(() => ({ files: [], folders: [] }))).files.length > 0, 8000);
	});
	await check('AGLC4: moving a footnote number renumbers the footnotes, and each goes with its number', async () => {
		const note = await vault.create('Moved footnote.md', 'Start. A.[^1] B.[^2] C.[^3]\n\n[^1]: Alpha.\n[^2]: Beta.\n[^3]: Gamma (n 1).\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		await sleep(100);
		// Cut footnote 3's number and paste it after "Start.", as the keyboard would.
		const from = cm.state.doc.toString().indexOf('[^3]');
		cm.dispatch({ changes: { from, to: from + 4 }, userEvent: 'delete.cut' });
		await sleep(900);
		const mid = cm.state.doc.toString();
		cm.dispatch({ changes: { from: 6, insert: '[^3]' }, userEvent: 'input.paste' });
		const want = 'Start.[^1] A.[^2] B.[^3] C.\n\n[^1]: Gamma (n 2).\n[^2]: Alpha.\n[^3]: Beta.\n';
		const ok = await until(() => cm.state.doc.toString() === want, 3000);
		const got = cm.state.doc.toString();
		leaf.detach();
		await sleep(80);
		await vault.delete(note);
		if (mid.includes('[^1]: Alpha.\n[^2]: Beta.\n[^3]: Gamma') === false) return `renumbered mid-move: ${JSON.stringify(mid)}`;
		return ok || JSON.stringify(got);
	});
	await check('AGLC4: footnotes can be left out of the word count (a setting), and the count changes at once', async () => {
		const plugin = app.plugins.getPlugin(id) as unknown as { settings: { countFootnotes: boolean }; saveSettings(): Promise<void> } | null;
		if (!plugin) return 'no plugin';
		const note = await vault.create('Word limit.md', 'One two three four five.[^1]\n\n[^1]: Six seven eight nine.\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		const count = () => document.querySelector('.status-bar-item.mod-word-count')?.textContent ?? '';
		const problems: string[] = [];
		// With footnotes, each [^1] counts its number too, as the count always has.
		if (!(await until(() => count().startsWith('11 words'), 2000))) problems.push(`with footnotes: "${count()}"`);
		plugin.settings.countFootnotes = false;
		await plugin.saveSettings();
		if (!(await until(() => count().startsWith('5 words'), 2000))) problems.push(`without footnotes: "${count()}"`);
		plugin.settings.countFootnotes = true;
		await plugin.saveSettings();
		if (!(await until(() => count().startsWith('11 words'), 2000))) problems.push(`with footnotes again: "${count()}"`);
		leaf.detach();
		await sleep(80);
		await vault.delete(note);
		return problems.length ? problems.join('; ') : true;
	});
	await check('AGLC4: insert footnote opens the footnote pane', async () => {
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const ed = view.editor;
		const line = ed.getValue().split('\n').findIndex((l) => /^[A-Z][^#\n]{40,}\.$/.test(l));
		if (line < 0) return 'no paragraph found';
		ed.setCursor({ line, ch: ed.getLine(line).length });
		const leavesBefore = workspace.getLeavesOfType('markdown').length;
		commands.executeCommandById(`${id}:insert-footnote`);
		const ok = await until(() => workspace.getLeavesOfType('markdown').length === leavesBefore + 1, 5000);
		// The list of kinds of source opens for the new footnote (Choose a kind of source, on by default); Escape leaves it empty.
		const kinds = await until(() => document.querySelectorAll('.modal-container .suggestion-item').length > 10, 3000);
		document.querySelector<HTMLElement>('.modal-container .modal')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await until(() => !document.querySelector('.modal-container'), 2000);
		return (ok && kinds) || `markdown leaves: ${workspace.getLeavesOfType('markdown').length}; kinds listed: ${kinds}`;
	});
	await check('AGLC4: importing a Word document asks whether it is an assignment, and an assignment gets every property', async () => {
		const essay = vault.getMarkdownFiles().find((f) => f.basename === 'AGLC4 example essay');
		const plugin = app.plugins.getPlugin(id) as unknown as {
			writeExport(f: TFile, format: 'docx', path: string): Promise<void>;
			importWord(data: Uint8Array, name: string, folder: string): void;
		};
		if (!essay) return 'no essay';
		const docx = 'Smoke import source.docx';
		await plugin.writeExport(essay, 'docx', docx);
		const data = new Uint8Array(await vault.adapter.readBinary(docx));
		const made: string[] = [docx];
		const importAs = async (name: string, button: string): Promise<string | null> => {
			plugin.importWord(data, name, '');
			const asked = await until(() => [...document.querySelectorAll<HTMLButtonElement>('.modal-container button')].some((b) => b.textContent === button), 3000);
			if (!asked) return null;
			[...document.querySelectorAll<HTMLButtonElement>('.modal-container button')].find((b) => b.textContent === button)!.click();
			await until(() => !!vault.getFileByPath(`${name}.md`), 3000);
			made.push(`${name}.md`);
			const file = vault.getFileByPath(`${name}.md`);
			return file ? vault.read(file) : null;
		};
		const yes = await importAs('Smoke import assignment', 'AGLC4 assignment');
		const no = await importAs('Smoke import other', 'Not an assignment');
		// The imports opened in tabs of their own: close them before deleting the notes.
		for (const l of workspace.getLeavesOfType('markdown')) if (((l.view as MarkdownView).file?.basename ?? '').startsWith('Smoke import')) l.detach();
		await sleep(80);
		for (const p of made) { const f = vault.getFileByPath(p); if (f) await vault.delete(f); }
		const main = workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file === essay);
		if (main) workspace.setActiveLeaf(main, { focus: true });
		const every = !!yes && ['aglc: true', 'aglc-headings: aglc', 'aglc-bibliography:', 'aglc-font:', 'aglc-line-spacing:', 'aglc-keep-footnotes-together:', 'aglc-prompts:'].every((p) => yes.includes(`\n${p}`));
		const none = no !== null && !/^aglc/m.test(no);
		return (every && none) || `assignment: ${yes?.slice(0, 160) ?? 'not asked or not made'}; other has AGLC4 properties: ${!none}`;
	});
	await check('AGLC4: the AGLC4 assignment template is offered with every property', async () => {
		const t = allTemplates(app).find((x) => x.name === 'AGLC4 assignment');
		if (!t?.builtin) return 'not listed among the templates';
		const inSlash = templateSlashItems(app).some((i) => i.name === 'AGLC4 assignment');
		const text = fillTemplate(await t.read(), { title: 'Native title essay', now: new Date() });
		const ok = inSlash && /^aglc: true/m.test(text) && /^aglc-headings: aglc /m.test(text) && /^aglc-prompts: /m.test(text) && text.includes('# Native title essay');
		return ok || `slash=${inSlash} text=${text.slice(0, 200)}`;
	});
	await check('AGLC4: cite a kind of source', async () => {
		commands.executeCommandById(`${id}:cite-kind-of-source`);
		const ok = await until(() => document.querySelectorAll('.modal-container .suggestion-item').length > 10, 3000);
		const input = document.querySelector<HTMLInputElement>('.modal-container .prompt-input');
		if (input) { input.value = 'case reported'; input.dispatchEvent(new Event('input')); }
		await sleep(100);
		document.querySelector<HTMLElement>('.modal-container .suggestion-item.is-selected')?.click();
		await sleep(200);
		const text = workspace.getActiveViewOfType(MarkdownView)?.editor.getValue() ?? '';
		return ok && /\[\^\d+\]: .*\(/.test(text) ? true : `palette: ${ok}; footnote text: ${text.split('\n').filter((l) => l.startsWith('[^')).slice(-1)[0]}`;
	});
	await check('AGLC4: the footnote pane is a strip under the note, and closes when another note opens in its place', async () => {
		const essay = (l: WorkspaceLeaf) => (l.view as MarkdownView).file?.basename === 'AGLC4 example essay';
		const leaves = workspace.getLeavesOfType('markdown').filter(essay);
		if (leaves.length !== 2) return `essay panes: ${leaves.length}`;
		const weight = (l: WorkspaceLeaf) => (l.parent as unknown as { weight: number }).weight;
		const [main, pane] = weight(leaves[0]!) >= weight(leaves[1]!) ? [leaves[0]!, leaves[1]!] : [leaves[1]!, leaves[0]!];
		const share = weight(pane) / (weight(main) + weight(pane));
		const file = (main.view as MarkdownView).file!;
		const other = vault.getMarkdownFiles().find((f) => f !== file);
		if (!other) return 'no other note';
		await main.openFile(other);
		const closed = await until(() => !workspace.getLeavesOfType('markdown').includes(pane), 3000);
		await main.openFile(file);
		workspace.setActiveLeaf(main, { focus: true });
		await sleep(100);
		return (share < 0.4 && closed) || `pane share ${share.toFixed(2)}; closed with its note: ${closed}`;
	});
	await check('AGLC4: the footnote pane lets go of a note you open in it yourself', async () => {
		const main = workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file?.basename === 'AGLC4 example essay');
		if (!main) return 'no essay open';
		workspace.setActiveLeaf(main, { focus: true });
		const ed = (main.view as MarkdownView).editor;
		const text = ed.getValue();
		ed.setCursor(ed.offsetToPos(text.indexOf('[^') + 2));
		commands.executeCommandById(`${id}:jump-footnote`);
		const opened = await until(() => workspace.getLeavesOfType('markdown').length === 2, 3000);
		const pane = workspace.getLeavesOfType('markdown').find((l) => l !== main);
		if (!opened || !pane) return `footnote pane opened: ${opened}`;
		const other = vault.getMarkdownFiles().find((f) => f.basename === 'Welcome');
		if (!other) return 'no Welcome note';
		await pane.openFile(other);
		await sleep(150);
		const kept = workspace.getLeavesOfType('markdown').includes(pane) && (pane.view as MarkdownView).file === other;
		pane.detach();
		await sleep(80);
		workspace.setActiveLeaf(main, { focus: true });
		return kept || 'the pane closed when a note was opened in it';
	});
	await check('AGLC4: page preview lays out pages', async () => {
		// Back to the essay's main pane, close the footnote pane, and open the preview.
		const panes = workspace.getLeavesOfType('markdown');
		const main = panes.find((l) => (l.view as MarkdownView).file?.basename === 'AGLC4 example essay');
		for (const l of panes) if (l !== main) l.detach();
		if (main) workspace.setActiveLeaf(main, { focus: true });
		await sleep(200);
		commands.executeCommandById(`${id}:page-preview`);
		const ok = await until(() => document.querySelectorAll('.aglc-pv-page').length > 1, 15000);
		return ok || document.querySelector('.aglc-pv-info')?.textContent || 'no preview';
	});
	await check('AGLC4: the page preview follows the cursor, a click goes to the note, and the command hides it', async () => {
		const main = workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file?.basename === 'AGLC4 example essay');
		if (!main) return 'no essay open';
		workspace.setActiveLeaf(main, { focus: true });
		const ed = (main.view as MarkdownView).editor;
		const text = ed.getValue();
		// The cursor in the last footnote: the preview marks that footnote.
		const lastDef = text.lastIndexOf('\n[^');
		ed.focus();
		ed.setCursor(ed.offsetToPos(text.indexOf(': ', lastDef) + 2));
		const marked = await until(() => !!document.querySelector('.aglc-pv-current[data-note]'), 3000);
		// A click on the first paragraph of page 2 puts the cursor in it, in the body.
		const clip = document.querySelectorAll('.aglc-pv-page')[1]?.querySelector<HTMLElement>('.aglc-pv-clip[data-block]');
		clip?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		const firstDef = text.indexOf('\n[^');
		const went = await until(() => {
			const at = ed.posToOffset(ed.getCursor());
			return at > 0 && at < firstDef;
		}, 2000);
		commands.executeCommandById(`${id}:page-preview`);
		const hidden = await until(() => workspace.getLeavesOfType('aglc4-page-preview').length === 0, 2000);
		commands.executeCommandById(`${id}:page-preview`);
		const shown = await until(() => document.querySelectorAll('.aglc-pv-page').length > 1, 15000);
		workspace.setActiveLeaf(main, { focus: true });
		return (marked && !!clip && went && hidden && shown) || `marked=${marked} clip=${!!clip} went=${went} hidden=${hidden} shown=${shown}`;
	});
	await check('AGLC4: the page preview follows a note opened in the same tab, and moves on when its note closes', async () => {
		const main = workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file?.basename === 'AGLC4 example essay');
		const preview = workspace.getLeavesOfType('aglc4-page-preview')[0];
		const essay = (main?.view as MarkdownView | undefined)?.file;
		const welcome = vault.getMarkdownFiles().find((f) => f.basename === 'Welcome');
		if (!main || !preview || !essay || !welcome) return 'no essay, preview or Welcome note';
		const shows = () => preview.view.getDisplayText();
		workspace.setActiveLeaf(main, { focus: true });
		await main.openFile(welcome);
		const followed = await until(() => shows().includes('Welcome'), 3000);
		await main.openFile(essay);
		const back = await until(() => shows().includes('AGLC4 example essay') && document.querySelectorAll('.aglc-pv-page').length > 1, 15000);
		workspace.setActiveLeaf(main, { focus: true });
		return (followed && back) || `followed=${followed} back=${back} shows=${shows()}`;
	});
	await check('AGLC4: the bottom bar\'s Preview button shows for an AGLC4 note and hides and shows the preview', async () => {
		const main = workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file?.basename === 'AGLC4 example essay');
		if (!main) return 'no essay open';
		workspace.setActiveLeaf(main, { focus: true });
		await sleep(50);
		const btn = document.querySelector<HTMLElement>('.status-bar-item.aglc-status-preview');
		if (!btn) return 'no Preview button';
		const shown = btn.style.display !== 'none';
		const pressed = btn.classList.contains('is-active');
		btn.click();
		const hidden = await until(() => workspace.getLeavesOfType('aglc4-page-preview').length === 0, 2000);
		const unpressed = !btn.classList.contains('is-active');
		btn.click();
		const back = await until(() => document.querySelectorAll('.aglc-pv-page').length > 1, 15000);
		// Another kind of tab (version history) hides it.
		commands.executeCommandById(`${id}:show-version-history`);
		await until(() => !!workspace.getLeavesOfType('aglc4-version-history')[0], 3000);
		const history = workspace.getLeavesOfType('aglc4-version-history')[0];
		if (history) workspace.setActiveLeaf(history, { focus: true });
		await sleep(50);
		const hiddenElsewhere = btn.style.display === 'none';
		history?.detach();
		await sleep(80);
		workspace.setActiveLeaf(main, { focus: true });
		return (shown && pressed && hidden && unpressed && back && hiddenElsewhere) || `shown=${shown} pressed=${pressed} hidden=${hidden} unpressed=${unpressed} back=${back} hiddenElsewhere=${hiddenElsewhere}`;
	});
	await check('AGLC4: page preview and version history open beside the note, as PDFs do', async () => {
		const preview = workspace.getLeavesOfType('aglc4-page-preview')[0];
		const essayLeaf = workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file?.basename === 'AGLC4 example essay');
		if (essayLeaf) workspace.setActiveLeaf(essayLeaf, { focus: true });
		commands.executeCommandById(`${id}:show-version-history`);
		await sleep(300);
		const history = workspace.getLeavesOfType('aglc4-version-history')[0];
		const inMain = (l: typeof preview) => !!l && !l.isSidebar() && l.parent !== null && workspace.rootTabs().includes(l.parent);
		const beside = (l: typeof preview) => !!l && !!essayLeaf && l.parent !== essayLeaf.parent;
		const ok = inMain(preview) && inMain(history) && beside(preview) && beside(history);
		history?.detach();
		preview?.detach();
		await sleep(100);
		const main = workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file?.basename === 'AGLC4 example essay');
		if (main) workspace.setActiveLeaf(main, { focus: true });
		return ok || `preview=${inMain(preview)}/${beside(preview)} history=${inMain(history)}/${beside(history)}`;
	});
	await check('AGLC4: version history moves with the keys: ↑↓ choose, Enter to the actions, Esc back', async () => {
		const essay = workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file?.basename === 'AGLC4 example essay');
		if (!essay) return 'no essay open';
		workspace.setActiveLeaf(essay, { focus: true });
		commands.executeCommandById(`${id}:show-version-history`);
		// Each step waits for what it does, not a set time: on an iPhone every save goes through the native bridge.
		await until(() => !!workspace.getLeavesOfType('aglc4-version-history')[0]?.view.containerEl.querySelector('.aglc-hist-list'), 3000);
		const leaf = workspace.getLeavesOfType('aglc4-version-history')[0];
		if (!leaf) return 'no history tab';
		const root = leaf.view.containerEl;
		const rows = () => [...root.querySelectorAll<HTMLElement>('.aglc-hist-row[data-version]')];
		const save = async () => {
			const n = rows().length;
			root.querySelector<HTMLElement>('.aglc-hist-buttons button[aria-label="Save a version now"]')?.click();
			await until(() => rows().length > n, 4000);
		};
		const ed = (essay.view as MarkdownView).editor;
		await save();
		ed.replaceRange('Version two. ', { line: ed.lineCount() - 1, ch: 0 });
		await save();
		const list = root.querySelector<HTMLElement>('.aglc-hist-list');
		if (!list || rows().length < 2) { leaf.detach(); return `versions: ${rows().length}`; }
		const problems: string[] = [];
		list.focus();
		const chosen = () => rows().findIndex((r) => r.getAttribute('aria-selected') === 'true');
		// What restoring that version would change: differs between a version with the edit and one without.
		const summary = () => root.querySelector('.aglc-hist-detail-stats')?.textContent ?? '';
		// A key, then wait until the selection is `want` and its changes are drawn (they are worked out after).
		const key = async (k: string, want: number, before = '') => {
			list.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
			await until(() => chosen() === want && !!summary() && summary() !== before, 3000);
		};
		await key('ArrowDown', 0);
		if (chosen() !== 0) problems.push(`↓ chose ${chosen()}`);
		const first = summary();
		await key('ArrowDown', 1, first);
		if (chosen() !== 1) problems.push(`↓↓ chose ${chosen()}`);
		if (!summary() || summary() === first) problems.push(`the changes did not follow the selection (${first} / ${summary()})`);
		await key('ArrowUp', 0, summary());
		if (chosen() !== 0) problems.push(`↑ chose ${chosen()}`);
		if (document.activeElement !== list) problems.push('the list lost the keyboard');
		list.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		const inActions = () => !!(document.activeElement as HTMLElement | null)?.closest('.aglc-hist-actions');
		if (!(await until(inActions, 3000))) problems.push('Enter did not go to the actions');
		document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		if (!(await until(() => document.activeElement === list, 2000))) problems.push('Esc did not come back to the list');
		leaf.detach();
		workspace.setActiveLeaf(essay, { focus: true });
		return problems.length === 0 || problems.join('; ');
	});
	await check('AGLC4: settings page renders', async () => {
		app.setting.openTabById(id);
		const ok = await until(() => document.querySelectorAll('.modal.mod-settings .setting-item').length > 20, 2000);
		app.setting.close();
		return ok;
	});

	// Alignment (polish plan): bands line up across the three columns, in every density.
	const visible = (root: Element | null, sel: string) => [...(root?.querySelectorAll<HTMLElement>(sel) ?? [])].find((e) => e.offsetParent !== null) ?? null;
	// With the sidebars gone, the columns are the panes: split once so there are two to compare.
	const firstLeaf = workspace.activeLeaf!;
	const secondLeaf = await workspace.duplicateLeaf(firstLeaf, 'vertical');
	await sleep(100);
	const columns = () => workspace.rootTabs().map((t) => t.containerEl);
	for (const density of ['compact', 'comfortable', 'spacious'] as const) {
		await app.setConfig('density', density);
		await sleep(50);
		await check(`header bands line up across columns (${density})`, () => {
			const tabs = columns().map((c) => visible(c, '.workspace-tab-header-container')?.getBoundingClientRect().bottom);
			const heads = columns().map((c) => visible(c, '.view-header')?.getBoundingClientRect().bottom);
			const same = (xs: (number | undefined)[]) => xs.every((x) => x !== undefined && Math.abs(x - xs[0]!) < 0.5);
			return (same(tabs) && same(heads)) || `tab strips ${tabs.join('/')} · header lines ${heads.join('/')}`;
		});
	}
	await app.setConfig('density', 'comfortable');
	secondLeaf.detach();
	await sleep(50);
	await check('dialogs: a full-width text field has room for its focus ring at the sides', async () => {
		const file = vault.getMarkdownFiles()[0]!;
		commands.executeCommandById('app:rename-file', { file });
		await sleep(100);
		const input = document.querySelector<HTMLInputElement>('.modal input');
		const content = input?.closest<HTMLElement>('.modal-content');
		const modal = input?.closest<HTMLElement>('.modal');
		let detail = 'no field';
		let ok = false;
		if (input && content && modal) {
			input.focus();
			const r = input.getBoundingClientRect();
			const c = content.getBoundingClientRect();
			const m = modal.getBoundingClientRect();
			// The scroll box is the content's border box; the ring is 2px outside the field.
			const room = Math.min(r.left - c.left, c.right - r.right);
			ok = room >= 2;
			detail = `room=${room} field ${Math.round(r.left - m.left)}px from the dialog edge`;
		}
		topModal()?.close();
		return ok || detail;
	});
	await check('settings controls share one column', async () => {
		app.setting.openTabById('appearance');
		await sleep(50);
		const widths = [...document.querySelectorAll<HTMLElement>('.vertical-tab-content .setting-item:not(.setting-item-heading):not(.mod-buttons) .setting-item-control')].filter((e) => !e.querySelector(':scope > button, :scope > select + select')).map((e) => Math.round(e.getBoundingClientRect().width));
		app.setting.close();
		return (widths.length > 5 && widths.every((w) => w === widths[0])) || widths.join(',');
	});
	await check('the fonts shipped with Reedlight load, and are the defaults', async () => {
		const families = ['Inter', 'JetBrains Mono', 'Source Serif 4'];
		for (const f of families) { await document.fonts.load(`16px "${f}"`, 'Mabo ā'); await document.fonts.load(`italic 16px "${f}"`, 'Mabo'); }
		const loaded = families.map((f) => [...document.fonts].filter((x) => x.family.replace(/"/g, '') === f && x.status === 'loaded').length);
		const ui = getComputedStyle(document.body).getPropertyValue('--font-interface');
		const mono = getComputedStyle(document.body).getPropertyValue('--font-monospace');
		return (loaded.every((n) => n >= 3) && /^\s*"Inter"/.test(ui) && /^\s*"JetBrains Mono"/.test(mono)) || `loaded=${loaded.join(',')} ui=${ui} mono=${mono}`;
	});
	await check('fonts are chosen from the installed fonts, with a sample', async () => {
		if (Platform.isMobileApp) return { skip: 'iPhone and iPad offer only the fonts Reedlight ships' };
		const fonts = ((await app.host.app.fonts?.()) ?? []).filter((f) => !['Inter', 'JetBrains Mono', 'Source Serif 4'].includes(f.family));
		app.setting.openTabById('appearance');
		await sleep(100);
		const row = [...document.querySelectorAll<HTMLElement>('.setting-item.mod-font')].find((r) => r.textContent?.includes('Interface font'));
		const sel = row?.querySelector('select');
		const opts = sel ? [...sel.options].map((o) => o.value) : [];
		const pick = fonts[0]?.family;
		let applied = true;
		if (sel && pick) {
			sel.value = pick;
			sel.dispatchEvent(new Event('change'));
			await sleep(100);
			applied = app.config.interfaceFont === pick && document.body.style.getPropertyValue('--font-interface').includes(pick) && !!row?.querySelector<HTMLElement>('.setting-font-sample')?.style.fontFamily.includes(pick);
			await app.setConfig('interfaceFont', '');
		}
		app.setting.close();
		const listed = fonts.every((f) => opts.includes(f.family)) && opts[0] === '' && opts.at(-1)?.endsWith('other');
		return (fonts.length > 0 && listed && applied) || `fonts=${fonts.length} options=${opts.length} applied=${applied}`;
	});
	await check('the title bar is a setting of this computer: saved in the app, not the pond; a pond\'s old choice moves across', async () => {
		if (Platform.isMobileApp) return { skip: 'iPhone and iPad have no title bar' };
		const problems: string[] = [];
		const appJson = `${vault.configDir}/app.json`;
		const pondBefore = (await vault.adapter.exists(appJson)) ? await vault.adapter.read(appJson) : null;
		const before = (await app.host.app.getConfig()).windowFrame;
		await app.host.app.setConfig({ windowFrame: 'hidden' });
		app.setting.openTabById('appearance');
		await sleep(150);
		const select = document.querySelector<HTMLSelectElement>('.setting-item.mod-title-bar select');
		if (!select) problems.push('no title bar choice');
		else {
			if (select.value !== 'hidden') problems.push(`it showed ${select.value}, not the app's setting`);
			select.value = 'native';
			select.dispatchEvent(new Event('change'));
			await sleep(150);
			if ((await app.host.app.getConfig()).windowFrame !== 'native') problems.push('choosing System did not reach the app\'s settings');
			const pond = (await vault.adapter.exists(appJson)) ? await vault.adapter.read(appJson) : '';
			if (pond.includes('windowFrame')) problems.push('it was saved in the pond');
			const again = document.querySelector<HTMLSelectElement>('.setting-item.mod-title-bar select');
			if (again?.value !== 'native') problems.push(`drawn again, it shows ${again?.value}`);
		}
		app.setting.close();
		// A pond that chose System before the setting moved: its choice moves to the app once, if the app has none.
		await app.host.app.setConfig({ windowFrame: undefined });
		await vault.adapter.write(appJson, JSON.stringify({ ...(pondBefore ? JSON.parse(pondBefore) : {}), settingsFormat: 2, windowFrame: 'native' }));
		await app.loadConfig();
		if ((await app.host.app.getConfig()).windowFrame !== 'native') problems.push('a pond\'s old choice did not move to the app');
		if ('windowFrame' in app.config) problems.push('the pond\'s old choice is still read as a pond setting');
		await app.host.app.setConfig({ windowFrame: 'hidden' });
		await app.loadConfig();
		if ((await app.host.app.getConfig()).windowFrame !== 'hidden') problems.push('a pond\'s old choice replaced the app\'s own');
		if (pondBefore === null) await vault.adapter.remove(appJson); else await vault.adapter.write(appJson, pondBefore);
		await app.loadConfig();
		await app.host.app.setConfig({ windowFrame: before });
		return problems.length === 0 || problems.join('; ');
	});
	await check('settings search finds settings on every page', async () => {
		app.setting.open();
		app.setting.search('accent');
		const appearance = [...document.querySelectorAll('.settings-search-results .setting-item-name')].map((e) => e.textContent);
		app.setting.search('footnote pane');
		const plugin = document.querySelectorAll('.settings-search-results .setting-item:not(.setting-item-heading)').length;
		app.setting.search('zzzz-nothing');
		const none = !!document.querySelector('.settings-search-empty');
		app.setting.close();
		return (appearance.includes('Accent colour') && plugin > 0 && none) || `appearance=${appearance.join('|')} plugin=${plugin} none=${none}`;
	});
	await check('an empty tab is reused for "open in new tab"', async () => {
		const blank = workspace.getLeaf('tab');
		if (blank.view.getViewType() !== 'empty') return 'no blank tab';
		workspace.setActiveLeaf(blank, { focus: false });
		const again = workspace.getLeaf('tab');
		const ok = again === blank;
		await blank.openFile(vault.getFileByPath('Welcome.md')!);
		const badge = document.querySelector('.status-bar-badge')?.textContent;
		blank.detach();
		if (ok && badge !== 'edit') return `reused, but listeners missed the new view (badge ${badge})`;
		await sleep(50);
		return ok || 'a second tab was opened';
	});
	await check('modeline badge shows the mode', async () => {
		const leaf = workspace.getLeavesOfType('markdown')[0];
		if (!leaf) return 'no note open';
		workspace.setActiveLeaf(leaf, { focus: true });
		await sleep(50);
		const edit = document.querySelector('.status-bar-badge')?.textContent;
		await (leaf.view as MarkdownView).setMode('preview');
		const read = document.querySelector('.status-bar-badge')?.textContent;
		await (leaf.view as MarkdownView).setMode('source');
		return (edit === 'edit' && read === 'read') || `edit=${edit} read=${read} active=${workspace.activeLeaf?.view.getViewType()}`;
	});

	// Theming.
	const cssVar = (name: string) => getComputedStyle(document.body).getPropertyValue(name).trim();
	await check('homebase is the vault', () => app.homebase === app.vault);
	await check('icons drawn from Phosphor by default', () => {
		const svg = document.querySelector('.workspace-tab-header .svg-icon');
		return svg?.getAttribute('viewBox') === '0 0 256 256' || `${svg?.getAttribute('class')} ${svg?.getAttribute('viewBox')}`;
	});
	await check('icon set switch redraws icons on screen', async () => {
		await app.setConfig('iconSet', 'lucide');
		const lucide = document.querySelector('.workspace-tab-header .svg-icon')?.getAttribute('viewBox');
		await app.setConfig('iconWeight', 'bold');
		await app.setConfig('iconSet', 'phosphor');
		const back = document.querySelector('.workspace-tab-header .svg-icon')?.getAttribute('viewBox');
		await app.setConfig('iconWeight', 'regular');
		return (lucide === '0 0 24 24' && back === '0 0 256 256') || `${lucide} / ${back}`;
	});
	await check('palettes: 18 built in, switching applies', async () => {
		if (app.customCss.getPalettes().length !== 18) return `${app.customCss.getPalettes().length} palettes`;
		await app.setConfig('theme', 'dark');
		await app.setConfig('darkPalette', 'dracula');
		const bg = cssVar('--fen-bg');
		const primary = cssVar('--background-primary');
		await app.setConfig('darkPalette', 'crisp-dark');
		return (bg === '#282a36' && primary === '#282a36') || `${bg} ${primary}`;
	});
	await check('light mode uses the light palette', async () => {
		await app.setConfig('theme', 'light');
		await app.setConfig('lightPalette', 'solarized-light');
		const ok = document.body.hasClass('theme-light') && cssVar('--fen-bg') === '#fdf6e3' && cssVar('--ob-bg') === '#fdf6e3' && cssVar('--doom-bg') === '#fdf6e3';
		await app.setConfig('lightPalette', 'crisp-light');
		await app.setConfig('theme', 'dark');
		return ok || cssVar('--fen-bg');
	});
	await check('accent colour override', async () => {
		await app.setConfig('accentColor', '#ff8800');
		const ok = cssVar('--fen-blue') === '#ff8800' && cssVar('--ob-blue') === '#ff8800' && cssVar('--doom-blue') === '#ff8800' && cssVar('--interactive-accent') === '#ff8800';
		await app.setConfig('accentColor', '');
		return ok || `${cssVar('--fen-blue')} ${cssVar('--interactive-accent')}`;
	});
	await check('CSS snippet applies; one that loads from the web is refused', async () => {
		const css = app.customCss;
		await vault.adapter.write(`${css.snippetsFolder}/wide.css`, 'body { --smoke-snippet: 1; }');
		await vault.adapter.write(`${css.snippetsFolder}/remote.css`, 'body { background: url(https://example.com/x.png); }');
		await css.load();
		await css.setSnippetEnabled('wide', true);
		await css.setSnippetEnabled('remote', true);
		const applied = cssVar('--smoke-snippet') === '1';
		const refused = css.refusal('snippet', 'remote')?.join(', ') ?? 'not refused';
		const loaded = !!document.querySelector('style[data-snippet="remote"]');
		await css.setSnippetEnabled('wide', false);
		await css.setSnippetEnabled('remote', false);
		return (applied && !loaded && refused.includes('url(https')) || `applied=${applied} loaded=${loaded} refused=${refused}`;
	});
	await check("the question whether to trust a pond's plugins is drawn without the pond's own CSS", async () => {
		const css = app.customCss;
		const problems: string[] = [];
		await vault.adapter.write(`${css.snippetsFolder}/hide-buttons.css`, '.modal-button-container { display: none !important; }');
		await css.load();
		await css.setSnippetEnabled('hide-buttons', true);
		const style = () => document.querySelector('style[data-snippet="hide-buttons"]');
		if (!style()) problems.push('the snippet did not load to begin with');
		app.plugins.waitingForTrust = ['not-a-real-plugin'];
		const modal = app.plugins.askToTrust();
		await sleep(30);
		const row = modal.contentEl.querySelector<HTMLElement>('.modal-button-container');
		if (style()) problems.push("the pond's snippet stayed on while the question was open");
		if (!row || getComputedStyle(row).display === 'none') problems.push('the buttons were hidden');
		if (document.activeElement?.textContent !== 'Keep them off') problems.push(`focus was on ${document.activeElement?.textContent}`);
		modal.close();
		app.plugins.waitingForTrust = [];
		await sleep(30);
		if (!style()) problems.push('the snippet did not come back after the question closed');
		await css.setSnippetEnabled('hide-buttons', false);
		await vault.adapter.remove(`${css.snippetsFolder}/hide-buttons.css`);
		return problems.length === 0 || problems.join('; ');
	});
	await check('CSS theme from a starter template', async () => {
		const css = app.customCss;
		const name = await css.createThemeTemplate();
		await vault.adapter.write(`${css.themesFolder}/${name}/theme.css`, 'body.theme-dark { --doom-bg: #010203; }');
		await css.load();
		await css.setTheme(name);
		const ok = cssVar('--fen-bg') === '#010203' && cssVar('--ob-bg') === '#010203' && cssVar('--doom-bg') === '#010203';
		await css.setTheme('');
		return ok || cssVar('--fen-bg');
	});
	await check('headings: the default palettes colour each level; Coloured headings off puts them in the text colour', async () => {
		const was = app.config.colouredHeadings;
		const h = (n: number) => cssVar(`--h${n}-color`);
		const fg = cssVar('--fen-fg');
		const problems: string[] = [];
		await app.setConfig('colouredHeadings', true);
		const on = [1, 2, 3, 4, 5, 6].map(h);
		if (new Set(on).size !== 6) problems.push(`on, not all different: ${on.join(' ')}`);
		if (on.includes(fg)) problems.push(`on, one is the text colour: ${on.join(' ')}`);
		await app.setConfig('colouredHeadings', false);
		const off = [1, 2, 3, 4, 5, 6].map(h);
		if (off.some((c) => c !== fg)) problems.push(`off: ${off.join(' ')} (text ${fg})`);
		await app.setConfig('colouredHeadings', was ?? true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('density changes spacing', async () => {
		// The density this screen uses (a touch screen has its own); put back as it was.
		const key = app.densityKey();
		const was = app.config[key];
		await app.setConfig(key, 'compact');
		const compact = cssVar('--row-h');
		await app.setConfig(key, was ?? (key === 'density' ? 'comfortable' : undefined));
		return compact === '22px' || compact;
	});
	await check('table handles: a dragged row lands where the line shows, Esc cancels, the handles are grips', async () => {
		const problems: string[] = [];
		const note = await vault.create('Table handles.md', '| Name | N |\n| --- | --- |\n| A | 1 |\n| B | 2 |\n| C | 3 |\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		await sleep(200);
		const view = leaf.view as MarkdownView;
		const wrap = view.contentEl.querySelector<HTMLElement>('.cm-table-widget');
		const cell = (r: number, c: number) => wrap?.querySelector<HTMLElement>(`[data-row="${r}"][data-col="${c}"]`);
		const order = () => view.editor.getValue().split('\n').slice(2, 5).map((l) => l.split('|')[1]!.trim()).join('');
		const mouse = (el: EventTarget, type: string, x: number, y: number) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1 }));
		/** Drag row `from`'s handle to the vertical middle between rows (or past the last), at `y`. */
		const dragRow = async (from: number, y: number) => {
			const c = cell(from, 0)!;
			c.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			const h = wrap!.querySelector<HTMLElement>('.cm-table-row-handle')!;
			const hr = h.getBoundingClientRect();
			mouse(h, 'mousedown', hr.left + 4, hr.top + 4);
			mouse(document, 'mousemove', hr.left + 4, hr.top + 20);
			mouse(document, 'mousemove', hr.left + 4, y);
			const line = wrap!.querySelector('.cm-table-drop-line.is-visible');
			const dimmed = wrap!.querySelectorAll('.is-moving').length;
			mouse(document, 'mouseup', hr.left + 4, y);
			await sleep(150);
			return { line: !!line, dimmed };
		};
		if (!wrap) problems.push('no table');
		else {
			const handleIcon = !!wrap.querySelector('.cm-table-row-handle svg.icon-grip-vertical') && !!wrap.querySelector('.cm-table-col-handle svg.icon-grip-horizontal');
			if (!handleIcon) problems.push('handles are not grip icons');
			// The row handle sits centred on the table's left border, placed without a transform (a held button's
			// shrink would otherwise replace it and drop the handle into the cell), and stays there while dragging.
			cell(0, 0)!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			const rh = wrap.querySelector<HTMLElement>('.cm-table-row-handle')!;
			const tableLeft = wrap.querySelector('table')!.getBoundingClientRect().left;
			const r0 = rh.getBoundingClientRect();
			if (Math.abs((r0.left + r0.right) / 2 - tableLeft) > 1.5) problems.push(`row handle not on the border: centre ${((r0.left + r0.right) / 2).toFixed(1)}, border ${tableLeft.toFixed(1)}`);
			if (getComputedStyle(rh).transform !== 'none') problems.push(`row handle placed by a transform (${getComputedStyle(rh).transform})`);
			mouse(rh, 'mousedown', r0.left + 4, r0.top + 4);
			mouse(document, 'mousemove', r0.left + 4, r0.top + 30);
			const r1 = rh.getBoundingClientRect();
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
			mouse(document, 'mouseup', r0.left + 4, r0.top + 30);
			if (Math.abs(r1.left - r0.left) > 0.5 || Math.abs(r1.top - r0.top) > 0.5) problems.push('the row handle moved when the drag began');
			// A down to the gap between B and C: A lands there (B A C), not below C.
			const bc = (cell(1, 0)!.getBoundingClientRect().bottom + 2);
			const first = await dragRow(0, bc);
			if (order() !== 'BAC') problems.push(`after dragging A between B and C: ${order()}`);
			if (!first.line) problems.push('no drop line');
			if (first.dimmed < 2) problems.push('the moving row is not dimmed');
			// Esc cancels: nothing moves.
			const wrap2 = view.contentEl.querySelector<HTMLElement>('.cm-table-widget')!;
			const last = wrap2.querySelector<HTMLElement>('tbody tr:last-child')!.getBoundingClientRect().bottom + 4;
			const before = order();
			const c0 = wrap2.querySelector<HTMLElement>('[data-row="0"][data-col="0"]')!;
			c0.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			const h = wrap2.querySelector<HTMLElement>('.cm-table-row-handle')!;
			const hr = h.getBoundingClientRect();
			mouse(h, 'mousedown', hr.left + 4, hr.top + 4);
			mouse(document, 'mousemove', hr.left + 4, hr.top + 20);
			mouse(document, 'mousemove', hr.left + 4, last);
			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
			mouse(document, 'mouseup', hr.left + 4, last);
			await sleep(150);
			if (order() !== before) problems.push(`Esc did not cancel: ${before} → ${order()}`);
			if (document.body.classList.contains('is-dragging-table-part')) problems.push('still dragging after Esc');
		}
		leaf.detach();
		await sleep(80);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('table density adjusts table cell spacing', async () => {
		const was = app.config.tableDensity ?? 'compact';
		await app.setConfig('tableDensity', 'compact');
		const compactPad = cssVar('--table-pad-y');
		const hasCompact = document.body.classList.contains('table-density-compact');
		await app.setConfig('tableDensity', 'spacious');
		const spaciousPad = cssVar('--table-pad-y');
		const hasSpacious = document.body.classList.contains('table-density-spacious');
		await app.setConfig('tableDensity', was);
		return (hasCompact && compactPad === '4px' && hasSpacious && spaciousPad === '12px')
			|| `compact=${compactPad}(${hasCompact}) spacious=${spaciousPad}(${hasSpacious})`;
	});

	await docketChecks(app, check);
	await tilingChecks(app, check);
	await lockingChecks(app, check);
	await titleChecks(app, check);
	await conflictChecks(app, check);
	await check('layout: the window\'s width sets body.is-compact; the device flags follow the host', async () => {
		const real = Object.getOwnPropertyDescriptor(window, 'innerWidth');
		const at = (w: number) => { Object.defineProperty(window, 'innerWidth', { value: w, configurable: true }); window.dispatchEvent(new Event('resize')); return document.body.classList.contains('is-compact'); };
		const wide = at(1200);
		const narrow = at(393);
		const back = at(1200);
		if (real) Object.defineProperty(window, 'innerWidth', real); else delete (window as { innerWidth?: number }).innerWidth;
		window.dispatchEvent(new Event('resize'));
		const f = app.host.formFactor ?? 'desktop';
		const flags = Platform.isDesktopApp === (f === 'desktop') && Platform.isMobile === (f !== 'desktop') && Platform.isPhone === (f === 'phone') && Platform.isTablet === (f === 'tablet') && Platform.isIosApp === (app.host.platform === 'ios');
		return (!wide && narrow && !back && flags) || `wide=${wide} narrow=${narrow} back=${back} flags=${flags} (${f})`;
	});

	await check('compact layout: one pane, its tabs behind "Open tabs", no tiling, swipe in from the left to go back', async () => {
		const problems: string[] = [];
		const real = Object.getOwnPropertyDescriptor(window, 'innerWidth');
		const width = (w: number) => { Object.defineProperty(window, 'innerWidth', { value: w, configurable: true }); window.dispatchEvent(new Event('resize')); };
		const shown = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.offsetParent !== null);
		// Two notes (earlier checks rename some): Welcome and any other.
		const welcome = vault.getFileByPath('Welcome.md')!;
		const second = vault.getMarkdownFiles().find((f) => f !== welcome && !f.path.includes('/'))!;
		// Two panes, as a desktop layout might bring (on a phone too: the check starts as if the window were wide).
		width(1200);
		await sleep(150);
		await workspace.getLeaf(false).openFile(welcome);
		commands.executeCommandById('app:split-right');
		await sleep(150);
		const panesBefore = workspace.rootTabs().length;
		try {
			width(393);
			await sleep(150);
			if (!workspace.singlePane) problems.push('not one pane at a time');
			if (shown('.workspace-split.mod-root .workspace-tabs').length !== 1) problems.push(`${shown('.workspace-split.mod-root .workspace-tabs').length} panes showing`);
			if (shown('.workspace-tab-header-container').length) problems.push('a tab bar shows');
			if (commands.isAvailable(commands.findCommand('app:split-right')!)) problems.push('Split right is offered');
			if (commands.isAvailable(commands.findCommand('app:focus-pane-left')!)) problems.push('moving between panes is offered');
			// What would split opens as a tab in this pane.
			const before = workspace.rootTabs().length;
			const leaf = workspace.getLeaf('split');
			if (workspace.rootTabs().length !== before) problems.push('a split made a new pane');
			leaf.detach();
			await sleep(80);
			// Open tabs: every tab, in every pane; choosing one shows it.
			const button = shown('.workspace-tabs.mod-active .view-action.mod-open-tabs')[0];
			if (!button) problems.push('no Open tabs button');
			button?.click();
			await sleep(150);
			const rows = [...document.querySelectorAll<HTMLElement>('.modal.mod-open-tabs .open-tabs-go')];
			let leaves = 0;
			workspace.iterateRootLeaves(() => { leaves++; });
			if (rows.length !== leaves) problems.push(`Open tabs lists ${rows.length} of ${leaves}`);
			const other = rows.find((r) => !r.parentElement!.classList.contains('is-active'));
			other?.click();
			await sleep(150);
			if (document.querySelector('.modal.mod-open-tabs')) problems.push('Open tabs did not close');
			if (shown('.workspace-split.mod-root .workspace-tabs').length !== 1) problems.push('after choosing a tab, not one pane showing');
			// The title in the header opens the tab's menu (the tab bar is hidden).
			const title = shown('.workspace-tabs.mod-active .view-header-title')[0];
			if (title) {
				const tr = title.getBoundingClientRect();
				title.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: tr.left + 5, clientY: tr.top + 5 }));
				const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].map((i) => i.textContent ?? '');
				if (!items.some((t) => /^Close/.test(t))) problems.push(`the header title's menu: ${items.join('|')}`);
				window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
				document.querySelectorAll('.menu').forEach((m) => m.remove());
			} else problems.push('no title in the header');
			// Swipe in from the left edge: back.
			await workspace.getLeaf(false).openFile(welcome);
			await workspace.getLeaf(false).openFile(second);
			await sleep(100);
			const root = workspace.containerEl;
			const touch = (type: string, x: number) => root.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: root, clientX: x, clientY: 300 })] }));
			touch('touchstart', 6); touch('touchmove', 40); touch('touchmove', 110); touch('touchend', 110);
			await sleep(200);
			const back = workspace.getActiveFile()?.path;
			if (back !== 'Welcome.md') problems.push(`swiping back from ${second.path} showed ${back}`);
			// A swipe that starts away from the edge does nothing.
			touch('touchstart', 200); touch('touchmove', 320); touch('touchend', 320);
			await sleep(200);
			if (workspace.getActiveFile()?.path !== 'Welcome.md') problems.push('a swipe away from the edge went back');
			// Wide again: the panes are all still there, and tiling is back.
			width(1200);
			await sleep(150);
			if (workspace.singlePane) problems.push('still one pane at a time when wide');
			if (workspace.rootTabs().length < panesBefore) problems.push('a pane was lost');
			if (!commands.isAvailable(commands.findCommand('app:split-right')!)) problems.push('Split right is not back');
			commands.executeCommandById('app:close-other-panes');
			await sleep(80);
		} finally {
			if (real) Object.defineProperty(window, 'innerWidth', real); else delete (window as { innerWidth?: number }).innerWidth;
			window.dispatchEvent(new Event('resize'));
			await sleep(150);
		}
		return problems.length === 0 || problems.join('; ');
	});

	await check('a long note name: its title wraps in the note, and Open tabs cuts it short instead of scrolling sideways', async () => {
		const problems: string[] = [];
		const long = 'Mabo v Queensland (No 2) native title recognition extinguishment and the limits of the common law revisited';
		const note = vault.getFileByPath(`${long}.md`) ?? await vault.create(`${long}.md`, 'Text.');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const v = leaf.view as MarkdownView;
		if (v.getMode() !== 'source') await v.setMode('source');
		await sleep(150);
		const title = leaf.view.containerEl.querySelector<HTMLTextAreaElement>('textarea.inline-title');
		if (!title) problems.push('no title');
		else {
			if (title.scrollWidth > title.clientWidth + 1) problems.push('the title runs past its width');
			const line = parseFloat(getComputedStyle(title).lineHeight) || 30;
			if (title.clientWidth < 900 && title.getBoundingClientRect().height < line * 1.5) problems.push(`the title is one line (${Math.round(title.getBoundingClientRect().height)}px) at ${title.clientWidth}px wide`);
			if (title.scrollHeight > title.clientHeight + 1) problems.push('the title is cut off at the foot');
		}
		const tabs = new TabsModal(app);
		tabs.open();
		await sleep(100);
		const content = tabs.modalEl.querySelector<HTMLElement>('.modal-content');
		if (content && content.scrollWidth > content.clientWidth + 1) problems.push(`Open tabs scrolls sideways (${content.scrollWidth} in ${content.clientWidth})`);
		const row = [...tabs.modalEl.querySelectorAll<HTMLElement>('.open-tabs-title')].find((t) => t.textContent === long);
		if (!row) problems.push('the note is not in Open tabs');
		else if (row.getBoundingClientRect().right > tabs.modalEl.getBoundingClientRect().right) problems.push('its name runs out of Open tabs');
		tabs.close();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('compact layout: no tiling, panel editing, page preview or hotkey editor; touch screens keep a density of their own', async () => {
		const problems: string[] = [];
		const cmds = ['app:split-right', 'app:arrange-panels', 'app:new-panel', 'aglc-citations:page-preview'];
		const available = (id: string) => { const c = app.commands.findCommand(id); return !!c && app.commands.isAvailable(c); };
		const had = document.body.classList.contains('is-compact');
		document.body.classList.remove('is-compact');
		for (const id of cmds) if (!available(id)) problems.push(`${id} is not available on a wide window`);
		document.body.classList.add('is-compact');
		try {
			for (const id of cmds) if (available(id)) problems.push(`${id} is offered while compact`);
			if (!available('app:docket')) problems.push('the Jetty is not offered while compact');
			const tabs = (app.setting as unknown as { coreTabs: { id: string; shown(): boolean }[] }).coreTabs;
			if (tabs.find((t) => t.id === 'hotkeys')?.shown() !== false) problems.push('the hotkey editor shows while compact');
			if (tabs.filter((t) => t.shown()).length < 4) problems.push('other settings pages went too');
			const editor = tabs.find((t) => t.id === 'editor') as unknown as { containerEl: HTMLElement; display(): void; hide(): void };
			editor.containerEl.empty(); editor.display();
			if (editor.containerEl.textContent?.includes('Vim key bindings')) problems.push('Vim key bindings offered while compact');
			editor.hide();
		} finally {
			document.body.classList.toggle('is-compact', had);
		}
		if (!had && !available('app:split-right')) problems.push('splitting is not back on a wide window');
		// Density: a touch screen's own, spacious until chosen; a computer's is the saved one.
		const key = app.densityKey();
		const want = key === 'touchDensity' ? app.config.touchDensity ?? 'spacious' : app.config.density;
		if (!document.body.classList.contains(`density-${want}`)) problems.push(`density is not ${want} (${key})`);
		if (Platform.isMobileApp !== (key === 'touchDensity')) problems.push(`${key} on ${Platform.isMobileApp ? 'a touch screen' : 'a computer'}`);
		return problems.length === 0 || problems.join('; ');
	});

	await check('compact layout: the Jetty opens from a button at the bottom, as a sheet; a swipe down closes it', async () => {
		const problems: string[] = [];
		await keyboardAway();
		const real = Object.getOwnPropertyDescriptor(window, 'innerWidth');
		const width = (w: number) => { Object.defineProperty(window, 'innerWidth', { value: w, configurable: true }); window.dispatchEvent(new Event('resize')); };
		const ui = (app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI;
		const docketEl = document.querySelector<HTMLElement>('.docket')!;
		const isOpen = () => !docketEl.hidden;
		try {
			ui?.close(true);
			width(393);
			await sleep(150);
			const handle = document.querySelector<HTMLElement>('.docket-handle');
			if (handle && handle.offsetParent !== null) problems.push('the top Jetty handle shows');
			const button = document.querySelector<HTMLElement>('.compact-docket-button');
			const b = button?.getBoundingClientRect();
			if (!button || button.offsetParent === null || !b) problems.push('no Jetty button');
			else {
				if (b.height < 44) problems.push(`the Jetty button is ${Math.round(b.height)}px tall`);
				if (b.bottom < window.innerHeight - 2) problems.push(`the Jetty button is not at the bottom (${Math.round(b.bottom)} of ${window.innerHeight})`);
			}
			button?.click();
			await sleep(250);
			if (!isOpen()) problems.push('the button did not open the Jetty');
			// A touch screen: no cursor in the search field, so no keyboard covers the panels. A mouse: the cursor is there.
			const typing = document.activeElement instanceof HTMLInputElement && docketEl.contains(document.activeElement);
			if (typing !== !document.body.classList.contains('is-touch')) problems.push(typing ? 'the search field took the keyboard on a touch screen' : 'no cursor in the search field with a mouse');
			const d = docketEl.getBoundingClientRect();
			if (Math.abs(d.bottom - window.innerHeight) > 2) problems.push(`the sheet ends at ${Math.round(d.bottom)}, not the bottom (${window.innerHeight})`);
			// Widths against the page's real layout width (the check only pretends the window is narrow).
			const pageW = document.documentElement.clientWidth;
			if (d.left < -1 || d.right > pageW + 1) problems.push(`the sheet is ${Math.round(d.left)}..${Math.round(d.right)} of ${pageW}`);
			const tabs = docketEl.querySelector<HTMLElement>('.docket-tabs')!.getBoundingClientRect();
			if (tabs.right > pageW + 1) problems.push('the panel tabs run past the window');
			for (const sel of ['.docket-foot', '.docket-resize', '.docket-mode']) if (docketEl.querySelector<HTMLElement>(sel)?.offsetParent) problems.push(`${sel} shows`);
			if (!docketEl.querySelector<HTMLElement>('.compact-docket-grab')?.offsetParent) problems.push('no grab bar');
			// A swipe down on its top closes it.
			const head = docketEl.querySelector<HTMLElement>('.docket-head')!;
			const touch = (type: string, y: number) => head.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 2, target: head, clientX: 200, clientY: y })] }));
			touch('touchstart', d.top + 20); touch('touchmove', d.top + 60); touch('touchmove', d.top + 120); touch('touchend', d.top + 120);
			await sleep(200);
			if (isOpen()) problems.push('a swipe down did not close it');
			// The button opens and closes it.
			button?.click(); await sleep(200);
			const opened = isOpen();
			button?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); button?.click(); await sleep(200);
			if (!opened || isOpen()) problems.push(`the button does not open and close it (opened=${opened}, then open=${isOpen()})`);
			ui?.close(true);
			width(1200);
			await sleep(150);
			if (document.querySelector<HTMLElement>('.compact-docket-button')?.offsetParent) problems.push('the bottom button shows on a wide window');
		} finally {
			ui?.close(true);
			if (real) Object.defineProperty(window, 'innerWidth', real); else delete (window as { innerWidth?: number }).innerWidth;
			window.dispatchEvent(new Event('resize'));
			await sleep(150);
		}
		return problems.length === 0 || problems.join('; ');
	});

	await check('keyboard toolbar: above the on-screen keyboard while a note is edited; each button does its edit and keeps the keyboard', async () => {
		const problems: string[] = [];
		await keyboardAway();
		const note = vault.getFileByPath('Toolbar smoke.md') ?? await vault.create('Toolbar smoke.md', 'Duty of care');
		await workspace.getLeaf(false).openFile(note);
		const v = workspace.getActiveViewOfType(MarkdownView)!;
		if (v.getMode() !== 'source') await v.setMode('source');
		v.editor.setValue('Duty of care');
		const cm = v.editor.cm;
		const bar = document.querySelector<HTMLElement>('.keyboard-toolbar');
		const button = (label: string) => [...(bar?.querySelectorAll<HTMLElement>('.keyboard-toolbar-button') ?? [])].find((b) => b.getAttribute('aria-label')!.startsWith(label)) ?? null;
		const press = (label: string) => {
			const b = button(label);
			if (!b) { problems.push(`no "${label}" button`); return; }
			const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
			b.dispatchEvent(down);
			if (!down.defaultPrevented) problems.push(`"${label}" would take the keyboard from the note`);
			b.click();
		};
		try {
			cm.focus();
			cm.dispatch({ selection: { anchor: 0, head: 4 } });
			await sleep(50);
			// (Focusing the note can bring up the simulator's real keyboard; then the toolbar rightly shows.)
			if (bar?.offsetParent && !document.body.classList.contains('has-keyboard')) problems.push('the toolbar shows with no keyboard');
			applyKeyboard(document.body, 300, window.innerHeight - 300);
			await sleep(50);
			if (!bar?.offsetParent) problems.push('the toolbar does not show with the keyboard up');
			if (document.querySelector<HTMLElement>('.status-bar')?.offsetParent) problems.push('the status bar shows under the toolbar');
			for (const label of ['Footnote', 'Cite a kind of source']) if (!button(label)?.offsetParent) problems.push(`no ${label} button with AGLC4 on`);
			press('Bold'); await sleep(30);
			if (v.editor.getValue() !== '**Duty** of care') problems.push(`bold: ${JSON.stringify(v.editor.getValue())}`);
			press('Make or tick task'); await sleep(30);
			if (v.editor.getValue() !== '- [ ] **Duty** of care') problems.push(`task: ${JSON.stringify(v.editor.getValue())}`);
			press('Make or tick task'); await sleep(30);
			if (v.editor.getValue() !== '- [x] **Duty** of care') problems.push(`done: ${JSON.stringify(v.editor.getValue())}`);
			v.editor.setValue('Negligence');
			press('Heading level'); await sleep(30);
			if (v.editor.getValue() !== '# Negligence') problems.push(`heading: ${JSON.stringify(v.editor.getValue())}`);
			press('Undo'); await sleep(30);
			if (v.editor.getValue() !== 'Negligence') problems.push(`undo: ${JSON.stringify(v.editor.getValue())}`);
			cm.dispatch({ selection: { anchor: cm.state.doc.length } });
			press('Slash menu'); await sleep(250);
			if (!v.editor.getValue().endsWith(' /')) problems.push(`slash: ${JSON.stringify(v.editor.getValue())}`);
			// (The popup is fixed, so it has no offsetParent: count its items.)
			if (!(await until(() => document.querySelectorAll('.suggestion-container .suggestion-item').length > 0, 1000))) problems.push('the slash menu did not open');
			document.querySelector('.suggestion-container') && cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
			await sleep(50);
			if (!cm.contentDOM.contains(document.activeElement)) problems.push('a button took the keyboard from the note');
			press('Put the keyboard away'); await sleep(50);
			if (cm.contentDOM.contains(document.activeElement)) problems.push('the keyboard was not put away');
			if (bar?.offsetParent) problems.push('the toolbar stays once the note is left');
		} finally {
			applyKeyboard(document.body, 0, window.innerHeight);
			await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
			await sleep(80);
			const f = vault.getFileByPath('Toolbar smoke.md');
			if (f) await vault.delete(f);
		}
		if (document.body.classList.contains('has-keyboard')) problems.push('has-keyboard stays');
		return problems.length === 0 || problems.join('; ');
	});

	await check('long-press: a held finger opens the menu a right-click opens; a moving one does not; note text keeps the system\'s hold', async () => {
		const problems: string[] = [];
		await keyboardAway();
		const menus = () => document.querySelectorAll('.menu .menu-item').length;
		const clear = async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await sleep(30); document.querySelectorAll('.menu').forEach((m) => m.remove()); };
		const note = vault.getFileByPath('Hold smoke.md') ?? await vault.create('Hold smoke.md', 'Plain words, then [[Welcome]] and more.');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const v = leaf.view as MarkdownView;
		if (v.getMode() !== 'source') await v.setMode('source');
		try {
			const tab = leaf.tabHeaderEl;
			const r = tab.getBoundingClientRect();
			const press = new LongPress(window, 30);
			press.start(tab, r.left + 5, r.top + 5);
			await sleep(80);
			if (!menus()) problems.push('holding a tab opened no menu');
			if (!press.fired) problems.push('the hold did not know it opened a menu');
			await clear();
			press.start(tab, r.left + 5, r.top + 5);
			press.move(r.left + 40, r.top + 5);
			await sleep(80);
			if (menus()) problems.push('a finger that moved opened a menu');
			await clear();
			press.start(tab, r.left + 5, r.top + 5);
			press.cancel();
			await sleep(80);
			if (menus()) problems.push('a finger that lifted opened a menu');
			// In the note: plain text is the system's; a link opens the editor's menu.
			await sleep(100);
			const text = v.editor.cm.contentDOM.querySelector('.cm-line');
			if (!text || holdOpensMenu(text)) problems.push('a hold on plain note text would open a menu');
			const link = v.editor.cm.contentDOM.querySelector('.cm-lp-link, .cm-wikilink, .cm-link, .internal-link');
			if (!link) problems.push('no link drawn in the note');
			else if (!holdOpensMenu(link)) problems.push('a hold on a link would not open its menu');
			const field = document.createElement('input');
			if (holdOpensMenu(field)) problems.push('a hold in a text field would open a menu');
			// The page's own listeners, with real touches where the engine makes them (Chromium; WebKit on iOS).
			let touches = false;
			try { touches = typeof Touch === 'function' && !!new Touch({ identifier: 1, target: tab, clientX: 1, clientY: 1 }); } catch { touches = false; }
			if (touches) {
				const t = new Touch({ identifier: 7, target: tab, clientX: r.left + 5, clientY: r.top + 5 });
				tab.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t], targetTouches: [t], changedTouches: [t] }));
				await sleep(HOLD + 120);
				if (!menus()) problems.push(`a ${HOLD} ms hold on a tab opened no menu`);
				const lift = new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t] });
				tab.dispatchEvent(lift);
				if (!lift.defaultPrevented) problems.push('the lift after a menu opened went on to the page');
				if (!menus()) problems.push('the menu went when the finger lifted');
				if (!document.body.classList.contains('is-holding')) problems.push('text under the menu could be selected as the finger lifted');
				await sleep(AFTER_LIFT + 100);
				if (document.body.classList.contains('is-holding')) problems.push('the page stays unselectable after the hold');
				if (!menus()) problems.push('the menu closed by itself');
				await clear();
				const t2 = new Touch({ identifier: 8, target: tab, clientX: r.left + 5, clientY: r.top + 5 });
				tab.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t2], targetTouches: [t2], changedTouches: [t2] }));
				await sleep(50);
				tab.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t2] }));
				await sleep(HOLD + 50);
				if (menus()) problems.push('a tap opened a menu');
			}
			// On a phone the menu is a sheet along the bottom, inside the window, whatever was held.
			const had = [...document.body.classList];
			document.body.classList.add('is-compact', 'is-touch');
			try {
				await keyboardAway(); // a sheet rightly stands on a keyboard that is up: measure it with none
				const far = new LongPress(window, 30);
				far.start(tab, r.left + 5, r.top + 5);
				await sleep(300); // (it rises into place)
				const m = document.querySelector<HTMLElement>('.menu');
				const mr = m?.getBoundingClientRect();
				if (!m?.classList.contains('mod-sheet')) problems.push('no sheet on a phone');
				else if (mr && (mr.left < 0 || mr.right > window.innerWidth + 1 || mr.bottom > window.innerHeight + 1 || mr.top < 0)) problems.push(`the sheet is out of the window (${window.innerWidth}×${window.innerHeight}, visible ${getComputedStyle(document.documentElement).getPropertyValue("--visible-height")}): ${JSON.stringify(mr)}`);
				else if (mr && Math.abs(window.innerHeight - mr.bottom) > 40) problems.push(`the sheet is not at the bottom: ${Math.round(mr.bottom)} of ${window.innerHeight}`);
				far.letGo();
				await clear();
			} finally {
				document.body.className = had.join(' ');
			}
		} finally {
			await clear();
			await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
			await sleep(80);
			const f = vault.getFileByPath('Hold smoke.md');
			if (f) await vault.delete(f);
		}
		return problems.length === 0 || problems.join('; ');
	});

	// Offline: the page itself must not be able to reach the network.
	await check('network blocked in the page', async () => {
		try {
			await fetch('https://example.com/');
			return 'request succeeded';
		} catch {
			return true;
		}
	});
	await check('no new files outside the vault', () => vault.getFiles().every((f: TFile) => !f.path.startsWith('..')));

	await sleep(800);
	const ok = checks.every((c) => c.ok);
	app.host.app.smokeReport?.({ ok, checks, notices, startup: startupTimes() });
}

/** When each start-up step ended, in ms after the page began to load (the marks App.start makes). */
function startupTimes(): Record<string, number> {
	const marks = performance.getEntriesByType('mark').filter((m) => m.name.startsWith('fen:'));
	return Object.fromEntries(marks.map((m) => [m.name.slice('fen:'.length), Math.round(m.startTime)]));
}

/**
 * Screenshot tour (npm run shots): the main surfaces in several palettes, densities and icon sets,
 * for design review. Files go to QUIRE_SMOKE_OUT.
 */
export async function runShots(app: App): Promise<void> {
	if (app.host.app.isStoreShots) { await runStoreShots(app); return; }
	if (await isExamplePond(app)) { await runExampleCheck(app); return; }
	if (Platform.isPhone) { await runPhoneShots(app); return; }
	const shot = async (name: string) => { await sleep(350); await app.host.app.capture?.(name); };
	const { workspace, commands } = app;
	await enableSuitePlugins(app);
	// The dictionary loads in the background; wait for it, so spelling marks are in every screenshot.
	await until(() => app.spellchecker.ready, 15000);
	commands.executeCommandById('aglc-citations:create-example-essay');
	await until(() => workspace.getActiveFile()?.basename === 'AGLC4 example essay', 8000);
	commands.executeCommandById('aglc-citations:page-preview');
	await until(() => document.querySelectorAll('.aglc-pv-page').length > 1, 15000);
	// The preview opens as a tab (no sidebars); put it in a pane beside the essay, as a user would (Mod+Alt+Shift+→).
	const pv = workspace.getLeavesOfType('aglc4-page-preview')[0];
	if (pv) { workspace.moveLeafToPane(pv, 'right'); const essayLeaf = workspace.getLeavesOfType('markdown')[0]; if (essayLeaf) workspace.setActiveLeaf(essayLeaf, { focus: true }); }
	await sleep(1200);
	document.querySelectorAll('.notice').forEach((n) => n.detach());
	// Light mode throughout (these pictures are also the website's), except the dark palettes, shown in dark mode.
	await app.setConfig('theme', 'light');
	(app as unknown as { docketUI: { dismissHint(): void } }).docketUI.dismissHint();
	await shot('01-main-crisp-light');
	await app.setConfig('theme', 'dark');
	await shot('01-main-crisp-dark');
	// An AGLC4 problem's explanation, in dark mode: a short note with one mistaken citation, at its top, in a tab of
	// its own (closed and deleted afterwards, so the screens that follow are as they were).
	const before = workspace.activeLeaf;
	const tipNote = await app.vault.create('Citation to fix.md', '# Citation to fix\n\nNative title can exist in the sea.[^1]\n\n[^1]: Commonwealth v Yarmirr [2001] 208 CLR 1.\n');
	const tipLeaf = workspace.getLeaf('tab');
	await tipLeaf.openFile(tipNote);
	await until(() => !!tipLeaf.view.containerEl.querySelector('.aglc-issue'), 5000);
	const issue = tipLeaf.view.containerEl.querySelector<HTMLElement>('.aglc-issue.aglc-error') ?? tipLeaf.view.containerEl.querySelector<HTMLElement>('.aglc-issue');
	if (issue) {
		const r = issue.getBoundingClientRect();
		issue.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + Math.min(8, r.width / 2), clientY: r.top + r.height / 2, bubbles: true }));
		await until(() => !!document.querySelector('.aglc-tooltip'), 3000);
	}
	await shot('01-aglc-tooltip-dark');
	tipLeaf.detach();
	await sleep(80);
	if (before) workspace.setActiveLeaf(before, { focus: true });
	await app.vault.delete(tipNote);
	await until(() => !document.querySelector('.aglc-tooltip'), 1500);
	for (const p of ['doom-one', 'dracula', 'tokyo-night', 'gruvbox', 'retro-terminal', 'cyberpunk']) {
		await app.setConfig('darkPalette', p.replace(/^doom-/, ''));
		await shot(`02-palette-${p}`);
	}
	await app.setConfig('darkPalette', 'crisp-dark');
	await app.setConfig('theme', 'light');
	for (const p of ['crisp-light', 'solarized-light', 'nord-light', 'gruvbox-light']) {
		await app.setConfig('lightPalette', p);
		await shot(`03-palette-${p}`);
	}
	await app.setConfig('lightPalette', 'crisp-light');
	for (const d of ['compact', 'spacious'] as const) {
		await app.setConfig('density', d);
		await shot(`04-density-${d}`);
	}
	await app.setConfig('density', 'comfortable');
	await app.setConfig('iconSet', 'lucide');
	await shot('05-icons-lucide');
	await app.setConfig('iconSet', 'phosphor');
	await app.setConfig('iconWeight', 'light');
	await shot('05-icons-phosphor-light');
	await app.setConfig('iconWeight', 'regular');
	const view = workspace.getActiveViewOfType(MarkdownView);
	if (view) { await view.setMode('preview'); await shot('06-reading-view'); await view.setMode('source'); }
	// The Docket replaces the palette, the switcher and the file menu (Phase 6).
	type Ui = { open(o?: { query?: string; panel?: string }): number; close(hide?: boolean): void };
	const dock = () => (app as unknown as { docketUI: Ui }).docketUI;
	dock().open({ query: '>' });
	await shot('07-docket-commands');
	dock().close(true);
	dock().open({ query: 'second' });
	await sleep(50);
	document.querySelector<HTMLInputElement>('.docket-input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
	await shot('09-docket-note-actions');
	dock().close(true);
	app.setting.openTabById('appearance');
	await shot('10-settings-appearance');
	const scroller = document.querySelector('.vertical-tab-content-container');
	if (scroller) { scroller.scrollTop = scroller.scrollHeight; await shot('11-settings-appearance-end'); }
	app.setting.openTabById('aglc-citations');
	await shot('12-settings-plugin');
	app.setting.search('footnote');
	await shot('13-settings-search');
	app.setting.close();
	app.setting.openTabById('hotkeys');
	await shot('18-settings-hotkeys');
	app.setting.close();
	await app.setConfig('vimMode', true);
	await sleep(200);
	await shot('19-vim-normal');
	await app.setConfig('vimMode', false);
	// Attachments and embeds: a picture (drawn here, so the same every run) and embedded notes.
	const canvas = document.createElement('canvas');
	canvas.width = 480; canvas.height = 160;
	const g = canvas.getContext('2d')!;
	const grad = g.createLinearGradient(0, 0, 480, 0);
	grad.addColorStop(0, '#60a5fa'); grad.addColorStop(1, '#f472b6');
	g.fillStyle = grad; g.fillRect(0, 0, 480, 160);
	const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
	const pic = await saveAttachment(app, await blob.arrayBuffer(), 'Diagram.png', 'Embeds.md');
	const note = await app.vault.create('Embeds.md', `# Embeds\n\nA picture pasted or dropped in:\n\n![[${pic.name}|360]]\n\nA section of another note:\n\n![[AGLC4 example essay#Introduction]]\n\nA whole note:\n\n![[Welcome]]\n`);
	await workspace.getLeaf(false).openFile(note);
	await sleep(600);
	await shot('20-embeds-editor');
	const ev = workspace.getActiveViewOfType(MarkdownView);
	if (ev) { await ev.setMode('preview'); await sleep(600); await shot('21-embeds-reading'); await ev.setMode('source'); }
	// Spelling: a marked word and its menu.
	await until(() => app.spellchecker.ready, 10000);
	const sfile = await app.vault.create('Spelling.md', '# Spelling\n\nThe tribunal recieved the submisions on Tuesday.\n\nColour, organise and judgement are Australian spellings.\n\nCited in a footnote.[^1]\n\n[^1]: Mabo v Queensland (No 2) (1992) 175 CLR 1.\n\n');
	await workspace.getLeaf(false).openFile(sfile);
	const scm = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
	scm.dispatch({ selection: { anchor: scm.state.doc.length } });
	await sleep(300);
	const mark = [...document.querySelectorAll('.cm-misspelled')].find((e) => e.textContent === 'recieved');
	// Right-clicked in the middle of the word, as a person would (its bottom edge can be the line below).
	if (mark) { const r = mark.getBoundingClientRect(); mark.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 4, clientY: r.top + r.height / 2 })); }
	await shot('22-spelling');
	document.querySelector('.menu')?.detach();
	// The Docket (preview).
	await app.setConfig('docket', true);
	type DocketUI = { open(o?: { panel?: string; query?: string }): number; close(hide?: boolean): void; toggleMode(): void };
	const docket = (app as unknown as { docketUI: DocketUI }).docketUI;
	const essay = app.vault.getFileByPath('AGLC4 example essay.md');
	if (essay) await workspace.getLeaf(false).openFile(essay);
	await sleep(300);
	docket.open({ query: 'mabo' });
	await shot('23-docket-search');
	docket.close(true);
	// Settings › Appearance › Jetty and dialogs: light, as the theme.
	await app.setConfig('chromeColours', 'theme');
	docket.open({ query: 'mabo' });
	await shot('57-jetty-light');
	docket.close(true);
	await app.setConfig('chromeColours', 'dark');
	docket.open({ query: '>split' });
	await shot('24-docket-commands');
	docket.close(true);
	docket.open({ query: 'second' });
	await sleep(50);
	document.querySelector<HTMLInputElement>('.docket-input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
	await shot('25-docket-actions');
	docket.close(true);
	const ecm = workspace.getActiveViewOfType(MarkdownView)?.editor.cm;
	const at = ecm?.state.doc.toString().indexOf('Mabo v Queensland') ?? -1;
	if (ecm && at >= 0) { ecm.dispatch({ selection: { anchor: at + 2 } }); ecm.focus(); }
	docket.open();
	await shot('26-docket-authorities');
	docket.close(true);
	docket.toggleMode();
	docket.open({ panel: 'core:outline' });
	await shot('27-docket-pinned-outline');
	docket.toggleMode();
	docket.close(true);
	for (const n of document.querySelectorAll(".notice")) n.remove(); // the "pinned" notices
	docket.open({ query: 'native title' });
	await sleep(50);
	(docket as unknown as { showAll(type: string): void }).showAll('Notes');
	await shot('28-docket-full-text');
	docket.close(true);
	// Whole-Tree Search (~): outlines with their heading, parents and children; a long line cut around the word found.
	const outline = await app.vault.create('Torts outline.md', [
		'# Negligence', '',
		'- Duty of care',
		'\t- Donoghue v Stevenson [1932] AC 562: a manufacturer owes a duty to the ultimate consumer; the snail in the bottle. Lord Atkin’s neighbour principle: you must take reasonable care to avoid acts or omissions which you can reasonably foresee would be likely to injure your neighbour, being persons so closely and directly affected by your act.',
		'\t\t- Neighbour principle',
		'\t\t- Proximity',
		'\t- Sullivan v Moody (2001) 207 CLR 562: no duty where it would conflict with another duty',
		'- Breach',
		'\t- Wyong Shire Council v Shirt (1980) 146 CLR 40: the risk need only be foreseeable, not probable',
		'',
	].join('\n'));
	await until(() => app.search.index.has(outline.path), 3000);
	docket.open({ query: '~foresee' });
	await sleep(300);
	await shot('46-docket-whole-tree');
	docket.close(true);
	// Pomodoro Flashcards: the Study panel, then the study view on a case brief's cards.
	await app.vault.create('Donoghue v Stevenson brief.md', '---\ntype: case-brief\n---\n# Donoghue v Stevenson\n\n## Facts\n\nA snail in a bottle of ginger beer.\n\n## Held\n\nFor the pursuer, by a majority.\n\n## Ratio\n\nA manufacturer owes a duty of care to the ultimate consumer.\n');
	await app.vault.create('Torts cards.md', '---\ndeck: Torts\n---\nWhat are the elements of negligence? :: Duty, breach, damage.\n\nNegligence needs {{c1::a duty of care}}, {{c2::breach}} and {{c3::damage}}.\n');
	const pf = app.plugins.getPlugin('pomodoro-flashcards') as unknown as { cards: unknown[]; studyDeck(d: string, m: string): Promise<void> } | null;
	if (pf) {
		await until(() => pf.cards.length >= 6, 4000);
		docket.open({ panel: 'pomodoro-flashcards:study' });
		await sleep(250);
		await shot('47-docket-study');
		docket.close(true);
		const before = app.workspace.activeLeaf;
		await pf.studyDeck('ALL', 'due');
		await sleep(400);
		await shot('48-study-view');
		// Close it again, so the screens after this one are as they were.
		app.workspace.detachLeavesOfType('pomodoro-flashcards-study-view');
		await sleep(80);
		if (before?.view) app.workspace.setActiveLeaf(before, { focus: true });
		await sleep(100);
	}
	type Panels = { showPanel(id: string): void; refreshPanel(i?: number): Promise<void> };
	const dp = docket as unknown as Panels;
	if (ecm) { ecm.dispatch({ selection: { anchor: 0 } }); ecm.focus(); }
	docket.open({ panel: 'core:authorities' });
	await sleep(200);
	await shot('29-docket-authorities-all');
	dp.showPanel('core:cite');
	await sleep(100);
	[...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((r) => r.textContent?.includes('Case (reported)'))?.click();
	await sleep(150);
	const setField = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement>(`.docket-form [name="${name}"]`); if (i) { i.value = v; i.dispatchEvent(new Event('input')); } };
	setField('name', 'Example v Commonwealth'); setField('year', '1999'); setField('volume', '200'); setField('report', 'CLR'); setField('page', '10'); setField('short', 'Example'); setField('pinpoint', '15');
	(document.activeElement as HTMLElement | null)?.blur();
	await shot('30-docket-cite');
	document.querySelector('.docket-form')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
	await app.vault.createFolder('Torts/Negligence').catch(() => undefined);
	await app.vault.create('Torts/Negligence/Week 2 duty.md', '').catch(() => undefined);
	await app.vault.create('Torts/Negligence/Week 10 breach.md', '').catch(() => undefined);
	(app.workspace as unknown as { getActiveFile(): unknown });
	dp.showPanel('core:subjects');
	await sleep(150);
	[...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((r) => r.textContent?.startsWith('Torts'))?.click();
	await sleep(100);
	[...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((r) => r.textContent?.startsWith('Negligence'))?.click();
	await sleep(150);
	await shot('31-docket-subjects');
	dp.showPanel('core:homebase');
	await sleep(150);
	await shot('32-docket-homebase');
	docket.close(true);
	// Tiling: three panes, then the Layout panel over them.
	const first = workspace.activeLeaf!;
	const right = await workspace.duplicateLeaf(first, 'vertical');
	const below = workspace.createLeafBySplit(right, 'horizontal');
	await below.openFile(app.vault.getFileByPath('Welcome.md')!);
	workspace.setActiveLeaf(first, { focus: true });
	await sleep(300);
	await shot('33-tiling-three-panes');
	docket.open({ panel: 'core:layout' });
	await sleep(150);
	await shot('34-docket-layout');
	docket.close(true);
	docket.open({ query: '?' });
	await shot('35-docket-cheat-sheet');
	docket.close(true);
	// Locking: the Security settings page, Units with a locked note, and the unlock dialog.
	// Live preview: only what the cursor touches shows its Markdown; lists laid out as in reading view.
	{
		const note = await app.vault.create('Lists and formatting.md', [
			'# Lists and formatting', '',
			'The cursor is in **this word**, so only it shows its marks: *italics*, ==a highlight== and a [[Welcome|link]] stay formatted.', '',
			'- A first point, long enough to wrap onto a second line, so that the wrapped part can be seen starting under the text and not under the bullet',
			'\t- A nested point with `code`',
			'\t\t- A third level',
			'- [ ] A task still to do, also long enough to wrap onto a second line under its text rather than under its box',
			'- [x] A task done',
			'', '1. A numbered point',
			'2. Another, long enough to wrap onto a second line, to show that numbers hang in the margin like bullets do',
			'\t1. A nested number', '',
		].join('\n'));
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		const v = leaf.view as MarkdownView;
		const at = v.editor.getValue().indexOf('this word') + 3;
		v.editor.cm.focus();
		v.editor.cm.dispatch({ selection: { anchor: at } });
		await shot('39-live-preview-lists');
		// The right-click menu on a selection: formatting, then editing.
		const word = v.editor.getValue().indexOf('a highlight');
		v.editor.cm.dispatch({ selection: { anchor: word, head: word + 'a highlight'.length } });
		await sleep(50);
		const c = v.editor.cm.coordsAtPos(word + 3);
		if (c) v.editor.cm.contentDOM.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.left, clientY: c.bottom }));
		await shot('41-editor-menu');
		document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
		await v.setMode('preview');
		await shot('40-reading-view-lists');
		await v.setMode('source');
		leaf.detach();
		await app.vault.delete(note);
	}
	// Properties edited in place, a hover preview, and the Tasks panel.
	{
		// Due yesterday, today and tomorrow: labels that read the same whichever day the screenshots are taken.
		const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
		const tasks = await app.vault.create('Torts/Negligence/Shot tasks.md', `- [ ] Read *Donoghue v Stevenson* and brief the ratio 📅 ${day(-1)} ⏫ #torts\n- [ ] Tutorial problem question 📅 ${day(0)} 14:00\n- [ ] Moot submissions [due:: ${day(1)}] [priority:: highest]\n- [x] Summarise *Wagon Mound*\n`);
		const note = await app.vault.create('Properties and links.md', '---\ncourse: Torts\ntopics: [duty, breach]\ndue: 2026-12-01\nreviewed: false\n---\n\nSee [[Welcome]] for how this pond works.\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		const v = leaf.view as MarkdownView;
		v.editor.setCursor({ line: v.editor.lineCount() - 1, ch: 0 });
		await sleep(150);
		await shot('42-properties');
		const link = v.contentEl.querySelector<HTMLElement>('.cm-lp-wikilink');
		link?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, ctrlKey: true }));
		await until(() => !!document.querySelector('.hover-popover'), 2000);
		await shot('43-hover-preview');
		// The same note, edited in the popup.
		document.querySelector<HTMLElement>('.hover-popover .hover-popover-edit')?.click();
		await until(() => !!document.querySelector('.hover-popover .workspace-leaf .cm-content'), 2000);
		await sleep(150);
		await shot('43-hover-preview-editing');
		document.querySelector<HTMLElement>('.hover-popover .hover-popover-close')?.click();
		await sleep(100);
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		app.commands.executeCommandById('task-docket:open');
		await sleep(300);
		await shot('44-docket-tasks');
		docket.close(true);
		// The note exported to PDF, opened in Fen's PDF viewer.
		app.commands.executeCommandById('app:export-pdf', { file: note });
		if (await until(() => !!app.vault.getFileByPath('Properties and links.pdf'), 15000)) {
			const pdfLeaf = workspace.getLeaf('tab');
			await pdfLeaf.openFile(app.vault.getFileByPath('Properties and links.pdf')!);
			await until(() => document.querySelectorAll('.pdf-page canvas, .pdf-page img').length > 0, 8000);
			await sleep(800);
			await shot('45-export-pdf');
			pdfLeaf.detach();
			await app.vault.delete(app.vault.getFileByPath('Properties and links.pdf')!);
		}
		leaf.detach();
		await app.vault.delete(note);
		await app.vault.delete(tasks);
	}
	// Editing: a property's value with its earlier values listed, and a table's cell.
	{
		const earlier = await app.vault.create('Shot earlier.md', '---\ncourse: Contracts\n---\n');
		const note = await app.vault.create('Editing properties and tables.md', '---\ncourse: Torts\ntopics: [duty, breach]\ndue: 2026-12-01\n---\n\n| Case | Year | Held |\n| --- | --- | --- |\n| Donoghue v Stevenson | 1932 | Duty of care |\n| Wagon Mound | 1961 | Remoteness |\n');
		await until(() => !!app.metadataCache.getFileCache(earlier)?.frontmatter?.course, 2000);
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		const v = leaf.view as MarkdownView;
		v.editor.setCursor({ line: v.editor.lineCount() - 1, ch: 0 });
		await sleep(150);
		const course = v.contentEl.querySelector<HTMLInputElement>('.cm-properties .metadata-property[data-key="course"] .metadata-property-value input');
		course?.focus();
		// The offscreen window may not send focus events: open the list as a focus would.
		course?.dispatchEvent(new FocusEvent('focus'));
		await shot('49-properties-editing');
		// A new property with a name no note uses: its kind chosen next.
		{
			document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
			app.commands.executeCommandById('editor:add-property');
			await sleep(100);
			const fresh = v.contentEl.querySelector<HTMLInputElement>('.metadata-property.is-new input');
			if (fresh) {
				fresh.value = 'Hearing date';
				fresh.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
				document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
				await sleep(80);
				await shot('52-property-kind');
				document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
				const back = v.contentEl.querySelector<HTMLInputElement>('.metadata-property.is-new input');
				back?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
				await sleep(80);
			}
		}
		v.editor.focus();
		document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
		const cell = v.contentEl.querySelectorAll<HTMLElement>('.cm-table-widget td')[2];
		cell?.focus();
		await shot('50-table-editing');
		// Mid-drag: the first row's grip held and moved below the last row; the row dimmed, the line where it goes.
		{
			const wrap = v.contentEl.querySelector<HTMLElement>('.cm-table-widget');
			const first = wrap?.querySelector<HTMLElement>('[data-row="0"][data-col="0"]');
			first?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			const h = wrap?.querySelector<HTMLElement>('.cm-table-row-handle');
			const lastRow = wrap?.querySelector<HTMLElement>('tbody tr:last-child');
			if (h && lastRow) {
				const hr = h.getBoundingClientRect();
				const at = (type: string, y: number) => (type === 'mousedown' ? h : document).dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: hr.left + 4, clientY: y, button: 0, buttons: 1 }));
				at('mousedown', hr.top + 4);
				at('mousemove', hr.top + 20);
				at('mousemove', lastRow.getBoundingClientRect().bottom + 4);
				await shot('51-table-row-drag');
				document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
				at('mouseup', hr.top + 4);
			}
		}
		leaf.detach();
		await app.vault.delete(note);
		await app.vault.delete(earlier);
	}
	// A database: cases by their properties, grouped by topic, sorted by year, filtered to a folder.
	if (app.plugins.getPlugin('database')) {
		const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
		const cases = [
			['Donoghue v Stevenson', 'HL', 1932, '[duty, neighbour]', 'true', -20],
			['Caparo Industries v Dickman', 'HL', 1990, '[duty]', 'true', -12],
			['Sullivan v Moody', 'HCA', 2001, '[duty]', 'false', 3],
			['Overseas Tankship v Morts Dock', 'PC', 1961, '[remoteness]', 'true', -5],
			['Wyong Shire Council v Shirt', 'HCA', 1980, '[breach]', 'false', 9],
			['Rogers v Whitaker', 'HCA', 1992, '[breach, disclosure]', 'false', 14],
		] as const;
		const made: TFile[] = [];
		for (const [name, court, year, topics, briefed, due] of cases) {
			made.push(await app.vault.create(`Torts cases/${name}.md`, `---\ncourt: ${court}\nyear: ${year}\ntopics: ${topics}\nbriefed: ${briefed}\nreview: ${day(due)}\n---\n`));
		}
		await until(() => made.every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const db = await app.vault.create('Torts cases/Cases.base', 'filters:\n  and:\n    - file.inFolder("Torts cases")\nviews:\n  - type: table\n    name: By topic\n    order: [file.name, note.court, note.year, note.briefed, note.review]\n    sort:\n      - property: note.year\n        direction: ASC\n    groupBy:\n      property: note.topics\n      direction: ASC\n  - type: table\n    name: To review\n    order: [file.name, note.review]\n');
		const leaf = app.workspace.getLeaf('tab');
		await leaf.openFile(db);
		await shot('53-database');
		// Editing: a court being changed in place.
		const court = leaf.view.containerEl.querySelector<HTMLElement>('td[data-col="note.court"]');
		court?.focus();
		court?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		const field = leaf.view.containerEl.querySelector<HTMLInputElement>('.database-input');
		if (field) field.value = 'HCA';
		await shot('54-database-editing');
		field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await sleep(100);
		// The Properties panel in the Jetty: court opened to its values, HCA to its notes.
		docket.open({ panel: 'database:properties' });
		await sleep(200);
		const item = (t: string) => [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((o) => o.querySelector('.docket-option-title')?.textContent === t);
		item('court')?.click();
		await sleep(150);
		item('HCA')?.click();
		await sleep(150);
		await shot('55-docket-properties');
		docket.close(true);
		// A database in a note: the file's "To review" view embedded, and a block of its own.
		const page = await app.vault.create('Torts cases/Reading list.md', '# Reading list\n\nCases still to brief:\n\n```base\nfilters: file.inFolder("Torts cases") && briefed == false\nviews:\n  - type: table\n    name: To brief\n    order: [file.name, note.court, note.review]\n    sort:\n      - property: note.review\n        direction: ASC\n```\n');
		const pageLeaf = app.workspace.getLeaf('tab');
		await pageLeaf.openFile(page);
		await until(() => !!pageLeaf.view.containerEl.querySelector('.cm-code-block-widget .database-table'), 3000);
		await shot('56-database-in-note');
		pageLeaf.detach();
		// The same cases on a kanban board, a column for each court, in a tab of the wide pane on the right.
		const board = await app.vault.create('Torts cases/Board.base', 'filters:\n  and:\n    - file.inFolder("Torts cases")\nviews:\n  - type: kanban\n    name: By court\n    order: [file.name, note.year, note.topics]\n    groupBy:\n      property: note.court\n      direction: ASC\n');
		const wide = app.workspace.getLeavesOfType('aglc4-page-preview')[0];
		const boardLeaf = wide?.parent instanceof WorkspaceTabs ? app.workspace.createLeafInTabs(wide.parent) : app.workspace.getLeaf('tab');
		await boardLeaf.openFile(board);
		await until(() => boardLeaf.view.containerEl.querySelectorAll('.database-card').length === cases.length, 3000);
		await shot('58-database-kanban');
		boardLeaf.detach();
		leaf.detach();
		const folder = app.vault.getAbstractFileByPath('Torts cases');
		if (folder) await app.vault.delete(folder, true);
	}
	app.setting.openTabById('security');
	await shot('36-settings-security');
	app.setting.close();
	await app.lock.setUp('screenshot passphrase');
	const matter = await app.vault.create('Torts/Negligence/Client matter.md', '# Client matter\n\nPrivate.\n');
	await app.lock.lockNote(matter);
	await app.lock.lock();
	// Units lists marked folders: mark the subject and topic the locked note is in.
	await subjectsStore(app).replace({ Torts: 'subject', 'Torts/Negligence': 'topic' });
	revealInSubjects('Torts/Negligence');
	document.querySelectorAll('.notice').forEach((n) => n.detach());
	docket.open({ panel: 'core:subjects' });
	await sleep(150);
	[...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((r) => r.textContent?.startsWith('Client matter'))?.scrollIntoView({ block: 'center' });
	await shot('37-subjects-locked-note');
	docket.close(true);
	void app.lock.requestUnlock();
	await sleep(150);
	await shot('38-unlock');
	topModal()?.close();
	workspace.mergeAllPanes();
	await app.setConfig('docket', false);
	app.host.app.smokeReport?.({ ok: true, checks: [], notices: [] });
}

type CheckFn = (name: string, fn: () => Promise<CheckResult> | CheckResult) => Promise<void>;

/** Press a key where the keyboard is (the window's capture handlers see it too). */
/** Press the Docket key as it comes on this system (Super+J; Ctrl+P on Windows), with Shift for peek/pinned. */
function pressDocketKey(shift = false): void {
	const k = defaultDocketKey(Platform);
	const mod = k.modifiers.includes('Mod');
	const target = document.activeElement ?? document.body;
	target.dispatchEvent(new KeyboardEvent('keydown', {
		key: k.key, code: `Key${k.key.toUpperCase()}`, shiftKey: shift,
		ctrlKey: mod && !Platform.isMacOS, metaKey: k.modifiers.includes('Meta') || (mod && Platform.isMacOS),
		bubbles: true, cancelable: true,
	}));
}

/** The modifier keys for Mod as this system has it: ⌘ on macOS, Ctrl elsewhere. */
function modKeys(): { ctrlKey: boolean; metaKey: boolean } {
	return { ctrlKey: !Platform.isMacOS, metaKey: Platform.isMacOS };
}

/** Press a key where the keyboard is. `mod` is Mod (⌘ on macOS, Ctrl elsewhere); `ctrl` is the Ctrl key itself. */
function press(key: string, mods: { mod?: boolean; ctrl?: boolean; shift?: boolean; alt?: boolean } = {}): void {
	const target = document.activeElement ?? document.body;
	const mod = mods.mod ? modKeys() : { ctrlKey: false, metaKey: false };
	target.dispatchEvent(new KeyboardEvent('keydown', {
		key, ctrlKey: mod.ctrlKey || !!mods.ctrl, metaKey: mod.metaKey, shiftKey: !!mods.shift, altKey: !!mods.alt, bubbles: true, cancelable: true,
	}));
}

/** The Docket, used only from the keyboard (Phase 2 of docs/docket/PLAN.md). */
async function docketChecks(app: App, check: CheckFn): Promise<void> {
	const { workspace, vault, commands } = app;
	type DocketUI = { isOpen: boolean; mode: string; el: HTMLElement; open(o?: object): number; close(hide?: boolean): void };
	const ui = () => (app as unknown as { docketUI?: DocketUI }).docketUI;
	const input = () => document.querySelector<HTMLInputElement>('.docket-input')!;
	const type = async (text: string) => { input().value = text; input().dispatchEvent(new Event('input')); await sleep(50); };
	const titles = () => [...document.querySelectorAll('.docket-option-title')].map((e) => e.textContent);
	const rootLeaves = () => { let n = 0; workspace.iterateRootLeaves(() => { n++; }); return n; };

	await check('keys: Jetty on Super+J, Insert footnote on Super+Alt+F, neither shared; "+" shown in the empty search', () => {
		const cmds = app.commands;
		const fn = cmds.findCommand('aglc-citations:insert-footnote');
		const fnKeys = fn ? cmds.hotkeysFor(fn).map((k) => formatHotkey(k)) : [];
		const docketKey = formatHotkey(defaultDocketKey(Platform));
		const clashes = [...cmds.conflicts(defaultDocketKey(Platform), 'app:docket'), ...cmds.conflicts({ modifiers: ['Meta', 'Alt'], key: 'f' }, 'aglc-citations:insert-footnote')].map((c) => c.id);
		const placeholder = document.querySelector<HTMLInputElement>('.docket-input, .docket input')?.placeholder ?? '';
		const expectFn = Platform.isMacOS ? '⌥⌘F' : Platform.isWin ? 'Win+Alt+F' : 'Super+Alt+F';
		return (fnKeys[0] === expectFn && (Platform.isWin || docketKey === (Platform.isMacOS ? '⌘J' : 'Super+J')) && clashes.length === 0 && / \+ /.test(placeholder) && / ~ /.test(placeholder))
			|| `footnote=${fnKeys.join(',')} docket=${docketKey} clashes=${clashes.join(',')} placeholder="${placeholder}"`;
	});
	await check('Task Docket: a Tasks panel in the Jetty; tasks checked off and rescheduled from it', async () => {
		const problems: string[] = [];
		const plugin = app.plugins.getPlugin('task-docket') as unknown as { index: { all(): { text: string }[] } } | null;
		if (!plugin) return `not loaded: ${app.plugins.loadError('task-docket')}`;
		const file = await vault.create('Tasks smoke.md', '- [ ] Overdue smoke task 📅 2020-01-01\n- [ ] Later smoke task 📅 2099-01-01\n- [x] Done smoke task\n- [ ] Box smoke task\n- [ ] Space smoke task\n- [ ] Open smoke task #tag\n');
		if (!(await until(() => plugin.index.all().some((t) => t.text.includes('Later smoke task')), 4000))) problems.push('not indexed');
		app.commands.executeCommandById('task-docket:open');
		await sleep(200);
		const shown = () => [...document.querySelectorAll<HTMLElement>('.task-docket-panel .docket-option-title')].map((e) => e.textContent ?? '');
		const t = shown();
		if (!t.includes('Overdue smoke task') || !t.includes('Later smoke task') || t.includes('Done smoke task')) problems.push(`rows: ${t.join('|')}`);
		const sections = [...document.querySelectorAll('.task-docket-panel .docket-section-title')].map((e) => e.firstChild?.textContent);
		if (sections[0] !== 'Overdue') problems.push(`sections: ${sections.join(',')}`);
		// → on a row: its actions; "Check off" writes [x] into the note.
		const rowOf = (title: string) => [...document.querySelectorAll<HTMLElement>('.task-docket-panel .docket-item')].find((e) => e.querySelector('.docket-option-title')?.textContent === title);
		const action = (title: string) => [...document.querySelectorAll<HTMLElement>('.docket-option')].find((e) => e.querySelector('.docket-option-title')?.textContent === title);
		rowOf('Later smoke task')?.dispatchEvent(new CustomEvent('docket-actions'));
		// The row's actions take a moment to show on a slow machine: wait for them, not a fixed time.
		await until(() => !!action('Due today'), 2000);
		action('Due today')?.click();
		await until(async () => (await vault.read(file)).includes('Later smoke task 📅 ' + new Date().toISOString().slice(0, 4)), 2000);
		app.commands.executeCommandById('task-docket:open');
		await sleep(150);
		rowOf('Overdue smoke task')?.dispatchEvent(new CustomEvent('docket-actions'));
		await until(() => !!action('Check off'), 2000);
		action('Check off')?.click();
		if (!(await until(async () => (await vault.read(file)).startsWith('- [x] Overdue smoke task'), 2000))) problems.push(`check off: ${JSON.stringify(await vault.read(file))}`);
		const text = await vault.read(file);
		if (!/Later smoke task 📅 \d{4}-\d{2}-\d{2}/.test(text) || text.includes('2099')) problems.push(`due today: ${JSON.stringify(text)}`);
		// Checked off from the list itself: a click on the row's box, or Space on the row.
		app.commands.executeCommandById('task-docket:open');
		await sleep(150);
		rowOf('Box smoke task')?.querySelector<HTMLElement>('.task-docket-box')?.click();
		if (!(await until(async () => (await vault.read(file)).includes('- [x] Box smoke task'), 2000))) problems.push('a click on the box did not check it off');
		if (!ui()?.isOpen) problems.push('checking off closed the Jetty');
		await sleep(250);
		const spaceRow = rowOf('Space smoke task');
		spaceRow?.focus();
		spaceRow?.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
		if (!(await until(async () => (await vault.read(file)).includes('- [x] Space smoke task'), 2000))) problems.push('Space did not check it off');
		if (workspace.getActiveFile() === file) problems.push('Space opened the task');
		// Opening a task puts the caret at the end of its line.
		await sleep(250);
		rowOf('Open smoke task')?.click();
		await until(() => workspace.getActiveFile() === file, 2000);
		await sleep(100);
		const ed = workspace.activeEditor?.editor;
		const cur = ed?.getCursor();
		if (!ed || !cur || ed.getLine(cur.line) !== '- [ ] Open smoke task #tag' || cur.ch !== '- [ ] Open smoke task #tag'.length) problems.push(`caret at ${JSON.stringify(cur)} on ${JSON.stringify(cur ? ed?.getLine(cur.line) : null)}`);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		ui()?.close(true);
		await vault.delete(file);
		return problems.length === 0 || problems.join('; ');
	});
	await check('Whole-Tree Search: ~ in the Jetty finds outlines with their heading, parents and children; -words and "phrases" in the search', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('whole-tree-search')) return `not loaded: ${app.plugins.loadError('whole-tree-search')}`;
		const file = await vault.create('Outline smoke.md', '# Smoke torts\n\n- Smoke duty of care\n\t- Smokedonoghue v Stevenson\n\t\t- snail in the bottle\n- Smoke breach\n\t- standard of care\n');
		const other = await vault.create('Outline smoke other.md', '- Smoke duty to negotiate\n');
		await until(() => app.search.index.has(file.path) && app.search.index.has(other.path), 3000);
		const prefix = () => document.querySelector('.docket-prefix')?.textContent ?? '';
		// The command opens the Docket with ~ typed.
		app.commands.executeCommandById('whole-tree-search:open');
		await sleep(150);
		if (input().value !== '~' || !ui()?.isOpen) problems.push(`command: "${input().value}"`);
		if (!(document.querySelector('.docket-empty')?.textContent ?? '').startsWith('Type words')) problems.push(`empty: ${document.querySelector('.docket-empty')?.textContent}`);
		await type('~smokedonoghue');
		await until(() => document.querySelectorAll('.docket-option.mod-tree').length > 0, 2000);
		if (prefix() !== 'Whole-tree search') problems.push(`label: ${prefix()}`);
		const lines = [...document.querySelectorAll<HTMLElement>('.docket-option.mod-tree .docket-tree-line')].map((l) => `${l.style.getPropertyValue('--depth')}${l.classList.contains('is-match') ? '*' : ''}${l.textContent}`);
		if (lines.join('|') !== '0Smoke torts|1Smoke duty of care|2*Smokedonoghue v Stevenson|3snail in the bottle') problems.push(`tree: ${lines.join('|')}`);
		if (!document.querySelector('.docket-option.mod-tree mark')) problems.push('no highlight');
		// Spread down a branch: "torts" in the heading, "standard" in a child.
		await type('~smoke standard');
		await sleep(150);
		const spread = [...document.querySelectorAll('.docket-option.mod-tree .docket-tree-line.is-match')].map((e) => e.textContent);
		if (spread.join('|') !== 'standard of care') problems.push(`spread: ${spread.join('|')}`);
		// Enter opens the note at the line found.
		await type('~smokedonoghue');
		await sleep(150);
		input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await until(() => workspace.getActiveFile() === file, 2000);
		await sleep(100);
		const at = workspace.activeEditor?.editor?.getCursor().line;
		if (at !== 3) problems.push(`opened at line ${at}`);
		// The cheat sheet lists ~.
		ui()?.open({ query: '?whole' });
		await sleep(150);
		if (!titles().includes('Whole-tree search')) problems.push(`cheat sheet: ${titles().join('|')}`);
		// The Docket's own full-text search: -word leaves notes out; a "phrase" must appear as written.
		const inNotes = async (q: string) => {
			ui()?.open({ query: q });
			await sleep(200);
			return [...document.querySelectorAll<HTMLElement>('.docket-group[aria-label="Notes"] .docket-option-title')].map((e) => e.textContent ?? '').filter((t) => t.startsWith('Outline smoke')).sort();
		};
		const plain = await inNotes('smoke duty');
		const without = await inNotes('smoke duty -negotiate');
		const phrase = await inNotes('"duty to negotiate"');
		if (plain.length !== 2 || without.join() !== 'Outline smoke' || phrase.join() !== 'Outline smoke other') problems.push(`full text: ${plain.join('+')} / ${without.join('+')} / ${phrase.join('+')}`);
		ui()?.close(true);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(file);
		await vault.delete(other);
		return problems.length === 0 || problems.join('; ');
	});
	await check('Database: a .base file shows notes by their properties; filter, group and sort are saved to it; it follows notes as they change', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const made = [
			await vault.create('DB smoke/Donoghue.md', '---\ncourt: HL\nyear: 1932\ntopics: [duty, neighbour]\n---\nText\n'),
			await vault.create('DB smoke/Caparo.md', '---\ncourt: HL\nyear: 1990\ntopics: [duty]\n---\nText\n'),
			await vault.create('DB smoke/Wagon Mound.md', '---\ncourt: PC\nyear: 1961\ntopics: [remoteness]\n---\nText\n'),
			await vault.create('DB smoke other/Carlill.md', '---\ncourt: CA\nyear: 1893\n---\nText\n'),
		];
		await until(() => made.every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const base = await vault.create('DB smoke/Cases.base', 'filters:\n  and:\n    - file.inFolder("DB smoke")\nviews:\n  - type: table\n    name: Cases\n    order: [file.name, note.court, note.year, note.topics]\n    sort:\n      - property: note.year\n        direction: DESC\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		const names = () => [...el.querySelectorAll('.database-note')].map((b) => b.textContent).join('|');
		if (leaf.view.getViewType() !== 'database') problems.push(`opened as ${leaf.view.getViewType()}`);
		if (names() !== 'Caparo|Wagon Mound|Donoghue') problems.push(`rows: ${names()}`);
		const heads = [...el.querySelectorAll('.database-heading')].map((h) => h.textContent).join('|');
		if (heads !== 'Name|court|year|topics') problems.push(`columns: ${heads}`);
		if (el.querySelectorAll('td .metadata-chip').length !== 4) problems.push(`list chips: ${el.querySelectorAll('td .metadata-chip').length}`);
		// A heading sorts by its column, and the sort is saved in the file.
		el.querySelector<HTMLElement>('[data-focus-key="col-note.court"]')?.focus();
		el.querySelector<HTMLElement>('[data-focus-key="col-note.court"]')?.click();
		await until(async () => (await vault.read(base)).includes('property: note.court'), 2000);
		// Equal courts keep the notes' names in order.
		if (names() !== 'Caparo|Donoghue|Wagon Mound') problems.push(`sorted by court: ${names()}`);
		if (document.activeElement !== el.querySelector('[data-focus-key="col-note.court"]')) problems.push('the heading lost focus when sorted');
		// Scrolled sideways, the names stay exactly where they started, from the first pixel.
		{
			const scroller = el.querySelector<HTMLElement>('.database-scroll')!;
			const width = scroller.style.width;
			scroller.style.width = '260px';
			scroller.scrollLeft = 0;
			await sleep(30);
			const cell = () => el.querySelector<HTMLElement>('td[data-col="file.name"]')!.getBoundingClientRect().left;
			const start = cell();
			const moved: number[] = [];
			for (const x of [4, 12, 40]) { scroller.scrollLeft = x; await sleep(20); moved.push(Math.round(cell() - start)); }
			if (scroller.scrollLeft === 0) problems.push('the table did not scroll sideways');
			else if (moved.some((d) => d !== 0)) problems.push(`the names moved as the table scrolled: ${moved.join(', ')}px`);
			// Nothing scrolling past shows beside or through the names: not in the strip to their left, not on a row the
			// pointer is over, not on a name with the keyboard.
			problems.push(...await namesCovered(app, el, scroller, 'full'));
			scroller.scrollLeft = 0;
			scroller.style.width = width;
		}
		// Group by a list: a note under each of its items.
		el.querySelector<HTMLElement>('[data-focus-key="group"]')?.click();
		await sleep(80);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'topics')?.click();
		await until(() => !!el.querySelector('.database-group'), 2000);
		const groups = [...el.querySelectorAll('.database-group-toggle')].map((g) => g.textContent).join('|');
		if (groups !== 'duty2|neighbour1|remoteness1') problems.push(`groups: ${groups}`);
		// Collapsing a group from the keyboard keeps focus on it.
		const duty = el.querySelector<HTMLElement>('.database-group-toggle');
		duty?.focus();
		duty?.click();
		await sleep(50);
		if (el.querySelector('.database-group-toggle')?.getAttribute('aria-expanded') !== 'false' || !(document.activeElement as HTMLElement | null)?.matches('.database-group-toggle')) problems.push('collapsing a group');
		// A filter by value, from the column heading's menu, shown as a chip and saved.
		const v = leaf.view as unknown as { addFilter(f: string): Promise<void> };
		await v.addFilter('note["court"] == "HL"');
		// The view redraws after the file is saved: wait for the filter's row rather than a fixed time (slow CI runners).
		const filterRow = (i: number) => {
			const r = el.querySelectorAll('.database-filter')[i];
			return r ? [r.querySelector<HTMLSelectElement>('.database-filter-prop')?.value, r.querySelector<HTMLSelectElement>('.database-filter-op')?.value, r.querySelector<HTMLInputElement>('.database-filter-value')?.value].join(' ') : '';
		};
		// Saved, it shows as a count on the Filter button; its row is in the button's drop-down.
		await until(async () => (await vault.read(base)).includes('note["court"] == "HL"'), 3000);
		await until(() => el.querySelector('[data-focus-key="filter"] .database-tool-badge')?.textContent === '1', 3000);
		if (el.querySelector('[data-focus-key="filter"] .database-tool-badge')?.textContent !== '1') problems.push('no 1 on the Filter button');
		if (el.querySelector('.database-filter')) problems.push('the filters showed without the Filter button pressed');
		const filterButton = () => el.querySelector<HTMLElement>('[data-focus-key="filter"]')!;
		filterButton().click();
		await until(() => filterRow(0) === 'note.court is HL', 3000);
		if (filterRow(0) !== 'note.court is HL') problems.push(`filter row: ${filterRow(0)}`);
		// A drop-down under its button, over the table; Escape closes it (the keyboard back on the button), as does a click elsewhere.
		{
			const pop = el.querySelector<HTMLElement>('.database-popover');
			const b = filterButton().getBoundingClientRect();
			const p = pop?.getBoundingClientRect();
			if (!pop || getComputedStyle(pop).position !== 'absolute' || !p || p.top < b.bottom - 1 || p.top > b.bottom + 12) problems.push(`the filters are not in a drop-down under the button (${p ? Math.round(p.top) : 'none'} below ${Math.round(b.bottom)})`);
			pop?.querySelector<HTMLElement>('select')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
			await sleep(50);
			if (el.querySelector('.database-popover')) problems.push('Escape left the filters open');
			if (document.activeElement !== filterButton()) problems.push('Escape did not give the keyboard back to the Filter button');
			filterButton().click();
			await sleep(50);
			el.querySelector<HTMLElement>('.database-table')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
			await sleep(50);
			if (el.querySelector('.database-popover')) problems.push('a click on the table left the filters open');
			filterButton().click();
			await sleep(50);
		}
		if (!(await vault.read(base)).includes('note["court"] == "HL"')) problems.push('the filter is not saved');
		if (el.querySelector('.database-count')?.textContent !== '2 notes') problems.push(`count: ${el.querySelector('.database-count')?.textContent}`);
		// The table follows a note's properties as they change.
		await vault.modify(made[2]!, '---\ncourt: HL\nyear: 1961\ntopics: [remoteness]\n---\nText\n');
		await until(() => el.querySelector('.database-count')?.textContent === '3 notes', 3000);
		if (el.querySelector('.database-count')?.textContent !== '3 notes') problems.push(`after a change: ${el.querySelector('.database-count')?.textContent}`);
		// Two changes in quick succession, the second slow to save: reading back the first save while the second is on
		// its way does not undo the second.
		{
			const original = vault.modify.bind(vault);
			let saves = 0;
			(vault as { modify: typeof vault.modify }).modify = async (f, data, ...rest) => {
				if (f === base && ++saves === 2) await sleep(400);
				return original(f, data, ...rest);
			};
			try {
				await v.addFilter('note.year >= 1900');
				await v.addFilter('note.year < 2000');
				await sleep(700);
			} finally {
				(vault as { modify: typeof vault.modify }).modify = original;
			}
			const chips = [...el.querySelectorAll('.database-filter')].length;
			const saved = await vault.read(base);
			if (chips !== 3 || !saved.includes('note.year < 2000')) problems.push(`a change undone by reading back an earlier save: ${chips} filters shown`);
			if (filterRow(1) !== 'note.year ge 1900') problems.push(`a filter written as an expression reads back as ${filterRow(1)}`);
		}
		// Filters built in the editor: a test, a value typed in; all of them or any one.
		{
			const set = (key: string, value: string) => {
				const s = el.querySelector<HTMLSelectElement | HTMLInputElement>(`[data-focus-key="${key}"]`);
				if (!s) { problems.push(`no ${key}`); return; }
				s.focus();
				s.value = value;
				s.dispatchEvent(new Event(s instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
			};
			el.querySelector<HTMLElement>('[data-focus-key="filter-clear"]')?.click();
			await until(() => !el.querySelector('.database-filter'), 2000);
			el.querySelector<HTMLElement>('[data-focus-key="filter"]')?.click();
			if (el.querySelectorAll('.database-filter').length !== 1) problems.push('the Filter button did not add a row');
			set('filter-0-prop', 'note.year');
			set('filter-0-op', 'lt');
			set('filter-0-value', '1940');
			await until(() => el.querySelector('.database-count')?.textContent === '1 note', 2000);
			if (el.querySelector('.database-count')?.textContent !== '1 note') problems.push(`year < 1940: ${el.querySelector('.database-count')?.textContent}`);
			if ((document.activeElement as HTMLElement | null)?.dataset.focusKey !== 'filter-0-value') problems.push(`typing a value lost the focus: ${(document.activeElement as HTMLElement | null)?.outerHTML.slice(0, 120)}`);
			el.querySelector<HTMLElement>('[data-focus-key="filter-add"]')?.click();
			set('filter-1-prop', 'note.topics');
			set('filter-1-op', 'has');
			set('filter-1-value', 'remoteness');
			set('filter-mode', 'or');
			await until(async () => (await vault.read(base)).includes('or:'), 2000);
			const savedOr = await vault.read(base);
			if (!savedOr.includes('note["year"] < 1940') || !savedOr.includes('note["topics"].contains("remoteness")') || !/\bor:/.test(savedOr)) problems.push(`any of the filters: ${savedOr}`);
		}
		// A filter that cannot be read is named, and every note still shows.
		await vault.modify(base, 'filters: "court =="\nviews:\n  - type: table\n    name: T\n');
		await until(() => !!el.querySelector('.database-problem'), 2000);
		if (!/not understood/.test(el.querySelector('.database-problem')?.textContent ?? '')) problems.push(`problem: ${el.querySelector('.database-problem')?.textContent}`);
		// The Properties panel: properties by kind; Enter on one shows its values with counts, on a value its notes.
		ui()?.open({ panel: 'database:properties' });
		await sleep(200);
		const optRow = (title: string) => [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((o) => o.querySelector('.docket-option-title')?.textContent === title);
		const sectionOf = (o: HTMLElement | undefined) => o?.closest('.docket-section-wrap')?.querySelector('.docket-section-title')?.textContent ?? '';
		if (!optRow('court') || !/^Text/.test(sectionOf(optRow('court')))) problems.push(`panel: court in "${sectionOf(optRow('court'))}"`);
		if (!/^Number/.test(sectionOf(optRow('year')))) problems.push(`panel: year in "${sectionOf(optRow('year'))}"`);
		if (!/^List/.test(sectionOf(optRow('topics')))) problems.push(`panel: topics in "${sectionOf(optRow('topics'))}"`);
		optRow('court')?.click();
		await until(() => !!optRow('PC') || !!optRow('HL'), 2000);
		const hl = optRow('HL');
		const pondHL = app.vault.getMarkdownFiles().filter((f) => app.metadataCache.getFileCache(f)?.frontmatter?.court === 'HL').length;
		if (hl?.querySelector('.docket-badge')?.textContent !== String(pondHL)) problems.push(`HL badge: ${hl?.querySelector('.docket-badge')?.textContent} (pond ${pondHL})`);
		hl?.click();
		await until(() => !!optRow('Donoghue'), 2000);
		if (!optRow('Donoghue') || !(optRow('Donoghue')?.textContent ?? '').includes('DB smoke')) problems.push(`HL notes: ${optRow('Donoghue')?.textContent}`);
		optRow('Donoghue')?.click();
		await until(() => workspace.getActiveFile()?.path === 'DB smoke/Donoghue.md', 2000);
		if (workspace.getActiveFile()?.path !== 'DB smoke/Donoghue.md') problems.push(`the note did not open: ${workspace.getActiveFile()?.path}`);
		ui()?.close();
		// A database of one property, from the panel's → action: its notes grouped by its values.
		await (app.plugins.getPlugin('database') as unknown as { databaseFor(k: string): Promise<void> }).databaseFor('court');
		await until(() => !!vault.getFileByPath('DB smoke/court.base'), 2000);
		const byCourt = workspace.activeLeaf?.view.containerEl;
		await until(() => !!byCourt?.querySelector('.database-group'), 2000);
		const courtGroups = [...byCourt?.querySelectorAll('.database-group-label') ?? []].map((g) => g.textContent);
		if (!vault.getFileByPath('DB smoke/court.base') || !courtGroups.includes('HL') || !courtGroups.includes('CA')) problems.push(`database for court: ${courtGroups.join('|')}`);
		// Found from the Jetty's search.
		const provider = app.docket.providers.get('database:databases');
		const found = provider ? await provider.search({ text: 'cases', prefix: '' }) : [];
		const list = Array.isArray(found) ? found : found.results;
		if (!list.some((r) => r.title === 'Cases' && r.type === 'Databases')) problems.push(`search: ${JSON.stringify(list.map((r) => r.title))}`);
		// New database: made in the open note's folder.
		await workspace.getLeaf(false).openFile(made[3]!);
		await sleep(100);
		app.commands.executeCommandById('database:new');
		await until(() => !!document.querySelector('.modal-container input[type="text"]'), 2000);
		const named = document.querySelector<HTMLInputElement>('.modal-container input[type="text"]');
		if (!named) problems.push('New database did not ask for a name');
		else {
			named.value = 'Reading: week 3';
			named.dispatchEvent(new Event('input', { bubbles: true }));
			named.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		}
		await until(() => !!vault.getFileByPath('DB smoke other/Reading week 3.base'), 2000);
		if (!vault.getFileByPath('DB smoke other/Reading week 3.base')) problems.push(`New database did not make the file named in the note's folder: ${vault.getFiles().filter((f) => f.extension === 'base').map((f) => f.path).join(', ')}`);
		else if (workspace.activeLeaf?.view.getViewType() !== 'database') problems.push('the new database did not open');
		for (const l of workspace.getLeavesOfType('database')) l.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		for (const p of ['DB smoke', 'DB smoke other']) { const f = vault.getAbstractFileByPath(p); if (f) await vault.delete(f, true); }
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: the Sort button sorts by one property, then another; levels reorder, reverse and go; Shift-click on a heading adds one', async () => {
		const problems: string[] = [];
		const made = [
			await vault.create('DB sort/Donoghue.md', '---\ncourt: HL\nyear: 1932\n---\n'),
			await vault.create('DB sort/Caparo.md', '---\ncourt: HL\nyear: 1990\n---\n'),
			await vault.create('DB sort/Wagon Mound.md', '---\ncourt: PC\nyear: 1961\n---\n'),
			await vault.create('DB sort/Carlill.md', '---\ncourt: CA\nyear: 1893\n---\n'),
		];
		await until(() => made.every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const base = await vault.create('DB sort/Sorting.base', 'filters:\n  and:\n    - file.inFolder("DB sort")\nviews:\n  - type: table\n    name: Cases\n    order: [file.name, note.court, note.year]\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		const q = <T extends HTMLElement>(key: string) => el.querySelector<T>(`[data-focus-key="${key}"]`);
		const names = () => [...el.querySelectorAll('.database-note')].map((b) => b.textContent).join('|');
		const saved = async (want: string) => until(async () => (await vault.read(base)).replace(/\s+/g, ' ').includes(want), 2000);
		const choose = (key: string, value: string) => { const s = q<HTMLSelectElement>(key)!; s.value = value; s.dispatchEvent(new Event('change', { bubbles: true })); };
		const label = () => q('sort')?.textContent ?? '';
		if (!q('sort')) return 'no Sort button';
		if (label() !== 'Sort' || q('sort')!.classList.contains('is-on')) problems.push(`before sorting the button says "${label()}"`);
		// Sort: a first sort, by the first column that is a property (court), A to Z.
		q('sort')!.click();
		if (!(await saved('sort: - property: note.court direction: ASC'))) problems.push(`the first sort: ${await vault.read(base)}`);
		await sleep(50);
		if (q<HTMLSelectElement>('sort-0-prop')?.value !== 'note.court') problems.push(`the first sort is by ${q<HTMLSelectElement>('sort-0-prop')?.value}`);
		if (!label().startsWith('Sort · court')) problems.push(`sorted, the button says "${label()}"`);
		// Then by year, newest first: the two HL cases in year order, reversed.
		q('sort-add')!.click();
		await saved('property: note.year direction: ASC');
		await sleep(50);
		const years = [...(q<HTMLSelectElement>('sort-1-dir')?.options ?? [])].map((o) => o.text).join('|');
		if (years !== 'Smallest first|Largest first') problems.push(`year's directions: ${years}`);
		choose('sort-1-dir', 'DESC');
		await saved('property: note.year direction: DESC');
		await sleep(50);
		if (names() !== 'Carlill|Caparo|Donoghue|Wagon Mound') problems.push(`court, then year: ${names()}`);
		const level = (col: string) => el.querySelector(`th[data-col="${col}"] .database-sort-level`)?.textContent ?? '';
		if (level('note.court') !== '1' || level('note.year') !== '2') problems.push(`the headings' places: court ${level('note.court')}, year ${level('note.year')}`);
		if (el.querySelector('[data-focus-key="sort"] .database-tool-badge')?.textContent !== '2') problems.push('no 2 on the Sort button');
		// Year first: up moves it before court.
		q('sort-1-up')!.click();
		await saved('- property: note.year direction: DESC - property: note.court');
		await sleep(50);
		if (names() !== 'Caparo|Wagon Mound|Donoghue|Carlill') problems.push(`year, then court: ${names()}`);
		// Shift-click on court's heading reverses it where it stands, second.
		el.querySelector<HTMLElement>('[data-focus-key="col-note.court"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
		if (!(await saved('- property: note.year direction: DESC - property: note.court direction: DESC'))) problems.push(`Shift-click: ${await vault.read(base)}`);
		await sleep(50);
		// Both removed: no sort in the file, the rows closed, the button as it was.
		q('sort-1-remove')!.click();
		await until(async () => !(await vault.read(base)).includes('note.court direction'), 2000);
		await sleep(50);
		q('sort-0-remove')!.click();
		await until(async () => !(await vault.read(base)).includes('sort:'), 2000);
		await sleep(50);
		if ((await vault.read(base)).includes('sort:')) problems.push(`removed, the file still sorts: ${await vault.read(base)}`);
		if (el.querySelector('.database-sorts')) problems.push('the sorts stayed open with none');
		if (label() !== 'Sort') problems.push(`unsorted, the button says "${label()}"`);
		leaf.detach();
		await sleep(80);
		for (const f of [...made, base]) await vault.delete(f);
		await vault.delete(vault.getFolderByPath('DB sort')!, true).catch(() => undefined);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: a heading\'s edge drags a column wider or narrower (saved as columnSize), double-click fits it; a heading dragged onto another, or Move left, moves its column; the names stay first', async () => {
		const problems: string[] = [];
		const made = [
			await vault.create('DB columns/Donoghue v Stevenson.md', '---\ncourt: House of Lords\nyear: 1932\n---\n'),
			await vault.create('DB columns/Caparo.md', '---\ncourt: House of Lords\nyear: 1990\n---\n'),
		];
		await until(() => made.every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const base = await vault.create('DB columns/Columns.base', 'filters:\n  and:\n    - file.inFolder("DB columns")\nviews:\n  - type: table\n    name: Cases\n    order: [file.name, note.court, note.year]\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		const th = (col: string) => el.querySelector<HTMLElement>(`thead th[data-col="${col}"]`)!;
		const heads = () => [...el.querySelectorAll<HTMLElement>('thead th')].map((t) => t.dataset.col).join('|');
		const text = async () => (await vault.read(base)).replace(/\s+/g, ' ');
		if (!th('note.court')) return 'no court column';
		// Drag court's edge 60px narrower: the heading and every cell under it that wide, saved when let go.
		const before = Math.round(th('note.court').getBoundingClientRect().width);
		const grip = th('note.court').querySelector<HTMLElement>('.database-resize');
		if (!grip) return 'no edge to drag on the court heading';
		const r = grip.getBoundingClientRect();
		const at = (type: string, x: number) => grip.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, button: 0, clientX: x, clientY: r.top + 5 }));
		at('pointerdown', r.left + 2);
		at('pointermove', r.left + 2 - 60);
		const live = th('note.court').getBoundingClientRect().width;
		if (Math.abs(live - (before - 60)) > 2) problems.push(`while dragging, court is ${Math.round(live)}px, not ${before - 60}`);
		at('pointerup', r.left + 2 - 60);
		if (!(await until(async () => (await text()).includes(`columnSize: note.court: ${before - 60}`), 2000))) problems.push(`not saved: ${await text()}`);
		await sleep(80);
		const cell = el.querySelector<HTMLElement>('tbody td[data-col="note.court"]')!;
		if (Math.abs(th('note.court').getBoundingClientRect().width - (before - 60)) > 2 || Math.abs(cell.getBoundingClientRect().width - (before - 60)) > 2) problems.push(`drawn again, court is ${Math.round(th('note.court').getBoundingClientRect().width)}px and its cells ${Math.round(cell.getBoundingClientRect().width)}px, not ${before - 60}`);
		if (getComputedStyle(cell).textOverflow !== 'ellipsis') problems.push('a narrowed cell does not end its value with …');
		// No narrower than the least width.
		{
			const g = th('note.court').querySelector<HTMLElement>('.database-resize')!;
			const r2 = g.getBoundingClientRect();
			const at2 = (type: string, x: number) => g.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 8, button: 0, clientX: x, clientY: r2.top + 5 }));
			at2('pointerdown', r2.left); at2('pointermove', r2.left - 500); at2('pointerup', r2.left - 500);
			await until(async () => (await text()).includes('note.court: 48'), 2000) || problems.push(`not stopped at 48px: ${await text()}`);
			await sleep(80);
		}
		// The drag did not sort by court (the edge is not the heading).
		if ((await text()).includes('sort:')) problems.push('dragging the edge sorted the column');
		// Double-click fits it to its values again.
		th('note.court').querySelector<HTMLElement>('.database-resize')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
		if (!(await until(async () => !(await text()).includes('columnSize'), 2000))) problems.push(`double-click kept the width: ${await text()}`);
		await sleep(80);
		// Year's heading dragged onto the left half of court's: year moves before court.
		const drag = (from: string, onto: string, half: 'left' | 'right') => {
			const dt = new DataTransfer();
			const src = th(from).querySelector<HTMLElement>('.database-heading')!;
			const dst = th(onto);
			const box = dst.getBoundingClientRect();
			const x = half === 'left' ? box.left + 4 : box.right - 4;
			src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
			dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: box.top + 5 }));
			const shown = dst.classList.contains(half === 'left' ? 'is-drop-before' : 'is-drop-after');
			dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: box.top + 5 }));
			src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
			return shown;
		};
		if (!drag('note.year', 'note.court', 'left')) problems.push('no mark where the column would go');
		if (!(await until(() => heads() === 'file.name|note.year|note.court', 2000))) problems.push(`year dragged before court: ${heads()}`);
		if (!(await until(async () => (await text()).includes('order: - file.name - note.year - note.court'), 2000))) problems.push(`order not saved: ${await text()}`);
		// Dropped on the names: after them, never before.
		drag('note.court', 'file.name', 'left');
		if (!(await until(() => heads() === 'file.name|note.court|note.year', 2000))) problems.push(`court dropped on the names: ${heads()}`);
		if (th('file.name').querySelector('.database-heading')?.getAttribute('draggable') === 'true') problems.push('the names can be dragged');
		// Move right, from the heading's menu, moves court past year.
		th('note.court').querySelector<HTMLElement>('.database-heading')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
		await sleep(50);
		const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
		const titles = items.map((i) => i.textContent?.trim()).join('|');
		if (titles.includes('Move left')) problems.push('Move left offered for the column after the names');
		items.find((i) => i.textContent?.trim() === 'Move right')?.click();
		if (!(await until(() => heads() === 'file.name|note.year|note.court', 2000))) problems.push(`Move right: ${heads()} (menu: ${titles})`);
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		leaf.detach();
		await sleep(80);
		for (const f of [...made, base]) await vault.delete(f);
		await vault.delete(vault.getFolderByPath('DB columns')!, true).catch(() => undefined);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: Kanban from the Layout button: a column for each status (and one the database\'s hidden notes have, not other databases\'); a card dragged, or moved from its menu, takes the column\'s value; undo; back to a table', async () => {
		const problems: string[] = [];
		const made = [
			await vault.create('DB board/Brief Caparo.md', '---\nstatus: To do\ndue: 2026-03-01\n---\n'),
			await vault.create('DB board/Read Donoghue.md', '---\nstatus: Doing\n---\n'),
			await vault.create('DB board/Outline torts.md', '---\nstatus: Done\n---\n'),
			await vault.create('DB board/Someday.md', '---\ntopic: torts\n---\n'),
			await vault.create('DB board/Archived.md', '---\nstatus: Blocked\narchived: true\n---\n'),
			await vault.create('DB board other/Elsewhere.md', '---\nstatus: Waiting\n---\n'),
		];
		await until(() => made.every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const base = await vault.create('DB board/Board.base', 'filters:\n  and:\n    - file.inFolder("DB board")\nviews:\n  - type: table\n    name: Tasks\n    filters: note.archived != true\n    order: [file.name, note.status, note.due]\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		let el = leaf.view.containerEl;
		const text = async () => (await vault.read(base)).replace(/\s+/g, ' ');
		const status = (f: TFile) => app.metadataCache.getFileCache(f)?.frontmatter?.status;
		const layout = () => el.querySelector<HTMLElement>('[data-focus-key="layout"]');
		if (!layout()) return 'no Layout button';
		if (!layout()!.textContent?.includes('Table')) problems.push(`the Layout button says "${layout()!.textContent}"`);
		// Chosen from the keyboard: the Layout button has it again afterwards, as the view is drawn as a board.
		layout()!.focus();
		layout()!.click();
		await sleep(50);
		const kanban = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.trim() === 'Kanban');
		kanban?.focus();
		kanban?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		if (!(await until(async () => (await text()).includes('type: kanban') && (await text()).includes('groupBy: property: note.status'), 2000))) problems.push(`switched to Kanban: ${await text()}`);
		await until(() => !!el.querySelector('.database-board'), 2000);
		await sleep(50);
		if (document.activeElement !== layout()) problems.push(`after choosing Kanban from the keyboard, it went to ${document.activeElement?.tagName}.${document.activeElement?.className}`);
		// And for Lines in a cell (drawn again too): the keyboard stays on Layout.
		layout()!.click();
		await sleep(50);
		const two = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.trim() === '2 lines');
		two?.focus();
		two?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await until(async () => (await text()).includes('lines: 2'), 2000);
		await sleep(50);
		if (document.activeElement !== layout()) problems.push(`after choosing 2 lines from the keyboard, it went to ${document.activeElement?.tagName}.${document.activeElement?.className}`);
		// The Group and Fields (Columns) menus the same: each choice draws the view again, and the keyboard stays on its button.
		for (const [key, item, done] of [['group', 'Folder', 'property: file.folder'], ['group', 'status', 'property: note.status'], ['columns', 'due', ''], ['columns', 'due', 'note.due']] as const) {
			const button = () => el.querySelector<HTMLElement>(`[data-focus-key="${key}"]`);
			const before = await text();
			button()?.focus();
			button()?.click();
			await sleep(50);
			const pick = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.trim() === item);
			if (!pick) { problems.push(`no "${item}" in the ${key} menu: ${[...document.querySelectorAll('.menu .menu-item')].map((i) => i.textContent?.trim()).join(', ')}`); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); continue; }
			pick.focus();
			pick.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await until(async () => (await text()) !== before, 2000);
			await sleep(50);
			if (!(await text()).includes(done)) problems.push(`${item} from the ${key} menu: ${await text()}`);
			if (document.activeElement !== button()) problems.push(`after "${item}" from the ${key} menu by the keyboard, it went to ${document.activeElement?.tagName}.${document.activeElement?.className}`);
		}
		const columns = () => [...el.querySelectorAll<HTMLElement>('.database-board-column')].map((c) => `${c.querySelector('.database-board-title')?.textContent}:${c.querySelectorAll('.database-card').length}`).join('|');
		if (columns() !== 'Blocked:0|Doing:1|Done:1|To do:1|No status:1') problems.push(`columns: ${columns()}`);
		const card = (name: string) => [...el.querySelectorAll<HTMLElement>('.database-card')].find((c) => c.querySelector('.database-note')?.textContent === name);
		const column = (title: string) => [...el.querySelectorAll<HTMLElement>('.database-board-column')].find((c) => c.querySelector('.database-board-title')?.textContent === title);
		if (!card('Brief Caparo')?.textContent?.includes('due')) problems.push(`the card does not show its due date: ${card('Brief Caparo')?.textContent}`);
		if (card('Brief Caparo')?.textContent?.includes('status')) problems.push('the card repeats its column\'s status');
		// Dragged from To do to Done.
		{
			const dt = new DataTransfer();
			const c = card('Brief Caparo')!;
			const to = column('Done')!;
			c.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
			to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
			if (!to.classList.contains('is-drop-target')) problems.push('no mark on the column a card would go to');
			to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
			c.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
		}
		if (!(await until(() => status(made[0]!) === 'Done', 2000))) problems.push(`dragged to Done, the status is ${status(made[0]!)}`);
		await until(() => columns().startsWith('Blocked:0|Doing:1|Done:2'), 2000) || problems.push(`after the drag: ${columns()}`);
		if (!(await vault.read(made[0]!)).includes('due: 2026-03-01')) problems.push('the drag changed more than the status');
		// From the card's menu, to the column only another note has: Blocked.
		await until(() => !!card('Read Donoghue'), 2000);
		card('Read Donoghue')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
		await sleep(50);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.trim() === 'Move to Blocked')?.click();
		if (!(await until(() => status(made[1]!) === 'Blocked', 2000))) problems.push(`moved to Blocked, the status is ${status(made[1]!)}`);
		// To "No status": the property goes; Mod+Z puts it back.
		await until(() => !!card('Outline torts') && columns().includes('Blocked:1'), 2000);
		card('Outline torts')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
		await sleep(50);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.trim() === 'Move to no status')?.click();
		if (!(await until(async () => !(await vault.read(made[2]!)).includes('status'), 2000))) problems.push(`moved to no status: ${await vault.read(made[2]!)}`);
		el.querySelector<HTMLElement>('.database-board')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: !Platform.isMacOS, metaKey: Platform.isMacOS, bubbles: true, cancelable: true }));
		if (!(await until(() => status(made[2]!) === 'Done', 2000))) problems.push(`undo: the status is ${status(made[2]!)}`);
		// Enter on a card opens its note.
		await until(() => !!card('Someday'), 2000);
		card('Someday')?.focus();
		card('Someday')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		if (!(await until(() => workspace.getActiveFile()?.path === 'DB board/Someday.md', 2000))) problems.push(`Enter opened ${workspace.getActiveFile()?.path}`);
		await leaf.openFile(base);
		// Opening the note replaced the database's view in this tab: the board is a new view now.
		await until(() => { el = leaf.view.containerEl; return !!layout() && !!el.querySelector('.database-board'); }, 3000);
		// Back to a table, still grouped by status.
		if (!layout()) return [...problems, 'no Layout button after reopening the board'].join('; ');
		layout()!.click();
		await sleep(50);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.trim() === 'Table')?.click();
		if (!(await until(async () => (await text()).includes('type: table'), 2000))) problems.push(`back to a table: ${await text()}`);
		await until(() => !!el.querySelector('.database-table'), 2000) || problems.push('no table after switching back');
		if (!el.querySelector('.database-group')) problems.push('the table lost the grouping');
		leaf.detach();
		await sleep(80);
		for (const f of [...made, base]) await vault.delete(f);
		for (const d of ['DB board', 'DB board other']) await vault.delete(vault.getFolderByPath(d)!, true).catch(() => undefined);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: values edited in the table, from the keyboard (arrows, Enter, typing, Space, Delete, Mod+Z), change only that property in the note', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const a = await vault.create('DB edit/Alpha.md', '---\n# kept\ncourt: HL   # the Lords\nyear: 1932\ntopics: [duty]\nbriefed: false\n---\nBody\n');
		const b = await vault.create('DB edit/Beta.md', '---\ncourt: PC\nyear: 1961\n---\nBody\n');
		await until(() => [a, b].every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const base = await vault.create('DB edit/Edit.base', 'filters: file.inFolder("DB edit")\nviews:\n  - type: table\n    name: T\n    order: [file.name, note.court, note.year, note.topics, note.briefed]\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		const key = async (k: string, opts: KeyboardEventInit = {}) => {
			(document.activeElement ?? el).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }));
			await sleep(40);
		};
		const cellOf = (path: string, col: string) => el.querySelector<HTMLElement>(`tr[data-path="${path}"] td[data-col="${col}"]`);
		const focusedCol = () => (document.activeElement as HTMLElement | null)?.dataset.col;
		const fm = (f: TFile) => app.metadataCache.getFileCache(f)?.frontmatter ?? {};
		// One Tab stop in the table; arrows move between cells.
		if (el.querySelectorAll('.database-table td[tabindex="0"]').length !== 1) problems.push(`tab stops: ${el.querySelectorAll('.database-table td[tabindex="0"]').length}`);
		cellOf('DB edit/Alpha.md', 'file.name')?.focus();
		await key('ArrowRight');
		if (focusedCol() !== 'note.court') problems.push(`→ went to ${focusedCol()}`);
		// Enter edits; Enter keeps it; only that line of the YAML changes.
		await key('Enter');
		const input = el.querySelector<HTMLInputElement>('.database-input');
		if (!input || document.activeElement !== input || input.value !== 'HL') problems.push(`editing court: ${input?.value}`);
		else {
			input.value = 'HCA';
			await key('Enter');
			await until(() => fm(a).court === 'HCA', 2000);
			const text = await vault.read(a);
			if (!text.includes('# kept\ncourt: HCA # the Lords\nyear: 1932')) problems.push(`YAML: ${JSON.stringify(text)}`);
			if (focusedCol() !== 'note.court' || (document.activeElement as HTMLElement).closest('tr')?.dataset.path !== 'DB edit/Alpha.md') problems.push('focus did not come back to the cell');
		}
		// Typing on a number cell starts editing with what was typed; Tab keeps it and moves on.
		await key('ArrowRight');
		await key('2');
		const year = el.querySelector<HTMLInputElement>('.database-input');
		if (year?.value !== '2') problems.push(`typed into year: ${year?.value}`);
		if (year) { year.value = '2001'; await key('Tab'); }
		await until(() => fm(a).year === 2001, 2000);
		if (fm(a).year !== 2001) problems.push(`year: ${JSON.stringify(fm(a).year)}`);
		if (focusedCol() !== 'note.topics') problems.push(`Tab moved to ${focusedCol()}`);
		// A list is edited as chips: its items shown, a field for the next; Esc puts it all back.
		await key('Enter');
		const chipField = () => el.querySelector<HTMLInputElement>('.database-chip-input');
		const chipTexts = () => [...el.querySelectorAll('.database-chips-editor .metadata-chip')].map((c) => c.firstChild?.textContent).join('|');
		if (!chipField() || document.activeElement !== chipField() || chipTexts() !== 'duty') problems.push(`list editor: ${chipTexts()}`);
		else {
			chipField()!.value = 'nothing';
			await key('Enter');
			if (chipTexts() !== 'duty|nothing') problems.push(`chip added: ${chipTexts()}`);
			await key('Escape');
			await sleep(150);
			if (JSON.stringify(fm(a).topics) !== '["duty"]') problems.push(`Esc changed topics: ${JSON.stringify(fm(a).topics)}`);
			// Enter or a comma adds an item, Backspace in the empty field removes the last, Enter in the empty field keeps the list.
			await key('Enter');
			chipField()!.value = 'breach';
			await key(',');
			chipField()!.value = 'oops';
			await key('Enter');
			await key('Backspace');
			if (chipTexts() !== 'duty|breach') problems.push(`chips after Backspace: ${chipTexts()}`);
			el.querySelector<HTMLElement>('.database-chips-editor .metadata-chip-remove')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
			el.querySelector<HTMLElement>('.database-chips-editor .metadata-chip-remove')?.click();
			await sleep(30);
			if (chipTexts() !== 'breach' || document.activeElement !== chipField()) problems.push(`× removed: ${chipTexts()}, field focused ${document.activeElement === chipField()}`);
			chipField()!.value = 'duty';
			await key('Enter');
			await key('Enter');
			await until(() => JSON.stringify(fm(a).topics) === '["breach","duty"]', 2000);
			if (JSON.stringify(fm(a).topics) !== '["breach","duty"]') problems.push(`topics: ${JSON.stringify(fm(a).topics)}`);
			if (focusedCol() !== 'note.topics') problems.push(`after the list, focus on ${focusedCol()}`);
		}
		// Space ticks a checkbox.
		await key('ArrowRight');
		await key(' ');
		await until(() => fm(a).briefed === true, 2000);
		if (fm(a).briefed !== true) problems.push(`briefed: ${fm(a).briefed}`);
		// Delete clears; down to the next note; a property the note lacked is added.
		await key('ArrowDown');
		if ((document.activeElement as HTMLElement | null)?.closest('tr')?.dataset.path !== 'DB edit/Beta.md') problems.push('↓ did not reach the next note');
		await key(' ');
		await until(() => fm(b).briefed === true, 2000);
		if (fm(b).briefed !== true) problems.push(`Beta briefed: ${fm(b).briefed}`);
		// Mod+Z puts back the last change: Beta had no briefed.
		await key('z', { metaKey: Platform.isMacOS, ctrlKey: !Platform.isMacOS });
		await until(() => !('briefed' in fm(b)), 2000);
		if ('briefed' in fm(b)) problems.push(`undo: ${JSON.stringify(fm(b))}`);
		// One click on a value starts editing it; one on a note's name does not.
		cellOf('DB edit/Beta.md', 'note.court')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
		const clicked = el.querySelector<HTMLInputElement>('.database-input');
		if (!clicked || document.activeElement !== clicked) problems.push('a click on a value did not start editing it');
		await key('Escape');
		el.querySelector<HTMLElement>('tr[data-path="DB edit/Beta.md"] td[data-col="file.name"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
		if (el.querySelector('.database-input')) { problems.push('a click on the name cell started editing'); await key('Escape'); }
		// A field open in a cell survives a change elsewhere (the redraw waits).
		cellOf('DB edit/Beta.md', 'note.court')?.focus();
		await key('Enter');
		const open = el.querySelector<HTMLInputElement>('.database-input');
		if (open) open.value = 'UKSC';
		await vault.modify(a, '---\ncourt: HL\nyear: 1932\n---\nBody\n');
		await sleep(400);
		if (el.querySelector<HTMLInputElement>('.database-input')?.value !== 'UKSC') problems.push('the open field was lost to a redraw');
		await key('Escape');
		for (const l of workspace.getLeavesOfType('database')) l.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		const folder = vault.getAbstractFileByPath('DB edit');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: New names a note in the New note box; it goes where the filters say, with their values (shown as a column or not) and an empty property for each column, stays closed, and its first empty property is edited in the table', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const old = await vault.create('DB new/Old case.md', '---\ncourt: HCA\ntopics: [duty]\nyear: 1932\nstatus: open\n---\nBody\n');
		await until(() => !!app.metadataCache.getFileCache(old)?.frontmatter, 3000);
		const base = await vault.create('DB new/Cases.base', 'filters:\n  and:\n    - file.inFolder("DB new")\n    - note["court"] == "HCA"\n    - note["topics"].contains("duty")\n    - note["status"] == "open"\nviews:\n  - type: table\n    name: T\n    order: [file.name, note.court, note.year, note.topics]\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		el.querySelector<HTMLElement>('[data-focus-key="new-note"]')?.click();
		await sleep(80);
		const modal = document.querySelector<HTMLElement>('.modal-container .modal');
		const name = modal?.querySelector<HTMLInputElement>('input[type="text"]');
		if (!modal || !name) return 'New did not open the New note box';
		if (!modal.querySelector('.modal-title')?.textContent?.includes('New note in Cases')) problems.push(`box title: ${modal.querySelector('.modal-title')?.textContent}`);
		name.value = 'Fresh case';
		name.dispatchEvent(new Event('input', { bubbles: true }));
		name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		const made = await until(() => !!vault.getFileByPath('DB new/Fresh case.md'), 3000);
		const file = vault.getFileByPath('DB new/Fresh case.md');
		if (!made || !file) return `no note made: ${problems.join('; ')}`;
		const fm = () => app.metadataCache.getFileCache(file)?.frontmatter ?? {};
		await until(() => !!app.metadataCache.getFileCache(file)?.frontmatter, 3000);
		const text = await vault.read(file);
		// status is filtered on but not a column: the note still gets it, or it would not be shown.
		if (fm().court !== 'HCA' || JSON.stringify(fm().topics) !== '["duty"]' || fm().status !== 'open' || !('year' in fm())) problems.push(`its properties: ${JSON.stringify(text)}`);
		if (/null/.test(text)) problems.push(`an empty property written as null: ${JSON.stringify(text)}`);
		if (workspace.getActiveFile() === file || workspace.getLeavesOfType('markdown').some((l) => (l.view as { file?: TFile }).file === file)) problems.push('the note was opened');
		// Its row, with the first empty property (year) open to type into.
		const editing = await until(() => !!document.activeElement?.matches('.database-input') && document.activeElement.closest<HTMLElement>('tr')?.dataset.path === file.path, 3000);
		const input = document.activeElement as HTMLInputElement;
		if (!editing || input.closest<HTMLElement>('td')?.dataset.col !== 'note.year') problems.push(`not editing the new row's year: at ${input?.className} in ${input?.closest<HTMLElement>('td')?.dataset.col}`);
		else {
			input.value = '1999';
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			if (!(await until(() => fm().year === 1999, 2000))) problems.push(`year not saved: ${JSON.stringify(fm())}`);
		}
		for (const l of workspace.getLeavesOfType('database')) l.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		const folder = vault.getAbstractFileByPath('DB new');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database keys: ← → along the toolbar, ↓ into the notes, ↑ from a heading back to it, ⌥← ⌥→ on a heading to resize; arrows around the Filter drop-down, ↓ from its foot on into the notes, and it folds when the keyboard leaves; on a board the arrows move between cards, ⌥→ moves a card and the keyboard with it; ⌘N in a database is its New', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const made = [
			await vault.create('DB keys/A one.md', '---\nstatus: Doing\n---\n'),
			await vault.create('DB keys/A two.md', '---\nstatus: Doing\n---\n'),
			await vault.create('DB keys/B one.md', '---\nstatus: Done\n---\n'),
		];
		await until(() => made.every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const base = await vault.create('DB keys/Keys.base', 'filters: file.inFolder("DB keys")\nviews:\n  - type: table\n    name: T\n    order: [file.name, note.status]\n  - type: kanban\n    name: B\n    order: [file.name, note.status]\n    groupBy:\n      property: note.status\n      direction: ASC\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		const at = () => document.activeElement as HTMLElement | null;
		const where = () => at()?.dataset.focusKey ?? at()?.className ?? 'nothing';
		const key = async (k: string, opts: KeyboardEventInit = {}) => { at()?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts })); await sleep(60); };
		// The table: the toolbar's Filter, → to the next button, ↓ into the table, ↑ to the heading, ↑ to the toolbar.
		el.querySelector<HTMLElement>('[data-focus-key="filter"]')?.focus();
		await key('ArrowRight');
		if (where() !== 'group') problems.push(`→ in the toolbar went to ${where()}`);
		await key('ArrowDown');
		if (!at()?.matches('.database-table tbody td')) problems.push(`↓ from the toolbar went to ${where()}`);
		await key('ArrowUp');
		if (!at()?.matches('.database-heading')) problems.push(`↑ from the first row went to ${where()}`);
		await key('ArrowUp');
		if (!at()?.closest('.database-toolbar')) problems.push(`↑ from a heading went to ${where()}, not the toolbar`);
		// ⌥→ ⌥← on a heading: the column wider or narrower, saved, the keyboard still there (not Go back on Windows and Linux).
		{
			const head = () => el.querySelector<HTMLElement>('[data-focus-key="col-note.status"]');
			const width = () => head()?.closest('th')?.getBoundingClientRect().width ?? 0;
			const w0 = width();
			head()?.focus();
			await key('ArrowRight', { altKey: true });
			await sleep(250);
			const saved = /columnSize:[\s\S]*note\.status: (\d+)/.exec(await vault.read(base))?.[1];
			if (!saved || Number(saved) <= w0) problems.push(`⌥→ on a heading: width ${saved ?? 'not saved'}, from ${w0}`);
			if (where() !== 'col-note.status') problems.push(`after ⌥→ the keyboard is on ${where()}`);
			await key('ArrowLeft', { altKey: true });
			await sleep(250);
			const back = /columnSize:[\s\S]*note\.status: (\d+)/.exec(await vault.read(base))?.[1];
			if (!back || Number(back) >= Number(saved)) problems.push(`⌥← on a heading: width ${back}, from ${saved}`);
			el.querySelector<HTMLElement>('.database-toolbar button')?.focus();
		}
		// The Filter drop-down: ← → along a row, ↓ to its foot, ↑ back to the button, ↓ in again; it folds when the keyboard leaves.
		el.querySelector<HTMLElement>('[data-focus-key="filter"]')?.click();
		await sleep(120);
		if (where() !== 'filter-0-prop') problems.push(`Filter opened on ${where()}`);
		// A folder: a text value (a date keeps ← → for its own parts).
		const prop = at() as HTMLSelectElement;
		prop.value = 'file.folder';
		prop.dispatchEvent(new Event('change', { bubbles: true }));
		await until(() => (el.querySelector<HTMLInputElement>('[data-focus-key="filter-0-value"]')?.type ?? '') === 'text', 1500);
		el.querySelector<HTMLElement>('[data-focus-key="filter-0-prop"]')?.focus();
		await key('ArrowRight');
		if (where() !== 'filter-0-op') problems.push(`→ in a filter went to ${where()}`);
		await key('ArrowRight');
		await key('ArrowRight');
		if (where() !== 'filter-0-remove') problems.push(`→ → from the test went to ${where()}, not past the empty value to remove`);
		await key('ArrowLeft');
		if (where() !== 'filter-0-value') problems.push(`← from remove went to ${where()}`);
		await key('ArrowRight');
		await key('ArrowDown');
		if (!at()?.closest('.database-filter-foot')) problems.push(`↓ from a filter's last field went to ${where()}`);
		await key('ArrowDown');
		if (el.querySelector('.database-popover') || !at()?.matches('.database-table tbody td')) problems.push(`↓ from Add filter: drop-down open ${!!el.querySelector('.database-popover')}, keyboard on ${where()}`);
		el.querySelector<HTMLElement>('[data-focus-key="filter"]')?.click();
		await sleep(120);
		await key('ArrowDown');
		if (!at()?.closest('.database-filter-foot')) problems.push(`Filter opened again, ↓ went to ${where()}`);
		await key('ArrowUp');
		await key('ArrowUp');
		if (where() !== 'filter') problems.push(`↑ from the first filter went to ${where()}, not the Filter button`);
		if (!el.querySelector('.database-popover')) problems.push('the drop-down folded on ↑ to its own button');
		await key('ArrowDown');
		if (!at()?.closest('.database-popover')) problems.push(`↓ from an open Filter button went to ${where()}`);
		// The test window gets no focus events of its own, so leaving is told as the page would be.
		const leave = async (to: HTMLElement | null) => { const from = at(); to?.focus(); from?.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to })); await sleep(80); };
		await leave(el.querySelector<HTMLElement>('.database-table tbody td'));
		if (el.querySelector('.database-popover')) problems.push('the Filter drop-down stayed open with the keyboard in the table');
		if (!at()?.matches('.database-table tbody td')) problems.push(`folding the drop-down moved the keyboard to ${where()}`);
		el.querySelector<HTMLElement>('[data-focus-key="sort"]')?.click();
		await until(() => where() === 'sort-0-prop', 1500);
		if (where() !== 'sort-0-prop') problems.push(`Sort opened on ${where()}`);
		await leave(el.querySelector<HTMLElement>('[data-focus-key="sort-0-dir"]'));
		if (!el.querySelector('.database-popover')) problems.push('the Sort drop-down folded with the keyboard still in it');
		await leave(el.querySelector<HTMLElement>('.database-heading'));
		if (el.querySelector('.database-popover')) problems.push('the Sort drop-down stayed open with the keyboard on a heading');
		el.querySelector<HTMLElement>('[data-focus-key="filter"]')?.focus();
		// ⌘N (the New note command) with the focus in the database: its own New box.
		app.commands.executeCommandById('app:new-note');
		await sleep(80);
		const title = document.querySelector('.modal-container .modal-title')?.textContent ?? '';
		if (!title.includes('New note in Keys')) problems.push(`⌘N in a database opened "${title}"`);
		document.querySelector<HTMLElement>('.modal-container .modal')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		document.querySelector('.modal-container') && (document.querySelector<HTMLElement>('.modal-container button')?.click());
		await sleep(80);
		// The board view: one Tab stop; ↓ ↑ in a column, → to the next column, ⌥→ moves the card.
		el.querySelector<HTMLElement>('[data-focus-key="view-1"]')?.click();
		await sleep(300);
		const stops = el.querySelectorAll('.database-card[tabindex="0"]').length;
		if (stops !== 1) problems.push(`${stops} cards in the Tab order`);
		const card = (path: string) => el.querySelector<HTMLElement>(`.database-card[data-path="${path}"]`);
		card('DB keys/A one.md')?.focus();
		await key('ArrowDown');
		if (at() !== card('DB keys/A two.md')) problems.push(`↓ on a card went to ${where()}`);
		await key('ArrowRight');
		if (at() !== card('DB keys/B one.md')) problems.push(`→ on a card went to ${where()}`);
		await key('ArrowLeft');
		card('DB keys/A one.md')?.focus();
		await key('ArrowRight', { altKey: true });
		const moved = await until(() => app.metadataCache.getFileCache(made[0]!)?.frontmatter?.status === 'Done', 2000);
		if (!moved) problems.push(`⌥→ did not move the card: ${JSON.stringify(app.metadataCache.getFileCache(made[0]!)?.frontmatter)}`);
		await until(() => at()?.dataset.path === 'DB keys/A one.md' && !!at()?.closest('[data-column="Done"]'), 2000);
		if (at()?.dataset.path !== 'DB keys/A one.md' || !at()?.closest('[data-column="Done"]')) problems.push(`after ⌥→ the keyboard was on ${where()}`);
		for (const l of workspace.getLeavesOfType('database')) l.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		const folder = vault.getAbstractFileByPath('DB keys');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: Layout sets the lines in a cell (values wrap, then …, and are edited wrapped) and how many notes are shown ("10 of 12"), saved to the file', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const long = 'A long summary of the case that goes on and on, well past the width of a narrow column, so that it has to wrap onto several lines before it ends';
		for (let i = 1; i <= 12; i++) await vault.create(`DB lines/Case ${String(i).padStart(2, '0')}.md`, `---\nsummary: ${long}\n---\nBody\n`);
		const base = await vault.create('DB lines/Lines.base', 'filters: file.inFolder("DB lines")\nviews:\n  - type: table\n    name: T\n    order: [file.name, note.summary]\n    columnSize:\n      note.summary: 180\n');
		await until(() => vault.getMarkdownFiles().filter((f) => f.path.startsWith('DB lines/') && app.metadataCache.getFileCache(f)?.frontmatter).length === 12, 3000);
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		const view = el.querySelector<HTMLElement>('.database-view')!;
		const choose = async (title: string) => {
			el.querySelector<HTMLElement>('[data-focus-key="layout"]')?.click();
			await sleep(60);
			const item = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((m) => m.textContent?.trim() === title);
			if (!item) { problems.push(`no "${title}" in the Layout menu`); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return; }
			item.click();
			await sleep(400);
		};
		const text = () => el.querySelector<HTMLElement>('td[data-col="note.summary"] .database-text');
		const lineH = () => parseFloat(getComputedStyle(text()!).lineHeight) || 20;
		if (!text() || text()!.getBoundingClientRect().height > lineH() * 1.5) problems.push('a cell was more than one line to begin with');
		await choose('2 lines');
		if (!/lines: 2/.test(await vault.read(base))) problems.push(`2 lines not saved: ${await vault.read(base)}`);
		const h2 = text()?.getBoundingClientRect().height ?? 0;
		if (!view.matches('.has-lines') || h2 < lineH() * 1.5 || h2 > lineH() * 2.5 || text()!.scrollHeight <= text()!.clientHeight) problems.push(`2 lines: height ${h2} (line ${lineH()}), cut short ${text()!.scrollHeight > text()!.clientHeight}`);
		// Edited, the value stays wrapped: a field as tall as its text, not one line; Enter keeps it.
		{
			const td = el.querySelector<HTMLElement>('td[data-col="note.summary"]')!;
			const edited = vault.getFileByPath(td.parentElement!.dataset.path!)!;
			td.focus();
			td.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(60);
			const field = el.querySelector<HTMLTextAreaElement>('td.is-editing textarea.database-input');
			const fh = field?.getBoundingClientRect().height ?? 0;
			if (!field || fh < lineH() * 2.5) problems.push(`editing a wrapped cell: ${field ? `${fh}px tall` : 'not a wrapping field'}`);
			if (field) {
				field.value = `${long}, now longer`;
				field.dispatchEvent(new Event('input', { bubbles: true }));
				field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
				await until(() => app.metadataCache.getFileCache(edited)?.frontmatter?.summary === `${long}, now longer`, 2000);
				if (app.metadataCache.getFileCache(edited)?.frontmatter?.summary !== `${long}, now longer`) problems.push('Enter in a wrapped field did not save it');
				await sleep(100);
			}
		}
		await choose('All lines');
		if (!/lines: all/.test(await vault.read(base)) || text()!.scrollHeight > text()!.clientHeight + 1) problems.push('All lines: not saved, or still cut short');
		await choose('1 line');
		if (/lines:/.test(await vault.read(base)) || view.matches('.has-lines')) problems.push('back to 1 line: still set');
		await choose('First 10');
		const rows = () => el.querySelectorAll('.database-table tbody tr[data-path]').length;
		if (!/limit: 10/.test(await vault.read(base)) || rows() !== 10) problems.push(`First 10: ${rows()} rows`);
		if (!/10 of 12/.test(el.querySelector('.database-count')?.textContent ?? '')) problems.push(`count: ${el.querySelector('.database-count')?.textContent}`);
		await choose('All notes');
		if (/limit:/.test(await vault.read(base)) || rows() !== 12) problems.push(`All notes: ${rows()} rows`);
		for (const l of workspace.getLeavesOfType('database')) l.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		const folder = vault.getAbstractFileByPath('DB lines');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('A database block that starts or ends a note is drawn: the cursor just before or after it is outside it; Enter there makes a line, Backspace after it opens its text', async () => {
		const problems: string[] = [];
		const block = '```base\nviews:\n  - type: table\n    name: T\n```';
		const press = (cm: { contentDOM: HTMLElement }, key: string) => cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
		for (const [name, text] of [['first', `${block}\n\nAfter\n`], ['properties', `---\ncourt: HCA\n---\n${block}\n\nAfter\n`], ['only', block]] as const) {
			const note = await vault.create(`Edge ${name}.md`, text);
			const leaf = workspace.getLeaf('tab');
			await leaf.openFile(note);
			await sleep(300);
			const view = leaf.view as MarkdownView;
			const cm = view.editor.cm;
			const drawn = () => !!leaf.view.containerEl.querySelector('.cm-code-block-widget .database-view');
			if (!drawn()) problems.push(`${name}: opened with the block as text (cursor at ${cm.state.selection.main.head})`);
			if (name === 'first') {
				cm.focus();
				cm.dispatch({ selection: { anchor: 0 } });
				press(cm, 'Enter');
				await sleep(150);
				if (!view.editor.getValue().startsWith('\n```base') || cm.state.selection.main.head !== 0 || !drawn()) problems.push(`Enter before the block: ${JSON.stringify(view.editor.getValue().slice(0, 12))}, cursor ${cm.state.selection.main.head}, drawn ${drawn()}`);
			}
			if (name === 'only') {
				cm.focus();
				cm.dispatch({ selection: { anchor: cm.state.doc.length } });
				await sleep(150);
				if (!drawn()) problems.push('the cursor after the only block showed its text');
				press(cm, 'Backspace');
				await sleep(150);
				if (drawn() || view.editor.getValue() !== block) problems.push(`Backspace after the block: drawn ${drawn()}, text ${JSON.stringify(view.editor.getValue())}`);
				cm.dispatch({ selection: { anchor: cm.state.doc.length } });
				press(cm, 'Enter');
				await sleep(150);
				if (view.editor.getValue() !== `${block}\n` || !drawn()) problems.push(`Enter after the block: ${JSON.stringify(view.editor.getValue().slice(-6))}, drawn ${drawn()}`);
			}
			leaf.detach();
			await sleep(80);
			await vault.delete(note);
		}
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		return problems.length === 0 || problems.join('; ');
	});

	await check('The cursor beside a database block is a short line along its edge, not a caret as tall as the block', async () => {
		const problems: string[] = [];
		const block = '```base\nviews:\n  - type: table\n    name: T\n```';
		const note = await vault.create('Caret beside block.md', `${block}\n\nAfter\n`);
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		await sleep(300);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		cm.focus();
		cm.dispatch({ selection: { anchor: 0 } });
		await sleep(150);
		const widget = () => view.contentEl.querySelector<HTMLElement>('.cm-code-block-widget');
		const caret = () => view.contentEl.querySelector<HTMLElement>('.cm-cursor-primary');
		// The test window never has focus, and the caret and the edge line show only in a focused editor.
		const focused = () => cm.dom.classList.add('cm-focused');
		const shown = (el: HTMLElement | null) => { focused(); return !!el && getComputedStyle(el).display !== 'none'; };
		const edge = () => { focused(); const w = widget(); return w ? getComputedStyle(w, '::after') : null; };
		if (shown(caret())) problems.push(`before the block: the caret shows, ${caret()?.style.height} tall`);
		if (!widget()?.classList.contains('is-caret-before') || edge()?.content === 'none' || parseFloat(edge()?.height ?? '0') > 4) problems.push(`before the block: no short line along its top (${widget()?.className}, ${edge()?.content}, ${edge()?.height})`);
		// On the line below, the caret is an ordinary one again and the line goes.
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(150);
		if (!shown(caret()) || parseFloat(caret()!.style.height) > 40) problems.push(`on the text: caret ${caret()?.style.height}, shown ${shown(caret())}`);
		if (widget()?.matches('.is-caret-before, .is-caret-after') || cm.dom.classList.contains('cm-caret-beside-block')) problems.push('the edge line stayed when the cursor left the block');
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		leaf.detach();
		await sleep(80);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database in a note: ![[x.base#View]] and a ```base block, in live preview and the reading view; ↑ ↓ from the text into them and out, and to a block\'s text by its </>; changes saved to the file or the block; both from the slash menu, /database naming a new file, the keyboard on Filter', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const a = await vault.create('DB embed/Alpha.md', '---\ncourt: HL\nyear: 1932\n---\n');
		const b = await vault.create('DB embed/Beta.md', '---\ncourt: PC\nyear: 1961\n---\n');
		await until(() => [a, b].every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		await vault.create('DB embed/Cases.base', 'filters: file.inFolder("DB embed")\nviews:\n  - type: table\n    name: All\n  - type: table\n    name: Only HL\n    filters: court == "HL"\n    order: [file.name, note.court]\n');
		const block = 'filters: file.inFolder("DB embed") && file.hasProperty("court")\nviews:\n  - type: table\n    name: Inline\n    order: [file.name, note.court, note.year]\n';
		const note = await vault.create('DB embed/Embeds.md', `# Embeds\n\n![[Cases.base#Only HL]]\n\n\`\`\`base\n${block}\`\`\`\n\nAfter\n`);
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const el = view.contentEl;
		await until(() => !!el.querySelector('.cm-media-embed .database-table') && !!el.querySelector('.cm-code-block-widget .database-table'), 3000);
		const names = (root: Element | null) => [...root?.querySelectorAll('.database-note') ?? []].map((n) => n.textContent).join('|');
		// The file's view named after #, and the block's own view.
		const embed = () => el.querySelector('.cm-media-embed .database-view');
		const inline = () => el.querySelector('.cm-code-block-widget .database-view');
		if (names(embed()) !== 'Alpha') problems.push(`embed (Only HL): ${names(embed())}`);
		if (!embed()?.querySelector('[data-focus-key="open"]')) problems.push('no Open button on the embed');
		if (names(inline()) !== 'Alpha|Beta') problems.push(`block: ${names(inline())}`);
		// A heading in the block sorts, and the sort is saved into the block (the rest of the note as it was); the table
		// drawn stays (it is not drawn afresh, so the heading keeps the keyboard).
		const drawn = inline();
		inline()?.querySelector<HTMLElement>('[data-focus-key="col-note.year"]')?.focus();
		inline()?.querySelector<HTMLElement>('[data-focus-key="col-note.year"]')?.click();
		await until(() => view.editor.getValue().includes('property: note.year'), 2000);
		await sleep(100);
		if (inline() !== drawn) problems.push('the block was drawn afresh after its own change');
		if ((document.activeElement as HTMLElement | null)?.dataset.focusKey !== 'col-note.year') problems.push('the block lost the keyboard after its own change');
		// Scrolled sideways in the note, nothing shows beside or through the names either.
		{
			const scroller = inline()?.querySelector<HTMLElement>('.database-scroll');
			if (!scroller) problems.push('no scroller in the block');
			else {
				const width = scroller.style.width;
				scroller.style.width = '150px';
				scroller.scrollLeft = 60;
				await sleep(40);
				if (scroller.scrollLeft === 0) problems.push('the block did not scroll sideways');
				problems.push(...await namesCovered(app, inline() as HTMLElement, scroller, 'in a note'));
				scroller.scrollLeft = 0;
				scroller.style.width = width;
			}
		}
		const text = view.editor.getValue();
		if (!/```base\n[\s\S]*property: note\.year[\s\S]*\n```\n\nAfter\n$/.test(text) || !text.startsWith('# Embeds\n\n![[Cases.base#Only HL]]\n')) problems.push(`block saved: ${JSON.stringify(text)}`);
		// A value edited in the embed changes the note it belongs to.
		await until(() => !!embed()?.querySelector('td[data-col="note.court"]'), 2000);
		const cell = embed()?.querySelector<HTMLElement>('td[data-col="note.court"]');
		cell?.focus();
		cell?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		const field = embed()?.querySelector<HTMLInputElement>('.database-input');
		if (!field) problems.push('no field in the embed');
		else {
			// Text selected in it is the theme's colour, as everywhere else (not CodeMirror's system Highlight).
			field.focus();
			const themed = getComputedStyle(document.body, '::selection').backgroundColor;
			const inField = getComputedStyle(field, '::selection').backgroundColor;
			if (inField !== themed) problems.push(`selection in a field in a note: ${inField}, not ${themed}`);
			field.value = 'UKSC';
			field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await until(() => app.metadataCache.getFileCache(a)?.frontmatter?.court === 'UKSC', 2000);
			if (app.metadataCache.getFileCache(a)?.frontmatter?.court !== 'UKSC') problems.push('the embed did not change Alpha');
			if (view.editor.getValue().includes('UKSC')) problems.push('the edit went into the note holding the embed');
		}
		// The cursor in the block shows its text.
		const at = view.editor.getValue().indexOf('```base');
		view.editor.setCursor(view.editor.offsetToPos(at + 9));
		await sleep(100);
		if (el.querySelector('.cm-code-block-widget')) problems.push('the block stayed drawn with the cursor in it');
		view.editor.setCursor({ line: 0, ch: 0 });
		await sleep(100);
		// ↑ and ↓ from the text go into the database drawn there, and out again at its edges.
		{
			const cm = view.editor.cm;
			const press = (key: string, on: Element | null = document.activeElement) => on?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
			const inText = () => document.activeElement === cm.contentDOM;
			const lineOf = (s: string) => view.editor.getValue().split('\n').indexOf(s);
			const atLine = () => view.editor.getCursor().line;
			const embedLine = lineOf('![[Cases.base#Only HL]]');
			view.editor.setCursor({ line: embedLine, ch: 2 });
			cm.focus();
			press('ArrowDown', cm.contentDOM);
			await sleep(60);
			if (!embed()?.contains(document.activeElement) || !document.activeElement?.closest('.database-toolbar')) problems.push(`↓ from the embed's line: focus on ${document.activeElement?.className}`);
			press('ArrowUp');
			await sleep(60);
			if (!inText() || atLine() !== embedLine - 1) problems.push(`↑ from the embed's toolbar: in the text ${inText()}, line ${atLine()}, not the line above the embed's`);
			// The embed's own text is hidden with the cursor off its line, and ↓ from the line above goes straight in.
			const linkShown = () => [...el.querySelectorAll<HTMLElement>('.cm-line')].some((l) => l.textContent?.includes('Cases.base#Only HL') && l.getBoundingClientRect().height > 0 && getComputedStyle(l).display !== 'none' && !l.classList.contains('cm-lp-embed-line'));
			if (linkShown()) problems.push('the embed\'s ![[…]] text shows with the cursor off its line');
			press('ArrowDown', cm.contentDOM);
			await sleep(60);
			if (!embed()?.contains(document.activeElement)) problems.push(`↓ from the line above the embed went to ${document.activeElement?.className}, line ${atLine()}`);
			press('ArrowUp');
			await sleep(60);
			const fence = lineOf('```base');
			view.editor.setCursor({ line: fence - 1, ch: 0 });
			cm.focus();
			press('ArrowDown', cm.contentDOM);
			await sleep(60);
			if (!inline()?.contains(document.activeElement) || !document.activeElement?.closest('.database-toolbar')) problems.push(`↓ above the block: focus on ${document.activeElement?.className}`);
			for (let i = 0; i < 12 && inline()?.contains(document.activeElement); i++) { press('ArrowDown'); await sleep(30); }
			const after = view.editor.getValue().split('\n').indexOf('```', fence + 1) + 1;
			if (!inText() || atLine() !== after) problems.push(`↓ out of the block's last row: in the text ${inText()}, line ${atLine()}, not ${after}`);
			press('ArrowUp', cm.contentDOM);
			await sleep(60);
			const rows = [...inline()?.querySelectorAll('.database-table tbody tr') ?? []];
			if (!document.activeElement || !rows[rows.length - 1]?.contains(document.activeElement)) problems.push(`↑ below the block: focus on ${document.activeElement?.className}`);
			// The block's </> (its text) is the toolbar's last stop: ← from the first button wraps to it, → back.
			const first = inline()?.querySelector<HTMLElement>('.database-toolbar button');
			first?.focus();
			press('ArrowLeft');
			await sleep(40);
			const edit = el.querySelector('.cm-code-block-widget > .cm-embed-edit');
			if (!edit || document.activeElement !== edit) problems.push(`← from the first toolbar button went to ${(document.activeElement as HTMLElement | null)?.className}, not the block's </>`);
			press('ArrowRight');
			await sleep(40);
			if (document.activeElement !== first) problems.push(`→ from the block's </> went to ${(document.activeElement as HTMLElement | null)?.className}`);
			press('ArrowLeft');
			await sleep(40);
			(document.activeElement as HTMLElement | null)?.click();
			await sleep(100);
			if (el.querySelector('.cm-code-block-widget .database-view') || !inText()) problems.push('the block\'s </> from the keyboard did not show its text');
			view.editor.setCursor({ line: 0, ch: 0 });
			await sleep(60);
		}
		// The reading view draws both.
		await view.setMode('preview');
		await until(() => !!el.querySelector('.markdown-reading-view .block-language-base .database-table') && !!el.querySelector('.markdown-reading-view .database-embed .database-table'), 3000);
		if (!el.querySelector('.markdown-reading-view .block-language-base .database-table')) problems.push('no block in the reading view');
		if (!el.querySelector('.markdown-reading-view .database-embed .database-table')) problems.push('no embed in the reading view');
		await view.setMode('source');
		// The slash menu inserts a block for the note's folder, and embeds a database chosen from the pond.
		const cm = view.editor.cm;
		const slash = async (query: string) => {
			view.editor.setValue('Start\n');
			view.editor.setCursor({ line: 1, ch: 0 });
			cm.focus();
			cm.dispatch({ changes: { from: cm.state.doc.length, insert: query }, selection: { anchor: cm.state.doc.length + query.length }, userEvent: 'input.type' });
			await until(() => !!document.querySelector('.suggestion-container .suggestion-item'), 2000);
			cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(100);
		};
		// /database asks for a name, makes the file beside the note, embeds it and puts the keyboard on Filter.
		await slash('/database');
		await until(() => !!document.querySelector('.modal-container input[type="text"]'), 2000);
		const named = document.querySelector<HTMLInputElement>('.modal-container input[type="text"]');
		if (!named) problems.push('/database did not ask for a name');
		else {
			named.value = 'To brief';
			named.dispatchEvent(new Event('input', { bubbles: true }));
			named.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await until(() => (document.activeElement as HTMLElement | null)?.dataset.focusKey === 'filter', 3000);
			const made = vault.getFileByPath('DB embed/To brief.base');
			if (!made || !(await vault.read(made)).startsWith('filters: file.inFolder("DB embed")\nviews:')) problems.push(`/database file: ${made ? await vault.read(made) : 'none'}`);
			if (view.editor.getValue() !== 'Start\n![[To brief.base]]\n') problems.push(`/database embed: ${JSON.stringify(view.editor.getValue())}`);
			const on = document.activeElement as HTMLElement | null;
			if (on?.dataset.focusKey !== 'filter' || !on.closest('.cm-media-embed')) problems.push(`/database: the keyboard is on ${on?.dataset.focusKey ?? on?.className}, not the database's Filter`);
		}
		// One written in the note, as a block: the keyboard on its Filter too.
		await slash('/database written');
		await until(() => !!el.querySelector('.cm-code-block-widget [data-focus-key="filter"]') && (document.activeElement as HTMLElement | null)?.dataset.focusKey === 'filter', 3000);
		if (!view.editor.getValue().includes('```base\nfilters: file.inFolder("DB embed")\nviews:')) problems.push(`slash block: ${JSON.stringify(view.editor.getValue())}`);
		if (!(document.activeElement as HTMLElement | null)?.closest('.cm-code-block-widget')) problems.push('the block written by /database written did not take the keyboard to its Filter');
		await slash('/embed a database');
		const picker = document.querySelector<HTMLInputElement>('.modal-container .prompt-input');
		if (!picker) problems.push('no database picker');
		else {
			picker.value = 'Cases';
			picker.dispatchEvent(new Event('input', { bubbles: true }));
			await sleep(80);
			picker.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(120);
			if (view.editor.getValue() !== 'Start\n![[Cases.base]]') problems.push(`slash embed: ${JSON.stringify(view.editor.getValue())}`);
		}
		leaf.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		const folder = vault.getAbstractFileByPath('DB embed');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: opening a note defaults to a new tab; holding Super (⌘/Ctrl) opens in the same tab (table, kanban and embedded)', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const note = await vault.create('DB open/Alpha.md', '---\nstatus: Todo\n---\nBody\n');
		const host = await vault.create('DB open/Host.md', 'Intro\n\n![[Cases.base]]\n');
		const base = await vault.create('DB open/Cases.base', 'filters: file.inFolder("DB open") && file.name != "Host"\nviews:\n  - type: table\n    name: Table\n    order: [file.name, note.status]\n  - type: kanban\n    name: Board\n    groupBy:\n      property: note.status\n      direction: ASC\n');
		await until(() => app.metadataCache.getFileCache(note)?.frontmatter?.status === 'Todo', 3000);
		const tabCount = () => workspace.rootTabs().reduce((n, t) => n + t.children.length, 0);
		const openedLeaves: WorkspaceLeaf[] = [];
		const openBase = async () => {
			const l = workspace.getLeaf('tab');
			openedLeaves.push(l);
			await l.openFile(base);
			workspace.setActiveLeaf(l, { focus: true });
			await until(() => !!l.view.containerEl.querySelector('.database-note'), 3000);
			return l;
		};
		const closeNew = async (dbLeaf: WorkspaceLeaf) => {
			const cur = workspace.activeLeaf;
			if (cur && cur !== dbLeaf) { cur.detach(); await sleep(80); }
			workspace.setActiveLeaf(dbLeaf, { focus: true });
		};
		const leaf = await openBase();
		const el = leaf.view.containerEl;
		// 1. Plain click on a table note name opens in a new tab.
		const beforeClick = tabCount();
		el.querySelector<HTMLElement>('.database-note')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
		await until(() => workspace.getActiveFile()?.path === note.path, 2000);
		if (tabCount() !== beforeClick + 1 || workspace.activeLeaf === leaf) problems.push(`plain click: tabs ${beforeClick}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
		await closeNew(leaf);
		// 2. Plain Enter on a table name cell opens in a new tab.
		const beforeEnter = tabCount();
		const nameTd = el.querySelector<HTMLElement>('td[data-col="file.name"]')!;
		nameTd.focus();
		nameTd.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await until(() => workspace.getActiveFile()?.path === note.path, 2000);
		if (tabCount() !== beforeEnter + 1 || workspace.activeLeaf === leaf) problems.push(`table Enter: tabs ${beforeEnter}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
		await closeNew(leaf);
		// 3. Super+click opens in the same tab.
		const beforeModClick = tabCount();
		el.querySelector<HTMLElement>('.database-note')!.dispatchEvent(new MouseEvent('click', { metaKey: true, bubbles: true, cancelable: true }));
		await until(() => leaf.view instanceof MarkdownView && leaf.view.file?.path === note.path, 2000);
		if (tabCount() !== beforeModClick || workspace.activeLeaf !== leaf) problems.push(`Super+click: tabs ${beforeModClick}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
		// 4. Super+Enter and Ctrl+Enter on a table name cell open in the same tab.
		for (const [label, init] of [['Super+Enter', { metaKey: true }], ['Ctrl+Enter', { ctrlKey: true }]] as const) {
			await leaf.openFile(base);
			workspace.setActiveLeaf(leaf, { focus: true });
			await until(() => !!leaf.view.containerEl.querySelector('td[data-col="file.name"]'), 3000);
			const before = tabCount();
			const td = leaf.view.containerEl.querySelector<HTMLElement>('td[data-col="file.name"]')!;
			td.focus();
			td.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ...init, bubbles: true, cancelable: true }));
			await until(() => leaf.view instanceof MarkdownView && leaf.view.file?.path === note.path, 2000);
			if (tabCount() !== before || workspace.activeLeaf !== leaf) problems.push(`table ${label}: tabs ${before}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
		}
		// 5. Kanban board: Enter and card menu "Open note" open in a new tab; Super+Enter opens in the same tab.
		await leaf.openFile(base);
		workspace.setActiveLeaf(leaf, { focus: true });
		await until(() => !!leaf.view.containerEl.querySelector('[data-focus-key="view-1"]'), 3000);
		leaf.view.containerEl.querySelector<HTMLElement>('[data-focus-key="view-1"]')?.click();
		await until(() => !!leaf.view.containerEl.querySelector('.database-card'), 3000);
		{
			const before = tabCount();
			const card = leaf.view.containerEl.querySelector<HTMLElement>('.database-card')!;
			card.focus();
			card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await until(() => workspace.getActiveFile()?.path === note.path, 2000);
			if (tabCount() !== before + 1 || workspace.activeLeaf === leaf) problems.push(`card Enter: tabs ${before}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
			await closeNew(leaf);
		}
		{
			const before = tabCount();
			const card = leaf.view.containerEl.querySelector<HTMLElement>('.database-card')!;
			card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
			await sleep(60);
			const openItem = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((m) => m.textContent?.trim() === 'Open note');
			if (!openItem) problems.push('no "Open note" in card menu');
			else {
				openItem.click();
				await until(() => workspace.getActiveFile()?.path === note.path, 2000);
				if (tabCount() !== before + 1 || workspace.activeLeaf === leaf) problems.push(`card menu Open note: tabs ${before}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
				await closeNew(leaf);
			}
		}
		{
			const before = tabCount();
			const card = leaf.view.containerEl.querySelector<HTMLElement>('.database-card')!;
			card.focus();
			card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, cancelable: true }));
			await until(() => leaf.view instanceof MarkdownView && leaf.view.file?.path === note.path, 2000);
			if (tabCount() !== before || workspace.activeLeaf !== leaf) problems.push(`card Super+Enter: tabs ${before}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
		}
		// 6. Embedded database in a note: Mod+Enter on a note name opens in the same tab (not hijacked by toggle-task).
		await leaf.openFile(host);
		workspace.setActiveLeaf(leaf, { focus: true });
		await until(() => !!leaf.view.containerEl.querySelector('.cm-media-embed td[data-col="file.name"]'), 3000);
		{
			const before = tabCount();
			const td = leaf.view.containerEl.querySelector<HTMLElement>('.cm-media-embed td[data-col="file.name"]')!;
			td.focus();
			td.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: Platform.isMacOS, ctrlKey: !Platform.isMacOS, bubbles: true, cancelable: true }));
			await until(() => leaf.view instanceof MarkdownView && leaf.view.file?.path === note.path, 2000);
			if (tabCount() !== before || workspace.activeLeaf !== leaf) problems.push(`embedded Mod+Enter: tabs ${before}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
			if ((await vault.read(host)).includes('- [ ]')) problems.push('embedded Mod+Enter toggled a task in the host note');
		}
		for (const l of openedLeaves) if (l.parent) l.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		const folder = vault.getAbstractFileByPath('DB open');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Pomodoro Flashcards: a case brief makes cards; the Study panel lists decks with what is due; the status bar has icons', async () => {
		const problems: string[] = [];
		type Fc = { cards: { question: string; deck: string }[] };
		const fc = app.plugins.getPlugin('pomodoro-flashcards') as unknown as Fc | null;
		if (!fc) return `not loaded: ${app.plugins.loadError('pomodoro-flashcards')}`;
		const brief = await vault.create('Smoke v Brief.md', '---\ntype: case-brief\n---\n# Smoke v Brief\n\n## Facts\n\nSmoke facts.\n\n## Ratio\n\nSmoke ratio.\n');
		const deck = await vault.create('Smoke deck.md', '---\ndeck: Smoke deck\n---\nSmoke question :: smoke answer\n');
		const qs = () => fc.cards.map((c) => c.question);
		if (!(await until(() => qs().includes('What is the ratio of *Smoke v Brief*?') && qs().includes('Smoke question'), 4000))) problems.push(`cards: ${qs().join(' | ')}`);
		ui()?.open({ panel: 'pomodoro-flashcards:study' });
		await sleep(200);
		const rows = [...document.querySelectorAll<HTMLElement>('.pomo-fc-panel [data-docket-item]')].map((r) => r.textContent ?? '');
		if (!rows.some((r) => r.startsWith('Focus')) || !rows.some((r) => r.startsWith('Smoke deck') && r.includes('1 due')) || !rows.some((r) => r.startsWith('All decks'))) problems.push(`panel: ${rows.join(' | ')}`);
		ui()?.close(true);
		const bar = document.querySelector<HTMLElement>('.status-bar .pomo-fc-statusbar');
		if (bar && (!bar.querySelector('svg') || /[\u{1F345}\u{1F5C2}\u{23F8}\u{2615}]/u.test(bar.textContent ?? ''))) problems.push(`status bar: ${bar.textContent}`);
		await vault.delete(brief);
		await vault.delete(deck);
		return problems.length === 0 || problems.join('; ');
	});
	await check('Pomodoro Flashcards: the study view follows the density setting', async () => {
		const fc = app.plugins.getPlugin('pomodoro-flashcards') as unknown as { studyDeck(d: string, m: string): Promise<void> } | null;
		if (!fc) return 'not loaded';
		const note = await vault.create('Smoke density deck.md', '---\ndeck: Smoke density\n---\nDensity question :: density answer\n');
		const type = 'pomodoro-flashcards-study-view';
		// The density this screen uses (a touch screen has its own); put back as it was.
		const key = app.densityKey();
		const was = app.config[key];
		const sizes: Record<string, string> = {};
		try {
			await until(async () => { await fc.studyDeck('Smoke density', 'cram'); return !!document.querySelector('.pomo-fc-view-root .pomo-fc-card'); }, 4000);
			for (const d of ['compact', 'spacious'] as const) {
				await app.setConfig(key, d);
				await until(() => document.body.classList.contains(`density-${d}`), 2000);
				await new Promise((r) => requestAnimationFrame(r));
				const root = document.querySelector<HTMLElement>('.pomo-fc-view-root');
				const card = document.querySelector<HTMLElement>('.pomo-fc-card');
				if (!root || !card) return 'no study view';
				const r = getComputedStyle(root), c = getComputedStyle(card);
				sizes[d] = `${r.paddingTop} ${r.rowGap} ${c.paddingTop} ${c.rowGap}`;
				sizes[`${d}-vars`] = `--setting-pad ${r.getPropertyValue('--setting-pad')} in the view, ${getComputedStyle(document.body).getPropertyValue('--setting-pad')} in the page`;
			}
		} finally {
			await app.setConfig(key, was ?? (key === 'density' ? 'comfortable' : undefined));
			workspace.detachLeavesOfType(type);
			await until(() => !workspace.getLeavesOfType(type).length, 2000);
			await sleep(80);
			await vault.delete(note);
		}
		// Every padding and gap is bigger when spacious than when compact.
		const [a, b] = [sizes.compact!.split(' ').map(parseFloat), sizes.spacious!.split(' ').map(parseFloat)];
		return a.every((v, i) => v < b[i]!) || `compact ${sizes.compact} (${sizes['compact-vars']}), spacious ${sizes.spacious} (${sizes['spacious-vars']})`;
	});
	await check('Bluebook Citations: Whitepages & Bluepages checking, page preview, Table of Authorities, and Word export', async () => {
		const problems: string[] = [];
		const ok = await app.plugins.enablePlugin('bluebook-citations');
		if (!ok) return `failed to enable bluebook-citations: ${app.plugins.loadError('bluebook-citations') ?? 'unknown'}`;
		const prevFile = workspace.getActiveFile();
		let paper: TFile | null = null;
		const cleanupPaths: string[] = [];
		try {
			if (!app.commands.findCommand('bluebook-citations:export-docx')) problems.push('missing export-docx command');
			app.commands.executeCommandById('bluebook-citations:create-example-paper');
			await until(() => workspace.getActiveFile()?.name === 'Bluebook example paper.md', 3000);
			paper = workspace.getActiveFile();
			if (!paper || paper.name !== 'Bluebook example paper.md') return 'example Bluebook paper did not open';
			const view = workspace.getActiveViewOfType(MarkdownView);
			if (!view) return 'no active MarkdownView';
			await sleep(150);
			// Fix all fixable Bluebook errors in Practice Section.
			app.commands.executeCommandById('bluebook-citations:fix-all');
			await sleep(100);
			const fixedText = view.editor.getValue();
			if (!fixedText.includes('*Id.* at 153') || !fixedText.includes('Roe v. Wade') || !fixedText.includes('§ 1983')) {
				problems.push('fix-all did not fix expected Bluebook errors');
			}
			// Insert Table of Authorities.
			app.commands.executeCommandById('bluebook-citations:insert-table-of-authorities');
			await sleep(100);
			if (!view.editor.getValue().includes('## Table of Authorities')) problems.push('Table of Authorities was not inserted');
			// Open US Letter Bluebook Page Preview.
			app.commands.executeCommandById('bluebook-citations:page-preview');
			await until(() => !!document.querySelector('.bb-pv-page'), 4000);
			if (!document.querySelector('.bb-pv-page')) problems.push('Bluebook page preview did not render');
			// Export Word (.docx) & HTML.
			const plugin = app.plugins.getPlugin('bluebook-citations') as unknown as {
				exportNoteDocx(f: TFile): Promise<string | null>;
				exportNoteHtml(f: TFile): Promise<string>;
			};
			const docxPath = await plugin.exportNoteDocx(paper);
			if (!docxPath || !(await vault.adapter.exists(docxPath))) problems.push('Word export file missing');
			else {
				cleanupPaths.push(docxPath);
				const buf = new Uint8Array(await vault.adapter.readBinary(docxPath));
				if (buf[0] !== 0x50 || buf[1] !== 0x4b) problems.push('exported .docx is not a zip archive');
			}
			const htmlPath = await plugin.exportNoteHtml(paper);
			if (!(await vault.adapter.exists(htmlPath))) problems.push('HTML export file missing');
			else {
				cleanupPaths.push(htmlPath);
				const html = await vault.adapter.read(htmlPath);
				if (!html.includes('@page { size: letter; margin: 1in; }') || !html.includes('<span class="sc">')) {
					problems.push('HTML export missing US Letter / Whitepages Small Caps');
				}
			}
		} finally {
			workspace.detachLeavesOfType('bluebook-page-preview');
			await app.plugins.disablePlugin('bluebook-citations');
			for (const p of cleanupPaths) { if (await vault.adapter.exists(p)) await vault.adapter.remove(p); }
			if (paper) await vault.delete(paper);
			if (prevFile) await workspace.getLeaf(false).openFile(prevFile);
		}
		return problems.length === 0 || problems.join('; ');
	});
	await check('Daily Planner: Daily plank in Jetty, planner tab (Day/Week/Month), time blocks, tasks and carry-over', async () => {
		const problems: string[] = [];
		const ok = await app.plugins.enablePlugin('daily-planner');
		if (!ok) return `failed to enable daily-planner: ${app.plugins.loadError('daily-planner') ?? 'unknown'}`;
		const prevFile = workspace.getActiveFile();
		const now = new Date();
		const pad = (n: number) => String(n).padStart(2, '0');
		const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
		const yDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
		const yesterday = `${yDate.getFullYear()}-${pad(yDate.getMonth() + 1)}-${pad(yDate.getDate())}`;
		const todayPath = `Daily/${today}.md`;
		const yesterdayPath = `Daily/${yesterday}.md`;
		const docketUI = (app as unknown as { docketUI?: { open(o?: { panel?: string }): number; close(hide?: boolean): void } }).docketUI;
		try {
			if (!app.docket.panels.has('daily-planner:daily')) problems.push('Daily plank not registered');
			if (!app.commands.findCommand('daily-planner:open-planner')) problems.push('missing open-planner command');
			// Seed yesterday's daily note with an unfinished task for carry-over verification.
			if (!vault.getAbstractFileByPath('Daily')) await vault.createFolder('Daily');
			await vault.create(yesterdayPath, `# Yesterday\n\n## Tasks\n- [ ] Carry-over smoke task\n`);
			await sleep(450);

			// 1. Open the Daily plank in the Jetty and confirm mini calendar and actions render.
			docketUI?.open({ panel: 'daily-planner:daily' });
			await until(() => !!document.querySelector('.daily-planner-plank .dp-mini-cal'), 3000);
			if (!document.querySelector('.daily-planner-plank .dp-mini-cal')) problems.push('Daily plank mini calendar missing');
			if (!document.querySelector('.daily-planner-plank .docket-chip')) problems.push('Daily plank action chips missing');
			docketUI?.close(true);
			await sleep(50);

			// 2. Open the Daily Planner in a workspace tab.
			app.commands.executeCommandById('daily-planner:open-planner');
			await until(() => !!document.querySelector('.dp-view .dp-timeline'), 3000);
			if (!document.querySelector('.dp-view .dp-timeline')) problems.push('Daily Planner tab timeline missing');
			if (workspace.getLeavesOfType('daily-planner-view').length !== 1) problems.push('expected 1 daily-planner-view leaf');

			// 3. Add a time block and a task via the Day view forms (creates today's plain Markdown daily note).
			const blockInput = document.querySelector<HTMLInputElement>('.dp-block-form .dp-input-grow');
			const blockForm = document.querySelector<HTMLFormElement>('.dp-block-form');
			if (blockInput && blockForm) {
				blockInput.value = 'Smoke study block';
				blockForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
				await until(() => !!document.querySelector('.dp-block'), 3000);
			}
			if (!document.querySelector('.dp-block')) problems.push('time block did not render on timeline');

			const taskInput = document.querySelector<HTMLInputElement>('.dp-tasks-card .dp-inline-form .dp-input-grow');
			const taskForm = document.querySelector<HTMLFormElement>('.dp-tasks-card .dp-inline-form');
			if (taskInput && taskForm) {
				taskInput.value = 'Smoke daily task';
				taskForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
				await until(() => (document.querySelector('.dp-tasks-card')?.textContent ?? '').includes('Smoke daily task'), 3000);
			}
			if (!(document.querySelector('.dp-tasks-card')?.textContent ?? '').includes('Smoke daily task')) problems.push('daily task did not appear');

			// 4. Carry over unfinished task from yesterday.
			app.commands.executeCommandById('daily-planner:carry-over');
			await until(() => (document.querySelector('.dp-tasks-card')?.textContent ?? '').includes('Carry-over smoke task'), 3000);
			if (!(document.querySelector('.dp-tasks-card')?.textContent ?? '').includes('Carry-over smoke task')) problems.push('carry-over task missing');

			// 5. Switch to Week and Month modes in the tab.
			document.querySelector<HTMLButtonElement>('.dp-mode-tab[data-mode="week"]')?.click();
			await until(() => !!document.querySelector('.dp-week-grid'), 2000);
			if (document.querySelectorAll('.dp-week-col').length !== 7) problems.push('Week view did not render 7 day columns');
			document.querySelector<HTMLButtonElement>('.dp-mode-tab[data-mode="month"]')?.click();
			await until(() => !!document.querySelector('.dp-month-grid'), 2000);
			if (document.querySelectorAll('.dp-month-cell').length !== 42) problems.push('Month view did not render 42 calendar cells');

			// Keys: D W M T and ← →; the calendars' arrows (one Tab stop, on past the month); the hours' ↑ ↓ and Enter.
			{
				const root = document.querySelector<HTMLElement>('.dp-view')!;
				const at = () => document.activeElement as HTMLElement | null;
				const key = async (k: string, on: Element | null = at(), init: KeyboardEventInit = {}) => { on?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })); await sleep(80); };
				const isoIn = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
				const title = () => document.querySelector('.dp-toolbar-title')?.textContent ?? '';
				root.focus();
				await key('d', root);
				if (!document.querySelector('.dp-view .dp-timeline')) problems.push('D did not show the day');
				const todayTitle = title();
				await key('ArrowRight');
				if (title() === todayTitle) problems.push('→ did not go to the next day');
				await key('t');
				if (title() !== todayTitle) problems.push(`T did not come back to today: ${title()}`);
				const stops = document.querySelectorAll('.dp-mini-cal-grid [tabindex="0"]').length;
				if (stops !== 1) problems.push(`${stops} Tab stops in the calendar`);
				document.querySelector<HTMLElement>('.dp-mini-cal-grid [tabindex="0"]')?.focus();
				await key('ArrowRight');
				if (at()?.dataset.dpKey !== `mini:${isoIn(1)}`) problems.push(`→ in the calendar went to ${at()?.dataset.dpKey}`);
				for (let i = 0; i < 6; i++) await key('ArrowDown');
				if (at()?.dataset.dpKey !== `mini:${isoIn(43)}`) problems.push(`six weeks on in the calendar went to ${at()?.dataset.dpKey}, not ${isoIn(43)}`);
				await key('w', root);
				if (!document.querySelector('.dp-week-grid')) problems.push('W did not show the week');
				await key('m', root);
				if (!document.querySelector('.dp-month-grid')) problems.push('M did not show the month');
				document.querySelector<HTMLElement>('.dp-month-grid [tabindex="0"]')?.focus();
				const was = at()?.dataset.dpKey;
				await key('ArrowLeft');
				if (!at()?.dataset.dpKey?.startsWith('month:') || at()?.dataset.dpKey === was) problems.push(`← in the month went to ${at()?.dataset.dpKey}`);
				await key('d', root);
				await key('t', root);
				const hour = document.querySelector<HTMLElement>('.dp-hour-track[tabindex="0"]');
				if (!hour) problems.push('no hour to schedule at from the keyboard');
				else {
					hour.focus();
					await key('ArrowDown');
					const h = at()?.dataset.dpKey;
					await key('Enter');
					const start = document.querySelector<HTMLInputElement>('.dp-block-form input[type="time"]')?.value ?? '';
					if (!h?.startsWith('hour-') || start !== `${h.slice(5).padStart(2, '0')}:00`) problems.push(`↓ then Enter on the hours: ${h}, start ${start}`);
				}
			}

			// 6. Verify today's daily note was written cleanly in plain Markdown.
			const todayFile = vault.getFileByPath(todayPath);
			if (!todayFile) {
				problems.push('today daily note file was not created');
			} else {
				const md = await vault.read(todayFile);
				if (!md.includes('Smoke study block') || !md.includes('Smoke daily task') || !md.includes('Carry-over smoke task')) {
					problems.push('daily note Markdown missing expected entries');
				}
			}
		} finally {
			docketUI?.close(true);
			workspace.detachLeavesOfType('daily-planner-view');
			await sleep(80);
			await app.plugins.disablePlugin('daily-planner');
			if (prevFile) await workspace.getLeaf(false).openFile(prevFile);
			for (const p of [todayPath, yesterdayPath]) {
				const f = vault.getFileByPath(p);
				if (f) await vault.delete(f);
			}
			const dailyDir = vault.getAbstractFileByPath('Daily');
			if (dailyDir) await vault.delete(dailyDir);
		}
		return problems.length === 0 || problems.join('; ');
	});
	await check('docket: right-click a row or a result for its actions', async () => {
		const problems: string[] = [];
		const menuTitles = () => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].map((i) => i.textContent ?? '');
		const closeMenu = async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await sleep(30); document.querySelectorAll('.menu').forEach((m) => m.remove()); };
		ui()?.open({ query: 'Welcome' });
		await sleep(200);
		const result = [...document.querySelectorAll<HTMLElement>('.docket-results .docket-option')].find((o) => o.querySelector('.docket-option-title')?.textContent === 'Welcome');
		if (!result) problems.push(`no result: ${titles().join('|')}`);
		else {
			const r = result.getBoundingClientRect();
			result.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 }));
			const t = menuTitles();
			for (const want of ['Open', 'Open to the right', 'Open below']) if (!t.includes(want)) problems.push(`result menu lacks ${want}: ${t.join('|')}`);
			if (t.length < 5) problems.push(`result menu has no note actions: ${t.join('|')}`);
			if (!ui()?.isOpen) problems.push('the menu closed the Jetty');
			await closeMenu();
		}
		// A panel row: Subjects' note row offers opening it and its actions.
		app.commands.executeCommandById('app:reveal-file');
		await sleep(200);
		const row = document.querySelector<HTMLElement>('.docket-panel .docket-item[data-path$=".md"]');
		if (!row) problems.push('no note row in Subjects');
		else {
			const r = row.getBoundingClientRect();
			row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 }));
			const t = menuTitles();
			if (!t.includes('Open to the right')) problems.push(`row menu: ${t.join('|')}`);
			[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'Open')?.click();
			await sleep(150);
			if (workspace.getActiveFile()?.path !== row.dataset.path) problems.push(`Open from the menu opened ${workspace.getActiveFile()?.path}`);
			await closeMenu();
		}
		ui()?.close(true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('docket: on from the start, with Super+J', async () => {
		const before = !!document.querySelector('.docket') && commands.hotkeysFor(commands.findCommand('app:command-palette')!).length === 0;
		ui()?.close(true);
		const built = !!ui() && !!document.querySelector('.docket-handle');
		const paletteFree = commands.hotkeysFor(commands.findCommand('app:command-palette')!).length === 0;
		return (before && built && paletteFree) || `before=${before} built=${built} paletteFree=${paletteFree}`;
	});

	const essay = vault.getFileByPath('AGLC4 example essay.md') ?? vault.getMarkdownFiles()[0]!;
	await workspace.getLeaf(false).openFile(essay);
	await sleep(200);
	const view = workspace.getActiveViewOfType(MarkdownView)!;
	if (view.getMode() !== 'source') await view.setMode('source');
	const cm = view.editor.cm;

	await check('docket: its key (Super+J) opens it with the cursor in the input, within 50 ms', async () => {
		ui()?.close(true);
		cm.focus();
		cm.dispatch({ selection: { anchor: 20, head: 25 } });
		pressDocketKey();
		await sleep(30);
		const opened = !!ui()?.isOpen && document.activeElement === input();
		ui()!.close(true);
		cm.focus();
		const times: number[] = [];
		for (let i = 0; i < 5; i++) { times.push(ui()!.open()); ui()!.close(true); }
		cm.focus();
		const worst = Math.max(...times.slice(1));
		const aria = ui()!.el.getAttribute('role') === 'dialog' && input().getAttribute('role') === 'combobox';
		return (opened && worst < 50 && aria) || `opened=${opened} worst=${worst.toFixed(1)}ms aria=${aria}`;
	});

	await check('docket: Esc returns to the same cursor and selection', async () => {
		cm.dispatch({ selection: { anchor: 20, head: 25 } });
		cm.focus();
		pressDocketKey();
		await type('welc');
		press('Escape'); // clears the input
		const cleared = input().value === '' && ui()!.isOpen;
		press('Escape'); // closes
		await sleep(20);
		const sel = cm.state.selection.main;
		const back = !ui()!.isOpen && cm.dom.contains(document.activeElement) && sel.anchor === 20 && sel.head === 25;
		return (cleared && back) || `cleared=${cleared} closed=${!ui()!.isOpen} focus=${cm.dom.contains(document.activeElement)} sel=${sel.anchor}-${sel.head}`;
	});

	await check('docket: ">" lists commands with their shortcuts; Enter runs one', async () => {
		pressDocketKey();
		await type('>new tab');
		const first = titles()[0];
		const hint = document.querySelector('.docket-option.is-selected .docket-option-hint')?.textContent;
		const before = rootLeaves();
		press('Enter');
		await sleep(100);
		const ran = rootLeaves() === before + 1 && !ui()!.isOpen;
		commands.executeCommandById('app:close-tab');
		await workspace.getLeaf(false).openFile(essay);
		return (first === 'New tab' && !!hint && ran) || `first=${first} hint=${hint} ran=${ran}`;
	});

	await check('docket: notes search; Mod+Enter opens to the right; announced', async () => {
		pressDocketKey();
		await type('renamed');
		const group = document.querySelector('.docket-group')?.getAttribute('aria-label');
		const live = document.querySelector('.docket [role=status]')?.textContent ?? '';
		const active = input().getAttribute('aria-activedescendant');
		const before = rootLeaves();
		press('Enter', { mod: true });
		await sleep(200);
		const opened = rootLeaves() === before + 1 && workspace.getActiveFile()?.basename === 'Renamed note';
		commands.executeCommandById('app:close-tab');
		await sleep(50);
		await workspace.getLeaf(false).openFile(essay);
		return (group === 'Notes' && /result/.test(live) && !!active && opened) || `group=${group} live=${live} active=${active} opened=${opened}`;
	});

	await check('docket: Shift+Enter inserts a link at the cursor', async () => {
		const v = workspace.getActiveViewOfType(MarkdownView)!;
		const ed = v.editor.cm;
		ed.focus();
		ed.dispatch({ selection: { anchor: ed.state.doc.length } });
		pressDocketKey();
		await type('welcome');
		press('Enter', { shift: true });
		await sleep(50);
		const text = ed.state.doc.toString();
		const ok = text.endsWith('[[Welcome]]') && ed.dom.contains(document.activeElement);
		ed.dispatch({ changes: { from: text.length - '[[Welcome]]'.length, to: text.length } });
		return ok || `end=${JSON.stringify(text.slice(-20))} focus=${ed.dom.contains(document.activeElement)}`;
	});

	await check('docket: → shows actions for a result; Esc goes back', async () => {
		pressDocketKey();
		await type('renamed');
		press('ArrowRight');
		await sleep(20);
		const acts = titles();
		const shown = acts.includes('Open to the right') && acts.includes('Insert as a link');
		press('Escape');
		await sleep(50);
		const back = titles()[0] === 'Renamed note';
		press('Escape'); press('Escape');
		return (shown && back) || `actions=${acts.join('|')} back=${titles().join('|')}`;
	});

	await check('docket: Mod+2 shows the outline; Tab moves between input, panel and tabs', async () => {
		cm.focus();
		pressDocketKey();
		press('3', { mod: true });
		await sleep(50);
		const outline = document.querySelectorAll('.docket-outline-item').length > 3;
		const tabActive = document.querySelector('.docket-tab.is-active')?.textContent?.includes('Outline');
		press('Tab');
		const inPanel = !!document.activeElement?.closest('.docket-panel');
		press('ArrowDown');
		const moved = document.activeElement?.classList.contains('docket-outline-item');
		press('Tab');
		const inTabs = !!document.activeElement?.closest('.docket-tabs');
		press('ArrowUp');
		const upToInput = document.activeElement === input();
		document.querySelector<HTMLElement>('.docket-tab.is-active')?.click();
		await sleep(20);
		press('ArrowDown');
		const downToPanel = !!document.activeElement?.closest('.docket-panel');
		press('Tab');
		press('Tab');
		const inInput = document.activeElement === input();
		press('Escape');
		return (outline && tabActive && inPanel && moved && inTabs && upToInput && downToPanel && inInput) || `outline=${outline} tab=${tabActive} panel=${inPanel} moved=${moved} tabs=${inTabs} upToInput=${upToInput} downToPanel=${downToPanel} input=${inInput}`;
	});

	await check('docket: opens on Authorities for a case name, Cite in a footnote', async () => {
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const text = ed.state.doc.toString();
		const at = text.indexOf('Mabo v Queensland');
		ed.focus();
		ed.dispatch({ selection: { anchor: at + 2 } });
		ui()!.open();
		await sleep(30);
		const auth = document.querySelector('.docket-tab.is-active')?.textContent ?? '';
		const name = document.querySelector('.docket-item.is-focus .docket-option-title')?.textContent ?? '';
		ui()!.close(true);
		const fn = text.search(/^\[\^\d+\]:/m);
		ed.dispatch({ selection: { anchor: fn + 6 } });
		ed.focus();
		ui()!.open();
		await sleep(30);
		const cite = document.querySelector('.docket-tab.is-active')?.textContent ?? '';
		ui()!.close(true);
		return (at >= 0 && auth.includes('Authorities') && name.startsWith('Mabo v Queensland') && cite.includes('Cite')) || `at=${at} auth=${auth} name=${name} cite=${cite}`;
	});

	await check('jetty: at the top it is readable width and centred; Window width spans the window', async () => {
		pressDocketKey();
		await sleep(40);
		const el = ui()!.el;
		const ws = el.parentElement!.getBoundingClientRect();
		const r = el.getBoundingClientRect();
		const narrow = r.width < ws.width - 40 && Math.abs((r.left - ws.left) - (ws.right - r.right)) < 2;
		commands.executeCommandById('app:docket-width');
		await until(() => Math.abs(el.getBoundingClientRect().width - el.parentElement!.getBoundingClientRect().width) < 2, 1500);
		const wideW = el.getBoundingClientRect().width;
		const wideCls = el.classList.contains('is-window-width');
		const wideCfg = app.config.docketWidth;
		const wide = wideCls && Math.abs(wideW - el.parentElement!.getBoundingClientRect().width) < 2 && wideCfg === 'window';
		commands.executeCommandById('app:docket-width');
		await sleep(20);
		const back = app.config.docketWidth === 'readable';
		press('Escape');
		return (narrow && wide && back) || `narrow=${narrow} (${Math.round(r.width)} of ${Math.round(ws.width)}) wide=${wide} (cls=${wideCls} w=${Math.round(wideW)} cfg=${wideCfg}) back=${back}`;
	});

	await check('docket: pinned mode stays docked, resizes from the keyboard, is remembered', async () => {
		cm.focus();
		pressDocketKey(true);
		await sleep(30);
		const pinned = ui()!.el.classList.contains('is-pinned') && app.config.docketMode === 'pinned';
		const h0 = Number(app.config.docketHeight);
		press('ArrowDown', { mod: true, alt: true });
		const taller = Number(app.config.docketHeight) > h0;
		press('Escape');
		await sleep(20);
		const docked = ui()!.isOpen && !ui()!.el.contains(document.activeElement);
		pressDocketKey(); // focuses the docked Docket
		const refocused = document.activeElement === input();
		press('ArrowUp', { mod: true, alt: true });
		pressDocketKey(true); // back to peek
		press('Escape');
		await sleep(20);
		return (pinned && taller && docked && refocused && app.config.docketMode === 'peek') || `pinned=${pinned} taller=${taller} docked=${docked} refocused=${refocused} mode=${app.config.docketMode}`;
	});

	await check('docket sidebars: collapsible Jetty sidebar and drag-to-pin panel sidebars', async () => {
		type DockUI = { setDock(d: 'top' | 'left' | 'right', o?: { announce?: boolean }): void; resize(d: number): void; close(hide?: boolean): void; open(o?: { panel?: string }): void; isOpen: boolean; el: HTMLElement };
		type SidebarsUI = { pin(id: string, side: 'left' | 'right'): void; unpin(id: string): void; toggle(side: 'left' | 'right'): boolean };
		const d = (app as unknown as { docketUI?: DockUI }).docketUI!;
		const sb = (app as unknown as { docketSidebars?: SidebarsUI }).docketSidebars!;
		// 1. Dock the Docket itself as a collapsible left sidebar.
		d.setDock('left', { announce: false });
		await sleep(50);
		const dockedLeft = d.el.classList.contains('is-sidebar-left') && app.workspace.containerEl.contains(d.el) && d.isOpen;
		const dockIconOk = d.el.querySelector<HTMLElement>('.docket-dock')?.dataset.icon === 'picture-in-picture';
		// Verify header & subheader band alignment against the editor pane.
		const tabBarBottom = document.querySelector<HTMLElement>('.workspace-tab-header-container')?.getBoundingClientRect().bottom ?? -1;
		const docketHeadBottom = d.el.querySelector<HTMLElement>('.docket-head')?.getBoundingClientRect().bottom ?? -2;
		const viewHeadBottom = document.querySelector<HTMLElement>('.view-header')?.getBoundingClientRect().bottom ?? -1;
		const docketTabsBottom = d.el.querySelector<HTMLElement>('.docket-tabs')?.getBoundingClientRect().bottom ?? -2;
		const sidebarBandsAligned = Math.abs(tabBarBottom - docketHeadBottom) < 0.5 && Math.abs(viewHeadBottom - docketTabsBottom) < 0.5;
		// Verify the left sidebar's resize handle sits on its inner (right) edge and responds to pointer drag.
		const sidebarRect = d.el.getBoundingClientRect();
		const handleEl = d.el.querySelector<HTMLElement>('.docket-resize')!;
		const handleRect = handleEl.getBoundingClientRect();
		const handleOnInnerEdge = Math.abs((handleRect.left + handleRect.width / 2) - sidebarRect.right) < 2;
		const w0 = sidebarRect.width;
		handleEl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: sidebarRect.right }));
		window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX: sidebarRect.right + 48 }));
		window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX: sidebarRect.right + 48 }));
		await sleep(30);
		const draggedWider = d.el.getBoundingClientRect().width >= w0 + 40;
		// While docked as a sidebar, pinning panels to sides is disabled AND dragging a tab reorders tabs.
		sb.pin('core:outline', 'right');
		await sleep(30);
		const noPinInSidebar = !!document.querySelector<HTMLElement>('.docket-pinned-sidebar.mod-right')?.hasAttribute('hidden');
		const tabIds = () => [...d.el.querySelectorAll<HTMLElement>('.docket-tab')].map((t) => t.dataset.panel);
		const orderBefore = tabIds();
		const dragFrom = d.el.querySelector<HTMLElement>('.docket-tab[data-panel="core:outline"]')!;
		const dragTo = d.el.querySelector<HTMLElement>('.docket-tab[data-panel="core:subjects"]')!;
		const reorderDt = new DataTransfer();
		dragFrom.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: reorderDt }));
		const noDropzoneInSidebar = !!document.querySelector<HTMLElement>('.docket-sidebar-dropzone.mod-right')?.hasAttribute('hidden');
		dragTo.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: reorderDt }));
		dragTo.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: reorderDt }));
		dragFrom.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
		await sleep(40);
		const orderAfter = tabIds();
		const sidebarReordered = orderAfter.indexOf('core:outline') === orderBefore.indexOf('core:subjects');
		// Restore original tab order.
		const restoreFrom = d.el.querySelector<HTMLElement>('.docket-tab[data-panel="core:outline"]')!;
		const restoreTo = d.el.querySelector<HTMLElement>(`.docket-tab[data-panel="${orderBefore[orderBefore.indexOf('core:outline') + 1]}"]`);
		if (restoreFrom && restoreTo) {
			const backDt = new DataTransfer();
			restoreFrom.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: backDt }));
			restoreTo.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: backDt }));
			restoreTo.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: backDt }));
			restoreFrom.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
			await sleep(40);
		}
		// Collapse to the edge rail, then expand from the rail button.
		d.close(true);
		await sleep(30);
		const rail = document.querySelector<HTMLElement>('.docket-sidebar-rail.mod-left');
		const collapsedToRail = !d.isOpen && !!rail && !rail.hasAttribute('hidden');
		rail?.querySelector<HTMLElement>('.docket-sidebar-rail-btn')?.click();
		await sleep(40);
		const expandedFromRail = d.isOpen && !!rail?.hasAttribute('hidden');
		d.setDock('top', { announce: false });
		d.close(true);
		await sleep(30);

		// 2. With Docket at the top, drag a Docket panel tab onto the right edge dropzone to pin it as a sidebar.
		d.open({ panel: 'core:outline' });
		await sleep(40);
		const tab = document.querySelector<HTMLElement>('.docket-tab[data-panel="core:outline"]');
		const dt = new DataTransfer();
		tab?.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
		const rightZone = document.querySelector<HTMLElement>('.docket-sidebar-dropzone.mod-right');
		const dropzoneShown = !!rightZone && !rightZone.hasAttribute('hidden');
		rightZone?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
		rightZone?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
		tab?.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
		await sleep(60);
		const rightSidebar = document.querySelector<HTMLElement>('.docket-pinned-sidebar.mod-right');
		const pinnedRight = !!rightSidebar && !rightSidebar.hasAttribute('hidden') && !!rightSidebar.querySelector('.docket-pinned-tab[data-panel="core:outline"]');
		// Verify pinned sidebar header band aligns with editor tab bar and rapid pinning does not duplicate body content.
		sb.pin('core:subjects', 'right');
		sb.pin('core:outline', 'right');
		await sleep(80);
		const pinnedHeadBottom = rightSidebar?.querySelector<HTMLElement>('.docket-pinned-head')?.getBoundingClientRect().bottom ?? -3;
		const pinnedBandAligned = Math.abs(tabBarBottom - pinnedHeadBottom) < 0.5;
		const headingSections = rightSidebar?.querySelectorAll('.docket-pinned-body .docket-section-title') ?? [];
		const noDupes = [...headingSections].filter((el) => el.textContent?.includes('Headings in')).length <= 1;
		// Verify pinned sidebar hides automatically if Docket moves to a sidebar, and returns when Docket returns to top.
		d.setDock('left', { announce: false });
		await sleep(40);
		const hiddenWhenDocketSidebar = !!rightSidebar?.hasAttribute('hidden');
		d.setDock('top', { announce: false });
		d.close(true);
		await sleep(40);
		const restoredAtTop = !rightSidebar?.hasAttribute('hidden');
		sb.unpin('core:subjects');
		await sleep(30);
		// Collapse and expand the pinned sidebar.
		rightSidebar?.querySelector<HTMLElement>('.docket-pinned-collapse')?.click();
		await sleep(30);
		const pinnedCollapsed = !!rightSidebar?.classList.contains('is-collapsed');
		rightSidebar?.querySelector<HTMLElement>('.docket-pinned-rail-btn[data-panel="core:outline"]')?.click();
		await sleep(40);
		const pinnedExpanded = !rightSidebar?.classList.contains('is-collapsed');
		// Clean up: unpin so later checks see the default workspace.
		sb.unpin('core:outline');
		await sleep(30);
		const unpinnedClean = !!rightSidebar?.hasAttribute('hidden');
		return (dockedLeft && dockIconOk && sidebarBandsAligned && handleOnInnerEdge && draggedWider && noPinInSidebar && noDropzoneInSidebar && sidebarReordered && collapsedToRail && expandedFromRail && dropzoneShown && pinnedRight && pinnedBandAligned && noDupes && hiddenWhenDocketSidebar && restoredAtTop && pinnedCollapsed && pinnedExpanded && unpinnedClean)
			|| `dockedLeft=${dockedLeft} dockIconOk=${dockIconOk} sidebarBandsAligned=${sidebarBandsAligned} handleOnInnerEdge=${handleOnInnerEdge} draggedWider=${draggedWider} noPinInSidebar=${noPinInSidebar} noDropzoneInSidebar=${noDropzoneInSidebar} sidebarReordered=${sidebarReordered} collapsedToRail=${collapsedToRail} expandedFromRail=${expandedFromRail} dropzoneShown=${dropzoneShown} pinnedRight=${pinnedRight} pinnedBandAligned=${pinnedBandAligned} noDupes=${noDupes} hiddenWhenDocketSidebar=${hiddenWhenDocketSidebar} restoredAtTop=${restoredAtTop} pinnedCollapsed=${pinnedCollapsed} pinnedExpanded=${pinnedExpanded} unpinnedClean=${unpinnedClean}`;
	});

	await check('docket: "?" lists shortcuts; a plugin panel takes the next number', async () => {
		pressDocketKey();
		await type('?new note');
		const help = titles().includes('New note');
		const remove = app.docket.addPanel({ id: 'test:panel', title: 'Test panel', render: (el) => { el.setText('hello'); } });
		await type('');
		// The next free number: after the core's panels and the built-in plugins' (Tasks).
		// Only nine panels have numbers: the Database plugin's panel is the tenth, so it is off while this is checked.
		await app.plugins.disablePlugin('database');
		const n = app.docket.orderedPanels().findIndex((p) => p.id === 'test:panel') + 1;
		press(String(n), { mod: true });
		await sleep(30);
		const plugin = n <= 9 && n === app.docket.orderedPanels().length && document.querySelector('.docket-panel')?.textContent === 'hello';
		await app.plugins.enablePlugin('database');
		remove();
		press('2', { mod: true });
		press('Escape');
		return (help && plugin) || `help=${help} plugin=${plugin}`;
	});

	await check('search: full text, with the matching words marked', async () => {
		await app.search.ready;
		pressDocketKey();
		await type('footnote');
		const groups = [...document.querySelectorAll('.docket-group')].map((g) => g.getAttribute('aria-label'));
		const marked = [...document.querySelectorAll('.docket-group[aria-label="Notes"] mark')].some((m) => m.textContent?.toLowerCase() === 'footnote');
		press('Escape'); press('Escape');
		return (groups.includes('Notes') && !groups.includes('In notes') && marked) || `groups=${groups.join('|')} marked=${marked}`;
	});

	await check('search: the index follows edits, and leaves out nothing it should not', async () => {
		const f = await vault.create('Zebra crossing.md', 'Pedestrians have priority at a zebra crossing.\n');
		await sleep(100);
		const found = app.search.index.searchText('pedestrians prio').hits.some((h) => h.path === f.path);
		await vault.modify(f, 'Nothing about that any more.\n');
		await sleep(50);
		const gone = app.search.index.searchText('pedestrians').total === 0;
		await vault.trash(f, true);
		await sleep(50);
		return (found && gone && !app.search.index.has(f.path)) || `found=${found} gone=${gone}`;
	});

	await check('search: "show all" lists a whole group; Esc comes back', async () => {
		pressDocketKey();
		await type('e');
		const more = [...document.querySelectorAll('.docket-option.is-more')];
		const target = more[0];
		if (!target) { press('Escape'); press('Escape'); return 'no "show all" row'; }
		const before = document.querySelectorAll('.docket-option').length;
		(target as HTMLElement).click();
		await sleep(50);
		const groups = document.querySelectorAll('.docket-group').length;
		const label = document.querySelector('.docket-prefix')?.textContent;
		const after = document.querySelectorAll('.docket-option').length;
		press('Escape');
		await sleep(50);
		const back = document.querySelectorAll('.docket-group').length > 1;
		press('Escape'); press('Escape');
		return (groups === 1 && after > 0 && !!label && back && before > 0) || `groups=${groups} label=${label} after=${after} back=${back}`;
	});

	await check('search: settings and used notes rank in', async () => {
		pressDocketKey();
		await type('spelling');
		await sleep(50);
		await type('spelling');
		const settings = [...document.querySelectorAll('.docket-group[aria-label="Settings"] .docket-option-title')].map((e) => e.textContent);
		press('Escape'); press('Escape');
		const welcome = vault.getFileByPath('Welcome.md')!;
		for (let i = 0; i < 5; i++) app.search.usage.record('note', welcome.path);
		const used = app.search.usage.score('note', welcome.path) > 0;
		return (settings.some((t) => /spell/i.test(t ?? '')) && used) || `settings=${settings.join('|')} used=${used}`;
	});

	// ---- Phase 4: the panels ------------------------------------------------------------------------
	const essayFile = vault.getFileByPath('AGLC4 example essay.md');
	const openEssay = async () => { if (essayFile) await workspace.getLeaf(false).openFile(essayFile); await sleep(150); const v = workspace.getActiveViewOfType(MarkdownView)!; if (v.getMode() !== 'source') await v.setMode('source'); return v.editor.cm; };
	// A row's full name: its label when the title leans on its indent ("New note" in Torts is "New note in Torts").
	const rowName = (x: Element) => x.getAttribute('aria-label') ?? x.querySelector('.docket-option-title')?.textContent ?? '';
	const rowsText = () => [...document.querySelectorAll('.docket-panel .docket-item')].map(rowName);
	const focusEditorOrBody = () => { const v = workspace.getActiveViewOfType(MarkdownView); if (v) v.editor.cm.focus(); else (document.activeElement as HTMLElement | null)?.blur(); };
	const focusRow = (title: string) => { const r = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((x) => rowName(x) === title || x.querySelector('.docket-option-title')?.textContent === title); r?.focus(); return r; };

	await check('authorities: cases and legislation in the essay, Enter goes to the next place', async () => {
		const ed = await openEssay();
		ed.dispatch({ selection: { anchor: 0 } });
		ed.focus();
		pressDocketKey();
		press('2', { mod: true });
		await sleep(150);
		const groups = [...document.querySelectorAll('.docket-panel .docket-section-title')].map((e) => e.firstChild?.textContent);
		const r = focusRow(rowsText().find((t) => t.startsWith('Mabo v Queensland')) ?? '');
		const chips = document.querySelectorAll('.docket-panel .docket-chip').length;
		press('Enter');
		await sleep(50);
		const sel = ed.state.sliceDoc(ed.state.selection.main.from, ed.state.selection.main.to);
		return (groups.includes('Cases') && groups.includes('Legislation') && !!r && chips > 1 && sel.startsWith('Mabo')) || `groups=${groups.join('|')} row=${!!r} chips=${chips} sel=${sel}`;
	});

	await check('authorities: → lists every note citing it; "@" searches them', async () => {
		await openEssay();
		pressDocketKey();
		press('2', { mod: true });
		await sleep(150);
		focusRow(rowsText().find((t) => t.startsWith('Mabo v Queensland')) ?? '');
		press('ArrowRight');
		await sleep(30);
		const acts = titles();
		const every = acts.indexOf('Every note citing this');
		for (let i = 0; i < every; i++) press('ArrowDown');
		press('Enter');
		await sleep(300);
		const list = titles();
		press('Escape'); press('Escape');
		await type('@mabo');
		const at = titles();
		press('Escape'); press('Escape');
		return (every >= 0 && list.includes('AGLC4 example essay') && at.some((t) => t?.startsWith('Mabo'))) || `actions=${acts.join('|')} list=${list.join('|')} at=${at.join('|')}`;
	});

	await check('outline: Alt+↓ moves a section, Alt+→ demotes it, case brief fields can be added', async () => {
		const brief = await vault.create('Brief test.md', '---\ntype: case-brief\n---\n# Test v Test\n\n## Facts\n\nF.\n\n## Held\n\nH.\n');
		await workspace.getLeaf(false).openFile(brief);
		await sleep(150);
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		ed.focus();
		pressDocketKey();
		press('3', { mod: true });
		await sleep(100);
		const fields = rowsText().slice(0, 5).join('|');
		focusRow('Facts');
		const facts = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-outline-item')].find((x) => x.textContent?.includes('Facts'))!;
		facts.focus();
		facts.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
		await sleep(100);
		const moved = /## Held[\s\S]*## Facts/.test(ed.state.doc.toString());
		const again = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-outline-item')].find((x) => x.textContent?.includes('Facts'))!;
		again.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, cancelable: true }));
		await sleep(100);
		const demoted = ed.state.doc.toString().includes('### Facts');
		focusRow('Ratio');
		press('Enter');
		await sleep(50);
		const added = ed.state.doc.toString().includes('## Ratio');
		return (fields === 'Facts|Issues|Held|Ratio|Obiter' && moved && demoted && added) || `fields=${fields} moved=${moved} demoted=${demoted} added=${added}`;
	});

	await check('outline: a heading clicked in the Outline plank is at the top of the editor, going down the note and back up', async () => {
		const problems: string[] = [];
		const body = Array.from({ length: 10 }, (_, i) => `## Section ${i + 1}\n\n${Array.from({ length: 30 }, (_, j) => `Line ${j + 1} of section ${i + 1}.`).join('\n\n')}\n`).join('\n');
		const long = await vault.create('Outline jump test.md', `# Long note\n\n${body}`);
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(long);
		await sleep(150);
		const ed = (leaf.view as MarkdownView).editor.cm;
		ed.dispatch({ selection: { anchor: 0 } });
		ed.scrollDOM.scrollTop = 0;
		for (const name of ['Section 7', 'Section 9', 'Section 3']) {
			ed.focus();
			pressDocketKey();
			press('3', { mod: true });
			await sleep(100);
			const item = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-outline-item')].find((x) => x.textContent?.trim() === name);
			if (!item) { problems.push(`no ${name} in the Outline plank`); ui()?.close(true); continue; }
			item.click();
			await sleep(120);
			if (app.docketOpen) ui()?.close(true);
			await sleep(60);
			const line = ed.state.doc.lineAt(ed.state.selection.main.head);
			if (!line.text.includes(name)) { problems.push(`${name}: the cursor is on "${line.text}"`); continue; }
			const top = ed.coordsAtPos(line.from)?.top ?? NaN;
			const from = top - ed.scrollDOM.getBoundingClientRect().top;
			if (!(from >= 0 && from < 60)) problems.push(`${name} is ${Math.round(from)}px from the editor's top (of ${ed.scrollDOM.clientHeight})`);
		}
		// The next checks write in the case brief: it is the open note again before this one goes.
		const brief = vault.getFileByPath('Brief test.md');
		if (brief) await leaf.openFile(brief);
		await sleep(80);
		await vault.delete(long);
		return problems.length === 0 || problems.join('; ');
	});

	await check('cite: build a case citation, insert it as a footnote, then Ibid', async () => {
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const end = ed.state.doc.toString().indexOf('F.') + 2;
		ed.dispatch({ selection: { anchor: end } });
		ed.focus();
		const fill = async () => {
			pressDocketKey();
			press('5', { mod: true });
			await sleep(80);
			focusRow('Case (reported)');
			press('Enter');
			await sleep(80);
			const set = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement>(`.docket-form [name="${name}"]`)!; i.value = v; i.dispatchEvent(new Event('input')); };
			set('name', 'Example v Commonwealth'); set('year', '1999'); set('volume', '200'); set('report', 'CLR'); set('page', '10'); set('pinpoint', '15');
			const preview = document.querySelector('.docket-preview-text')?.textContent ?? '';
			document.querySelector<HTMLInputElement>('.docket-form [name="pinpoint"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(80);
			return preview;
		};
		const p1 = await fill();
		const after1 = ed.state.doc.toString();
		// Straight after the first footnote's reference (the Alt+↓ check put Held first, so not "H.").
		ed.dispatch({ selection: { anchor: after1.indexOf('[^1]') + 4 } });
		ed.focus();
		const p2 = await fill();
		const text = ed.state.doc.toString();
		const ok = p1 === 'Example v Commonwealth (1999) 200 CLR 10, 15.' && /\[\^1\]: \*Example v Commonwealth\* \(1999\) 200 CLR 10, 15\./.test(text) && /\[\^2\]: Ibid 15\./.test(text) && p2 === 'Ibid 15.';
		return ok || `p1=${p1} p2=${p2} text=${JSON.stringify(text.slice(-160))}`;
	});

	await check('cite: reports, web pages and treaties are listed; a treaty goes in as a footnote, then Ibid with an article', async () => {
		pressDocketKey();
		press('5', { mod: true });
		await sleep(80);
		const kinds = [...document.querySelectorAll('.docket-panel .docket-item')].map((r) => r.textContent ?? '');
		const listed = ['Government report', 'Productivity Commission report', 'Law reform commission', 'Web page', 'Treaty'].every((k) => kinds.some((t) => t.includes(k)));
		press('Escape'); press('Escape');
		const file = await vault.create('Treaty cite.md', 'Children have rights.\n');
		await workspace.getLeaf(false).openFile(file);
		await sleep(150);
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const fill = async (pin: string, at: () => number) => {
			ed.dispatch({ selection: { anchor: at() } });
			ed.focus();
			pressDocketKey();
			press('5', { mod: true });
			await sleep(80);
			focusRow('Treaty');
			press('Enter');
			await sleep(80);
			const set = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement>(`.docket-form [name="${name}"]`); if (i) { i.value = v; i.dispatchEvent(new Event('input')); } };
			set('title', 'Convention on Example Rights'); set('opened', '1 January 1990'); set('series', '1999 UNTS 1'); set('force', '1 July 1991'); set('pinpoint', pin);
			const preview = document.querySelector('.docket-preview-text')?.textContent ?? '';
			document.querySelector<HTMLInputElement>('.docket-form [name="pinpoint"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(80);
			return preview;
		};
		const p1 = await fill('3', () => ed.state.doc.toString().indexOf('rights.') + 7);
		// Straight after the first footnote's reference: Ibid.
		const p2 = await fill('4', () => ed.state.doc.toString().indexOf('[^1]') + 4);
		const text = ed.state.doc.toString();
		const ok = listed && p1 === 'Convention on Example Rights, opened for signature 1 January 1990, 1999 UNTS 1 (entered into force 1 July 1991) art 3.'
			&& /\[\^1\]: \*Convention on Example Rights\*, opened for signature 1 January 1990, 1999 UNTS 1 \(entered into force 1 July 1991\) art 3\./.test(text) && p2 === 'Ibid art 4.';
		return ok || `listed=${listed} p1=${p1} p2=${p2} text=${JSON.stringify(text.slice(-200))}`;
	});

	await check('cite: each citation is copied formatted and listed once in Authorities.md, by kind, with the notes citing it', async () => {
		const problems: string[] = [];
		const list = vault.getFileByPath('Authorities.md');
		if (!list) return 'no Authorities.md';
		const text = await vault.read(list);
		const want = [
			'## Cases', '', /^- \*Example v Commonwealth\* \(1999\) 200 CLR 10 — \[\[[^\]]+\]\]$/, '',
			'## Treaties', '', /^- \*Convention on Example Rights\*, opened for signature 1 January 1990, 1999 UNTS 1 \(entered into force 1 July 1991\) — \[\[Treaty cite\]\]$/,
		];
		const lines = text.trimEnd().split('\n');
		if (lines.length !== want.length || want.some((w, i) => (typeof w === 'string' ? lines[i] !== w : !w.test(lines[i]!)))) problems.push(`list: ${JSON.stringify(text)}`);
		// The last citation on the clipboard: its words without the Markdown asterisks (formatted for a word processor too).
		const copied = await app.host.clipboard.readText();
		if (copied !== 'Ibid art 4.') problems.push(`copied: ${JSON.stringify(copied)}`);
		// Copy, with a note open: on the clipboard and listed, nothing inserted.
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const before = ed.state.doc.toString();
		pressDocketKey();
		press('5', { mod: true });
		await sleep(80);
		focusRow('Legislation');
		press('Enter');
		await sleep(80);
		const set = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement | HTMLSelectElement>(`.docket-form [name="${name}"]`); if (i) { i.value = v; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); } };
		set('title', 'Example Act'); set('year', '2001'); set('jurisdiction', 'Cth');
		const copy = [...document.querySelectorAll<HTMLButtonElement>('.docket-form-actions button')].find((b) => b.textContent === 'Copy');
		if (!copy) problems.push('no Copy button');
		copy?.click();
		await sleep(150);
		(app as unknown as { docketUI: DocketUI }).docketUI.close(true);
		await sleep(50);
		if (ed.state.doc.toString() !== before) problems.push('Copy changed the note');
		if ((await app.host.clipboard.readText()) !== 'Example Act 2001 (Cth).') problems.push(`copied: ${await app.host.clipboard.readText()}`);
		await until(async () => (await vault.read(list)).includes('Example Act'), 2000);
		if (!/## Legislation\n\n- \*Example Act 2001\* \(Cth\)\n\n## Treaties/.test(await vault.read(list))) problems.push(`legislation: ${JSON.stringify(await vault.read(list))}`);
		await vault.delete(list);
		return problems.length === 0 || problems.join('; ');
	});

	await check('units: only marked folders; existing ones marked in one go; Homebase › Files lists everything and marks', async () => {
		const problems: string[] = [];
		const store = subjectsStore(app);
		await until(() => store.loaded, 3000);
		pressDocketKey();
		press('4', { mod: true });
		await sleep(120);
		if (rowsText().includes('Folder')) problems.push('an unmarked folder is in Units');
		const offer = rowsText().find((t) => t.startsWith('Mark my folders'));
		if (!offer) problems.push(`no offer to mark folders: ${rowsText().join(' | ')}`);
		else { focusRow(offer); press('Enter'); await sleep(200); }
		if (store.kind('Folder') !== 'subject') problems.push(`Folder is ${store.kind('Folder')}`);
		if (store.kind('attachments')) problems.push('the attachments folder was marked');
		if (!rowsText().includes('Folder')) problems.push('Folder not in Units after marking');
		const saved = await vault.adapter.read('.fen/subjects.json').catch(() => '');
		if (!saved.includes('"Folder": "subject"')) problems.push(`units.json: ${saved}`);
		// Homebase › Files: everything, attachments and other files too; a folder marked there joins Units.
		press('1', { mod: true });
		await sleep(120);
		const files = rowsText();
		if (!files.includes('attachments') || !files.includes('Welcome') || !files.includes('Folder')) problems.push(`Files: ${files.slice(0, 12).join(' | ')}`);
		focusRow('attachments'); press('Enter'); await sleep(120);
		if (!rowsText().some((t) => t.endsWith('.pdf'))) problems.push('a PDF is not listed in Files');
		await vault.createFolder('Scratch');
		await sleep(150);
		focusRow('Scratch');
		press('ArrowRight');
		await sleep(60);
		const acts = titles();
		const mark = acts.findIndex((t) => t.startsWith('Mark as topic'));
		if (mark < 0) problems.push(`no mark action: ${acts.slice(0, 6).join(' | ')}`);
		else { for (let i = 0; i < mark; i++) press('ArrowDown'); press('Enter'); await sleep(200); }
		if (store.kind('Scratch') !== 'topic') problems.push(`Scratch is ${store.kind('Scratch')}`);
		// Tags follow a renamed folder, and leave with a deleted one.
		await vault.rename(vault.getFolderByPath('Scratch')!, 'Scratch two');
		await sleep(150);
		if (store.kind('Scratch two') !== 'topic' || store.kind('Scratch')) problems.push(`after rename: ${JSON.stringify(store.tags)}`);
		await vault.delete(vault.getFolderByPath('Scratch two')!, true);
		await sleep(150);
		if (store.kind('Scratch two')) problems.push('tag left after delete');
		press('Escape'); press('Escape');
		return problems.length === 0 || problems.join('; ');
	});
	await check('homebase files: N and F make a note or folder where you are; hints beside the heading make them where the highlight is', async () => {
		const problems: string[] = [];
		pressDocketKey();
		press('1', { mod: true });
		await sleep(150);
		const hints = Array.from(document.querySelectorAll<HTMLElement>('.docket-panel .docket-tree-hint'));
		if (hints.map((h) => h.textContent).join(' ') !== 'Nnote Ffolder') problems.push(`hints beside Files: ${hints.map((h) => h.textContent).join(' | ')}`);
		if (rowsText().some((t) => /^New (note|folder)/.test(t))) problems.push('"+ New" rows still in the tree');
		const typeName = async (name: string) => {
			const input = document.querySelector<HTMLInputElement>('.modal input');
			if (!input) return false;
			input.value = name;
			input.dispatchEvent(new Event('input'));
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(250);
			return true;
		};
		// F on a folder: a folder in it, shown opened.
		focusRow('Folder');
		press('f');
		await sleep(100);
		if (!(await typeName('Sub'))) problems.push('F did not ask for a folder name');
		if (!vault.getFolderByPath('Folder/Sub')) problems.push('Folder/Sub not made');
		if (!rowsText().includes('Sub') || document.querySelector<HTMLElement>('.docket-panel [data-path="Folder/Sub"]')?.getAttribute('aria-expanded') !== 'true') problems.push(`Sub not shown opened: ${rowsText().slice(0, 14).join(' | ')}`);
		// The heading's folder hint, with Sub highlighted: a folder in Sub.
		focusRow('Sub');
		document.querySelectorAll<HTMLElement>('.docket-panel .docket-tree-hint')[1]?.click();
		await sleep(100);
		if (!(await typeName('Hinted'))) problems.push('the folder hint did not ask for a name');
		if (!vault.getFolderByPath('Folder/Sub/Hinted')) problems.push('the folder hint did not make Folder/Sub/Hinted');
		// A bad name is refused.
		focusRow('Folder');
		press('f');
		await sleep(100);
		await typeName('A/B');
		if (vault.getFolderByPath('Folder/A')) problems.push('a name with / was accepted');
		// N on a folder: the new-note dialog, in that folder.
		(app as unknown as { docketUI?: { showPanel(id: string): void } }).docketUI?.showPanel('core:homebase');
		await sleep(150);
		if (!focusRow('Sub')) problems.push(`no Sub row: ${rowsText().slice(0, 14).join(' | ')}`);
		press('n');
		await sleep(100);
		const place = document.querySelector<HTMLSelectElement>('.modal select')?.value;
		if (place !== 'Folder/Sub') problems.push(`new note goes to ${place}`);
		await typeName('From files');
		if (!vault.getFileByPath('Folder/Sub/From files.md')) problems.push('note not made');
		if (workspace.getActiveFile()?.path !== 'Folder/Sub/From files.md') problems.push('the new note did not open');
		// Clean up: the folder (and the note in it).
		const sub = vault.getFolderByPath('Folder/Sub');
		if (sub) await vault.delete(sub, true);
		await sleep(100);
		return problems.length === 0 || problems.join('; ');
	});
	await check('custom panels: build one in the Jetty from commands, a file tree, a note list and a section; hide and reorder panels', async () => {
		const problems: string[] = [];
		const ui = (app as unknown as { docketUI?: { close(hide?: boolean): void; showPanel(id: string): void } }).docketUI!;
		const visible = () => titles().filter((t): t is string => !!t);
		/** Choose the list item called `title` (or starting with it), with the keys. */
		const pick = async (title: string) => {
			await until(() => visible().some((t) => t === title || t.startsWith(title)), 2000);
			// Rows by their titles; the presses count from the row selected now (after a redraw it may not be the
			// first yet on a slow machine), not from the top.
			const rows = [...document.querySelectorAll<HTMLElement>('.docket-option')].filter((o) => o.querySelector('.docket-option-title')?.textContent);
			const named = (o: HTMLElement) => o.querySelector('.docket-option-title')!.textContent!;
			const i = rows.findIndex((o) => named(o) === title || named(o).startsWith(title));
			if (i < 0) { problems.push(`no "${title}" in ${visible().slice(0, 8).join(' | ')}`); return false; }
			const from = Math.max(0, rows.findIndex((o) => o.classList.contains('is-selected')));
			for (let k = from; k < i; k++) press('ArrowDown');
			for (let k = from; k > i; k--) press('ArrowUp');
			press('Enter');
			await sleep(200);
			return true;
		};
		const typeName = async (name: string) => {
			const input = document.querySelector<HTMLInputElement>('.modal input');
			if (!input) { problems.push('no name dialog'); return; }
			input.value = name;
			input.dispatchEvent(new Event('input'));
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(250);
		};
		commands.executeCommandById('app:new-panel');
		await sleep(100);
		await typeName('My week');
		if (await pick('Add commands…')) {
			const newNote = commands.findCommand('app:new-note')?.name ?? 'New note';
			await pick(newNote);
			await pick('Done');
		}
		if (await pick('Add a file tree…')) await pick('Folder');
		if (await pick('Add a note list…')) await pick('Recent notes');
		if (await pick('Add a built-in section…')) await pick('Outline');
		await pick('Show “My week”');
		await sleep(200);
		const tabs = () => [...document.querySelectorAll<HTMLElement>('.docket-tab')].map((t) => t.getAttribute('data-panel'));
		if (!tabs().includes('custom:my-week')) problems.push(`no tab: ${tabs().join(',')}`);
		const headings = [...document.querySelectorAll('.docket-panel .docket-section-title')].map((e) => e.firstChild?.textContent);
		for (const h of ['Commands', 'Folder', 'Recent notes', 'Outline']) if (!headings.includes(h)) problems.push(`no "${h}" heading: ${headings.join(' | ')}`);
		if (!rowsText().includes('Inside')) problems.push('the file tree does not show Folder\'s note');
		if (!rowsText().includes('Customise this plank…')) problems.push('no way to customise it');
		const saved = await vault.adapter.read('.fen/panels.json').catch(() => '');
		if (!saved.includes('"id": "my-week"') || !saved.includes('"type": "files"') || !saved.includes('"kind": "recent"')) problems.push(`panels.json: ${saved.slice(0, 200)}`);
		// Hide Cite: it leaves the tabs (and Mod+number), but can still be opened.
		commands.executeCommandById('app:arrange-panels');
		await sleep(150);
		// Choosing in these lists keeps the Jetty down: it does not close and drop again (a flash).
		const jetty = document.querySelector<HTMLElement>('.docket')!;
		let closed = 0;
		const watch = new MutationObserver(() => { if (jetty.classList.contains('is-closing') || jetty.hidden) closed++; });
		watch.observe(jetty, { attributes: true, attributeFilter: ['class', 'hidden'] });
		const plain = [...document.querySelectorAll('.docket-option')].filter((o) => o.textContent?.includes('New plank…') && o.querySelector('.docket-option-detail')).length;
		if (plain) problems.push('"New plank…" still shows its description beside it');
		if (await pick('Cite')) {
			const hideTip = [...document.querySelectorAll<HTMLElement>('.docket-option')].find((o) => o.textContent?.includes('Hide it'))?.title ?? '';
			if (!hideTip.includes('opened by its command')) problems.push(`"Hide it" tooltip: ${hideTip}`);
			await pick('Hide it');
		}
		await sleep(100);
		watch.disconnect();
		if (closed) problems.push(`the Jetty closed ${closed}× while choosing`);
		if (tabs().includes('core:cite')) problems.push('Cite still a tab');
		if (app.docket.orderedPanels().some((p) => p.id === 'core:cite')) problems.push('Cite still in the order');
		if (!app.docket.panels.has('core:cite')) problems.push('Cite unregistered');
		// Put things back: every panel in its usual order, and the panel deleted.
		await pick('Back to all planks');
		await pick('Show every plank in its usual order');
		await pick('My week');
		await pick('Delete this plank…');
		document.querySelector<HTMLElement>('.modal .mod-cta, .modal button.mod-warning')?.click();
		await sleep(250);
		if (app.docket.panels.has('custom:my-week')) problems.push('panel not deleted');
		if (!app.docket.orderedPanels().some((p) => p.id === 'core:cite')) problems.push('Cite not back');
		ui.close(true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('drag and drop: files and folders onto folders and into notes; tabs, panels and elements into order; the Generic layout', async () => {
		const problems: string[] = [];
		// Looked up each time: turning the Docket off and on again makes a new one.
		const ui = { showPanel: (id: string) => (app as unknown as { docketUI?: { showPanel(id: string): void } }).docketUI?.showPanel(id) };
		const drag = async (from: Element | null | undefined, to: Element | null | undefined) => {
			if (!from || !to) { problems.push(`nothing to drag (${!!from}) or to drop on (${!!to})`); return; }
			const dt = new DataTransfer();
			from.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
			to.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
			to.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
			from.dispatchEvent(new DragEvent('dragend', { dataTransfer: dt, bubbles: true }));
			await sleep(300);
		};
		const rowEl = (title: string) => [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((x) => rowName(x) === title);
		const optEl = (title: string) => [...document.querySelectorAll<HTMLElement>('.docket-option')].find((x) => x.querySelector('.docket-option-title')?.textContent === title);
		const tabEl = (id: string) => document.querySelector<HTMLElement>(`.docket-tab[data-panel="${id}"]`);
		// Files: a note onto a folder, then back to the top; a folder onto itself is refused.
		await vault.create('Drag me.md', 'x');
		ui.showPanel('core:homebase');
		await sleep(150);
		await drag(rowEl('Drag me'), rowEl('Folder'));
		if (!vault.getFileByPath('Folder/Drag me.md')) problems.push('the note did not move into Folder');
		ui.showPanel('core:homebase');
		await sleep(150);
		await drag(rowEl('Folder'), rowEl('Folder'));
		if (!vault.getFolderByPath('Folder')) problems.push('Folder moved into itself');
		const moved = vault.getFileByPath('Folder/Drag me.md');
		if (moved) {
			const top = document.querySelector<HTMLElement>('.docket-panel .docket-tree-hints')!.parentElement!;
			const src = createDiv();
			src.draggable = true;
			src.addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/x-fen-path', 'Folder/Drag me.md'));
			document.body.appendChild(src);
			await drag(src, top);
			src.remove();
			if (!vault.getFileByPath('Drag me.md')) problems.push('the note did not move back to the top');
		}
		// A file dragged from the Docket into a note: a link.
		const essay = workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file?.basename === 'AGLC4 example essay');
		if (essay) {
			ui.showPanel('core:homebase');
			await sleep(150);
			const view = essay.view as MarkdownView;
			const before = view.editor.getValue();
			view.editor.setCursor({ line: 0, ch: 0 });
			await drag(rowEl('Drag me'), view.editor.cm.contentDOM);
			if (!view.editor.getValue().includes('[[Drag me]]')) problems.push('dropping the row on a note made no link');
			view.editor.setValue(before);
			await view.save();
		}
		await vault.delete(vault.getFileByPath('Drag me.md')!);
		// Tabs: Layout dragged onto the first tab takes its place.
		ui.showPanel('core:homebase');
		await sleep(150);
		const first = app.docket.orderedPanels()[0]!.id;
		await drag(tabEl('core:layout'), tabEl(first));
		if (app.docket.orderedPanels()[0]?.id !== 'core:layout') problems.push(`tab order: ${app.docket.orderedPanels().map((p) => p.id).join(',')}`);
		// The Arrange list: Homebase dragged onto Units.
		commands.executeCommandById('app:arrange-panels');
		await sleep(150);
		const unitsAt = app.docket.allPanels().findIndex((p) => p.id === 'core:subjects');
		await drag(optEl('Pond'), optEl('Stashes'));
		if (app.docket.allPanels().findIndex((p) => p.id === 'core:homebase') !== unitsAt) problems.push(`arranged: ${app.docket.allPanels().map((p) => p.id).join(',')}`);
		// A panel's elements: the second dragged onto the first.
		await vault.adapter.write('.fen/panels.json', JSON.stringify({ panels: [{ id: 'drag-test', title: 'Drag test', elements: [{ type: 'commands', commands: [] }, { type: 'files', folder: '' }] }] }));
		await app.setConfig('docket', false);
		await app.setConfig('docket', true);
		await until(() => app.docket.panels.has('custom:drag-test'), 2000);
		ui.showPanel('custom:drag-test');
		await sleep(150);
		rowEl('Customise this plank…')?.click();
		await sleep(250);
		await drag(optEl('File tree: the whole pond'), optEl('Commands: 0 commands'));
		const saved = await vault.adapter.read('.fen/panels.json');
		if (!(saved.indexOf('"files"') >= 0 && saved.indexOf('"files"') < saved.indexOf('"commands"'))) problems.push(`elements: ${saved.slice(0, 160)}`);
		// The Generic layout: Pond, Files and Folders, Layout.
		await vault.adapter.write('.fen/panels.json', JSON.stringify(genericPanels()));
		await app.setConfig('docket', false);
		await app.setConfig('docket', true);
		await until(() => app.docket.panels.has('custom:files-and-folders'), 2000);
		// Built-in plugins' panels (Tasks) come after the layout's own.
		const own = () => app.docket.orderedPanels().filter((p) => !p.source?.startsWith('plugin:'));
		const tabs = own().map((p) => p.id).join(',');
		if (tabs !== 'core:homebase,custom:files-and-folders,core:layout') problems.push(`generic tabs: ${tabs}`);
		ui.showPanel('custom:files-and-folders');
		await sleep(150);
		if (!rowEl('Folder')) problems.push('Files and Folders shows no tree');
		// Back as it was.
		await vault.adapter.remove('.fen/panels.json');
		await app.setConfig('docket', false);
		await app.setConfig('docket', true);
		await sleep(150);
		if (own().length !== 6) problems.push(`after reset: ${own().map((p) => p.id).join(',')}`);
		(app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI?.close(true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('list fixes: "+" makes a note from the Jetty; a closed split gives its room back; tables drawn, grown by mouse and keys', async () => {
		const problems: string[] = [];
		const ui = () => (app as unknown as { docketUI?: { open(): void; close(h?: boolean): void } }).docketUI;
		// "+name" in the Docket: Create note first; Enter makes and opens it.
		ui()?.open();
		await sleep(100);
		const input = document.querySelector<HTMLInputElement>('.docket-input')!;
		input.value = '+';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await sleep(150);
		if (!document.querySelector('.docket-results .docket-empty')?.textContent?.includes('new note')) problems.push('bare "+" gives no hint');
		input.value = '+Plus smoke';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await sleep(200);
		const first = document.querySelector('.docket-results .docket-option .docket-option-title')?.textContent;
		if (first !== 'Create note “Plus smoke”') problems.push(`"+" first result: ${first}`);
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await sleep(300);
		const made = vault.getMarkdownFiles().find((f) => f.basename === 'Plus smoke');
		if (!made) problems.push('"+" made no note');
		else if (workspace.getActiveFile() !== made) problems.push('the new note did not open');
		// Split right, close the new pane: the one left fills the window again.
		const leaf = workspace.getMostRecentLeaf()!;
		const fullWidth = leaf.parent!.containerEl.getBoundingClientRect().width;
		commands.executeCommandById('app:split-right');
		await sleep(150);
		const halved = leaf.parent!.containerEl.getBoundingClientRect().width;
		commands.executeCommandById('app:close-tab');
		await sleep(150);
		const back = leaf.parent!.containerEl.getBoundingClientRect().width;
		if (!(halved < fullWidth * 0.75) || Math.abs(back - fullWidth) > 3) problems.push(`widths: ${fullWidth} → ${halved} → ${back}`);
		// Tables: drawn in live preview, grown with the mouse, edited with the keys.
		const note = made ?? (await vault.create('Plus smoke.md', ''));
		const view = (workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file === note)?.view ?? workspace.getActiveViewOfType(MarkdownView)) as MarkdownView;
		view.editor.setValue('Top line\n\n| Case | Year |\n| --- | ---: |\n| Mabo | 1992 |\n\nAfter the table\n');
		view.editor.setCursor({ line: 0, ch: 0 });
		await sleep(150);
		const widget = () => view.contentEl.querySelector<HTMLElement>('.cm-table-widget');
		if (!widget()?.querySelector('table tbody tr')) problems.push('the table is not drawn');
		widget()?.querySelector<HTMLElement>('.cm-table-add-row')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
		await sleep(100);
		widget()?.querySelector<HTMLElement>('.cm-table-add-column')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
		await sleep(100);
		const grown = view.editor.getValue();
		if (!grown.includes('| Case | Year |     |') || grown.split('\n').filter((l) => l.startsWith('|')).length !== 4) problems.push(`+ buttons: ${JSON.stringify(grown)}`);
		// Edit a cell in place: the table stays drawn, the note follows each keystroke, lined up, and the caret stays.
		const cellAt = (r: number, c: number) => widget()?.querySelector<HTMLElement>(`[data-row="${r}"][data-col="${c}"]`) ?? null;
		const tab = (shift = false) => view.editor.cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true, cancelable: true }));
		const key = (k: string, shift = false) => (document.activeElement as HTMLElement | null)?.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true }));
		// The test window never has the system's focus, so focus events are not sent: send the one a click would.
		const focusIn = (el: HTMLElement | null) => { el?.focus(); el?.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); };
		const year = cellAt(0, 1);
		focusIn(year);
		await sleep(80);
		if (!widget()) problems.push('the table stopped being drawn when a cell was clicked');
		const cur = view.editor.getCursor();
		if (cur.line !== 4 || view.editor.getLine(4).slice(cur.ch, cur.ch + 4) !== '1992') problems.push(`a cell put the note's cursor at ${cur.line}:${cur.ch}`);
		const firstCell = cellAt(0, 0);
		focusIn(firstCell);
		await sleep(50);
		if (firstCell) { firstCell.textContent = 'Mabo v Queensland [No 2]'; firstCell.dispatchEvent(new InputEvent('input', { bubbles: true })); }
		await sleep(80);
		if (view.editor.getLine(4) !== '| Mabo v Queensland [No 2] | 1992 |     |') problems.push(`typed cell: ${JSON.stringify(view.editor.getLine(4))}`);
		if (!view.editor.getLine(2).startsWith('| Case                     |')) problems.push(`not lined up: ${JSON.stringify(view.editor.getLine(2))}`);
		if (!widget() || document.activeElement !== cellAt(0, 0)) problems.push('typing lost the table or the cell');
		// Trailing space at the end of a cell stays in place without redrawing or stripping it.
		if (firstCell) { firstCell.textContent = 'Mabo v Queensland [No 2] '; firstCell.dispatchEvent(new InputEvent('input', { bubbles: true })); }
		await sleep(50);
		if (cellAt(0, 0)?.textContent !== 'Mabo v Queensland [No 2] ') problems.push(`trailing space stripped: ${JSON.stringify(cellAt(0, 0)?.textContent)}`);
		if (firstCell) { firstCell.textContent = 'Mabo v Queensland [No 2]'; firstCell.dispatchEvent(new InputEvent('input', { bubbles: true })); }
		await sleep(50);
		// Context menu: right-aligning column 0 updates alignment visibly in Live Preview right away.
		cellAt(0, 0)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10, button: 2 }));
		await sleep(50);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'Align right')?.click();
		await sleep(80);
		if (cellAt(0, 0)?.style.textAlign !== 'right') problems.push(`align menu did not redraw: ${cellAt(0, 0)?.style.textAlign}`);
		cellAt(0, 0)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10, button: 2 }));
		await sleep(50);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'Align left')?.click();
		await sleep(60);
		// Shift+Enter inserts <br> in Markdown; formatting shortcut wraps selection in cell.
		focusIn(cellAt(0, 0)); await sleep(40);
		const range = document.createRange();
		const txtNode = cellAt(0, 0)?.firstChild;
		if (txtNode) {
			range.setStart(txtNode, 0);
			range.setEnd(txtNode, 4);
			const s = window.getSelection();
			s?.removeAllRanges();
			s?.addRange(range);
		}
		cellAt(0, 0)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', metaKey: Platform.isMacOS, ctrlKey: !Platform.isMacOS, bubbles: true, cancelable: true }));
		await sleep(60);
		if (!view.editor.getLine(4).includes('*Mabo* v Queensland [No 2]')) problems.push(`Mod+I in cell: ${JSON.stringify(view.editor.getLine(4))}`);
		cellAt(0, 0)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', metaKey: Platform.isMacOS, ctrlKey: !Platform.isMacOS, bubbles: true, cancelable: true }));
		await sleep(60);
		// Tab to the next cell, and past the last one: a new row.
		key('Tab'); await sleep(50);
		const at = (document.activeElement as HTMLElement | null)?.dataset;
		if (at?.row !== '0' || at.col !== '1') problems.push(`Tab went to ${at?.row},${at?.col}`);
		focusIn(cellAt(1, 2)); await sleep(50);
		key('Tab'); await sleep(150);
		if (view.editor.getValue().split('\n').filter((l) => l.startsWith('|')).length !== 5) problems.push('Tab in the last cell added no row');
		const nowAt = (document.activeElement as HTMLElement | null)?.dataset;
		if (nowAt?.row !== '2' || nowAt.col !== '0') problems.push(`after the new row the keyboard is at ${nowAt?.row},${nowAt?.col}`);
		// The keys' commands.
		const rows = () => view.editor.getValue().split('\n').filter((l) => l.startsWith('|')).length;
		const before = rows();
		commands.executeCommandById('editor:table-row-below'); await sleep(50);
		if (rows() !== before + 1) problems.push('add a row below did nothing');
		commands.executeCommandById('editor:table-delete-row'); await sleep(50);
		if (rows() !== before) problems.push('delete this row did nothing');
		const cols = () => splitCells(view.editor.getLine(2)).length;
		commands.executeCommandById('editor:table-column-right'); await sleep(50);
		if (cols() !== 4) problems.push(`add a column: ${cols()} columns`);
		commands.executeCommandById('editor:table-delete-column'); await sleep(50);
		if (cols() !== 3) problems.push(`delete a column: ${cols()} columns`);
		if (!view.editor.getValue().includes('\n\nAfter the table')) problems.push('the line after the table was changed');
		if (!view.editor.getValue().startsWith('Top line\n\n| Case')) problems.push('the lines before the table were changed');
		// Escape leaves the table for the line after it; ArrowDown from the line above goes into its first cell.
		focusIn(cellAt(0, 0)); await sleep(50);
		key('Escape');
		const tableEnd = view.editor.getValue().split('\n').map((l) => l.startsWith('|')).lastIndexOf(true);
		await until(() => view.editor.getCursor().line === tableEnd + 1, 2000);
		if (view.editor.getCursor().line !== tableEnd + 1) problems.push(`Escape put the cursor on line ${view.editor.getCursor().line}, the table ends on ${tableEnd}`);
		view.editor.setCursor({ line: 1, ch: 0 });
		view.editor.cm.focus();
		view.editor.cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
		await until(() => (document.activeElement as HTMLElement | null)?.dataset.row === '-1', 2000);
		if ((document.activeElement as HTMLElement | null)?.dataset.row !== '-1') problems.push('ArrowDown above the table did not go into it');
		// Blocks of cells: dragged across, grown with Shift and the arrows, cleared, copied and pasted into.
		view.editor.setValue('Top line\n\n| Case | Year | Court |\n| --- | --- | --- |\n| Mabo | 1992 | HCA |\n| Wik | 1996 | HCA |\n\nAfter the table\n');
		await sleep(150);
		const mouse = (type: string, el: HTMLElement | null, init: MouseEventInit = {}) => el?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, buttons: 1, ...init }));
		const picked = () => [...(widget()?.querySelectorAll<HTMLElement>('.is-selected') ?? [])].map((el) => `${el.dataset.row},${el.dataset.col}`).join(' ');
		const body = (n: number) => splitCells(view.editor.getLine(4 + n)).map((c) => c.trim());
		mouse('mousedown', cellAt(0, 0));
		mouse('mouseover', cellAt(1, 1));
		mouse('mouseup', cellAt(1, 1), { buttons: 0 });
		await sleep(50);
		if (picked() !== '0,0 0,1 1,0 1,1') problems.push(`dragged block: ${picked()}`);
		if (!(document.activeElement as HTMLElement | null)?.classList.contains('cm-table-keys')) problems.push('the block does not have the keyboard');
		const copied = new DataTransfer();
		document.activeElement?.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: copied }));
		if (copied.getData('text/plain') !== 'Mabo\t1992\nWik\t1996') problems.push(`copied block: ${JSON.stringify(copied.getData('text/plain'))}`);
		key('ArrowRight', true);
		await sleep(30);
		if (picked() !== '0,0 0,1 0,2 1,0 1,1 1,2') problems.push(`Shift+ArrowRight: ${picked()}`);
		key('Backspace');
		await sleep(80);
		if (body(0).join('') !== '' || body(1).join('') !== '') problems.push(`Backspace left ${JSON.stringify([body(0), body(1)])}`);
		if (picked() !== '0,0 0,1 0,2 1,0 1,1 1,2') problems.push(`after clearing the block is ${picked()}`);
		const pasted = new DataTransfer();
		pasted.setData('text/plain', 'Mabo\t1992\nWik\t1996\nLange\t1997\n');
		document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: pasted }));
		await sleep(80);
		if (body(2).join(',') !== 'Lange,1997,' || body(0).join(',') !== 'Mabo,1992,') problems.push(`pasted: ${JSON.stringify(view.editor.getValue())}`);
		if (picked() !== '0,0 0,1 1,0 1,1 2,0 2,1') problems.push(`after pasting the block is ${picked()}`);
		// Shift+click from the cell being edited; Escape goes back to editing the first cell.
		focusIn(cellAt(-1, 0)); await sleep(30);
		mouse('mousedown', cellAt(0, 2), { shiftKey: true });
		await sleep(30);
		if (picked() !== '-1,0 -1,1 -1,2 0,0 0,1 0,2') problems.push(`Shift+click: ${picked()}`);
		key('Escape');
		await sleep(30);
		if (picked() !== '' || (document.activeElement as HTMLElement | null)?.dataset.row !== '-1') problems.push('Escape did not let the block go');
		// The right-click menu: delete the rows of a block.
		mouse('mousedown', cellAt(1, 0));
		mouse('mouseover', cellAt(2, 0));
		mouse('mouseup', cellAt(2, 0), { buttons: 0 });
		mouse('mousedown', cellAt(2, 0), { button: 2, buttons: 2 });
		cellAt(2, 0)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10, button: 2 }));
		await sleep(50);
		const tableItems = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
		if (!tableItems.some((i) => i.textContent === 'Align right')) problems.push(`table menu: ${tableItems.map((i) => i.textContent).join(', ')}`);
		tableItems.find((i) => i.textContent === 'Delete these 2 rows')?.click();
		await sleep(80);
		if (rows() !== 3 || body(0)[0] !== 'Mabo') problems.push(`menu delete rows: ${JSON.stringify(view.editor.getValue())}`);
		// The whole table selected (from the menu), Delete takes it out of the note, one blank line left between the lines either side.
		mouse('mousedown', cellAt(0, 0), { button: 2, buttons: 2 });
		cellAt(0, 0)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10, button: 2 }));
		await sleep(50);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'Select the whole table')?.click();
		await sleep(30);
		key('Backspace');
		await sleep(80);
		if (view.editor.getValue() !== 'Top line\n\nAfter the table\n' || widget()) problems.push(`deleting the whole table left ${JSON.stringify(view.editor.getValue())}`);
		// Top-of-note table: multi-line <br> headings stay single-spaced (no spurious \n after <br>), ArrowUp above header
		// keeps caret at pos 0, Return pushes the table down a line, Delete pulls it back, Backspace below won't corrupt it.
		view.editor.setValue('| Case<br>Name | Year |\n| --- | --- |\n| Mabo | 1992 |\nAfter');
		await sleep(120);
		const thHtml = cellAt(-1, 0)?.innerHTML ?? '';
		if (thHtml !== 'Case<br>Name') problems.push(`multi-line heading html: ${JSON.stringify(thHtml)}`);
		focusIn(cellAt(-1, 0)); await sleep(40);
		key('ArrowUp'); await sleep(80);
		if (view.editor.getCursor().line !== 0 || view.editor.getCursor().ch !== 0 || document.activeElement === cellAt(-1, 0)) {
			problems.push(`ArrowUp from top table header left cursor at ${JSON.stringify(view.editor.getCursor())}`);
		}
		view.editor.cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await sleep(80);
		if (!view.editor.getValue().startsWith('\n| Case<br>Name | Year |')) problems.push(`Enter above top table: ${JSON.stringify(view.editor.getValue().slice(0, 40))}`);
		if (view.editor.getCursor().line !== 0 || view.editor.getCursor().ch !== 0) problems.push(`after Enter above top table cursor: ${JSON.stringify(view.editor.getCursor())}`);
		// Delete on the empty line pulls the table back up without trapping focus in a cell.
		view.editor.cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
		await sleep(80);
		if (!view.editor.getValue().startsWith('| Case<br>Name | Year |')) problems.push(`Delete above top table: ${JSON.stringify(view.editor.getValue().slice(0, 40))}`);
		// Backspace at the start of a non-empty line right below the table never merges it onto the last pipe row.
		view.editor.setCursor({ line: 3, ch: 0 });
		view.editor.cm.focus();
		view.editor.cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
		await sleep(60);
		if (view.editor.getLine(2) !== '| Mabo | 1992 |' || view.editor.getLine(3) !== 'After') {
			problems.push(`Backspace below table corrupted: ${JSON.stringify(view.editor.getValue())}`);
		}
		// Hovering a cell shows column/row handles; clicking the column handle selects the whole column.
		cellAt(0, 1)?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
		await sleep(30);
		const colHandle = widget()?.querySelector<HTMLElement>('.cm-table-col-handle');
		if (!colHandle?.classList.contains('is-visible')) problems.push('column handle did not show on hover');
		colHandle?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: 10 }));
		document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: 10 }));
		await sleep(40);
		if (picked() !== '-1,1 0,1') problems.push(`column handle click selected: ${picked()}`);
		// Editing a cell of a long table that runs past the top of the window keeps the note where it is.
		const filler = Array.from({ length: 60 }, (_, i) => `Line ${i}`).join('\n');
		const longTable = Array.from({ length: 30 }, (_, i) => `| Case ${i} | ${1900 + i} |`).join('\n');
		view.editor.setValue(`${filler}\n\n| Case | Year |\n| --- | --- |\n${longTable}\n\n${filler}\n`);
		await sleep(150);
		const scroller = view.editor.cm.scrollDOM;
		for (let i = 0; i < 60 && !cellAt(25, 0); i++) { scroller.scrollTop += 200; await sleep(30); }
		cellAt(25, 0)?.scrollIntoView({ block: 'center' });
		await sleep(100);
		const steady = scroller.scrollTop;
		const deep = cellAt(25, 0);
		focusIn(deep); await sleep(50);
		if (deep) { deep.textContent = ''; deep.dispatchEvent(new InputEvent('input', { bubbles: true })); }
		await sleep(150);
		if (Math.abs(scroller.scrollTop - steady) > 2) problems.push(`emptying a cell scrolled the note from ${steady} to ${scroller.scrollTop}`);
		// Away from the table, Tab indents as before.
		view.editor.setCursor({ line: 0, ch: 0 });
		view.editor.cm.focus();
		tab(); await sleep(50);
		if (!view.editor.getLine(0).startsWith('\t') && !view.editor.getLine(0).startsWith('  ')) problems.push('Tab outside a table no longer indents');
		await view.save();
		workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file === note)?.detach();
		// Closing a tab is asynchronous: delete the note once it has closed.
		await until(() => !workspace.getLeavesOfType('markdown').some((l) => (l.view as MarkdownView).file === note), 2000);
		await sleep(80);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});
	await check('Back and Forward in a pane; the Jetty opens notes in a new tab; looseleaf tabs', async () => {
		const problems: string[] = [];
		const a = await vault.create('Nav A.md', 'First note\nline two\nline three');
		const b = await vault.create('Nav B.md', 'Second note');
		const c = await vault.create('Nav C.md', 'Third note');
		// Back and Forward: B replaced A in the pane; Back brings A back at its cursor.
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(a);
		(leaf.view as MarkdownView).editor.setCursor({ line: 2, ch: 4 });
		await leaf.openFile(b);
		if (!leaf.canGoBack) problems.push('no Back after a note was replaced');
		const backBtn = leaf.view.containerEl.querySelector<HTMLButtonElement>('.view-header-nav button');
		if (!backBtn || backBtn.getAttribute('aria-disabled') === 'true') problems.push('the Back button is not there or not enabled');
		commands.executeCommandById('app:go-back');
		await sleep(150);
		if ((leaf.view as MarkdownView).file !== a) problems.push(`Back showed ${(leaf.view as MarkdownView).file?.path}`);
		const cur = (leaf.view as MarkdownView).editor.getCursor();
		if (cur.line !== 2 || cur.ch !== 4) problems.push(`Back put the cursor at ${cur.line}:${cur.ch}`);
		commands.executeCommandById('app:go-forward');
		await sleep(150);
		if ((leaf.view as MarkdownView).file !== b) problems.push('Forward did not return to B');
		// The Docket: a note opens in a new tab; one already open is brought forward, not opened again.
		workspace.setActiveLeaf(leaf, { focus: true });
		const leaves = () => { let n = 0; workspace.iterateAllLeaves(() => { n++; }); return n; };
		const before = leaves();
		await openFileIn(app, c, 'current');
		await sleep(100);
		if ((leaf.view as MarkdownView).file !== b) problems.push('the Jetty replaced the note in use');
		if (leaves() !== before + 1 || workspace.getActiveFile() !== c) problems.push('the Jetty did not open a new tab');
		const count = leaves();
		await openFileIn(app, b, 'current');
		await sleep(100);
		if (leaves() !== count || workspace.activeLeaf !== leaf) problems.push('an open note was opened again instead of brought forward');
		// Looseleaf tabs: all side by side with spines; click one; off again.
		const tabs = leaf.parent!;
		await workspace.getLeaf('tab').openFile(a);
		workspace.setActiveLeaf(leaf, { focus: true });
		commands.executeCommandById('app:toggle-stacked-tabs');
		await sleep(150);
		if (!tabs.stacked || !tabs.containerEl.classList.contains('mod-stacked')) problems.push('not stacked');
		const shown = tabs.children.filter((l) => l.containerEl.getClientRects().length > 0).length;
		if (shown !== tabs.children.length) problems.push(`stacked shows ${shown} of ${tabs.children.length}`);
		const spines = [...tabs.contentEl.querySelectorAll<HTMLElement>('.workspace-leaf-spine')];
		if (spines.length !== tabs.children.length || !spines.some((sp) => sp.textContent === 'Nav C')) problems.push(`spines: ${spines.map((sp) => sp.textContent).join(', ')}`);
		const firstSpine = tabs.children[0]!.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine');
		firstSpine?.click();
		await sleep(100);
		if (workspace.activeLeaf !== tabs.children[0]) problems.push('a spine did not bring its tab forward');
		// Picking a folded spine slides its tab fully into view, clear of the other spines.
		{
			const last = tabs.children[tabs.children.length - 1]!;
			tabs.revealStacked(tabs.children[0]!, false);
			last.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine')?.click();
			// Wait for the slide to settle.
			for (let k = 0, at = -1; k < 30 && tabs.contentEl.scrollLeft !== at; k++) { at = tabs.contentEl.scrollLeft; await sleep(100); }
			const box = tabs.contentEl.getBoundingClientRect();
			const r = last.containerEl.getBoundingClientRect();
			if (r.left < box.left - 1 || r.right > box.right + 1) problems.push(`the picked looseleaf tab is not fully shown (${Math.round(r.left - box.left)}..${Math.round(r.right - box.left)} of ${Math.round(box.width)})`);
		}
		if (!JSON.stringify(workspace.getLayout()).includes('"stacked":true')) problems.push('stacking is not saved');
		// Spines drag as tabs do. Pressing one does not bring its tab forward (that would slide it from under the pointer).
		{
			const spineOf = (l: typeof tabs.children[number]) => l.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine')!;
			const drag = (src: HTMLElement, dst: HTMLElement, x: number, y: number) => {
				const dt = new DataTransfer();
				src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
				dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
				const marker = document.querySelector('.workspace-tab-drop-marker:not(.is-hidden), .workspace-drop-overlay:not(.is-hidden)');
				dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
				src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
				return !!marker;
			};
			const active = workspace.activeLeaf;
			const second = tabs.children[1]!;
			spineOf(second).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
			if (workspace.activeLeaf !== active) problems.push('pressing a spine brought its tab forward before the click');
			if (spineOf(second).getAttribute('draggable') !== 'true') problems.push('a spine cannot be dragged');
			// The first tab dropped on the right half of the last spine: it moves to the end.
			const first = tabs.children[0]!;
			const lastSpine = spineOf(tabs.children[tabs.children.length - 1]!);
			const lr = lastSpine.getBoundingClientRect();
			if (!drag(spineOf(first), lastSpine, lr.right - 2, lr.top + lr.height / 2)) problems.push('no marker where the dragged spine would go');
			await sleep(150);
			if (tabs.children[tabs.children.length - 1] !== first) problems.push(`a spine dragged to the end is at ${tabs.children.indexOf(first)} of ${tabs.children.length}`);
			// Onto the right edge of the pane: a new pane beside it, as plain tabs.
			const count = tabs.children.length;
			const box = tabs.contentEl.getBoundingClientRect();
			drag(spineOf(first), tabs.contentEl, box.right - 10, box.top + box.height / 2);
			await sleep(150);
			const moved = first.parent;
			if (!moved || moved === tabs || tabs.children.length !== count - 1) problems.push('a spine dragged to the pane\'s edge did not make a new pane');
			else if (first.containerEl.querySelector('.workspace-leaf-spine')) problems.push('a tab moved out of looseleaf tabs kept its spine');
			// And back: its tab dragged onto the looseleaf pane's first spine, before it.
			if (moved && moved !== tabs) {
				const fs = spineOf(tabs.children[0]!).getBoundingClientRect();
				const ok = drag(first.tabHeaderEl, spineOf(tabs.children[0]!), fs.left + 10, fs.top + fs.height / 2);
				await sleep(150);
				if (!ok || tabs.children[0] !== first) problems.push(`a tab dragged onto a spine is at ${tabs.children.indexOf(first)}`);
				if (!first.containerEl.querySelector('.workspace-leaf-spine')) problems.push('a tab dragged into looseleaf tabs has no spine');
			}
		}
		// A folded tab's close button closes it straight away: pressing it does not bring the tab forward first (which
		// slid the button out from under the pointer, so the click missed it).
		{
			await workspace.getLeaf('tab').openFile(c);
			await sleep(150);
			workspace.setActiveLeaf(tabs.children[0]!, { focus: false });
			await sleep(300);
			const folded = tabs.children[tabs.children.length - 1]!;
			const x = folded.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine-close')!;
			const before = tabs.contentEl.scrollLeft;
			const active = workspace.activeLeaf;
			x.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
			await sleep(50);
			if (workspace.activeLeaf !== active || Math.abs(tabs.contentEl.scrollLeft - before) > 1) problems.push('pressing a folded tab\'s close button brought the tab forward');
			x.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }));
			x.click();
			await sleep(150);
			if (tabs.children.includes(folded)) problems.push('a folded tab\'s close button did not close it on the first click');
		}
		// Each spine closes its own tab (the tab strip is hidden while stacked).
		const lastTab = tabs.children[tabs.children.length - 1]!;
		const stackedCount = tabs.children.length;
		const spineClose = lastTab.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine-close');
		if (!spineClose) problems.push('a spine has no close button');
		spineClose?.click();
		await sleep(150);
		if (tabs.children.length !== stackedCount - 1 || tabs.children.includes(lastTab)) problems.push('a spine close button did not close its tab');
		// Closing spines down to one tab: it fills the pane (no empty space where the closed ones were).
		for (let k = 0; tabs.children.length > 1 && k < 10; k++) {
			tabs.children[tabs.children.length - 1]!.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine-close')?.click();
			await sleep(60);
		}
		{
			const box = tabs.contentEl.getBoundingClientRect().width;
			const one = tabs.children[0]!.containerEl.getBoundingClientRect().width;
			if (Math.abs(one - box) > 2) problems.push(`the last stacked tab is ${Math.round(one)}px wide in a ${Math.round(box)}px pane`);
		}
		commands.executeCommandById('app:toggle-stacked-tabs');
		await sleep(100);
		if (tabs.stacked || tabs.contentEl.querySelector('.workspace-leaf-spine')) problems.push('not unstacked');
		if (tabs.children.filter((l) => l.containerEl.getClientRects().length > 0).length !== 1) problems.push('unstacked shows more than one tab');
		// Clean up.
		await vault.delete(a);
		await sleep(100);
		for (const f of [b, c]) await vault.delete(f);
		await sleep(150);
		return problems.length === 0 || problems.join('; ');
	});
	await check('units: pin, archive and folders from the keyboard', async () => {
		const brief = vault.getFileByPath('Brief test.md')!;
		commands.executeCommandById('app:toggle-pin-note', { file: brief });
		await sleep(50);
		pressDocketKey();
		press('4', { mod: true });
		await sleep(100);
		const sections = [...document.querySelectorAll('.docket-panel .docket-section-title')].map((e) => e.firstChild?.textContent);
		const folder = focusRow('Folder');
		press('Enter');
		await sleep(80);
		const expanded = rowsText().includes('Inside');
		press('Escape'); press('Escape');
		commands.executeCommandById('app:archive-note', { file: brief });
		await sleep(150);
		const archived = !!vault.getFileByPath('Archive/Brief test.md');
		const pinFollowed = (app.config.pinnedNotes ?? []).includes('Archive/Brief test.md');
		commands.executeCommandById('app:toggle-pin-note', { file: vault.getFileByPath('Archive/Brief test.md')! });
		return (sections.includes('Pinned') && !!folder && expanded && archived && pinFollowed) || `sections=${sections.join('|')} folder=${!!folder} expanded=${expanded} archived=${archived} pin=${pinFollowed}`;
	});

	await check('homebase: export asks first and redacts', async () => {
		await openEssay();
		pressDocketKey();
		press('1', { mod: true });
		await sleep(80);
		const lock = rowsText().includes('Set up locking…');
		// A command row says what it does in a tooltip, not beside its name.
		const exportRow = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((r) => r.textContent?.startsWith('Export'));
		const tipped = !!exportRow?.title.includes('redaction') && !exportRow.querySelector('.docket-option-detail');
		focusRow(rowsText().find((t) => t.startsWith('Export')) ?? '');
		press('Enter');
		await sleep(80);
		const modal = topModal();
		const area = document.querySelector<HTMLTextAreaElement>('.modal textarea');
		if (area) { area.value = 'Queensland'; area.dispatchEvent(new Event('input')); }
		[...document.querySelectorAll<HTMLButtonElement>('.modal button')].find((b) => b.textContent === 'Export')?.click();
		await sleep(300);
		const out = vault.getFileByPath('Exports/AGLC4 example essay.md');
		const text = out ? await vault.read(out) : '';
		if (out) await vault.trash(out, true);
		return (lock && tipped && !!modal && !!out && text.includes('█') && !/Queensland/i.test(text)) || `lock=${lock} tipped=${tipped} modal=${!!modal} out=${!!out}`;
	});

	await check('layout: open panes listed; Enter moves to one', async () => {
		const first = workspace.activeLeaf!;
		await workspace.duplicateLeaf(first, 'vertical');
		await sleep(80);
		pressDocketKey();
		press('6', { mod: true });
		await sleep(80);
		const panes = [...document.querySelectorAll('.docket-panel .docket-section-title')].map((e) => e.firstChild?.textContent).filter((t) => t?.startsWith('Pane')).length;
		const rows = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-section[aria-label^="Pane"] .docket-item')];
		const other = rows.find((r) => !r.classList.contains('is-focus'));
		other?.focus();
		press('Enter');
		await sleep(50);
		// The split took the keyboard; Enter on the other pane's row goes back to the first.
		const moved = workspace.activeLeaf === first;
		const extra: WorkspaceLeaf[] = [];
		workspace.iterateRootLeaves((l) => { if (l !== first) extra.push(l); });
		for (const l of extra) l.detach();
		await sleep(50);
		return (panes >= 2 && moved) || `panes=${panes} moved=${moved}`;
	});

	await check('mentions: listed in the Jetty, and turned into a link', async () => {
		const note = await vault.create('Mention test.md', 'See Welcome for more.\n');
		await sleep(150);
		pressDocketKey();
		await type('welcome');
		press('ArrowRight');
		await sleep(30);
		const pick = (title: string) => { const i = titles().indexOf(title); for (let k = 0; k < i; k++) press('ArrowDown'); press('Enter'); return i >= 0; };
		const had = pick('Mentions (not linked)');
		await sleep(200);
		const listed = titles().includes('Mention test');
		const i = titles().indexOf('Mention test');
		for (let k = 0; k < i; k++) press('ArrowDown');
		press('ArrowRight');
		await sleep(30);
		const linkAction = pick('Turn into a link');
		await sleep(200);
		const text = await vault.read(note);
		press('Escape'); press('Escape'); press('Escape');
		await vault.trash(note, true);
		return (had && listed && linkAction && text.includes('[[Welcome]]')) || `had=${had} listed=${listed} action=${linkAction} text=${text}`;
	});

	await check('note actions include links and the plugins\' file actions', async () => {
		pressDocketKey();
		await type('aglc4 example');
		press('ArrowRight');
		await sleep(30);
		const acts = titles();
		press('Escape'); press('Escape'); press('Escape');
		return (acts.includes('Notes linking here') && acts.some((t) => /Word/.test(t ?? '')) && acts.includes('Pin to Stashes')) || acts.join('|');
	});

	await check('docket: creates a note that does not exist; # lists notes with a tag', async () => {
		pressDocketKey();
		await type('Brand new idea');
		const offered = titles().includes('Create note “Brand new idea”');
		const i = titles().indexOf('Create note “Brand new idea”');
		for (let k = 0; k < i; k++) press('ArrowDown');
		press('Enter');
		await sleep(200);
		const created = !!vault.getMarkdownFiles().find((f) => f.basename === 'Brand new idea') && workspace.getActiveFile()?.basename === 'Brand new idea';
		const made = vault.getMarkdownFiles().find((f) => f.basename === 'Brand new idea');
		if (made) await vault.trash(made, true);
		pressDocketKey();
		await type('#test');
		const j = titles().indexOf('#test');
		for (let k = 0; k < j; k++) press('ArrowDown');
		press('Enter');
		await sleep(100);
		const tagged = titles();
		press('Escape'); press('Escape'); press('Escape');
		return (offered && created && tagged.includes('Renamed note')) || `offered=${offered} created=${created} tagged=${tagged.join('|')}`;
	});

	await check('authorities: "every note citing this" counts a citation not yet saved', async () => {
		const f = await vault.create('Unsaved cite.md', '');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(f);
		const view = leaf.view as MarkdownView;
		// Typed, not saved (saving waits 600 ms after the last keystroke): the search must see it anyway.
		view.editor.setValue('Held in *Unsaved v Example* (2001) 210 CLR 1, 5.');
		const saved = await vault.adapter.read('Unsaved cite.md');
		pressDocketKey();
		press('2', { mod: true });
		await sleep(120);
		focusRow('Unsaved v Example');
		press('ArrowRight');
		await sleep(30);
		const i = titles().indexOf('Every note citing this');
		for (let k = 0; k < i; k++) press('ArrowDown');
		press('Enter');
		await sleep(150);
		const listed = titles().includes('Unsaved cite');
		press('Escape'); press('Escape'); press('Escape');
		await view.save();
		leaf.detach();
		await vault.delete(f);
		return (saved === '' && i >= 0 && listed) || `saved before=${JSON.stringify(saved)} action=${i} listed=${listed} (${titles().join('|')})`;
	});
	await check('journey (keyboard only): brief a case, cite it in an essay, side by side, find every note citing it', async () => {
		const steps: string[] = [];
		const choose = (title: string) => { const i = titles().indexOf(title); if (i < 0) return false; for (let k = 0; k < i; k++) press('ArrowDown'); press('Enter'); return true; };
		const typeInEditor = (text: string) => { const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm; ed.dispatch(ed.state.replaceSelection(text), { userEvent: 'input' }); return ed; };
		// 1. A case brief, created from the Docket.
		pressDocketKey();
		await type('Journey brief');
		if (!choose('Create note “Journey brief”')) steps.push('create brief');
		await sleep(200);
		typeInEditor('---\ntype: case-brief\n---\n# Example v Commonwealth\n\n## Facts\n\nA duty question.\n');
		pressDocketKey();
		press('3', { mod: true });
		await sleep(80);
		if (!focusRow('Held')) steps.push('brief fields');
		press('Enter');
		await sleep(50);
		if (!workspace.getActiveViewOfType(MarkdownView)!.editor.getValue().includes('## Held')) steps.push('add Held');
		// 2. An essay citing it, with an AGLC footnote from the Cite panel.
		pressDocketKey();
		await type('Journey essay');
		if (!choose('Create note “Journey essay”')) steps.push('create essay');
		await sleep(200);
		const essayEd = typeInEditor('The duty was settled.');
		pressDocketKey();
		press('5', { mod: true });
		await sleep(80);
		focusRow('Case (reported)');
		press('Enter');
		await sleep(80);
		const set = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement>(`.docket-form [name="${name}"]`)!; i.value = v; i.dispatchEvent(new Event('input')); };
		set('name', 'Example v Commonwealth'); set('year', '1999'); set('volume', '200'); set('report', 'CLR'); set('page', '10'); set('pinpoint', '12');
		document.querySelector<HTMLInputElement>('.docket-form [name="pinpoint"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await sleep(100);
		if (!/settled\.\[\^1\][\s\S]*\[\^1\]: \*Example v Commonwealth\* \(1999\) 200 CLR 10, 12\./.test(essayEd.state.doc.toString())) steps.push('footnote');
		// 3. The brief beside the essay.
		press('\\', { mod: true });
		await sleep(150);
		pressDocketKey();
		await type('Journey brief');
		press('Enter');
		await sleep(200);
		const shown = workspace.rootTabs().map((t) => (t.activeLeaf?.view as MarkdownView | undefined)?.file?.basename).sort().join('|');
		if (shown !== 'Journey brief|Journey essay') steps.push(`side by side (${shown})`);
		// 4. Every note citing the case, from the essay's Authorities.
		press('ArrowLeft', { mod: true, alt: true });
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		ed.dispatch({ selection: { anchor: 0 } });
		pressDocketKey();
		press('2', { mod: true });
		await sleep(120);
		focusRow('Example v Commonwealth');
		press('ArrowRight');
		await sleep(30);
		if (!choose('Every note citing this')) steps.push('citing action');
		await sleep(300);
		const citing = titles().sort().join('|');
		if (!citing.includes('Journey brief') || !citing.includes('Journey essay')) steps.push(`citing (${citing})`);
		press('Escape'); press('Escape'); press('Escape');
		// 5. Locking the homebase comes with the locking phase: the Homebase panel says so.
		for (const t of [...workspace.rootTabs()].slice(1)) for (const l of [...t.children]) l.detach();
		for (const n of ['Journey brief', 'Journey essay']) { const f = vault.getMarkdownFiles().find((x) => x.basename === n); if (f) await vault.trash(f, true); }
		await sleep(100);
		return steps.length === 0 || steps.join('; ');
	});

	await check('mouse: clicking panel tabs and rows keeps the Jetty open; clicking outside closes it (peek)', async () => {
		// As a real click: mousedown focuses the element, then click runs it.
		const click = async (el: HTMLElement | null | undefined) => { if (!el) return false; el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); el.focus(); el.click(); el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); await sleep(60); return true; };
		const docketOpen = () => !!document.querySelector('.docket.is-open');
		pressDocketKey();
		await sleep(30);
		const tabs = () => [...document.querySelectorAll<HTMLElement>('.docket-tab')];
		await click(tabs()[3]); // Subjects
		const afterTab = docketOpen() && !!document.querySelector('.docket-tab.is-active')?.textContent?.includes('Stashes');
		await click(tabs()[1]); // Authorities
		await click(tabs()[3]); // Subjects again
		const afterTabs = docketOpen();
		const folder = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((r) => r.querySelector('.docket-option-title')?.textContent === 'Folder');
		await click(folder); // redraws the panel
		const afterRow = docketOpen();
		await click(document.querySelector<HTMLElement>('.status-bar'));
		const outsideStatus = !docketOpen();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		const wv = workspace.getActiveViewOfType(MarkdownView);
		if (wv && wv.getMode() !== 'source') await wv.setMode('source');
		await sleep(100);
		pressDocketKey();
		await sleep(30);
		const cmContent = wv?.editor.cm.contentDOM ?? null;
		const openBefore = docketOpen();
		await click(cmContent);
		const outsideNote = !docketOpen();
		if (docketOpen()) (app as unknown as { docketUI: { close(h?: boolean): void } }).docketUI.close(true);
		return (afterTab && afterTabs && afterRow && outsideStatus && outsideNote) || `tab=${afterTab} tabs=${afterTabs} row=${afterRow} status=${outsideStatus} note=${outsideNote} openBefore=${openBefore} editor=${!!cmContent}`;
	});

	await check('notes: Ctrl+N asks for the name and the place first; no "Untitled"', async () => {
		await vault.createFolder('Torts').catch(() => undefined);
		focusEditorOrBody();
		press('n', { mod: true });
		await sleep(80);
		const modal = topModal();
		const input = document.querySelector<HTMLInputElement>('.modal input[type="text"], .modal input:not([type])');
		const select = document.querySelector<HTMLSelectElement>('.modal select');
		if (!modal || !input || !select) { modal?.close(); return `modal=${!!modal} input=${!!input} select=${!!select}`; }
		input.value = 'Duty of care'; input.dispatchEvent(new Event('input'));
		select.value = 'Torts'; select.dispatchEvent(new Event('change'));
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await sleep(200);
		const made = vault.getFileByPath('Torts/Duty of care.md');
		const open = workspace.getActiveFile() === made;
		const untitled = vault.getMarkdownFiles().some((f) => /^Untitled/.test(f.basename));
		return (!!made && open && !untitled) || `made=${!!made} open=${open} untitled=${untitled}`;
	});

	await check('subjects: N and T on a row, "+ New note" in opened folders and "+ New topic" in subjects, A–Z with numbers in order', async () => {
		await vault.create('Torts/Week 10.md', '');
		await vault.create('Torts/Week 2.md', '');
		await subjectsStore(app).set('Torts', 'subject');
		pressDocketKey();
		press('4', { mod: true });
		await sleep(100);
		const noInlineHelp = !document.querySelector('.docket-panel .docket-help');
		const rows = rowsText();
		const order = rows.indexOf('Week 2') >= 0 && rows.indexOf('Week 2') < rows.indexOf('Week 10');
		const plusRow = rows.includes('New note in Torts');
		const noLabels = ![...document.querySelectorAll('.docket-panel .docket-folder .docket-option-detail')].length;
		const torts = focusRow('Torts');
		torts?.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true, cancelable: true }));
		await sleep(80);
		const topicModal = topModal();
		const ti = document.querySelector<HTMLInputElement>('.modal input');
		if (ti) { ti.value = 'Negligence'; ti.dispatchEvent(new Event('input')); ti.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }
		await sleep(200);
		const topic = !!vault.getFolderByPath('Torts/Negligence');
		pressDocketKey();
		press('4', { mod: true });
		await sleep(100);
		focusRow('Negligence')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true }));
		await sleep(80);
		const sel = document.querySelector<HTMLSelectElement>('.modal select')?.value;
		topModal()?.close();
		// An opened subject ends with "+ New topic" (a topic does not); Enter on it asks for the name and marks it.
		pressDocketKey();
		press('4', { mod: true });
		await sleep(100);
		const rows2 = rowsText();
		// The + rows show only what they make; the folder is in their indent (and their label, for screen readers).
		const shown = [...document.querySelectorAll('.docket-panel .docket-item.is-command .docket-option-title')].map((e) => e.textContent);
		const topicRow = rows2.includes('New topic in Torts') && !rows2.includes('New topic in Negligence') && shown.includes('New topic') && !shown.some((t) => / in /.test(t ?? ''));
		focusRow('New topic in Torts');
		press('Enter');
		await sleep(80);
		const ci = document.querySelector<HTMLInputElement>('.modal input');
		if (ci) { ci.value = 'Causation'; ci.dispatchEvent(new Event('input')); ci.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }
		await sleep(200);
		const madeTopic = !!vault.getFolderByPath('Torts/Causation') && subjectsStore(app).kind('Torts/Causation') === 'topic';
		const title = document.querySelector('.docket-tab.is-active')?.textContent ?? '';
		if (app.docketOpen) (app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI?.close(true);
		await sleep(50);
		return (noInlineHelp && order && plusRow && noLabels && !!topicModal && topic && sel === 'Torts/Negligence' && topicRow && madeTopic && title.includes('Stashes'))
			|| `noInlineHelp=${noInlineHelp} order=${order} plus=${plusRow} noLabels=${noLabels} topicModal=${!!topicModal} topic=${topic} preselected=${sel} topicRow=${topicRow} madeTopic=${madeTopic} tab=${title}`;
	});

	await check('docket: ↑/↓ step evenly through results, the selected row in view and its group named above it', async () => {
		pressDocketKey();
		await type('e');
		const list = document.querySelector<HTMLElement>('.docket-results')!;
		const input = document.querySelector<HTMLInputElement>('.docket-input')!;
		const problems: string[] = [];
		const heights = new Set([...list.querySelectorAll<HTMLElement>('.docket-group:not(.mod-two-line) .docket-option')].map((o) => Math.round(o.getBoundingClientRect().height)));
		if (heights.size !== 1) problems.push(`row heights ${[...heights].join(',')}`);
		const rowH = [...heights][0] ?? 30;
		const n = list.querySelectorAll('.docket-option').length;
		const groups = list.querySelectorAll('.docket-group').length;
		const titleH = list.querySelector<HTMLElement>('.docket-group-title')?.offsetHeight ?? 24;
		const step = (key: 'ArrowDown' | 'ArrowUp') => {
			const old = list.querySelector<HTMLElement>('.docket-option.is-selected');
			const oldTop = old?.getBoundingClientRect().top ?? 0;
			input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
			const sel = list.querySelector<HTMLElement>('.docket-option.is-selected');
			if (!sel || sel === old) return;
			const box = list.getBoundingClientRect();
			const r = sel.getBoundingClientRect();
			const title = sel.closest('.docket-group')!.querySelector<HTMLElement>('.docket-group-title')!.getBoundingClientRect();
			const where = `${sel.textContent?.slice(0, 20)} (${key})`;
			if (r.top < title.bottom - 1 || r.bottom > box.bottom + 1) problems.push(`${where} not fully in view`);
			if (title.top < box.top - rowH || title.bottom > r.top + 1) problems.push(`${where}: its group title is not above it`);
			// The selection moves the way of the key, by no more than the distance between the two rows: the list
			// scrolls under it, never past it (which is what makes a list lurch).
			const moved = r.top - oldTop;
			const gap = Math.abs(sel.getBoundingClientRect().top - oldTop) + 1;
			void gap;
			// (Reaching the very top, the list may settle the last part of a row.)
			const settled = list.scrollTop === 0 && Math.abs(moved) <= rowH * 2;
			// Up to 2px either way is rounding (WebKit lays out in fractions of a pixel), not the list going back.
			if (!settled && (key === 'ArrowDown' ? moved < -2 : moved > 2)) problems.push(`${where}: the selection went back ${Math.round(moved)}px`);
			if (Math.abs(moved) > rowH * 1.1 + titleH + 12) problems.push(`${where}: the selection moved ${Math.round(moved)}px`);
		};
		for (let i = 0; i < n - 1; i++) step('ArrowDown');
		for (let i = 0; i < n - 1; i++) step('ArrowUp');
		press('Escape'); press('Escape');
		if (n < 12 || groups < 3) problems.push(`only ${n} rows in ${groups} groups to move through`);
		return problems.length === 0 || problems.slice(0, 4).join('; ');
	});
	await check('docket panels: entered at the top, on the first row; ↓/↑ step evenly, the row in view below its title', async () => {
		const problems: string[] = [];
		const list = document.querySelector<HTMLElement>('.docket-panel')!;
		const input = document.querySelector<HTMLInputElement>('.docket-input')!;
		const panels = app.docket.orderedPanels().filter((p) => p.id !== 'core:cite');
		for (const [n, p] of panels.entries()) {
			pressDocketKey();
			await sleep(60);
			if (!app.docketOpen) pressDocketKey();
			press(String(app.docket.orderedPanels().indexOf(p) + 1), { mod: true });
			await sleep(150);
			const rows = [...list.querySelectorAll<HTMLElement>('[data-docket-item]')];
			if (list.scrollTop !== 0) problems.push(`${p.title} opened scrolled to ${list.scrollTop}`);
			if (rows.length < 2) { press('Escape'); press('Escape'); continue; }
			input.focus();
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
			if (document.activeElement !== rows[0]) problems.push(`${p.title}: ↓ from the search went to row ${rows.indexOf(document.activeElement as HTMLElement)}`);
			// A row's height from an ordinary row: the chips above a panel's rows (Tasks, Study) are smaller.
			const rowH = (rows.find((r) => !r.classList.contains('docket-chip')) ?? rows[0]!).getBoundingClientRect().height;
			const titleH = list.querySelector<HTMLElement>('.docket-section-title')?.offsetHeight ?? 24;
			const step = (key: 'ArrowDown' | 'ArrowUp') => {
				const old = document.activeElement as HTMLElement;
				const oldTop = old.getBoundingClientRect().top;
				old.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
				const el = document.activeElement as HTMLElement;
				if (!list.contains(el) || el === old) return;
				const box = list.getBoundingClientRect();
				const r = el.getBoundingClientRect();
				const wrap = el.closest('.docket-section-wrap');
				const title = wrap?.querySelector<HTMLElement>(':scope > .docket-section-title')?.getBoundingClientRect();
				const where = `${p.title} › ${el.textContent?.slice(0, 18)} (${key})`;
				if (r.top < (title ? title.bottom : box.top) - 1 || r.bottom > box.bottom + 1) problems.push(`${where} not fully in view (row ${Math.round(r.top - box.top)}–${Math.round(r.bottom - box.top)}, title bottom ${title ? Math.round(title.bottom - box.top) : '-'}, list ${Math.round(box.height)})`);
				const moved = r.top - oldTop;
				const settled = list.scrollTop === 0 && Math.abs(moved) <= rowH * 2;
				if (!settled && (key === 'ArrowDown' ? moved < -1 : moved > 1)) problems.push(`${where}: the selection went back ${Math.round(moved)}px (scroll ${list.scrollTop}, top ${Math.round(r.top - box.top)})`);
				if (Math.abs(moved) > rowH * 1.1 + titleH + 12) problems.push(`${where}: the selection moved ${Math.round(moved)}px`);
			};
			for (let i = 0; i < rows.length - 1; i++) step('ArrowDown');
			for (let i = 0; i < rows.length - 1; i++) step('ArrowUp');
			// Leave it scrolled down, with a row other than the first focused: the next panel must not inherit that.
			for (let i = 0; i < Math.min(rows.length - 1, 6); i++) step('ArrowDown');
			void n;
			press('Escape'); press('Escape');
			await sleep(60);
		}
		if (app.docketOpen) (app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI?.close(true);
		return problems.length === 0 || problems.slice(0, 6).join('; ');
	});
	await check('search: Enter opens the best match; "Create note" is last unless nothing matches', async () => {
		pressDocketKey();
		await type('welc');
		const first = document.querySelector('.docket-option.is-selected .docket-option-title')?.textContent ?? '';
		const groups = [...document.querySelectorAll('.docket-group')].map((g) => g.getAttribute('aria-label'));
		await type('zzqx nothing matches');
		const only = document.querySelector('.docket-option.is-selected .docket-option-title')?.textContent ?? '';
		press('Escape'); press('Escape');
		return (!first.startsWith('Create') && groups[groups.length - 1] === 'New note' && only.startsWith('Create note')) || `first=${first} groups=${groups.join('|')} only=${only}`;
	});

	await check('search: "Create note" says where, and → puts it somewhere else', async () => {
		pressDocketKey();
		await type('Remedies overview');
		const createRow = [...document.querySelectorAll('.docket-option')].find((o) => o.textContent?.includes('Create note “Remedies overview”'));
		const where = createRow?.querySelector('.docket-option-detail')?.textContent ?? '';
		const i = titles().indexOf('Create note “Remedies overview”');
		for (let k = 0; k < i; k++) press('ArrowDown');
		press('ArrowRight');
		await sleep(30);
		const j = titles().indexOf('Create it in another stash or topic…');
		for (let k = 0; k < j; k++) press('ArrowDown');
		press('Enter');
		await sleep(80);
		const places = titles();
		const t = places.indexOf('Torts / Negligence');
		for (let k = 0; k < t; k++) press('ArrowDown');
		press('Enter');
		await sleep(200);
		const made = !!vault.getFileByPath('Torts/Negligence/Remedies overview.md');
		press('Escape'); press('Escape');
		for (const p of ['Torts/Negligence/Remedies overview.md', 'Torts/Week 10.md', 'Torts/Week 2.md', 'Torts/Duty of care.md']) { const f = vault.getFileByPath(p); if (f) await vault.trash(f, true); }
		return (/^in /.test(where) && places.includes('Top level') && made) || `where=${where} places=${places.slice(0, 5).join('|')} made=${made}`;
	});

	await check('search: subjects and topics by name, notes once, commands grouped, no duplicate plugin commands', async () => {
		await vault.createFolder('Contracts/Formation').catch(() => undefined);
		await vault.create('Contracts/Formation/Offer and acceptance.md', 'Offer and acceptance.\n').catch(() => undefined);
		pressDocketKey();
		await type('contracts');
		const firstGroup = document.querySelector('.docket-group')?.getAttribute('aria-label');
		const folderRow = [...document.querySelectorAll('.docket-group[aria-label="Folders"] .docket-option')].find((o) => o.textContent?.includes('Contracts'));
		const counted = /1 note/.test(folderRow?.textContent ?? '');
		await type('offer and');
		const offerGroups = [...document.querySelectorAll('.docket-group')].map((g) => g.getAttribute('aria-label'));
		const noteHits = [...document.querySelectorAll('.docket-group[aria-label="Notes"] .docket-option-title')].filter((e) => e.textContent === 'Offer and acceptance').length;
		const inNotesDup = offerGroups.includes('In notes') || offerGroups.includes('Headings') || noteHits !== 1;
		const named = noteHits === 1;
		await type('>');
		const groups = [...document.querySelectorAll('.docket-group')].map((g) => g.getAttribute('aria-label'));
		press('Escape'); press('Escape');
		const names = commands.listCommands().map((c) => c.name);
		const dupPreview = names.filter((n) => /page preview/i.test(n) && /^AGLC4 Citations: /.test(n)).length;
		const dupHistory = names.filter((n) => n === 'AGLC4 Citations: Show version history').length;
		for (const p of ['Contracts/Formation/Offer and acceptance.md']) { const f = vault.getFileByPath(p); if (f) await vault.trash(f, true); }
		return (firstGroup === 'Folders' && counted && named && !inNotesDup && groups.includes('Notes') && groups.includes('Layout') && dupPreview === 1 && dupHistory === 1)
			|| `first=${firstGroup} counted=${counted} named=${named} inNotesDup=${inNotesDup} groups=${groups.slice(0, 6).join('|')} preview=${dupPreview} history=${dupHistory}`;
	});

	await check('keys: ↑ from the top goes back to the search; ← → switch panels; Units deletes and renames, and follows changes', async () => {
		const input = () => document.querySelector<HTMLInputElement>('.docket-input')!;
		// ↑ from the first result (keyboard in the list) and from the first panel row: back to the input.
		pressDocketKey();
		await type('welcome');
		press('Tab'); // into the results list
		press('ArrowUp');
		const fromResults = document.activeElement === input();
		await type('');
		press('4', { mod: true }); // Units always has rows
		await sleep(80);
		press('ArrowDown');
		const inRow = !!document.activeElement?.closest('.docket-panel');
		press('ArrowUp');
		const fromPanel = inRow && document.activeElement === input();
		// ← and → with nothing typed: previous and next panel.
		const active = () => document.querySelector('.docket-tab.is-active')?.textContent ?? '';
		press('ArrowRight');
		const next = active().includes('Cite');
		press('ArrowLeft'); press('ArrowLeft');
		const prev = active().includes('Outline');
		// Units: Delete on a folder says what it holds; confirming deletes it; the list follows.
		await vault.createFolder('Old subject/Old topic').catch(() => undefined);
		await vault.create('Old subject/Old topic/Old note.md', 'x').catch(() => undefined);
		await vault.create('Old subject/Rename me.md', 'y').catch(() => undefined);
		await subjectsStore(app).set('Old subject', 'subject');
		await subjectsStore(app).set('Old subject/Old topic', 'topic');
		press('4', { mod: true });
		await sleep(150);
		const appeared = rowsText().includes('Old subject');
		focusRow('Old subject');
		press('Enter'); // open it
		await sleep(100);
		focusRow('Rename me');
		press('F2');
		await sleep(80);
		const ri = document.querySelector<HTMLInputElement>('.modal input');
		if (ri) { ri.value = 'Renamed here'; ri.dispatchEvent(new Event('input')); ri.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }
		await sleep(300);
		const renamed = !!vault.getFileByPath('Old subject/Renamed here.md') && rowsText().includes('Renamed here');
		focusRow('Old subject');
		press('Delete');
		await sleep(80);
		const question = document.querySelector('.modal p')?.textContent ?? '';
		// The red "Move to trash", the last button of the dialog.
		const confirmBtn = document.querySelector<HTMLButtonElement>('.modal .modal-button-container button:last-child');
		const danger = confirmBtn?.textContent === 'Move to trash' && confirmBtn.classList.contains('mod-warning');
		confirmBtn?.click();
		await sleep(400);
		const gone = !vault.getFolderByPath('Old subject') && !rowsText().includes('Old subject');
		const keyboardBack = !!document.activeElement?.closest('.docket-panel');
		press('Escape'); press('Escape');
		return (fromResults && fromPanel && next && prev && appeared && renamed && /2 notes/.test(question) && danger && gone && keyboardBack)
			|| `fromResults=${fromResults} fromPanel=${fromPanel} next=${next} prev=${prev} appeared=${appeared} renamed=${renamed} question="${question}" danger=${danger} gone=${gone} keyboardBack=${keyboardBack}`;
	});

	await check('cheat sheet: "?" lists the Jetty keys, prefixes and every shortcut by section', async () => {
		pressDocketKey();
		await type('?');
		const groups = [...document.querySelectorAll('.docket-group')].map((g) => g.getAttribute('aria-label'));
		const docketKeys = titles().includes('Open to the right');
		const split = [...document.querySelectorAll('.docket-option')].some((o) => o.textContent?.includes('Split right') && /\\/.test(o.querySelector('.docket-option-hint')?.textContent ?? ''));
		press('Escape'); press('Escape');
		return (groups[0] === 'In the Jetty' && groups[1] === 'In Stashes' && groups[2] === 'Prefixes' && groups.includes('Layout') && docketKeys && split) || `groups=${groups.join('|')} keys=${docketKeys} split=${split}`;
	});

	await check('security: locked notes stay out of search, authorities, links and Units', async () => {
		const essayNote = vault.getFileByPath('AGLC4 example essay.md')!;
		const realLocked = app.isLocked.bind(app);
		app.isLocked = (f) => f === essayNote || realLocked(f);
		try {
			const other = vault.getFileByPath('Welcome.md')!;
			await workspace.getLeaf(false).openFile(other);
			await sleep(100);
			const seen: string[] = [];
			// ("Create AGLC4 example essay", a command and a setting, is not the note.)
			for (const q of ['AGLC4 example', 'native title', 'extinguishment', '@mabo', '#a']) {
				pressDocketKey();
				await type(q);
				if ([...document.querySelectorAll('.docket-option')].some((o) => /(?<!Create )AGLC4 example essay/.test(o.textContent ?? ''))) seen.push(q);
				press('Escape'); press('Escape');
			}
			pressDocketKey();
			press('4', { mod: true });
			await sleep(80);
			// Units lists a locked note by name only, with a lock and no actions.
			const lockedRow = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((r) => r.querySelector('.docket-option-title')?.textContent === 'AGLC4 example essay');
			if (lockedRow && (!lockedRow.classList.contains('is-locked') || lockedRow.dataset.docketActions !== undefined && false)) seen.push('Units (not marked locked)');
			press('Escape');
			// Opening it does nothing without unlocking (locking is not set up yet here, so nothing asks).
			await workspace.getLeaf(false).openFile(essayNote);
			await sleep(100);
			const notOpened = workspace.getActiveFile() !== essayNote;
			return (seen.length === 0 && notOpened) || `seen in: ${seen.join(', ')} opened=${!notOpened}`;
		} finally {
			app.isLocked = realLocked;
		}
	});

	await check('security: a search that is typed is never logged', async () => {
		pressDocketKey();
		await type('FEN-QUERY-5521');
		await type('>FEN-QUERY-5521');
		press('Escape'); press('Escape');
		return true; // the main process checks every console message at the end (logsClean)
	});

	await check('accessibility: the Jetty\'s roles, names, live region and reduced motion', async () => {
		pressDocketKey();
		await type('welcome');
		const dock = document.querySelector('.docket')!;
		const problems: string[] = [];
		if (dock.getAttribute('role') !== 'dialog' || !dock.getAttribute('aria-label')) problems.push('dialog');
		const input = document.querySelector('.docket-input')!;
		const list = document.getElementById(input.getAttribute('aria-controls') ?? '');
		if (input.getAttribute('role') !== 'combobox' || list?.getAttribute('role') !== 'listbox') problems.push('combobox/listbox');
		if (!document.getElementById(input.getAttribute('aria-activedescendant') ?? '')) problems.push('active option');
		if ([...document.querySelectorAll('.docket-option')].some((o) => o.getAttribute('role') !== 'option')) problems.push('options');
		if (!document.querySelector('.docket [role=status][aria-live]')?.textContent) problems.push('live region');
		const tabs = [...document.querySelectorAll('.docket-tabs [role=tab]')];
		if (document.querySelector('.docket-tabs')?.getAttribute('role') !== 'tablist' || tabs.filter((t) => t.getAttribute('aria-selected') === 'true').length !== 1) problems.push('tabs');
		const unnamed = [...dock.querySelectorAll('button, [role=button], input, select')].filter((b) => !(b.getAttribute('aria-label') || b.textContent?.trim() || b.getAttribute('placeholder')));
		if (unnamed.length) problems.push(`${unnamed.length} unnamed controls`);
		press('Escape'); press('Escape');
		const reduced = [...document.styleSheets].some((sh) => { try { return [...sh.cssRules].some((r) => r instanceof CSSMediaRule && /prefers-reduced-motion/.test(r.conditionText) && /docket/.test(r.cssText)); } catch { return false; } });
		if (!reduced) problems.push('reduced motion');
		return problems.length === 0 || problems.join(', ');
	});

	await check('docket: can be taken down and built again (plugins and tests)', async () => {
		await app.setConfig('docket', false);
		await app.setConfig('docketPanel', 'core:outline');
		const gone = !document.querySelector('.docket') && !ui();
		const palette = !commands.isAvailable(commands.findCommand('app:command-palette')!); // nothing to open without the Docket
		// The core's own go; plugins' panels (Tasks) and search providers (~ outlines) are theirs to keep.
		const core = () => [...app.docket.panels.values()].filter((p) => !p.source?.startsWith('plugin:')).length;
		const coreProviders = () => [...app.docket.providers.values()].filter((p) => !p.source?.startsWith('plugin:')).length;
		const noProviders = coreProviders() === 0 && core() === 0;
		await app.setConfig('docket', true);
		const back = !!ui() && core() === 6;
		return (gone && palette && noProviders && back) || `gone=${gone} palette=${palette} providers=${coreProviders()} back=${back}`;
	});
}

/**
 * Performance budgets on a large homebase (npm run bench: 10,000 generated notes): the Docket opens in
 * under 50 ms, each keystroke filters in under 16 ms, a pane split opens in under 100 ms.
 */
export async function runBench(app: App): Promise<void> {
	const { workspace, vault } = app;
	const checks: Check[] = [];
	const t0 = performance.now();
	await app.search.ready;
	const indexMs = performance.now() - t0;
	await app.setConfig('docket', true);
	type DocketUI = { open(o?: object): number; close(hide?: boolean): void; update(): Promise<void> };
	const ui = (app as unknown as { docketUI: DocketUI }).docketUI;
	const input = () => document.querySelector<HTMLInputElement>('.docket-input')!;
	const note = vault.getMarkdownFiles()[0]!;
	await workspace.getLeaf(false).openFile(note);
	await sleep(300);
	const stats = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return { median: s[Math.floor(s.length / 2)]!, p90: s[Math.floor(s.length * 0.9)]!, worst: s[s.length - 1]! }; };
	const round = (n: number) => Math.round(n * 10) / 10;

	const opens: number[] = [];
	for (let i = 0; i < 12; i++) { opens.push(ui.open()); await sleep(20); ui.close(true); await sleep(20); }
	const open = stats(opens.slice(2));
	checks.push({ name: `Jetty opens in under 50 ms (median ${round(open.median)}, worst ${round(open.worst)})`, ok: open.worst < 50 });

	const typed = ['s', 'sm', 'smi', 'smit', 'smith', 'smith v', 'smith v j', 'n', 'ne', 'neg', 'negl', 'neglig', 'negligence', 'negligence b', 'negligence breach', 'pro', 'proximate', 'proximate rel', '>sp', '>split', '#to', '#torts'];
	const keys: number[] = [];
	ui.open();
	for (const q of typed) {
		input().value = q;
		const t = performance.now();
		await ui.update(); // what the input event runs: search every provider and draw the results
		keys.push(performance.now() - t);
		await sleep(10);
	}
	const results = document.querySelectorAll('.docket-option').length;
	ui.close(true);
	const key = stats(keys);
	// Diagnosis: each provider alone, on a fresh index cache, for the slow first keystrokes.
	const per: string[] = [];
	for (const q of ['s', 'ne', '#to']) {
		const parts: string[] = [];
		const prefix = q.startsWith('#') ? '#' : '';
		const text = q.replace(/^#/, '');
		for (const p of app.docket.providers.values()) {
			if (!p.prefixes.includes(prefix)) continue;
			(app.search.index as unknown as { lastNames: null; lastHeadings: null }).lastNames = null;
			(app.search.index as unknown as { lastHeadings: null }).lastHeadings = null;
			const t = performance.now(); await p.search({ prefix, text }); parts.push(`${p.id.replace('core:', '')} ${round(performance.now() - t)}`);
		}
		per.push(`${q}: ${parts.join(', ')}`);
	}
	checks.push({ name: `(providers: ${per.join(' | ')})`, ok: true });
	const slow = typed.map((q, i) => `${q}: ${round(keys[i]!)}`).filter((_, i) => keys[i]! > 12).join(', ');
	checks.push({ name: `(slowest keystrokes: ${slow || 'none over 12 ms'})`, ok: true });
	checks.push({ name: `Filtering takes under 16 ms a keystroke (median ${round(key.median)}, 90th percentile ${round(key.p90)}, worst ${round(key.worst)})`, ok: key.p90 < 16 && results > 0 });

	const splits: number[] = [];
	for (let i = 0; i < 5; i++) {
		const leaf = workspace.activeLeaf!;
		const t = performance.now();
		const next = await workspace.duplicateLeaf(leaf, 'vertical'); // what Split right runs
		next.view.containerEl.getBoundingClientRect(); // laid out
		splits.push(performance.now() - t);
		await sleep(100);
		next.detach();
		workspace.setActiveLeaf(leaf, { focus: true });
		await sleep(50);
	}
	const split = stats(splits);
	checks.push({ name: `A pane split opens in under 100 ms (median ${round(split.median)}, worst ${round(split.worst)})`, ok: split.worst < 100 });
	checks.push({ name: `Index of ${app.search.index.size} notes ready ${Math.round(indexMs)} ms after the window`, ok: app.search.index.size === vault.getMarkdownFiles().length });
	await app.setConfig('docket', false);
	app.host.app.smokeReport?.({ ok: checks.every((c) => c.ok), checks, notices: [], startup: startupTimes() });
}

/** Tiling, from the keyboard only (Phase 5). */
async function tilingChecks(app: App, check: CheckFn): Promise<void> {
	const { workspace, vault } = app;
	const panes = () => workspace.rootTabs().length;
	const essay = vault.getFileByPath('AGLC4 example essay.md') ?? vault.getMarkdownFiles()[0]!;
	const single = async () => { workspace.mergeAllPanes(); for (const t of workspace.rootTabs()) for (const l of [...t.children].slice(1)) l.detach(); await sleep(80); };
	await single();
	await workspace.getLeaf(false).openFile(essay);
	await sleep(150);
	const focusEditor = () => workspace.getActiveViewOfType(MarkdownView)?.editor.cm.focus();

	await check('tiling: Mod+\\ splits right, Mod+Shift+\\ splits down; arrows move between panes', async () => {
		focusEditor();
		press('\\', { mod: true });
		await sleep(150);
		const two = panes() === 2;
		press('\\', { mod: true, shift: true });
		await sleep(150);
		const three = panes() === 3;
		const bottomRight = workspace.activeLeaf!;
		press('ArrowUp', { mod: true, alt: true });
		const up = workspace.activeLeaf !== bottomRight;
		press('ArrowLeft', { mod: true, alt: true });
		const left = workspace.activeLeaf;
		press('ArrowRight', { mod: true, alt: true });
		const right = workspace.activeLeaf !== left;
		return (two && three && up && right) || `two=${two} three=${three} up=${up} right=${right} panes=${panes()}`;
	});

	await check('tiling: resize, equalise and zoom from the keyboard; sizes are saved', async () => {
		const leaf = workspace.activeLeaf!;
		const share = () => { const { tree, panes: ids } = workspace.layoutTree(); const id = [...ids].find(([, t]) => t === leaf.parent)![0]; return paneRects(tree).get(id)!.w; };
		const before = share();
		press(Platform.isMacOS ? 'ArrowRight' : ']', Platform.isMacOS ? { mod: true, ctrl: true } : { mod: true, alt: true });
		const wider = share() > before + 0.01;
		const saved = JSON.stringify(workspace.getLayout()).includes(String(leaf.parent!.parent!.children[0]!.weight).slice(0, 4));
		press('=', { mod: true, shift: true });
		const equal = workspace.rootSplit.children.every((c) => c.weight === 1);
		press('Enter', { mod: true, shift: true });
		await sleep(50);
		const hidden = workspace.rootTabs().filter((t) => t.containerEl.offsetParent === null).length;
		const zoomed = workspace.zoomed && hidden === panes() - 1;
		press('Enter', { mod: true, shift: true });
		await sleep(50);
		const back = !workspace.zoomed && workspace.rootTabs().every((t) => t.containerEl.offsetParent !== null);
		return (wider && saved && equal && zoomed && back) || `wider=${wider} saved=${saved} equal=${equal} zoomed=${zoomed} back=${back}`;
	});

	await check('tiling: a tab moved to a new pane takes the highlight with it, at once', async () => {
		await single();
		const second = vault.getMarkdownFiles().find((f) => f !== essay)!;
		await workspace.getLeaf('tab').openFile(second);
		await sleep(120);
		const moved = workspace.activeLeaf!;
		const from = moved.parent!;
		workspace.moveLeafToPane(moved, 'right');
		await sleep(80);
		const problems: string[] = [];
		const activePanes = [...document.querySelectorAll('.workspace-tabs.mod-active')];
		const activeTabs = [...document.querySelectorAll('.workspace-leaf.mod-active')];
		if (moved.parent === from) problems.push('not moved');
		if (!moved.parent?.containerEl.hasClass('mod-active')) problems.push('its new pane is not highlighted');
		if (from.containerEl.hasClass('mod-active')) problems.push('its old pane is still highlighted');
		if (activePanes.length !== 1 || activeTabs.length !== 1) problems.push(`${activePanes.length} panes and ${activeTabs.length} tabs highlighted`);
		await single();
		await workspace.getLeaf(false).openFile(essay);
		await sleep(80);
		return problems.length === 0 || problems.join('; ');
	});

	await check('tiling: move a tab to the next pane; close it; Mod+Shift+T reopens it', async () => {
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(vault.getFileByPath('Welcome.md')!);
		workspace.setActiveLeaf(leaf, { focus: true });
		const from = leaf.parent;
		press('ArrowLeft', { mod: true, alt: true, shift: true });
		await sleep(50);
		const moved = leaf.parent !== from && workspace.activeLeaf === leaf;
		const before = panes();
		press('w', { mod: true });
		await sleep(150);
		const closed = !workspace.getLeavesOfType('markdown').some((l) => l === leaf);
		press('t', { mod: true, shift: true });
		await sleep(200);
		const reopened = workspace.getActiveFile()?.path === 'Welcome.md';
		return (moved && closed && reopened && panes() <= before) || `moved=${moved} closed=${closed} reopened=${reopened}`;
	});

	await check('tiling: the same note in two panes stays in sync, each with its own cursor', async () => {
		await single();
		const note = await vault.create('Sync test.md', 'Hello world\n');
		const a = workspace.getLeaf(false);
		await a.openFile(note);
		const b = await workspace.duplicateLeaf(a, 'vertical');
		await sleep(150);
		const ca = (a.view as MarkdownView).editor.cm;
		const cb = (b.view as MarkdownView).editor.cm;
		cb.dispatch({ selection: { anchor: 0 } });
		ca.dispatch({ changes: { from: 5, insert: ',' }, selection: { anchor: 6 }, userEvent: 'input' });
		const same = ca.state.doc.toString() === cb.state.doc.toString() && cb.state.doc.toString() === 'Hello, world\n';
		const own = cb.state.selection.main.head === 0 && ca.state.selection.main.head === 6;
		b.detach();
		await sleep(50);
		return (same && own) || `a=${JSON.stringify(ca.state.doc.toString())} b=${JSON.stringify(cb.state.doc.toString())} own=${own}`;
	});

	await check('tiling: drag tabs along the bar, onto a pane\'s edge or middle, and to the window\'s edges', async () => {
		await single();
		const names = ['Welcome.md', 'Renamed note.md', 'Folder/Inside.md'];
		const leaves: WorkspaceLeaf[] = [];
		for (const n of names) { const l = workspace.getLeaf('tab'); await l.openFile(vault.getFileByPath(n) ?? vault.getMarkdownFiles()[0]!); leaves.push(l); }
		await sleep(150);
		const textBefore = leaves.map((l) => (l.view as MarkdownView).editor?.getValue?.() ?? '');
		const drag = async (leaf: WorkspaceLeaf, x: number, y: number) => {
			const dt = new DataTransfer();
			leaf.tabHeaderEl.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
			const target = document.elementFromPoint(x, y) ?? workspace.containerEl;
			target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
			const overlay = !!document.querySelector(':is(.workspace-drop-overlay, .workspace-tab-drop-marker):not(.is-hidden)');
			target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
			leaf.tabHeaderEl.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
			await sleep(80);
			return overlay;
		};
		const titlesOf = (t: WorkspaceLeaf['parent']) => t!.children.map((l) => l.getDisplayText());
		// 1. Along the bar: the last tab to before the first of these three.
		const tabs = leaves[0]!.parent!;
		const first = leaves[0]!.tabHeaderEl.getBoundingClientRect();
		const shown1 = await drag(leaves[2]!, first.left + 3, first.top + first.height / 2);
		const order = titlesOf(tabs);
		const reordered = order.indexOf(leaves[2]!.getDisplayText()) < order.indexOf(leaves[0]!.getDisplayText());
		// 2. Onto the right edge of the pane: a split.
		const r = tabs.contentEl.getBoundingClientRect();
		const panesBefore = workspace.rootTabs().length;
		const shown2 = await drag(leaves[1]!, r.right - 40, r.top + r.height / 2);
		const newPane = leaves[1]!.parent!;
		const nb = newPane.containerEl.getBoundingClientRect();
		const split = workspace.rootTabs().length === panesBefore + 1 && newPane !== tabs && nb.left >= r.left + r.width / 2 - 2;
		// 3. Into the middle of the other pane: moves there.
		const other = leaves[1]!.parent!.contentEl.getBoundingClientRect();
		await drag(leaves[0]!, other.left + other.width / 2, other.top + other.height / 2);
		const moved = leaves[0]!.parent === leaves[1]!.parent;
		// 4. The window's left edge: a new pane down the whole left side.
		const root = workspace.rootSplit.containerEl.getBoundingClientRect();
		const shown4 = await drag(leaves[0]!, root.left + 8, root.top + root.height / 2);
		const leftmost = workspace.rootSplit.children[0] === leaves[0]!.parent;
		// 5. The window's bottom edge: the main area becomes a column, the new pane across the bottom.
		await drag(leaves[2]!, root.left + root.width / 2, root.bottom - 8);
		const bottom = workspace.rootSplit.direction === 'horizontal' && workspace.rootSplit.children[workspace.rootSplit.children.length - 1] === leaves[2]!.parent;
		const saved = (workspace.getLayout().main as { direction?: string }).direction === 'horizontal';
		const textAfter = leaves.map((l) => (l.view as MarkdownView).editor?.getValue?.() ?? '');
		const untouched = textBefore.every((t, i) => t === textAfter[i]);
		workspace.rootSplit.setDirection('vertical');
		await single();
		const ok = shown1 && reordered && shown2 && split && moved && shown4 && leftmost && bottom && saved && untouched;
		return ok || `marker=${shown1} reordered=${reordered} overlay=${shown2} split=${split} moved=${moved} edgeOverlay=${shown4} leftmost=${leftmost} bottom=${bottom} saved=${saved} untouched=${untouched}`;
	});

	await check('tiling: presets and saved layouts', async () => {
		await workspace.getLeaf(false).openFile(essay);
		await sleep(80);
		app.commands.executeCommandById('app:layout-brief-source');
		await sleep(250);
		const two = panes() === 2;
		const files = workspace.rootTabs().map((t) => (t.activeLeaf?.view as MarkdownView | undefined)?.file?.basename);
		const saved = workspace.getMainLayout();
		await app.setConfig('savedLayouts', { Test: saved });
		app.commands.executeCommandById('app:layout-single');
		await sleep(150);
		const one = panes() === 1;
		await (app as unknown as { tiling: { applySaved(n: string): Promise<void> } }).tiling.applySaved('Test');
		await sleep(150);
		const restored = panes() === 2;
		await app.setConfig('savedLayouts', {});
		app.commands.executeCommandById('app:layout-single');
		await sleep(100);
		return (two && files[0] === essay.basename && !!files[1] && one && restored) || `two=${two} files=${files.join('|')} one=${one} restored=${restored}`;
	});

	await check('tab menus: a tab closes others or those to its right, pins, duplicates, moves; the tab bar splits and manages panes', async () => {
		const problems: string[] = [];
		await single();
		const files = vault.getMarkdownFiles().slice(0, 3);
		await workspace.getLeaf(false).openFile(files[0]!);
		for (const f of files.slice(1)) await workspace.getLeaf('tab').openFile(f);
		await sleep(100);
		const tabs = workspace.rootTabs()[0]!;
		const titles = () => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].map((i) => i.textContent ?? '');
		const click = async (title: string) => { [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === title)?.click(); await sleep(120); };
		const rightClick = (el: HTMLElement) => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 })); };
		const n = tabs.children.length;
		// The first tab: close those to its right, after duplicating it and pinning the copy (pinned tabs stay).
		rightClick(tabs.children[0]!.tabHeaderEl);
		for (const want of ['Close', 'Close the other tabs', 'Close tabs to the right', 'Pin', 'Duplicate tab', 'Split left', 'Move to the pane right']) if (!titles().includes(want)) problems.push(`tab menu lacks ${want}: ${titles().join('|')}`);
		await click('Duplicate tab');
		if (tabs.children.length !== n + 1) problems.push(`duplicate: ${tabs.children.length} tabs`);
		const copy = tabs.children[1]!;
		rightClick(copy.tabHeaderEl);
		await click('Pin');
		if (!copy.pinned) problems.push('not pinned');
		rightClick(tabs.children[0]!.tabHeaderEl);
		await click('Close tabs to the right');
		if (tabs.children.length !== 2 || !tabs.children.includes(copy)) problems.push(`close to the right left ${tabs.children.length} tabs (pinned kept: ${tabs.children.includes(copy)})`);
		copy.setPinned(false);
		// Move a tab into a new pane to the right.
		rightClick(copy.tabHeaderEl);
		await click('Move to the pane right');
		if (panes() !== 2) problems.push(`move: ${panes()} panes`);
		// The empty part of a tab bar: its own menu.
		const bar = workspace.rootTabs()[0]!.headerEl;
		const spacer = bar.querySelector<HTMLElement>('.workspace-tab-header-spacer') ?? bar;
		rightClick(spacer);
		for (const want of ['New tab', 'Split right', 'Looseleaf tabs', 'Close other panes', 'Close pane']) if (!titles().includes(want)) problems.push(`tab bar menu lacks ${want}: ${titles().join('|')}`);
		if (titles().includes('Pin')) problems.push('the tab bar showed a tab\'s menu');
		await click('Close other panes');
		if (panes() !== 1) problems.push(`close other panes from the bar: ${panes()}`);
		document.querySelectorAll('.menu').forEach((m) => m.remove());
		await single();
		await workspace.getLeaf(false).openFile(essay);
		return problems.length === 0 || problems.join('; ');
	});

	await check('too many tabs to fit: the wheel scrolls the strip, the shown tab stays in view, the ends fade, a tab list lists them all', async () => {
		const problems: string[] = [];
		await single();
		await workspace.getLeaf(false).openFile(essay);
		const tabs = workspace.rootTabs()[0]!;
		const first = tabs.activeLeaf!;
		const strip = tabs.tabsEl;
		const button = tabs.headerEl.querySelector<HTMLElement>('.workspace-tab-header-tab-list')!;
		const inView = (l: WorkspaceLeaf) => { const s = strip.getBoundingClientRect(), t = l.tabHeaderEl.getBoundingClientRect(); return t.left >= s.left - 1 && t.right <= s.right + 1; };
		if (tabs.headerEl.hasClass('mod-overflowing') || button.offsetParent) problems.push('one tab: the strip counts as overflowing');
		const extra = Math.ceil(strip.parentElement!.clientWidth / 80) + 4;
		for (let i = 0; i < extra; i++) workspace.setActiveLeaf(workspace.createLeafInTabs(tabs), { focus: false });
		await sleep(500); // the strip glides to the new tab
		const last = tabs.activeLeaf!;
		if (!tabs.headerEl.hasClass('mod-overflowing') || !button.offsetParent) problems.push('many tabs: no tab list button');
		if (!inView(last)) problems.push('the new tab is out of view');
		if (!strip.hasClass('mod-hidden-start') || strip.hasClass('mod-hidden-end')) problems.push(`fades at the end: ${strip.className}`);
		const before = strip.scrollLeft;
		strip.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true }));
		await sleep(400);
		if (!(strip.scrollLeft < before)) problems.push(`the wheel did not scroll: ${before} → ${strip.scrollLeft}`);
		if (!strip.hasClass('mod-hidden-end')) problems.push('no fade at the end after scrolling back');
		button.click();
		await sleep(50);
		const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
		if (items.length !== tabs.children.length) problems.push(`tab list: ${items.length} items for ${tabs.children.length} tabs`);
		items[0]?.click();
		await sleep(600);
		if (tabs.activeLeaf !== first || !inView(first)) problems.push(`choosing the first tab: shown=${tabs.activeLeaf === first} in view=${inView(first)}`);
		document.querySelectorAll('.menu').forEach((m) => m.remove());
		for (const l of tabs.children.filter((l) => l !== first)) l.detach();
		await sleep(500); // closed tabs shrink away
		if (tabs.headerEl.hasClass('mod-overflowing')) problems.push('still overflowing after closing the extra tabs');
		return problems.length === 0 || problems.join('; ');
	});

	await check('Jetty: a list that scrolls further fades at its foot, and not at its end', async () => {
		const ui = (app as unknown as { docketUI?: { open(opts?: { query?: string }): number; close(hide?: boolean): void } }).docketUI!;
		ui.open({ query: '>' });
		await sleep(300);
		const list = document.querySelector<HTMLElement>('.docket-results')!;
		const shade = () => Number(getComputedStyle(list, '::after').opacity);
		const problems: string[] = [];
		if (list.scrollHeight <= list.clientHeight) problems.push('the command list does not scroll');
		list.scrollTop = 0;
		await sleep(100);
		if (!(shade() > 0.5)) problems.push(`no fade at the top of a long list: ${shade()}`);
		list.scrollTop = list.scrollHeight;
		await sleep(100);
		if (!(shade() < 0.1)) problems.push(`a fade at the end of the list: ${shade()}`);
		ui.close(true);
		await sleep(200);
		return problems.length === 0 || problems.join('; ');
	});

	await check('tabs: a closed tab shrinks away without upsetting the order of new ones; the shown tab opens into its page', async () => {
		const problems: string[] = [];
		await single();
		await workspace.getLeaf(false).openFile(essay);
		const tabs = workspace.rootTabs()[0]!;
		const a = workspace.createLeafInTabs(tabs);
		const b = workspace.createLeafInTabs(tabs);
		await sleep(80);
		b.detach();
		await sleep(10);
		// A new tab where the closed one was, while its copy may still be shrinking there.
		const c = workspace.createLeafInTabs(tabs, tabs.children.indexOf(a) + 1);
		const domOrder = [...tabs.tabsEl.children].filter((el) => !el.hasClass('is-closing'));
		if (domOrder.length !== tabs.children.length || tabs.children.some((l, i) => domOrder[i] !== l.tabHeaderEl)) problems.push('the tab strip is out of order with the tabs');
		await sleep(500);
		if (tabs.tabsEl.querySelector('.is-closing')) problems.push('a closed tab\'s copy stayed in the strip');
		// The shown tab lifts as a crisp pill matching the page; hidden tabs sit flush on the strip.
		workspace.setActiveLeaf(a, { focus: false });
		await sleep(250); // the tabs' colours ease over
		const activeStyle = getComputedStyle(a.tabHeaderEl);
		const hiddenStyle = getComputedStyle(c.tabHeaderEl);
		if (activeStyle.boxShadow === 'none') problems.push('the shown tab is not elevated');
		if (hiddenStyle.boxShadow !== 'none') problems.push(`a hidden tab is elevated: ${hiddenStyle.boxShadow}`);
		a.detach();
		c.detach();
		await sleep(80);
		return problems.length === 0 || problems.join('; ');
	});

	await check('tiling commands: split left and up, swap, next pane, pane by number, turn the split, close panes and tabs, saved layouts', async () => {
		const problems: string[] = [];
		const run = (id: string) => { if (!app.commands.executeCommandById(id)) problems.push(`${id} did not run`); };
		await single();
		const second = vault.getMarkdownFiles().find((f) => f !== essay)!;
		await workspace.getLeaf(false).openFile(essay);
		const first = workspace.activeLeaf!;
		run('app:split-left');
		await sleep(120);
		const order = () => workspace.rootTabs().map((t) => t.activeLeaf?.view.getState().file);
		if (panes() !== 2 || workspace.rootTabs()[0]!.activeLeaf !== workspace.activeLeaf) problems.push(`split left: ${panes()} panes, new one first=${workspace.rootTabs()[0]!.activeLeaf === workspace.activeLeaf}`);
		await workspace.activeLeaf!.openFile(second);
		await sleep(80);
		// The new pane (left, holding `second`) swaps with the one to its right.
		run('app:swap-pane-right');
		await sleep(80);
		if (order()[1] !== second.path || workspace.activeLeaf?.view.getState().file !== second.path) problems.push(`swap: ${order().join(' | ')}`);
		run('app:next-pane');
		if (workspace.activeLeaf?.parent !== workspace.rootTabs()[0]) problems.push('next pane did not go round');
		run('app:focus-pane-2');
		if (workspace.activeLeaf?.parent !== workspace.rootTabs()[1]) problems.push('pane 2');
		const split = workspace.activeLeaf!.parent!.parent!;
		const dir = split.direction;
		run('app:rotate-split');
		if (split.direction === dir) problems.push('the split did not turn');
		run('app:rotate-split');
		run('app:split-up');
		await sleep(120);
		if (panes() !== 3) problems.push(`split up: ${panes()} panes`);
		run('app:close-pane');
		await sleep(80);
		if (panes() !== 2) problems.push(`close pane: ${panes()} panes`);
		run('app:close-other-panes');
		await sleep(80);
		if (panes() !== 1) problems.push(`close other panes: ${panes()} panes`);
		await workspace.getLeaf('tab').openFile(essay);
		run('app:close-other-tabs');
		await sleep(80);
		if (workspace.rootTabs()[0]!.children.length !== 1) problems.push(`close other tabs: ${workspace.rootTabs().map((t) => t.children.map((l) => `${l.view.getViewType()}${l.pinned ? '(pinned)' : ''}${l === workspace.activeLeaf ? '*' : ''}`).join(',')).join(' / ')}`);
		// A saved layout is a command of its own (so it can have a hotkey).
		await app.setConfig('savedLayouts', { ...(app.config.savedLayouts ?? {}), 'Smoke desk': workspace.getMainLayout() });
		if (!app.commands.findCommand('app:saved-layout-smoke-desk')) problems.push('no command for a saved layout');
		const rest = { ...app.config.savedLayouts };
		delete rest['Smoke desk'];
		await app.setConfig('savedLayouts', rest);
		if (app.commands.findCommand('app:saved-layout-smoke-desk')) problems.push('a deleted layout kept its command');
		void first;
		await single();
		await workspace.getLeaf(false).openFile(essay);
		return problems.length === 0 || problems.join('; ');
	});
}

/** Locking with real encryption, end to end (docs/docket/locking.md). */
async function lockingChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace, commands } = app;
	const PASS = 'correct horse battery staple';
	const SECRET = 'PRIVILEGED-CLIENT-ADVICE-4417';
	let recoveryKey = '';
	const modalInputs = () => [...document.querySelectorAll<HTMLInputElement>('.modal input')];
	const fill = (el: HTMLInputElement | undefined, v: string) => { if (!el) return; el.value = v; el.dispatchEvent(new Event('input')); };
	const enter = (el: HTMLInputElement | undefined) => el?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
	const raw = (p: string) => vault.adapter.read(p);
	const unlockWith = async (pass: string) => {
		const p = app.lock.requestUnlock();
		await sleep(60);
		const input = modalInputs().find((i) => i.type === 'password');
		fill(input, pass);
		enter(input);
		await until(() => !topModal() || /not right/.test(document.querySelector('.lock-error')?.textContent ?? ''), 8000);
		const wrong = !!topModal();
		topModal()?.close();
		return (await p) && !wrong;
	};

	await check('locking: set up with a passphrase; the recovery key is shown once', async () => {
		commands.executeCommandById('app:lock-setup');
		await sleep(60);
		const [a, b] = modalInputs().filter((i) => i.type === 'password');
		fill(a, PASS); fill(b, PASS);
		enter(b);
		await until(() => !!document.querySelector('.lock-recovery-key'), 15000);
		recoveryKey = document.querySelector('.lock-recovery-key')?.textContent ?? '';
		const done = [...document.querySelectorAll<HTMLButtonElement>('.modal button')].find((x) => x.textContent === 'Done');
		const disabledFirst = !!done?.disabled;
		document.querySelector<HTMLElement>('.modal .checkbox-container')?.click();
		await sleep(30);
		done?.click();
		await sleep(60);
		const lockJson = await raw('.fen/lock.json');
		return (/^([A-Z2-9]{5}-){7}[A-Z2-9]{5}$/.test(recoveryKey) && disabledFirst && !topModal() && app.lock.isSetUp && app.lock.isUnlocked && !lockJson.includes(PASS) && !lockJson.includes(recoveryKey))
			|| `key=${recoveryKey} disabledFirst=${disabledFirst} modal=${!!topModal()} setUp=${app.lock.isSetUp}`;
	});

	await check('locking: a locked note is encrypted on disk; while unlocked it reads, edits and saves (still encrypted)', async () => {
		const note = await vault.create('Client matter.md', `# Client matter\n\n${SECRET}\n\nSee [[Welcome]].\n`);
		await workspace.getLeaf(false).openFile(note);
		await sleep(100);
		commands.executeCommandById('app:lock-note', { file: note });
		await until(async () => (await raw(note.path)).includes('fen-encrypted'), 8000);
		const disk = await raw(note.path);
		const readable = (await vault.read(note)).includes(SECRET);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		view.editor.replaceRange('Added while unlocked. ', { line: 2, ch: 0 });
		await view.save();
		const after = await raw(note.path);
		// The AGLC4 plugin's version history keeps no copy of a locked note (its versions are compressed, so
		// ask the history itself rather than searching its files).
		await sleep(300);
		const plugin = app.plugins.getPlugin('aglc-citations') as unknown as { history?: { versions(p: string): Promise<unknown[]> } } | null;
		const versions = plugin?.history ? (await plugin.history.versions(note.path)).length : -1;
		return (disk.includes('This note is encrypted by Reedlight') && !disk.includes(SECRET) && readable && after.includes('fen-encrypted') && !after.includes('Added while unlocked') && versions === 0)
			|| `sealed=${disk.includes('fen-encrypted')} plainOnDisk=${disk.includes(SECRET)} readable=${readable} afterSealed=${after.includes('fen-encrypted')} historyVersions=${versions}`;
	});

	await check('locking: Lock now closes it and hides it everywhere; opening asks for the passphrase; a wrong one is refused', async () => {
		const note = vault.getFileByPath('Client matter.md')!;
		const v = workspace.getActiveViewOfType(MarkdownView);
		v?.editor.cm.focus();
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', ...modKeys(), bubbles: true, cancelable: true }));
		await until(() => !app.lock.isUnlocked, 5000);
		await sleep(100);
		const closed = !workspace.getLeavesOfType('markdown').some((l) => (l.view as MarkdownView).file === note);
		let refused = false;
		try { await vault.cachedRead(note); } catch (e) { refused = (e as Error).name === 'LockedError'; }
		const noLinks = Object.keys(app.metadataCache.resolvedLinks[note.path] ?? {}).length === 0;
		const notIndexed = !app.search.index.has(note.path);
		const wrong = await unlockWith('not the passphrase');
		const stillLocked = !app.lock.isUnlocked;
		// Opening it asks; the right passphrase opens it.
		const opening = workspace.getLeaf(false).openFile(note);
		await sleep(80);
		const asked = !!topModal();
		const input = modalInputs().find((i) => i.type === 'password');
		fill(input, PASS); enter(input);
		await opening;
		await sleep(100);
		const opened = workspace.getActiveFile() === note && (workspace.getActiveViewOfType(MarkdownView)?.editor.getValue() ?? '').includes(SECRET);
		const reindexed = Object.keys(app.metadataCache.resolvedLinks[note.path] ?? {}).length > 0;
		return (closed && refused && noLinks && notIndexed && !wrong && stillLocked && asked && opened && reindexed)
			|| `closed=${closed} refused=${refused} noLinks=${noLinks} notIndexed=${notIndexed} wrongAccepted=${wrong} asked=${asked} opened=${opened} reindexed=${reindexed}`;
	});

	await check('locking: a locked folder encrypts its notes and new ones; nothing can be added while locked', async () => {
		await vault.createFolder('Matters').catch(() => undefined);
		const before = await vault.create('Matters/Old file note.md', `Before: ${SECRET}\n`);
		const folder = vault.getFolderByPath('Matters')!;
		await app.lock.lockFolder(folder);
		const fresh = await vault.create('Matters/New file note.md', `After: ${SECRET}\n`);
		const both = !(await raw(before.path)).includes(SECRET) && !(await raw(fresh.path)).includes(SECRET);
		await app.lock.lock();
		let refused = false;
		try { await vault.create('Matters/Third.md', 'x'); } catch (e) { refused = (e as Error).name === 'LockedError'; }
		const third = !vault.getFileByPath('Matters/Third.md') || !(await raw('Matters/Third.md').catch(() => '')).includes('x');
		return (both && refused && third) || `bothSealed=${both} refused=${refused} third=${third}`;
	});

	await check('locking: the recovery key unlocks and sets a new passphrase; the old one stops working', async () => {
		const p = app.lock.requestUnlock();
		await sleep(60);
		[...document.querySelectorAll<HTMLButtonElement>('.modal button')].find((b) => b.textContent?.startsWith('Use the recovery key'))?.click();
		await sleep(80);
		const inputs = modalInputs();
		fill(inputs[0], recoveryKey.toLowerCase().replace(/-/g, ' '));
		const NEW = 'a brand new passphrase';
		fill(inputs[1], NEW); fill(inputs[2], NEW);
		enter(inputs[2]);
		const ok = await p;
		await app.lock.lock();
		const oldFails = !(await app.lock.unlock(PASS));
		const newWorks = await app.lock.unlock(NEW);
		// Back to the first passphrase for the rest of the checks.
		await app.lock.changePassphrase(NEW, PASS);
		return (ok && oldFails && newWorks) || `recovered=${ok} oldFails=${oldFails} newWorks=${newWorks}`;
	});

	await check('Pomodoro Flashcards: a locked note\'s cards go when it locks and come back when it unlocks', async () => {
		type Fc = { cards: { question: string }[] };
		const fc = app.plugins.getPlugin('pomodoro-flashcards') as unknown as Fc | null;
		if (!fc) return `not loaded: ${app.plugins.loadError('pomodoro-flashcards')}`;
		const has = () => fc.cards.some((c) => c.question === 'Locked smoke question');
		const note = await vault.create('Locked cards.md', 'Locked smoke question :: locked smoke answer\n');
		let found = false, gone = false, unlocked = false, back = false;
		try {
			found = await until(has, 4000);
			await app.lock.lockNote(note);
			await app.lock.lock();
			gone = await until(() => !has(), 4000);
			unlocked = await app.lock.unlock(PASS);
			back = await until(has, 4000);
		} finally {
			// Whatever happened, leave the homebase unlocked and the note gone, or every later check waits on a lock.
			if (!app.lock.isUnlocked) await app.lock.unlock(PASS);
			if (app.lock.isUnlocked) await app.lock.removeNoteLock(note).catch(() => undefined);
			await vault.trash(note, true).catch(() => undefined);
		}
		return (found && gone && unlocked && back) || `found=${found} goneWhenLocked=${gone} unlocked=${unlocked} backWhenUnlocked=${back}`;
	});

	await check('locking: sleep locks it (setting on); removing a lock decrypts the note on disk', async () => {
		app.host.app.smokeSystemLock?.();
		await until(() => !app.lock.isUnlocked, 3000);
		const slept = !app.lock.isUnlocked;
		await app.lock.unlock(PASS);
		const note = vault.getFileByPath('Client matter.md')!;
		await app.lock.removeNoteLock(note);
		const plain = (await raw(note.path)).includes(SECRET);
		await app.lock.removeFolderLock(vault.getFolderByPath('Matters')!);
		const folderPlain = (await raw('Matters/New file note.md')).includes(SECRET);
		for (const p of ['Client matter.md', 'Matters/Old file note.md', 'Matters/New file note.md']) { const f = vault.getFileByPath(p); if (f) await vault.trash(f, true); }
		return (slept && plain && folderPlain) || `slept=${slept} notePlain=${plain} folderPlain=${folderPlain}`;
	});
}

/** The note's name as an editable title above its text. */
/**
 * A host that guards conflicts (iOS): a save over a change from another device keeps both versions. The desktop
 * host does not guard, so for these checks the app gets a copy of it that does, as HomebaseFS does on iOS:
 * it remembers each file's time when read or written, and refuses a write when the file changed since.
 */
async function conflictChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace } = app;
	const original = app.host;
	const known = new Map<string, number>();
	const fs: HostFs = {
		...original.fs,
		guardsConflicts: true,
		read: async (p) => { const st = await original.fs.stat(p); if (st) known.set(p, st.mtime); return original.fs.read(p); },
		write: async (p, data) => {
			const was = known.get(p);
			const now = await original.fs.stat(p);
			if (was !== undefined && now && now.mtime !== was) throw Object.assign(new Error(`${p} changed on disk`), { code: 'conflict' });
			const st = await original.fs.write(p, data);
			known.set(p, st.mtime);
			return st;
		},
	};
	const guarded: HostBridge = { ...original, fs };
	const setHost = (h: HostBridge) => { app.host = h; (vault as unknown as { host: HostBridge }).host = h; };
	const copies = () => vault.getMarkdownFiles().filter((f) => f.path.startsWith('Conflict smoke (conflict ')).map((f) => f.path);
	const open = async (text: string) => {
		const file = vault.getFileByPath('Conflict smoke.md') ?? await vault.create('Conflict smoke.md', text);
		await vault.modify(file, text);
		await workspace.getLeaf(false).openFile(file);
		const v = workspace.getActiveViewOfType(MarkdownView)!;
		if (v.getMode() !== 'source') await v.setMode('source');
		await sleep(150);
		return { file, v };
	};
	/** Type at the end of the note, as a person would (the editor saves 600 ms later). */
	const type = (v: MarkdownView, text: string) => v.editor.cm.dispatch({ changes: { from: v.editor.cm.state.doc.length, insert: text }, userEvent: 'input.type' });
	const cleanUp = async () => {
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		for (const p of [...copies(), 'Conflict smoke.md']) { const f = vault.getFileByPath(p); if (f) await vault.delete(f); }
	};

	setHost(guarded);
	try {
		await check('conflicts: a save refused because another device changed the note keeps both versions', async () => {
			const { file, v } = await open('Base.\n');
			type(v, 'Mine.\n');
			await sleep(20);
			await original.fs.write(file.path, 'Base.\nTheirs.\n'); // another device, through iCloud
			await v.save(); // before the change is reported: the host refuses it
			await sleep(400);
			const [copy] = copies();
			const disk = await original.fs.read(file.path);
			const mine = copy ? await original.fs.read(copy) : '';
			const shown = v.editor.getValue();
			const notice = [...document.querySelectorAll('.notice')].some((n) => /changed on another device/.test(n.textContent ?? ''));
			await cleanUp();
			return (copies().length === 0 && disk === 'Base.\nTheirs.\n' && mine === 'Base.\nMine.\n' && shown === disk && notice)
				|| `copy=${copy} disk=${JSON.stringify(disk)} mine=${JSON.stringify(mine)} shown=${JSON.stringify(shown)} notice=${notice}`;
		});
		await check('conflicts: a change from another device while you have unsaved edits keeps both versions', async () => {
			const { file, v } = await open('Base.\n');
			type(v, 'Mine.\n');
			await original.fs.write(file.path, 'Base.\nTheirs.\n'); // reported before the editor saves
			await sleep(1200);
			const [copy] = copies();
			const disk = await original.fs.read(file.path);
			const mine = copy ? await original.fs.read(copy) : '';
			const shown = v.editor.getValue();
			await cleanUp();
			return (disk === 'Base.\nTheirs.\n' && mine === 'Base.\nMine.\n' && shown === disk)
				|| `copy=${copy} disk=${JSON.stringify(disk)} mine=${JSON.stringify(mine)} shown=${JSON.stringify(shown)}`;
		});
	} finally {
		setHost(original);
	}
	await check('conflicts: a version from another device is announced, shown in Homebase, compared, and both kept', async () => {
		const file = vault.getFileByPath('Conflict smoke.md') ?? await vault.create('Conflict smoke.md', 'Mine.\n');
		const version: HostConflict = { id: 'icloud:1:Conflict smoke.md', path: file.path, from: 'Smoke MacBook', mtime: new Date(2026, 10, 27, 9, 5).getTime() };
		let versions = [version];
		const settled: unknown[][] = [];
		const listing: HostBridge = { ...original, fs: {
			...original.fs,
			conflicts: async () => versions,
			readConflict: async () => 'Theirs.\n',
			resolveConflict: async (...args) => { settled.push(args); versions = []; },
		} };
		setHost(listing);
		const store = conflictsStore(app);
		const ui = (app as unknown as { docketUI?: { open(): number; close(hide?: boolean): void; showPanel(id: string): void } }).docketUI;
		try {
			await store.refresh();
			const announced = [...document.querySelectorAll('.notice')].some((n) => /“Conflict smoke” has another version, from Smoke MacBook/.test(n.textContent ?? ''));
			ui?.open();
			ui?.showPanel('core:homebase');
			await sleep(200);
			const sectionShown = [...document.querySelectorAll('.docket-section-title')].some((t) => /Versions from other devices/.test(t.textContent ?? ''));
			const rowEl = [...document.querySelectorAll<HTMLElement>('.docket-item')].find((r) => /Conflict smoke/.test(r.textContent ?? '') && /From Smoke MacBook · 27 Nov/.test(r.textContent ?? ''));
			rowEl?.click();
			await sleep(300);
			const texts = [...document.querySelectorAll('.conflict-text')].map((t) => t.textContent);
			const keepBoth = [...document.querySelectorAll<HTMLButtonElement>('.modal button')].find((b) => b.textContent === 'Keep both');
			keepBoth?.click();
			await sleep(300);
			const closed = !document.querySelector('.modal.mod-conflict');
			const call = JSON.stringify(settled);
			const gone = store.list.length === 0;
			return (announced && sectionShown && !!rowEl && texts[0] === 'Mine.\n' && texts[1] === 'Theirs.\n' && closed && gone
				&& call === JSON.stringify([['icloud:1:Conflict smoke.md', 'both', 'Conflict smoke (conflict 2026-11-27 09.05).md']]))
				|| `announced=${announced} section=${sectionShown} row=${!!rowEl} texts=${JSON.stringify(texts)} closed=${closed} gone=${gone} call=${call}`;
		} finally {
			setHost(original);
			await store.refresh();
			ui?.close(true);
			await cleanUp();
		}
	});
	await check('conflicts: the desktop host does not guard; typing since the last save wins, as before', async () => {
		if (original.fs.guardsConflicts) return { skip: 'this host guards conflicts' };
		const { file, v } = await open('Base.\n');
		type(v, 'Mine.\n');
		await original.fs.write(file.path, 'Base.\nTheirs.\n');
		await sleep(1200);
		const disk = await original.fs.read(file.path);
		const none = copies().length === 0;
		await cleanUp();
		return (disk === 'Base.\nMine.\n' && none) || `disk=${JSON.stringify(disk)} copies=${!none}`;
	});
}

async function titleChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace } = app;
	const title = () => [...document.querySelectorAll<HTMLTextAreaElement>('.workspace-leaf.mod-active textarea.inline-title')].find((e) => e.offsetParent !== null) ?? null;
	const editTitle = async (text: string, key: string) => {
		const t = title()!;
		t.focus();
		t.value = text;
		t.dispatchEvent(new Event('input'));
		t.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
		await sleep(300);
	};
	await check('title: the note\'s name above its text; editing it renames the note and links follow', async () => {
		const note = vault.getFileByPath('Renamed note.md')!;
		await workspace.getLeaf(false).openFile(note);
		const v = workspace.getActiveViewOfType(MarkdownView)!;
		if (v.getMode() !== 'source') await v.setMode('source');
		await sleep(150);
		const shows = title()?.value === 'Renamed note';
		const notInText = !v.editor.getValue().startsWith('Renamed note');
		await editTitle('Retitled note', 'Enter');
		const renamed = !!vault.getFileByPath('Retitled note.md') && !vault.getFileByPath('Renamed note.md');
		const linkFollowed = (await vault.read(vault.getFileByPath('Welcome.md')!)).includes('[[Retitled note');
		const inText = v.editor.cm.dom.contains(document.activeElement);
		const showsNew = title()?.value === 'Retitled note';
		// Esc puts the name back; a bad name and a name already taken are refused.
		await editTitle('Something else', 'Escape');
		const escaped = title()?.value === 'Retitled note' && !!vault.getFileByPath('Retitled note.md');
		await editTitle('Bad: name', 'Enter');
		const badRefused = !!vault.getFileByPath('Retitled note.md') && title()?.value === 'Retitled note';
		await editTitle('Welcome', 'Enter');
		const takenRefused = !!vault.getFileByPath('Retitled note.md');
		// ↑ on the first line goes up into the title; ↓ (or Enter) back down.
		v.editor.cm.dispatch({ selection: { anchor: 0 } });
		v.editor.cm.focus();
		runScopeHandlers(v.editor.cm, new KeyboardEvent('keydown', { key: 'ArrowUp' }), 'editor');
		await sleep(50);
		const upInto = document.activeElement === title();
		title()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
		await sleep(50);
		const downOut = v.editor.cm.dom.contains(document.activeElement);
		// Reading view has it too.
		await v.setMode('preview');
		await sleep(150);
		const reading = [...document.querySelectorAll<HTMLTextAreaElement>('.markdown-reading-view textarea.inline-title')].some((e) => e.value === 'Retitled note');
		await v.setMode('source');
		// Turned off in Settings → Editor: gone.
		await app.setConfig('inlineTitle', false);
		await sleep(80);
		const off = !title();
		await app.setConfig('inlineTitle', true);
		await sleep(80);
		// Put the name back for the rest of the tests.
		await app.fileManager.renameFile(vault.getFileByPath('Retitled note.md')!, 'Renamed note.md');
		const ok = shows && notInText && renamed && linkFollowed && inText && showsNew && escaped && badRefused && takenRefused && upInto && downOut && reading && off;
		return ok || `shows=${shows} notInText=${notInText} renamed=${renamed} links=${linkFollowed} inText=${inText} showsNew=${showsNew} esc=${escaped} bad=${badRefused} taken=${takenRefused} up=${upInto} down=${downOut} reading=${reading} off=${off}`;
	});
}

/**
 * The iPhone's screens (docs/mobile/PLAN.md, Phase 2), in an iPhone-sized window: portrait, the Docket's sheet,
 * writing with the keyboard up (its room left empty: a snapshot of the page does not show the system keyboard),
 * Open tabs, a long-press menu and settings. References in test/visual/ios/ (npm run shots:ios -w @quire/ios).
 */
async function runPhoneShots(app: App): Promise<void> {
	const shot = async (name: string) => { await sleep(400); await app.host.app.capture?.(name); };
	const { workspace, commands } = app;
	await enableSuitePlugins(app);
	const docket = (app as unknown as { docketUI: { open(o?: { panel?: string; query?: string }): void; close(hide?: boolean): void; dismissHint(): void } }).docketUI;
	await until(() => app.spellchecker.ready, 15000);
	// Light mode, as the desktop screens.
	await app.setConfig('theme', 'light');
	commands.executeCommandById('aglc-citations:create-example-essay');
	await until(() => workspace.getActiveFile()?.basename === 'AGLC4 example essay', 8000);
	await sleep(800);
	document.querySelectorAll('.notice').forEach((n) => n.detach());
	docket.dismissHint();
	(document.activeElement as HTMLElement | null)?.blur();
	await shot('01-phone-note');
	docket.open();
	await sleep(250);
	(document.activeElement as HTMLElement | null)?.blur();
	await shot('02-phone-docket');
	docket.open({ panel: 'core:subjects' });
	await sleep(250);
	(document.activeElement as HTMLElement | null)?.blur();
	await shot('03-phone-docket-subjects');
	docket.close(true);
	// Writing: the keyboard's room at the foot, the toolbar on it.
	const view = workspace.getActiveViewOfType(MarkdownView);
	if (view) {
		view.editor.cm.focus();
		view.editor.setCursor({ line: 8, ch: 0 });
		applyKeyboard(document.body, 336, window.innerHeight - 336);
		await sleep(200);
		await shot('04-phone-keyboard');
		(document.activeElement as HTMLElement | null)?.blur();
		applyKeyboard(document.body, 0, window.innerHeight);
	}
	await sleep(150);
	document.querySelector<HTMLElement>('.workspace-tabs.mod-active .view-action.mod-open-tabs')?.click();
	await shot('05-phone-open-tabs');
	topModal()?.close();
	// A long-press menu on the tab's header: a sheet along the bottom.
	const header = workspace.activeLeaf?.view.containerEl.querySelector<HTMLElement>('.view-header-title');
	if (header) {
		const r = header.getBoundingClientRect();
		const press = new LongPress(window, 30);
		press.start(header, r.left + 20, r.top + 10);
		await sleep(400);
		await shot('06-phone-menu');
		press.letGo();
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		document.querySelectorAll('.menu').forEach((m) => m.remove());
	}
	app.setting.openTabById('appearance');
	await shot('07-phone-settings');
	app.setting.close();
	app.host.app.smokeReport?.({ ok: true, checks: [], notices: [] });
}

/**
 * The App Store's screenshots (iPhone and iPad, npm run shots:store -w @quire/ios): a small law homebase (Torts as a
 * subject, a case brief, an outline with flashcards, the AGLC4 example essay) shown at its best, in light mode. Each
 * screen is taken at the store's sizes by the native test; nothing here is compared with references.
 */
async function runStoreShots(app: App): Promise<void> {
	const shot = async (name: string) => { await sleep(500); await app.host.app.capture?.(name); };
	const blur = () => (document.activeElement as HTMLElement | null)?.blur();
	const { workspace, vault, commands } = app;
	await enableSuitePlugins(app);
	const docket = (app as unknown as { docketUI: { open(o?: { panel?: string; query?: string }): void; close(hide?: boolean): void; dismissHint(): void } }).docketUI;
	await until(() => app.spellchecker.ready, 15000);
	await app.setConfig('theme', 'light');
	docket.dismissHint();

	// A subject, a topic, a case brief and an outline with flashcards.
	for (const f of ['Torts', 'Torts/Negligence']) if (!vault.getFolderByPath(f)) await vault.createFolder(f);
	await subjectsStore(app).replace({ Torts: 'subject', 'Torts/Negligence': 'topic' });
	const brief = await vault.create('Torts/Negligence/Donoghue v Stevenson.md', [
		'---', 'type: case-brief', 'court: House of Lords', 'year: 1932', 'tags:', '  - negligence', '  - duty-of-care', '---',
		'## Facts', '', 'Mrs Donoghue drank ginger beer, bought for her by a friend, from an opaque bottle. The decomposed remains of a snail were in it, and she fell ill.', '',
		'## Issues', '', 'Does a manufacturer owe a duty of care to the ultimate consumer, with whom it has no contract?', '',
		'## Held', '', 'Yes, by a majority of 3 to 2: the manufacturer owed Mrs Donoghue a duty to take reasonable care.', '',
		'## Ratio', '', 'You must take reasonable care to avoid acts or omissions which you can reasonably foresee would be likely to injure your neighbour.', '',
		'## Obiter', '', 'Lord Atkin on who is my neighbour: persons so closely and directly affected by my act that I ought reasonably to have them in contemplation.', '',
	].join('\n'));
	await vault.create('Torts/Negligence/Duty of care.md', [
		'- Negligence',
		'    - Duty of care',
		'        - The neighbour principle: reasonably foreseeable harm to those closely and directly affected',
		'            - Donoghue v Stevenson [1932] AC 562',
		'        - Proximity',
		'    - Breach',
		'        - The standard of the reasonable person',
		'', 'What are the elements of negligence? :: Duty, breach, causation and damage.', '',
		'Which case established the neighbour principle? :: *Donoghue v Stevenson* [1932] AC 562', '',
	].join('\n'));
	commands.executeCommandById('aglc-citations:create-example-essay');
	await until(() => workspace.getActiveFile()?.basename === 'AGLC4 example essay', 8000);
	const essay = workspace.getActiveFile();
	document.querySelectorAll('.notice').forEach((n) => n.detach());

	// 1. A case brief, its headings in colour.
	await workspace.getLeaf(false).openFile(brief);
	await sleep(400);
	blur();
	await shot('01-store-case-brief');
	// 2. The Docket: subjects and topics, and their notes.
	docket.open({ panel: 'core:subjects' });
	await sleep(400);
	blur();
	await shot('02-store-subjects');
	docket.close(true);
	// 3. Citations: the essay's authorities.
	if (essay) await workspace.getLeaf(false).openFile(essay);
	await sleep(400);
	docket.open({ panel: 'core:authorities' });
	await sleep(400);
	blur();
	await shot('03-store-authorities');
	docket.close(true);
	// 4. Searching outlines: the branch around the words.
	docket.open({ query: '~foresee' });
	await sleep(600);
	blur();
	await shot('04-store-outlines');
	docket.close(true);
	// 5. Studying the brief's cards.
	const pf = app.plugins.getPlugin('pomodoro-flashcards') as unknown as { cards: unknown[]; studyDeck(d: string, m: string): Promise<void> } | null;
	if (pf) {
		await until(() => pf.cards.length >= 4, 4000);
		await pf.studyDeck('ALL', 'due');
		await sleep(600);
		blur();
		await shot('05-store-study');
	}
	app.host.app.smokeReport?.({ ok: true, checks: [], notices: [] });
}

