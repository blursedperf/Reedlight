/**
 * Every note in the trove as a database row, and the values one property takes across them (the Properties plank
 * and the database's filters and value lists).
 */
import { type App, getAllTags } from '@reedlight/api';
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
