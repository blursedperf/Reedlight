/** Smoke checks: locking with real encryption, end to end (docs/jetty/locking.md). */
import { type App, MarkdownView, type TFile, saveAttachment, topModal } from '@ragstone/api';
import { type CheckFn, isCompact, modKeys, press, silentWav, sleep, tinyPdf, until } from './harness';
import { jettyKit } from './jetty-kit';

/** Locking with real encryption, end to end (docs/jetty/locking.md). */
export async function lockingChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace, commands } = app;
	const { ui } = jettyKit(app);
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
		commands.executeCommandById('app:set-up-encryption');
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
		const lockJson = await raw('.ragstone/lock.json');
		return (/^([A-Z2-9]{5}-){7}[A-Z2-9]{5}$/.test(recoveryKey) && disabledFirst && !topModal() && app.lock.isSetUp && app.lock.isUnlocked && !lockJson.includes(PASS) && !lockJson.includes(recoveryKey))
			|| `key=${recoveryKey} disabledFirst=${disabledFirst} modal=${!!topModal()} setUp=${app.lock.isSetUp}`;
	});

	await check('locking: the status bar shows the lock; a click locks, a right-click offers the rest of locking', async () => {
		const problems: string[] = [];
		const item = document.querySelector<HTMLElement>('.status-bar .lock-indicator');
		if (!item || item.offsetParent === null) return 'no lock in the status bar';
		if (!/^Unlocked/.test(item.getAttribute('aria-label') ?? '')) problems.push(`label "${item.getAttribute('aria-label')}"`);
		item.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 600, clientY: 800 }));
		await sleep(80);
		const titles = [...document.querySelectorAll('.menu .menu-item-title')].map((t) => t.textContent ?? '');
		for (const want of ['Lock now', 'Change passphrase…', 'Encryption settings']) if (!titles.includes(want)) problems.push(`menu has no "${want}" (${titles.join(', ')})`);
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		await sleep(30);
		document.querySelectorAll('.menu').forEach((m) => m.remove());
		await sleep(40);
		item.click();
		await until(() => !app.lock.isUnlocked, 2000);
		if (app.lock.isUnlocked) problems.push('a click did not lock');
		else if (!/^Locked/.test(item.getAttribute('aria-label') ?? '')) problems.push(`locked, but labelled "${item.getAttribute('aria-label')}"`);
		if (!app.lock.isUnlocked) await app.lock.unlock(PASS);
		return problems.length === 0 || problems.join('; ');
	});

	await check('locking: Encrypt note encrypts it on disk, closes it and locks Ragstone, so opening it asks for the passphrase; unlocked, it reads, edits and saves (still encrypted)', async () => {
		const note = await vault.create('Client matter.md', `# Client matter\n\n${SECRET}\n\nSee [[Welcome]].\n`);
		await workspace.getLeaf(false).openFile(note);
		await sleep(100);
		// Even just after unlocking, while Ragstone is still reading what was locked.
		await app.lock.lock();
		await app.lock.unlock(PASS);
		commands.executeCommandById('app:encrypt-note', { file: note });
		await until(async () => (await raw(note.path)).includes('ragstone-encrypted'), 8000);
		const disk = await raw(note.path);
		const shut = await until(() => !app.lock.isUnlocked && !workspace.getLeavesOfType('markdown').some((l) => (l.view as MarkdownView).file === note), 4000);
		const opening = workspace.getLeaf(false).openFile(note);
		const asked = await until(() => modalInputs().some((i) => i.type === 'password'), 2000);
		const input = modalInputs().find((i) => i.type === 'password');
		fill(input, PASS); enter(input);
		await opening;
		await sleep(100);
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
		return (shut && asked && disk.includes('This note is encrypted by Ragstone') && !disk.includes(SECRET) && readable && after.includes('ragstone-encrypted') && !after.includes('Added while unlocked') && versions === 0)
			|| `shut=${shut} asked=${asked} sealed=${disk.includes('ragstone-encrypted')} plainOnDisk=${disk.includes(SECRET)} readable=${readable} afterSealed=${after.includes('ragstone-encrypted')} historyVersions=${versions}`;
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

	await check('Jetty: the lock left of its cog locks as ⌘L does and asks for the passphrase to unlock, with the Jetty open; ← goes to it', async () => {
		const btn = () => document.querySelector<HTMLElement>('.jetty-lock')!;
		if (isCompact()) return btn().offsetParent === null || 'it shows on a phone';
		const problems: string[] = [];
		if (!app.lock.isUnlocked) await app.lock.unlock(PASS);
		const note = vault.getFileByPath('Client matter.md')!;
		await workspace.getLeaf(false).openFile(note);
		ui()?.open();
		await sleep(300);
		const cog = document.querySelector<HTMLElement>('.jetty-settings')!;
		if (btn().offsetParent === null || btn().getBoundingClientRect().right > cog.getBoundingClientRect().left) problems.push('it is not left of the cog');
		cog.focus();
		press('ArrowLeft');
		if (document.activeElement !== btn()) problems.push(`← from the cog went to ${document.activeElement?.className}`);
		btn().click();
		if (!(await until(() => !app.lock.isUnlocked, 3000))) problems.push('it did not lock');
		await sleep(100);
		if (workspace.getLeavesOfType('markdown').some((l) => (l.view as MarkdownView).file === note)) problems.push('the note is still open');
		if (!/^Locked/.test(btn().getAttribute('aria-label') ?? '') || btn().hasClass('is-unlocked')) problems.push(`locked, but labelled "${btn().getAttribute('aria-label')}"`);
		if (document.querySelector('.jetty')!.hasAttribute('hidden')) problems.push('the Jetty closed');
		btn().click();
		await until(() => modalInputs().some((i) => i.type === 'password'), 2000);
		const input = modalInputs().find((i) => i.type === 'password');
		fill(input, PASS); enter(input);
		if (!(await until(() => app.lock.isUnlocked, 8000))) problems.push('it did not unlock');
		await app.learnt;
		await sleep(100);
		ui()?.close(true);
		await sleep(300);
		await workspace.getLeaf(false).openFile(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('locking: a locked folder encrypts its notes and new ones; nothing can be added while locked', async () => {
		await vault.createFolder('Matters').catch(() => undefined);
		const before = await vault.create('Matters/Old file note.md', `Before: ${SECRET}\n`);
		const folder = vault.getFolderByPath('Matters')!;
		await app.lock.encryptFolder(folder);
		const fresh = await vault.create('Matters/New file note.md', `After: ${SECRET}\n`);
		const both = !(await raw(before.path)).includes(SECRET) && !(await raw(fresh.path)).includes(SECRET);
		await app.lock.lock();
		let refused = false;
		try { await vault.create('Matters/Third.md', 'x'); } catch (e) { refused = (e as Error).name === 'LockedError'; }
		const third = !vault.getFileByPath('Matters/Third.md') || !(await raw('Matters/Third.md').catch(() => '')).includes('x');
		return (both && refused && third) || `bothSealed=${both} refused=${refused} third=${third}`;
	});

	/** Whether a file is encrypted on disk. */
	const lockedOnDisk = async (p: string) => (await app.host.fs.lockedFiles([p])).length === 1;
	const picture = async (): Promise<ArrayBuffer> => {
		const c = document.createElement('canvas');
		c.width = 40; c.height = 20;
		c.getContext('2d')!.fillRect(0, 0, 40, 20);
		return (await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))).arrayBuffer();
	};
	const same = (a: ArrayBuffer, b: ArrayBuffer) => { const x = new Uint8Array(a), y = new Uint8Array(b); return x.length === y.length && x.every((v, i) => v === y[i]); };
	const binned = async (paths: string[]) => { for (const p of paths) { const f = vault.getAbstractFileByPath(p); if (f) await vault.delete(f); } };

	await check('locking: a note\'s attachments are locked with it, but not one another note uses; a file added to it is locked too', async () => {
		const problems: string[] = [];
		if (!app.lock.isUnlocked) await app.lock.unlock(PASS);
		const png = await picture();
		const own = await vault.createBinary('attachments/Own lock.png', png);
		const shared = await vault.createBinary('attachments/Shared lock.png', png);
		const note = await vault.create('Lock pictures.md', '![[Own lock.png]]\n\n![[Shared lock.png]]\n');
		const other = await vault.create('Lock other.md', '![[Shared lock.png]]\n');
		let added: TFile | null = null;
		try {
			await until(() => !!app.metadataCache.resolvedLinks[other.path]?.[shared.path] && !!app.metadataCache.resolvedLinks[note.path]?.[own.path], 3000);
			const r = await app.lock.encryptNote(note);
			if (r.attachments !== 1 || r.shared[0] !== shared) problems.push(`locked ${r.attachments}, shared ${r.shared.map((f) => f.name).join()}`);
			if (!(await lockedOnDisk(own.path)) || await lockedOnDisk(shared.path)) problems.push('the wrong files are encrypted');
			if (!same(await vault.readBinary(own), png)) problems.push('the picture does not read back');
			added = await saveAttachment(app, png, 'Added lock.png', note.path);
			if (!app.isEncrypted(added) || !(await lockedOnDisk(added.path))) problems.push('a file added to a locked note is readable');
			await app.lock.lock();
			const refused = await vault.readBinary(own).then(() => '', (e: Error) => e.name);
			if (refused !== 'LockedError') problems.push(`read while locked: ${refused || 'yes'}`);
			const served = await new Promise<boolean>((r) => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = `ragstone://app/vault/${encodeURI(own.path)}?${Date.now()}`; });
			if (served) problems.push('served while locked');
			await app.lock.unlock(PASS);
			await until(() => !!app.metadataCache.resolvedLinks[note.path]?.[own.path], 4000);
			await app.lock.decryptNote(note);
			if (await lockedOnDisk(own.path) || app.isEncrypted(own)) problems.push('removing the note\'s lock left its picture locked');
			if (!same(await vault.readBinary(own), png)) problems.push('the picture changed');
		} finally {
			if (!app.lock.isUnlocked) await app.lock.unlock(PASS);
			await binned([own.path, shared.path, note.path, other.path, ...(added ? [added.path] : [])]);
		}
		return problems.length === 0 || problems.join('; ');
	});

	await check('locking: locked pictures, PDFs and recordings show in a note that is not locked, go when the trove locks, and come back', async () => {
		const problems: string[] = [];
		const png = await vault.createBinary('attachments/Shown lock.png', await picture());
		const pdf = await vault.createBinary('attachments/Shown lock.pdf', tinyPdf(['Sealed page'], 1));
		// Longer than a few pieces, so seeking opens it part-way.
		const wav = await vault.createBinary('attachments/Shown lock.wav', silentWav(60));
		const note = await vault.create('Lock shown.md', '![[Shown lock.png]]\n\n![[Shown lock.pdf]]\n\n![[Shown lock.wav]]\n');
		const all = [png, pdf, wav];
		try {
			for (const f of all) await app.lock.encryptAttachment(f);
			for (const f of all) if (!(await lockedOnDisk(f.path))) problems.push(`${f.name} is readable on disk`);
			const leaf = workspace.getLeaf(false);
			await leaf.openFile(note, { state: { mode: 'preview' } });
			const root = () => workspace.getActiveViewOfType(MarkdownView)!.contentEl;
			const img = () => root().querySelector<HTMLImageElement>('img.image-embed, .cm-image-embed img');
			const audio = () => root().querySelector<HTMLMediaElement>('audio');
			const shown = () => !!img()?.complete && img()!.naturalWidth === 40;
			const drawn = () => !!root().querySelector('.pdf-embed canvas');
			const plays = () => Math.abs((audio()?.duration ?? 0) - 60) < 0.5;
			if (!(await until(() => shown() && drawn() && plays(), 8000))) problems.push(`unlocked: picture=${shown()} pdf=${drawn()} recording=${audio()?.duration}`);
			const a = audio();
			if (a) {
				a.currentTime = 45;
				if (!(await until(() => !a.seeking && Math.abs(a.currentTime - 45) < 0.5, 3000))) problems.push(`does not seek: ${a.currentTime}`);
			}
			await app.lock.lock();
			const gone = await until(() => !!img()?.src.startsWith('data:') && !drawn() && /locked/.test(root().querySelector('.pdf-embed')?.textContent ?? '') && !!root().querySelector('.ragstone-player.is-locked') && !(audio()!.duration > 0), 4000);
			if (!gone) problems.push(`locked: picture=${img()?.src.slice(0, 30)} pdf=${root().querySelector('.pdf-embed')?.textContent} recording=${audio()?.duration}`);
			await app.lock.unlock(PASS);
			if (!(await until(() => shown() && drawn() && plays() && !root().querySelector('.is-locked'), 8000))) problems.push(`unlocked again: picture=${shown()} pdf=${drawn()} recording=${audio()?.duration}`);
		} finally {
			if (!app.lock.isUnlocked) await app.lock.unlock(PASS);
			await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!, { state: { mode: 'source' } });
			await binned([note.path, ...all.map((f) => f.path)]);
		}
		return problems.length === 0 || problems.join('; ');
	});

	await check('locking: everything in a locked folder is encrypted: files there, made there, moved in and copied in; moved out, they stay locked', async () => {
		const problems: string[] = [];
		const png = await picture();
		await vault.createFolder('Sealed files');
		const folder = vault.getFolderByPath('Sealed files')!;
		const text = await vault.create('Sealed files/Old.csv', 'party,claim\n');
		const outside = await vault.createBinary('Moved in.png', png);
		const plainNote = await vault.create('Moved in.md', `Moved: ${SECRET}\n`);
		const waiting = await vault.createBinary('Waiting.png', png);
		const paths = ['Sealed files', 'Moved in.png', 'Moved in.md', 'Moved out.png', 'Waiting.png', 'Copied out.png'];
		try {
			await app.lock.encryptFolder(folder);
			const made = await vault.createBinary('Sealed files/New.png', png);
			await vault.rename(outside, 'Sealed files/Moved in.png');
			await vault.rename(plainNote, 'Sealed files/Moved in.md');
			const copy = await vault.copy(waiting, 'Sealed files/Copied in.png');
			for (const f of [text, made, outside, copy]) if (!(await lockedOnDisk(f.path))) problems.push(`${f.path} is readable on disk`);
			if ((await raw(plainNote.path)).includes(SECRET)) problems.push('a note moved in is readable on disk');
			if ((await vault.read(text)) !== 'party,claim\n') problems.push('text does not read back');
			await vault.modify(text, 'party,claim\nA,B\n');
			await vault.append(text, 'C,D\n');
			if (!(await lockedOnDisk(text.path)) || (await vault.read(text)) !== 'party,claim\nA,B\nC,D\n') problems.push('text changed there is readable, or wrong');
			await vault.rename(made, 'Moved out.png');
			const out = await vault.copy(outside, 'Copied out.png');
			for (const f of [made, out]) if (!app.isEncrypted(f) || !(await lockedOnDisk(f.path))) problems.push(`${f.path} lost its lock`);
			if (app.lock.readableFolder('Sealed files') !== '' || app.lock.readableFolder('Torts/Duty') !== 'Torts/Duty') problems.push('exports would go in the locked folder');
			await app.lock.lock();
			const refused = await vault.rename(waiting, 'Sealed files/Waiting.png').then(() => '', (e: Error) => e.name);
			if (refused !== 'LockedError') problems.push('a file could be put in while locked');
			await app.lock.unlock(PASS);
			// The list of files locked one by one survives a restart.
			const kept = JSON.parse(await raw('.ragstone/lock.json')) as { files?: string[] };
			if (kept.files?.join() !== 'Copied out.png,Moved out.png') problems.push(`the lock file lists ${kept.files?.join()}`);
			await app.lock.decryptFolder(folder);
			for (const f of [text, outside, copy]) if (await lockedOnDisk(f.path) || app.isEncrypted(f)) problems.push(`${f.path} is still locked`);
			if (!same(await vault.readBinary(outside), png)) problems.push('a picture changed');
			for (const f of [made, out]) { await app.lock.decryptAttachment(f); if (!same(await vault.readBinary(f), png)) problems.push(`${f.path} changed`); }
		} finally {
			if (!app.lock.isUnlocked) await app.lock.unlock(PASS);
			await binned(paths);
		}
		return problems.length === 0 || problems.join('; ');
	});

	await check('locking: a note\'s attachments go with it into a locked folder and out again; one another note uses stays; locking a folder brings its notes\' in', async () => {
		const problems: string[] = [];
		if (!app.lock.isUnlocked) await app.lock.unlock(PASS);
		const png = await picture();
		const links = (n: TFile, ...to: TFile[]) => until(() => to.every((f) => !!app.metadataCache.resolvedLinks[n.path]?.[f.path]), 4000);
		await vault.createFolder('Bring sealed');
		const own = await vault.createBinary('attachments/Bring own.png', png);
		const shared = await vault.createBinary('attachments/Bring shared.png', png);
		const wav = await vault.createBinary('attachments/Bring talk.wav', silentWav(2));
		const vtt = await vault.create('attachments/Bring talk.vtt', 'WEBVTT\n');
		const late = await vault.createBinary('attachments/Bring late.png', png);
		// A file of the same name with a shorter path: a bare link would lead to it once the picture has moved.
		const decoy = await vault.createBinary('Bring own.png', png);
		const note = await vault.create('Bring note.md', '![[attachments/Bring own.png|30]]\n\n![](attachments/Bring%20shared.png)\n\n![[Bring talk.wav]]\n');
		const other = await vault.create('Bring other.md', '![[Bring shared.png]]\n');
		const raws = await vault.create('Bring raw.md', '![[Bring late.png]]\n');
		try {
			await links(note, own, shared, wav); await links(other, shared); await links(raws, late);
			await app.lock.encryptFolder(vault.getFolderByPath('Bring sealed')!);
			await app.fileManager.renameFile(note, 'Bring sealed/Bring note.md');
			const inside = [own, wav, vtt].map((f) => f.path).join();
			if (inside !== 'Bring sealed/attachments/Bring own.png,Bring sealed/attachments/Bring talk.wav,Bring sealed/attachments/Bring talk.vtt') problems.push(`moved in: ${inside}`);
			for (const f of [own, wav, vtt]) if (!(await lockedOnDisk(f.path))) problems.push(`${f.path} is readable on disk`);
			if (shared.path !== 'attachments/Bring shared.png' || app.isEncrypted(shared)) problems.push('the shared picture moved, or was locked');
			if (!(await links(note, own, wav, shared))) problems.push(`links after moving in: ${await vault.read(note)}`);
			if ((await raw(note.path)).includes('Bring own')) problems.push('the note is readable on disk');
			// Moved without its links being followed (a plugin, say): locked where it is.
			await vault.rename(raws, 'Bring sealed/Bring raw.md');
			if (late.path !== 'attachments/Bring late.png' || !(await lockedOnDisk(late.path))) problems.push('a note moved by a plugin left its picture readable');
			// While locked it asks first; refused, nothing moves.
			await app.lock.lock();
			const going = app.fileManager.renameFile(note, 'Bring note.md').then(() => 'moved', (e: Error) => e.name);
			await until(() => modalInputs().length > 0, 2000);
			[...document.querySelectorAll<HTMLButtonElement>('.modal button')].find((b) => b.textContent === 'Cancel')?.click();
			if ((await going) !== 'LockedError' || note.path !== 'Bring sealed/Bring note.md') problems.push('moved out while locked');
			await app.lock.unlock(PASS);
			await app.learnt;
			await app.fileManager.renameFile(note, 'Bring note.md');
			const back = [own, wav, vtt].map((f) => f.path).join();
			if (back !== 'attachments/Bring own.png,attachments/Bring talk.wav,attachments/Bring talk.vtt') problems.push(`moved out: ${back}`);
			for (const f of [own, wav, vtt]) if (!app.isEncrypted(f) || !(await lockedOnDisk(f.path))) problems.push(`${f.path} lost its lock`);
			if (!app.isEncrypted(note) || (await raw(note.path)).includes('Bring own')) problems.push('the note lost its lock');
			if (!(await links(note, own, wav, shared))) problems.push(`links after moving out: ${await vault.read(note)}`);
			await app.lock.decryptNote(note);
			if (app.isEncrypted(own) || !same(await vault.readBinary(own), png)) problems.push('the picture did not come back whole');
			// A folder locked round a note.
			await app.lock.decryptFolder(vault.getFolderByPath('Bring sealed')!);
			await app.fileManager.renameFile(note, 'Bring sealed/Bring note.md');
			if (own.path !== 'attachments/Bring own.png') problems.push('attachments moved into a folder that is not locked');
			await links(note, own, wav, shared);
			const r = await app.lock.encryptFolder(vault.getFolderByPath('Bring sealed')!);
			if (own.path !== 'Bring sealed/attachments/Bring own.png' || !(await lockedOnDisk(own.path)) || r.moved < 3) problems.push(`locking the folder: ${own.path}, ${r.moved} moved`);
			if (!(await links(note, own, wav))) problems.push(`links after locking the folder: ${await vault.read(note)}`);
		} finally {
			if (!app.lock.isUnlocked) await app.lock.unlock(PASS);
			await binned([own, shared, wav, vtt, late, decoy, note, other, raws].map((f) => f.path).concat('Bring sealed'));
		}
		return problems.length === 0 || problems.join('; ');
	});

	await check('locking: a locked note is exported with readable copies of its attachments, and links to them; one left out is not there', async () => {
		const problems: string[] = [];
		const png = await picture();
		await vault.createFolder('Export sealed');
		await app.lock.encryptFolder(vault.getFolderByPath('Export sealed')!);
		const own = await vault.createBinary('Export sealed/Smith pic.png', png);
		const pdf = await vault.createBinary('Export sealed/Left out.pdf', tinyPdf(['x'], 1));
		const wav = await vault.createBinary('Export sealed/Talk (1).wav', silentWav(2));
		const inner = await vault.create('Export sealed/Inner 5%.md', 'Smith inside. %%hidden%%\n');
		const note = await vault.create('Export sealed/Export me.md', 'By Smith.\n\n![[Smith pic.png|30]]\n\n![[Left out.pdf]]\n\n![[Talk (1).wav]]\n\n![[Inner 5%]]\n\n[[Inner 5%|a note]]\n');
		const run = async (format: string) => {
			commands.executeCommandById('app:export-note', { file: note });
			if (!(await until(() => document.querySelectorAll('.export-attachments .setting-item').length === 4, 4000))) problems.push('the attachments are not listed');
			const modal = [...document.querySelectorAll<HTMLElement>('.modal')].pop()!;
			if (!/attachments included, will not be encrypted/.test(modal.textContent ?? '')) problems.push('no warning');
			const area = modal.querySelector('textarea')!;
			area.value = 'Smith'; area.dispatchEvent(new Event('input'));
			const select = modal.querySelector('select')!;
			select.value = format; select.dispatchEvent(new Event('change'));
			const row = [...modal.querySelectorAll<HTMLElement>('.export-attachments .setting-item')].find((x) => x.textContent?.includes('Left out.pdf'));
			row?.querySelector<HTMLElement>('.checkbox-container, input[type="checkbox"]')?.click();
			[...modal.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Export')?.click();
			if (!(await until(() => !modal.isConnected, 6000))) problems.push(`${format}: did not finish`);
			return raw(`Exports/Export me/Export me.${format}`).catch(() => '');
		};
		try {
			const md = await run('md');
			if (/Smith|hidden|Left out/.test(md) || !md.includes('![Attachment 1.png](attachments/Attachment%201.png)') || !md.includes('](attachments/Talk%20%281%29.wav)') || !md.includes('█████ inside.') || !md.includes('(attachment not included)')) problems.push(`Markdown: ${md}`);
			const there = () => (vault.getFolderByPath('Exports/Export me/attachments')?.children ?? []).map((f) => f.name).sort().join();
			if (there() !== 'Attachment 1.png,Talk (1).wav') problems.push(`copies: ${there()}`);
			const copy = vault.getFileByPath('Exports/Export me/attachments/Attachment 1.png');
			if (!copy || app.isEncrypted(copy) || await lockedOnDisk(copy.path) || !same(await vault.readBinary(copy), png)) problems.push('the copy is not a readable copy');
			if (!(await lockedOnDisk(own.path))) problems.push('the original lost its lock');
			const html = await run('html');
			const page = new DOMParser().parseFromString(html, 'text/html');
			if (/Smith|hidden|Left out|ragstone/.test(html) || page.querySelector('img')?.getAttribute('src') !== 'attachments/Attachment%201.png' || page.querySelector('audio')?.getAttribute('src') !== 'attachments/Talk%20%281%29.wav' || page.querySelector('a[data-href]') || !html.includes('█████ inside.')) problems.push(`HTML: ${html}`);
			if (vault.getFileByPath('Exports/Export me/Export me.md')) problems.push('the earlier export is still there');
			if (app.metadataCache.getFirstLinkpathDest('Talk (1).wav', 'Welcome.md') !== wav) problems.push('a link leads to the exported copy');
		} finally {
			for (const m of document.querySelectorAll<HTMLElement>('.modal')) [...m.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Cancel')?.click();
			await binned([own, pdf, wav, inner, note].map((f) => f.path).concat('Export sealed', 'Exports/Export me'));
		}
		return problems.length === 0 || problems.join('; ');
	});

	await check('locking: the recovery key unlocks and sets a new passphrase; the old one stops working', async () => {
		await app.lock.lock();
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
			// Start unlocked: locking a note needs the key, and an earlier check (or the idle timer) may have locked it.
			if (!app.lock.isUnlocked) await app.lock.unlock(PASS);
			await app.lock.encryptNote(note);
			await app.lock.lock();
			gone = await until(() => !has(), 4000);
			unlocked = await app.lock.unlock(PASS);
			back = await until(has, 4000);
		} finally {
			// Whatever happened, leave the trove unlocked and the note gone, or every later check waits on a lock.
			if (!app.lock.isUnlocked) await app.lock.unlock(PASS);
			if (app.lock.isUnlocked) await app.lock.decryptNote(note).catch(() => undefined);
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
		await app.lock.decryptNote(note);
		const plain = (await raw(note.path)).includes(SECRET);
		await app.lock.decryptFolder(vault.getFolderByPath('Matters')!);
		const folderPlain = (await raw('Matters/New file note.md')).includes(SECRET);
		for (const p of ['Client matter.md', 'Matters/Old file note.md', 'Matters/New file note.md']) { const f = vault.getFileByPath(p); if (f) await vault.trash(f, true); }
		return (slept && plain && folderPlain) || `slept=${slept} notePlain=${plain} folderPlain=${folderPlain}`;
	});
}
