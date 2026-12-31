/**
 * Locking for the trove: holds the key while unlocked, knows which notes and attachments are locked on disk and
 * which folders are locked, and sits under the vault so reading a locked note decrypts it (or refuses while
 * locked) and writing one encrypts it. Attachments are encrypted by the host, which has a key of its own for them
 * while the trove is unlocked. See docs/jetty/locking.md.
 */
import type { App } from '../app';
import { Events } from '../events';
import { TFile, TFolder, type TAbstractFile } from '../files';
import { attachmentFolder, isAttachment } from '../attachments';
import { isMedia } from '../media';
import { normalizePath } from '../util';
import { type Companion, type MovedNote, companions } from './companions';
import { type LockFile, type TroveKey, PBKDF2_ITERATIONS, changePassphrase, createLock, isSealed, open, recover, seal, unlockWithPassphrase } from './crypto';

/** What locking a note or a folder did besides its notes. */
export interface LockResult {
	/** Attachments locked with it. */
	attachments: number;
	/** Those of them that moved into the locked folder. */
	moved: number;
	/** Attachments left readable, because a note that is not locked uses them too. */
	shared: TFile[];
}

/** What went with notes that moved into or out of a locked folder. */
export interface Brought {
	/** The attachments moved with them. */
	moved: TFile[];
	/** Attachments that could not be moved: still locked if they were to be. */
	failed: TFile[];
	shared: TFile[];
	/** Whether they went into a locked folder. */
	into: boolean;
}

/** Attachments to move, worked out before their notes move. */
export interface ToBring { files: { file: TFile; with: Companion }[]; shared: TFile[]; into: boolean }

/** Thrown when a locked note is read or written while the trove is locked. Never names the note. */
export class LockedError extends Error {
	constructor(message = 'This note is encrypted. Unlock Ragstone to open it.') { super(message); this.name = 'LockedError'; }
}

/** What the vault asks of locking (kept small so the vault does not depend on crypto). */
export interface VaultCrypt {
	onRead(path: string, raw: string): Promise<string>;
	onWrite(path: string, plain: string): Promise<string>;
	/** Whether a file that is not a note is to be written locked. Throws while locked. */
	onWriteFile(path: string): boolean;
	/** The host refused to read a locked attachment: the error to throw. */
	onRefused(path: string): Error;
	isEncrypted(path: string): boolean;
	isLocked(path: string): boolean;
	/** Throws when moving or copying `file` to `to` would leave it readable in a locked folder. */
	beforeMove(file: TAbstractFile, to: string): void;
	/** `from` was copied to `to`: the copy of a locked file is locked. */
	onCopy(from: string, to: string): void;
	/** Ragstone moved or copied a file to `path`, whole: locked there if a locked folder holds it. */
	onArrived(path: string): void;
	/** When files just moved or copied into locked folders have been locked. */
	settled(): Promise<void>;
}

/** How long after a file appears in a locked folder, or was too new to touch, it is looked at again. */
const LOOK_AGAIN = 31_000;

export class LockService extends Events implements VaultCrypt {
	private lockFile: LockFile | null = null;
	private key: TroveKey | null = null;
	/** Notes and attachments known to be locked on disk. */
	private sealed = new Set<string>();
	/** Attachments Ragstone is writing locked: the change they are about to report is its own. */
	private ours = new Set<string>();
	/** Attachments locked one by one, outside the locked folders (kept in the lock file: finding out means reading each). */
	private attachments = new Set<string>();
	/** Changes to files on disk, one at a time. */
	private work: Promise<unknown> = Promise.resolve();
	private saving: Promise<void> = Promise.resolve();
	private timer: number | undefined;
	/** Asks the user to unlock (set by the app's interface); resolves true when unlocked. */
	prompt: (() => Promise<boolean>) | null = null;
	private iterations: number | undefined;
	/** The weakest lock file used: the count Ragstone makes (tests make weaker ones, faster). */
	private get minIterations(): number { return Math.min(this.iterations ?? PBKDF2_ITERATIONS, PBKDF2_ITERATIONS); }

	constructor(private app: App, opts: { iterations?: number } = {}) {
		super();
		this.iterations = opts.iterations;
		app.vault.crypt = this;
		app.vault.on('rename', (f: TAbstractFile, old: string) => this.onRename(f, old));
		app.vault.on('delete', (f: TAbstractFile) => {
			this.sealed.delete(f.path);
			if (this.attachments.delete(f.path)) void this.save();
		});
		// Put in a locked folder, or replaced there, by another app or device: locked once it is all there.
		const look = (f: TAbstractFile) => {
			if (!(f instanceof TFile) || f.extension === 'md' || !this.isEncrypted(f.path)) return;
			if (this.ours.delete(f.path)) { this.sealed.add(f.path); return; }
			this.sealed.delete(f.path);
			this.lookSoon();
		};
		app.vault.on('create', look);
		app.vault.on('modify', look);
	}

	private get path(): string { return `${this.app.vault.configDir}/lock.json`; }

	async load(): Promise<void> {
		// The page may have been loaded again: the host forgets the key the last one gave it.
		await this.app.host.fs.setLockKey(null);
		try {
			if (await this.app.vault.adapter.exists(this.path)) this.lockFile = JSON.parse(await this.app.vault.adapter.read(this.path)) as LockFile;
			this.attachments = new Set(this.lockFile?.files ?? []);
		} catch {
			console.error('Could not read the lock file');
		}
	}

	/** Write the lock file as it is by then, one write at a time. */
	private save(): Promise<void> {
		const next = this.saving.then(async () => {
			if (!this.lockFile) return;
			this.lockFile.files = [...this.attachments].sort();
			await this.app.vault.adapter.write(this.path, JSON.stringify(this.lockFile, null, '\t'));
		});
		this.saving = next.catch(() => undefined);
		return next;
	}

	/** Take a key: the host has its part of it before anyone hears that the trove is unlocked. */
	private async take(key: TroveKey): Promise<void> {
		await this.app.host.fs.setLockKey(key.files.buffer);
		key.files.fill(0);
		this.key = key;
		this.trigger('unlocked');
	}

	get isSetUp(): boolean { return this.lockFile !== null; }
	get isUnlocked(): boolean { return this.key !== null; }
	get lockedFolders(): string[] { return [...(this.lockFile?.folders ?? [])]; }
	/** Notes sealed on disk that Ragstone knows of. */
	get sealedNotes(): string[] { return [...this.sealed].filter((p) => p.endsWith('.md')); }
	/** Attachments that are locked, in locked folders and one by one. */
	get lockedAttachments(): TFile[] { return this.app.vault.getFiles().filter((f) => f.extension !== 'md' && this.isEncrypted(f.path)); }

	private inLockedFolder(path: string): boolean {
		return (this.lockFile?.folders ?? []).some((f) => path === f || path.startsWith(`${f}/`));
	}

	/** Locked on disk (sealed, or in a locked folder). */
	isEncrypted(path: string): boolean {
		return (path.endsWith('.md') ? this.sealed.has(path) : this.attachments.has(path)) || this.inLockedFolder(path);
	}

	/**
	 * Where to put a file made to be read by other apps (an export) that would go in `folder`: the nearest folder
	 * around it that is not locked, as everything in a locked folder is encrypted. "" is the trove itself.
	 */
	readableFolder(folder: string): string {
		let at = folder.replace(/^\/+|\/+$/g, '');
		while (at && this.inLockedFolder(at)) at = at.includes('/') ? at.slice(0, at.lastIndexOf('/')) : '';
		return at;
	}

	/** Locked and the trove is locked: nothing about it may be shown. */
	isLocked(path: string): boolean {
		return this.isEncrypted(path) && !this.key;
	}

	isFolderLocked(folder: TFolder): boolean {
		return this.inLockedFolder(folder.path);
	}

	// --- the vault's hooks ------------------------------------------------------------------------------

	async onRead(path: string, raw: string): Promise<string> {
		if (!isSealed(raw)) return raw;
		this.sealed.add(path);
		if (!this.key) throw new LockedError();
		const text = await open(this.key, raw);
		// Locked while it was being decrypted: whoever asked must not keep it.
		if (!this.key) throw new LockedError();
		return text;
	}

	async onWrite(path: string, plain: string): Promise<string> {
		if (!this.isEncrypted(path)) return plain;
		if (!this.key) throw new LockedError('Unlock Ragstone to change encrypted notes.');
		this.sealed.add(path);
		return seal(this.key, plain);
	}

	onWriteFile(path: string): boolean {
		if (!this.isEncrypted(path)) return false;
		if (!this.key) throw new LockedError('Unlock Ragstone to change encrypted files.');
		this.ours.add(path);
		return true;
	}

	onRefused(path: string): Error {
		if (!this.isEncrypted(path)) { this.attachments.add(path); void this.save(); }
		this.sealed.add(path);
		return new LockedError('This file is encrypted. Unlock Ragstone to open it.');
	}

	beforeMove(file: TAbstractFile, to: string): void {
		if (this.key || !this.inLockedFolder(to)) return;
		const readable = (f: TAbstractFile): boolean => (f instanceof TFolder ? f.children.some(readable) : !this.isEncrypted(f.path));
		if (readable(file)) throw new LockedError('That folder is encrypted. Unlock Ragstone to put files in it.');
	}

	onCopy(from: string, to: string): void {
		if (this.sealed.has(from)) this.sealed.add(to);
		if (!to.endsWith('.md') && this.isEncrypted(from) && !this.inLockedFolder(to)) { this.attachments.add(to); void this.save(); }
	}

	async settled(): Promise<void> { await this.work; }

	onArrived(path: string): void {
		if (!this.key || !this.isEncrypted(path) || this.sealed.has(path)) return;
		void this.queue(async () => {
			const f = this.app.vault.getFileByPath(path);
			if (!f || this.sealed.has(path)) return;
			await this.lockOnDisk(f);
			if (f.extension === 'md') await this.lockAttachmentsOf([f]);
		}).catch(() => { console.error('Could not lock a file moved into a locked folder'); this.lookSoon(); });
	}

	private queue<T>(fn: () => Promise<T>): Promise<T> {
		const next = this.work.then(fn);
		this.work = next.catch(() => undefined);
		return next;
	}

	/** Encrypt a note or attachment on disk. False when `settled` and it may still be being copied in. */
	private async lockOnDisk(f: TFile, settled = false): Promise<boolean> {
		this.requireKey();
		if (this.sealed.has(f.path)) return true;
		if (f.extension === 'md') {
			if (settled && Date.now() - f.stat.mtime < LOOK_AGAIN) return false;
			const text = await this.app.vault.read(f);
			// Reading it may have found it sealed.
			if (this.sealed.has(f.path)) return true;
			this.sealed.add(f.path);
			try { await this.app.vault.modify(f, text); } catch (e) { this.sealed.delete(f.path); throw e; }
			this.app.trigger('note-locked', f);
			return true;
		}
		const stat = await this.app.host.fs.lockFile(f.path, settled);
		if (!stat) return false;
		this.sealed.add(f.path);
		this.app.vault.rewritten(f, stat);
		return true;
	}

	private lookSoon(): void {
		if (!this.key || this.timer !== undefined) return;
		this.timer = window.setTimeout(() => { this.timer = undefined; void this.lockStrays(); }, LOOK_AGAIN);
	}

	/**
	 * Lock what should be locked and is not: files another app or device put in a locked folder, or left when Ragstone
	 * closed while it was locking one. Also finds attachments that are locked but not known to be (moved in Finder).
	 * `afresh` looks at every attachment again, as after unlocking.
	 */
	async lockStrays(afresh = false): Promise<void> {
		if (!this.key) return;
		if (afresh) for (const p of [...this.sealed]) if (!p.endsWith('.md')) this.sealed.delete(p);
		await this.queue(async () => {
			const { vault, host } = this.app;
			const unknown = vault.getFiles().filter((f) => !f.pending && !this.sealed.has(f.path));
			const attachments = unknown.filter((f) => f.extension !== 'md').map((f) => f.path);
			let found = false;
			for (let i = 0; i < attachments.length; i += 500) {
				for (const p of await host.fs.lockedFiles(attachments.slice(i, i + 500))) {
					if (!this.isEncrypted(p)) { this.attachments.add(p); found = true; }
					this.sealed.add(p);
				}
			}
			if (found) await this.save();
			let again = false;
			const notes: TFile[] = [];
			for (const f of unknown) {
				if (!this.key) return;
				if (this.sealed.has(f.path) || !this.isEncrypted(f.path) || vault.getFileByPath(f.path) !== f) continue;
				try {
					if (!(await this.lockOnDisk(f, true))) again = true;
					else if (f.extension === 'md') notes.push(f);
				} catch { again = true; console.error('Could not lock a file in a locked folder'); }
			}
			if (notes.length) await this.lockAttachmentsOf(notes);
			if (again) this.lookSoon();
		});
	}

	private onRename(f: TAbstractFile, old: string): void {
		if (f instanceof TFile) {
			if (this.sealed.delete(old)) this.sealed.add(f.path);
			if (f.extension !== 'md') {
				// It stays locked wherever it goes: listed by itself outside a locked folder, covered by the folder inside one.
				const listed = this.attachments.delete(old);
				const alone = !this.inLockedFolder(f.path) && (listed || this.sealed.has(f.path) || this.inLockedFolder(old));
				if (alone) this.attachments.add(f.path);
				if (alone || listed) void this.save();
			}
			this.onArrived(f.path);
			return;
		}
		// A folder: notes and locked folders under it move with it.
		for (const p of [...this.sealed]) if (p.startsWith(`${old}/`)) { this.sealed.delete(p); this.sealed.add(f.path + p.slice(old.length)); }
		if (this.lockFile) {
			const moved = this.lockFile.folders.map((x) => (x === old || x.startsWith(`${old}/`) ? f.path + x.slice(old.length) : x));
			if (moved.join('\n') !== this.lockFile.folders.join('\n')) { this.lockFile.folders = moved; void this.save(); }
		}
	}

	// --- keys --------------------------------------------------------------------------------------------

	/** Set up locking with a passphrase; returns the recovery key, to show once. */
	async setUp(passphrase: string): Promise<string> {
		if (this.lockFile) throw new Error('Encryption is already set up.');
		const { lock, key, recoveryKey } = await createLock(passphrase, this.iterations);
		this.lockFile = lock;
		await this.save();
		await this.take(key);
		return recoveryKey;
	}

	async unlock(passphrase: string): Promise<boolean> {
		if (!this.lockFile) return false;
		const key = await unlockWithPassphrase(this.lockFile, passphrase, this.minIterations);
		if (!key) return false;
		await this.take(key);
		return true;
	}

	async recover(recoveryKey: string, newPassphrase: string): Promise<boolean> {
		if (!this.lockFile) return false;
		const r = await recover(this.lockFile, recoveryKey, newPassphrase, this.minIterations);
		if (!r) return false;
		this.lockFile = r.lock;
		await this.save();
		await this.take(r.key);
		return true;
	}

	async changePassphrase(oldPassphrase: string, newPassphrase: string): Promise<boolean> {
		if (!this.lockFile) return false;
		const next = await changePassphrase(this.lockFile, oldPassphrase, newPassphrase, this.minIterations);
		if (!next) return false;
		this.lockFile = next;
		await this.save();
		return true;
	}

	/** Lock now: listeners save and close what is open ('before-lock'), then the key is forgotten. */
	async lock(): Promise<void> {
		if (!this.key) return;
		const waits: Promise<unknown>[] = [];
		this.trigger('before-lock', (p: Promise<unknown>) => waits.push(p));
		await Promise.allSettled(waits);
		this.key = null;
		window.clearTimeout(this.timer);
		this.timer = undefined;
		await this.app.host.fs.setLockKey(null);
		this.trigger('locked');
	}

	/** Ask the user to unlock (true when unlocked, or already). */
	async requestUnlock(): Promise<boolean> {
		if (this.key) return true;
		if (!this.lockFile || !this.prompt) return false;
		return this.prompt();
	}

	// --- locking notes and folders -----------------------------------------------------------------------

	private requireKey(): void {
		if (!this.lockFile) throw new Error('Set up encryption first.');
		if (!this.key) throw new LockedError('Unlock Ragstone first.');
	}

	private users(): Map<string, string[]> {
		const out = new Map<string, string[]>();
		for (const [note, links] of Object.entries(this.app.metadataCache.resolvedLinks)) {
			for (const to of Object.keys(links)) out.set(to, [...(out.get(to) ?? []), note]);
		}
		return out;
	}

	/** The attachments `notes` link to or show (and a recording's captions). */
	private attachmentsOf(notes: TFile[]): TFile[] {
		const { vault, metadataCache } = this.app;
		const out = new Set<TFile>();
		for (const n of notes) {
			for (const to of Object.keys(metadataCache.resolvedLinks[n.path] ?? {})) {
				const f = vault.getFileByPath(to);
				if (!f || !isAttachment(f.name)) continue;
				out.add(f);
				const captions = isMedia(f.name) ? vault.getFileByPath(f.path.replace(/[^.]+$/, 'vtt')) : null;
				if (captions) out.add(captions);
			}
		}
		return [...out];
	}

	/** Lock the attachments of `notes` (locked by now) that no readable note uses, where they are. Runs in the queue. */
	private async lockAttachmentsOf(notes: TFile[]): Promise<LockResult> {
		const users = this.users();
		const result: LockResult = { attachments: 0, moved: 0, shared: [] };
		for (const f of this.attachmentsOf(notes)) {
			if (this.isEncrypted(f.path)) continue;
			if ((users.get(f.path) ?? []).some((n) => !this.isEncrypted(n))) { result.shared.push(f); continue; }
			await this.lockListed(f);
			result.attachments++;
		}
		return result;
	}

	/** Take the locks off the attachments of `notes` (readable by now) that were locked by themselves and no locked note uses. */
	private async unlockAttachmentsOf(notes: TFile[]): Promise<void> {
		const users = this.users();
		for (const f of this.attachmentsOf(notes)) {
			if (this.attachments.has(f.path) && !(users.get(f.path) ?? []).some((n) => this.isEncrypted(n))) await this.decryptAttachment(f);
		}
	}

	/** Encrypt a note on disk, and the attachments only locked notes use. */
	async encryptNote(file: TFile): Promise<LockResult> {
		this.requireKey();
		if (file.extension !== 'md') return { attachments: 0, moved: 0, shared: [] };
		return this.queue(async () => { await this.lockOnDisk(file); return this.lockAttachmentsOf([file]); });
	}

	/** Decrypt a note on disk for good (not inside a locked folder: remove the folder's lock instead), and its attachments. */
	async decryptNote(file: TFile): Promise<void> {
		this.requireKey();
		if (this.inLockedFolder(file.path)) throw new Error('This note is in an encrypted folder: decrypt the folder instead.');
		if (!this.sealed.has(file.path)) return;
		await this.queue(() => this.openOnDisk(file));
		await this.unlockAttachmentsOf([file]);
	}

	private async openOnDisk(file: TFile): Promise<void> {
		const text = await this.app.vault.read(file);
		this.sealed.delete(file.path);
		try {
			await this.app.vault.modify(file, text);
		} catch (e) {
			this.sealed.add(file.path);
			throw e;
		}
	}

	/** Make a locked note's new attachment at `path` with `make`: locked from the start. */
	async makeAttachment(path: string, make: () => Promise<TFile>): Promise<TFile> {
		this.requireKey();
		if (this.isEncrypted(path)) return make();
		this.attachments.add(path);
		try {
			await this.save();
			return await make();
		} catch (e) {
			this.attachments.delete(path);
			await this.save();
			throw e;
		}
	}

	/** Encrypt an attachment on disk. */
	async encryptAttachment(file: TFile): Promise<void> {
		this.requireKey();
		await this.queue(() => this.lockListed(file));
	}

	private async lockListed(file: TFile): Promise<void> {
		const listed = this.isEncrypted(file.path);
		// Listed first: stopped half-way, it is locked at the next unlock.
		if (!listed) { this.attachments.add(file.path); await this.save(); }
		try {
			await this.lockOnDisk(file);
		} catch (e) {
			if (!listed) { this.attachments.delete(file.path); await this.save(); }
			throw e;
		}
		this.app.trigger('attachment-lock', file);
	}

	/** Decrypt an attachment on disk for good (not inside a locked folder). */
	async decryptAttachment(file: TFile): Promise<void> {
		this.requireKey();
		if (this.inLockedFolder(file.path)) throw new Error('This file is in an encrypted folder: decrypt the folder instead.');
		await this.queue(async () => {
			this.app.vault.rewritten(file, await this.app.host.fs.unlockFile(file.path));
			this.sealed.delete(file.path);
			this.attachments.delete(file.path);
			await this.save();
		});
		this.app.trigger('attachment-lock', file);
	}

	private filesIn(folder: TFolder): TFile[] {
		return folder.children.flatMap((c) => (c instanceof TFolder ? this.filesIn(c) : c instanceof TFile ? [c] : []));
	}

	// --- attachments that go with their notes ------------------------------------------------------------

	/** The outermost locked folder `path` is in. */
	private lockedFolder(path: string): string | null {
		return (this.lockFile?.folders ?? []).filter((f) => path.startsWith(`${f}/`)).sort((a, b) => a.length - b.length)[0] ?? null;
	}

	/** Moving `file` to `to` takes notes into or out of a locked folder: where each goes. */
	private notesMoving(file: TAbstractFile, to: string): MovedNote[] {
		const notes = file instanceof TFolder ? this.filesIn(file) : file instanceof TFile ? [file] : [];
		return notes.filter((n) => n.extension === 'md').flatMap((n) => {
			const was = this.lockedFolder(n.path);
			// Its locked folder moves with it.
			if (was !== null && (was === file.path || was.startsWith(`${file.path}/`))) return [];
			const dest = to + n.path.slice(file.path.length);
			const now = this.lockedFolder(dest);
			return was === now ? [] : [{ from: n.path, to: dest, was, now }];
		});
	}

	private toBring(notes: MovedNote[]): ToBring {
		const { vault, metadataCache } = this.app;
		const { move, shared } = companions(notes, {
			links: metadataCache.resolvedLinks,
			isAttachment,
			lockedFolder: (p) => this.lockedFolder(p),
			isEncrypted: (p) => this.isEncrypted(p),
		});
		const files = (paths: string[]) => paths.map((p) => vault.getFileByPath(p)).filter((f) => f !== null);
		return {
			files: move.flatMap((c) => files([c.path]).map((file) => ({ file, with: c }))),
			shared: files(shared),
			into: notes.some((n) => n.now !== null),
		};
	}

	/**
	 * The attachments to bring when `file` moves to `to`, asked before it moves, while its links still lead to them.
	 * Asks to unlock first if a locked folder is entered or left: which attachments are a note's is known only then.
	 */
	async beforeBring(file: TAbstractFile, to: string): Promise<ToBring> {
		const dest = normalizePath(to);
		let notes = this.notesMoving(file, dest);
		if (notes.length && !this.key) {
			if (!(await this.requestUnlock())) throw new LockedError('Unlock Ragstone to move notes into or out of an encrypted folder.');
			await this.app.learnt;
			notes = this.notesMoving(file, dest);
		}
		const bring = this.toBring(notes);
		// What is in the folder that moves goes with it.
		const inside = (f: TFile) => f === file || f.path.startsWith(`${file.path}/`);
		return { ...bring, files: bring.files.filter((b) => !inside(b.file)), shared: bring.shared.filter((f) => !inside(f)) };
	}

	/** Move the attachments of `b` to where their notes are now. They stay encrypted, or are encrypted as they arrive. */
	async bring(b: ToBring): Promise<Brought> {
		const { vault } = this.app;
		const out: Brought = { moved: [], failed: [], shared: b.shared, into: b.into };
		for (const { file, with: c } of b.files) {
			let folder = attachmentFolder(this.app, c.note);
			if (c.now !== null && folder !== c.now && !folder.startsWith(`${c.now}/`)) folder = `${c.now}/attachments`;
			// A recording's captions are found by its name, so they keep the same one.
			const captions = isMedia(file.name) ? vault.getFileByPath(file.path.replace(/[^.]+$/, 'vtt')) : null;
			const at = (f: TFile, n: number) => normalizePath(`${folder ? `${folder}/` : ''}${f.basename}${n ? ` ${n}` : ''}.${f.extension}`);
			const group = captions ? [file, captions] : [file];
			let n = 0;
			while (group.some((f) => { const there = vault.getAbstractFileByPath(at(f, n)); return there && there !== f; })) n++;
			for (const f of group) {
				try { await vault.rename(f, at(f, n)); if (!out.moved.includes(f)) out.moved.push(f); } catch { out.failed.push(f); }
			}
		}
		return out;
	}

	/**
	 * Copy an attachment to `to` (a free path) readable, for an export. Copied as it is on disk, then decrypted
	 * there by the host, so any size works.
	 */
	async copyReadable(file: TFile, to: string): Promise<TFile> {
		if (this.isEncrypted(file.path)) this.requireKey();
		const copy = await this.app.vault.copy(file, to);
		if (this.isEncrypted(copy.path)) await this.decryptAttachment(copy);
		return copy;
	}

	/** Lock a folder: every note and attachment in it now, and new ones; attachments elsewhere that only its notes use move into it. */
	async encryptFolder(folder: TFolder): Promise<LockResult> {
		this.requireKey();
		const lf = this.lockFile!;
		if (!lf.folders.includes(folder.path)) lf.folders = [...lf.folders.filter((x) => !x.startsWith(`${folder.path}/`)), folder.path];
		const files = this.filesIn(folder);
		for (const f of files) this.attachments.delete(f.path);
		await this.save();
		const result: LockResult = { attachments: 0, moved: 0, shared: [] };
		const failed: string[] = [];
		for (const f of files) {
			if (f.pending || this.sealed.has(f.path)) continue;
			// One that cannot be locked now does not stop the rest.
			try { await this.queue(() => this.lockOnDisk(f)); if (f.extension !== 'md') result.attachments++; } catch { failed.push(f.name); }
		}
		// Locked where they are first, then moved in.
		const notes = files.filter((f) => f.extension === 'md');
		const others = await this.queue(() => this.lockAttachmentsOf(notes));
		const brought = await this.app.fileManager.bringAttachments({ ...this.toBring(notes.map((n) => ({ from: n.path, to: n.path, was: null, now: this.lockedFolder(n.path) }))), shared: [] });
		this.app.trigger('attachment-lock', null);
		if (failed.length) {
			this.lookSoon();
			throw new Error(`These could not be encrypted yet, and can still be read by other apps: ${failed.join(', ')}. Ragstone will try again while it is unlocked.`);
		}
		return { attachments: result.attachments + others.attachments, moved: brought.moved.length, shared: others.shared };
	}

	/** Remove a folder's lock: what it holds is decrypted (unless another locked folder holds it). */
	async decryptFolder(folder: TFolder): Promise<void> {
		this.requireKey();
		const lf = this.lockFile!;
		lf.folders = lf.folders.filter((x) => x !== folder.path);
		const files = this.filesIn(folder).filter((f) => !this.inLockedFolder(f.path));
		const attachments = files.filter((f) => f.extension !== 'md');
		// Listed by themselves until each is done: stopped half-way, the rest are still known to be locked.
		for (const f of attachments) this.attachments.add(f.path);
		await this.save();
		for (const f of attachments) await this.decryptAttachment(f);
		const notes = files.filter((f) => f.extension === 'md');
		for (const f of notes) if (this.sealed.has(f.path)) await this.queue(() => this.openOnDisk(f));
		await this.unlockAttachmentsOf(notes);
	}
}
