/**
 * Filters as a person builds them: a property, a test ("contains", "before", "in the last … days") and a value. Each
 * is saved as an ordinary expression in the view's `filters` (the same YAML Obsidian's Bases reads), and read back
 * from it, so a filter written by hand shows as a test where it is one of these and as an expression where not.
 */
import type { Filter, ViewSpec } from './base';

/** What a property holds, which decides the tests offered. */
export type FilterKind = 'text' | 'number' | 'date' | 'list' | 'checkbox' | 'folder' | 'tag' | 'link';

/** What a test's value is: typed text, a number, a date, a number of days, or nothing. */
export type ValueKind = 'text' | 'number' | 'date' | 'days' | 'none';

export interface FilterOp {
	id: string;
	label: string;
	value: ValueKind;
	/** The expression, with $R for the property and $V for the value. */
	tpl: string;
}

const EMPTY: FilterOp[] = [
	{ id: 'empty', label: 'is empty', value: 'none', tpl: '$R.isEmpty()' },
	{ id: 'not-empty', label: 'is not empty', value: 'none', tpl: '!$R.isEmpty()' },
];

export const OPS: Record<FilterKind, FilterOp[]> = {
	text: [
		{ id: 'is', label: 'is', value: 'text', tpl: '$R == $V' },
		{ id: 'is-not', label: 'is not', value: 'text', tpl: '$R != $V' },
		{ id: 'contains', label: 'contains', value: 'text', tpl: '$R.contains($V)' },
		{ id: 'not-contains', label: 'does not contain', value: 'text', tpl: '!$R.contains($V)' },
		{ id: 'starts', label: 'starts with', value: 'text', tpl: '$R.startsWith($V)' },
		{ id: 'ends', label: 'ends with', value: 'text', tpl: '$R.endsWith($V)' },
		...EMPTY,
	],
	number: [
		{ id: 'eq', label: '=', value: 'number', tpl: '$R == $V' },
		{ id: 'ne', label: '≠', value: 'number', tpl: '$R != $V' },
		{ id: 'gt', label: '>', value: 'number', tpl: '$R > $V' },
		{ id: 'ge', label: '≥', value: 'number', tpl: '$R >= $V' },
		{ id: 'lt', label: '<', value: 'number', tpl: '$R < $V' },
		{ id: 'le', label: '≤', value: 'number', tpl: '$R <= $V' },
		...EMPTY,
	],
	date: [
		{ id: 'on', label: 'is on', value: 'date', tpl: '$R >= date($V) && $R < date($V) + "1d"' },
		{ id: 'before', label: 'is before', value: 'date', tpl: '$R < date($V)' },
		{ id: 'after', label: 'is after', value: 'date', tpl: '$R >= date($V) + "1d"' },
		{ id: 'on-or-before', label: 'is on or before', value: 'date', tpl: '$R < date($V) + "1d"' },
		{ id: 'on-or-after', label: 'is on or after', value: 'date', tpl: '$R >= date($V)' },
		{ id: 'past', label: 'is in the last', value: 'days', tpl: '$R >= today() - "$Vd" && $R < today() + "1d"' },
		{ id: 'next', label: 'is in the next', value: 'days', tpl: '$R >= today() && $R <= today() + "$Vd"' },
		{ id: 'overdue', label: 'is before today', value: 'none', tpl: '$R < today()' },
		{ id: 'today', label: 'is today', value: 'none', tpl: '$R >= today() && $R < today() + "1d"' },
		...EMPTY,
	],
	list: [
		{ id: 'has', label: 'has', value: 'text', tpl: '$R.contains($V)' },
		{ id: 'not-has', label: 'does not have', value: 'text', tpl: '!$R.contains($V)' },
		...EMPTY,
	],
	checkbox: [
		{ id: 'checked', label: 'is ticked', value: 'none', tpl: '$R == true' },
		{ id: 'unchecked', label: 'is not ticked', value: 'none', tpl: '$R != true' },
	],
	folder: [
		{ id: 'in', label: 'is in', value: 'text', tpl: 'file.inFolder($V)' },
		{ id: 'not-in', label: 'is not in', value: 'text', tpl: '!file.inFolder($V)' },
	],
	tag: [
		{ id: 'has-tag', label: 'has', value: 'text', tpl: 'file.hasTag($V)' },
		{ id: 'not-tag', label: 'does not have', value: 'text', tpl: '!file.hasTag($V)' },
	],
	link: [
		{ id: 'links', label: 'link to', value: 'text', tpl: 'file.hasLink($V)' },
		{ id: 'not-links', label: 'do not link to', value: 'text', tpl: '!file.hasLink($V)' },
	],
};

/** The test a new filter of each kind starts with: the one most often wanted. */
export function defaultOp(kind: FilterKind): FilterOp {
	const id = ({ text: 'contains', number: 'eq', date: 'on-or-after', list: 'has', checkbox: 'checked', folder: 'in', tag: 'has-tag', link: 'links' } as const)[kind];
	return opFor(kind, id) ?? OPS[kind][0]!;
}

/** One filter: `prop` (note.court, file.folder) tested by `op` against `value`; or, with op "expr", an expression. */
export interface Condition {
	prop: string;
	op: string;
	value: string;
}

/** How a property is written in an expression: note["court"], file.name. */
export function refFor(prop: string): string {
	return prop.startsWith('note.') ? `note[${JSON.stringify(prop.slice(5))}]` : prop;
}

/** The kind of a file property; note properties' kinds come from the trove (see kindOf in the view). */
export function fileKind(prop: string): FilterKind | null {
	switch (prop) {
		case 'file.folder': return 'folder';
		case 'file.tags': return 'tag';
		case 'file.links': return 'link';
		case 'file.mtime': case 'file.ctime': return 'date';
		case 'file.size': return 'number';
		case 'file.name': case 'file.path': case 'file.ext': case 'file.basename': return 'text';
		default: return null;
	}
}

export function opFor(kind: FilterKind, op: string): FilterOp | undefined {
	return OPS[kind].find((o) => o.id === op);
}

/** A value as it goes into an expression, or null if it is not one of its kind (yet). */
function encode(kind: ValueKind, value: string): string | null {
	const v = value.trim();
	switch (kind) {
		case 'none': return '';
		case 'number': return /^-?\d+(?:\.\d+)?$/.test(v) ? v : null;
		case 'days': return /^\d+$/.test(v) ? v : null;
		case 'date': return /^\d{4}-\d{2}-\d{2}$/.test(v) ? JSON.stringify(v) : null;
		case 'text': return v ? JSON.stringify(v) : null;
	}
}

/** The expression for `c`, or null while it is not finished (a test still waiting for its value). */
export function compile(c: Condition, kind: FilterKind): string | null {
	if (c.op === 'expr') return c.value.trim() || null;
	const op = opFor(kind, c.op);
	if (!op || !c.prop) return null;
	const v = encode(op.value, c.value);
	if (v === null) return null;
	const ref = refFor(c.prop);
	return op.tpl.replaceAll('$R', () => ref).replaceAll('$V', () => v);
}

const REF = /note\[("(?:[^"\\]|\\.)*")\]|note\.([A-Za-z_$][\w$]*)|file\.(inFolder|hasTag|hasLink|[a-z]+)/;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CAPTURE: Record<ValueKind, string> = {
	text: '("(?:[^"\\\\]|\\\\.)*")',
	date: '("\\d{4}-\\d{2}-\\d{2}")',
	number: '(-?\\d+(?:\\.\\d+)?)',
	days: '(\\d+)',
	none: '',
};

/**
 * `expr` read back as a condition: the property it tests, the test and the value, preferring the tests of the
 * property's own kind (`kindOf`); an expression that is none of them comes back as op "expr".
 */
export function parseCondition(expr: string, kindOf: (prop: string) => FilterKind): Condition {
	const raw: Condition = { prop: '', op: 'expr', value: expr };
	const e = expr.trim();
	const m = REF.exec(e);
	if (!m) return raw;
	let prop: string;
	if (m[1]) { try { prop = `note.${JSON.parse(m[1]) as string}`; } catch { return raw; } }
	else if (m[2]) prop = `note.${m[2]}`;
	else prop = m[3] === 'inFolder' ? 'file.folder' : m[3] === 'hasTag' ? 'file.tags' : m[3] === 'hasLink' ? 'file.links' : `file.${m[3]}`;
	const own = kindOf(prop);
	const kinds = [own, ...(Object.keys(OPS) as FilterKind[]).filter((k) => k !== own)];
	for (const kind of kinds) {
		for (const op of OPS[kind]) {
			// The template with this property as written, and the value as a capture (each $V the same value).
			const parts = op.tpl.split('$V').map((p) => escape(p).replaceAll(escape('$R'), () => escape(m[0])));
			let re = parts[0]!;
			for (let i = 1; i < parts.length; i++) re += (i === 1 ? CAPTURE[op.value] : '\\1') + parts[i]!;
			const hit = new RegExp(`^${re}$`).exec(e);
			if (!hit) continue;
			let value = '';
			if (op.value === 'text' || op.value === 'date') { try { value = JSON.parse(hit[1]!) as string; } catch { continue; } }
			else if (op.value !== 'none') value = hit[1]!;
			return { prop, op: op.id, value };
		}
	}
	return raw;
}

/** Whether the view's filters must all match ("and", the default) or any one ("or"). */
export function filterMode(view: ViewSpec): 'and' | 'or' {
	const f = view.filters;
	return f && typeof f === 'object' && 'or' in f ? 'or' : 'and';
}

/** The view's own filters as a list, whichever way they combine. */
export function filterList(view: ViewSpec): Filter[] {
	const f = view.filters;
	if (f === undefined || f === null) return [];
	if (typeof f === 'object' && 'and' in f) return [...(f.and ?? [])];
	if (typeof f === 'object' && 'or' in f) return [...(f.or ?? [])];
	return [f];
}

/** The view with these filters, combined as `mode` says (none: no filters). */
export function withFilters(view: ViewSpec, list: Filter[], mode: 'and' | 'or'): ViewSpec {
	const next: ViewSpec = { ...view };
	if (!list.length) delete next.filters;
	else next.filters = mode === 'or' ? { or: list } : { and: list };
	return next;
}

/** The filters that must all match: those of an `and` (or the one filter there is); none for an `or` of several. */
export function requiredFilters(f: Filter | undefined | null): string[] {
	if (f === undefined || f === null) return [];
	if (typeof f === 'string') return [f];
	if ('and' in f) return (f.and ?? []).filter((x): x is string => typeof x === 'string');
	if ('or' in f && (f.or ?? []).length === 1 && typeof f.or![0] === 'string') return [f.or![0] as string];
	return [];
}

/**
 * Where a note made for a database goes and the properties it starts with, so that it is one of the notes the
 * filters show: "is in Torts" puts it in Torts, "court is HCA" gives it court: HCA, "topics has duty" topics: [duty],
 * "has tag exam" tags: [exam], "is ticked" true, "is today" today's date. Tests it cannot meet by a value (is not,
 * is before, contains no) are left for the person to meet.
 */
export function newNoteDefaults(conditions: Condition[], today: string): { folder?: string; properties: Record<string, unknown> } {
	const properties: Record<string, unknown> = {};
	let folder: string | undefined;
	const add = (key: string, v: string) => {
		const list = Array.isArray(properties[key]) ? properties[key] as unknown[] : [];
		if (!list.includes(v)) properties[key] = [...list, v];
	};
	for (const c of conditions) {
		if (c.op === 'in' && c.prop === 'file.folder') { folder ??= c.value; continue; }
		if (c.op === 'has-tag' && c.prop === 'file.tags') { add('tags', c.value.replace(/^#/, '')); continue; }
		if (!c.prop.startsWith('note.')) continue;
		const key = c.prop.slice(5);
		if (key in properties && !Array.isArray(properties[key])) continue;
		switch (c.op) {
			case 'is': case 'contains': case 'starts': case 'ends': case 'on': case 'on-or-after': case 'on-or-before':
				properties[key] = c.value; break;
			case 'eq': case 'ge': case 'le':
				if (Number.isFinite(Number(c.value))) properties[key] = Number(c.value); break;
			case 'has': add(key, c.value); break;
			case 'checked': properties[key] = true; break;
			case 'today': properties[key] = today; break;
		}
	}
	return { folder, properties };
}
