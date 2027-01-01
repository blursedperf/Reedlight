/**
 * Database: the trove's notes in a table, by their properties. A database is a `.base` file (the same YAML as
 * Obsidian's Bases) saying which notes to show, the columns, the sort and the grouping; it opens in a pane.
 */
import { type App, Modal, Notice, type OpenWhere, Plugin, type SearchResult, Setting, TFile, debounce, normalizePath, stringifyYaml } from '@ragstone/api';
import { replaceBlock } from './blocks';
import { type Base, newBase } from './base';
import { type PlankState, propertiesPlank } from './plank';
import { type BaseSource, DatabaseBody } from './view';
import { DATABASE_VIEW, DatabaseView, fileSource } from './file-view';
import { DEFAULT_SETTINGS, type DatabaseSettings, DatabaseSettingTab, readSettings } from './settings';

export default class DatabasePlugin extends Plugin {
	settings: DatabaseSettings = { ...DEFAULT_SETTINGS };
	private readonly settingListeners = new Set<() => void>();

	override async onload(): Promise<void> {
		this.settings = readSettings(await this.loadData());
		this.addSettingTab(new DatabaseSettingTab(this.app, this));
		this.registerView(DATABASE_VIEW, (leaf) => new DatabaseView(leaf));
		this.registerExtensions(['base'], DATABASE_VIEW);

		const embedOptions = () => ({
			embedded: true,
			embedSettings: () => this.settings,
			setEmbedSettings: (patch: Partial<DatabaseSettings>) => this.updateSettings(patch),
			onEmbedSettingsChange: (cb: () => void) => {
				this.settingListeners.add(cb);
				return () => { this.settingListeners.delete(cb); };
			},
		});

		// In notes: ![[Cases.base]] (or ![[Cases.base#View]]) shows that database; a ```base block, one written there.
		this.registerEmbed(['base'], ({ file, subpath }) => {
			const el = createDiv({ cls: 'database-embed' });
			const body = new DatabaseBody(this.app, el, fileSource(this.app, file), {
				...embedOptions(),
				viewName: subpath.replace(/^#/, '') || undefined,
				open: () => void this.open(file, 'current'),
			});
			body.load();
			return { el, dispose: () => body.unload() };
		});
		this.registerMarkdownCodeBlockProcessor('base', (source, el, ctx) => {
			const box = el.createDiv({ cls: 'database-embed' });
			// The arrow keys from the note's text ask the element the block was given: the table takes it.
			el.addEventListener('ragstone-enter', (e) => {
				if (!box.dispatchEvent(new CustomEvent('ragstone-enter', { cancelable: true, detail: (e as CustomEvent).detail }))) e.preventDefault();
			});
			ctx.addChild(new DatabaseBody(this.app, box, this.blockSource(ctx.sourcePath, source, ctx.keepDrawn), embedOptions()));
		});

		// Tables and boards of other plugins' rows (Tasks' tab).
		this.registerDataViews((el, { name, rows, read, write, toolbar, viewName, onViewChange }) =>
			new DatabaseBody(this.app, el, { name, read, write }, { rows, toolbar, viewName, onViewChange }));

		// The Properties plank in the Jetty, drawn again as notes' properties change.
		const state: PlankState = { expanded: new Set() };
		this.registerJettyPlank(propertiesPlank({ app: this.app, databaseFor: (key) => this.databaseFor(key), open: (f, where) => this.open(f, where) }, state));
		const refresh = debounce(() => this.app.jetty.refreshPlank(`${this.manifest.id}:properties`), 300, true);
		this.registerEvent(this.app.metadataCache.on('changed', () => refresh()));
		this.registerEvent(this.app.metadataCache.on('deleted', () => refresh()));

		this.addCommand({
			id: 'new',
			name: 'New database',
			icon: 'table',
			callback: () => void this.create(),
		});

		this.registerSearchProvider({
			id: 'databases',
			title: 'Databases',
			prefixes: [''],
			search: (q) => {
				const words = q.text.toLowerCase().split(/\s+/).filter(Boolean);
				if (!words.length && q.only !== 'Databases') return [];
				return this.app.vault.getFiles()
					.filter((f) => f.extension === 'base' && words.every((w) => f.path.toLowerCase().includes(w)))
					.map((f): SearchResult => ({
						id: f.path,
						type: 'Databases',
						title: f.basename,
						detail: f.parent && f.parent.path !== '/' ? f.parent.path : undefined,
						tip: 'Open this database',
						icon: 'table',
						score: f.basename.toLowerCase().startsWith(words[0] ?? '') ? 60 : 40,
						open: (where) => this.open(f, where),
					}));
			},
		});
	}

	/** A new database, named first, in the folder of the note open, showing every note; opened to be shaped. */
	private async create(): Promise<void> {
		const name = await askName(this.app);
		if (name !== null) await this.make(name, newBase());
	}

	/** A database of the notes that have `key`, grouped by its values (from the Properties plank). */
	async databaseFor(key: string): Promise<void> {
		const id = `note.${key}`;
		await this.make(key, {
			filters: { and: [`file.hasProperty(${JSON.stringify(key)})`] },
			views: [{ type: 'table', name: key, order: ['file.name', id, 'file.folder'], groupBy: { property: id, direction: 'ASC' } }],
		});
	}

	/** Save `base` as "<name>.base" (numbered if taken) in the folder of the note open, and open it. */
	private async make(typed: string, base: Base): Promise<void> {
		const name = typed.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim() || 'Database';
		const active = this.app.workspace.getActiveFile();
		const folder = active?.parent && active.parent.path !== '/' ? active.parent.path : '';
		const at = (n: number) => normalizePath(`${folder ? `${folder}/` : ''}${name}${n > 1 ? ` ${n}` : ''}.base`);
		let n = 1;
		while (this.app.vault.getAbstractFileByPath(at(n))) n++;
		const file = await this.app.vault.create(at(n), stringifyYaml(base));
		await this.open(file, 'current');
	}

	/** A ```base block in the note at `path` as a database's source: a change to the view is saved into the block. */
	private blockSource(path: string, source: string, keepDrawn?: (next: string) => void): BaseSource {
		let current = source;
		const app = this.app;
		return {
			name: `Database in ${path.replace(/^.*\//, '').replace(/\.md$/, '')}`,
			read: async () => current,
			folder: () => (path.includes('/') ? path.replace(/\/[^/]*$/, '') : ''),
			write: async (yaml) => {
				const f = app.vault.getFileByPath(path);
				if (!f) return;
				const editor = app.workspace.editorForFile(f);
				const text = editor ? editor.getValue() : await app.vault.read(f);
				const next = replaceBlock(text, current, yaml);
				if (next === null) { new Notice('The database block was not found in the note, so the change was not saved.'); return; }
				current = yaml;
				// Live preview keeps this table as it is (focus, scroll, the view shown) rather than drawing it afresh.
				keepDrawn?.(yaml);
				// Open in an editor: only what differs changes, as one edit (undone with the note's own undo).
				if (editor) editor.replaceWhole(next);
				else await app.vault.modify(f, next);
			},
		};
	}

	async updateSettings(patch: Partial<DatabaseSettings>): Promise<void> {
		this.settings = readSettings({ ...this.settings, ...patch });
		await this.saveData(this.settings);
		for (const cb of this.settingListeners) cb();
	}

	async open(file: TFile, where: OpenWhere): Promise<void> {
		const leaf = where === 'current' ? this.app.workspace.getLeaf(false) : this.app.workspace.getLeaf('split', where === 'below' ? 'horizontal' : 'vertical');
		await leaf.openFile(file);
	}
}

/** Asks what to call a new database; null if it was cancelled. */
function askName(app: App): Promise<string | null> {
	return new Promise((resolve) => {
		const modal = new Modal(app);
		let value = '';
		let done = false;
		const finish = (v: string | null) => { if (done) return; done = true; resolve(v); modal.close(); };
		modal.setTitle('New database');
		new Setting(modal.contentEl).setName('Name').addText((t) => {
			t.setPlaceholder('Cases to brief').onChange((v) => { value = v; });
			t.inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(value); } });
			window.setTimeout(() => t.inputEl.focus(), 0);
		});
		new Setting(modal.contentEl)
			.addButton((b) => b.setButtonText('Cancel').onClick(() => finish(null)))
			.addButton((b) => b.setButtonText('Create').setCta().onClick(() => finish(value)));
		modal.onClose = () => { modal.contentEl.empty(); finish(null); };
		modal.open();
	});
}
