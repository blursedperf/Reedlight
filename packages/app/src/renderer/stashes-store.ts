/**
 * The trove's stash/topic tags (see stashes-model.ts), loaded once from `.reedlight/stashes.json`
 * saved on every change, and kept right when folders are renamed,
 * moved or deleted. Changes fire `stashes-changed` on the workspace.
 */
import { type App, TFolder } from '@reedlight/api';
import { type StashKind, type StashTagMap, deleteStashTags, parseStashTags, renameStashTags } from './stashes-model';

export class StashesStore {
	tags: StashTagMap = {};
	loaded = false;

	constructor(private app: App) {
		app.vault.on('rename', (file, oldPath: string) => {
			if (!(file instanceof TFolder) || !Object.keys(this.tags).some((p) => p === oldPath || p.startsWith(`${oldPath}/`))) return;
			void this.replace(renameStashTags(this.tags, oldPath, file.path));
		});
		app.vault.on('delete', (file) => {
			if (!(file instanceof TFolder) || !Object.keys(this.tags).some((p) => p === file.path || p.startsWith(`${file.path}/`))) return;
			void this.replace(deleteStashTags(this.tags, file.path));
		});
	}

	private get path(): string { return `${this.app.vault.configDir}/stashes.json`; }

	async load(): Promise<void> {
		try {
			const adapter = this.app.vault.adapter;
			if (await adapter.exists(this.path)) {
				this.tags = parseStashTags(await adapter.read(this.path));
			} else {
				this.tags = {};
			}
		} catch {
			this.tags = {};
		}
		this.loaded = true;
		this.app.workspace.trigger('stashes-changed');
	}

	kind(path: string): StashKind | null { return this.tags[path] ?? null; }
	get isEmpty(): boolean { return Object.keys(this.tags).length === 0; }

	/** Tag a folder as a stash or topic, or (null) take it out of Stashes. */
	async set(path: string, kind: StashKind | null): Promise<void> {
		const next = { ...this.tags };
		if (kind) next[path] = kind;
		else delete next[path];
		await this.replace(next);
	}

	async replace(tags: StashTagMap): Promise<void> {
		this.tags = Object.fromEntries(Object.entries(tags).sort(([a], [b]) => a.localeCompare(b)));
		await this.app.vault.adapter.write(this.path, JSON.stringify(this.tags, null, '\t'));
		this.app.workspace.trigger('stashes-changed');
	}
}

const stores = new WeakMap<App, StashesStore>();

/** The trove's stash/topic tags (made, and loading, on first use). */
export function stashesStore(app: App): StashesStore {
	let s = stores.get(app);
	if (!s) {
		s = new StashesStore(app);
		stores.set(app, s);
		void s.load();
	}
	return s;
}
