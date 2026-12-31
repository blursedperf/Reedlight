/**
 * A database: a `.base` file saying which notes to show and how. The same YAML as Obsidian's Bases (filters,
 * formulas, properties, views), so a file reads the same in either app; Ragstone adds nothing it would not keep.
 *
 *   filters:
 *     and:
 *       - file.inFolder("Torts")
 *   views:
 *     - type: table
 *       name: Cases
 *       order: [file.name, note.court, note.year]
 *       sort: [{ property: note.year, direction: DESC }]
 *       groupBy: { property: note.court, direction: ASC }
 */
import { ExprError, type Formulas, type Row, compare, evaluate, compiled, isEmpty, rowId, test, text } from './expr';

export type Filter = string | { and: Filter[] } | { or: Filter[] } | { not: Filter[] };
export type Direction = 'ASC' | 'DESC';

export interface ViewSpec {
	type: string;
	name: string;
	filters?: Filter;
	/** The columns, in order: `file.name`, `note.court`, `formula.age`. */
	order?: string[];
	sort?: { property: string; direction: Direction }[];
	groupBy?: { property: string; direction: Direction };
	/** At most this many notes are shown (Obsidian Bases' own setting). */
	limit?: number;
	/** How many lines of text a cell shows before it is cut short with …: 1 (the default), more, or `all`. Ragstone's own. */
	lines?: number | 'all';
	/** Anything else a view keeps (another app's settings), saved back as it was. */
	[key: string]: unknown;
}

export interface Base {
	filters?: Filter;
	formulas?: Formulas;
	properties?: Record<string, { displayName?: string; [key: string]: unknown }>;
	views: ViewSpec[];
	[key: string]: unknown;
}

/** A new database: every note, in one table. */
export function newBase(): Base {
	return { views: [{ type: 'table', name: 'Table' }] };
}

/** The file's YAML (already parsed) as a database, with a table if it has no views. Throws for what is not one. */
export function readBase(data: unknown): Base {
	if (data === null || data === undefined) return newBase();
	if (typeof data !== 'object' || Array.isArray(data)) throw new Error('A database file holds settings (name: value), not a list or text.');
	const base = data as Base;
	if (!Array.isArray(base.views) || base.views.length === 0) base.views = [{ type: 'table', name: 'Table' }];
	base.views = base.views.map((v, i) => ({ ...v, type: typeof v?.type === 'string' ? v.type : 'table', name: typeof v?.name === 'string' && v.name ? v.name : `View ${i + 1}` }));
	return base;
}

// -------------------------------------------------------------------------------------------------
// Properties: what a column shows

/** "court" and "note.court" are the same property; file and formula properties keep their prefix. */
export function propertyId(p: string): string {
	return /^(note|file|formula)\./.test(p) ? p : `note.${p}`;
}

const FILE_NAMES: Record<string, string> = {
	'file.name': 'Name', 'file.folder': 'Folder', 'file.path': 'Path', 'file.ext': 'Extension', 'file.mtime': 'Modified',
	'file.ctime': 'Created', 'file.size': 'Size', 'file.tags': 'Tags', 'file.links': 'Links',
};

/** The file properties a column can show, in the order the column menu offers them. */
export const FILE_PROPERTIES = Object.keys(FILE_NAMES);

/** A column's heading: its display name, or the property's own name. */
export function propertyName(base: Base, id: string): string {
	const pid = propertyId(id);
	const shown = base.properties?.[pid]?.displayName ?? base.properties?.[id]?.displayName;
	if (shown) return shown;
	return FILE_NAMES[pid] ?? pid.replace(/^(note|formula)\./, '');
}

/** `id`'s value for `row`: a file property, a note's property, or a formula's result. */
export function valueOf(base: Base, row: Row, id: string): unknown {
	const pid = propertyId(id);
	if (pid.startsWith('note.')) return row.props[pid.slice(5)] ?? null;
	if (pid.startsWith('formula.')) return evaluate(compiled(`formula[${JSON.stringify(pid.slice(8))}]`), row, base.formulas ?? {});
	switch (pid) {
		case 'file.name': return row.name;
		case 'file.folder': return row.folder;
		case 'file.path': return row.path;
		case 'file.ext': return row.ext;
		case 'file.mtime': return new Date(row.mtime);
		case 'file.ctime': return new Date(row.ctime);
		case 'file.size': return row.size;
		case 'file.tags': return row.tags;
		case 'file.links': return row.links;
		default: return null;
	}
}

/** A filter that matches notes whose `id` is `value` (holds it, for a list). Written so either app reads it. */
export function valueFilter(id: string, value: unknown, list: boolean): string {
	const pid = propertyId(id);
	const ref = pid.startsWith('note.') ? `note[${JSON.stringify(pid.slice(5))}]` : pid;
	if (isEmpty(value)) return `${ref}.isEmpty()`;
	const lit = typeof value === 'number' || typeof value === 'boolean' ? String(value) : JSON.stringify(text(value));
	return list ? `${ref}.contains(${lit})` : `${ref} == ${lit}`;
}

/** A filter that matches notes in `folder` or the folders inside it. */
export function folderFilter(folder: string): string {
	return `file.inFolder(${JSON.stringify(folder)})`;
}

// -------------------------------------------------------------------------------------------------
// Running a view

export interface Group {
	/** The value the group's notes share (one item of a list); null for notes without one. */
	key: unknown;
	label: string;
	rows: Row[];
}

export interface Result {
	columns: string[];
	/** One group, keyed null with an empty label, when the view is not grouped. */
	groups: Group[];
	/** Notes that matched (each counted once, though a list can put a note in several groups). */
	total: number;
	/** What could not be read in the filters or formulas, if anything: the notes are then not filtered by it. */
	error?: string;
}

function matches(f: Filter | undefined, row: Row, formulas: Formulas): boolean {
	if (f === undefined || f === null) return true;
	if (typeof f === 'string') return f.trim() === '' || test(f, row, formulas);
	if ('and' in f) return (f.and ?? []).every((x) => matches(x, row, formulas));
	if ('or' in f) return (f.or ?? []).length === 0 || f.or.some((x) => matches(x, row, formulas));
	if ('not' in f) return !(f.not ?? []).some((x) => matches(x, row, formulas));
	return true;
}

/** Each filter written in the file, so one that cannot be read can be named. */
function allFilters(f: Filter | undefined, out: string[] = []): string[] {
	if (typeof f === 'string') out.push(f);
	else if (f && typeof f === 'object') for (const x of Object.values(f)) if (Array.isArray(x)) for (const y of x) allFilters(y as Filter, out);
	return out;
}

/** The first problem in the base's filters and formulas, as a sentence, or undefined. */
export function problem(base: Base, view: ViewSpec): string | undefined {
	for (const f of [...allFilters(base.filters), ...allFilters(view.filters)]) {
		try { compiled(f); } catch (e) { return `The filter ${JSON.stringify(f)} is not understood: ${(e as Error).message}.`; }
	}
	for (const [name, src] of Object.entries(base.formulas ?? {})) {
		try { compiled(String(src)); } catch (e) { return `The formula “${name}” is not understood: ${(e as Error).message}.`; }
	}
	return undefined;
}

/** The order a property's values go in, when they are a few set ones ("High" before "Low"); null for any other. */
export type ValueOrder = (id: string) => readonly string[] | null | undefined;

/** Which of two values goes first: by their place among `values`, if those are given, else by the values themselves. */
export function compareValues(values: readonly string[] | null | undefined, a: unknown, b: unknown): number {
	const place = (v: unknown) => { const i = values?.indexOf(text(v)) ?? -1; return i === -1 ? Infinity : i; };
	const pa = place(a), pb = place(b);
	return pa === pb ? compare(a, b) : pa < pb ? -1 : 1;
}

/**
 * The view's notes: filtered (the base's filters and the view's), sorted, grouped, and the columns to show.
 * Columns not chosen are Name and the properties the notes found use most. `keep` is a row shown whatever the filters say.
 */
export function run(base: Base, view: ViewSpec, rows: Row[], order?: ValueOrder, keep?: string): Result {
	const formulas = base.formulas ?? {};
	let error = problem(base, view);
	const safe = (f: Filter | undefined) => (row: Row) => {
		try { return matches(f, row, formulas); } catch (e) { error ??= e instanceof ExprError ? e.message : String(e); return true; }
	};
	const keepBase = error ? () => true : safe(base.filters);
	const keepView = error ? () => true : safe(view.filters);
	let found = rows.filter((r) => (keep !== undefined && rowId(r) === keep) || (keepBase(r) && keepView(r)));
	const value = (r: Row, id: string): unknown => { try { return valueOf(base, r, id); } catch { return null; } };

	const sorts = (view.sort ?? []).filter((s) => s && typeof s.property === 'string');
	found = [...found].sort((a, b) => {
		for (const s of sorts) {
			const va = value(a, s.property);
			const vb = value(b, s.property);
			// Notes without a value go last whichever way the column is sorted.
			if (isEmpty(va) !== isEmpty(vb)) return isEmpty(va) ? 1 : -1;
			const c = compareValues(order?.(propertyId(s.property)), va, vb);
			if (c) return s.direction === 'DESC' ? -c : c;
		}
		return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
	});
	const total = found.length;
	if (typeof view.limit === 'number' && view.limit > 0) found = found.slice(0, view.limit);

	const columns = view.order?.length ? view.order.map(String) : defaultColumns(found);
	let groups: Group[];
	if (view.groupBy?.property) {
		const by = view.groupBy.property;
		const map = new Map<string, Group>();
		for (const r of found) {
			const v = value(r, by);
			// A list puts its note under each of its items: "duty" and "breach" each list the note.
			const keys = Array.isArray(v) ? (v.length ? v : [null]) : [isEmpty(v) ? null : v];
			for (const k of keys) {
				const label = isEmpty(k) ? '' : text(k);
				const id = label.toLowerCase();
				const g: Group = map.get(id) ?? { key: isEmpty(k) ? null : k, label, rows: [] };
				g.rows.push(r);
				map.set(id, g);
			}
		}
		const dir = view.groupBy.direction === 'DESC' ? -1 : 1;
		groups = [...map.values()].sort((a, b) => {
			if ((a.key === null) !== (b.key === null)) return a.key === null ? 1 : -1;
			return dir * compareValues(order?.(propertyId(by)), a.key, b.key);
		});
	} else groups = [{ key: null, label: '', rows: found }];
	return { columns, groups, total, ...(error ? { error } : {}) };
}

/** Name, then the properties most of the notes have (up to five). */
export function defaultColumns(rows: Row[]): string[] {
	const counts = new Map<string, number>();
	for (const r of rows) for (const k of Object.keys(r.props)) counts.set(k, (counts.get(k) ?? 0) + 1);
	const top = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([k]) => `note.${k}`);
	return ['file.name', ...top];
}

// -------------------------------------------------------------------------------------------------
// Changing a view (each returns the view changed; the caller saves the file)

/** Sort by `id` alone, or stop sorting: the column heading's click goes ascending, descending, then off. */
export function nextSort(view: ViewSpec, id: string): ViewSpec {
	const cur = view.sort?.[0];
	const same = cur && propertyId(cur.property) === propertyId(id);
	const sort = !same ? [{ property: id, direction: 'ASC' as const }] : cur.direction === 'ASC' ? [{ property: id, direction: 'DESC' as const }] : [];
	const next: ViewSpec = { ...view, sort };
	if (!sort.length) delete next.sort;
	return next;
}

/** The narrowest a column can be made, in pixels. */
export const MIN_COLUMN_WIDTH = 48;

/** The columns' widths set by hand, in pixels, by column id (`columnSize`, as Obsidian Bases keeps them). */
export function columnSizes(view: ViewSpec): Record<string, number> {
	const raw = view.columnSize;
	const out: Record<string, number> = {};
	if (!raw || typeof raw !== 'object') return out;
	for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (typeof v === 'number' && v > 0) out[propertyId(k)] = Math.max(MIN_COLUMN_WIDTH, Math.round(v));
	return out;
}

/** The view with `col` this many pixels wide, or (null) as wide as its values. */
export function setColumnSize(view: ViewSpec, col: string, width: number | null): ViewSpec {
	const id = propertyId(col);
	const raw = view.columnSize && typeof view.columnSize === 'object' ? (view.columnSize as Record<string, unknown>) : {};
	const sizes: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(raw)) if (propertyId(k) !== id) sizes[k] = v;
	if (width !== null) sizes[id] = Math.max(MIN_COLUMN_WIDTH, Math.round(width));
	const next: ViewSpec = { ...view, columnSize: sizes };
	if (!Object.keys(sizes).length) delete next.columnSize;
	return next;
}

/**
 * The view with `col` moved before the column `before` (null: to the end) among `columns`, the columns shown. Any
 * column can go first, where it stays put as the table scrolls sideways.
 */
export function moveColumn(view: ViewSpec, columns: string[], col: string, before: string | null): ViewSpec {
	const id = propertyId(col);
	if (before !== null && propertyId(before) === id) return view;
	const rest = columns.filter((c) => propertyId(c) !== id);
	const moving = columns.find((c) => propertyId(c) === id);
	if (!moving) return view;
	const at = before === null ? rest.length : rest.findIndex((c) => propertyId(c) === propertyId(before));
	if (at === -1) return view;
	rest.splice(at, 0, moving);
	return { ...view, order: rest };
}

/** A sort: a property and which way. */
export type Sort = { property: string; direction: Direction };

/** The view sorted by `sorts`, in order (the first decides, the next breaks ties); none, and it has no `sort`. */
export function withSorts(view: ViewSpec, sorts: Sort[]): ViewSpec {
	const next: ViewSpec = { ...view, sort: sorts.map((s) => ({ property: s.property, direction: s.direction })) };
	if (!sorts.length) delete next.sort;
	return next;
}

/**
 * Sort by `id` as well (a Shift-click on its heading): added after the sorts there are, ascending; again, it is
 * reversed where it stands; a third time, it is taken out. The other sorts stay as they are.
 */
export function addSort(view: ViewSpec, id: string): ViewSpec {
	const sorts = [...(view.sort ?? [])];
	const at = sorts.findIndex((s) => propertyId(s.property) === propertyId(id));
	if (at === -1) sorts.push({ property: id, direction: 'ASC' });
	else if (sorts[at]!.direction === 'ASC') sorts[at] = { ...sorts[at]!, direction: 'DESC' };
	else sorts.splice(at, 1);
	return withSorts(view, sorts);
}

/** The view's filters as a list (an `and`), with `filter` added or, when it is there, removed. */
export function toggleFilter(view: ViewSpec, filter: string): ViewSpec {
	const list = viewFilterList(view);
	const at = list.indexOf(filter);
	const and = at === -1 ? [...list, filter] : list.filter((_, i) => i !== at);
	const next: ViewSpec = { ...view, filters: { and } };
	if (!and.length) delete next.filters;
	return next;
}

/** The view's own filters as a list: those of a top-level `and`, or the one filter there is. */
export function viewFilterList(view: ViewSpec): Filter[] {
	const f = view.filters;
	if (f === undefined || f === null) return [];
	if (typeof f === 'object' && 'and' in f) return [...(f.and ?? [])];
	return [f];
}

/** A filter as a person reads it: "court is HCA", "topics has duty", "in Torts". */
export function describeFilter(base: Base, f: Filter): string {
	if (typeof f !== 'string') return 'and' in f ? 'all of several' : 'or' in f ? 'any of several' : 'none of several';
	let m = /^file\.inFolder\((["'])(.*)\1\)$/.exec(f.trim());
	if (m) return `in ${m[2] || 'the trove'}`;
	m = /^(?:note\[(["'])(.+?)\1\]|(note|file|formula)\.([\w$]+))\s*(==|!=)\s*(?:(["'])(.*)\6|(\S+))$/.exec(f.trim());
	if (m) return `${propertyName(base, m[2] ?? `${m[3]}.${m[4]}`)} ${m[5] === '==' ? 'is' : 'is not'} ${m[7] ?? m[8]}`;
	m = /^(?:note\[(["'])(.+?)\1\]|(note|file|formula)\.([\w$]+))\.contains\((?:(["'])(.*)\5|(\S+))\)$/.exec(f.trim());
	if (m) return `${propertyName(base, m[2] ?? `${m[3]}.${m[4]}`)} has ${m[6] ?? m[7]}`;
	m = /^(?:note\[(["'])(.+?)\1\]|(note|file|formula)\.([\w$]+))\.isEmpty\(\)$/.exec(f.trim());
	if (m) return `${propertyName(base, m[2] ?? `${m[3]}.${m[4]}`)} is empty`;
	return f;
}

// -------------------------------------------------------------------------------------------------
// Kanban: the notes as cards, in a column for each value of the view's Group property

/** The layouts a view can have: a table, or a kanban board of cards. */
export const LAYOUTS = ['table', 'kanban'] as const;
export type Layout = (typeof LAYOUTS)[number];

/** How the view is drawn: as a kanban board when its type says so; anything else (cards, list) as a table. */
export function layoutOf(view: ViewSpec): Layout {
	return view.type === 'kanban' ? 'kanban' : 'table';
}

/**
 * The view drawn as `layout`. A board needs a property for its columns: the view's Group property if it has one,
 * else `pick` (chosen by the caller: a status, say); a table keeps its grouping as it was.
 */
export function withLayout(view: ViewSpec, layout: Layout, pick: () => string | null): ViewSpec {
	const next: ViewSpec = { ...view, type: layout };
	if (layout === 'kanban' && !view.groupBy?.property) {
		const by = pick();
		if (by) next.groupBy = { property: by, direction: 'ASC' };
	}
	return next;
}

/** A board's columns: the view's groups, and an empty one for each other value `known` (from other notes), in order. */
export function boardColumns(view: ViewSpec, groups: Group[], known: unknown[], values?: readonly string[] | null): Group[] {
	if (!view.groupBy?.property) return groups;
	const have = new Set(groups.map((g) => g.label.toLowerCase()));
	const extra: Group[] = [];
	for (const k of known) {
		if (isEmpty(k)) continue;
		const label = text(k);
		if (have.has(label.toLowerCase())) continue;
		have.add(label.toLowerCase());
		extra.push({ key: k, label, rows: [] });
	}
	const dir = view.groupBy.direction === 'DESC' ? -1 : 1;
	return [...groups, ...extra].sort((a, b) => {
		if ((a.key === null) !== (b.key === null)) return a.key === null ? 1 : -1;
		return dir * compareValues(values, a.key, b.key);
	});
}

/**
 * A note's property after its card moves from the column `from` to `to` (each a value, or null for "none"):
 * a list loses `from` and gains `to`, keeping its other items; any other value becomes `to`. Undefined: take the
 * property out (moved to "none").
 */
export function movedValue(current: unknown, from: unknown, to: unknown, list: boolean): unknown {
	const same = (a: unknown, b: unknown) => text(a).toLowerCase() === text(b).toLowerCase();
	if (list || Array.isArray(current)) {
		const items = (Array.isArray(current) ? current : isEmpty(current) ? [] : [current]).filter((x) => from === null || !same(x, from));
		if (to !== null && !items.some((x) => same(x, to))) items.push(to);
		return items.length ? items : undefined;
	}
	return to === null ? undefined : to;
}

// -------------------------------------------------------------------------------------------------
// How much is shown: lines in a cell, notes in the view

/** The lines a cell shows: 1 unless the view says more; 0 for all of them. */
export function linesOf(view: ViewSpec): number {
	if (view.lines === 'all') return 0;
	const n = Number(view.lines);
	return Number.isInteger(n) && n > 1 ? n : 1;
}

/** The view showing `n` lines in a cell (0: all of them; 1, the default, is not written). */
export function withLines(view: ViewSpec, n: number): ViewSpec {
	const next: ViewSpec = { ...view };
	if (n === 1) delete next.lines;
	else next.lines = n === 0 ? 'all' : n;
	return next;
}

/** The view showing at most `n` notes (null: all of them). */
export function withLimit(view: ViewSpec, n: number | null): ViewSpec {
	const next: ViewSpec = { ...view };
	if (n === null || n <= 0) delete next.limit;
	else next.limit = Math.round(n);
	return next;
}
