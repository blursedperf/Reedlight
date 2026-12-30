/** Smoke checks: the AGLC4 plugin. */
import { type App, MarkdownView, type TFile, topModal, type WorkspaceLeaf } from '@ragstone/api';
import { EditorView } from '@codemirror/view';
import { type CheckFn, sameSteps, sleep, until } from './harness';
import { allTemplates, fillTemplate, templateSlashItems } from '../templates';

/** The AGLC4 plugin. */
export async function aglc4Checks(app: App, check: CheckFn, notices: string[]): Promise<void> {
	const { vault, workspace, commands } = app;
	// The AGLC4 plugin.
	const id = 'aglc-citations';
	await check('AGLC4 plugin loaded', () => !!app.plugins.getPlugin(id) || `errors: ${app.plugins.loadError(id)}; manifests: ${Object.keys(app.plugins.manifests).join(', ')}`);
	await check('AGLC4: create example essay', async () => {
		commands.executeCommandById(`${id}:create-example-essay`);
		return until(() => workspace.getActiveFile()?.basename === 'AGLC4 example essay', 8000);
	});
	await check('AGLC4: headings are numbered in an assignment, and left bare in other notes', async () => {
		const essay = workspace.getActiveFile();
		// The note's own pane: the offscreen window has no focus events, so the active pane is not always the one meant.
		// The headings are at the top, as the editor draws only the lines on screen (the example essay's are lower down).
		const paneOf = (path: string) => workspace.getLeavesOfType('markdown').find((l) => (l.view as { file?: { path: string } | null }).file?.path === path)?.view.containerEl;
		const numbers = (path: string) => paneOf(path)?.querySelectorAll(':is(.aglc-heading-num, .bb-heading-num)').length ?? -1;
		const body = '## Schedule\n\nText.\n\n## Tasks\n\nMore text.\n';
		const assignment = await vault.create('Numbered headings.md', `---\naglc: true\n---\n${body}`);
		const plain = await vault.create('Plain headings.md', body);
		await workspace.getLeaf(false).openFile(assignment);
		await until(() => numbers(assignment.path) > 0, 8000);
		const inAssignment = numbers(assignment.path);
		await workspace.getLeaf(false).openFile(plain);
		await until(() => !!paneOf(plain.path)?.querySelector('.cm-line'), 3000);
		await sleep(300);
		const inPlain = numbers(plain.path);
		if (essay) await workspace.getLeaf(false).openFile(essay);
		await vault.delete(assignment);
		await vault.delete(plain);
		await sleep(100);
		return (inAssignment > 0 && inPlain === 0) || `numbers: ${inAssignment} in an assignment, ${inPlain} in a plain note`;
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
	await check('AGLC4: Insert blank footnote opens the footnote pane, with no list of kinds over it', async () => {
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const ed = view.editor;
		const line = ed.getValue().split('\n').findIndex((l) => /^[A-Z][^#\n]{40,}\.$/.test(l));
		if (line < 0) return 'no paragraph found';
		ed.setCursor({ line, ch: ed.getLine(line).length });
		const leavesBefore = workspace.getLeavesOfType('markdown').length;
		commands.executeCommandById(`${id}:insert-blank-footnote`);
		const ok = await until(() => workspace.getLeavesOfType('markdown').length === leavesBefore + 1, 5000);
		await sleep(150);
		const popup = !!document.querySelector('.modal-container, .suggestion-container');
		return (ok && !popup) || `markdown leaves: ${workspace.getLeavesOfType('markdown').length}; a popup: ${popup}`;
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
	await check('AGLC4: typing a footnote by hand brings up no hint and no list', async () => {
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const cm = view.editor.cm;
		const at = cm.state.doc.length;
		cm.dispatch({ changes: { from: at, insert: '\n\n[^99]: ' }, selection: { anchor: at + 9 } });
		for (const ch of '*Mabo v Queensland [No 2]* (1992) ') {
			const p = cm.state.selection.main.head;
			cm.dispatch({ changes: { from: p, insert: ch }, selection: { anchor: p + 1 }, userEvent: 'input.type' });
		}
		await sleep(150);
		const hint = !!cm.contentDOM.querySelector('.aglc-hint');
		const list = !!document.querySelector('.suggestion-container, .modal-container');
		const next = /next:/.test(document.querySelector('.status-bar')?.textContent ?? '');
		cm.dispatch({ changes: { from: at, to: cm.state.doc.length, insert: '' } });
		return (!hint && !list && !next) || `inline hint ${hint}, list ${list}, status "next:" ${next}`;
	});
	await check('Insert footnote opens the Cite plank on the kinds of source; Write it yourself adds an empty footnote', async () => {
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const before = (view.editor.getValue().match(/^\[\^\d+\]:/gm) ?? []).length;
		view.editor.focus();
		commands.executeCommandById('app:insert-footnote');
		await sleep(150);
		const tab = document.querySelector('.jetty-tab.is-active')?.textContent ?? '';
		const on = (document.activeElement as HTMLElement | null)?.textContent ?? '';
		const titles = [...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-item')].map((r) => r.textContent ?? '');
		const yourself = [...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-item')].find((r) => r.textContent?.includes('Write it yourself'));
		const old = titles.some((t) => /suggestions as you type/.test(t));
		yourself?.click();
		await sleep(400);
		const after = (workspace.getActiveViewOfType(MarkdownView)?.editor.getValue().match(/^\[\^\d+\]:/gm) ?? []).length;
		return (tab.includes('Cite') && on.includes('Case (reported)') && !!yourself && !old && after === before + 1)
			|| `tab ${tab}; keyboard on "${on}"; Write it yourself ${!!yourself}; old row ${old}; footnotes ${before} → ${after}`;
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
	await check('AGLC4: the pages and the note scroll together, whichever is scrolled by hand; scrolling by the app leads neither', async () => {
		const main = workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file?.basename === 'AGLC4 example essay');
		if (!main) return 'no essay open';
		const note = (main.view as MarkdownView).editor.cm.scrollDOM;
		const pages = document.querySelector<HTMLElement>('.aglc-pv-scroller')!;
		const wheel = (el: HTMLElement) => el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 10 }));
		const problems: string[] = [];
		note.scrollTop = 0;
		pages.scrollTop = 0;
		await sleep(400);
		note.scrollTop = 500;
		await sleep(150);
		if (pages.scrollTop !== 0) problems.push(`the pages moved to ${pages.scrollTop} without a hand on the note`);
		wheel(note);
		note.scrollTop = 700;
		// How far depends on how the computer's fonts wrap the lines (96 on Windows); below, it goes back 40.
		if (!await until(() => pages.scrollTop > 40, 1000)) problems.push(`the pages stayed at ${pages.scrollTop}`);
		const first = pages.scrollTop;
		await sleep(400);
		if (Math.abs(note.scrollTop - 700) > 1) problems.push(`the note was moved back to ${note.scrollTop}`);
		// Back the other way: the same place in the pages is the same place in the note.
		note.scrollTop = 0;
		await sleep(100);
		pages.scrollTop = first - 40;
		await sleep(400);
		if (note.scrollTop !== 0) problems.push('the note moved without a hand on the pages');
		wheel(pages);
		pages.scrollTop = first;
		if (!await until(() => Math.abs(note.scrollTop - 700) < 60, 1000)) problems.push(`the note is at ${note.scrollTop}, not about 700`);
		await sleep(300);
		wheel(pages);
		pages.scrollTop = 0;
		if (!await until(() => note.scrollTop === 0, 1000)) problems.push(`at the top of the pages the note is at ${note.scrollTop}`);
		await sleep(300);
		return problems.length === 0 || problems.join('; ');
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
			root.querySelector<HTMLElement>('.aglc-hist-toolbar button[aria-label="Save now"]')?.click();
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
	await check('AGLC4: the page preview and Word export show embeds: a picture, and an embedded section with its footnote', async () => {
		const problems: string[] = [];
		const canvas = document.createElement('canvas');
		canvas.width = 40; canvas.height = 20;
		const g = canvas.getContext('2d')!;
		g.fillStyle = '#a00'; g.fillRect(0, 0, 40, 20); g.fillStyle = '#00a'; g.fillRect(0, 0, 20, 10);
		const png = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]!), (c) => c.charCodeAt(0));
		const pic = await vault.createBinary('Embeds smoke/diagram.png', png.buffer);
		const part = await vault.create('Embeds smoke/Facts.md', '---\ncourse: Torts\n---\n\n# Facts\n\nThe embedded facts.[^1]\n\n# Other\n\nNot embedded.\n\n[^1]: An embedded footnote.\n');
		const essay = await vault.create('Embeds smoke/Embeds essay.md', '---\naglc: true\n---\n\nThe essay.[^1]\n\n![[diagram.png]]\n\n![[Facts#Facts]]\n\n[^1]: The essay\'s footnote.\n');
		await until(() => !!app.metadataCache.getFileCache(essay)?.frontmatter, 3000);
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(essay);
		workspace.setActiveLeaf(leaf, { focus: true });
		const opened = workspace.getLeavesOfType('aglc4-page-preview').length === 0;
		if (opened) commands.executeCommandById(`${id}:page-preview`);
		const pages = () => [...document.querySelectorAll<HTMLElement>('.aglc-pv-page')];
		const text = () => pages().map((p) => p.textContent ?? '').join(' ');
		if (!(await until(() => text().includes('The embedded facts.') && pages().some((p) => !!p.querySelector('img')), 10000))) problems.push(`preview: ${text().slice(0, 200)}`);
		if (text().includes('Not embedded.')) problems.push('the preview shows more than the section');
		if (!text().includes('An embedded footnote.')) problems.push('the embedded footnote is missing');
		if (!/2 footnotes/.test(document.querySelector('.aglc-pv-info')?.textContent ?? '')) problems.push(`info: ${document.querySelector('.aglc-pv-info')?.textContent}`);
		commands.executeCommandById(`${id}:export-docx`);
		const docxPath = 'Embeds smoke/Embeds essay.docx';
		if (!(await until(() => !!vault.getFileByPath(docxPath), 15000))) problems.push('no Word file');
		else {
			const bytes = new Uint8Array(await vault.readBinary(vault.getFileByPath(docxPath)!));
			const names = new TextDecoder('latin1').decode(bytes);
			if (!/word\/media\//.test(names)) problems.push('no picture in the Word file');
		}
		if (opened) for (const l of workspace.getLeavesOfType('aglc4-page-preview')) l.detach();
		leaf.detach();
		await sleep(80);
		for (const p of [docxPath]) { const f = vault.getFileByPath(p); if (f) await vault.delete(f); }
		await vault.delete(essay);
		await vault.delete(part);
		await vault.delete(pic);
		return problems.length === 0 || problems.join('; ');
	});
	await check('AGLC4: settings page renders', async () => {
		app.setting.openTabById(id);
		const ok = await until(() => document.querySelectorAll('.modal.mod-settings .setting-item').length > 20, 2000);
		app.setting.close();
		return ok;
	});

	// The three checks below record what the plugin does, step by step, as it is now (SPLIT_PLAN.md, step 0).
	const run = async (command: string, ms = 200) => { commands.executeCommandById(`${id}:${command}`); await sleep(ms); };
	const lastNotice = () => notices[notices.length - 1] ?? '';
	const closeModals = async () => { for (let i = 0; i < 3 && topModal(); i++) { topModal()!.close(); await sleep(50); } };

	await check('AGLC4: the footnote pane round trip: a footnote opened from the note or the preview, back to its reference, and closed', async () => {
		const seen: string[] = [];
		const text = '---\naglc: true\n---\nFirst claim.[^1] Second claim.[^2]\n\n[^1]: Mabo v Queensland (No 2) (1992) 175 CLR 1.\n[^2]: Ibid 15.\n';
		const note = await vault.create('AGLC4 round trip.md', text);
		const main = workspace.getLeaf('tab');
		await main.openFile(note);
		workspace.setActiveLeaf(main, { focus: true });
		await sleep(300);
		const ofNote = () => workspace.getLeavesOfType('markdown').filter((l) => (l.view as MarkdownView).file === note);
		const where = () => {
			const l = workspace.activeLeaf;
			if (!l || !(l.view instanceof MarkdownView)) return `active ${l?.view.getViewType() ?? 'none'}`;
			const ed = l.view.editor;
			const at = ed.posToOffset(ed.getCursor());
			return `${l === main ? 'main' : ofNote().includes(l) ? 'pane' : 'other'} at ${at} "${ed.getValue().slice(at, at + 8)}", ${ofNote().length} panes`;
		};
		const ed = (main.view as MarkdownView).editor;
		try {
			ed.setCursor(ed.offsetToPos(text.indexOf('[^2]') + 2));
			await run('jump-footnote');
			await until(() => ofNote().length === 2, 3000);
			await sleep(150);
			seen.push(`jump from a reference: ${where()}`);
			await run('return-from-footnote', 250);
			seen.push(`back to the reference: ${where()}`);
			await run('close-footnote-pane', 250);
			await until(() => ofNote().length === 1, 3000);
			seen.push(`pane closed: ${where()}`);
			// From the page preview: a click on a footnote opens it in the pane.
			workspace.setActiveLeaf(main, { focus: true });
			await run('page-preview', 300);
			await until(() => !!document.querySelector('.aglc-pv-clip[data-note="1"]'), 5000);
			document.querySelector<HTMLElement>('.aglc-pv-clip[data-note="1"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
			await until(() => ofNote().length === 2, 3000);
			await sleep(200);
			seen.push(`a footnote clicked in the preview: ${where()}`);
			await run('close-footnote-pane', 250);
			await until(() => ofNote().length === 1, 3000);
			for (const l of workspace.getLeavesOfType('aglc4-page-preview')) l.detach();
			await sleep(80);
			// In the note, from a footnote's text back up to its reference, and from before any reference.
			workspace.setActiveLeaf(main, { focus: true });
			ed.setCursor(ed.offsetToPos(text.indexOf('[^1]:') + 8));
			await run('jump-footnote');
			seen.push(`jump from a footnote's text: ${where()}`);
			ed.setCursor(ed.offsetToPos(text.indexOf('First')));
			await run('jump-footnote');
			seen.push(`jump before any reference: ${where()} / ${lastNotice()}`);
		} finally {
			for (const l of [...ofNote(), ...workspace.getLeavesOfType('aglc4-page-preview')]) l.detach();
			await sleep(80);
			await vault.delete(note);
		}
		return sameSteps(seen, [
			"jump from a reference: pane at 118 \"\n\", 2 panes",
			"back to the reference: main at 53 \"\n\n[^1]: \", 2 panes",
			"pane closed: main at 53 \"\n\n[^1]: \", 1 panes",
			"a footnote clicked in the preview: pane at 110 \"Ibid 15.\", 2 panes",
			"jump from a footnote's text: main at 35 \" Second \", 1 panes",
			"jump before any reference: main at 19 \"First cl\", 1 panes / No footnote here.",
		]);
	});

	await check('AGLC4: Tidy footnotes, Insert bibliography, turning AGLC4 off and on, a named version, and an export that would replace a changed file', async () => {
		const seen: string[] = [];
		const note = await vault.create('AGLC4 commands.md', '---\naglc: true\n---\nA claim.[^b] Another.^[Inline note.]\n\n[^b]: Mabo v Queensland (No 2) (1992) 175 CLR 1.\n\nMore text.\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		workspace.setActiveLeaf(leaf, { focus: true });
		await sleep(300);
		const ed = (leaf.view as MarkdownView).editor;
		const plugin = app.plugins.getPlugin(id) as unknown as { history: { versions(p: string): Promise<{ name?: string }[]> } };
		const htmlPath = 'AGLC4 commands.html';
		try {
			await run('tidy-footnotes', 300);
			seen.push(`tidied: ${JSON.stringify(ed.getValue())}`);
			await run('insert-bibliography', 300);
			seen.push(`bibliography: ${JSON.stringify(ed.getValue().split('More text.')[1] ?? '')}`);
			await run('turn-off-for-note', 300);
			seen.push(`off: ${JSON.stringify((await vault.read(note)).split('---')[1])}`);
			await run('turn-on-for-note', 300);
			seen.push(`on: ${JSON.stringify((await vault.read(note)).split('---')[1])}`);
			await run('save-named-version', 150);
			const name = document.querySelector<HTMLInputElement>('.modal input[type="text"], .modal input:not([type])');
			if (name) {
				name.value = 'Smoke draft';
				name.dispatchEvent(new Event('input', { bubbles: true }));
				name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			}
			await until(async () => (await plugin.history.versions(note.path)).some((v) => v.name === 'Smoke draft'), 3000);
			seen.push(`named version: ${(await plugin.history.versions(note.path)).some((v) => v.name === 'Smoke draft')}`);
			await closeModals();
			await run('export-html');
			await until(() => !!vault.getFileByPath(htmlPath), 8000);
			await vault.modify(vault.getFileByPath(htmlPath)!, '<p>Changed in another program</p>');
			await sleep(100);
			await run('export-html', 400);
			const modal = topModal();
			seen.push(`export over a changed file asks: ${modal?.containerEl.querySelector('.modal-title')?.textContent} / ${[...(modal?.containerEl.querySelectorAll('button') ?? [])].map((b) => b.textContent).filter(Boolean).join('|')}`);
			[...(modal?.containerEl.querySelectorAll<HTMLElement>('button') ?? [])].find((b) => b.textContent === 'Save as a new file')?.click();
			await until(() => !!vault.getFileByPath('AGLC4 commands 2.html'), 8000);
			seen.push(`saved as: ${vault.getFiles().filter((f) => f.path.startsWith('AGLC4 commands') && f.extension === 'html').map((f) => f.path).sort().join('|')} / changed file kept: ${(await vault.read(vault.getFileByPath(htmlPath)!)).includes('another program')}`);
		} finally {
			await closeModals();
			leaf.detach();
			await sleep(80);
			for (const p of [htmlPath, 'AGLC4 commands 2.html', note.path]) { const f = vault.getFileByPath(p); if (f) await vault.delete(f); }
		}
		return sameSteps(seen, [
			"tidied: \"---\\naglc: true\\n---\\nA claim.[^1] Another.^[Inline note.]\\n\\nMore text.\\n\\n[^1]: Mabo v Queensland (No 2) (1992) 175 CLR 1.\\n\"",
			"bibliography: \"\\n\\n[^1]: Mabo v Queensland (No 2) (1992) 175 CLR 1.\\n\\n# Bibliography\\n\\n## A Cases\\n\\nMabo v Queensland (No 2) (1992) 175 CLR 1\\n\"",
			"off: \"\\naglc: false\\n\"",
			"on: \"\\naglc: true\\n\"",
			"named version: true",
			"export over a changed file asks: AGLC4 commands.html already exists / Cancel|Save as a new file|Replace it",
			"saved as: AGLC4 commands 2.html|AGLC4 commands.html / changed file kept: true",
		]);
	});

	await check('AGLC4: version history restores a version into the open note, and brings back a deleted note', async () => {
		const seen: string[] = [];
		const path = 'AGLC4 restore.md';
		const note = await vault.create(path, '---\naglc: true\n---\nVersion one.\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		workspace.setActiveLeaf(leaf, { focus: true });
		await sleep(250);
		const ed = (leaf.view as MarkdownView).editor;
		try {
			await run('show-version-history', 100);
			await until(() => !!workspace.getLeavesOfType('aglc4-version-history')[0]?.view.containerEl.querySelector('.aglc-hist-list'), 3000);
			const root = workspace.getLeavesOfType('aglc4-version-history')[0]!.view.containerEl;
			const rows = () => [...root.querySelectorAll<HTMLElement>('.aglc-hist-row[data-version]')];
			const save = async () => { const n = rows().length; root.querySelector<HTMLElement>('.aglc-hist-toolbar button[aria-label="Save now"]')?.click(); await until(() => rows().length > n, 4000); };
			await save();
			ed.setValue('---\naglc: true\n---\nVersion two.\n');
			await sleep(100);
			await save();
			seen.push(`versions: ${rows().length}`);
			rows()[rows().length - 1]!.click();
			await until(() => [...root.querySelectorAll('button')].some((b) => b.textContent === 'Restore this version'), 3000);
			[...root.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === 'Restore this version')?.click();
			await until(() => ed.getValue().includes('Version one.'), 3000);
			await sleep(200);
			seen.push(`restored: ${JSON.stringify(ed.getValue())} / versions now ${rows().length}`);
			// Deleted, then brought back from the history.
			for (const l of workspace.getLeavesOfType('aglc4-version-history')) l.detach();
			leaf.detach();
			await sleep(100);
			await vault.delete(note);
			await sleep(200);
			await run('restore-deleted-note', 400);
			await until(() => !!document.querySelector('.modal .suggestion-item'), 3000);
			const items = [...document.querySelectorAll<HTMLElement>('.modal .suggestion-item')];
			seen.push(`deleted notes offered: ${items.some((i) => i.textContent?.includes(path))}`);
			items.find((i) => i.textContent?.includes(path))?.click();
			await until(() => !!vault.getFileByPath(path), 3000);
			await sleep(200);
			const back = vault.getFileByPath(path);
			seen.push(`brought back: ${back ? JSON.stringify(await vault.read(back)) : 'no'} / open: ${workspace.getActiveFile()?.path}`);
		} finally {
			await closeModals();
			for (const l of workspace.getLeavesOfType('aglc4-version-history')) l.detach();
			for (const l of workspace.getLeavesOfType('markdown')) if ((l.view as MarkdownView).file?.path === path) l.detach();
			await sleep(80);
			const f = vault.getFileByPath(path);
			if (f) await vault.delete(f);
		}
		return sameSteps(seen, [
			"versions: 2",
			"restored: \"---\\naglc: true\\n---\\nVersion one.\\n\" / versions now 2",
			"deleted notes offered: true",
			"brought back: \"---\\naglc: true\\n---\\nVersion one.\\n\" / open: AGLC4 restore.md",
		]);
	});
}
