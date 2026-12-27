/**
 * Every note in the trove as a database row, and the values one property takes across them (the Properties plank
 * and the database's filters and value lists).
 */
import { type App, type DataViewSource, Notice, type PropertyType, type UndoChange, getAllTags } from '@reedlight/api';
import { FILE_PROPERTIES } from './base';
import { isEmpty, type Row, text } from './expr';

/** Every note in the trove as a row (locked notes are left out: their properties are not to be read). */
export function troveRows(app: App): Row[] {
	const rows: Row[] = [];
	for (const f of app.vault.getMarkdownFiles()) {
		if (app.isLocked(f)) continue;
		const cache = app.metadataCache.getFileCache(f);
		rows.push({
			path: f.path,
			name: f.basename,
			folder: f.parent && f.parent.path !== '/' ? f.parent.path : '',
			ext: f.extension,
			mtime: f.stat.mtime,
			ctime: f.stat.ctime,
			size: f.stat.size,
			tags: (cache ? getAllTags(cache) ?? [] : []).map((t) => t.replace(/^#/, '')),
			links: (cache?.links ?? []).map((l) => l.link),
			props: { ...(cache?.frontmatter ?? {}) },
		});
	}
	return rows;
}

/** The trove's notes as a database's rows: what a database shows unless it is given another source. */
export class NoteRows implements DataViewSource {
	readonly noun = { one: 'note', many: 'notes' };
	readonly fileProperties = FILE_PROPERTIES;

	constructor(private readonly app: App) {}

	rows(): Row[] { return troveRows(this.app); }

	properties(): { key: string; type: PropertyType; count: number }[] { return this.app.metadataCache.getPropertyKeys(); }

	kind(key: string): PropertyType | null { return this.app.metadataCache.getPropertyKind(key) ?? null; }

	editable(): boolean { return true; }

	/** A note's property as it is now, from the metadata cache. */
	current(path: string, key: string): unknown {
		const f = this.app.vault.getFileByPath(path);
		return f ? this.app.metadataCache.getFileCache(f)?.frontmatter?.[key] ?? null : null;
	}

	/** Set a note's property (only it: the rest of the note's YAML is kept as written). */
	async write(path: string, key: string, value: unknown): Promise<UndoChange> {
		const f = this.app.vault.getFileByPath(path);
		if (!f) return null;
		const before = this.app.metadataCache.getFileCache(f)?.frontmatter ?? {};
		const had = Object.prototype.hasOwnProperty.call(before, key);
		const old = before[key];
		try {
			await this.app.fileManager.processFrontMatter(f, (fm: Record<string, unknown>) => {
				if (value === undefined) delete fm[key]; else fm[key] = value;
			});
		} catch (e) {
			new Notice(`${f.basename} was not changed: ${(e as Error).message}`);
			return null;
		}
		return () => this.write(path, key, had ? old : undefined);
	}

	async open(path: string, newTab: boolean): Promise<void> {
		const f = this.app.vault.getFileByPath(path);
		if (f) await this.app.workspace.getLeaf(newTab ? 'tab' : false).openFile(f);
	}
}

/** The values `key` has across the trove, each with how many notes have it (a list's items each counted), most used first. */
export function propertyValues(rows: Row[], key: string): { value: unknown; label: string; count: number; paths: string[] }[] {
	const counts = new Map<string, { value: unknown; label: string; count: number; paths: string[] }>();
	for (const r of rows) {
		const v = r.props[key];
		for (const x of Array.isArray(v) ? v : [v]) {
			if (isEmpty(x)) continue;
			const k = text(x).toLowerCase();
			const e = counts.get(k) ?? { value: x, label: text(x), count: 0, paths: [] as string[] };
			if (e.paths[e.paths.length - 1] !== r.path) { e.count++; e.paths.push(r.path); }
			counts.set(k, e);
		}
	}
	return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, undefined, { numeric: true }));
}
