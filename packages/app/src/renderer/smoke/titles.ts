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
}
