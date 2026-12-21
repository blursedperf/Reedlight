/** The database's menus (Group, Columns, Layout, a heading's), and a list to choose one thing from. */
import { type App, FuzzySuggestModal, Menu, PROPERTY_TYPES, type PropertyType } from '@reedlight/api';
import {
	type Layout, FILE_PROPERTIES, columnSizes, layoutOf, linesOf, moveColumn, propertyId, propertyName, setColumnSize, valueFilter, withLayout, withLimit, withLines,
} from './base';
import type { BodyContext } from './body-context';
import { focusHeading, resizeBy } from './columns';
import { ALT } from './keys';
import { propertyValues, troveRows } from './rows';

/** A list to choose one thing from, typed to narrow it. */
export class ChoiceModal<T> extends FuzzySuggestModal<T> {
	constructor(app: App, placeholder: string, private items: T[], private label: (t: T) => string, private chosen: (t: T) => void) {
		super(app);
		this.setPlaceholder(placeholder);
	}
	getItems(): T[] { return this.items; }
	getItemText(t: T): string { return this.label(t); }
	onChooseItem(t: T): void { this.chosen(t); }
}

/** Items for every property, in sections by kind ("Text", "List" …), then the file's own (Name, Folder …). */
function propertyItems(ctx: BodyContext, menu: Menu, checked: (id: string) => boolean, choose: (id: string) => void, withFile = true): void {
	const props = ctx.properties();
	for (const kind of PROPERTY_TYPES) {
		const of = props.filter((p) => p.type === kind.type);
		if (!of.length) continue;
		menu.addItem((i) => i.setTitle(kind.name).setIsLabel(true));
		for (const p of of) menu.addItem((i) => i.setTitle(p.key).setIcon(kind.icon).setChecked(checked(`note.${p.key}`)).onClick(() => choose(`note.${p.key}`)));
	}
	if (!withFile) return;
	menu.addItem((i) => i.setTitle('File').setIsLabel(true));
	for (const id of FILE_PROPERTIES) menu.addItem((i) => i.setTitle(propertyName(ctx.base!, id)).setIcon('file').setChecked(checked(id)).onClick(() => choose(id)));
}

export function show(_ctx: BodyContext, menu: Menu, at: HTMLElement | { x: number; y: number }): void {
	if (at instanceof HTMLElement) { const r = at.getBoundingClientRect(); menu.showAtPosition({ x: r.left, y: r.bottom + 2 }); } else menu.showAtPosition(at);
}

/** The values `key` has across the trove, most used first, and "is empty". */
function chooseValue(ctx: BodyContext, key: string, type: PropertyType): void {
	const values = propertyValues(troveRows(ctx.app), key);
	const choices: ({ value: unknown; count: number } | null)[] = [...values, null];
	const label = (c: { value: unknown; count: number } | null) => (c === null ? `${key} is empty` : `${ctx.groupLabel(c.value)} (${c.count})`);
	new ChoiceModal(ctx.app, `${key} is…`, choices, label, (c) => void ctx.addFilter(valueFilter(key, c?.value ?? null, type === 'list'))).open();
}

export function groupMenu(ctx: BodyContext, at: HTMLElement): void {
	const menu = new Menu();
	const by = ctx.view.groupBy?.property;
	const set = (id: string | null) => {
		const next = { ...ctx.view };
		if (id) next.groupBy = { property: id, direction: 'ASC' }; else delete next.groupBy;
		ctx.collapsed.clear();
		void ctx.change(next);
	};
	menu.addItem((i) => i.setTitle('Not grouped').setChecked(!by).onClick(() => set(null)));
	menu.addItem((i) => i.setTitle('Folder').setIcon('folder').setChecked(by === 'file.folder').onClick(() => set('file.folder')));
	if (by) {
		const dir = ctx.view.groupBy!.direction;
		menu.addItem((i) => i.setTitle(dir === 'DESC' ? 'Groups A to Z' : 'Groups Z to A').setIcon('arrow-up-down').onClick(() => void ctx.change({ ...ctx.view, groupBy: { property: by, direction: dir === 'DESC' ? 'ASC' : 'DESC' } })));
	}
	menu.addSeparator();
	propertyItems(ctx, menu, (id) => !!by && propertyId(by) === id, (id) => set(id), false);
	show(ctx, menu, at);
}

export function columnMenu(ctx: BodyContext, at: HTMLElement, columns: string[]): void {
	const menu = new Menu();
	const shown = columns.map(propertyId);
	propertyItems(ctx, menu, (id) => shown.includes(id), (id) => {
		const next = shown.includes(id) ? columns.filter((c) => propertyId(c) !== id) : [...columns, id];
		void ctx.change({ ...ctx.view, order: next.length ? next : ['file.name'] });
	});
	show(ctx, menu, at);
}

/** The property a new board's columns are by: a status if there is one, else the first text or list property shown, else any. */
function boardProperty(ctx: BodyContext, columns: string[]): string | null {
	const props = ctx.properties();
	const status = props.find((p) => p.key.toLowerCase() === 'status');
	if (status) return `note.${status.key}`;
	const shown = columns.map(propertyId).find((c) => c.startsWith('note.') && ['text', 'list', 'checkbox'].includes(ctx.filters.filterKind(c)));
	if (shown) return shown;
	const any = props.find((p) => p.type === 'text' || p.type === 'list');
	return any ? `note.${any.key}` : 'file.folder';
}

export function layoutMenu(ctx: BodyContext, at: HTMLElement, columns: string[]): void {
	const menu = new Menu();
	const now = layoutOf(ctx.view);
	const set = (l: Layout) => { if (l !== now) { ctx.collapsed.clear(); void ctx.change(withLayout(ctx.view, l, () => boardProperty(ctx, columns))); } };
	menu.addItem((i) => i.setTitle('Table').setIcon('table-2').setChecked(now === 'table').onClick(() => set('table')));
	menu.addItem((i) => i.setTitle('Kanban').setIcon('square-kanban').setChecked(now === 'kanban').onClick(() => set('kanban')));
	// Lines in a cell, and how many notes are shown.
	menu.addSeparator();
	menu.addItem((i) => i.setTitle('Lines in a cell').setIsLabel(true));
	const lines = linesOf(ctx.view);
	for (const [n, label] of [[1, '1 line'], [2, '2 lines'], [3, '3 lines'], [0, 'All lines']] as const) {
		menu.addItem((i) => i.setTitle(label).setChecked(lines === n).onClick(() => { if (lines !== n) void ctx.change(withLines(ctx.view, n)); }));
	}
	menu.addSeparator();
	menu.addItem((i) => i.setTitle('Notes shown').setIsLabel(true));
	const limit = typeof ctx.view.limit === 'number' && ctx.view.limit > 0 ? ctx.view.limit : null;
	const choices: (number | null)[] = [null, 10, 25, 50, 100];
	// A limit written in the file that is none of these is offered as it is.
	if (limit !== null && !choices.includes(limit)) choices.push(limit);
	for (const n of choices) {
		menu.addItem((i) => i.setTitle(n === null ? 'All notes' : `First ${n}`).setChecked(limit === n).onClick(() => { if (limit !== n) void ctx.change(withLimit(ctx.view, n)); }));
	}
	show(ctx, menu, at);
}

export function headingMenu(ctx: BodyContext, col: string, at: { x: number; y: number }): void {
	const menu = new Menu();
	const sortBy = (direction: 'ASC' | 'DESC') => void ctx.change({ ...ctx.view, sort: [{ property: col, direction }] });
	menu.addItem((i) => i.setTitle('Sort ascending').setIcon('arrow-up').onClick(() => sortBy('ASC')));
	menu.addItem((i) => i.setTitle('Sort descending').setIcon('arrow-down').onClick(() => sortBy('DESC')));
	menu.addItem((i) => i.setTitle('Group by this').setIcon('rows-3').onClick(() => { ctx.collapsed.clear(); void ctx.change({ ...ctx.view, groupBy: { property: col, direction: 'ASC' } }); }));
	if (propertyId(col).startsWith('note.')) {
		const key = propertyId(col).slice(5);
		const type = ctx.properties().find((p) => p.key === key)?.type ?? 'text';
		menu.addItem((i) => i.setTitle('Filter by a value…').setIcon('filter').onClick(() => chooseValue(ctx, key, type)));
	}
	const order = ctx.contentEl.querySelectorAll('.database-table thead th').length;
	// Move left or right, past one column (the names stay first); fit the width again if it was set by hand.
	const columns = [...ctx.contentEl.querySelectorAll<HTMLElement>('.database-table thead th')].map((th) => th.dataset.col!);
	const at2 = columns.indexOf(col);
	const movable = propertyId(col) !== 'file.name';
	const first = columns[0] && propertyId(columns[0]) === 'file.name' ? 1 : 0;
	if (movable && (at2 > first || at2 < columns.length - 1)) menu.addSeparator();
	if (movable && at2 > first) menu.addItem((i) => i.setTitle('Move left').setIcon('arrow-left').onClick(() => void ctx.change(moveColumn(ctx.view, columns, col, columns[at2 - 1]!)).then(() => focusHeading(ctx, col))));
	if (movable && at2 !== -1 && at2 < columns.length - 1) menu.addItem((i) => i.setTitle('Move right').setIcon('arrow-right').onClick(() => void ctx.change(moveColumn(ctx.view, columns, col, columns[at2 + 2] ?? null)).then(() => focusHeading(ctx, col))));
	const th = ctx.contentEl.querySelector<HTMLElement>(`.database-table thead th[data-col="${CSS.escape(col)}"]`);
	if (th) {
		menu.addSeparator();
		menu.addItem((i) => i.setTitle(`Wider (${ALT}→)`).setIcon('chevrons-right').onClick(() => resizeBy(ctx, th, col, 24)));
		menu.addItem((i) => i.setTitle(`Narrower (${ALT}←)`).setIcon('chevrons-left').onClick(() => resizeBy(ctx, th, col, -24)));
	}
	if (columnSizes(ctx.view)[propertyId(col)]) menu.addItem((i) => i.setTitle('Fit the width to the values').setIcon('move-horizontal').onClick(() => void ctx.change(setColumnSize(ctx.view, col, null))));
	if (order > 1) {
		menu.addSeparator();
		menu.addItem((i) => i.setTitle('Hide column').setIcon('eye-off').onClick(() => {
			const cols = [...ctx.contentEl.querySelectorAll<HTMLElement>('.database-heading')].map((b) => b.dataset.focusKey!.slice(4));
			void ctx.change({ ...ctx.view, order: cols.filter((c) => c !== col) });
		}));
	}
	menu.showAtPosition(at);
}
