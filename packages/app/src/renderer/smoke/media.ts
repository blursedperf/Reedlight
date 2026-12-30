/** Smoke checks: attachments and embeds: pictures, files, recordings and PDFs. */
import { type App, MarkdownView, Segments, Platform } from '@ragstone/api';
import { type CheckFn, silentWav, sleep, tinyPdf, until } from './harness';

/** Attachments and embeds: pictures, files, recordings and PDFs. */
export async function mediaChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace, commands } = app;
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
	await check('a note embedded in the editor shows as in reading view, with its footnotes; references show as numbers, and a footnote starts "1." until the cursor is on it', async () => {
		const part = await vault.create('Embedded part.md', '## Part\n\nText of the part.[^1]\n\n## Other\n\nNot shown.\n\n[^1]: Defined at the end.\n');
		const host = await vault.create('Embed smoke.md', 'First line.[^x]\n\n![[Embedded part#Part]]\n\nLast line.\n\n[^x]: Mine.\n');
		await workspace.getLeaf(false).openFile(host);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		// The cursor on the footnote's own line (the last line is empty).
		view.editor.setCursor({ line: view.editor.lastLine() - 1, ch: 0 });
		const problems: string[] = [];
		const embed = () => view.contentEl.querySelector<HTMLElement>('.cm-note-embed .markdown-embed-content');
		if (!(await until(() => !!embed()?.textContent?.includes('Text of the part.'), 3000))) problems.push(`no embed: ${view.contentEl.querySelector('.cm-note-embed')?.textContent ?? 'none'}`);
		if (embed()?.textContent?.includes('Not shown.')) problems.push('the embed shows more than its section');
		if (!embed()?.textContent?.includes('Defined at the end.')) problems.push('the section\'s footnote is missing');
		const ref = view.contentEl.querySelector('.cm-lp-footnote');
		if (ref?.textContent !== '1') problems.push(`the reference shows as ${ref?.textContent ?? 'written'}`);
		if (!view.contentEl.querySelector('.cm-line')?.textContent?.startsWith('First line.') || view.contentEl.querySelector('.cm-line')?.textContent?.includes('[^x]')) problems.push('the first line shows its reference as written');
		// The embed's reference is a bare number too, as in reading view.
		const embedRef = embed()?.querySelector('sup.footnote-ref');
		if (embedRef && embedRef.textContent !== '1') problems.push(`the embed's reference shows as ${embedRef.textContent}`);
		// The footnote's own text: "[^x]:" while the cursor is on it, "1." once it leaves.
		const lastLine = () => [...view.contentEl.querySelectorAll<HTMLElement>('.cm-line')].find((l) => l.textContent?.includes('Mine.'))?.textContent ?? '';
		if (!lastLine().startsWith('[^x]:')) problems.push(`with the cursor on it the footnote reads ${lastLine()}`);
		view.editor.setCursor({ line: 0, ch: 0 });
		if (!(await until(() => lastLine().startsWith('1.') && !lastLine().includes('[^x]'), 2000))) problems.push(`away from the cursor the footnote reads ${lastLine()}`);
		await vault.modify(part, '## Part\n\nChanged text.\n');
		if (!(await until(() => !!embed()?.textContent?.includes('Changed text.'), 3000))) problems.push('the embed did not follow its note');
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(host);
		await vault.delete(part);
		return problems.length === 0 || problems.join('; ');
	});
	await check('trove media load and seek; notes are never served', async () => {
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
		const note = await media(`ragstone://app/vault/${encodeURIComponent('Welcome.md')}`);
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
		// Ragstone's controls: the play button plays and pauses; the speed and time show.
		const player = first.closest<HTMLElement>('.ragstone-player');
		const playBtn = player?.querySelector<HTMLButtonElement>('.ragstone-player-play');
		if (!player || !playBtn) problems.push('no player controls');
		else {
			const speedText = () => player.querySelector('.ragstone-player-speed')?.textContent;
			const timeText = () => player.querySelector('.ragstone-player-time')?.textContent;
			await until(() => speedText() === '1.25×' && timeText() === '0:45', 1000);
			if (player.querySelector('.ragstone-player-speed')?.textContent !== '1.25×') problems.push(`speed shows ${player.querySelector('.ragstone-player-speed')?.textContent}`);
			if (player.querySelector('.ragstone-player-time')?.textContent !== '0:45') problems.push(`time shows ${player.querySelector('.ragstone-player-time')?.textContent}`);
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
		// Its toolbar is the shared one, on the header line under the tab: no title repeating the tab, no second row.
		const header = leaf.view.containerEl.querySelector('.view-header');
		const bar = header?.querySelector('.view-toolbar.pdf-toolbar');
		if (!bar || !header?.classList.contains('has-toolbar') || getComputedStyle(header.querySelector('.view-header-title')!).display !== 'none') problems.push('the PDF toolbar is not on the header line');
		if (view.contentEl.querySelector('.view-toolbar, .pdf-toolbar')) problems.push('the PDF has a second toolbar row');
		const unnamed = [...bar?.querySelectorAll('button') ?? []].filter((b) => !b.getAttribute('aria-label'));
		if (unnamed.length) problems.push(`${unnamed.length} toolbar buttons have no name`);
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
	await check('PDFs are read in a worker that cannot reach the notes or the network; no other worker starts', async () => {
		const problems: string[] = [];
		const ask = (url: string) => new Promise<unknown>((resolve) => {
			let w: Worker;
			try { w = new Worker(url, { type: 'module' }); } catch { resolve('refused'); return; }
			const end = (v: unknown) => { w.terminate(); resolve(v); };
			w.onmessage = (e) => end(e.data);
			w.onerror = () => end('refused');
			setTimeout(() => end('no answer'), 3000);
		});
		const other = await ask('/renderer.js');
		if (other !== 'refused') problems.push(`another worker: ${String(other)}`);
		// Desktop's test run serves a worker that tries to get out; on iPhone the policy sent with it is checked by AppFilesTests.
		if (!Platform.isMobileApp) {
			const pdf = await vault.createBinary('Probe.pdf', tinyPdf(['Private'], 1));
			const got = await ask('/pdf/worker.js?probe');
			if (!Array.isArray(got) || got.length) problems.push(`the worker reached: ${JSON.stringify(got)}`);
			await vault.delete(pdf);
		}
		return problems.length === 0 || problems.join('; ');
	});
	await check('damaged and hostile PDFs are refused in words, and a sound one opens after them', async () => {
		const problems: string[] = [];
		const text = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
		const sound = tinyPdf(['A sound page'], 1);
		// Its page tree holds itself; and one that says it has a thousand million pages.
		const pages = (kids: string, count: number) => text(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[${kids}]/Count ${count}>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF`);
		const bad: [string, ArrayBuffer][] = [['empty', new ArrayBuffer(0)], ['not a PDF', text('<html><script>alert(1)</script></html>')], ['a loop', pages('2 0 R', 1)], ['too many pages', pages('', 1_000_000_000)]];
		type PdfLike = { pdf: { pageCount: number } | null; contentEl: HTMLElement };
		for (const [name, data] of bad) {
			const file = await vault.createBinary('Hostile.pdf', data);
			const leaf = workspace.getLeaf('tab');
			await leaf.openFile(file);
			const view = leaf.view as unknown as PdfLike;
			if (!(await until(() => /could not read this PDF/.test(view.contentEl.textContent ?? ''), 5000))) problems.push(`${name}: ${view.pdf ? `opened with ${view.pdf.pageCount} pages` : view.contentEl.textContent}`);
			leaf.detach();
			await sleep(80);
			await vault.delete(file);
		}
		const file = await vault.createBinary('Sound.pdf', sound);
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(file);
		if (!(await until(() => (leaf.view as unknown as PdfLike).pdf?.pageCount === 1, 8000))) problems.push('a sound PDF did not open after them');
		leaf.detach();
		await sleep(80);
		await vault.delete(file);
		return problems.length === 0 || problems.join('; ');
	});
	await check('a PDF tab closed while it is still opening stays closed: the note keeps the keyboard and stays in view', async () => {
		const problems: string[] = [];
		const pdf = await vault.createBinary('Closed early.pdf', tinyPdf(['One'], 1));
		const note = await vault.create('Kept open.md', 'The note');
		const noteLeaf = workspace.getLeaf(false);
		await noteLeaf.openFile(note);
		const leaf = workspace.getLeaf('tab');
		const opened = leaf.openFile(pdf);
		leaf.detach();
		await opened;
		await sleep(80);
		if (workspace.activeLeaf === leaf) problems.push('the closed tab became the active one');
		if (!noteLeaf.containerEl.getBoundingClientRect().width) problems.push('the note is hidden');
		workspace.setActiveLeaf(noteLeaf);
		await vault.delete(note);
		await vault.delete(pdf);
		return problems.length === 0 || problems.join('; ');
	});
	await check('a hostile note and SVG picture run nothing, ask for nothing outside, and leave the app working', async () => {
		const problems: string[] = [];
		const w = window as unknown as { __hostile?: string };
		delete w.__hostile;
		const refused: string[] = [];
		const onRefused = (e: SecurityPolicyViolationEvent) => { refused.push(`${e.effectiveDirective} ${e.blockedURI}`); };
		document.addEventListener('securitypolicyviolation', onRefused);
		const run = (from: string) => `window.__hostile='${from}'`;
		const svg = await vault.create('Hostile.svg', `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="40" height="20" onload="top.__hostile='svg onload'"><script>top.__hostile='svg script'</script><image xlink:href="https://example.com/svg.png" width="9" height="9"/><foreignObject width="9" height="9"><iframe xmlns="http://www.w3.org/1999/xhtml" src="https://example.com/"></iframe></foreignObject><rect width="40" height="20"/></svg>`);
		const text = [
			'![[Hostile.svg]]', `<script>${run('script')}</script>`, `<img src="x" onerror="${run('onerror')}">`, `<svg onload="${run('inline svg')}"></svg>`,
			'<iframe src="https://example.com/"></iframe>', `[click](javascript:${run('link')})`, `[click](<java\tscript:${run('tab link')}>)`, `![[x" onerror="${run('embed')}]]`,
			`[[a" onclick="${run('wikilink')}|b]]`, `| a |\n|---|\n| <img src=x onerror=${run('table')}> |`, `==<img src=x onerror=${run('mark')}>==`, '![[Hostile note]]',
			`${'>'.repeat(3000)} deep`, '['.repeat(20_000), 'The end.',
			// Last: reading view leaves out what comes after a list this deep.
			`${'- '.repeat(3000)}deep`,
		].join('\n\n');
		const note = await vault.create('Hostile note.md', `---\ntitle: "<img src=x onerror=${run('property')}>"\n---\n\n${text}\n`);
		await workspace.getLeaf(false).openFile(note);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		if (!(await until(() => { const i = view.contentEl.querySelector<HTMLImageElement>('.cm-image-embed img'); return !!i && i.complete && i.naturalWidth === 40; }, 5000))) problems.push('the SVG is not shown as a picture');
		await view.setMode('preview');
		const reading = view.contentEl.querySelector<HTMLElement>('.markdown-reading-view')!;
		if (!(await until(() => !!reading.textContent?.includes('The end.'), 8000))) problems.push('the note is not shown in reading view');
		for (const el of view.contentEl.querySelectorAll('*')) {
			if (/^(script|iframe|object|embed|foreignobject)$/i.test(el.tagName)) problems.push(`<${el.tagName}> in the note`);
			for (const a of el.attributes) if (/^on/i.test(a.name) || (/^(href|src)$/i.test(a.name) && /^[\s\x00-\x20]*java\s*script:/i.test(a.value))) problems.push(`${a.name}="${a.value}" in the note`);
		}
		await sleep(200);
		if (w.__hostile) problems.push(`ran: ${w.__hostile}`);
		if (refused.length) problems.push(`asked for: ${refused.join(', ')}`);
		document.removeEventListener('securitypolicyviolation', onRefused);
		await view.setMode('source');
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		if (!view.editor.getValue()) problems.push('Welcome does not open after it');
		await vault.delete(note);
		await vault.delete(svg);
		return problems.length === 0 || problems.join('; ');
	});
	await check('segments: one choice of several; ← → and Home/End choose and move, one Tab stop on the chosen one', async () => {
		const host = document.body.createDiv();
		const chosen: string[] = [];
		const seg = new Segments(host, { label: 'View', value: 'week', options: [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }], onChange: (v) => { chosen.push(v); } });
		const button = (v: string) => host.querySelector<HTMLElement>(`.segment[data-value="${v}"]`)!;
		const key = (el: HTMLElement, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
		const stops = () => [...host.querySelectorAll<HTMLElement>('.segment')].filter((b) => b.tabIndex === 0).map((b) => b.dataset.value).join();
		const first = stops();
		key(button('week'), 'ArrowRight');
		const right = seg.value;
		const focused = document.activeElement === button('month');
		key(button('month'), 'ArrowRight');
		// The last is the last: → goes on from it to what is beside the control, not round to the first.
		const stayed = seg.value;
		key(button('day'), 'End');
		button('day').click();
		const checked = button('day').getAttribute('aria-checked');
		seg.setValue('week');
		const quiet = chosen.length;
		const last = stops();
		host.remove();
		return (first === 'week' && right === 'month' && focused && stayed === 'month' && checked === 'true' && chosen.join() === 'month,day' && quiet === 2 && last === 'week')
			|| `first=${first} right=${right} focused=${focused} stayed=${stayed} checked=${checked} chosen=${chosen.join()} quiet=${quiet} last=${last}`;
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
}
