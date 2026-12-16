/**
 * Smoke test, run by `npm run smoke` (Electron offscreen, on a throwaway vault). Exercises the core app
 * and the AGLC4 plugin end to end, and checks that network access is refused. Not part of the normal
 * app flow: it only runs when the main process was started with --smoke.
 *
 * The checks are in smoke/, one file for each area, run in this order: later checks depend on what earlier ones
 * leave behind.
 */
import { type App, canShare, defaultDocketKey, formatHotkey, type HostBridge, MarkdownView, Menu, Platform, type TFile, topModal, type WorkspaceLeaf } from '@fen/api';
import { getCM, Vim } from '@replit/codemirror-vim';
import { EditorView } from '@codemirror/view';
import { type Check, type CheckResult, enableSuitePlugins, keyboardAway, modKeys, pressDocketKey, sameJSON, silentWav, sleep, startupTimes, SUITE_PLUGINS, tinyPdf, until, WIDE_ONLY } from './smoke/harness';
import { docketKeyProblem, setDocketKey } from './core';
import { createFromTemplate, createHomebase, loadTemplates, removeTemplate, saveTemplate } from './homebases';
import { allTemplates, fillTemplate, templateSlashItems } from './templates';
import { docketChecks } from './smoke/jetty';
import { tilingChecks } from './smoke/tiling';
import { lockingChecks } from './smoke/locking';
import { titleChecks } from './smoke/titles';
import { conflictChecks } from './smoke/conflicts';
import { TabsModal } from './compact';
import { applyKeyboard } from './layout-mode';
import { AFTER_LIFT, HOLD, holdOpensMenu, LongPress } from './long-press';
export { runBench } from './smoke/bench';
export { runShots } from './smoke/shots';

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
	await check('pond is the vault', () => app.pond === app.vault);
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
		const ok = document.body.hasClass('theme-light') && cssVar('--fen-bg') === '#fdf6e3';
		await app.setConfig('lightPalette', 'crisp-light');
		await app.setConfig('theme', 'dark');
		return ok || cssVar('--fen-bg');
	});
	await check('accent colour override', async () => {
		await app.setConfig('accentColor', '#ff8800');
		const ok = cssVar('--fen-blue') === '#ff8800' && cssVar('--interactive-accent') === '#ff8800';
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
		await vault.adapter.write(`${css.themesFolder}/${name}/theme.css`, 'body.theme-dark { --fen-bg: #010203; }');
		await css.load();
		await css.setTheme(name);
		const ok = cssVar('--fen-bg') === '#010203';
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
