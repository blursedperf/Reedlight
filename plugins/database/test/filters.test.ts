import { describe, expect, it } from 'vitest';
import { type Condition, type FilterKind, OPS, compile, filterList, filterMode, newNoteDefaults, parseCondition, requiredFilters, withFilters } from '../src/filters';
import { evaluate, parse } from '../src/expr';

const kinds: Record<string, FilterKind> = { 'note.court': 'text', 'note.year': 'number', 'note.due': 'date', 'note.topics': 'list', 'note.done': 'checkbox' };
const kindOf = (p: string): FilterKind => kinds[p] ?? (p === 'file.folder' ? 'folder' : p === 'file.tags' ? 'tag' : p === 'file.links' ? 'link' : p === 'file.mtime' ? 'date' : 'text');
const sample: Record<ValueKindish, string> = { text: 'High "Court"', number: '1932', date: '2026-03-04', days: '7', none: '' };
type ValueKindish = 'text' | 'number' | 'date' | 'days' | 'none';

describe('filters', () => {
	it('reads back every test it writes', () => {
		const props: Record<FilterKind, string> = { text: 'note.court', number: 'note.year', date: 'note.due', list: 'note.topics', checkbox: 'note.done', folder: 'file.folder', tag: 'file.tags', link: 'file.links' };
		for (const [kind, ops] of Object.entries(OPS) as [FilterKind, typeof OPS.text][]) {
			for (const op of ops) {
				const c: Condition = { prop: props[kind], op: op.id, value: sample[op.value] };
				const e = compile(c, kind)!;
				expect(e, `${kind} ${op.id}`).toBeTruthy();
				expect(() => parse(e)).not.toThrow();
				expect(parseCondition(e, kindOf), `${kind} ${op.id}: ${e}`).toEqual(c);
			}
		}
	});
	it('waits for a value before it filters', () => {
		expect(compile({ prop: 'note.year', op: 'gt', value: 'abc' }, 'number')).toBeNull();
		expect(compile({ prop: 'note.court', op: 'is', value: ' ' }, 'text')).toBeNull();
		expect(compile({ prop: 'note.court', op: 'empty', value: '' }, 'text')).toBe('note["court"].isEmpty()');
	});
	it('reads filters written by hand and by older versions', () => {
		expect(parseCondition('note["court"] == "HL"', kindOf)).toEqual({ prop: 'note.court', op: 'is', value: 'HL' });
		expect(parseCondition('note.year >= 1900', kindOf)).toEqual({ prop: 'note.year', op: 'ge', value: '1900' });
		expect(parseCondition('file.inFolder("Torts")', kindOf)).toEqual({ prop: 'file.folder', op: 'in', value: 'Torts' });
		expect(parseCondition('note["topics"].contains("duty")', kindOf)).toEqual({ prop: 'note.topics', op: 'has', value: 'duty' });
		expect(parseCondition('year > 1 || court == "x"', kindOf).op).toBe('expr');
	});
	it('dates: in the last days, before today, on a day', () => {
		const row = (due: string) => ({ path: 'a.md', name: 'a', folder: '', ext: 'md', mtime: 0, ctime: 0, size: 0, tags: [], links: [], props: { due } });
		const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
		const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
		const test = (op: string, value: string, due: string) => evaluate(parse(compile({ prop: 'note.due', op, value }, 'date')!), row(due));
		expect(test('past', '7', day(-3))).toBe(true);
		expect(test('past', '7', day(-9))).toBe(false);
		expect(test('next', '7', day(7))).toBe(true);
		expect(test('next', '7', day(8))).toBe(false);
		expect(test('overdue', '', day(-1))).toBe(true);
		expect(test('today', '', day(0))).toBe(true);
		expect(test('on', day(2), day(2))).toBe(true);
		expect(test('after', day(2), day(2))).toBe(false);
		expect(test('on-or-after', day(2), day(2))).toBe(true);
	});
	it('all or any', () => {
		const v = withFilters({ type: 'table', name: 'T' }, ['a', 'b'], 'or');
		expect(v.filters).toEqual({ or: ['a', 'b'] });
		expect(filterMode(v)).toBe('or');
		expect(filterList(v)).toEqual(['a', 'b']);
		expect(withFilters(v, [], 'or').filters).toBeUndefined();
	});

	it('gives a new note what the filters that must match ask for', () => {
		const read = (f: string) => parseCondition(f, kindOf);
		const filters = requiredFilters({ and: [
			'file.inFolder("Torts/Cases")', 'note["court"] == "HCA"', 'note["topics"].contains("duty")', 'note["topics"].contains("breach")',
			'note["year"] >= 1990', 'note["done"] == true', 'file.hasTag("exam")', 'note["court"] != "PC"', 'note["due"] >= today() && note["due"] < today() + "1d"',
		] });
		expect(newNoteDefaults(filters.map(read), '2026-12-13')).toEqual({
			folder: 'Torts/Cases',
			properties: { court: 'HCA', topics: ['duty', 'breach'], year: 1990, done: true, tags: ['exam'], due: '2026-12-13' },
		});
		// Any one of several: none is needed, so none is given.
		expect(requiredFilters({ or: ['note["court"] == "HCA"', 'note["court"] == "UKHL"'] })).toEqual([]);
		expect(requiredFilters({ or: ['note["court"] == "HCA"'] })).toEqual(['note["court"] == "HCA"']);
		expect(requiredFilters(undefined)).toEqual([]);
	});
});
