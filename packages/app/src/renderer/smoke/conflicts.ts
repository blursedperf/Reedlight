/** Smoke checks: a note changed on another device while open here. */
import { type App, type HostBridge, type HostConflict, type HostFs, MarkdownView } from '@fen/api';
import { type CheckFn, sleep } from './harness';
import { conflictsStore } from '../conflicts';

/** The note's name as an editable title above its text. */
/**
 * A host that guards conflicts (iOS): a save over a change from another device keeps both versions. The desktop
 * host does not guard, so for these checks the app gets a copy of it that does, as HomebaseFS does on iOS:
 * it remembers each file's time when read or written, and refuses a write when the file changed since.
 */
export async function conflictChecks(app: App, check: CheckFn): Promise<void> {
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
