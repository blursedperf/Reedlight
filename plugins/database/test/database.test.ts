import * as assert from 'node:assert';
import { type Row, ExprError, parse, rowId, test } from '../src/expr';
import { findBlock, replaceBlock } from '../src/blocks';
import { DEFAULT_SETTINGS, embedPage, nextEmbedShown, readSettings } from '../src/embed-paging';
import { type Base, addSort, linesOf, withLimit, withLines, boardColumns, columnSizes, layoutOf, movedValue, withLayout, describeFilter, moveColumn, setColumnSize, folderFilter, nextSort, readBase, run, toggleFilter, valueFilter, withSorts } from '../src/base';

let passed = 0;
function it(name: string, fn: () => void) {
	try { fn(); passed++; } catch (e) { console.error(`✗ ${name}`); throw e; }
}

const row = (path: string, props: Record<string, unknown>, tags: string[] = []): Row => {
	const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '');
	const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
	return { path, name, folder, ext: 'md', mtime: 0, ctime: 0, size: 10, tags, links: [], props };
};

const notes: Row[] = [
	row('Torts/Donoghue v Stevenson.md', { court: 'HL', year: 1932, topics: ['duty', 'neighbour'], done: true }, ['case']),
	row('Torts/Wagon Mound.md', { court: 'PC', year: 1961, topics: ['remoteness'], due: '2026-03-01' }, ['case']),
	row('Torts/Caparo.md', { court: 'HL', year: 1990, topics: ['duty'] }, ['case', 'case/uk']),
	row('Contract/Carlill.md', { court: 'CA', year: 1893, topics: [] }),
	row('Inbox.md', {}),
];

it('reads comparisons, logic, methods and functions', () => {
	const [d, w] = notes;
	assert.ok(test('court == "HL"', d!));
	assert.ok(test("court == 'hl'", d!), 'text compares regardless of case');
	assert.ok(test('note.year >= 1932 && year < 1933', d!));
	assert.ok(test('!done', w!));
	assert.ok(test('topics.contains("duty")', d!));
	assert.ok(!test('topics.contains("duty")', w!));
	assert.ok(test('note["court"] != "HL"', w!));
	assert.ok(test('file.inFolder("Torts") && file.hasTag("case")', w!));
	assert.ok(test('file.hasTag("case")', notes[2]!), 'a nested tag counts as its parent');
	assert.ok(test('due < date("2026-04-01")', w!));
	assert.ok(test('date("2026-03-01") + "1 week" > due', w!));
	assert.ok(test('file.name.startsWith("wagon")', w!));
	assert.ok(test('missing.isEmpty()', w!), 'a property a note lacks is empty');
	assert.ok(test('(year - 1900) * 2 == 122', w!));
	assert.ok(test('if(done, "yes", "no") == "no"', w!));
});

it('names what it cannot read, with where', () => {
	assert.throws(() => parse('court == '), ExprError);
	assert.throws(() => parse('court === "HL"'), ExprError);
	assert.throws(() => parse('"open'), /quote/);
	assert.throws(() => test('court.nope()', notes[0]!), /nope/);
	// Only the file's own formulas: names every object has are not formulas.
	for (const name of ['constructor', '__proto__', 'toString']) {
		assert.throws(() => test(`formula[${JSON.stringify(name)}] == 1`, notes[0]!, {}), /no formula/);
	}
	assert.ok(test('formula.two == 2', notes[0]!, { two: 2 as unknown as string }), 'a formula written as a bare number');
});

it('runs a view: filters, sorts, groups by a list item, and picks columns', () => {
	const base: Base = readBase({
		filters: { and: ['file.inFolder("Torts")'] },
		views: [{ type: 'table', name: 'Cases', sort: [{ property: 'year', direction: 'DESC' }], groupBy: { property: 'note.topics', direction: 'ASC' } }],
	});
	const r = run(base, base.views[0]!, notes);
	assert.strictEqual(r.total, 3);
	assert.deepStrictEqual(r.groups.map((g) => `${g.label}:${g.rows.map((x) => x.name).join('+')}`), [
		'duty:Caparo+Donoghue v Stevenson', 'neighbour:Donoghue v Stevenson', 'remoteness:Wagon Mound',
	]);
	assert.deepStrictEqual(r.columns.slice(0, 4), ['file.name', 'note.court', 'note.topics', 'note.year']);
	assert.strictEqual(r.error, undefined);
});

it('puts notes without a value last, in their own group', () => {
	const base = readBase({ views: [{ type: 'table', name: 'T', groupBy: { property: 'court', direction: 'DESC' }, sort: [{ property: 'due', direction: 'ASC' }] }] });
	const r = run(base, base.views[0]!, notes);
	assert.deepStrictEqual(r.groups.map((g) => g.label), ['PC', 'HL', 'CA', '']);
	const flat = run(readBase({ views: [{ type: 'table', name: 'T', sort: [{ property: 'due', direction: 'DESC' }] }] }), { type: 'table', name: 'T', sort: [{ property: 'due', direction: 'DESC' }] }, notes);
	assert.strictEqual(flat.groups[0]!.rows[0]!.name, 'Wagon Mound');
});

it('shows every note, and the problem, when a filter cannot be read', () => {
	const base = readBase({ filters: 'court ==', views: [] });
	const r = run(base, base.views[0]!, notes);
	assert.strictEqual(r.total, notes.length);
	assert.match(r.error ?? '', /not understood/);
});

it('builds filters from choices, reads them back, and changes sorting', () => {
	const base = readBase({});
	let v = base.views[0]!;
	v = toggleFilter(v, valueFilter('note.court', 'HL', false));
	v = toggleFilter(v, valueFilter('topics', 'duty', true));
	v = toggleFilter(v, folderFilter('Torts'));
	assert.deepStrictEqual(run(base, v, notes).groups[0]!.rows.map((r) => r.name), ['Caparo', 'Donoghue v Stevenson']);
	assert.deepStrictEqual((v.filters as { and: string[] }).and.map((f) => describeFilter(base, f)), ['court is HL', 'topics has duty', 'in Torts']);
	v = toggleFilter(v, folderFilter('Torts'));
	assert.strictEqual((v.filters as { and: string[] }).and.length, 2);
	assert.strictEqual(describeFilter(base, valueFilter('due', null, false)), 'due is empty');
	assert.deepStrictEqual(nextSort(v, 'year').sort, [{ property: 'year', direction: 'ASC' }]);
	assert.deepStrictEqual(nextSort(nextSort(v, 'year'), 'note.year').sort, [{ property: 'note.year', direction: 'DESC' }]);
	assert.strictEqual(nextSort(nextSort(nextSort(v, 'year'), 'year'), 'year').sort, undefined);
});

it('sorts by one property, then another; Shift-click adds a sort, reverses it, then takes it out', () => {
	const base = readBase({});
	const v = base.views[0]!;
	const names = (view: typeof v) => run(base, view, notes).groups[0]!.rows.map((r) => r.name);
	// Court A to Z, and within a court, newest first: the two HL cases are in year order, reversed.
	const both = withSorts(v, [{ property: 'court', direction: 'ASC' }, { property: 'year', direction: 'DESC' }]);
	assert.deepStrictEqual(names(both).slice(0, 4), ['Carlill', 'Caparo', 'Donoghue v Stevenson', 'Wagon Mound']);
	assert.strictEqual(withSorts(both, []).sort, undefined);
	let s = addSort(v, 'court');
	assert.deepStrictEqual(s.sort, [{ property: 'court', direction: 'ASC' }]);
	s = addSort(s, 'year');
	assert.deepStrictEqual(s.sort, [{ property: 'court', direction: 'ASC' }, { property: 'year', direction: 'ASC' }]);
	s = addSort(s, 'note.court');
	assert.deepStrictEqual(s.sort, [{ property: 'court', direction: 'DESC' }, { property: 'year', direction: 'ASC' }], 'reversed where it stands');
	s = addSort(s, 'court');
	assert.deepStrictEqual(s.sort, [{ property: 'year', direction: 'ASC' }], 'taken out, the other kept');
	// A plain click still sorts by that column alone.
	assert.deepStrictEqual(nextSort(both, 'year').sort, [{ property: 'year', direction: 'ASC' }]);
});

it('resizes columns (kept as columnSize) and moves them, the names staying first', () => {
	const v = readBase({}).views[0]!;
	let w = setColumnSize(v, 'year', 120);
	assert.deepStrictEqual(w.columnSize, { 'note.year': 120 });
	w = setColumnSize(w, 'note.court', 20);
	assert.deepStrictEqual(columnSizes(w), { 'note.year': 120, 'note.court': 48 }, 'no narrower than the least width');
	assert.deepStrictEqual(columnSizes({ ...v, columnSize: { year: 99.6, court: 'wide' } }), { 'note.year': 100 }, 'as Obsidian writes it, and nothing that is not a width');
	w = setColumnSize(setColumnSize(w, 'note.year', null), 'court', null);
	assert.strictEqual(w.columnSize, undefined);
	const cols = ['file.name', 'note.court', 'note.year', 'note.topics'];
	assert.deepStrictEqual(moveColumn(v, cols, 'note.topics', 'note.court').order, ['file.name', 'note.topics', 'note.court', 'note.year']);
	assert.deepStrictEqual(moveColumn(v, cols, 'note.court', null).order, ['file.name', 'note.year', 'note.topics', 'note.court']);
	assert.deepStrictEqual(moveColumn(v, cols, 'year', 'file.name').order, ['note.year', 'file.name', 'note.court', 'note.topics'], 'any column can go first');
	assert.deepStrictEqual(moveColumn(v, cols, 'file.name', 'note.topics').order, ['note.court', 'note.year', 'file.name', 'note.topics'], 'the names move as any column does');
	assert.strictEqual(moveColumn(v, cols, 'note.court', 'note.court'), v);
});

it('kanban: a board by the Group property, columns for other values, and what a card moved writes', () => {
	const base = readBase({});
	const v = base.views[0]!;
	assert.strictEqual(layoutOf(v), 'table');
	assert.strictEqual(layoutOf({ ...v, type: 'cards' }), 'table', 'a layout Ragstone does not draw is a table');
	const k = withLayout(v, 'kanban', () => 'note.court');
	assert.strictEqual(layoutOf(k), 'kanban');
	assert.deepStrictEqual(k.groupBy, { property: 'note.court', direction: 'ASC' });
	assert.deepStrictEqual(withLayout({ ...v, groupBy: { property: 'note.year', direction: 'DESC' } }, 'kanban', () => 'note.court').groupBy, { property: 'note.year', direction: 'DESC' }, 'its own grouping kept');
	assert.strictEqual(withLayout(k, 'table', () => null).groupBy?.property, 'note.court', 'back to a table, still grouped');
	// Columns: the courts with notes, an empty one for a court only other notes have, "none" last.
	const groups = run(base, k, notes).groups;
	const cols = boardColumns(k, groups, ['PC', 'UKSC', 'HL', null]);
	assert.deepStrictEqual(cols.map((g) => g.label), ['CA', 'HL', 'PC', 'UKSC', '']);
	assert.strictEqual(cols.find((g) => g.label === 'UKSC')!.rows.length, 0);
	// Moving a card: a value becomes the column's; a list swaps that item, keeping the others; "none" takes it out.
	assert.strictEqual(movedValue('HL', 'HL', 'PC', false), 'PC');
	assert.strictEqual(movedValue('HL', 'HL', null, false), undefined);
	assert.deepStrictEqual(movedValue(['duty', 'neighbour'], 'duty', 'breach', true), ['neighbour', 'breach']);
	assert.deepStrictEqual(movedValue(['duty'], 'Duty', 'duty', true), ['duty'], 'no item twice');
	assert.strictEqual(movedValue(['duty'], 'duty', null, true), undefined);
	assert.deepStrictEqual(movedValue(null, null, 'duty', true), ['duty']);
});

it('keeps settings it does not know, and gives a file without views a table', () => {
	const base = readBase({ formulas: { age: '2026 - year' }, views: [{ type: 'cards', name: 'Board', cardSize: 200 }] });
	assert.strictEqual(base.views[0]!.cardSize, 200);
	assert.strictEqual(readBase(null).views[0]!.type, 'table');
	assert.throws(() => readBase(['a']), /settings/);
	const withFormula = run(base, { type: 'table', name: 'T', order: ['file.name', 'formula.age'], filters: 'formula.age > 100' }, notes);
	assert.deepStrictEqual(withFormula.groups[0]!.rows.map((r) => r.name), ['Carlill']);
});

it('finds a ```base block by its settings and rewrites only it', () => {
	const note = 'Intro\n\n```base\nviews:\n  - type: table\n    name: A\n```\n\n```js\nviews\n```\n\n~~~~ base\nfilters: x\n~~~~\nEnd\n';
	assert.deepStrictEqual(note.slice(findBlock(note, 'filters: x')!.from, findBlock(note, 'filters: x')!.to), 'filters: x\n');
	assert.strictEqual(findBlock(note, 'views'), null, 'a block in another language is not it');
	const next = replaceBlock(note, 'views:\n  - type: table\n    name: A\n', 'views:\n  - type: table\n    name: B');
	assert.strictEqual(next, note.replace('name: A', 'name: B'));
	assert.strictEqual(replaceBlock(note, 'nothing', 'x'), null);
	assert.strictEqual(replaceBlock('```base\n```\n', '', 'views: []'), '```base\nviews: []\n```\n', 'an empty block');
});

it('keeps the lines in a cell and the notes shown', () => {
	const v = { type: 'table', name: 'T' };
	assert.strictEqual(linesOf(v), 1, 'one line unless set');
	assert.strictEqual(withLines(v, 3).lines, 3);
	assert.strictEqual(withLines(v, 0).lines, 'all');
	assert.strictEqual(linesOf(withLines(v, 0)), 0);
	assert.ok(!('lines' in withLines(withLines(v, 3), 1)), 'one line is not written');
	assert.strictEqual(linesOf({ ...v, lines: 'two' }), 1, 'nonsense is one line');
	assert.strictEqual(withLimit(v, 25).limit, 25);
	assert.ok(!('limit' in withLimit(withLimit(v, 25), null)), 'all notes: no limit');
	const rows = Array.from({ length: 12 }, (_, i) => row(`n${i}.md`, {}));
	const r = run({ views: [v] }, withLimit(v, 10), rows);
	assert.strictEqual(r.total, 12, 'the total counts every note found');
	assert.strictEqual(r.groups.flatMap((g) => g.rows).length, 10, 'only the first ten are shown');
});

it('keeps set values in their own order, and rows of one note apart by id', () => {
	const levels = ['High', 'Normal', 'Low'];
	const order = (id: string) => (id === 'note.level' ? levels : null);
	const task = (id: string, level: string | null) => ({ ...row('A.md', { level }), id, name: id });
	const rows = [task('a', 'Low'), task('b', 'High'), task('c', null), task('d', 'Normal'), task('e', 'Odd')];
	const names = (r: ReturnType<typeof run>) => r.groups.flatMap((g) => g.rows.map(rowId)).join('');
	const view = { type: 'table', name: 'T', sort: [{ property: 'note.level', direction: 'ASC' as const }] };
	assert.strictEqual(names(run({ views: [view] }, view, rows, order)), 'bdaec', 'as listed, others after, none last');
	assert.strictEqual(names(run({ views: [view] }, view, rows)), 'badec', 'by the letters without an order');
	const by = { type: 'kanban', name: 'B', groupBy: { property: 'level', direction: 'ASC' as const } };
	const r = run({ views: [by] }, by, rows.slice(0, 2), order);
	assert.deepStrictEqual(boardColumns(by, r.groups, levels, levels).map((c) => c.label), levels, 'a column for each, in order');
	assert.strictEqual(rowId(row('B.md', {})), 'B.md', 'a note is its path');
});

it('paginates embedded databases cleanly with default count, show-more step, and collapse', () => {
	assert.deepStrictEqual(readSettings(null), DEFAULT_SETTINGS);
	assert.deepStrictEqual(readSettings({ embedDefaultRows: 5, embedShowMoreStep: 20 }), { embedDefaultRows: 5, embedShowMoreStep: 20 });
	assert.deepStrictEqual(readSettings({ embedDefaultRows: -4, embedShowMoreStep: 'bad' }), DEFAULT_SETTINGS);

	const s = { embedDefaultRows: 10, embedShowMoreStep: 10 };
	assert.deepStrictEqual(embedPage(s, null, 25, 2000), { limit: 10, remaining: 15, canCollapse: false });
	assert.deepStrictEqual(embedPage(s, null, 8, 2000), { limit: 8, remaining: 0, canCollapse: false });
	const step1 = nextEmbedShown(10, s.embedShowMoreStep, 25, 2000);
	assert.strictEqual(step1, 20);
	assert.deepStrictEqual(embedPage(s, step1, 25, 2000), { limit: 20, remaining: 5, canCollapse: true });
	const step2 = nextEmbedShown(step1, s.embedShowMoreStep, 25, 2000);
	assert.strictEqual(step2, 25);
	assert.deepStrictEqual(embedPage(s, step2, 25, 2000), { limit: 25, remaining: 0, canCollapse: true });
	assert.strictEqual(nextEmbedShown(10, 0, 25, 2000), 25, 'step 0 reveals all remaining');
	assert.deepStrictEqual(embedPage({ embedDefaultRows: 0, embedShowMoreStep: 10 }, null, 25, 2000), { limit: 25, remaining: 0, canCollapse: false }, 'default 0 shows all rows');
});

console.log(`Database tests passed (${passed}).`);
