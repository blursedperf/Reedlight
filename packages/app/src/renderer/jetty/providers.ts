/**
 * The Jetty's built-in search providers (Phase 2: enough to drive the shell; Phase 3 adds the index,
 * full text and ranking by use). Locked notes are left out here and again by the Jetty itself.
 */
import {
	type App, type Command, type ListedSetting, type OpenWhere, type ResultEdit, type SearchResult, type SettingState, MarkdownView, Platform, TFile,
	consolidateNoteHits, formatHotkey, fuzzyScore, getAllTags, isPluginPrefix, wordMatch, FileView, type WorkspaceLeaf,
	commandLabel, settingText, stepNumber,
} from '@ragstone/api';
import type { Jetty } from './jetty';
import { countNotes } from './planks/common';
import { revealInTroveFiles } from './planks/trove';
import { createNote, notePlaces, placeName } from '../dialogs';

/** The best score of `q` against any of `texts` (the first counts most); word-wise for commands and settings. */
function best(q: string, texts: (string | undefined)[], match: (q: string, t: string) => number | null = fuzzyScore): number | null {
	let top: number | null = null;
	texts.forEach((t, i) => {
		if (!t) return;
		const s = match(q, t);
		if (s !== null) { const w = s - i * 2; if (top === null || w > top) top = w; }
	});
	return top;
}

/** A heading as text: "From *Terra Nullius* to `x`" → "From Terra Nullius to x". */
export function plainHeading(h: string): string {
	return h.replace(/(\*\*|__|\*|_|`|~~|==)(?=\S)(.+?)(?<=\S)\1/g, '$2').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
}

/** Open `file` with the cursor on `line`. */
export async function openFileAtLine(app: App, file: TFile, line: number, where: OpenWhere): Promise<void> {
	await openFileIn(app, file, where);
	const view = app.workspace.getActiveViewOfType(MarkdownView);
	if (view?.file === file && view.getMode() === 'source') {
		view.editor.setCursor({ line, ch: 0 });
		view.editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);
	}
}

/** Open `file` here, in a new pane to the right, or below. */
export function openFileIn(app: App, file: TFile, where: OpenWhere, subpath?: string): Promise<void> {
	let leaf: WorkspaceLeaf;
	if (where === 'current') {
		// The tab already showing it, if any; otherwise a new tab (an empty one in front is reused), so the note in
		// use is not replaced. With the setting off, over the note in use, as before.
		let open: WorkspaceLeaf | null = null;
		app.workspace.iterateAllLeaves((l) => { if (!open && l.view instanceof FileView && l.view.file === file) open = l; });
		if (open) {
			const found: WorkspaceLeaf = open;
			found.parent?.selectTab(found);
			app.workspace.setActiveLeaf(found, { focus: true });
			if (subpath && found.view instanceof MarkdownView) found.view.scrollToSubpath(subpath);
			return Promise.resolve();
		}
		leaf = app.workspace.getLeaf(app.config.jettyNewTab !== false ? 'tab' : false);
	} else leaf = app.workspace.getLeaf('split', where === 'right' ? 'vertical' : 'horizontal');
	return leaf.openFile(file).then(() => {
		if (subpath && leaf.view instanceof MarkdownView) leaf.view.scrollToSubpath(subpath);
		app.workspace.setActiveLeaf(leaf, { focus: true });
	});
}

export function registerCoreProviders(app: App, ui: Jetty): () => void {
	const { jetty, commands, vault, metadataCache, workspace, search } = app;
	const hint = (c: Command) => { const k = commands.hotkeysFor(c)[0]; return k ? formatHotkey(k) : undefined; };
	const activePath = () => workspace.getActiveFile()?.path ?? '';
	const fileAt = (path: string) => vault.getFileByPath(path);
	const many = (only: string | undefined, type: string) => (only === type ? 200 : 12);

	const commandResult = (c: Command, score: number): SearchResult => ({
		// Just its name: a command's name says what it does, so nothing follows it (not even its section).
		id: c.id, type: 'Commands', title: commandLabel(c), icon: c.icon ?? 'terminal', score, hint: hint(c),
		open: () => { commands.executeCommand(c); },
	});

	const noteResult = (f: TFile, score: number): SearchResult => ({
		id: f.path, type: 'Notes', title: f.basename, detail: f.parent && !f.parent.isRoot() ? placeName(f.parent) : undefined,
		icon: 'file-text', file: f, score,
		open: (where) => openFileIn(app, f, where),
		insert: () => `[[${metadataCache.fileToLinktext(f, activePath())}]]`,
	});

	// Tag counts, worked out again only after a note changes.
	let tags: Map<string, number> | null = null;
	const tagsStale = [metadataCache.on('changed', () => { tags = null; }), metadataCache.on('deleted', () => { tags = null; }), vault.on('rename', () => { tags = null; })];
	const tagCounts = () => {
		if (tags) return tags;
		tags = new Map();
		for (const f of vault.getMarkdownFiles()) {
			if (app.isLocked(f)) continue;
			const cache = metadataCache.getFileCache(f);
			for (const t of new Set(cache ? getAllTags(cache) ?? [] : [])) tags.set(t, (tags.get(t) ?? 0) + 1);
		}
		return tags;
	};

	// Settings: read again as the Jetty opens, after a change and after the Settings dialog closes, so what each is set to is right.
	let settings: ListedSetting[] | null = null;
	let warming = 0;
	const warm = app.on('jetty-open', () => {
		settings = null;
		// Ready before anything is typed, but not while the Jetty slides down: each page is drawn to read it.
		window.clearTimeout(warming);
		warming = window.setTimeout(() => { settings ??= app.setting.listSettings(); tagCounts(); }, 350);
	});
	const closed = app.on('settings-closed', () => { settings = null; });
	const changed = app.on('config-changed', () => { settings = null; });
	const arranged = app.jetty.on('changed', () => { settings = null; });
	const openSetting = (st: ListedSetting) => { app.setting.open(); app.setting.search(st.name); };
	/** How a setting is changed from its row. The Security page's are left to the page, where their warnings are. */
	const editSetting = (st: ListedSetting): ResultEdit | undefined => {
		const state = st.state;
		if (!state || st.tabId === 'security' || app.config.jettyChangesSettings === false) return undefined;
		const said = (now: ListedSetting | null) => {
			if (now) st.state = now.state;
			return now?.state ? settingText(now.state) : null;
		};
		const set = (to: (now: SettingState) => SettingState['value']) => said(app.setting.readSetting(st, to));
		return {
			value: settingText(state),
			read: () => said(app.setting.readSetting(st)),
			...(state.kind === 'switch' ? { toggle: () => set((now) => !now.value) } : {}),
			...(state.kind === 'choice' ? { choices: () => {
				const now = app.setting.readSetting(st)?.state;
				return now?.kind === 'choice' ? now.options.map((o) => ({ title: o.label, current: o.value === now.value, choose: () => set(() => o.value) })) : [];
			} } : {}),
			...(state.kind === 'number' ? { step: (by: 1 | -1) => set((now) => (now.kind === 'number' ? stepNumber(now, by) : now.value)) } : {}),
		};
	};

	/** Notes with a tag (or a tag under it: #torts finds #torts/duty). */
	const notesTagged = (tag: string): SearchResult[] => {
		const out: SearchResult[] = [];
		const t = tag.toLowerCase();
		for (const f of vault.getMarkdownFiles()) {
			if (app.isLocked(f)) continue;
			const cache = metadataCache.getFileCache(f);
			const tags = (cache ? getAllTags(cache) ?? [] : []).map((x) => x.toLowerCase());
			if (tags.some((x) => x === t || x.startsWith(`${t}/`))) out.push(noteResult(f, 0));
		}
		return out.sort((a, b) => a.title.localeCompare(b.title));
	};

	// "Create note" → : the other places it could go.
	const createElsewhere = jetty.addResultAction({
		id: 'core:create-in', title: 'Create it in another folder…', icon: 'folder-input', source: 'core',
		appliesTo: (r) => r.id.startsWith('create:'),
		run: (r) => {
			const name = r.id.slice('create:'.length);
			ui.open();
			ui.showActionList(`Create “${name}” in`, notePlaces(app, String(app.config.archiveFolder || 'Archive')).map((f) => ({ title: placeName(f), icon: f.isRoot() ? 'house' : 'folder', run: () => createNote(app, f, name) })));
		},
	});

	const removers = [
		createElsewhere,
		jetty.addSearchProvider({
			id: 'core:commands', title: 'Commands', prefixes: ['', '>'], source: 'core',
			search: ({ text, prefix }) => {
				const out: SearchResult[] = [];
				const now = Date.now();
				for (const c of commands.listCommands()) {
					if (c.id === 'app:jetty' || !commands.isAvailable(c)) continue;
					const used = search.usage.score('command', c.id, now);
					if (!text) {
						// The whole list, to browse: recently used first, then by section, A–Z.
						if (prefix === '>') {
							const r = commandResult(c, -c.name.toLowerCase().charCodeAt(0) / 1000 - c.name.length / 1e6);
							r.type = used > 0 ? 'Recently used' : c.section ?? 'Other';
							if (used > 0) r.score = used;
							out.push(r);
						}
						continue;
					}
					const s = best(text, [c.name, ...(c.aliases ?? []), ...(c.keywords ?? []), c.section], wordMatch);
					if (s !== null) out.push(commandResult(c, s + used));
				}
				return out;
			},
		}),
		jetty.addSearchProvider({
			id: 'core:notes', title: 'Notes', prefixes: [''], source: 'core',
			search: ({ text, only }) => {
				if (!text) return [];
				const ctx = search.rankContext();
				const results: SearchResult[] = [];
				const totals: Record<string, number> = {};
				const hasSearchOps = /"|(?:^|\s)-\S/.test(text);
				// Unified Notes group: title, heading and full-text hits consolidated to one row per note (best match wins).
				if (!only || only === 'Notes') {
					const limit = many(only, 'Notes');
					let names: { hits: { path: string; score: number }[]; total: number } | undefined;
					if (!hasSearchOps) {
						if (search.isReady) {
							names = search.index.searchNames(text, limit, ctx);
						} else {
							const hits: { path: string; score: number }[] = [];
							for (const f of vault.getMarkdownFiles()) {
								if (app.isLocked(f)) continue;
								const s = best(text, [f.basename, f.path]);
								if (s !== null) hits.push({ path: f.path, score: s + (ctx.usage?.(f.path) ?? 0) });
							}
							hits.sort((a, b) => b.score - a.score);
							names = { hits: hits.slice(0, limit), total: hits.length };
						}
					}
					const headings = search.isReady && !hasSearchOps && text.length >= 2 ? search.index.searchHeadings(text, limit, ctx) : undefined;
					const textHits = search.isReady && text.length >= 3 ? search.index.searchText(text, limit, ctx) : undefined;
					const consolidated = consolidateNoteHits({ names, headings, text: textHits });
					totals.Notes = consolidated.total;
					for (const h of consolidated.hits) {
						const f = fileAt(h.path);
						if (!f) continue;
						if (h.kind === 'name') {
							results.push(noteResult(f, h.score));
						} else if (h.kind === 'heading') {
							const heading = plainHeading(h.heading.text);
							results.push({
								id: `${h.path}#${h.heading.line}`, type: 'Notes', title: f.basename, detail: `# ${heading}`,
								icon: 'hash', file: f, score: h.score,
								open: (where) => openFileIn(app, f, where, `#${h.heading.text}`),
								insert: () => `[[${metadataCache.fileToLinktext(f, activePath())}#${h.heading.text}]]`,
							});
						} else {
							results.push({
								id: `${h.path}:${h.line}`, type: 'Notes', title: f.basename, detail: h.snippet.trim() || undefined, detailRanges: h.snippet.trim() ? h.ranges : undefined,
								icon: 'text-search', file: f, score: h.score,
								open: (where) => openFileAtLine(app, f, h.line, where),
								insert: () => `[[${metadataCache.fileToLinktext(f, activePath())}]]`,
							});
						}
					}
					if (!search.isReady && text.length >= 3) {
						results.push({ id: 'jetty:indexing', type: 'Notes', title: 'Building search index…', detail: 'Full-text results will appear in a moment', icon: 'search', score: -1e5 });
					}
				}
				// No note by exactly that name: offer to create it (unless the query uses search operators like "phrase" or -exclude).
				if ((!only || only === 'Notes') && !hasSearchOps && !/[\\/:]/.test(text) && !vault.getMarkdownFiles().some((f) => f.basename.toLowerCase() === text.toLowerCase())) {
					const parent = app.fileManager.getNewFileParent(activePath());
					results.push({
						// Its own group, last: Enter opens the best match, never makes a note by accident.
						id: `create:${text}`, type: 'New note', title: `Create note “${text}”`, detail: `in ${placeName(parent)} · → to choose another place`, icon: 'file-plus', score: -1e6,
						open: async (where) => {
							await createNote(app, parent, text, where);
						},
					});
				}
				// Folders by name (Enter shows them in Trove › Files).
				if (!only || only === 'Folders') {
					const archive = String(app.config.archiveFolder || 'Archive');
					const folders: SearchResult[] = [];
					for (const folder of vault.getAllFolders()) {
						if (folder.name.startsWith('.') || folder.path === archive || folder.path.startsWith(`${archive}/`)) continue;
						const s = fuzzyScore(text, folder.name);
						if (s === null || s < 500) continue; // the name contains what was typed
						const notes = countNotes(folder);
						folders.push({
							id: `folder:${folder.path}`, type: 'Folders', title: folder.name, icon: 'folder',
							detail: `${folder.parent && !folder.parent.isRoot() ? `in ${placeName(folder.parent)} · ` : ''}${notes} note${notes === 1 ? '' : 's'} · Enter shows it in Trove › Files`,
							score: s, open: () => { revealInTroveFiles(folder.path); ui.showPlank('core:trove'); },
						});
					}
					totals.Folders = folders.length;
					results.push(...folders);
				}
				return { results, totals };
			},
		}),
		jetty.addSearchProvider({
			// "+name": make a note of that name (Enter), or → to choose the place; if it exists, open it.
			id: 'core:new-note', title: 'New note', prefixes: ['+'], source: 'core',
			search: ({ text }) => {
				const name = text.trim().replace(/\.md$/i, '');
				if (!name) return { results: [] };
				if (/[\\/:]/.test(name)) return { results: [{ id: 'new-note:bad', type: 'New note', title: 'A name cannot contain / \\ or :', icon: 'alert-triangle' }] };
				const parent = app.fileManager.getNewFileParent(activePath());
				const existing = vault.getMarkdownFiles().find((f) => f.basename.toLowerCase() === name.toLowerCase() && !app.isLocked(f));
				const results: SearchResult[] = [];
				if (existing) results.push({ ...noteResult(existing, 1e6), detail: `already exists · ${existing.parent && !existing.parent.isRoot() ? placeName(existing.parent) : 'top of the trove'}` });
				results.push({
					id: `create:${name}`, type: 'New note', title: `Create note “${name}”`, detail: `in ${placeName(parent)} · → to choose another place`, icon: 'file-plus', score: existing ? 0 : 1e6,
					open: async (where) => {
						await createNote(app, parent, name, where);
					},
				});
				return { results };
			},
		}),
		jetty.addSearchProvider({
			id: 'core:settings', title: 'Settings', prefixes: ['', ','], source: 'core',
			search: ({ text, prefix }) => {
				if (text.length < 2 && !prefix) return [];
				settings ??= app.setting.listSettings();
				const out: SearchResult[] = [];
				for (const st of settings) {
					// "," alone lists them in the pages' order, without a row for every command's keys.
					if (!text && st.tabId === 'hotkeys') continue;
					const s = text ? best(text, [st.name, st.tabName, st.desc], wordMatch) : 1000 - out.length;
					if (s === null || s < 50) continue; // close matches only: descriptions are long
					out.push({
						id: `${st.tabId}:${st.name}:${st.at}`, type: 'Settings', title: st.name, detail: st.tabName, icon: 'settings', score: s, stay: true,
						open: () => openSetting(st), actions: () => [{ title: 'Open in Settings', icon: 'settings', stay: true, run: () => openSetting(st) }],
						edit: editSetting(st),
					});
				}
				return out;
			},
		}),
		jetty.addSearchProvider({
			id: 'core:headings', title: 'Headings in this note', prefixes: ['/'], source: 'core',
			search: ({ text }) => {
				const file = workspace.getActiveFile();
				if (!file || app.isLocked(file)) return [];
				const out: SearchResult[] = [];
				(metadataCache.getFileCache(file)?.headings ?? []).forEach((h, i) => {
					const title = plainHeading(h.heading);
					const s = text ? fuzzyScore(text, title) : -i;
					if (s === null) return;
					out.push({
						id: `${file.path}#${i}`, type: 'Headings', title, detail: `${'#'.repeat(h.level)} in ${file.basename}`,
						icon: 'hash', file, score: s,
						open: (where) => {
							const view = workspace.getActiveViewOfType(MarkdownView);
							if (where === 'current' && view?.file === file && view.getMode() === 'source') {
								const line = h.position.start.line;
								view.editor.setCursor({ line, ch: 0 });
								view.editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);
								view.editor.focus();
								return;
							}
							return openFileIn(app, file, where, `#${h.heading}`);
						},
						insert: () => `[[#${h.heading}]]`,
					});
				});
				return out;
			},
		}),
		jetty.addSearchProvider({
			id: 'core:folders-tags', title: 'Folders and tags', prefixes: ['#'], source: 'core',
			search: ({ text }) => {
				const out: SearchResult[] = [];
				for (const folder of vault.getAllFolders()) {
					const s = text ? best(text, [folder.name, folder.path]) : 0;
					if (s === null) continue;
					const notes = folder.children.filter((c) => c instanceof TFile && c.extension === 'md').length;
					out.push({
						id: folder.path, type: 'Folders', title: folder.name, detail: `${folder.path} · ${notes} note${notes === 1 ? '' : 's'}`,
						icon: 'folder', score: s,
						open: () => { revealInTroveFiles(folder.path); ui.showPlank('core:trove'); },
					});
				}
				for (const [tag, n] of tagCounts()) {
					const s = text ? fuzzyScore(text.replace(/^#/, ''), tag.replace(/^#/, '')) : n / 1000;
					if (s === null) continue;
					out.push({
						id: tag, type: 'Tags', title: tag, detail: `${n} note${n === 1 ? '' : 's'}`, icon: 'tag', score: s,
						open: () => ui.showList(`Notes tagged ${tag}`, notesTagged(tag)),
						insert: () => tag,
					});
				}
				return out;
			},
		}),
		jetty.addSearchProvider({
			id: 'core:shortcuts', title: 'Shortcuts', prefixes: ['?'], source: 'core',
			// The cheat sheet: every shortcut from the keymap (as remapped), grouped by section, after the
			// Jetty's own keys and prefixes. Typing narrows it; Enter runs the command.
			search: ({ text }) => {
				const out: SearchResult[] = [];
				const mod = Platform.isMacOS ? '⌘' : 'Ctrl+';
				const fixed: [string, string, string][] = [
					['In the Jetty', '↑ ↓', 'Move through results and plank rows (↑ at the top: back to the search)'],
					document.querySelector('.jetty.has-side-tabs')
						? ['In the Jetty', '↓', 'First plank (with nothing typed), then ↑ ↓ along them and → into one']
						: ['In the Jetty', '← →', 'Previous or next plank (with nothing typed)'],
					['In the Jetty', '↵', 'Open here'],
					['In the Jetty', `${mod}↵`, 'Open to the right'],
					['In the Jetty', Platform.isMacOS ? '⌥↵' : 'Alt+↵', 'Open below'],
					['In the Jetty', Platform.isMacOS ? '⇧↵' : 'Shift+↵', 'Insert as a link at the cursor'],
					['In the Jetty', `→ or ${mod}.`, 'More actions'],
					['In the Jetty', 'Tab', 'Input, results or plank, plank tabs'],
					['In the Jetty', 'Esc', 'Back one step, or close'],
					['In Trove', 'N / F', 'New note / new folder in the selected folder'],
					['In Trove', 'F2', 'Rename the selected note or folder'],
					['In Trove', Platform.isMacOS ? '⌘⌫' : 'Delete', 'Delete the selected note or folder (asks first)'],
					['Prefixes', '>', 'Commands'],
					['Prefixes', '#', 'Folders and tags'],
					['Prefixes', '/', 'Headings in this note'],
					['Prefixes', '@', 'Authorities in this note'],
					['Prefixes', '?', 'This cheat sheet'],
					['Prefixes', '+', 'New note: type its name, Enter'],
					['Prefixes', ',', 'Settings'],
				];
				// Prefixes plugins add ("~"), under the provider's title.
				for (const p of jetty.providers.values()) for (const pre of p.prefixes.filter(isPluginPrefix)) fixed.push(['Prefixes', pre, p.title]);
				fixed.forEach(([type, keys, title], i) => {
					const s = text ? best(text, [title, keys]) : 1000 - i;
					if (s !== null) {
						out.push({
							id: `fixed:${i}`, type, title, score: s, hint: keys, // no icon: the keys say what the row is
							...(type === 'Prefixes' ? { open: () => { ui.open({ query: keys }); } } : {}),
						});
					}
				});
				for (const c of commands.listCommands()) {
					if (!commands.isAvailable(c)) continue;
					const keys = commands.hotkeysFor(c);
					if (!keys.length) continue;
					const s = text ? best(text, [c.name, keys.map(formatHotkey).join(' '), c.section]) : -c.name.charCodeAt(0) / 1000;
					if (s === null) continue;
					out.push({
						id: c.id, type: c.section ?? 'Other', title: commandLabel(c), icon: c.icon ?? 'keyboard', score: s,
						hint: keys.map(formatHotkey).join('  '),
						open: () => { commands.executeCommand(c); },
					});
				}
				return out;
			},
		}),
	];
	return () => {
		app.offref(warm);
		app.offref(closed);
		app.offref(changed);
		app.jetty.offref(arranged);
		metadataCache.offref(tagsStale[0]!); metadataCache.offref(tagsStale[1]!); vault.offref(tagsStale[2]!);
		for (const r of removers) r();
	};
}

