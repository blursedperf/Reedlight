/**
 * Smoke checks: the Jetty's planks, from the keyboard (docs/jetty/PLAN.md, Phase 4).
 */
import { type App, MarkdownView, Menu, Platform, topModal, type WorkspaceLeaf } from '@ragstone/api';
import { type CheckFn, isCompact, press, pressPlankKey, pressJettyKey, sleep, splitCells, until } from './harness';
import { genericPlanks } from '../jetty/planks-model';
import { openFileIn } from '../jetty/providers';
import { focusRow, jettyKit, type JettyUI, rowName, rowsText, titles, type } from './jetty-kit';

/** The planks (Phase 4 of docs/jetty/PLAN.md): authorities, outline, cite, trove files, custom planks, drag and drop, and the fixes that followed. */
export async function plankChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace, commands } = app;
	const { ui, focusEditorOrBody } = jettyKit(app);
	// ---- Phase 4: the planks ------------------------------------------------------------------------
	const essayFile = vault.getFileByPath('AGLC4 example essay.md');
	const openEssay = async () => { if (essayFile) await workspace.getLeaf(false).openFile(essayFile); await sleep(150); const v = workspace.getActiveViewOfType(MarkdownView)!; if (v.getMode() !== 'source') await v.setMode('source'); return v.editor.cm; };

	await check('authorities: cases and legislation in the essay, Enter goes to the next place', async () => {
		const ed = await openEssay();
		ed.dispatch({ selection: { anchor: 0 } });
		ed.focus();
		pressJettyKey();
		pressPlankKey(2);
		await sleep(150);
		const groups = [...document.querySelectorAll('.jetty-plank .jetty-section-title')].map((e) => e.firstChild?.textContent);
		const r = focusRow(rowsText().find((t) => t.startsWith('Mabo v Queensland')) ?? '');
		const chips = document.querySelectorAll('.jetty-plank .jetty-chip').length;
		press('Enter');
		await sleep(50);
		const sel = ed.state.sliceDoc(ed.state.selection.main.from, ed.state.selection.main.to);
		return (groups.includes('Cases') && groups.includes('Legislation') && !!r && chips > 1 && sel.startsWith('Mabo')) || `groups=${groups.join('|')} row=${!!r} chips=${chips} sel=${sel}`;
	});

	await check('authorities: → lists every note citing it; "@" searches them', async () => {
		await openEssay();
		pressJettyKey();
		pressPlankKey(2);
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
		pressJettyKey();
		pressPlankKey(3);
		await sleep(100);
		const fields = rowsText().slice(0, 5).join('|');
		focusRow('Facts');
		const facts = [...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-outline-item')].find((x) => x.textContent?.includes('Facts'))!;
		facts.focus();
		facts.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
		await sleep(100);
		const moved = /## Held[\s\S]*## Facts/.test(ed.state.doc.toString());
		const again = [...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-outline-item')].find((x) => x.textContent?.includes('Facts'))!;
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
			pressJettyKey();
			pressPlankKey(3);
			await sleep(100);
			const item = [...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-outline-item')].find((x) => x.textContent?.trim() === name);
			if (!item) { problems.push(`no ${name} in the Outline plank`); ui()?.close(true); continue; }
			item.click();
			await sleep(120);
			if (app.jettyOpen) ui()?.close(true);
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
			pressJettyKey();
			pressPlankKey(4);
			await sleep(80);
			focusRow('Case (reported)');
			press('Enter');
			await sleep(80);
			const set = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement>(`.jetty-form [name="${name}"]`)!; i.value = v; i.dispatchEvent(new Event('input')); };
			set('name', 'Example v Commonwealth'); set('year', '1999'); set('volume', '200'); set('report', 'CLR'); set('page', '10'); set('pinpoint', '15');
			const preview = document.querySelector('.jetty-preview-text')?.textContent ?? '';
			document.querySelector<HTMLInputElement>('.jetty-form [name="pinpoint"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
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
		pressJettyKey();
		pressPlankKey(4);
		await sleep(80);
		const kinds = [...document.querySelectorAll('.jetty-plank .jetty-item')].map((r) => r.textContent ?? '');
		const listed = ['Government report', 'Productivity Commission report', 'Law reform commission', 'Web page', 'Treaty'].every((k) => kinds.some((t) => t.includes(k)));
		press('Escape'); press('Escape');
		const file = await vault.create('Treaty cite.md', 'Children have rights.\n');
		await workspace.getLeaf(false).openFile(file);
		await sleep(150);
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const fill = async (pin: string, at: () => number) => {
			ed.dispatch({ selection: { anchor: at() } });
			ed.focus();
			pressJettyKey();
			pressPlankKey(4);
			await sleep(80);
			focusRow('Treaty');
			press('Enter');
			await sleep(80);
			const set = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement>(`.jetty-form [name="${name}"]`); if (i) { i.value = v; i.dispatchEvent(new Event('input')); } };
			set('title', 'Convention on Example Rights'); set('opened', '1 January 1990'); set('series', '1999 UNTS 1'); set('force', '1 July 1991'); set('pinpoint', pin);
			const preview = document.querySelector('.jetty-preview-text')?.textContent ?? '';
			document.querySelector<HTMLInputElement>('.jetty-form [name="pinpoint"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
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
		pressJettyKey();
		pressPlankKey(4);
		await sleep(80);
		focusRow('Legislation');
		press('Enter');
		await sleep(80);
		const set = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement | HTMLSelectElement>(`.jetty-form [name="${name}"]`); if (i) { i.value = v; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); } };
		set('title', 'Example Act'); set('year', '2001'); set('jurisdiction', 'Cth');
		const copy = [...document.querySelectorAll<HTMLButtonElement>('.jetty-form-actions button')].find((b) => b.textContent === 'Copy');
		if (!copy) problems.push('no Copy button');
		copy?.click();
		await sleep(150);
		(app as unknown as { jettyUI: JettyUI }).jettyUI.close(true);
		await sleep(50);
		if (ed.state.doc.toString() !== before) problems.push('Copy changed the note');
		if ((await app.host.clipboard.readText()) !== 'Example Act 2001 (Cth).') problems.push(`copied: ${await app.host.clipboard.readText()}`);
		await until(async () => (await vault.read(list)).includes('Example Act'), 2000);
		if (!/## Legislation\n\n- \*Example Act 2001\* \(Cth\)\n\n## Treaties/.test(await vault.read(list))) problems.push(`legislation: ${JSON.stringify(await vault.read(list))}`);
		await vault.delete(list);
		return problems.length === 0 || problems.join('; ');
	});

	await check('trove: files only (pinned, recent, every file); its name opens the trove menu; folders lock from Files', async () => {
		const problems: string[] = [];
		pressJettyKey();
		pressPlankKey(1);
		await sleep(120);
		const sections = [...document.querySelectorAll('.jetty-plank .jetty-section-title')].map((e) => e.firstChild?.textContent ?? '');
		for (const gone of ['Lock', 'This trove']) if (sections.includes(gone)) problems.push(`a "${gone}" section is still there`);
		if (!sections.includes('Files')) problems.push(`sections: ${sections.join(' | ')}`);
		// Recent is folded: one row that shows its notes on Enter and hides them on Enter again.
		const recent = document.querySelector<HTMLElement>('.jetty-plank .jetty-fold');
		if (!recent || !/^Recent/.test(recent.textContent ?? '')) problems.push(`no Recent row: ${rowsText().slice(0, 6).join(' | ')}`);
		else {
			const notesShown = () => recent.nextElementSibling?.matches('.jetty-section[aria-label="Recent"]') ?? false;
			if (recent.getAttribute('aria-expanded') !== 'false' || notesShown()) problems.push('Recent is open before it is asked for');
			recent.focus(); press('Enter'); await sleep(120);
			const open = document.querySelector<HTMLElement>('.jetty-plank .jetty-fold');
			if (open?.getAttribute('aria-expanded') !== 'true' || !open.nextElementSibling?.querySelector('.jetty-item')) problems.push('Enter on Recent did not show its notes');
			if (document.activeElement !== open) problems.push('the keyboard left the Recent row');
			open?.focus(); press('Enter'); await sleep(120);
			if (document.querySelector('.jetty-plank .jetty-fold')?.getAttribute('aria-expanded') !== 'false') problems.push('Enter again did not fold Recent');
		}
		// The trove's name says it opens a menu.
		const hint = document.querySelector('.jetty-plank .jetty-trove-name .jetty-trove-menu-hint');
		if (hint?.textContent !== 'Menu') problems.push(`the trove name shows no "Menu" (${hint?.textContent ?? 'none'})`);
		if (rowsText().some((t) => /^(Set up encryption|Switch trove|Settings)/.test(t))) problems.push('trove tools are still rows in the plank');
		// Everything, attachments and other files too.
		const files = rowsText();
		if (!files.includes('attachments') || !files.includes('Welcome') || !files.includes('Folder')) problems.push(`Files: ${files.slice(0, 12).join(' | ')}`);
		focusRow('attachments'); press('Enter'); await sleep(120);
		if (!rowsText().some((t) => t.endsWith('.pdf'))) problems.push('a PDF is not listed in Files');
		// The trove's name: Enter opens the trove menu.
		const head = document.querySelector<HTMLElement>('.jetty-plank .jetty-trove-name');
		if (!head) problems.push('no trove name at the top');
		else {
			head.focus();
			press('Enter');
			await sleep(100);
			const items = [...document.querySelectorAll('.menu .menu-item-title')].map((t) => t.textContent ?? '');
			for (const want of ['Switch trove…', 'New trove…', 'Open the trove folder', ...(isCompact() ? [] : ['Arrange planks…']), 'Settings']) if (!items.includes(want)) problems.push(`the trove menu has no "${want}" (${items.join(', ')})`);
			if (!items.some((t) => /^(Set up encryption…|Lock now|Unlock…)$/.test(t))) problems.push('the trove menu has nothing for locking');
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
			await sleep(30);
			document.querySelectorAll('.menu').forEach((m) => m.remove());
		}
		// A folder's actions in Files include locking it (once locking is set up).
		focusRow('Folder');
		press('ArrowRight');
		await sleep(60);
		if (app.lock.isSetUp && !titles().includes('Encrypt folder')) problems.push(`no Encrypt folder in a folder's actions: ${titles().join(' | ')}`);
		press('Escape'); press('Escape'); press('Escape');
		return problems.length === 0 || problems.join('; ');
	});
	await check('trove files: folders stay as left; a drop on a folder\'s list moves the file into it', async () => {
		const problems: string[] = [];
		await vault.createFolder('Drop A').catch(() => undefined);
		await vault.create('Drop A/Inside.md', '# Inside\n').catch(() => undefined);
		await vault.create('Dropped.md', '# Dropped\n').catch(() => undefined);
		// Opening a note does not open its folders in the tree.
		await app.workspace.getLeaf(false).openFile(vault.getFileByPath('Drop A/Inside.md')!);
		await sleep(80);
		pressJettyKey();
		pressPlankKey(1);
		await sleep(150);
		const folderRow = () => document.querySelector<HTMLElement>('.jetty-plank [data-path="Drop A"]');
		if (folderRow()?.getAttribute('aria-expanded') !== 'false') problems.push('a folder opened by itself to follow the open note');
		folderRow()?.focus(); press('Enter'); await sleep(120);
		const list = folderRow()?.nextElementSibling as HTMLElement | null;
		// The tree starts with the trove's folder; a folder looks like one, and its files hang off the middle of its icon.
		{
			const row = folderRow()!, file = list?.querySelector<HTMLElement>('[data-path="Drop A/Inside.md"]');
			const iconOf = (el: Element | null | undefined) => el?.querySelector<HTMLElement>('.jetty-option-icon');
			const top = document.querySelector('.jetty-plank .jetty-tree > .jetty-item');
			if (!top?.matches('.jetty-tree-root') || top.querySelector('.jetty-option-title')?.textContent !== vault.getName()) problems.push(`the tree starts with ${top?.textContent}`);
			if (iconOf(row)?.dataset.icon !== 'folder-open-solid') problems.push(`an open folder's icon: ${iconOf(row)?.dataset.icon}`);
			const own = (el: Element | null | undefined) => el?.querySelector<HTMLElement>('.jetty-branch.is-own');
			if (!own(row) || own(row)!.hasClass('is-leaf')) problems.push('a folder has no branch, or a dot on it');
			const line = own(file);
			if (!line?.matches('.is-leaf.is-last')) problems.push(`the last file's branch: ${line?.className}`);
			else {
				const icon = iconOf(row)!.getBoundingClientRect(), at = line.getBoundingClientRect(), r = file!.getBoundingClientRect();
				if (Math.abs(at.left - (icon.left + icon.width / 2)) > 1.5) problems.push(`its line is at ${at.left}, not the middle of the folder's icon`);
				if (Math.abs(at.top - r.top) > 0.6 || Math.abs(at.bottom - (r.top + r.height / 2)) > 1.1) problems.push(`its line goes from ${at.top} to ${at.bottom}, in a row from ${r.top} to ${r.bottom}`);
			}
		}
		if (!list?.matches('.jetty-tree-group')) problems.push('an open folder has no list of its own');
		else {
			// Drag Dropped.md over the list's file row (not the folder's row) and drop it there.
			const inside = list.querySelector<HTMLElement>('[data-path="Drop A/Inside.md"]')!;
			const dt = new DataTransfer();
			dt.setData('text/x-ragstone-path', 'Dropped.md');
			inside.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
			if (!list.hasClass('is-drop-target') || !folderRow()!.hasClass('is-drop-target')) problems.push('dragging over the folder\'s list does not highlight it and its folder');
			if (document.querySelector('.jetty-plank .jetty-section.is-drop-target')) problems.push('the whole Files list is highlighted too');
			inside.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
			await sleep(250);
			if (!vault.getFileByPath('Drop A/Dropped.md')) problems.push('the dropped note did not move into the folder');
			if (document.querySelector('.is-drop-target')) problems.push('a highlight stayed after the drop');
		}
		press('Escape'); press('Escape');
		await app.workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		const folder = vault.getAbstractFileByPath('Drop A');
		if (folder) await vault.delete(folder, true);
		const left = vault.getAbstractFileByPath('Dropped.md');
		if (left) await vault.delete(left);
		return problems.length === 0 || problems.join('; ');
	});
	await check('trove files: N and F make a note or folder where you are; hints beside the heading make them where the highlight is', async () => {
		const problems: string[] = [];
		pressJettyKey();
		pressPlankKey(1);
		await sleep(150);
		const hints = Array.from(document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-tree-hint'));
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
		if (!rowsText().includes('Sub') || document.querySelector<HTMLElement>('.jetty-plank [data-path="Folder/Sub"]')?.getAttribute('aria-expanded') !== 'true') problems.push(`Sub not shown opened: ${rowsText().slice(0, 14).join(' | ')}`);
		// The heading's folder hint, with Sub highlighted: a folder in Sub.
		focusRow('Sub');
		document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-tree-hint')[1]?.click();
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
		(app as unknown as { jettyUI?: { showPlank(id: string): void } }).jettyUI?.showPlank('core:trove');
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
	await check('custom planks: build one in the Jetty from commands, a file tree, a note list and a section; hide and reorder planks', async () => {
		const problems: string[] = [];
		const ui = (app as unknown as { jettyUI?: { close(hide?: boolean): void; showPlank(id: string): void } }).jettyUI!;
		const visible = () => titles().filter((t): t is string => !!t);
		/** Choose the list item called `title` (or starting with it), with the keys. */
		const pick = async (title: string) => {
			await until(() => visible().some((t) => t === title || t.startsWith(title)), 2000);
			// Rows by their titles; the presses count from the row selected now (after a redraw it may not be the
			// first yet on a slow machine), not from the top.
			const rows = [...document.querySelectorAll<HTMLElement>('.jetty-option')].filter((o) => o.querySelector('.jetty-option-title')?.textContent);
			const named = (o: HTMLElement) => o.querySelector('.jetty-option-title')!.textContent!;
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
		commands.executeCommandById('app:new-plank');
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
		const tabs = () => [...document.querySelectorAll<HTMLElement>('.jetty-tab')].map((t) => t.getAttribute('data-plank'));
		if (!tabs().includes('custom:my-week')) problems.push(`no tab: ${tabs().join(',')}`);
		const headings = [...document.querySelectorAll('.jetty-plank .jetty-section-title')].map((e) => e.firstChild?.textContent);
		for (const h of ['Commands', 'Folder', 'Recent notes', 'Outline']) if (!headings.includes(h)) problems.push(`no "${h}" heading: ${headings.join(' | ')}`);
		if (!rowsText().includes('Inside')) problems.push('the file tree does not show Folder\'s note');
		if (!rowsText().includes('Customise this plank…')) problems.push('no way to customise it');
		const saved = await vault.adapter.read('.ragstone/planks.json').catch(() => '');
		if (!saved.includes('"id": "my-week"') || !saved.includes('"type": "files"') || !saved.includes('"kind": "recent"')) problems.push(`planks.json: ${saved.slice(0, 200)}`);
		// Hide Cite: it leaves the tabs (and Mod+number), but can still be opened.
		commands.executeCommandById('app:arrange-planks');
		await sleep(150);
		// Choosing in these lists keeps the Jetty down: it does not close and drop again (a flash).
		const jetty = document.querySelector<HTMLElement>('.jetty')!;
		let closed = 0;
		const watch = new MutationObserver(() => { if (jetty.classList.contains('is-closing') || jetty.hidden) closed++; });
		watch.observe(jetty, { attributes: true, attributeFilter: ['class', 'hidden'] });
		const plain = [...document.querySelectorAll('.jetty-option')].filter((o) => o.textContent?.includes('New plank…') && o.querySelector('.jetty-option-detail')).length;
		if (plain) problems.push('"New plank…" still shows its description beside it');
		if (await pick('Cite')) {
			const hideTip = [...document.querySelectorAll<HTMLElement>('.jetty-option')].find((o) => o.textContent?.includes('Hide it'))?.title ?? '';
			if (!hideTip.includes('opened by its command')) problems.push(`"Hide it" tooltip: ${hideTip}`);
			await pick('Hide it');
		}
		await sleep(100);
		watch.disconnect();
		if (closed) problems.push(`the Jetty closed ${closed}× while choosing`);
		if (tabs().includes('core:cite')) problems.push('Cite still a tab');
		if (app.jetty.orderedPlanks().some((p) => p.id === 'core:cite')) problems.push('Cite still in the order');
		if (!app.jetty.planks.has('core:cite')) problems.push('Cite unregistered');
		// Put things back: every plank in its usual order, and the plank deleted.
		await pick('Back to all planks');
		await pick('Show every plank in its usual order');
		await pick('My week');
		await pick('Delete this plank…');
		document.querySelector<HTMLElement>('.modal .mod-cta, .modal button.mod-warning')?.click();
		await sleep(250);
		if (app.jetty.planks.has('custom:my-week')) problems.push('plank not deleted');
		if (!app.jetty.orderedPlanks().some((p) => p.id === 'core:cite')) problems.push('Cite not back');
		ui.close(true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('drag and drop: files and folders onto folders and into notes; tabs, planks and elements into order; the Generic layout', async () => {
		const problems: string[] = [];
		// Looked up each time: turning the Jetty off and on again makes a new one.
		const ui = { showPlank: (id: string) => (app as unknown as { jettyUI?: { showPlank(id: string): void } }).jettyUI?.showPlank(id) };
		const drag = async (from: Element | null | undefined, to: Element | null | undefined) => {
			if (!from || !to) { problems.push(`nothing to drag (${!!from}) or to drop on (${!!to})`); return; }
			const dt = new DataTransfer();
			from.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
			to.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
			to.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
			from.dispatchEvent(new DragEvent('dragend', { dataTransfer: dt, bubbles: true }));
			await sleep(300);
		};
		const rowEl = (title: string) => [...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-item')].find((x) => rowName(x) === title);
		const optEl = (title: string) => [...document.querySelectorAll<HTMLElement>('.jetty-option')].find((x) => x.querySelector('.jetty-option-title')?.textContent === title);
		const tabEl = (id: string) => document.querySelector<HTMLElement>(`.jetty-tab[data-plank="${id}"]`);
		// Files: a note onto a folder, then back to the top; a folder onto itself is refused.
		await vault.create('Drag me.md', 'x');
		ui.showPlank('core:trove');
		await sleep(150);
		await drag(rowEl('Drag me'), rowEl('Folder'));
		if (!vault.getFileByPath('Folder/Drag me.md')) problems.push('the note did not move into Folder');
		ui.showPlank('core:trove');
		await sleep(150);
		await drag(rowEl('Folder'), rowEl('Folder'));
		if (!vault.getFolderByPath('Folder')) problems.push('Folder moved into itself');
		const moved = vault.getFileByPath('Folder/Drag me.md');
		if (moved) {
			const top = document.querySelector<HTMLElement>('.jetty-plank .jetty-tree-hints')!.parentElement!;
			const src = createDiv();
			src.draggable = true;
			src.addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/x-ragstone-path', 'Folder/Drag me.md'));
			document.body.appendChild(src);
			await drag(src, top);
			src.remove();
			if (!vault.getFileByPath('Drag me.md')) problems.push('the note did not move back to the top');
		}
		// A file dragged from the Jetty into a note: a link.
		const essay = workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file?.basename === 'AGLC4 example essay');
		if (essay) {
			ui.showPlank('core:trove');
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
		ui.showPlank('core:trove');
		await sleep(150);
		const first = app.jetty.orderedPlanks()[0]!.id;
		await drag(tabEl('core:layout'), tabEl(first));
		if (app.jetty.orderedPlanks()[0]?.id !== 'core:layout') problems.push(`tab order: ${app.jetty.orderedPlanks().map((p) => p.id).join(',')}`);
		// The Arrange list: Trove dragged onto Outline.
		commands.executeCommandById('app:arrange-planks');
		await sleep(150);
		const outlineAt = app.jetty.allPlanks().findIndex((p) => p.id === 'core:outline');
		await drag(optEl('Trove'), optEl('Outline'));
		if (app.jetty.allPlanks().findIndex((p) => p.id === 'core:trove') !== outlineAt) problems.push(`arranged: ${app.jetty.allPlanks().map((p) => p.id).join(',')}`);
		// A plank's elements: the second dragged onto the first.
		await vault.adapter.write('.ragstone/planks.json', JSON.stringify({ planks: [{ id: 'drag-test', title: 'Drag test', elements: [{ type: 'commands', commands: [] }, { type: 'files', folder: '' }] }] }));
		await app.setConfig('jetty', false);
		await app.setConfig('jetty', true);
		await until(() => app.jetty.planks.has('custom:drag-test'), 2000);
		ui.showPlank('custom:drag-test');
		await sleep(150);
		rowEl('Customise this plank…')?.click();
		await sleep(250);
		await drag(optEl('File tree: the whole trove'), optEl('Commands: 0 commands'));
		const saved = await vault.adapter.read('.ragstone/planks.json');
		if (!(saved.indexOf('"files"') >= 0 && saved.indexOf('"files"') < saved.indexOf('"commands"'))) problems.push(`elements: ${saved.slice(0, 160)}`);
		// The Generic layout: Trove, Daily, Tasks, Flashcards, Properties, Outline and Layout, first and in that order (those whose plugin is on).
		const generic = genericPlanks();
		await vault.adapter.write('.ragstone/planks.json', JSON.stringify(generic));
		await app.setConfig('jetty', false);
		await app.setConfig('jetty', true);
		// Trove was first before as well: wait for the whole order, or the check can run before the layout loads.
		const want = generic.order.filter((id) => app.jetty.planks.has(id));
		const firstTabs = () => app.jetty.orderedPlanks().slice(0, want.length).map((p) => p.id).join(',');
		await until(() => firstTabs() === want.join(','), 3000);
		const own = () => app.jetty.orderedPlanks().filter((p) => !p.source?.startsWith('plugin:'));
		const tabs = firstTabs();
		if (tabs !== want.join(',')) problems.push(`generic tabs: ${tabs}, not ${want.join(',')}`);
		if (!want.includes('tasks:tasks') || !want.includes('database:properties')) problems.push(`Tasks or Properties not on: ${want.join(',')}`);
		const shownHidden = generic.hidden.filter((id) => app.jetty.orderedPlanks().some((p) => p.id === id));
		if (shownHidden.length) problems.push(`hidden planks shown: ${shownHidden.join(',')}`);
		// A plank's setting hides it and shows it again, and the trove keeps it: the Outline's in Appearance (not on a phone),
		// Cite's and Authorities' on the pages of AGLC4 and Bluebook, whichever is on.
		const both = ['aglc-citations', 'bluebook-citations'];
		const off = both.filter((id) => !app.plugins.enabledPlugins.has(id));
		for (const id of off) await app.plugins.enablePlugin(id);
		const settings = app.setting.listSettings();
		const plankSettings = [
			...(isCompact() ? [] : [['appearance', 'Outline plank', 'core:outline']]),
			...both.flatMap((id) => [[id, 'Cite plank', 'core:cite'], [id, 'Authorities plank', 'core:authorities']]),
		] as [string, string, string][];
		for (const [page, name, id] of plankSettings) {
			const setting = settings.find((s) => s.tabId === page && s.name === name);
			if (!setting) { problems.push(`no "${name}" on ${page}`); continue; }
			const shown = () => app.jetty.orderedPlanks().some((p) => p.id === id);
			const first = shown();
			for (const on of [!first, first]) {
				const now = app.setting.readSetting(setting, () => on)?.state?.value;
				await sleep(100);
				const hidden = (JSON.parse(await vault.adapter.read('.ragstone/planks.json')) as { hidden: string[] }).hidden.includes(id);
				if (now !== on || shown() !== on || hidden === on) problems.push(`${page}, ${name} set ${on}: says ${now}, ${shown() ? 'shown' : 'hidden'}, saved ${hidden ? 'hidden' : 'shown'}`);
			}
		}
		// Turning a citation plugin on shows its two planks; one hidden since stays hidden when the app starts it again.
		const cited = () => ['core:cite', 'core:authorities'].filter((id) => app.jetty.orderedPlanks().some((p) => p.id === id)).length;
		for (const id of both) {
			for (const p of ['core:cite', 'core:authorities']) app.jetty.setPlankShown(p, false);
			await app.plugins.disablePluginAndSave(id);
			if (cited()) problems.push(`${id} off: its planks were not hidden`);
			await app.plugins.enablePluginAndSave(id);
			if (cited() !== 2) problems.push(`${id} turned on: ${cited()} of its 2 planks shown`);
			app.jetty.setPlankShown('core:cite', false);
			await app.plugins.disablePlugin(id);
			await app.plugins.enablePlugin(id);
			if (cited() !== 1) problems.push(`${id} started again: a hidden plank came back`);
		}
		await sleep(100);
		if (!(JSON.parse(await vault.adapter.read('.ragstone/planks.json')) as { hidden: string[] }).hidden.includes('core:cite')) problems.push('the last change was not the one saved');
		for (const id of off) await app.plugins.disablePluginAndSave(id);
		// Back as it was.
		await vault.adapter.remove('.ragstone/planks.json');
		await app.setConfig('jetty', false);
		await app.setConfig('jetty', true);
		await sleep(150);
		if (own().length !== 5) problems.push(`after reset: ${own().map((p) => p.id).join(',')}`);
		(app as unknown as { jettyUI?: { close(hide?: boolean): void } }).jettyUI?.close(true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('list fixes: "+" makes a note from the Jetty; a closed split gives its room back; tables drawn, grown by mouse and keys', async () => {
		const problems: string[] = [];
		const ui = () => (app as unknown as { jettyUI?: { open(): void; close(h?: boolean): void } }).jettyUI;
		// "+name" in the Jetty: Create note first; Enter makes and opens it.
		ui()?.open();
		await sleep(100);
		const input = document.querySelector<HTMLInputElement>('.jetty-input')!;
		input.value = '+';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await sleep(150);
		if (!document.querySelector('.jetty-results .jetty-empty')?.textContent?.includes('new note')) problems.push('bare "+" gives no hint');
		input.value = '+Plus smoke';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await sleep(200);
		const first = document.querySelector('.jetty-results .jetty-option .jetty-option-title')?.textContent;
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
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].find((i) => i.textContent === 'Align right')?.click();
		await sleep(80);
		if (cellAt(0, 0)?.style.textAlign !== 'right') problems.push(`align menu did not redraw: ${cellAt(0, 0)?.style.textAlign}`);
		cellAt(0, 0)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10, button: 2 }));
		await sleep(50);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].find((i) => i.textContent === 'Align left')?.click();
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
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].find((i) => i.textContent === 'Select the whole table')?.click();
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
		// The Jetty: a note opens in a new tab; one already open is brought forward, not opened again.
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
		// The sideways scrollbar lies over the foot of the pages: the spines reach the bottom of the pane, and the bar,
		// shown while the pages do not fit, sits over them and follows the scroll.
		{
			const box = tabs.contentEl.getBoundingClientRect();
			const spine = tabs.children[0]!.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine')!.getBoundingClientRect();
			if (Math.abs(spine.bottom - box.bottom) > 1 || tabs.contentEl.clientHeight !== tabs.contentEl.offsetHeight) problems.push(`a spine stops ${Math.round(box.bottom - spine.bottom)}px short of the pane's foot (scrollbar strip ${tabs.contentEl.offsetHeight - tabs.contentEl.clientHeight}px)`);
			const bar = tabs.containerEl.querySelector<HTMLElement>(':scope > .workspace-stack-scrollbar');
			const fits = tabs.contentEl.scrollWidth - tabs.contentEl.clientWidth <= 1;
			if (!fits) {
				const b = bar?.getBoundingClientRect();
				if (!b || !b.height || Math.abs(b.bottom - box.bottom) > 1) problems.push(`the looseleaf scrollbar is not over the foot of the pages (${b ? Math.round(b.bottom - box.bottom) : 'none'})`);
				const thumb = bar?.querySelector<HTMLElement>('.workspace-stack-scrollbar-thumb');
				tabs.contentEl.scrollLeft = 0;
				await sleep(50);
				const x0 = thumb?.getBoundingClientRect().left ?? 0;
				tabs.contentEl.scrollLeft = tabs.contentEl.scrollWidth;
				await sleep(50);
				const x1 = thumb?.getBoundingClientRect().left ?? 0;
				if (!(x1 > x0 + 4)) problems.push(`the looseleaf scrollbar's thumb did not follow the scroll (${Math.round(x0)} → ${Math.round(x1)})`);
			}
		}
		// The spines are the tabs: the tab strip is hidden while looseleaf, unless Settings keeps it.
		if (tabs.tabsEl.getClientRects().length) problems.push('the tab strip shows while looseleaf with Tab strip in looseleaf tabs off');
		// Kept (Settings → Tab strip in looseleaf tabs), it has a tab for each sheet: picking one there brings its sheet
		// forward and into full view.
		await app.setConfig('looseleafTabStrip', true);
		await sleep(50);
		{
			const strip = tabs.tabsEl;
			if (!strip.getClientRects().length) problems.push('the tab strip is hidden while looseleaf with Tab strip in looseleaf tabs on');
			const titles = tabs.children.filter((l) => l.tabHeaderEl.getClientRects().length > 0).length;
			if (titles !== tabs.children.length) problems.push(`the looseleaf tab strip shows ${titles} of ${tabs.children.length} tabs`);
			const last = tabs.children[tabs.children.length - 1]!;
			tabs.revealStacked(tabs.children[0]!, false);
			last.tabHeaderEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
			for (let k = 0, at = -1; k < 30 && tabs.contentEl.scrollLeft !== at; k++) { at = tabs.contentEl.scrollLeft; await sleep(100); }
			if (workspace.activeLeaf !== last) problems.push('a tab in the looseleaf strip did not bring its sheet forward');
			const box = tabs.contentEl.getBoundingClientRect();
			const r = last.containerEl.getBoundingClientRect();
			if (r.left < box.left - 1 || r.right > box.right + 1) problems.push('a tab picked in the looseleaf strip did not slide its sheet into view');
			// The strip lies over the pages' bodies only: never over the first page's spine or a spine folded at the left
			// (a page whose body the next page lies over), and never past the pane.
			await sleep(50);
			const inner = tabs.tabsEl.getBoundingClientRect();
			const spineOf = (i: number) => tabs.children[i]!.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine')!.getBoundingClientRect();
			let clear = spineOf(0).right;
			for (let i = 0; i < tabs.children.length - 1; i++) {
				if (tabs.children[i + 1]!.containerEl.getBoundingClientRect().left <= spineOf(i).right + 1) clear = Math.max(clear, spineOf(i + 1).right);
			}
			if (inner.left < clear - 1) problems.push(`the looseleaf strip starts over the spines (${Math.round(inner.left - box.left)}px, spines end at ${Math.round(clear - box.left)}px)`);
			if (inner.right > box.right + 1) problems.push('the looseleaf strip runs past the pane');
		}
		await app.setConfig('looseleafTabStrip', false);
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
		// The spines are looseleaf's tabs for the keyboard: ↑ from a page's Back to its own spine, ↓ back into the page;
		// ← → along the spines, and on from the last to New tab (← from New tab back to the last spine).
		{
			const key = (el: Element | null, k: string) => el?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
			const at = () => (document.activeElement as HTMLElement | null)?.className ?? 'nothing';
			const newTab = tabs.headerEl.querySelector<HTMLElement>('.workspace-tab-header-new-tab');
			const spine = (i: number) => tabs.children[i]!.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine')!;
			const page = tabs.children[0]!;
			workspace.setActiveLeaf(page, { focus: false });
			await sleep(100);
			const back = page.view.containerEl.querySelector<HTMLElement>('.view-header-nav button');
			back?.focus();
			key(back, 'ArrowUp');
			if (document.activeElement !== spine(0)) problems.push(`↑ from Back in looseleaf went to ${at()}`);
			key(spine(0), 'ArrowUp');
			if (document.activeElement !== newTab) problems.push(`↑ from a spine went to ${at()}`);
			key(newTab, 'ArrowDown');
			if (document.activeElement !== spine(0)) problems.push(`↓ from New tab in looseleaf went to ${at()}`);
			key(spine(0), 'ArrowDown');
			if (!(document.activeElement as HTMLElement | null)?.closest('.view-header-nav')) problems.push(`↓ from a spine went to ${at()}`);
			if (tabs.children.length > 1) {
				spine(1).focus();
				key(spine(1), 'ArrowLeft');
				if (document.activeElement !== spine(0)) problems.push('← on a spine did not go to the one before');
			}
			const last = spine(tabs.children.length - 1);
			last.focus();
			key(last, 'ArrowRight');
			if (document.activeElement !== newTab) problems.push(`→ from the last spine went to ${at()}`);
			key(newTab, 'ArrowLeft');
			if (document.activeElement !== last) problems.push(`← from New tab went to ${at()}`);
		}
		// A folded tab's close button closes it straight away: pressing it does not bring the tab forward first (which
		// slid the button out from under the pointer, so the click missed it).
		{
			await workspace.getLeaf('tab').openFile(c);
			await sleep(150);
			workspace.setActiveLeaf(tabs.children[0]!, { focus: false });
			await sleep(300);
			// Bringing the first tab forward scrolls the pages smoothly: wait until they are still (WebKit takes longer).
			let last = -1;
			await until(() => { const now = tabs.contentEl.scrollLeft; const still = now === last; last = now; return still; }, 2000);
			const folded = tabs.children[tabs.children.length - 1]!;
			const x = folded.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine-close')!;
			const before = tabs.contentEl.scrollLeft;
			const active = workspace.activeLeaf;
			x.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
			await sleep(50);
			if (workspace.activeLeaf !== active || Math.abs(tabs.contentEl.scrollLeft - before) > 1) problems.push(`pressing a folded tab's close button brought the tab forward (${workspace.activeLeaf !== active ? 'it became the active tab' : `the pages scrolled ${Math.round(before)} → ${Math.round(tabs.contentEl.scrollLeft)}`})`);
			x.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }));
			x.click();
			await sleep(150);
			if (tabs.children.includes(folded)) problems.push('a folded tab\'s close button did not close it on the first click');
		}
		// Each spine closes its own tab.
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
		if (tabs.headerEl.style.getPropertyValue('--stack-inset-start')) problems.push('the tab strip kept its looseleaf inset once unstacked');
		// Plain tabs: → from the last tab goes on to New tab, and ← comes back.
		{
			const key = (el: Element | null, k: string) => el?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
			const lastTabEl = tabs.children[tabs.children.length - 1]!.tabHeaderEl;
			const newTab = tabs.headerEl.querySelector<HTMLElement>('.workspace-tab-header-new-tab');
			lastTabEl.focus();
			key(lastTabEl, 'ArrowRight');
			if (document.activeElement !== newTab) problems.push('→ from the last tab did not go to New tab');
			key(newTab, 'ArrowLeft');
			if (document.activeElement !== lastTabEl) problems.push('← from New tab did not go back to the last tab');
		}
		// Clean up.
		await vault.delete(a);
		await sleep(100);
		for (const f of [b, c]) await vault.delete(f);
		await sleep(150);
		return problems.length === 0 || problems.join('; ');
	});
	await check('trove: pin, archive and folders from the keyboard', async () => {
		const brief = vault.getFileByPath('Brief test.md')!;
		commands.executeCommandById('app:toggle-pin-note', { file: brief });
		await sleep(50);
		pressJettyKey();
		pressPlankKey(1);
		await sleep(100);
		const sections = [...document.querySelectorAll('.jetty-plank .jetty-section-title')].map((e) => e.firstChild?.textContent);
		// Closed to begin with: an earlier check may have left it open.
		const wasOpen = focusRow('Folder')?.getAttribute('aria-expanded') === 'true';
		if (wasOpen) { press('Enter'); await until(() => !rowsText().includes('Inside'), 1000); }
		const folder = focusRow('Folder');
		const focused = document.activeElement === folder;
		press('Enter');
		await sleep(80);
		const expanded = await until(() => rowsText().includes('Inside'), 1000);
		const now = [...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-folder')].find((r) => r.querySelector('.jetty-option-title')?.textContent === 'Folder');
		const after = expanded ? '' : ` (the keyboard was ${focused ? 'on the folder' : `on ${(document.activeElement as HTMLElement | null)?.className}`}; it is ${now ? `aria-expanded=${now.getAttribute('aria-expanded')}` : 'gone'}; the keyboard now on ${(document.activeElement as HTMLElement | null)?.className}; it was ${wasOpen ? 'open' : 'closed'} at the start)`;
		press('Escape'); press('Escape');
		commands.executeCommandById('app:archive-note', { file: brief });
		await sleep(150);
		const archived = !!vault.getFileByPath('Archive/Brief test.md');
		const pinFollowed = (app.config.pinnedNotes ?? []).includes('Archive/Brief test.md');
		commands.executeCommandById('app:toggle-pin-note', { file: vault.getFileByPath('Archive/Brief test.md')! });
		return (sections.includes('Pinned') && !!folder && expanded && archived && pinFollowed) || `sections=${sections.join('|')} folder=${!!folder} expanded=${expanded}${after} archived=${archived} pin=${pinFollowed}`;
	});

	await check('export as Markdown or HTML: in the file menu; asks first and redacts', async () => {
		await openEssay();
		const essay = workspace.getActiveFile()!;
		const menu = new Menu();
		workspace.trigger('file-menu', menu, essay, 'smoke');
		menu.showAtPosition({ x: 100, y: 100 });
		const inMenu = [...document.querySelectorAll('.menu .menu-item-title')].some((t) => t.textContent === 'Export as Markdown or HTML…');
		menu.hide();
		commands.executeCommandById('app:export-note', { file: essay });
		await sleep(80);
		const modal = topModal();
		const area = document.querySelector<HTMLTextAreaElement>('.modal textarea');
		if (area) { area.value = 'Queensland'; area.dispatchEvent(new Event('input')); }
		[...document.querySelectorAll<HTMLButtonElement>('.modal button')].find((b) => b.textContent === 'Export')?.click();
		await sleep(300);
		const out = vault.getFileByPath('Exports/AGLC4 example essay.md');
		const text = out ? await vault.read(out) : '';
		if (out) await vault.trash(out, true);
		return (inMenu && !!modal && !!out && text.includes('█') && !/Queensland/i.test(text)) || `inMenu=${inMenu} modal=${!!modal} out=${!!out}`;
	});

	await check('layout: open panes listed; Enter moves to one', async () => {
		const first = workspace.activeLeaf!;
		await workspace.duplicateLeaf(first, 'vertical');
		await sleep(80);
		pressJettyKey();
		pressPlankKey(5);
		await sleep(80);
		const panes = [...document.querySelectorAll('.jetty-plank .jetty-section-title')].map((e) => e.firstChild?.textContent).filter((t) => t?.startsWith('Pane')).length;
		const rows = [...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-section[aria-label^="Pane"] .jetty-item')];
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
		pressJettyKey();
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
		pressJettyKey();
		await type('aglc4 example');
		press('ArrowRight');
		await sleep(30);
		const acts = titles();
		press('Escape'); press('Escape'); press('Escape');
		return (acts.includes('Notes linking here') && acts.some((t) => /Word/.test(t ?? '')) && acts.includes('Pin to Trove')) || acts.join('|');
	});

	await check('jetty: creates a note that does not exist; # lists notes with a tag', async () => {
		pressJettyKey();
		await type('Brand new idea');
		const offered = titles().includes('Create note “Brand new idea”');
		const i = titles().indexOf('Create note “Brand new idea”');
		for (let k = 0; k < i; k++) press('ArrowDown');
		press('Enter');
		await sleep(200);
		const created = !!vault.getMarkdownFiles().find((f) => f.basename === 'Brand new idea') && workspace.getActiveFile()?.basename === 'Brand new idea';
		const made = vault.getMarkdownFiles().find((f) => f.basename === 'Brand new idea');
		if (made) await vault.trash(made, true);
		pressJettyKey();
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
		pressJettyKey();
		pressPlankKey(2);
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
		// 1. A case brief, created from the Jetty.
		pressJettyKey();
		await type('Journey brief');
		if (!choose('Create note “Journey brief”')) steps.push('create brief');
		await sleep(200);
		typeInEditor('---\ntype: case-brief\n---\n# Example v Commonwealth\n\n## Facts\n\nA duty question.\n');
		pressJettyKey();
		pressPlankKey(3);
		await sleep(80);
		if (!focusRow('Held')) steps.push('brief fields');
		press('Enter');
		await sleep(50);
		if (!workspace.getActiveViewOfType(MarkdownView)!.editor.getValue().includes('## Held')) steps.push('add Held');
		// 2. An essay citing it, with an AGLC footnote from the Cite plank.
		pressJettyKey();
		await type('Journey essay');
		if (!choose('Create note “Journey essay”')) steps.push('create essay');
		await sleep(200);
		const essayEd = typeInEditor('The duty was settled.');
		// Insert footnote (Super+Alt+F): the Cite plank, the keyboard on its first kind of source, a reported case.
		document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', metaKey: true, altKey: true, bubbles: true, cancelable: true }));
		await sleep(120);
		const onKind = (document.activeElement as HTMLElement | null)?.textContent ?? '';
		if (!onKind.includes('Case (reported)') || !document.querySelector('.jetty-tab.is-active[data-plank="core:cite"], .jetty-tab.is-active')?.textContent?.includes('Cite')) steps.push(`Insert footnote (on "${onKind}")`);
		press('Enter');
		await sleep(80);
		const set = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement>(`.jetty-form [name="${name}"]`)!; i.value = v; i.dispatchEvent(new Event('input')); };
		set('name', 'Example v Commonwealth'); set('year', '1999'); set('volume', '200'); set('report', 'CLR'); set('page', '10'); set('pinpoint', '12');
		document.querySelector<HTMLInputElement>('.jetty-form [name="pinpoint"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await sleep(100);
		if (!/settled\.\[\^1\][\s\S]*\[\^1\]: \*Example v Commonwealth\* \(1999\) 200 CLR 10, 12\./.test(essayEd.state.doc.toString())) steps.push('footnote');
		// 3. The brief beside the essay.
		press('\\', { mod: true });
		await sleep(150);
		pressJettyKey();
		await type('Journey brief');
		press('Enter');
		await sleep(200);
		const shown = workspace.rootTabs().map((t) => (t.activeLeaf?.view as MarkdownView | undefined)?.file?.basename).sort().join('|');
		if (shown !== 'Journey brief|Journey essay') steps.push(`side by side (${shown})`);
		// 4. Every note citing the case, from the essay's Authorities.
		press('ArrowLeft', { mod: true, alt: true });
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		ed.dispatch({ selection: { anchor: 0 } });
		pressJettyKey();
		pressPlankKey(2);
		await sleep(120);
		focusRow('Example v Commonwealth');
		press('ArrowRight');
		await sleep(30);
		if (!choose('Every note citing this')) steps.push('citing action');
		await sleep(300);
		const citing = titles().sort().join('|');
		if (!citing.includes('Journey brief') || !citing.includes('Journey essay')) steps.push(`citing (${citing})`);
		press('Escape'); press('Escape'); press('Escape');
		// 5. Locking the trove comes with the locking phase: the Trove plank says so.
		for (const t of [...workspace.rootTabs()].slice(1)) for (const l of [...t.children]) l.detach();
		for (const n of ['Journey brief', 'Journey essay']) { const f = vault.getMarkdownFiles().find((x) => x.basename === n); if (f) await vault.trash(f, true); }
		await sleep(100);
		return steps.length === 0 || steps.join('; ');
	});

	await check('mouse: clicking plank tabs and rows keeps the Jetty open; clicking outside closes it (peek)', async () => {
		// As a real click: mousedown focuses the element, then click runs it.
		const click = async (el: HTMLElement | null | undefined) => { if (!el) return false; el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); el.focus(); el.click(); el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); await sleep(60); return true; };
		const jettyOpen = () => !!document.querySelector('.jetty.is-open');
		pressJettyKey();
		await sleep(30);
		const tabs = () => [...document.querySelectorAll<HTMLElement>('.jetty-tab')];
		await click(tabs()[0]); // Trove
		const afterTab = jettyOpen() && !!document.querySelector('.jetty-tab.is-active')?.textContent?.includes('Trove');
		await click(tabs()[1]); // Authorities
		await click(tabs()[0]); // Trove again
		const afterTabs = jettyOpen();
		const folder = [...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-item')].find((r) => r.querySelector('.jetty-option-title')?.textContent === 'Folder');
		await click(folder); // redraws the plank
		const afterRow = jettyOpen();
		await click(document.querySelector<HTMLElement>('.status-bar'));
		const outsideStatus = !jettyOpen();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		const wv = workspace.getActiveViewOfType(MarkdownView);
		if (wv && wv.getMode() !== 'source') await wv.setMode('source');
		await sleep(100);
		pressJettyKey();
		await sleep(30);
		const cmContent = wv?.editor.cm.contentDOM ?? null;
		const openBefore = jettyOpen();
		await click(cmContent);
		const outsideNote = !jettyOpen();
		if (jettyOpen()) (app as unknown as { jettyUI: { close(h?: boolean): void } }).jettyUI.close(true);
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

	await check('trove files: N on a row makes a note in its folder, F a folder; A–Z with numbers in order', async () => {
		await vault.create('Torts/Week 10.md', '');
		await vault.create('Torts/Week 2.md', '');
		pressJettyKey();
		pressPlankKey(1);
		await sleep(100);
		if (!rowsText().includes('Week 2')) { focusRow('Torts'); press('Enter'); await sleep(100); }
		const rows = rowsText();
		const order = rows.indexOf('Week 2') >= 0 && rows.indexOf('Week 2') < rows.indexOf('Week 10');
		focusRow('Torts')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true, cancelable: true }));
		await sleep(80);
		const folderModal = topModal();
		const fi = document.querySelector<HTMLInputElement>('.modal input');
		if (fi) { fi.value = 'Negligence'; fi.dispatchEvent(new Event('input')); fi.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }
		await sleep(200);
		const folder = !!vault.getFolderByPath('Torts/Negligence');
		pressJettyKey();
		pressPlankKey(1);
		await sleep(100);
		focusRow('Negligence')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true }));
		await sleep(80);
		const sel = document.querySelector<HTMLSelectElement>('.modal select')?.value;
		topModal()?.close();
		if (app.jettyOpen) (app as unknown as { jettyUI?: { close(hide?: boolean): void } }).jettyUI?.close(true);
		await sleep(50);
		return (order && !!folderModal && folder && sel === 'Torts/Negligence')
			|| `order=${order} folderModal=${!!folderModal} folder=${folder} preselected=${sel}`;
	});

}
