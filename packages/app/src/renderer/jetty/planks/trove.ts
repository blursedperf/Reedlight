/**
 * Trove (Mod+1, the first plank in every layout): the trove itself: what is in it, its lock status (locking comes in its own phase),
 * exporting a note with a confirmation step and redaction, and the trove-wide tools.
 */
import { type App, type JettyPlank, MarkdownRenderer, Component, Modal, Notice, Setting, TFile, TFolder, formatHotkey, isMedia, exportedNotice } from '@reedlight/api';
import type { ActionItem, Jetty } from '../jetty';
import { archiveRoot, noteActions, pluginFileActions } from '../actions';
import { NameModal, NewNoteModal, notePlaces, placeName } from '../../dialogs';
import { openFileIn } from '../providers';
import { stashesStore } from '../../stashes-store';
import { byName, stashTagActions } from './stashes';
import { row, section } from './common';
import { draggablePath, dropIntoFolder } from '../drag';
import { CompareModal, conflictsStore, savedWhen } from '../../conflicts';

export interface RedactOptions { comments: boolean; frontmatter: boolean; words: string[] }

/** Apply the export's redaction: drop comments and frontmatter, black out listed words or phrases. */
export function redact(text: string, o: RedactOptions): string {
	let out = text;
	if (o.frontmatter) out = out.replace(/^---\n[\s\S]*?\n---\n?/, '');
	if (o.comments) out = out.replace(/%%[\s\S]*?(?:%%|$)/g, '').replace(/<!--[\s\S]*?-->/g, '');
	for (const w of o.words.map((x) => x.trim()).filter(Boolean)) {
		const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
		out = out.replace(re, (m) => '█'.repeat(Math.max(3, m.length)));
	}
	return out;
}

/** Export one note as Markdown or HTML into Exports/, after showing exactly what will happen. */
class ExportModal extends Modal {
	private format: 'md' | 'html' = 'md';
	private opts: RedactOptions = { comments: true, frontmatter: false, words: [] };

	constructor(app: App, private file: TFile) {
		super(app);
		this.setTitle(`Export “${file.basename}”`);
	}

	private get target(): string { return `Exports/${this.file.basename}.${this.format}`; }

	override onOpen(): void {
		const { contentEl } = this;
		const where = contentEl.createEl('p', { cls: 'setting-item-description' });
		const say = () => where.setText(`Writes ${this.target} in this trove${this.app.vault.getFileByPath(this.target) ? ', replacing the earlier export' : ''}. Nothing leaves this computer.`);
		say();
		if (this.app.isEncrypted(this.file)) contentEl.createEl('p', { cls: 'lock-error', text: 'This note is locked. The export will not be encrypted: anyone who can open it can read it.' });
		new Setting(contentEl).setName('Format').addDropdown((d) => d.addOption('md', 'Markdown').addOption('html', 'HTML').setValue(this.format).onChange((v) => { this.format = v as 'md' | 'html'; say(); }));
		new Setting(contentEl).setName('Remove comments').setDesc('%% comments %% and HTML comments.').addToggle((t) => t.setValue(this.opts.comments).onChange((v) => { this.opts.comments = v; }));
		new Setting(contentEl).setName('Remove properties').setDesc('The frontmatter at the top.').addToggle((t) => t.setValue(this.opts.frontmatter).onChange((v) => { this.opts.frontmatter = v; }));
		new Setting(contentEl).setName('Redact').setDesc('Names or phrases to black out, one per line (not case-sensitive).')
			.addTextArea((t) => t.setPlaceholder('Client name\nAddress').onChange((v) => { this.opts.words = v.split('\n'); }));
		const buttons = contentEl.createDiv({ cls: 'modal-button-container' });
		buttons.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
		const go = buttons.createEl('button', { cls: 'mod-cta', text: 'Export' });
		go.addEventListener('click', () => { void this.run(); });
	}

	private async run(): Promise<void> {
		const text = redact(await this.app.vault.read(this.file), this.opts);
		let data = text;
		if (this.format === 'html') {
			const el = createDiv();
			const c = new Component();
			c.load();
			await MarkdownRenderer.render(this.app, text, el, this.file.path, c);
			c.unload();
			const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
			data = `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${esc(this.file.basename)}</title></head><body>\n${el.innerHTML}\n</body></html>\n`;
		}
		if (!this.app.vault.getFolderByPath('Exports')) await this.app.vault.createFolder('Exports');
		const existing = this.app.vault.getFileByPath(this.target);
		if (existing) await this.app.vault.modify(existing, data);
		else await this.app.vault.create(this.target, data);
		this.close();
		exportedNotice(this.app, this.target, `Exported to ${this.target}.`);
	}
}

/** An icon for a file by its kind: note, PDF, recording, picture, other. */
function fileIcon(f: TFile): string {
	if (f.extension === 'md') return 'file-text';
	if (f.extension === 'pdf') return 'file-type';
	if (isMedia(f.name)) return /^(mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i.test(f.extension) ? 'music' : 'video';
	if (/^(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(f.extension)) return 'image';
	return 'file';
}

/** Every file in a folder and the folders inside it. */
function countFiles(folder: TFolder): number {
	let n = 0;
	for (const c of folder.children) n += c instanceof TFolder ? countFiles(c) : 1;
	return n;
}

let pendingFilesReveal: string | null = null;
/** Reveal `path` in Trove › Files the next time it renders. */
export function revealInTroveFiles(path: string): void { pendingFilesReveal = path; }

/**
 * The trove's files and folders as they are on disk (the Files section of Trove): everything, not only
 * the stashes. Folders first, A–Z; Enter opens a file or opens and closes a folder; → for actions, including
 * marking a folder as a stash or topic. N and F on a row make a new note or folder there (in a folder
 * row's folder, beside a file); hints beside the section's heading show those keys and, clicked, make one where the
 * highlight is (the top of the tree when nothing is highlighted).
 */
export function filesTree(app: App, jetty: Jetty, parent: HTMLElement, open: Set<string>, root: TFolder = app.vault.getRoot(), showKeys = true): void {
	parent.addClass('jetty-tree');
	const store = stashesStore(app);
	/** New note in `folder`: the name first (the same dialog as Ctrl+N, with the place chosen). */
	const newNote = (folder: TFolder) => {
		jetty.close();
		new NewNoteModal(app, folder, notePlaces(app, archiveRoot(app))).open();
	};
	/** New folder in `folder`: the name first; shown, opened, in the tree afterwards. */
	const newFolder = (folder: TFolder) => {
		new NameModal(app, folder.isRoot() ? 'New folder' : `New folder in ${placeName(folder)}`, '', 'Create', (name) => {
			const n = name.trim();
			if (!n) return;
			if (/[\\/:]/.test(n)) { new Notice('A name cannot contain / \\ or :'); return; }
			const path = folder.isRoot() ? n : `${folder.path}/${n}`;
			if (app.vault.getAbstractFileByPath(path)) { new Notice(`“${n}” is already there.`); return; }
			app.vault.createFolder(path).then(() => {
				if (!folder.isRoot()) open.add(folder.path);
				open.add(path);
				void jetty.refreshPlank();
			}).catch((e: unknown) => new Notice(e instanceof Error ? e.message : String(e)));
		}).open();
	};
	/** N and F on a row: a new note or folder in `folder`. The row remembers the place, for the heading's hints. */
	const keys = (el: HTMLElement, folder: TFolder) => {
		el.dataset.newIn = folder.path;
		el.addEventListener('keydown', (e) => {
			if (e.ctrlKey || e.metaKey || e.altKey) return;
			const k = e.key.toLowerCase();
			if (k !== 'n' && k !== 'f') return;
			e.preventDefault();
			e.stopPropagation();
			if (k === 'n') newNote(folder);
			else newFolder(folder);
		});
	};
	/** Where a new note or folder goes: by the highlighted row (the keyboard's, else the open note's), else the top. */
	const here = (): TFolder => {
		const active = document.activeElement as HTMLElement | null;
		const at = (active && parent.contains(active) && active.dataset.newIn !== undefined ? active : null)
			?? parent.querySelector<HTMLElement>('.jetty-item.is-focus[data-new-in]');
		return (at ? app.vault.getFolderByPath(at.dataset.newIn!) : null) ?? root;
	};
	// Beside the heading: the keys for a new note and a new folder, which go where the highlight is. A click does the same.
	const head = parent.previousElementSibling as HTMLElement | null;
	if (head?.hasClass('jetty-section-title')) {
		const hints = createSpan({ cls: 'jetty-tree-hints' });
		head.appendChild(hints); // after the title and its count
		const hint = (key: string, what: string, make: (f: TFolder) => void) => {
			const b = hints.createEl('button', { cls: 'jetty-tree-hint', attr: { type: 'button', tabindex: '-1' } });
			b.createEl('kbd', { text: key });
			b.createSpan({ text: what });
			// Keep the keyboard on the highlighted row, so the click knows where "here" is.
			b.addEventListener('mousedown', (e) => e.preventDefault());
			b.addEventListener('mouseenter', () => { const f = here(); b.title = `New ${what}${f.isRoot() ? '' : ` in ${placeName(f)}`} (${key} on a row)`; });
			b.addEventListener('click', () => make(here()));
		};
		hint('N', 'note', newNote);
		hint('F', 'folder', newFolder);
		// Dropping a file or folder on the heading puts it at the top of this tree.
		dropIntoFolder(head, app, root.isRoot() ? '' : root.path);
	}
	const cmd = (id: string, title: string, args: Record<string, unknown>): ActionItem | null => {
		const c = app.commands.findCommand(id);
		return c && app.commands.isAvailable(c, args) ? { title, icon: c.icon, run: () => app.commands.executeCommand(c, args) } : null;
	};
	const common = (f: TFile | TFolder) => [
		cmd('app:rename-file', 'Rename…', { file: f }), cmd('app:move-file', 'Move to…', { file: f }), cmd('app:delete-file', 'Delete…', { file: f }),
		cmd('app:show-in-folder', 'Show in file manager', { file: f }), ...pluginFileActions(app, f),
	].filter((a): a is ActionItem => !!a);
	const draw = (folder: TFolder, level: number) => {
		const folders = folder.children.filter((c): c is TFolder => c instanceof TFolder && !c.name.startsWith('.')).sort(byName);
		const files = folder.children.filter((c): c is TFile => c instanceof TFile).sort(byName);
		for (const f of folders) {
			const expanded = open.has(f.path);
			const kind = store.kind(f.path);
			const r = row(parent, jetty, f.name, () => { if (expanded) open.delete(f.path); else open.add(f.path); void jetty.refreshPlank(); }, {
				icon: expanded ? 'chevron-down' : 'chevron-right', level, cls: 'jetty-folder', badge: `${kind ? `${kind} · ` : ''}${countFiles(f)}`,
				actions: () => [
					{ title: 'New note here (N)', icon: 'square-pen', run: () => newNote(f) },
					{ title: 'New folder here (F)', icon: 'folder-plus', run: () => newFolder(f) },
					...stashTagActions(app, f), ...common(f),
				],
			});
			r.setAttribute('aria-expanded', String(expanded));
			r.dataset.path = f.path;
			draggablePath(r, f.path);
			dropIntoFolder(r, app, f.path);
			keys(r, f);
			if (expanded) {
				draw(f, level + 1);
			}
		}
		for (const f of files) {
			const locked = app.isLocked(f);
			const r = row(parent, jetty, f.extension === 'md' ? f.basename : f.name, (where) => {
				if (where === 'insert') {
					jetty.insertText(`[[${app.metadataCache.fileToLinktext(f, app.workspace.getActiveFile()?.path ?? '')}]]`);
					return;
				}
				jetty.close();
				void openFileIn(app, f, where);
			}, {
				icon: locked ? 'lock' : fileIcon(f), level,
				actions: () => (f.extension === 'md' ? (locked ? [] : noteActions(app, jetty, f)) : common(f)),
			});
			r.dataset.path = f.path;
			if (app.workspace.getActiveFile()?.path === f.path) r.addClass('is-focus');
			draggablePath(r, f.path);
			keys(r, folder);
		}
	};
	void showKeys;
	draw(root, 0);
}

export function trovePlank(app: App, jetty: Jetty): JettyPlank {
	const filesOpen = new Set<string>();
	let followed: string | null = null;
	const keyFor = (id: string) => { const c = app.commands.findCommand(id); const k = c ? app.commands.hotkeysFor(c)[0] : undefined; return k ? formatHotkey(k) : undefined; };
	const conflicts = conflictsStore(app);
	conflicts.on('change', () => { if (jetty.isOpen) void jetty.refreshPlank(); });
	return {
		id: 'core:trove', title: 'Trove', icon: 'house', order: 0, source: 'core',
		render: (el) => {
			const notes = app.vault.getMarkdownFiles().length;
			const folders = app.vault.getAllFolders().length;
			const head = el.createDiv({ cls: 'jetty-selected' });
			head.createSpan({ cls: 'jetty-selected-name', text: app.vault.getName() });
			const count = (n: number, one: string) => `${n.toLocaleString()} ${n === 1 ? one : `${one}s`}`;
			head.createSpan({ cls: 'jetty-option-detail', text: `${count(notes, 'note')} · ${count(folders, 'folder')}${app.search.isReady ? '' : ' · Indexing…'}` });

			// Versions from other devices the sync service kept apart (a host that lists them: iOS): first, until settled.
			if (conflicts.list.length) {
				const versions = section(el, 'Versions from other devices', conflicts.list.length);
				for (const c of conflicts.list) {
					const name = app.vault.getFileByPath(c.path)?.basename ?? c.path;
					const compare = () => { jetty.close(); new CompareModal(app, conflicts, c).open(); };
					const keep = (k: 'mine' | 'theirs' | 'both') => () => conflicts.resolve(c, k).catch((e: unknown) => new Notice(`Could not settle it: ${e instanceof Error ? e.message : String(e)}`));
					row(versions, jetty, name, compare, {
						icon: 'merge', detail: `From ${c.from} · ${savedWhen(c.mtime)} · compare and choose`,
						actions: () => [
							{ title: 'Compare…', icon: 'columns-3', run: compare },
							{ title: 'Keep this device\'s', icon: 'check', run: keep('mine') },
							{ title: `Keep ${c.from}'s`, icon: 'arrow-left-right', run: keep('theirs') },
							{ title: 'Keep both', icon: 'copy', run: keep('both') },
						],
					});
				}
			}

			// Files: everything in the trove, opened the way to the open note (once per note).
			const current = app.workspace.getActiveFile();
			if (current && current.path !== followed) {
				followed = current.path;
				const parts = current.path.split('/');
				for (let i = 1; i < parts.length; i++) filesOpen.add(parts.slice(0, i).join('/'));
			}
			if (pendingFilesReveal) {
				const parts = pendingFilesReveal.split('/');
				for (let i = 1; i <= parts.length; i++) filesOpen.add(parts.slice(0, i).join('/'));
				pendingFilesReveal = null;
			}
			filesTree(app, jetty, section(el, 'Files', app.vault.getFiles().length), filesOpen);

			const lock = section(el, 'Lock');
			const l = app.lock;
			const run = (id: string) => () => { jetty.close(); app.commands.executeCommandById(id); };
			if (!l.isSetUp) {
				row(lock, jetty, 'Set up locking…', run('app:lock-setup'), { icon: 'shield', tip: 'Encrypt chosen notes and folders, opened with a passphrase' });
			} else {
				const what = `${l.sealedNotes.length} locked note${l.sealedNotes.length === 1 ? '' : 's'} · ${l.lockedFolders.length} locked folder${l.lockedFolders.length === 1 ? '' : 's'}`;
				if (l.isUnlocked) row(lock, jetty, 'Unlocked · Lock now', run('app:lock-now'), { icon: 'lock-open', tip: what, badge: keyFor('app:lock-now') });
				else row(lock, jetty, 'Locked · Unlock…', run('app:unlock'), { icon: 'lock', tip: what });
				row(lock, jetty, 'Change passphrase…', run('app:change-passphrase'), { icon: 'key-round' });
			}
			const f0 = app.workspace.getActiveFile();
			if (f0 && f0.extension === 'md') {
				if (app.isEncrypted(f0)) row(lock, jetty, `Remove lock from “${f0.basename}”…`, () => { jetty.close(); app.commands.executeCommandById('app:remove-note-lock', { file: f0 }); }, { icon: 'lock-open' });
				else row(lock, jetty, `Lock “${f0.basename}”`, () => { jetty.close(); app.commands.executeCommandById('app:lock-note', { file: f0 }); }, { icon: 'lock' });
			}

			const file = app.workspace.getActiveFile();
			const tools = section(el, 'This trove');
			if (file && file.extension === 'md' && !app.isLocked(file)) {
				row(tools, jetty, `Export “${file.basename}”…`, () => { jetty.close(); new ExportModal(app, file).open(); }, { icon: 'file-output', tip: 'Markdown or HTML, with redaction; asks first' });
			}
			const cmd = (id: string, label: string, tip?: string) => {
				const c = app.commands.findCommand(id);
				if (c && app.commands.isAvailable(c)) row(tools, jetty, label, () => { jetty.close(); app.commands.executeCommand(c); }, { icon: c.icon ?? 'terminal', tip });
			};
			cmd('aglc-citations:show-version-history', 'Version history of this note');
			cmd('aglc-citations:restore-deleted-note', 'Restore a deleted note');
			cmd('app:show-in-folder', 'Show this note in the file manager');
			row(tools, jetty, 'Open the trove folder', () => { void app.host.app.showItemInFolder(''); }, { icon: 'folder-open' });
			cmd('app:switch-trove', 'Switch trove…', 'Recent troves, another folder, or the example');
			if (app.host.platform === 'win32') cmd('app:refresh-trove', 'Refresh and nudge sync', 'Wake iCloud Drive and rescan files on disk');
			cmd('app:arrange-planks', 'Arrange and customise the Jetty\'s planks…', 'Hide, reorder, or build your own from commands, file trees and note lists');
			cmd('app:open-settings', 'Settings');
		},
	};
}
