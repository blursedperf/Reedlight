/**
 * Trove (the first plank in every layout): the trove's files. Its name at the top opens the trove menu
 * (troves.ts); then versions from other devices to settle, pinned and recent notes, and every file and folder.
 */
import { type App, type JettyPlank, Notice, TFile, TFolder, isMedia, setIcon } from '@ragstone/api';
import type { ActionItem, Jetty } from '../jetty';
import { archiveRoot, noteActions, pluginFileActions } from '../actions';
import { NameModal, NewNoteModal, notePlaces, placeName } from '../../dialogs';
import { openFileIn } from '../providers';
import { showTroveMenu } from '../../troves';
import { byName, row, section } from './common';
import { draggablePath, dropIntoFolder } from '../drag';
import { CompareModal, conflictsStore, savedWhen } from '../../conflicts';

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

/** In a tree's set of open folders: its first folder, which starts open, is closed. */
const ROOT_SHUT = '//shut';

let pendingFilesReveal: string | null = null;
/** Reveal `path` in Trove › Files the next time it renders. */
export function revealInTroveFiles(path: string): void { pendingFilesReveal = path; }

/**
 * The trove's files and folders as they are on disk (the Files section of Trove). Folders first, A–Z; Enter opens a
 * file or opens and closes a folder; → for actions. N and F on a row make a new note or folder there (in a folder
 * row's folder, beside a file); hints beside the section's heading show those keys and, clicked, make one where the
 * highlight is (the top of the tree when nothing is highlighted).
 */
export function filesTree(app: App, jetty: Jetty, parent: HTMLElement, open: Set<string>, root: TFolder = app.vault.getRoot(), showKeys = true): void {
	parent.addClass('jetty-tree');
	/** New note in `folder`: the name first (the same dialog as Ctrl+N, with the place chosen). */
	const newNote = (folder: TFolder) => {
		// The Jetty stays under the dialog, for Cancel to go back to; making the note opens it.
		new NewNoteModal(app, folder, notePlaces(app, archiveRoot(app)), { onSubmit: () => jetty.close() }).open();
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
				open.delete(ROOT_SHUT);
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
			b.createEl('kbd', { cls: 'keycap', text: key });
			b.createSpan({ text: what });
			// Keep the keyboard on the highlighted row, so the click knows where "here" is.
			b.addEventListener('mousedown', (e) => e.preventDefault());
			b.addEventListener('mouseenter', () => { const f = here(); b.title = `New ${what}${f.isRoot() ? '' : ` in ${placeName(f)}`} (${key} on a row)`; });
			b.addEventListener('click', () => make(here()));
		};
		hint('N', 'note', newNote);
		hint('F', 'folder', newFolder);
		const actionRow = (): HTMLElement | null => {
			const active = document.activeElement as HTMLElement | null;
			return (active && parent.contains(active) && active.dataset.jettyActions !== undefined ? active : null)
				?? parent.querySelector<HTMLElement>('.jetty-item.is-focus[data-jetty-actions]')
				?? parent.querySelector<HTMLElement>('.jetty-item[data-jetty-actions]');
		};
		const act = hints.createEl('button', { cls: 'jetty-tree-hint mod-actions', attr: { type: 'button', tabindex: '-1' } });
		act.createEl('kbd', { cls: 'keycap', text: '→' });
		act.createSpan({ text: 'actions' });
		act.addEventListener('mousedown', (e) => e.preventDefault());
		act.addEventListener('mouseenter', () => {
			const target = actionRow();
			const name = target?.querySelector('.jetty-option-title')?.textContent;
			act.title = name ? `Actions for ${name} (→ on a row)` : 'Show actions (→ on a row)';
		});
		act.addEventListener('click', () => {
			const target = actionRow();
			if (!target) return;
			target.focus({ preventScroll: true });
			target.dispatchEvent(new CustomEvent('jetty-actions'));
		});
		// Dropping a file or folder on the heading puts it at the top of this tree.
		dropIntoFolder(head, app, root.isRoot() ? '' : root.path);
	}
	const cmd = (id: string, title: string, args: Record<string, unknown>): ActionItem | null => {
		const c = app.commands.findCommand(id);
		return c && app.commands.isAvailable(c, args) ? { title, icon: c.icon, stay: true, run: () => app.commands.executeCommand(c, args) } : null;
	};
	const common = (f: TFile | TFolder) => [
		cmd('app:rename-file', 'Rename…', { file: f }), cmd('app:move-file', 'Move to…', { file: f }), cmd('app:delete-file', 'Delete…', { file: f }),
		cmd('app:show-in-folder', 'Show in file manager', { file: f }), ...pluginFileActions(app, f),
	].filter((a): a is ActionItem => !!a);
	const attachmentActions = (f: TFile) => [
		...[cmd('app:encrypt-attachment', 'Encrypt attachment', { file: f }), cmd('app:decrypt-attachment', 'Decrypt attachment', { file: f })].filter((a): a is ActionItem => !!a),
		...common(f),
	];
	/** Rows for `folder`'s contents into `into`: a folder that is open gets a list of its own, which takes drops too. */
	const draw = (folder: TFolder, level: number, into: HTMLElement) => {
		const folders = folder.children.filter((c): c is TFolder => c instanceof TFolder && !c.name.startsWith('.')).sort(byName);
		const files = folder.children.filter((c): c is TFile => c instanceof TFile).sort(byName);
		for (const f of folders) {
			const expanded = open.has(f.path);
			const r = row(into, jetty, f.name, () => { if (expanded) open.delete(f.path); else open.add(f.path); void jetty.refreshPlank(); }, {
				icon: 'folder', level, cls: 'jetty-folder', badge: `${app.lock.isFolderLocked(f) ? 'encrypted · ' : ''}${countFiles(f)}`,
				actions: () => [
					{ title: 'New note here (N)', icon: 'square-pen', stay: true, run: () => newNote(f) },
					{ title: 'New folder here (F)', icon: 'folder-plus', stay: true, run: () => newFolder(f) },
					...[cmd('app:encrypt-folder', 'Encrypt folder', { folder: f }), cmd('app:decrypt-folder', 'Decrypt folder', { folder: f })].filter((a): a is ActionItem => !!a),
					...common(f),
				],
			});
			r.setAttribute('aria-expanded', String(expanded));
			r.dataset.path = f.path;
			draggablePath(r, f.path);
			dropIntoFolder(r, app, f.path);
			keys(r, f);
			if (expanded) {
				// Dropping anywhere on what the folder holds puts the file in the folder, as dropping on its row does.
				const list = into.createDiv({ cls: 'jetty-tree-group', attr: { role: 'group', 'aria-label': f.name } });
				dropIntoFolder(list, app, f.path, r);
				draw(f, level + 1, list);
			}
		}
		for (const f of files) {
			const locked = app.isLocked(f);
			const r = row(into, jetty, f.extension === 'md' ? f.basename : f.name, (where) => {
				if (where === 'insert') {
					jetty.insertText(`[[${app.metadataCache.fileToLinktext(f, app.workspace.getActiveFile()?.path ?? '')}]]`);
					return;
				}
				jetty.close();
				void openFileIn(app, f, where);
			}, {
				icon: locked ? 'lock' : fileIcon(f), level,
				actions: () => (f.extension === 'md' ? (locked ? [] : noteActions(app, jetty, f)) : attachmentActions(f)),
			});
			r.dataset.path = f.path;
			if (locked) { r.addClass('is-locked'); r.setAttribute('aria-description', 'Locked: Enter asks for the passphrase'); }
			if (app.workspace.getActiveFile()?.path === f.path) { r.addClass('is-focus'); r.setAttribute('aria-current', 'true'); }
			draggablePath(r, f.path);
			keys(r, folder);
		}
	};
	void showKeys;
	// The tree starts with the trove's own folder (or this tree's), which opens and closes like the others.
	const shown = !open.has(ROOT_SHUT);
	const top = row(parent, jetty, root.isRoot() ? app.vault.getName() : root.name, () => { if (shown) open.add(ROOT_SHUT); else open.delete(ROOT_SHUT); void jetty.refreshPlank(); }, {
		icon: 'folder', cls: 'jetty-folder jetty-tree-root',
		actions: () => [
			{ title: 'New note here (N)', icon: 'square-pen', stay: true, run: () => newNote(root) },
			{ title: 'New folder here (F)', icon: 'folder-plus', stay: true, run: () => newFolder(root) },
		],
	});
	top.setAttribute('aria-expanded', String(shown));
	keys(top, root);
	// The whole tree takes drops for that folder; the lists inside take theirs.
	dropIntoFolder(parent, app, root.isRoot() ? '' : root.path, top);
	if (shown) draw(root, 1, parent);
}

export function trovePlank(app: App, jetty: Jetty): JettyPlank {
	const filesOpen = new Set<string>();
	/** Recent notes are folded until asked for (kept while the app runs). */
	let recentOpen = false;
	const conflicts = conflictsStore(app);
	conflicts.on('change', () => { if (jetty.isOpen) void jetty.refreshPlank(); });

	/** A note in Pinned or Recent (a level in, under its row), with its folder beside it. */
	const noteRow = (parent: HTMLElement, f: TFile, level = 0) => {
		const r = row(parent, jetty, f.basename, (where) => {
			if (where === 'insert') {
				jetty.insertText(`[[${app.metadataCache.fileToLinktext(f, app.workspace.getActiveFile()?.path ?? '')}]]`);
				return;
			}
			jetty.close();
			void openFileIn(app, f, where);
		}, { icon: app.isEncrypted(f) ? 'lock-open' : 'file-text', level, detail: f.parent && !f.parent.isRoot() ? placeName(f.parent) : undefined, actions: () => noteActions(app, jetty, f) });
		r.dataset.path = f.path;
		if (app.workspace.getActiveFile()?.path === f.path) { r.addClass('is-focus'); r.setAttribute('aria-current', 'true'); }
		draggablePath(r, f.path);
	};

	return {
		id: 'core:trove', title: 'Trove', icon: 'house', order: 0, source: 'core',
		render: (el) => {
			const notes = app.vault.getMarkdownFiles().length;
			const folders = app.vault.getAllFolders().length;
			const count = (n: number, one: string) => `${n.toLocaleString()} ${n === 1 ? one : `${one}s`}`;
			// The trove itself: Enter or a click opens the trove menu (switch, its folder, locking, planks, settings).
			const head = row(el, jetty, app.vault.getName(), () => {
				const r = head.getBoundingClientRect();
				showTroveMenu(app, { x: r.left, y: r.bottom }, () => jetty.close());
			}, {
				icon: 'house', cls: 'jetty-trove-name', label: `${app.vault.getName()}: the trove menu`,
				detail: `${count(notes, 'note')} · ${count(folders, 'folder')}${app.search.isReady ? '' : ' · Indexing…'}`,
			});
			head.setAttribute('aria-haspopup', 'menu');
			// Says what the row does: a button's look and the word, not only a chevron.
			const menuHint = head.createSpan({ cls: 'jetty-trove-menu-hint' });
			menuHint.createSpan({ text: 'Menu' });
			setIcon(menuHint.createSpan({ cls: 'jetty-trove-menu-icon' }), 'chevron-down');

			// Versions from other devices the sync service kept apart (a host that lists them: iOS): first, until settled.
			if (conflicts.list.length) {
				const versions = section(el, 'Versions from other devices', conflicts.list.length);
				for (const c of conflicts.list) {
					const name = app.vault.getFileByPath(c.path)?.basename ?? c.path;
					const compare = () => { new CompareModal(app, conflicts, c).open(); };
					const keep = (k: 'mine' | 'theirs' | 'both') => () => conflicts.resolve(c, k).catch((e: unknown) => new Notice(`Could not settle it: ${e instanceof Error ? e.message : String(e)}`));
					row(versions, jetty, name, compare, {
						icon: 'merge', detail: `From ${c.from} · ${savedWhen(c.mtime)} · compare and choose`,
						actions: () => [
							{ title: 'Compare…', icon: 'columns-3', stay: true, run: compare },
							{ title: 'Keep this device\'s', icon: 'check', stay: true, run: keep('mine') },
							{ title: `Keep ${c.from}'s`, icon: 'arrow-left-right', stay: true, run: keep('theirs') },
							{ title: 'Keep both', icon: 'copy', stay: true, run: keep('both') },
						],
					});
				}
			}

			// Pinned notes, then the few opened last (locked notes are left out of both).
			const pinned = (app.config.pinnedNotes ?? []).map((p) => app.vault.getFileByPath(p)).filter((f): f is TFile => !!f && !app.isLocked(f));
			if (pinned.length) {
				const sec = section(el, 'Pinned', pinned.length);
				for (const f of pinned) noteRow(sec, f);
			}
			const recent = app.search.usage.recent('note', 12).map((p) => app.vault.getFileByPath(p)).filter((f): f is TFile => !!f && !app.isLocked(f) && !pinned.includes(f)).slice(0, 5);
			if (recent.length) {
				// A row that folds and unfolds them, as a folder does (Enter or a click).
				const fold = row(el, jetty, 'Recent', () => { recentOpen = !recentOpen; void jetty.refreshPlank(); }, {
					icon: recentOpen ? 'chevron-down' : 'chevron-right', badge: String(recent.length), cls: 'jetty-folder jetty-fold',
					label: recentOpen ? 'Recent notes: Enter folds them' : `Recent notes, ${recent.length}: Enter shows them`,
				});
				fold.setAttribute('aria-expanded', String(recentOpen));
				if (recentOpen) {
					const list = el.createDiv({ cls: 'jetty-section', attr: { role: 'group', 'aria-label': 'Recent' } });
					for (const f of recent) noteRow(list, f, 1);
				}
			}

			// Files: everything in the trove. Folders stay as they were left: only "Show in Trove" (and a folder chosen
			// in search or a note's header) opens the way to one.
			if (pendingFilesReveal) {
				filesOpen.delete(ROOT_SHUT);
				const parts = pendingFilesReveal.split('/');
				for (let i = 1; i <= parts.length; i++) filesOpen.add(parts.slice(0, i).join('/'));
				pendingFilesReveal = null;
			}
			filesTree(app, jetty, section(el, 'Files', app.vault.getFiles().length), filesOpen);
		},
	};
}
