/**
 * Your own Jetty planks, and the arrangement of all of them (see planks-model.ts for the file). A plank is a list of
 * elements, each under its own heading: commands, a file tree, a note list, or a built-in plank's contents. Planks
 * are built and arranged in the Jetty itself, from the keyboard: "Arrange the Jetty's planks" lists every plank
 * (show or hide, move, edit yours, make a new one); "Customise this plank…" at the end of yours edits its contents.
 */
import { type App, type JettyPlank, Notice, commandLabel, type SearchResult, TFile, TFolder, formatHotkey, getAllTags } from '@ragstone/api';
import type { Jetty } from './jetty';
import { noteActions } from './actions';
import { openFileIn } from './providers';
import { filesTree } from './planks/trove';
import { empty, row, section } from './planks/common';
import { byName } from './planks/common';
import { ConfirmModal, NameModal, placeName } from '../dialogs';
import {
	type CustomPlank, type NoteRule, type PlankElement, type PlanksConfig, describeElement, elementHeading, moveItem, newPlankId, plankId, parsePlanksConfig,
} from './planks-model';
import { draggablePath } from './drag';
import { promptSaveTemplate } from '../troves';

const ELEMENT_ICONS: Record<PlankElement['type'], string> = { commands: 'terminal', files: 'folder-tree', notes: 'list', section: 'panel-top' };

export function registerCustomPlanks(app: App, jetty: Jetty): () => void {
	let config: PlanksConfig = { planks: [], order: [], hidden: [] };
	let registered: (() => void)[] = [];
	/** Open folders of each file tree element, by plank and element. */
	const treeOpen = new Map<string, Set<string>>();
	const path = () => `${app.vault.configDir}/planks.json`;

	const title = (id: string) => app.jetty.planks.get(id)?.title ?? null;
	const find = (pid: string) => config.planks.find((p) => p.id === pid);

	// -------------------------------------------------------------------------------------------
	// Loading, saving and registering

	const apply = () => {
		// One redraw of the Jetty's tabs, not one for every plank removed and added again.
		app.jetty.batch(() => {
			for (const r of registered) r();
			registered = config.planks.map((p) => app.jetty.addPlank(makePlank(p)));
			app.jetty.setArrangement({ order: config.order, hidden: config.hidden });
		});
	};
	const load = async () => {
		try {
			config = (await app.vault.adapter.exists(path())) ? parsePlanksConfig(await app.vault.adapter.read(path())) : { planks: [], order: [], hidden: [] };
		} catch {
			config = { planks: [], order: [], hidden: [] };
		}
		apply();
	};
	let writing: Promise<unknown> = Promise.resolve();
	const save = async (next: PlanksConfig) => {
		config = next;
		apply();
		// One write at a time, so that of two quick changes the last is the one kept.
		const write = writing.then(() => app.vault.adapter.write(path(), JSON.stringify(next, null, '\t')));
		writing = write.catch(() => undefined);
		await write;
	};
	const update = (pid: string, f: (p: CustomPlank) => CustomPlank) => save({ ...config, planks: config.planks.map((p) => (p.id === pid ? f(p) : p)) });

	// -------------------------------------------------------------------------------------------
	// Drawing a plank

	const notesFor = (rule: NoteRule, limit: number): TFile[] => {
		const ok = (f: TFile | null): f is TFile => !!f && f.extension === 'md' && !app.isLocked(f);
		let files: TFile[] = [];
		switch (rule.kind) {
			case 'folder': {
				const folder = rule.folder ? app.vault.getFolderByPath(rule.folder) : app.vault.getRoot();
				const all: TFile[] = [];
				const visit = (f: TFolder) => { for (const c of f.children) { if (c instanceof TFolder) visit(c); else if (c instanceof TFile) all.push(c); } };
				if (folder) visit(folder);
				files = all.filter(ok).sort((a, b) => byName({ name: a.basename }, { name: b.basename }));
				break;
			}
			case 'tag': {
				const want = `#${rule.tag.toLowerCase()}`;
				files = app.vault.getMarkdownFiles().filter((f) => {
					const cache = app.metadataCache.getFileCache(f);
					return !!cache && (getAllTags(cache) ?? []).some((t) => t.toLowerCase() === want || t.toLowerCase().startsWith(`${want}/`));
				}).filter(ok).sort((a, b) => byName({ name: a.basename }, { name: b.basename }));
				break;
			}
			case 'recent': files = app.search.usage.recent('note', limit * 2).map((p) => app.vault.getFileByPath(p)).filter(ok); break;
			case 'pinned': files = (app.config.pinnedNotes ?? []).map((p) => app.vault.getFileByPath(p)).filter(ok); break;
			case 'search': {
				const paths = new Set([...app.search.index.searchNames(rule.query, limit).hits.map((h) => h.path), ...app.search.index.searchText(rule.query, limit).hits.map((h) => h.path)]);
				files = [...paths].map((p) => app.vault.getFileByPath(p)).filter(ok);
				break;
			}
		}
		return files.slice(0, limit);
	};

	const drawElement = async (p: CustomPlank, e: PlankElement, i: number, sec: HTMLElement) => {
		switch (e.type) {
			case 'commands': {
				if (!e.commands.length) empty(sec, 'No commands yet: choose some in “Customise this plank”.');
				for (const id of e.commands) {
					const c = app.commands.findCommand(id);
					if (!c) { empty(sec, `${id} (not available: its plugin may be off)`); continue; }
					const key = app.commands.hotkeysFor(c)[0];
					const available = app.commands.isAvailable(c);
					row(sec, jetty, commandLabel(c), () => { jetty.close(); app.commands.executeCommand(c); }, {
						icon: c.icon ?? 'terminal', badge: key ? formatHotkey(key) : undefined, tip: available ? undefined : 'Not available here', cls: `is-command${available ? '' : ' is-missing'}`,
					});
				}
				return;
			}
			case 'files': {
				const folder = e.folder ? app.vault.getFolderByPath(e.folder) : app.vault.getRoot();
				if (!folder) { empty(sec, `${e.folder} is not in this trove.`); return; }
				const key = `${p.id}:${i}`;
				if (!treeOpen.has(key)) treeOpen.set(key, new Set());
				filesTree(app, jetty, sec, treeOpen.get(key)!, folder, false);
				return;
			}
			case 'notes': {
				const files = notesFor(e.rule, e.limit ?? 20);
				if (!files.length) { empty(sec, 'No notes match.'); return; }
				for (const f of files) {
					const r = row(sec, jetty, f.basename, (where) => {
						if (where === 'insert') {
							jetty.insertText(`[[${app.metadataCache.fileToLinktext(f, app.workspace.getActiveFile()?.path ?? '')}]]`);
							return;
						}
						jetty.close();
						void openFileIn(app, f, where);
					}, {
						icon: 'file-text', detail: f.parent && !f.parent.isRoot() ? placeName(f.parent) : undefined, actions: () => noteActions(app, jetty, f),
					});
					r.dataset.path = f.path;
					draggablePath(r, f.path);
				}
				return;
			}
			case 'section': {
				const plank = app.jetty.planks.get(e.plank);
				if (!plank || e.plank.startsWith('custom:')) { empty(sec, `${e.plank} is not available (its plugin may be off).`); return; }
				await plank.render(sec, {});
				return;
			}
		}
	};

	function makePlank(p: CustomPlank): JettyPlank {
		return {
			id: plankId(p), title: p.title, icon: p.icon ?? 'layout-list', source: 'custom',
			render: async (el, { isCurrent }) => {
				if (!p.elements.length) empty(el, 'This plank is empty: add commands, a file tree, a note list or a built-in section.');
				for (const [i, e] of p.elements.entries()) {
					await drawElement(p, e, i, section(el, elementHeading(e, title)));
					if (isCurrent?.() === false) return;
				}
				row(el, jetty, 'Customise this plank…', () => editContents(p.id), { icon: 'settings-2', cls: 'is-command', tip: 'Add, change, move or remove what it shows' });
			},
		};
	}

	// -------------------------------------------------------------------------------------------
	// Editing, as lists in the Jetty

	/** A list item: `tip` says what choosing it does (its tooltip); `detail`, shown beside it, is for a state worth seeing at a glance. */
	const item = (id: string, type: string, t: string, icon: string, tip: string | undefined, run: () => unknown, detail?: string): SearchResult => ({ id, type, title: t, icon, tip, detail, open: () => { void run(); } });

	/** Every plank: shown or hidden, in order; Enter on one for what to do with it. */
	const arrange = () => {
		const hidden = new Set(config.hidden);
		let n = 0;
		const ids = app.jetty.allPlanks().map((p) => p.id);
		const items = app.jetty.allPlanks().map((p, i) => {
			const shown = !hidden.has(p.id);
			if (shown) n++;
			const it = item(`arrange:${p.id}`, 'Planks', p.title, p.icon ?? 'panel-top', undefined, () => plankMenu(p.id), `${shown ? (n <= 9 ? `Tab ${n}` : 'Shown') : 'Hidden'}${p.id.startsWith('custom:') ? ' · yours' : ''}`);
			// Drag a plank onto another to put it there.
			it.reorder = { group: 'planks', index: i, move: (to) => save({ ...config, order: moveItem(ids, i, to - i) }).then(arrange) };
			return it;
		});
		items.push(item('arrange:new', 'Change', 'New plank…', 'plus', 'Build one from commands, file trees, note lists and sections', newPlank));
		items.push(item('arrange:template', 'Change', "Save these planks as a template…", 'layout-list', 'Offered when you create a new trove', () => promptSaveTemplate(app)));
		if (config.order.length || config.hidden.length) items.push(item('arrange:reset', 'Change', 'Show every plank in its usual order', 'rotate-ccw', 'Your own planks stay', () => save({ ...config, order: [], hidden: [] }).then(arrange)));
		jetty.showList("Arrange the Jetty's planks", items, { stay: true });
	};

	const setShown = async (id: string, shown: boolean) => {
		if (config.hidden.includes(id) !== shown) return;
		await save({ ...config, hidden: [...config.hidden.filter((h) => h !== id), ...(shown ? [] : [id])] });
	};

	const plankMenu = (id: string) => {
		const p = app.jetty.planks.get(id);
		if (!p) { arrange(); return; }
		const hidden = config.hidden.includes(id);
		const ids = app.jetty.allPlanks().map((x) => x.id);
		const at = ids.indexOf(id);
		const move = (by: number) => save({ ...config, order: moveItem(ids, at, by) }).then(() => plankMenu(id));
		const items: SearchResult[] = [
			hidden
				? item('plank:show', p.title, 'Show it as a tab', 'eye', undefined, () => setShown(id, true).then(() => plankMenu(id)))
				: item('plank:hide', p.title, 'Hide it', 'eye-off', 'It can still be opened by its command', () => setShown(id, false).then(() => plankMenu(id))),
		];
		if (at > 0) items.push(item('plank:earlier', p.title, 'Move it earlier', 'arrow-up', undefined, () => move(-1)));
		if (at < ids.length - 1) items.push(item('plank:later', p.title, 'Move it later', 'arrow-down', undefined, () => move(1)));
		const own = id.startsWith('custom:') ? find(id.slice('custom:'.length)) : undefined;
		if (own) {
			items.push(item('plank:edit', p.title, 'Change what it shows…', 'settings-2', `${own.elements.length} ${own.elements.length === 1 ? 'element' : 'elements'}`, () => editContents(own.id)));
			items.push(item('plank:rename', p.title, 'Rename…', 'pencil', undefined, () => new NameModal(app, 'Rename plank', own.title, 'Rename', (name) => {
				if (name.trim()) void update(own.id, (x) => ({ ...x, title: name.trim() })).then(() => plankMenu(id));
			}).open()));
			items.push(item('plank:delete', p.title, 'Delete this plank…', 'trash-2', 'Only the plank: no notes or files', () => new ConfirmModal(app, `Delete “${own.title}”?`, 'The plank goes; the notes, folders and commands it showed are not touched.', 'Delete', () => {
				void save({ ...config, planks: config.planks.filter((x) => x.id !== own.id), order: config.order.filter((x) => x !== id), hidden: config.hidden.filter((x) => x !== id) }).then(arrange);
			}).open()));
		} else items.push(item('plank:open', p.title, 'Open it', 'arrow-right', undefined, () => jetty.showPlank(id)));
		items.push(item('plank:back', p.title, 'Back to all planks', 'arrow-left', undefined, arrange));
		jetty.showList(p.title, items, { onBack: arrange, stay: true });
	};

	const newPlank = () => new NameModal(app, 'New plank', '', 'Create', (name) => {
		const t = name.trim();
		if (!t) return;
		const id = newPlankId(t, config.planks.map((p) => p.id));
		void save({ ...config, planks: [...config.planks, { id, title: t, elements: [] }] }).then(() => editContents(id));
	}).open();

	/** A plank's contents: Enter on an element for what to do with it; then ways to add one. */
	const editContents = (pid: string) => {
		const p = find(pid);
		if (!p) { arrange(); return; }
		const items = p.elements.map((e, i) => {
			const it = item(`el:${i}`, 'Shows', describeElement(e, title), ELEMENT_ICONS[e.type], undefined, () => elementMenu(pid, i), e.title ? `Heading: ${e.title}` : undefined);
			// Drag an element onto another to put it there.
			it.reorder = { group: 'elements', index: i, move: (to) => update(pid, (x) => ({ ...x, elements: moveItem(x.elements, i, to - i) })).then(() => editContents(pid)) };
			return it;
		});
		const add = (e: PlankElement) => update(pid, (x) => ({ ...x, elements: [...x.elements, e] }));
		items.push(item('add:commands', 'Add', 'Add commands…', 'terminal', 'Buttons for any command, a plugin\'s too', () => add({ type: 'commands', commands: [] }).then(() => pickCommands(pid, find(pid)!.elements.length - 1))));
		items.push(item('add:files', 'Add', 'Add a file tree…', 'folder-tree', 'A folder and everything in it, or the whole trove', () => pickFolder('File tree of…', (folder) => add({ type: 'files', folder }).then(() => editContents(pid)), () => editContents(pid))));
		items.push(item('add:notes', 'Add', 'Add a note list…', 'list', 'Notes in a folder, with a tag, recent, pinned, or matching words', () => pickRule((rule) => add({ type: 'notes', rule }).then(() => editContents(pid)), () => editContents(pid))));
		items.push(item('add:section', 'Add', 'Add a built-in section…', 'panel-top', 'Outline, Authorities, Layout …', () => pickSection((plank) => add({ type: 'section', plank }).then(() => editContents(pid)), () => editContents(pid))));
		items.push(item('done', 'Add', `Show “${p.title}”`, 'arrow-right', undefined, () => jetty.showPlank(plankId(p))));
		jetty.showList(`${p.title}: what it shows`, items, { preserve: true, onBack: () => plankMenu(plankId(p)), stay: true });
	};

	const elementMenu = (pid: string, i: number) => {
		const p = find(pid);
		const e = p?.elements[i];
		if (!p || !e) { editContents(pid); return; }
		const set = (next: PlankElement) => update(pid, (x) => ({ ...x, elements: x.elements.map((y, j) => (j === i ? next : y)) }));
		const name = describeElement(e, title);
		const items: SearchResult[] = [];
		if (e.type === 'commands') items.push(item('el:change', name, 'Choose its commands…', 'terminal', undefined, () => pickCommands(pid, i)));
		if (e.type === 'files') items.push(item('el:change', name, 'Change its folder…', 'folder-tree', undefined, () => pickFolder('File tree of…', (folder) => set({ ...e, folder }).then(() => elementMenu(pid, i)), () => elementMenu(pid, i))));
		if (e.type === 'notes') items.push(item('el:change', name, 'Change which notes…', 'list', undefined, () => pickRule((rule) => set({ ...e, rule }).then(() => elementMenu(pid, i)), () => elementMenu(pid, i))));
		if (e.type === 'section') items.push(item('el:change', name, 'Change the section…', 'panel-top', undefined, () => pickSection((plank) => set({ ...e, plank }).then(() => elementMenu(pid, i)), () => elementMenu(pid, i))));
		items.push(item('el:heading', name, `Heading: ${e.title ?? elementHeading(e, title)}…`, 'heading', 'Change the heading this shows under', () => new NameModal(app, 'Heading (empty for the usual one)', e.title ?? '', 'Save', (t) => {
			const { title: _old, ...rest } = e;
			void set(t.trim() ? { ...rest, title: t.trim() } as PlankElement : rest as PlankElement).then(() => elementMenu(pid, i));
		}).open()));
		if (i > 0) items.push(item('el:up', name, 'Move it up', 'arrow-up', undefined, () => update(pid, (x) => ({ ...x, elements: moveItem(x.elements, i, -1) })).then(() => elementMenu(pid, i - 1))));
		if (i < p.elements.length - 1) items.push(item('el:down', name, 'Move it down', 'arrow-down', undefined, () => update(pid, (x) => ({ ...x, elements: moveItem(x.elements, i, 1) })).then(() => elementMenu(pid, i + 1))));
		items.push(item('el:remove', name, 'Remove it', 'trash-2', 'From this plank only', () => update(pid, (x) => ({ ...x, elements: x.elements.filter((_, j) => j !== i) })).then(() => editContents(pid))));
		items.push(item('el:back', name, `Back to “${p.title}”`, 'arrow-left', undefined, () => editContents(pid)));
		jetty.showList(name, items, { onBack: () => editContents(pid), stay: true });
	};

	/** Every command, those already in element `i` ticked: Enter adds or removes one; type to filter. */
	const pickCommands = (pid: string, i: number) => {
		const e = find(pid)?.elements[i];
		if (!e || e.type !== 'commands') { editContents(pid); return; }
		const chosen = new Set(e.commands);
		const items: SearchResult[] = [item('cmd:done', 'Done', `Done (${chosen.size} chosen)`, 'check', 'Back to the plank', () => editContents(pid))];
		const all = app.commands.listCommands().filter((c) => !c.id.startsWith('app:jetty-plank-')).sort((a, b) => a.name.localeCompare(b.name));
		for (const c of all) {
			const on = chosen.has(c.id);
			items.push(item(`cmd:${c.id}`, on ? 'In this plank' : 'Commands', commandLabel(c), on ? 'check-square' : (c.icon ?? 'square'), undefined, () => {
				const commands = on ? e.commands.filter((x) => x !== c.id) : [...e.commands, c.id];
				void update(pid, (x) => ({ ...x, elements: x.elements.map((y, j) => (j === i ? { ...e, commands } : y)) })).then(() => pickCommands(pid, i));
			}));
		}
		jetty.showList('Choose commands (Enter adds or removes one)', items, { preserve: true, onBack: () => editContents(pid), stay: true });
	};

	const pickFolder = (heading: string, then: (folder: string) => unknown, onBack?: () => void) => {
		const folders = app.vault.getAllFolders().filter((f) => !f.isRoot() && !f.path.split('/').some((x) => x.startsWith('.'))).sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }));
		jetty.showList(heading, [
			item('folder:', 'Folders', 'The whole trove', 'house', undefined, () => then('')),
			...folders.map((f) => item(`folder:${f.path}`, 'Folders', f.path.replace(/\//g, ' › '), 'folder', undefined, () => then(f.path))),
		], { onBack, stay: true });
	};

	const pickRule = (then: (rule: NoteRule) => unknown, onBack?: () => void) => {
		jetty.showList('Which notes?', [
			item('rule:folder', 'Notes', 'In a folder…', 'folder', 'Its notes and those in folders inside it', () => pickFolder('Notes in…', (folder) => then({ kind: 'folder', folder }), () => pickRule(then, onBack))),
			item('rule:tag', 'Notes', 'With a tag…', 'tag', 'In their properties or text', pickTag(then, () => pickRule(then, onBack))),
			item('rule:recent', 'Notes', 'Recent notes', 'clock', undefined, () => then({ kind: 'recent' })),
			item('rule:pinned', 'Notes', 'Pinned notes', 'pin', undefined, () => then({ kind: 'pinned' })),
			item('rule:search', 'Notes', 'Matching words…', 'search', 'In their names or text, as in the Jetty\'s search', () => new NameModal(app, 'Notes matching', '', 'Save', (q) => { if (q.trim()) void then({ kind: 'search', query: q.trim() }); }).open()),
		], { onBack, stay: true });
	};

	const pickTag = (then: (rule: NoteRule) => unknown, onBack?: () => void) => () => {
		const counts = new Map<string, number>();
		for (const f of app.vault.getMarkdownFiles()) {
			const cache = app.metadataCache.getFileCache(f);
			for (const t of new Set((cache ? getAllTags(cache) ?? [] : []).map((x) => x.replace(/^#/, '')))) counts.set(t, (counts.get(t) ?? 0) + 1);
		}
		const tags = [...counts].sort((a, b) => a[0].localeCompare(b[0]));
		if (!tags.length) { new Notice('No note has a tag yet.'); return; }
		jetty.showList('Notes tagged…', tags.map(([t, n]) => item(`tag:${t}`, 'Tags', `#${t}`, 'tag', undefined, () => then({ kind: 'tag', tag: t }), `${n} ${n === 1 ? 'note' : 'notes'}`)), { onBack, stay: true });
	};

	const pickSection = (then: (plank: string) => unknown, onBack?: () => void) => {
		const planks = app.jetty.allPlanks().filter((p) => !p.id.startsWith('custom:'));
		jetty.showList('Show the contents of…', planks.map((p) => item(`section:${p.id}`, 'Planks', p.title, p.icon ?? 'panel-top', p.source && p.source !== 'core' ? 'From a plugin' : undefined, () => then(p.id))), { onBack, stay: true });
	};

	// -------------------------------------------------------------------------------------------

	// A Jetty tab dragged onto another: the dragged plank takes that place.
	const tabMoved = app.workspace.on('jetty-move-plank', (id: string, target: string) => {
		const ids = app.jetty.allPlanks().map((p) => p.id);
		const from = ids.indexOf(id);
		const to = ids.indexOf(target);
		if (from < 0 || to < 0 || from === to) return;
		void save({ ...config, order: moveItem(ids, from, to - from) });
	});

	const shownSet = app.jetty.on('set-plank-shown', (id: string, shown: boolean) => { void setShown(id, shown); });

	app.commands.addCommand({ id: 'app:arrange-planks', name: "Arrange planks", icon: 'layout-list', section: 'Jetty', aliases: ['Customise planks', 'Hide plank', 'Reorder planks', 'Edit planks'], run: () => arrange() });
	app.commands.addCommand({ id: 'app:new-plank', name: 'New plank…', icon: 'plus', section: 'Jetty', aliases: ['Custom plank', 'Make a plank'], run: () => newPlank() });
	void load();
	return () => {
		app.workspace.offref(tabMoved);
		app.jetty.offref(shownSet);
		for (const r of registered) r();
		registered = [];
		app.jetty.setArrangement({ order: [], hidden: [] });
		app.commands.removeCommand('app:arrange-planks');
		app.commands.removeCommand('app:new-plank');
	};
}
