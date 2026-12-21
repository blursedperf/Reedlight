/** A database's Sort button and its sorts' rows: by what, which way, in what order. */
import { PROPERTY_TYPES, setIcon } from '@reedlight/api';
import { FILE_PROPERTIES, type Sort, propertyId, propertyName, withSorts } from './base';
import type { BodyContext } from './body-context';
import { closePopovers, popover } from './popover';

/** The Sort button: the sorts' rows, shown or hidden; shown with none yet, with a first one to choose. */
export function toggleSorts(ctx: BodyContext): void {
	if (ctx.sortsOpen) { closePopovers(ctx); return; }
	ctx.filtersOpen = false;
	ctx.sortsOpen = true;
	if (ctx.sortsOpen && !ctx.view.sort?.length) { addSortRow(ctx); return; }
	ctx.render();
	ctx.find(`[data-focus-key="${ctx.sortsOpen ? 'sort-0-prop' : 'sort'}"]`)?.focus();
}

/** A sort after the others: the first column shown that is not sorted yet (the names last), ascending. */
function addSortRow(ctx: BodyContext): void {
	const sorts = ctx.view.sort ?? [];
	const used = new Set(sorts.map((x) => propertyId(x.property)));
	const shown = (ctx.view.order ?? ['file.name']).map((c) => String(c));
	const cols = [...shown.filter((c) => c !== 'file.name'), 'file.name'];
	const next = cols.find((c) => !used.has(propertyId(c))) ?? FILE_PROPERTIES.find((c) => !used.has(c)) ?? 'file.name';
	ctx.sortsOpen = true;
	void ctx.change(withSorts(ctx.view, [...sorts, { property: next, direction: 'ASC' }])).then(() => {
		ctx.find(`[data-focus-key="sort-${sorts.length}-prop"]`)?.focus();
	});
}

/** Which way a sort goes, in words that suit its kind: oldest first, smallest first, A to Z. */
function directions(ctx: BodyContext, prop: string): [string, string] {
	const kind = ctx.filters.filterKind(propertyId(prop));
	if (kind === 'date') return ['Oldest first', 'Newest first'];
	if (kind === 'number') return ['Smallest first', 'Largest first'];
	if (kind === 'checkbox') return ['Unticked first', 'Ticked first'];
	return ['A to Z', 'Z to A'];
}

/** The sorts, a row each: by what, which way, moved up or down (the first decides, the next breaks ties), removed. */
export function sortEditor(ctx: BodyContext, el: HTMLElement): void {
	if (!ctx.sortsOpen) return;
	const sorts: Sort[] = [...(ctx.view.sort ?? [])];
	const box = popover(ctx, el, 'sort', 'database-sorts', 'Sorts');
	const save = (next: Sort[], focus?: string) => {
		if (!next.length) ctx.sortsOpen = false;
		void ctx.change(withSorts(ctx.view, next)).then(() => { if (focus) ctx.find(`[data-focus-key="${next.length ? focus : 'sort'}"]`)?.focus(); });
	};
	sorts.forEach((sort, i) => {
		const line = box.createDiv({ cls: 'database-filter database-sort-row', attr: { 'data-index': String(i) } });
		line.createSpan({ cls: 'database-filter-lead', text: i === 0 ? 'Sort by' : 'then by' });
		const sel = line.createEl('select', { cls: 'database-filter-prop', attr: { 'aria-label': i === 0 ? 'Sort by' : 'Then by', 'data-focus-key': `sort-${i}-prop` } });
		sortOptions(ctx, sel, sort.property, sorts.filter((_, j) => j !== i).map((x) => propertyId(x.property)));
		sel.addEventListener('change', () => { sorts[i] = { ...sort, property: sel.value }; save(sorts, `sort-${i}-prop`); });
		const dir = line.createEl('select', { cls: 'database-filter-op', attr: { 'aria-label': 'Which way', 'data-focus-key': `sort-${i}-dir` } });
		const [asc, desc] = directions(ctx, sort.property);
		dir.createEl('option', { text: asc, value: 'ASC' }).selected = sort.direction === 'ASC';
		dir.createEl('option', { text: desc, value: 'DESC' }).selected = sort.direction === 'DESC';
		dir.addEventListener('change', () => { sorts[i] = { ...sort, direction: dir.value === 'DESC' ? 'DESC' : 'ASC' }; save(sorts, `sort-${i}-dir`); });
		const tool = (icon: string, label: string, key: string, off: boolean, run: () => void) => {
			const b = line.createEl('button', { cls: 'database-filter-remove clickable-icon', attr: { type: 'button', 'aria-label': label, title: label, 'data-focus-key': `sort-${i}-${key}` } });
			setIcon(b, icon);
			if (off) b.disabled = true;
			b.addEventListener('click', run);
		};
		if (sorts.length > 1) {
			tool('chevron-up', 'Sort by this before the one above', 'up', i === 0, () => { sorts.splice(i - 1, 0, sorts.splice(i, 1)[0]!); save(sorts, `sort-${i - 1}-up`); });
			tool('chevron-down', 'Sort by this after the one below', 'down', i === sorts.length - 1, () => { sorts.splice(i + 1, 0, sorts.splice(i, 1)[0]!); save(sorts, `sort-${i + 1}-down`); });
		}
		tool('x', 'Remove this sort', 'remove', false, () => { sorts.splice(i, 1); save(sorts, `sort-${Math.min(i, sorts.length - 1)}-remove`); });
	});
	const foot = box.createDiv({ cls: 'database-filter-foot' });
	const add = foot.createEl('button', { cls: 'database-filter-add', attr: { type: 'button', 'data-focus-key': 'sort-add' } });
	setIcon(add.createSpan({ cls: 'database-tool-icon' }), 'plus');
	add.createSpan({ text: sorts.length ? 'Then by…' : 'Add sort' });
	add.addEventListener('click', () => addSortRow(ctx));
}

/** What a sort can be by: the notes' properties by kind, the file's own, and the view's formulas; `current` always. */
function sortOptions(ctx: BodyContext, sel: HTMLSelectElement, current: string, taken: string[]): void {
	const want = propertyId(current);
	const seen = new Set<string>();
	const option = (parent: HTMLElement, id: string, text: string) => {
		if (taken.includes(id) && id !== want) return;
		parent.createEl('option', { text, value: id });
		seen.add(id);
	};
	const props = ctx.properties();
	for (const kind of PROPERTY_TYPES) {
		const of = props.filter((p) => p.type === kind.type);
		if (!of.length) continue;
		const g = sel.createEl('optgroup', { attr: { label: kind.name } });
		for (const p of of) option(g, `note.${p.key}`, p.key);
	}
	const file = sel.createEl('optgroup', { attr: { label: 'File' } });
	for (const id of FILE_PROPERTIES) option(file, id, propertyName(ctx.base!, id));
	const formulas = (ctx.view.order ?? []).map((c) => String(c)).filter((c) => c.startsWith('formula.'));
	if (formulas.length) { const g = sel.createEl('optgroup', { attr: { label: 'Formulas' } }); for (const f of formulas) option(g, f, propertyName(ctx.base!, f)); }
	// A property no note has any more (a sort written earlier) is still offered, as it is chosen.
	if (!seen.has(want)) sel.createEl('option', { text: propertyName(ctx.base!, want), value: want });
	sel.value = want;
}
