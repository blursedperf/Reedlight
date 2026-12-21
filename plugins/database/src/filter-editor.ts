/** A database's Filter button and its rows: "Where [property] [test] [value]", all or any of them, saved as they are finished. */
import { PROPERTY_TYPES, debounce, setIcon } from '@reedlight/api';
import { type Filter, describeFilter, propertyId, propertyName } from './base';
import type { BodyContext } from './body-context';
import { closePopovers, popover } from './popover';
import { text } from './expr';
import { type Condition, type FilterKind, OPS, compile, defaultOp, fileKind, filterList, filterMode, opFor, parseCondition, withFilters } from './filters';
import { propertyValues, troveRows } from './rows';

/** A filter row in the editor: a test, or a filter it cannot show as one (kept as it is). */
interface FilterRow { c: Condition; obj?: Filter }

export class FilterEditor {
	/** The filters being edited, with any not finished yet (they are saved once they have a value). */
	private filterRows: FilterRow[] | null = null;
	readonly saveFiltersSoon = debounce(() => void this.saveFilters(), 350, true);

	constructor(private readonly ctx: BodyContext) {}

	/** What a property holds, for its tests: a file property's own kind, else the kind chosen or seen in the trove. */
	filterKind(prop: string): FilterKind {
		const own = fileKind(prop);
		if (own) return own;
		const key = prop.replace(/^note\./, '');
		const t = this.ctx.app.metadataCache.getPropertyKind(key) ?? this.ctx.properties().find((p) => p.key === key)?.type ?? 'text';
		return t === 'list' || t === 'number' || t === 'date' || t === 'checkbox' ? t : 'text';
	}

	/** The rows the editor shows: those being edited while they still say what the view has, else the view's. */
	private rowsOfFilters(): FilterRow[] {
		const saved = filterList(this.ctx.view);
		if (this.filterRows && JSON.stringify(this.compiledFilters(this.filterRows)) === JSON.stringify(saved)) return this.filterRows;
		this.filterRows = saved.map((f): FilterRow => (typeof f === 'string' ? { c: parseCondition(f, (p) => this.filterKind(p)) } : { c: { prop: '', op: 'expr', value: describeFilter(this.ctx.base!, f) }, obj: f }));
		return this.filterRows;
	}

	private compiledFilters(rows: FilterRow[]): Filter[] {
		const out: Filter[] = [];
		for (const r of rows) {
			const f = r.obj ?? compile(r.c, this.filterKind(r.c.prop));
			if (f !== null) out.push(f);
		}
		return out;
	}

	/** Save the finished rows, if they say something other than the view does. */
	private async saveFilters(mode = filterMode(this.ctx.view)): Promise<void> {
		if (!this.filterRows || !this.ctx.base) return;
		const list = this.compiledFilters(this.filterRows);
		if (JSON.stringify(list) === JSON.stringify(filterList(this.ctx.view)) && mode === filterMode(this.ctx.view)) { this.ctx.render(); return; }
		await this.ctx.change(withFilters(this.ctx.view, list, mode));
	}

	/** The Filter button: a new row, its property chosen first. */
	private addFilterRow(): void {
		const rows = this.rowsOfFilters();
		// The first of this view's own columns that is a note's property, else the trove's most used one.
		const shown = (this.ctx.view.order ?? []).map((c) => propertyId(String(c))).find((c) => c.startsWith('note.') && !rows.some((r) => r.c.prop === c));
		const first = this.ctx.properties()[0]?.key;
		const prop = shown ?? (first ? `note.${first}` : 'file.folder');
		rows.push({ c: { prop, op: defaultOp(this.filterKind(prop)).id, value: '' } });
		this.ctx.filtersOpen = true;
		this.ctx.sortsOpen = false;
		this.ctx.render();
		this.ctx.find(`[data-focus-key="filter-${rows.length - 1}-prop"]`)?.focus();
	}

	filterEditor(el: HTMLElement): void {
		const rows = this.rowsOfFilters();
		if (!this.ctx.filtersOpen) return;
		const box = popover(this.ctx, el, 'filter', 'database-filter-box', 'Filters');
		const mode = filterMode(this.ctx.view);
		rows.forEach((r, i) => {
			const line = box.createDiv({ cls: 'database-filter', attr: { 'data-index': String(i) } });
			const kind = this.filterKind(r.c.prop);
			if (i === 0) line.createSpan({ cls: 'database-filter-lead', text: 'Where' });
			else if (i === 1) {
				const join = line.createEl('select', { cls: 'database-filter-lead database-filter-mode', attr: { 'aria-label': 'Show notes that match', 'data-focus-key': 'filter-mode', title: 'All of these filters, or any one of them' } });
				for (const [v, label] of [['and', 'and'], ['or', 'or']] as const) join.createEl('option', { text: label, value: v }).selected = v === mode;
				join.addEventListener('change', () => void this.saveFilters(join.value === 'or' ? 'or' : 'and'));
			} else line.createSpan({ cls: 'database-filter-lead', text: mode });
			if (r.obj || r.c.op === 'expr') {
				const input = line.createEl('input', { cls: 'database-filter-expr', attr: { type: 'text', spellcheck: 'false', 'aria-label': 'Filter expression', 'data-focus-key': `filter-${i}-value`, placeholder: 'note.year >= 1990' } });
				input.value = r.c.value;
				if (r.obj) { input.readOnly = true; input.title = 'A group of filters, kept as written in the file'; }
				else input.addEventListener('input', () => { r.c.value = input.value; this.saveFiltersSoon(); });
			} else {
				this.filterProp(line, r, i);
				const ops = line.createEl('select', { cls: 'database-filter-op', attr: { 'aria-label': 'Test', 'data-focus-key': `filter-${i}-op` } });
				for (const o of OPS[kind]) ops.createEl('option', { text: o.label, value: o.id }).selected = o.id === r.c.op;
				ops.addEventListener('change', () => {
					const was = opFor(kind, r.c.op)?.value;
					r.c.op = ops.value;
					if (opFor(kind, r.c.op)?.value !== was) r.c.value = '';
					void this.saveFilters();
				});
				this.filterValue(line, r, i, kind);
			}
			const x = line.createEl('button', { cls: 'database-filter-remove clickable-icon', attr: { type: 'button', 'aria-label': 'Remove this filter', title: 'Remove this filter', 'data-focus-key': `filter-${i}-remove` } });
			setIcon(x, 'x');
			x.addEventListener('click', () => {
				rows.splice(i, 1);
				if (!rows.length) this.ctx.filtersOpen = false;
				void this.saveFilters();
				this.ctx.find(`[data-focus-key="${rows.length ? `filter-${Math.min(i, rows.length - 1)}-remove` : 'filter'}"]`)?.focus();
			});
		});
		const foot = box.createDiv({ cls: 'database-filter-foot' });
		const add = foot.createEl('button', { cls: 'database-filter-add', attr: { type: 'button', 'data-focus-key': 'filter-add' } });
		setIcon(add.createSpan({ cls: 'database-tool-icon' }), 'plus');
		add.createSpan({ text: 'Add filter' });
		add.addEventListener('click', () => {
			this.addFilterRow();
			this.ctx.find(`[data-focus-key="filter-${this.filterRows!.length - 1}-prop"]`)?.focus();
		});
		if (rows.length) {
			const clear = foot.createEl('button', { cls: 'database-filter-add', text: 'Clear all', attr: { type: 'button', 'data-focus-key': 'filter-clear' } });
			clear.addEventListener('click', () => this.clearFilters());
		}
	}

	/** The property a row tests: the trove's properties by kind, then the file's own, then a written expression. */
	private filterProp(line: HTMLElement, r: FilterRow, i: number): void {
		const sel = line.createEl('select', { cls: 'database-filter-prop', attr: { 'aria-label': 'Property', 'data-focus-key': `filter-${i}-prop` } });
		const props = this.ctx.properties();
		const seen = new Set<string>();
		for (const kind of PROPERTY_TYPES) {
			const of = props.filter((p) => p.type === kind.type);
			if (!of.length) continue;
			const g = sel.createEl('optgroup', { attr: { label: kind.name } });
			for (const p of of) { g.createEl('option', { text: p.key, value: `note.${p.key}` }); seen.add(`note.${p.key}`); }
		}
		// A property no note has any more (a filter written earlier) is still offered, as it is chosen.
		if (r.c.prop.startsWith('note.') && !seen.has(r.c.prop)) sel.createEl('option', { text: r.c.prop.slice(5), value: r.c.prop });
		const file = sel.createEl('optgroup', { attr: { label: 'File' } });
		for (const id of ['file.name', 'file.folder', 'file.tags', 'file.links', 'file.mtime', 'file.ctime', 'file.ext', 'file.size']) file.createEl('option', { text: propertyName(this.ctx.base!, id), value: id });
		sel.createEl('optgroup', { attr: { label: 'Other' } }).createEl('option', { text: 'Expression…', value: '' });
		sel.value = r.c.prop;
		sel.addEventListener('change', () => {
			if (!sel.value) { r.c = { prop: '', op: 'expr', value: compile(r.c, this.filterKind(r.c.prop)) ?? '' }; void this.saveFilters(); return; }
			const before = opFor(this.filterKind(r.c.prop), r.c.op)?.value;
			const kind = this.filterKind(sel.value);
			const same = OPS[kind].find((o) => o.id === r.c.op);
			const op = same ?? defaultOp(kind);
			r.c = { prop: sel.value, op: op.id, value: op.value === before ? r.c.value : '' };
			void this.saveFilters();
		});
	}

	/** The value a row tests against, as its test wants it: text (with the trove's values offered), a number, a date. */
	private filterValue(line: HTMLElement, r: FilterRow, i: number, kind: FilterKind): void {
		const want = opFor(kind, r.c.op)?.value ?? 'none';
		if (want === 'none') return;
		const input = line.createEl('input', { cls: 'database-filter-value', attr: { 'aria-label': 'Value', 'data-focus-key': `filter-${i}-value`, spellcheck: 'false' } });
		input.type = want === 'date' ? 'date' : want === 'number' || want === 'days' ? 'number' : 'text';
		if (want === 'days') { input.min = '1'; input.placeholder = '7'; }
		input.value = r.c.value;
		if (want === 'text') {
			const options = this.filterSuggestions(r.c.prop, kind);
			if (options.length) {
				const list = line.createEl('datalist', { attr: { id: `database-filter-${Math.random().toString(36).slice(2)}` } });
				for (const o of options.slice(0, 200)) list.createEl('option', { value: o });
				input.setAttribute('list', list.id);
			}
			input.placeholder = kind === 'folder' ? 'Folder' : kind === 'tag' ? 'Tag' : kind === 'link' ? 'Note' : 'Value';
		}
		input.addEventListener('input', () => { r.c.value = input.value; this.saveFiltersSoon(); });
		input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); this.saveFiltersSoon.run(); } });
		if (want === 'days') line.createSpan({ cls: 'database-filter-unit', text: 'days' });
	}

	/** Values to offer for a text test: the property's values in the trove, the folders, the tags or the notes. */
	private filterSuggestions(prop: string, kind: FilterKind): string[] {
		if (kind === 'folder') return this.ctx.app.vault.getAllFolders(false).map((f) => f.path).sort((a, b) => a.localeCompare(b));
		if (kind === 'tag') return [...new Set(troveRows(this.ctx.app).flatMap((r) => r.tags))].sort();
		if (kind === 'link') return this.ctx.app.vault.getMarkdownFiles().map((f) => f.basename).sort();
		if (!prop.startsWith('note.')) return [];
		return propertyValues(troveRows(this.ctx.app), prop.slice(5)).map((v) => text(v.value)).filter(Boolean);
	}

	/** The Filter button: its drop-down shown or hidden; shown with no filter yet, with a first one to fill in. */
	toggleFilters(): void {
		if (this.ctx.filtersOpen) { closePopovers(this.ctx); return; }
		this.ctx.sortsOpen = false;
		if (!this.rowsOfFilters().length) { this.addFilterRow(); return; }
		this.ctx.filtersOpen = true;
		this.ctx.render();
		this.ctx.contentEl.querySelector<HTMLElement>('.database-popover :is(select, input, button)')?.focus();
	}

	clearFilters(): void {
		this.filterRows = null;
		this.ctx.filtersOpen = false;
		void this.ctx.change(withFilters(this.ctx.view, [], 'and')).then(() => {
			// Back to the Filter button, unless the keyboard has gone on to something else since.
			const now = document.activeElement;
			if (!now || now === document.body || !this.ctx.owns(now)) this.ctx.find('[data-focus-key="filter"]')?.focus();
		});
	}

	/** Add a filter (from a heading's "Filter by a value…", and for checks), joined as the view's others are. */
	async addFilter(f: string): Promise<void> {
		const list = filterList(this.ctx.view);
		if (list.includes(f)) return;
		this.filterRows = null;
		await this.ctx.change(withFilters(this.ctx.view, [...list, f], filterMode(this.ctx.view)));
	}
}
