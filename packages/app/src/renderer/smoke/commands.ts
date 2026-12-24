/** Smoke checks: vim mode, hotkeys, menu actions, completion, slash commands and Export to PDF. */
import { type App, canShare, defaultJettyKey, MarkdownView, Menu, Platform, topModal } from '@reedlight/api';
import { getCM, Vim } from '@replit/codemirror-vim';
import { type CheckFn, modKeys, silentWav, sleep, until } from './harness';

/** Vim mode, hotkeys, menu actions, completion, slash commands and Export to PDF. */
export async function commandChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace, commands } = app;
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
		const clash = cmds.conflicts(defaultJettyKey(Platform)).map((c) => c.id).includes('app:jetty');
		const saved = (await vault.adapter.read('.reedlight/hotkeys.json')).includes('app:toggle-live-preview');
		await cmds.setHotkeys('app:toggle-live-preview', null);
		const reset = !cmds.isCustomised('app:toggle-live-preview');
		app.setting.openTabById('hotkeys');
		await sleep(50);
		const rows = document.querySelectorAll('.hotkey-list .setting-item').length;
		app.setting.close();
		return (toggled && clash && saved && reset && rows > 30) || `ran=${toggled} clash=${clash} saved=${saved} reset=${reset} rows=${rows}`;
	});

	// The old sidebar commands open the Jetty where their feature now lives.
	await check('old sidebar commands open the Jetty', async () => {
		const ui = (app as unknown as { jettyUI?: { isOpen: boolean; close(hide?: boolean): void } }).jettyUI;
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
		// /property from the foot of a long note, with and without properties: the name field at the top, "/property" gone.
		const long = Array.from({ length: 300 }, (_, i) => `Line ${i}`).join('\n');
		for (const top of ['', '---\n---\n', '---\ncourse: Torts\n---\n']) {
			await reset(`${top}${long}\n`);
			cm.focus();
			cm.scrollDOM.scrollTop = cm.scrollDOM.scrollHeight;
			await sleep(100);
			await type('/property');
			await until(() => selected() === 'Add property', 2000);
			await key('Enter');
			const field = () => view.contentEl.querySelector<HTMLInputElement>('.metadata-property.is-new input');
			await until(() => !!field() && document.activeElement === field(), 2000);
			if (!field() || document.activeElement !== field()) problems.push(`/property opened no name field (${JSON.stringify(top)})`);
			if (view.editor.getValue() !== `${top || '---\n---\n'}${long}\n`) problems.push(`/property left ${JSON.stringify(view.editor.getValue().slice(-20))}`);
			field()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
			await sleep(60);
		}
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
		// At the foot of a long note, the whole menu is in what can be seen (an on-screen keyboard's top on a phone), so
		// its last item can be scrolled to.
		await reset('\n'.repeat(200));
		// The cursor in view at the foot, as typing leaves it.
		view.editor.scrollIntoView({ from: view.editor.getCursor(), to: view.editor.getCursor() });
		await sleep(100);
		await type('/');
		if (!(await until(() => items().length > 0, 2000))) problems.push('no menu after / at the foot of a long note');
		else {
			const box = document.querySelector<HTMLElement>('.suggestion-container')!.getBoundingClientRect();
			const vv = window.visualViewport;
			const top = vv?.offsetTop ?? 0, bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
			if (box.top < top || box.bottom > bottom) problems.push(`menu at ${Math.round(box.top)}–${Math.round(box.bottom)}, outside what is seen (${Math.round(top)}–${Math.round(bottom)})`);
			await key('Escape');
		}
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

	await check('Export to PDF: a note (with its picture) printed to a PDF beside it, from the menus; AGLC4 with its footnotes, its menus offering only its own', async () => {
		if (!app.host.app.printToPdf) return { skip: 'the host does not print to PDF' };
		const problems: string[] = [];
		// Two colours, 8×8: WebKit draws a one-colour picture as a filled box, not a picture.
		const canvas = document.createElement('canvas');
		canvas.width = canvas.height = 8;
		const g = canvas.getContext('2d')!;
		g.fillStyle = '#a00'; g.fillRect(0, 0, 8, 8); g.fillStyle = '#00a'; g.fillRect(0, 0, 4, 4);
		const pngBytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]!), (c) => c.charCodeAt(0));
		const png = await vault.createBinary('PDF smoke/dot.png', pngBytes.buffer);
		// AGLC4 is off for this note, so its menus offer Reedlight's own export.
		const note = await vault.create('PDF smoke/PDF smoke.md', '---\ncourse: Torts\naglc: false\n---\n\n# Duty of care\n\nSome **bold** text and a [[Welcome]] link.\n\n![[dot.png]]\n\n- [x] done\n- [ ] to do\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n');
		await until(() => app.metadataCache.getFileCache(note)?.frontmatter?.aglc === false, 3000);
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		// The menus offer it: the tab's, the editor's, the Jetty's note actions.
		const titles = () => [...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].map((i) => i.textContent ?? '');
		const r = leaf.tabHeaderEl.getBoundingClientRect();
		leaf.tabHeaderEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 }));
		if (!titles().includes('Export to PDF')) problems.push(`tab menu: ${titles().join('|')}`);
		if (titles().includes('Export to PDF with AGLC4 footnotes')) problems.push('AGLC4 exports offered in a note it is off for');
		document.querySelectorAll('.menu').forEach((m) => m.remove());
		const c = view.editor.cm.coordsAtPos(view.editor.cm.state.doc.length - 2);
		if (c) view.editor.cm.contentDOM.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.left, clientY: c.top + 2 }));
		if (!titles().includes('Export to PDF')) problems.push(`editor menu: ${titles().join('|')}`);
		// Exporting from the editor's menu writes "PDF smoke.pdf" beside the note.
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].find((i) => i.textContent === 'Export to PDF')?.click();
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
		// In an AGLC4 note, each menu has one PDF export: AGLC4's.
		const essay = await vault.create('PDF smoke/AGLC4 essay.md', '---\naglc: true\n---\n\nA sentence.[^1]\n\n[^1]: A footnote.\n');
		await until(() => app.metadataCache.getFileCache(essay)?.frontmatter?.aglc === true, 3000);
		await leaf.openFile(essay);
		const pdfs = () => titles().filter((t) => /PDF/.test(t));
		const er = leaf.tabHeaderEl.getBoundingClientRect();
		leaf.tabHeaderEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: er.left + 5, clientY: er.top + 5 }));
		if (pdfs().join('|') !== 'Export to PDF with AGLC4 footnotes') problems.push(`AGLC4 tab menu: ${pdfs().join('|')}`);
		document.querySelectorAll('.menu').forEach((m) => m.remove());
		const ev = leaf.view as MarkdownView;
		const ec = ev.editor.cm.coordsAtPos(ev.editor.cm.state.doc.line(5).from + 2);
		if (ec) ev.editor.cm.contentDOM.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ec.left, clientY: ec.top + 2 }));
		if (pdfs().join('|') !== 'Export to PDF with AGLC4 footnotes') problems.push(`AGLC4 editor menu: ${pdfs().join('|')}`);
		document.querySelectorAll('.menu').forEach((m) => m.remove());
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(essay);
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
}
