/** Smoke checks: a note's title above its text. */
import { type App, MarkdownView } from '@reedlight/api';
import { runScopeHandlers } from '@codemirror/view';
import { type CheckFn, sleep } from './harness';

export async function titleChecks(app: App, check: CheckFn): Promise<void> {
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
	await check('title: a first heading that repeats the note\'s name is hidden under the title, until the cursor is on it, and in reading view', async () => {
		const problems: string[] = [];
		const note = await vault.create('Contract law.md', '---\ncourse: Contracts\n---\n\n# Contract law\n\nOffer and acceptance.\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const v = leaf.view as MarkdownView;
		if (v.getMode() !== 'source') await v.setMode('source');
		const body = v.editor.getValue().indexOf('Offer');
		v.editor.cm.dispatch({ selection: { anchor: body } });
		await sleep(80);
		const lines = () => [...v.editor.cm.contentDOM.querySelectorAll<HTMLElement>('.cm-line')].map((l) => l.textContent ?? '');
		if (lines().some((l) => l.includes('Contract law'))) problems.push(`shown twice: ${lines().join(' / ')}`);
		v.editor.cm.dispatch({ selection: { anchor: v.editor.getValue().indexOf('# Contract') + 3 } });
		await sleep(80);
		if (!lines().some((l) => l.includes('Contract law'))) problems.push('not shown with the cursor on it');
		// Another pane worked in: hidden again, wherever this one's cursor was left.
		const other = workspace.createLeafBySplit(leaf, 'vertical');
		await other.openFile(vault.getFileByPath('Welcome.md')!);
		workspace.setActiveLeaf(other, { focus: true });
		await sleep(120);
		if (lines().some((l) => l.includes('Contract law'))) problems.push('shown in a pane not being worked in');
		other.detach();
		await sleep(80);
		workspace.setActiveLeaf(leaf, { focus: true });
		await v.setMode('preview');
		await sleep(150);
		const h1 = v.containerEl.querySelector<HTMLElement>('.markdown-reading-view h1');
		if (!h1 || h1.offsetParent !== null) problems.push(`reading view: ${h1 ? 'shown' : 'no heading'}`);
		await v.setMode('source');
		// A heading that says something else stays.
		await vault.modify(note, '# Offer and acceptance\n\nText.\n');
		await sleep(150);
		v.editor.cm.dispatch({ selection: { anchor: v.editor.getValue().length } });
		await sleep(80);
		if (!lines().some((l) => l.includes('Offer and acceptance'))) problems.push('a different heading was hidden');
		if (!(await vault.read(note)).startsWith('# Offer')) problems.push('the file changed');
		// A note without properties opens with the cursor under its title heading, so the heading stays hidden.
		const plain = await vault.create('Tort law.md', '# Tort law\n\nNegligence.\n');
		await leaf.openFile(plain);
		workspace.setActiveLeaf(leaf, { focus: true });
		await sleep(120);
		if (lines().some((l) => l.includes('Tort law'))) problems.push(`without properties, opened with the title shown: ${lines().join(' / ')}`);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(plain);
		await sleep(80);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});
}
