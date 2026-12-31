import { Events, type EventRef } from './events';
import { TAbstractFile, TFile, TFolder } from './files';
import { type HostBridge, type HostEntry, type HostFsEvent, type HostStat, isLockedFile } from './host';
import { normalizePath } from './util';
import { isImage } from './attachments';
import type { VaultCrypt } from './lock/service';
import { lockedPicture } from './lock/picture';

/** Direct access to files by path, including hidden folders the vault does not index. */
export class DataAdapter {
	constructor(private host: HostBridge) {}

	getName(): string { return this.host.vault?.name ?? ''; }
	getBasePath(): string { return this.host.vault?.path ?? ''; }

	exists(path: string): Promise<boolean> { return this.host.fs.exists(rel(path)); }
	async stat(path: string): Promise<HostStat | null> { return this.host.fs.stat(rel(path)); }
	read(path: string): Promise<string> { return this.host.fs.read(rel(path)); }
	readBinary(path: string): Promise<ArrayBuffer> { return this.host.fs.readBinary(rel(path)); }
	async write(path: string, data: string): Promise<void> { await this.host.fs.write(rel(path), data); }
	async writeBinary(path: string, data: ArrayBuffer): Promise<void> { await this.host.fs.writeBinary(rel(path), data); }
	async append(path: string, data: string): Promise<void> { await this.host.fs.append(rel(path), data); }
	async process(path: string, fn: (data: string) => string): Promise<string> {
		const next = fn(await this.read(path));
		await this.write(path, next);
		return next;
	}
	mkdir(path: string): Promise<void> { return this.host.fs.mkdir(rel(path)); }
	list(path: string): Promise<{ files: string[]; folders: string[] }> { return this.host.fs.list(rel(path)); }
	remove(path: string): Promise<void> { return this.host.fs.remove(rel(path)); }
	rmdir(path: string, recursive: boolean): Promise<void> { return this.host.fs.rmdir(rel(path), recursive); }
	rename(from: string, to: string): Promise<void> { return this.host.fs.rename(rel(from), rel(to)); }
	copy(from: string, to: string): Promise<void> { return this.host.fs.copy(rel(from), rel(to)); }
	trashSystem(path: string): Promise<boolean> { return this.host.fs.trash(rel(path)); }
}

function rel(path: string): string {
	const p = normalizePath(path);
	return p === '/' ? '' : p;
}

function parentOf(path: string): string {
	const i = path.lastIndexOf('/');
	return i === -1 ? '/' : path.slice(0, i);
}

/**
 * Where to keep your version of a note that changed on another device while you edited it:
 * "Torts/Duty of care (conflict 2026-11-27 10.32).md" beside it, numbered if that is taken.
 */
export function conflictCopyPath(path: string, when: Date, taken: (p: string) => boolean): string {
	const slash = path.lastIndexOf('/');
	const dir = slash === -1 ? '' : path.slice(0, slash + 1);
	const name = path.slice(slash + 1);
	const dot = name.lastIndexOf('.');
	const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
	const two = (n: number) => String(n).padStart(2, '0');
	const stamp = `${when.getFullYear()}-${two(when.getMonth() + 1)}-${two(when.getDate())} ${two(when.getHours())}.${two(when.getMinutes())}`;
	for (let n = 1; ; n++) {
		const candidate = `${dir}${base} (conflict ${stamp}${n === 1 ? '' : ` ${n}`})${ext}`;
		if (!taken(candidate)) return candidate;
	}
}

function isHidden(path: string): boolean {
	return path.split('/').some((seg) => seg.startsWith('.'));
}

/**
 * The vault's files and folders, kept in step with the disk. Hidden files and folders (names starting
 * with ".") are not indexed: reach them through `adapter`.
 */
export class Vault extends Events {
	readonly adapter: DataAdapter;
	private files = new Map<string, TAbstractFile>();
	private root: TFolder;
	private cache = new Map<string, string>();
	/** mtimes of our own writes, so the watcher's echo of them is ignored. */
	private written = new Map<string, number>();
	/** Paths that have gone, or been renamed from, so a late report that one is there is checked (`stillGone`). */
	private went = new Set<string>();
	configDir = '.ragstone';
	private config: Record<string, unknown> = {};

	constructor(private host: HostBridge) {
		super();
		this.adapter = new DataAdapter(host);
		this.root = new TFolder('/');
		this.root.vault = this;
		this.files.set('/', this.root);
	}

	getName(): string { return this.host.vault?.name ?? ''; }

	/** Read the whole tree from disk. */
	async load(): Promise<void> {
		const entries = await this.host.fs.tree('');
		entries.sort((a, b) => a.path.split('/').length - b.path.split('/').length);
		for (const e of entries) this.addEntry(e, false);
		this.host.onFsEvents((events) => { void this.onExternal(events); });
	}

	setConfigValues(config: Record<string, unknown>): void { this.config = config; }
	getConfig(key: string): unknown { return this.config[key]; }

	// ---------------------------------------------------------------------------------------------
	// Lookup

	getRoot(): TFolder { return this.root; }

	getAbstractFileByPath(path: string): TAbstractFile | null {
		return this.files.get(normalizePath(path)) ?? null;
	}

	getFileByPath(path: string): TFile | null {
		const f = this.getAbstractFileByPath(path);
		return f instanceof TFile ? f : null;
	}

	getFolderByPath(path: string): TFolder | null {
		const f = this.getAbstractFileByPath(path);
		return f instanceof TFolder ? f : null;
	}

	getAllLoadedFiles(): TAbstractFile[] { return [...this.files.values()]; }
	getFiles(): TFile[] { return [...this.files.values()].filter((f): f is TFile => f instanceof TFile); }
	getMarkdownFiles(): TFile[] { return this.getFiles().filter((f) => f.extension === 'md'); }
	getAllFolders(includeRoot = false): TFolder[] {
		return [...this.files.values()].filter((f): f is TFolder => f instanceof TFolder && (includeRoot || !f.isRoot()));
	}

	// ---------------------------------------------------------------------------------------------
	// Reading

	/** Locked notes and attachments (lock/service.ts): decrypts on read, encrypts on write. */
	crypt: VaultCrypt | null = null;

	async read(file: TFile): Promise<string> {
		const path = file.path;
		let raw: string;
		try { raw = await this.host.fs.read(path); } catch (e) {
			// On its way out or to another name: gone from the disk before the app knows. Once that is done, a renamed note is
			// read where it now is, and whoever asked for a deleted one finds it gone (not a failure).
			await Promise.allSettled([...this.leaving].filter(([p]) => path === p || path.startsWith(`${p}/`)).map(([, done]) => done));
			if (file.path !== path) return this.read(file);
			throw this.refusal(file, e);
		}
		const text = this.crypt ? await this.crypt.onRead(file.path, raw) : raw;
		this.cache.set(file.path, text);
		return text;
	}

	/** Write text to `path`: sealed when the note is locked, or as a locked attachment when it is not a note. */
	private async writeText(path: string, data: string): Promise<HostStat> {
		if (this.crypt && !path.endsWith('.md') && this.crypt.onWriteFile(path)) return this.host.fs.writeBinary(path, new TextEncoder().encode(data).buffer as ArrayBuffer, true);
		return this.host.fs.write(path, this.crypt ? await this.crypt.onWrite(path, data) : data);
	}

	/** Why a file could not be read: the host has no key for a locked attachment (which locking then knows of). */
	private refusal(file: TFile, e: unknown): unknown {
		return this.crypt && isLockedFile(e) ? this.crypt.onRefused(file.path) : e;
	}

	/** The host rewrote `file` (locked, or its lock taken off): nothing in it changed, so nobody is told. */
	rewritten(file: TFile, stat: HostStat): void {
		this.written.set(file.path, stat.mtime);
		file.stat = { ctime: stat.ctime, mtime: stat.mtime, size: stat.size };
	}

	/** Drop a note's text from memory (a locked note, after locking). */
	forget(file: TFile): void {
		this.cache.delete(file.path);
	}

	async cachedRead(file: TFile): Promise<string> {
		const hit = this.cache.get(file.path);
		return hit !== undefined ? hit : this.read(file);
	}

	async readBinary(file: TFile): Promise<ArrayBuffer> {
		try { return await this.host.fs.readBinary(file.path); } catch (e) { throw this.refusal(file, e); }
	}

	/** The address of a picture, recording or PDF, for an element's `src`. A picture that is locked now is a drawing of a lock. */
	getResourcePath(file: TFile): string {
		if (this.crypt?.isLocked(file.path) && isImage(file.name)) return lockedPicture(file.path);
		return `ragstone://app/vault/${file.path.split('/').map(encodeURIComponent).join('/')}?${file.stat.mtime}`;
	}

	// ---------------------------------------------------------------------------------------------
	// Writing

	private assertFree(path: string) {
		if (this.files.has(path)) throw new Error(`File already exists: ${path}`);
	}

	private async ensureFolder(path: string): Promise<TFolder> {
		if (path === '/' || path === '') return this.root;
		const existing = this.files.get(path);
		if (existing instanceof TFolder) return existing;
		if (existing) throw new Error(`Not a folder: ${path}`);
		await this.ensureFolder(parentOf(path));
		await this.host.fs.mkdir(path);
		const stat = await this.host.fs.stat(path);
		const folder = this.addEntry({ path, type: 'folder', size: 0, mtime: stat?.mtime ?? Date.now(), ctime: stat?.ctime ?? Date.now() }, true);
		return folder as TFolder;
	}

	async create(path: string, data: string): Promise<TFile> {
		const p = normalizePath(path);
		this.assertFree(p);
		await this.ensureFolder(parentOf(p));
		const stat = await this.writeText(p, data);
		this.written.set(p, stat.mtime);
		this.cache.set(p, data);
		return this.addEntry({ path: p, ...stat }, true) as TFile;
	}

	async createBinary(path: string, data: ArrayBuffer): Promise<TFile> {
		const p = normalizePath(path);
		// A note's bytes: sealed as a note is.
		if (p.endsWith('.md') && this.crypt?.isEncrypted(p)) return this.create(p, new TextDecoder().decode(data));
		this.assertFree(p);
		await this.ensureFolder(parentOf(p));
		const stat = await this.host.fs.writeBinary(p, data, this.crypt?.onWriteFile(p) ?? false);
		this.written.set(p, stat.mtime);
		return this.addEntry({ path: p, ...stat }, true) as TFile;
	}

	async createFolder(path: string): Promise<TFolder> {
		const p = normalizePath(path);
		this.assertFree(p);
		return this.ensureFolder(p);
	}

	async modify(file: TFile, data: string): Promise<void> {
		const stat = await this.writeText(file.path, data);
		this.written.set(file.path, stat.mtime);
		this.cache.set(file.path, data);
		file.stat = { ctime: stat.ctime, mtime: stat.mtime, size: stat.size };
		this.trigger('modify', file);
	}

	async modifyBinary(file: TFile, data: ArrayBuffer): Promise<void> {
		if (file.extension === 'md' && this.crypt?.isEncrypted(file.path)) return this.modify(file, new TextDecoder().decode(data));
		const stat = await this.host.fs.writeBinary(file.path, data, this.crypt?.onWriteFile(file.path) ?? false);
		this.written.set(file.path, stat.mtime);
		this.cache.delete(file.path);
		file.stat = { ctime: stat.ctime, mtime: stat.mtime, size: stat.size };
		this.trigger('modify', file);
	}

	async append(file: TFile, data: string): Promise<void> {
		// A locked file is sealed as a whole: append by rewriting it.
		if (this.crypt?.isEncrypted(file.path)) { await this.modify(file, (await this.read(file)) + data); return; }
		const stat = await this.host.fs.append(file.path, data);
		this.written.set(file.path, stat.mtime);
		this.cache.delete(file.path);
		file.stat = { ctime: stat.ctime, mtime: stat.mtime, size: stat.size };
		this.trigger('modify', file);
	}

	/**
	 * Keep `text` (your version of `file`) as a conflict copy beside it, when the host refused to save it because the
	 * file changed on disk meanwhile. A locked note's copy is locked too.
	 */
	async saveConflictCopy(file: TFile, text: string, when = new Date()): Promise<TFile> {
		const p = conflictCopyPath(file.path, when, (c) => this.files.has(c));
		this.crypt?.onCopy(file.path, p);
		return this.create(p, text);
	}

	/** Change a file's text with `fn`, from its current content on disk. */
	async process(file: TFile, fn: (data: string) => string): Promise<string> {
		const before = await this.read(file);
		const after = fn(before);
		if (after !== before) await this.modify(file, after);
		return after;
	}

	/** Files and folders being deleted or renamed on the disk, by the path they are leaving (see `read`). */
	private readonly leaving = new Map<string, Promise<unknown>>();

	private async whileLeaving(path: string, work: () => Promise<void>): Promise<void> {
		const done = work();
		this.leaving.set(path, done);
		try { await done; } finally { if (this.leaving.get(path) === done) this.leaving.delete(path); }
	}

	delete(file: TAbstractFile, force = true): Promise<void> {
		return this.whileLeaving(file.path, () => this.remove(file, force));
	}

	private async remove(file: TAbstractFile, force: boolean): Promise<void> {
		if (file instanceof TFolder) await this.host.fs.rmdir(file.path, force);
		else await this.host.fs.remove(file.path);
		this.removeEntry(file);
	}

	/** Move to the system trash (or delete when that fails and `system` is false). */
	trash(file: TAbstractFile, system = true): Promise<void> {
		return this.whileLeaving(file.path, async () => {
			const ok = system ? await this.host.fs.trash(file.path) : false;
			if (!ok) await this.remove(file, true);
			else this.removeEntry(file);
		});
	}

	async rename(file: TAbstractFile, newPath: string): Promise<void> {
		const to = normalizePath(newPath);
		if (to === file.path) return;
		this.assertFree(to);
		this.crypt?.beforeMove(file, to);
		await this.ensureFolder(parentOf(to));
		await this.whileLeaving(file.path, async () => {
			await this.host.fs.rename(file.path, to);
			this.moveEntry(file, to);
		});
		// Moved into a locked folder: locked on disk before the move counts as done.
		await this.crypt?.settled();
	}

	async copy(file: TFile, newPath: string): Promise<TFile> {
		const to = normalizePath(newPath);
		this.assertFree(to);
		this.crypt?.beforeMove(file, to);
		await this.host.fs.copy(file.path, to);
		this.crypt?.onCopy(file.path, to);
		const stat = await this.host.fs.stat(to);
		const copy = this.addEntry({ path: to, type: 'file', size: stat?.size ?? 0, mtime: stat?.mtime ?? Date.now(), ctime: stat?.ctime ?? Date.now() }, true) as TFile;
		this.crypt?.onArrived(to);
		await this.crypt?.settled();
		return copy;
	}

	// ---------------------------------------------------------------------------------------------
	// Index

	private addEntry(e: HostEntry, notify: boolean): TAbstractFile {
		const existing = this.files.get(e.path);
		if (existing) return existing;
		const parentPath = parentOf(e.path);
		let parent = this.files.get(parentPath);
		if (!(parent instanceof TFolder)) {
			parent = this.addEntry({ path: parentPath, type: 'folder', size: 0, mtime: e.mtime, ctime: e.ctime }, notify);
		}
		this.went.delete(e.path);
		const f = e.type === 'folder' ? new TFolder(e.path) : new TFile(e.path);
		f.vault = this;
		if (f instanceof TFile) {
			f.stat = { ctime: e.ctime, mtime: e.mtime, size: e.size };
			if (e.pending) f.pending = true;
		}
		f.parent = parent as TFolder;
		(parent as TFolder).children.push(f);
		this.files.set(e.path, f);
		if (notify) this.trigger('create', f);
		return f;
	}

	private removeEntry(f: TAbstractFile) {
		if (!this.files.has(f.path)) return;
		if (f instanceof TFolder) for (const c of [...f.children]) this.removeEntry(c);
		this.files.delete(f.path);
		this.cache.delete(f.path);
		this.written.delete(f.path);
		this.went.add(f.path);
		if (f.parent) f.parent.children = f.parent.children.filter((c) => c !== f);
		this.trigger('delete', f);
	}

	private moveEntry(f: TAbstractFile, to: string) {
		const old = f.path;
		const newParent = this.files.get(parentOf(to)) as TFolder;
		if (f.parent) f.parent.children = f.parent.children.filter((c) => c !== f);
		f.parent = newParent;
		newParent.children.push(f);
		const moves: [TAbstractFile, string][] = [];
		const visit = (x: TAbstractFile, path: string) => {
			moves.push([x, x.path]);
			this.went.add(x.path);
			this.went.delete(path);
			this.files.delete(x.path);
			const cached = this.cache.get(x.path);
			this.cache.delete(x.path);
			x.setPath(path);
			this.files.set(path, x);
			if (cached !== undefined) this.cache.set(path, cached);
			if (x instanceof TFolder) for (const c of x.children) visit(c, `${path}/${c.name}`);
		};
		visit(f, to);
		for (const [x, oldPath] of moves) this.trigger('rename', x, oldPath);
		void old;
	}

	/** Re-read the folder tree from disk and apply any additions, edits or deletions the watcher missed. */
	async rescan(): Promise<{ added: number; modified: number; removed: number }> {
		const entries = await this.host.fs.tree('');
		const disk = new Map<string, HostEntry>();
		for (const e of entries) {
			const p = normalizePath(e.path);
			if (p === '/' || isHidden(p)) continue;
			disk.set(p, { ...e, path: p });
		}
		let added = 0;
		let modified = 0;
		let removed = 0;

		// Remove entries no longer on disk (or whose type flipped between file and folder), deepest first.
		const gone = [...this.files.values()]
			.filter((f) => {
				if (f.path === '/') return false;
				const next = disk.get(f.path);
				return !next || (f instanceof TFile) !== (next.type === 'file');
			})
			.sort((a, b) => b.path.split('/').length - a.path.split('/').length);
		for (const f of gone) {
			if (!this.files.has(f.path) || (!disk.has(f.path) && await this.madeAgain(f))) continue;
			if (f instanceof TFile) removed++;
			this.removeEntry(f);
		}

		// Add new entries shallowest first, and mark files whose mtime, size or pending state changed.
		const sorted = [...disk.values()].sort((a, b) => a.path.split('/').length - b.path.split('/').length);
		for (const e of sorted) {
			const known = this.files.get(e.path);
			if (!known) {
				if (await this.stillGone(e.path)) continue;
				this.addEntry(e, true);
				if (e.type === 'file') added++;
				continue;
			}
			if (known instanceof TFile && e.type === 'file') {
				const arrived = !!known.pending && !e.pending;
				if (e.pending) known.pending = true;
				else delete known.pending;
				const sameSize = known.stat.size === e.size;
				if (!arrived && sameSize && (this.written.get(e.path) === e.mtime || known.stat.mtime === e.mtime)) continue;
				known.stat = { ctime: e.ctime, mtime: e.mtime, size: e.size };
				this.cache.delete(e.path);
				this.trigger('modify', known);
				modified++;
			}
		}
		return { added, modified, removed };
	}

	/**
	 * Whether something reported gone is there after all: the host may look at the disk between a note being deleted and made
	 * again (or before one is first made), and its report comes after. Forgotten, the note would be made afresh over
	 * what is in it. Only what the app wrote can be so, and folders, which hold it.
	 */
	private async madeAgain(f: TAbstractFile): Promise<boolean> {
		if (f instanceof TFile && !this.written.has(f.path)) return false;
		return !!(await this.host.fs.stat(f.path).catch(() => null));
	}

	/** The other way about: a path reported there that went since the host looked. Listed again, it would be a ghost. */
	private async stillGone(path: string): Promise<boolean> {
		return this.went.has(path) && !(await this.host.fs.stat(path).catch(() => null));
	}

	/** Changes made outside the app (or echoes of ours, which are ignored). */
	private async onExternal(events: HostFsEvent[]) {
		for (const ev of events) {
			const path = normalizePath(ev.path);
			if (path === '/' || isHidden(path)) continue;
			const known = this.files.get(path);
			if (!ev.stat) {
				if (known && !(await this.madeAgain(known))) this.removeEntry(known);
				continue;
			}
			if (!known) {
				if (await this.stillGone(path)) continue;
				if (ev.stat.type === 'folder') {
					this.addEntry({ path, ...ev.stat }, true);
					for (const e of (await this.host.fs.tree(path)).sort((a, b) => a.path.length - b.path.length)) this.addEntry(e, true);
				} else {
					this.addEntry({ path, ...ev.stat }, true);
				}
				continue;
			}
			if (known instanceof TFile && ev.stat.type === 'file') {
				// A file that finished downloading counts as changed even if its time did not.
				const arrived = !!known.pending && !ev.stat.pending;
				if (ev.stat.pending) known.pending = true;
				else delete known.pending;
				const sameSize = known.stat.size === ev.stat.size;
				if (!arrived && sameSize && (this.written.get(path) === ev.stat.mtime || known.stat.mtime === ev.stat.mtime)) continue;
				known.stat = { ctime: ev.stat.ctime, mtime: ev.stat.mtime, size: ev.stat.size };
				this.cache.delete(path);
				this.trigger('modify', known);
			}
		}
	}

	override on(name: 'create' | 'modify' | 'delete', callback: (file: TAbstractFile) => unknown, ctx?: unknown): EventRef;
	override on(name: 'rename', callback: (file: TAbstractFile, oldPath: string) => unknown, ctx?: unknown): EventRef;
	override on(name: string, callback: (...data: any[]) => unknown, ctx?: unknown): EventRef;
	override on(name: string, callback: (...data: any[]) => unknown, ctx?: unknown): EventRef {
		return super.on(name, callback, ctx);
	}

	static recurseChildren(root: TFolder, cb: (file: TAbstractFile) => unknown): void {
		const stack: TAbstractFile[] = [root];
		while (stack.length) {
			const f = stack.pop()!;
			cb(f);
			if (f instanceof TFolder) stack.push(...f.children);
		}
	}
}
