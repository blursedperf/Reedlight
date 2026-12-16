/**
 * Stashes (Mod+4 in the Legal layout): pinned and recent notes, then the folders tagged as stashes and topics, each with
 * its notes, A–Z (numbers in order). Tags are kept in .reedlight/stashes.json (stashes-store.ts); other folders are
 * not shown here (Trove › Files lists everything). Enter opens a note, or opens and closes a folder (the arrow shows
 * which). On a row, N makes a new note there and T a new topic, both asking for the name first; each
 * opened folder ends with "+ New note" (and a stash with "+ New topic"); → offers renaming, moving, pinning, archiving and deleting. The
 * archive folder is listed last.
 *
 * Words for the levels live in STASH_LABELS so stashes and topics can become clients and matters.
 */
import { type App, type JettyPlank, Notice, TFile, TFolder } from '@reedlight/api';
import type { ActionItem, Jetty } from '../jetty';
import { archiveRoot, isArchived, noteActions, pluginFileActions } from '../actions';
import { NameModal, NewNoteModal, notePlaces, placeName } from '../../dialogs';
import { openFileIn } from '../providers';
import { stashesStore } from '../../stashes-store';
import { type StashKind, suggestedStashTags, stashChildren, stashRoots } from '../../stashes-model';
import { empty, row, section } from './common';
import { draggablePath, dropIntoFolder } from '../drag';

export const STASH_LABELS = { level1: 'Stash', level2: 'Topic', plural1: 'Stashes' };

/** A folder to open the way to next time Stashes is drawn (from a "#" folder result). */
let pendingReveal: string | null = null;
export function revealInStashes(path: string): void { pendingReveal = path; }

/** A–Z, ignoring case, with numbers in order ("Week 2" before "Week 10"). */
export function byName(a: { name: string }, b: { name: string }): number {
	return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
}

export function stashesPlank(app: App, jetty: Jetty): JettyPlank {
	const open = new Set<string>();
	const archive = () => archiveRoot(app);

	/** New note in `folder`: the name first (Enter creates it there). */
	const newNote = (folder: TFolder) => {
		jetty.close();
		new NewNoteModal(app, folder, notePlaces(app, archive())).open();
	};

	/** New topic (folder) in `folder`, or a new stash at the top; opened in Stashes afterwards. */
	const newTopic = (folder: TFolder) => {
		const label = (folder.isRoot() ? STASH_LABELS.level1 : STASH_LABELS.level2).toLowerCase();
		new NameModal(app, folder.isRoot() ? `New ${label}` : `New ${label} in ${placeName(folder)}`, '', 'Create', (name) => {
			const n = name.trim();
			if (!n) return;
			if (/[\\/:]/.test(n)) { new Notice('A name cannot contain / \\ or :'); return; }
			const path = folder.isRoot() ? n : `${folder.path}/${n}`;
			app.vault.createFolder(path).then(async () => {
				// Made here, so it is a stash: a stash at the top, a topic inside another.
				await stashesStore(app).set(path, folder.isRoot() ? 'stash' : 'topic');
				if (!folder.isRoot()) open.add(folder.path);
				open.add(path);
				jetty.showPlank('core:stashes');
			}).catch((e: unknown) => new Notice(e instanceof Error ? e.message : String(e)));
		}).open();
	};

	const folderActions = (folder: TFolder): ActionItem[] => {
		const cmd = (id: string, title: string, args: Record<string, unknown>): ActionItem | null => {
			const c = app.commands.findCommand(id);
			return c && app.commands.isAvailable(c, args) ? { title, icon: c.icon, run: () => app.commands.executeCommand(c, args) } : null;
		};
		const list = [
			{ title: 'New note here (N)', icon: 'square-pen', run: () => newNote(folder) },
			{ title: `New ${STASH_LABELS.level2.toLowerCase()} here (T)`, icon: 'folder-plus', run: () => newTopic(folder) },
			...stashTagActions(app, folder),
			cmd('app:lock-folder', 'Lock folder', { folder }),
			cmd('app:remove-folder-lock', 'Remove folder lock', { folder }),
			cmd('app:rename-file', 'Rename…', { file: folder }),
			cmd('app:move-file', 'Move to…', { file: folder }),
			cmd('app:delete-file', 'Delete…', { file: folder }),
			cmd('app:show-in-folder', 'Show in file manager', { file: folder }),
			...pluginFileActions(app, folder),
		];
		return list.filter((a): a is ActionItem => !!a);
	};

	/** N and T on a row: a new note or topic in that folder (a note's own folder, for a note row). */
	const keys = (el: HTMLElement, folder: TFolder) => {
		el.addEventListener('keydown', (e) => {
			if (e.ctrlKey || e.metaKey || e.altKey) return;
			const k = e.key.toLowerCase();
			if (k !== 'n' && k !== 't') return;
			e.preventDefault();
			e.stopPropagation();
			if (k === 'n') newNote(folder);
			else newTopic(folder);
		});
	};

	const noteRow = (parent: HTMLElement, f: TFile, level: number, detail?: string) => {
		const r = row(parent, jetty, f.basename, (where) => {
			if (where === 'insert') {
				jetty.insertText(`[[${app.metadataCache.fileToLinktext(f, app.workspace.getActiveFile()?.path ?? '')}]]`);
				return;
			}
			jetty.close();
			void openFileIn(app, f, where);
		}, { icon: app.isEncrypted(f) ? (app.isLocked(f) ? 'lock' : 'lock-open') : 'file-text', level, detail, actions: () => (app.isLocked(f) ? [] : noteActions(app, jetty, f)) });
		if (app.isLocked(f)) { r.addClass('is-locked'); r.setAttribute('aria-description', 'Locked: Enter asks for the passphrase'); }
		r.dataset.path = f.path;
		if (app.workspace.getActiveFile()?.path === f.path) r.addClass('is-focus');
		draggablePath(r, f.path);
		keys(r, f.parent ?? app.vault.getRoot());
		return r;
	};

	/** A tagged folder's row; opened, its tagged folders, then its notes, then "+ New note" (and, in a stash, "+ New topic"). */
	const stashRow = (parent: HTMLElement, folder: TFolder, level: number) => {
		const store = stashesStore(app);
		const expanded = open.has(folder.path);
		const r = row(parent, jetty, folder.name, () => { if (expanded) open.delete(folder.path); else open.add(folder.path); void jetty.refreshPlank(); }, {
			icon: expanded ? 'chevron-down' : 'chevron-right', level, badge: `${app.lock.isFolderLocked(folder) ? 'locked · ' : ''}${stashNoteCount(app, folder)}`, actions: () => folderActions(folder), cls: 'jetty-folder',
		});
		r.setAttribute('aria-expanded', String(expanded));
		r.dataset.path = folder.path;
		r.dataset.stash = store.kind(folder.path) ?? '';
		draggablePath(r, folder.path);
		dropIntoFolder(r, app, folder.path);
		keys(r, folder);
		if (!expanded) return;
		for (const p of stashChildren(store.tags, folder.path).map((x) => app.vault.getFolderByPath(x)).filter((f): f is TFolder => !!f).sort(byName)) stashRow(parent, p, level + 1);
		const notes = folder.children.filter((c): c is TFile => c instanceof TFile && c.extension === 'md').sort((a, b) => byName({ name: a.basename }, { name: b.basename }));
		for (const f of notes) noteRow(parent, f, level + 1);
		// The + rows say what they make, not where: their indent puts them in the folder (a long name would crowd them).
		const add = row(parent, jetty, 'New note', () => newNote(folder), { icon: 'plus', level: level + 1, cls: 'is-command', label: `New note in ${folder.name}` });
		keys(add, folder);
		dropIntoFolder(add, app, folder.path);
		if (store.kind(folder.path) === 'stash') {
			const addTopic = row(parent, jetty, `New ${STASH_LABELS.level2.toLowerCase()}`, () => newTopic(folder), { icon: 'folder-plus', level: level + 1, cls: 'is-command', label: `New ${STASH_LABELS.level2.toLowerCase()} in ${folder.name}` });
			keys(addTopic, folder);
		}
	};

	/** Folders as they are (for the archive): every folder and note inside `items`. */
	const folderTree = (parent: HTMLElement, items: TFolder['children'], level: number) => {
		// The attachments folder (pictures and files pasted into notes) is not a stash.
		const attachments = String(app.config.attachmentFolder ?? '').replace(/^\/+|\/+$/g, '');
		const folders = items.filter((c): c is TFolder => c instanceof TFolder && !c.name.startsWith('.') && !(attachments && !attachments.startsWith('.') && c.path === attachments)).sort(byName);
		// Locked notes are listed by name, with a lock: Enter asks for the passphrase. Nothing else of them shows.
		const notes = items.filter((c): c is TFile => c instanceof TFile && c.extension === 'md')
			.sort((a, b) => byName({ name: a.basename }, { name: b.basename }));
		for (const c of folders) {
			const expanded = open.has(c.path);
			const r = row(parent, jetty, c.name, () => { if (expanded) open.delete(c.path); else open.add(c.path); void jetty.refreshPlank(); }, {
				icon: expanded ? 'chevron-down' : 'chevron-right', level, badge: `${app.lock.isFolderLocked(c) ? 'locked · ' : ''}${countNotes(c)}`, actions: () => folderActions(c), cls: 'jetty-folder',
			});
			r.setAttribute('aria-expanded', String(expanded));
			r.dataset.path = c.path;
			keys(r, c);
			if (expanded) {
				folderTree(parent, c.children, level + 1);
				const add = row(parent, jetty, 'New note', () => newNote(c), { icon: 'plus', level: level + 1, cls: 'is-command', label: `New note in ${c.name}` });
				keys(add, c);
			}
		}
		for (const f of notes) noteRow(parent, f, level);
	};

	return {
		id: 'core:stashes', title: STASH_LABELS.plural1, icon: 'folders', order: 3, source: 'core',
		render: (el) => {
			const active = app.workspace.getActiveFile();
			// Open the way to the open note, and to a folder chosen from a "#" result.
			if (active) { const parts = active.path.split('/'); for (let i = 1; i < parts.length; i++) open.add(parts.slice(0, i).join('/')); }
			if (pendingReveal) { const parts = pendingReveal.split('/'); for (let i = 1; i <= parts.length; i++) open.add(parts.slice(0, i).join('/')); pendingReveal = null; }

			const store = stashesStore(app);

			const pinned = (app.config.pinnedNotes ?? []).map((p) => app.vault.getFileByPath(p)).filter((f): f is TFile => !!f && !app.isLocked(f));
			if (pinned.length) {
				const sec = section(el, 'Pinned', pinned.length);
				for (const f of pinned) noteRow(sec, f, 0, f.parent && !f.parent.isRoot() ? placeName(f.parent) : undefined);
			}
			const recent = app.search.usage.recent('note', 12).map((p) => app.vault.getFileByPath(p)).filter((f): f is TFile => !!f && !app.isLocked(f) && !pinned.includes(f)).slice(0, 5);
			if (recent.length) {
				const sec = section(el, 'Recent', recent.length);
				for (const f of recent) noteRow(sec, f, 0, f.parent && !f.parent.isRoot() ? placeName(f.parent) : undefined);
			}

			const root = app.vault.getRoot();
			const sec = section(el, STASH_LABELS.plural1);
			sec.addClass('jetty-tree');
			if (!store.loaded) empty(sec, 'Loading…');
			else if (store.isEmpty) {
				// Nothing tagged yet: offer to tag the folders as this plank used to show them, so nothing seems lost.
				const suggested = suggestedTags(app);
				const n = Object.keys(suggested).length;
				if (n) {
					empty(sec, `This plank shows the folders you mark as ${STASH_LABELS.plural1.toLowerCase()} and ${STASH_LABELS.level2.toLowerCase()}s. None are marked yet.`);
					row(sec, jetty, `Mark my folders: top folders as ${STASH_LABELS.plural1.toLowerCase()}, folders inside them as ${STASH_LABELS.level2.toLowerCase()}s`, () => { void store.replace(suggested); }, { icon: 'wand', tip: `${n} folder${n === 1 ? '' : 's'}; change any later with → on it`, cls: 'is-command' });
				} else empty(sec, `No ${STASH_LABELS.plural1.toLowerCase()} yet. Make one, then notes in it.`);
			}
			const roots = stashRoots(store.tags).map((p) => app.vault.getFolderByPath(p)).filter((f): f is TFolder => !!f && !isArchived(app, f)).sort(byName);
			for (const f of roots) stashRow(sec, f, 0);
			const addStash = row(sec, jetty, `New ${STASH_LABELS.level1.toLowerCase()}`, () => newTopic(root), { icon: 'plus', cls: 'is-command' });
			keys(addStash, root);
			const arch = app.vault.getFolderByPath(archive());
			if (arch) {
				const as = section(el, 'Archive', countNotes(arch));
				as.addClass('jetty-tree');
				folderTree(as, arch.children, 0);
			}
		},
	};
}

/** The folders Stashes would mark for a trove with no tags: see suggestedStashTags. */
export function suggestedTags(app: App): Record<string, StashKind> {
	const attachments = String(app.config.attachmentFolder ?? '').replace(/^\/+|\/+$/g, '');
	const archive = archiveRoot(app);
	const skip = (p: string) => p === attachments || p === archive || p.startsWith(`${archive}/`);
	return suggestedStashTags(app.vault.getAllFolders().filter((f) => !f.isRoot()).map((f) => f.path), skip);
}

/** Mark-as actions for a folder: stash, topic, or out of Stashes. */
export function stashTagActions(app: App, folder: TFolder): ActionItem[] {
	const store = stashesStore(app);
	const kind = store.kind(folder.path);
	const out: ActionItem[] = [];
	if (kind !== 'stash') out.push({ title: `Mark as ${STASH_LABELS.level1.toLowerCase()}`, icon: 'book', run: () => { void store.set(folder.path, 'stash'); } });
	if (kind !== 'topic') out.push({ title: `Mark as ${STASH_LABELS.level2.toLowerCase()}`, icon: 'bookmark', run: () => { void store.set(folder.path, 'topic'); } });
	if (kind) out.push({ title: `Remove from ${STASH_LABELS.plural1} (the folder stays)`, icon: 'bookmark-minus', run: () => { void store.set(folder.path, null); } });
	return out;
}

/** Notes Stashes lists under a tagged folder: its own, and those of the tagged folders inside it. */
export function stashNoteCount(app: App, folder: TFolder): number {
	const store = stashesStore(app);
	let n = folder.children.filter((c) => c instanceof TFile && c.extension === 'md').length;
	for (const p of stashChildren(store.tags, folder.path)) { const f = app.vault.getFolderByPath(p); if (f) n += stashNoteCount(app, f); }
	return n;
}

/** Notes in a folder and every folder inside it. */
export function countNotes(folder: TFolder): number {
	let n = 0;
	for (const c of folder.children) n += c instanceof TFolder ? countNotes(c) : c instanceof TFile && c.extension === 'md' ? 1 : 0;
	return n;
}
