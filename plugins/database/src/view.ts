/**
 * A database open in a pane: its notes in a table, filtered, sorted and grouped as its `.base` file says.
 * The toolbar and the column headings change the view and save it to the file; the notes themselves are read
 * from the metadata cache, so the table follows them as they change.
 */
import {
	type App, Component, FileView, type TFolder, FuzzySuggestModal, InputSuggest, Menu, Notice, PROPERTY_TYPES, Platform, type PropertyType, type TAbstractFile, type TFile,
	debounce, formatPropertyDate, getAllTags, parseYaml, propertyType, setIcon, stringifyYaml,
} from '@reedlight/api';
import {
	type Base, type Filter, type Result, type Sort, type ViewSpec, FILE_PROPERTIES, type Group, type Layout, MIN_COLUMN_WIDTH, addSort, linesOf, withLimit, withLines, boardColumns, columnSizes, layoutOf, movedValue, withLayout, describeFilter, moveColumn, nextSort, propertyId, setColumnSize,
	propertyName, readBase, run, valueFilter, valueOf, withSorts,
} from './base';
import { type Row, isEmpty, text } from './expr';
import { type Condition, type FilterKind, OPS, compile, defaultOp, fileKind, filterList, filterMode, newNoteDefaults, opFor, parseCondition, requiredFilters, withFilters } from './filters';

/** A filter row in the editor: a test, or a filter it cannot show as one (kept as it is). */
interface FilterRow { c: Condition; obj?: Filter }

export const DATABASE_VIEW = 'database';

/** Notes drawn at most in one table; more say how many are left out. */
const MAX_ROWS = 2000;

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

/** A list to choose one thing from, typed to narrow it. */
class ChoiceModal<T> extends FuzzySuggestModal<T> {
	constructor(app: App, placeholder: string, private items: T[], private label: (t: T) => string, private chosen: (t: T) => void) {
		super(app);
		this.setPlaceholder(placeholder);
	}
	getItems(): T[] { return this.items; }
	getItemText(t: T): string { return this.label(t); }
	onChooseItem(t: T): void { this.chosen(t); }
}

/** Where a database's settings come from and go: its `.base` file, or a ```base block in a note. */
export interface BaseSource {
	/** What it is called (the file's name), for the table's label. */
	name: string;
	read(): Promise<string>;
	write(yaml: string): Promise<void>;
	/** Whether a change to `file` is a change to these settings (to read them again). */
	watches?(file: TAbstractFile): boolean;
	/** The folder it is in (of the `.base` file, or of the note with the block): where new notes go when no filter says. */
	folder?(): string;
}

export interface BodyOptions {
	/** Shown inside a note (an embed or a block): a compact frame, at most so tall. */
	embedded?: boolean;
	/** The view to show first, by name ("Cases" from ![[Cases.base#Cases]]). */
	viewName?: string;
	/** Open the database in a pane (an embed's Open button). */
	open?: () => void;
}

/**
 * A database drawn into an element: the toolbar, the table, its menus and editing. The pane view, an embed and a
 * ```base block each host one, with the source it reads its settings from and saves them to.
 */
/** The Alt key as this platform writes it. */
const ALT = Platform.isMacOS ? '⌥' : 'Alt+';
/** The Super/Command/Ctrl modifier as this platform writes it (both Meta and Ctrl work). */
const MOD = Platform.isMacOS ? '⌘' : Platform.isLinux ? 'Super+' : 'Ctrl+';

/** The keys of the toolbar last drawn beside an embed's show-its-text button. */
const editKeys = new WeakMap<HTMLElement, (e: KeyboardEvent) => void>();

export class DatabaseBody extends Component {
	private base: Base | null = null;
	private readError: string | null = null;
	private viewIndex = 0;
	private collapsed = new Set<string>();
	/** The YAML this view last wrote, so its own save is not read back as a change. */
	private written: string | null = null;
	/**
	 * Saves of this view not finished yet, and the text of each recent one. The file read while a save is on its
	 * way may still hold an earlier save of ours: that is not an edit from elsewhere, and reading it back would
	 * undo the change just made (a filter added straight after grouping).
	 */
	private saving = 0;
	private saves = 0;
	private recentlyWritten: string[] = [];
	private readonly redraw = debounce(() => { if (this.editing) this.redraw(); else this.render(); }, 150, true);
	/** The filters being edited, with any not finished yet (they are saved once they have a value). */
	private filterRows: FilterRow[] | null = null;
	/** The filters' row shown with none in it yet (the Filter button pressed). */
	private filtersOpen = false;
	/** The sorts' rows shown (the Sort button pressed). */
	private sortsOpen = false;
	private readonly saveFiltersSoon = debounce(() => void this.saveFilters(), 350, true);

	constructor(readonly app: App, private readonly contentEl: HTMLElement, private readonly source: BaseSource, private readonly opts: BodyOptions = {}) {
		super();
		contentEl.addClass('database-view');
		if (opts.embedded) contentEl.addClass('is-embedded');
	}

	override onload(): void {
		const cache = this.app.metadataCache;
		// In a note: ↑ or ↓ from the text comes in at the toolbar from above, at the last row from below.
		if (this.opts.embedded) this.registerDomEvent(this.contentEl, 'reedlight-enter' as keyof HTMLElementEventMap, (e) => {
			const above = (e as CustomEvent<{ from?: string }>).detail?.from !== 'below';
			if (above ? this.focusToolbar() : this.focusLast()) e.preventDefault();
		});
		// A press outside an open Filter or Sort drop-down (and outside the menus and lists it opens) closes it.
		this.registerDomEvent(document, 'mousedown', (e) => {
			if (!this.filtersOpen && !this.sortsOpen) return;
			const t = e.target as HTMLElement | null;
			if (!t?.closest) return;
			const own = t.closest('.database-popover, [data-focus-key="filter"], [data-focus-key="sort"]');
			if ((own && this.contentEl.contains(own)) || t.closest('.menu, .suggestion-container, .modal-container, .modal-bg')) return;
			this.closePopovers(false);
		}, true);
		// The keyboard gone elsewhere (Tab out, ↑ to the text) folds an open Filter or Sort drop-down, as a press outside
		// does. Looked at once focus has landed: drawing again moves it within the drop-down, and a menu, or
		// another window taking the focus, leaves it open.
		this.registerDomEvent(this.contentEl, 'focusout', () => {
			if (!this.filtersOpen && !this.sortsOpen) return;
			window.setTimeout(() => {
				if (!this.filtersOpen && !this.sortsOpen) return;
				const at = document.activeElement as HTMLElement | null;
				if (!at || at === document.body || at.closest('.menu, .suggestion-container, .modal-container')) return;
				if (this.contentEl.contains(at) && at.closest('.database-popover, [data-focus-key="filter"], [data-focus-key="sort"]')) return;
				this.closePopovers(false);
			}, 0);
		});
		this.registerEvent(cache.on('changed', () => this.redraw()));
		this.registerEvent(cache.on('deleted', () => this.redraw()));
		this.registerEvent(this.app.vault.on('rename', () => this.redraw()));
		// ⌘N (New note) with the focus in the database: a note for it, as New in the toolbar.
		this.registerDomEvent(this.contentEl, 'reedlight-new-note' as keyof HTMLElementEventMap, (e) => {
			if (!this.base) return;
			e.preventDefault();
			this.newNote(this.shownColumns);
		});
		this.registerDomEvent(this.contentEl, 'keydown', (e) => {
			if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !(e.target as HTMLElement).closest('input')) {
				e.preventDefault();
				e.stopPropagation();
				void this.undoLast();
			}
		});
		this.registerEvent(this.app.vault.on('modify', (f) => {
			if (this.source.watches?.(f)) void this.reload();
		}));
		void this.reload(true);
	}

	override onunload(): void {
		this.contentEl.empty();
	}

	private async reload(first = false): Promise<void> {
		const savingBefore = this.saving > 0;
		const savesBefore = this.saves;
		let data: string;
		try { data = await this.source.read(); } catch (e) { data = ''; this.readError = (e as Error).message; }
		// One of our own saves, read while another was on its way (or overtaken by one since): not a change.
		const stale = (savingBefore || this.saving > 0 || this.saves !== savesBefore) && this.recentlyWritten.includes(data);
		if (!first && (data === this.written || stale)) return;
		this.parse(data);
		if (first && this.opts.viewName && this.base) {
			const i = this.base.views.findIndex((v) => v.name.toLowerCase() === this.opts.viewName!.toLowerCase());
			if (i !== -1) this.viewIndex = i;
		}
		this.render();
	}

	private parse(data: string): void {
		try {
			this.base = readBase(data.trim() ? parseYaml(data) : null);
			this.readError = null;
			this.viewIndex = Math.min(this.viewIndex, this.base.views.length - 1);
		} catch (e) {
			this.base = null;
			this.readError = (e as Error).message;
		}
	}

	private get view(): ViewSpec { return this.base!.views[this.viewIndex]!; }

	/** Change the current view and save the file. */
	private async change(next: ViewSpec): Promise<void> {
		if (!this.base) return;
		this.base.views[this.viewIndex] = next;
		const yaml = stringifyYaml(this.base);
		this.written = yaml;
		this.recentlyWritten = [...this.recentlyWritten.slice(-9), yaml];
		this.render();
		this.saving++;
		this.saves++;
		try { await this.source.write(yaml); } catch (e) { saveFailed(e); } finally { this.saving--; }
	}

	// ---------------------------------------------------------------------------------------------
	// Drawing

	private render(): void {
		const el = this.contentEl;
		// Keep the place: the focused control (by its role in the table) and the scroll.
		const scroller = el.querySelector('.database-scroll');
		const top = scroller?.scrollTop ?? 0;
		const left = scroller?.scrollLeft ?? 0;
		const active = document.activeElement as HTMLElement | null;
		const focusKey = this.focusNext ?? (active && el.contains(active) ? active.closest<HTMLElement>('[data-focus-key]')?.dataset.focusKey : undefined);
		this.focusNext = null;
		const caret = active instanceof HTMLInputElement && el.contains(active) && /^(text|search)$/.test(active.type) ? [active.selectionStart, active.selectionEnd] as const : null;
		el.empty();
		if (!this.base) {
			const box = el.createDiv({ cls: 'database-problem' });
			box.createDiv({ text: 'This database cannot be read.' });
			if (this.readError) box.createDiv({ cls: 'database-problem-detail', text: this.readError });
			return;
		}
		const result = run(this.base, this.view, troveRows(this.app));
		this.shownColumns = result.columns;
		// More than one line in a cell: values wrap, cut short with … after that many lines (0: never).
		const lines = linesOf(this.view);
		el.toggleClass('has-lines', lines !== 1);
		el.toggleClass('has-all-lines', lines === 0);
		el.style.setProperty('--database-lines', String(lines || 1));
		this.toolbar(el, result);
		if (result.error) el.createDiv({ cls: 'database-problem', text: `${result.error} Every note is shown until it is fixed in the file.` });
		const scroll = el.createDiv({ cls: 'database-scroll' });
		if (result.total === 0) {
			const empty = scroll.createDiv({ cls: 'database-empty' });
			empty.createDiv({ text: filterList(this.view).length ? 'No notes match these filters.' : 'No notes yet.' });
			if (filterList(this.view).length) {
				const b = empty.createEl('button', { text: 'Clear filters', attr: { type: 'button', 'data-focus-key': 'clear-filters' } });
				b.addEventListener('click', () => this.clearFilters());
			}
		} else if (layoutOf(this.view) === 'kanban') this.board(scroll, result);
		else this.table(scroll, result);
		// A cell scrolled into view stops clear of the names, which stay put at the left.
		const names = scroll.querySelector<HTMLElement>('th[data-col="file.name"]');
		if (names) scroll.style.scrollPaddingLeft = `${names.getBoundingClientRect().width + (parseFloat(getComputedStyle(scroll).paddingLeft) || 0)}px`;
		scroll.scrollTop = top;
		scroll.scrollLeft = left;
		if (focusKey) {
			const back = el.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(focusKey)}"]`);
			back?.focus();
			if (caret && back instanceof HTMLInputElement) { try { back.setSelectionRange(caret[0], caret[1]); } catch { /* not a text field */ } }
		}
	}

	private button(parent: HTMLElement, label: string, icon: string, tip: string, key: string, run: (b: HTMLElement) => void): HTMLElement {
		const b = parent.createEl('button', { cls: 'database-tool', attr: { type: 'button', title: tip, 'aria-label': tip, 'data-focus-key': key } });
		setIcon(b.createSpan({ cls: 'database-tool-icon' }), icon);
		if (label) b.createSpan({ cls: 'database-tool-label', text: label });
		b.addEventListener('click', () => run(b));
		return b;
	}

	private toolbar(el: HTMLElement, result: Result): void {
		const bar = el.createDiv({ cls: 'database-toolbar', attr: { role: 'toolbar', 'aria-label': 'Database' } });
		const views = this.base!.views;
		if (views.length > 1) {
			const tabs = bar.createDiv({ cls: 'database-views', attr: { role: 'tablist' } });
			views.forEach((v, i) => {
				const t = tabs.createEl('button', { cls: 'database-view-tab', text: v.name, attr: { type: 'button', role: 'tab', 'aria-selected': String(i === this.viewIndex), 'data-focus-key': `view-${i}` } });
				t.addEventListener('click', () => this.showView(i));
			});
			// In a narrow pane the tabs give way to one button with the view's name, which lists the views.
			const pick = bar.createEl('button', { cls: 'database-view-picker', attr: { type: 'button', 'aria-label': `View: ${views[this.viewIndex]?.name ?? ''}`, 'aria-haspopup': 'menu', 'data-focus-key': 'view-picker' } });
			pick.createSpan({ cls: 'database-view-picker-name', text: views[this.viewIndex]?.name ?? '' });
			setIcon(pick.createSpan({ cls: 'database-tool-icon' }), 'chevron-down');
			pick.addEventListener('click', () => {
				const menu = new Menu();
				views.forEach((v, i) => menu.addItem((it) => it.setTitle(v.name).setChecked(i === this.viewIndex).onClick(() => this.showView(i))));
				this.show(menu, pick);
			});
		}
		const filters = filterList(this.view);
		const f = this.button(bar, 'Filter', 'filter', 'Show only some notes: by a property, a folder, a tag or a link', 'filter', () => this.toggleFilters());
		f.setAttribute('aria-expanded', String(this.filtersOpen));
		// How many filters: a badge, which stays when a narrow pane shows the buttons as icons.
		if (filters.length) { f.addClass('is-on'); f.createSpan({ cls: 'database-tool-badge', text: String(filters.length) }); }
		const by = this.view.groupBy?.property;
		const g = this.button(bar, by ? `Group · ${propertyName(this.base!, by)}` : 'Group', 'rows-3', by ? `Grouped by ${propertyName(this.base!, by)}: change or stop grouping` : 'Group the notes by a property’s value, or by folder', 'group', (b) => this.groupMenu(b));
		g.toggleClass('is-on', !!by);
		const sorts = this.view.sort ?? [];
		const first = sorts[0];
		const s = this.button(bar, first ? `Sort · ${propertyName(this.base!, first.property)}` : 'Sort', 'arrow-up-down',
			sorts.length ? `Sorted by ${sorts.map((x) => propertyName(this.base!, x.property)).join(', then ')}: change the order` : 'Sort the notes by a property, then by others', 'sort', () => this.toggleSorts());
		s.toggleClass('is-on', sorts.length > 0);
		s.setAttribute('aria-expanded', String(this.sortsOpen));
		if (sorts.length > 1) s.createSpan({ cls: 'database-tool-badge', text: String(sorts.length) });
		const board = layoutOf(this.view) === 'kanban';
		this.button(bar, board ? 'Fields' : 'Columns', 'columns-3', board ? 'Choose the properties shown on the cards' : 'Choose the properties shown as columns', 'columns', (b) => this.columnMenu(b, result.columns));
		this.button(bar, board ? 'Kanban' : 'Table', board ? 'square-kanban' : 'table-2', 'Show the notes as a table or as cards on a kanban board; lines in a cell; how many notes', 'layout', (b) => this.layoutMenu(b, result.columns));
		// With a limit below the number found: "10 of 42".
		const limited = typeof this.view.limit === 'number' && this.view.limit > 0 && this.view.limit < result.total ? this.view.limit : null;
		const shown = `${limited === null ? '' : `${limited.toLocaleString()} of `}${result.total === 1 ? '1 note' : `${result.total.toLocaleString()} notes`}`;
		// The number, then its word, which a narrow pane leaves out (the tooltip still says it).
		const count = bar.createDiv({ cls: 'database-count', attr: { 'aria-live': 'polite', title: shown } });
		count.createSpan({ text: limited === null ? result.total.toLocaleString() : `${limited.toLocaleString()} of ${result.total.toLocaleString()}` });
		count.createSpan({ cls: 'database-count-word', text: result.total === 1 ? ' note' : ' notes' });
		this.button(bar, 'New', 'plus', 'Add a note to this database: name it, then fill in its properties here', 'new-note', () => this.newNote(result.columns));
		if (this.opts.open) this.button(bar, '', 'external-link', `Open ${this.source.name} in a pane`, 'open', () => this.opts.open!());
		this.toolbarKeys(bar);
		this.filterEditor(el);
		this.sortEditor(el);
		this.placePopovers();
	}

	/** Show the base's view `i`, with all its groups open. */
	private showView(i: number): void {
		this.viewIndex = i;
		this.collapsed.clear();
		this.render();
	}

	/** The Filter button: its drop-down shown or hidden; shown with no filter yet, with a first one to fill in. */
	private toggleFilters(): void {
		if (this.filtersOpen) { this.closePopovers(); return; }
		this.sortsOpen = false;
		if (!this.rowsOfFilters().length) { this.addFilterRow(); return; }
		this.filtersOpen = true;
		this.render();
		this.contentEl.querySelector<HTMLElement>('.database-popover :is(select, input, button)')?.focus();
	}

	/** A column `by` pixels wider (or narrower), saved as a drag of its edge is; the keyboard stays on its heading. */
	private resizeBy(th: HTMLElement, col: string, by: number): void {
		const width = Math.max(MIN_COLUMN_WIDTH, Math.round(th.getBoundingClientRect().width + by));
		void this.change(setColumnSize(this.view, col, width)).then(() => this.focusHeading(col));
	}

	/** Close the Filter or Sort drop-down, and give the keyboard back to its button. */
	private closePopovers(focus = true): void {
		const was = this.filtersOpen ? 'filter' : this.sortsOpen ? 'sort' : null;
		if (!was) return;
		this.filtersOpen = false;
		this.sortsOpen = false;
		this.render();
		if (focus) this.contentEl.querySelector<HTMLElement>(`[data-focus-key="${was}"]`)?.focus();
	}

	/**
	 * A drop-down under the button `key` (filter, sort). Escape closes it. Its rows are a grid: ← → move between a
	 * row's fields (from a text field's ends), ↑ ↓ between rows (a number, a date or a field's suggestions keep
	 * them), ↑ from the first row goes back to its button and ↓ from the foot folds it and goes on into the notes.
	 * Enter or Space opens a choice's list.
	 */
	private popover(el: HTMLElement, key: string, cls: string, label: string): HTMLElement {
		const pop = el.createDiv({ cls: `database-filters database-popover ${cls}`, attr: { role: 'dialog', 'aria-label': label, 'data-for': key } });
		pop.addEventListener('keydown', (e) => {
			if (e.defaultPrevented) return;
			if (e.key === 'Escape') {
				e.preventDefault();
				e.stopPropagation();
				this.closePopovers();
				return;
			}
			if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
			const t = e.target as HTMLElement;
			if (t instanceof HTMLSelectElement && (e.key === 'Enter' || e.key === ' ')) {
				e.preventDefault();
				try { t.showPicker(); } catch { /* not offered here: the arrows with Alt still choose */ }
				return;
			}
			const row = t.closest<HTMLElement>('.database-filter, .database-filter-foot');
			if (!row || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
			const fields = (r: Element) => [...r.querySelectorAll<HTMLElement>('select, input, button')].filter((x) => !(x as HTMLButtonElement).disabled && x.offsetParent !== null);
			const here = fields(row);
			const i = here.indexOf(t);
			const input = t instanceof HTMLInputElement ? t : null;
			if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
				const left = e.key === 'ArrowLeft';
				// A date's own parts, and a caret with text still to cross, keep the keys.
				if (input?.type === 'date') return;
				if (input && input.selectionStart !== null && (left ? input.selectionStart > 0 || input.selectionEnd! > 0 : input.selectionEnd! < input.value.length)) return;
				const next = here[i + (left ? -1 : 1)];
				e.preventDefault();
				next?.focus();
				return;
			}
			// ↑ ↓ step a number or a date, and open a field's suggestions.
			if (input && (input.type !== 'text' || input.hasAttribute('list'))) return;
			const rows = [...pop.querySelectorAll<HTMLElement>(':scope > .database-filter, :scope > .database-filter-foot')];
			const to = rows[rows.indexOf(row) + (e.key === 'ArrowUp' ? -1 : 1)];
			e.preventDefault();
			if (!to) {
				if (e.key === 'ArrowUp') { this.contentEl.querySelector<HTMLElement>(`[data-focus-key="${key}"]`)?.focus(); return; }
				// ↓ from the foot (Add filter, Then by…): done here, so folded and on into the notes.
				this.closePopovers(false);
				if (!this.focusContent()) this.leave(true);
				return;
			}
			const there = fields(to);
			there[Math.min(Math.max(i, 0), there.length - 1)]?.focus();
		});
		return pop;
	}

	/** Each drop-down just under its button, inside the database's width. */
	private placePopovers(): void {
		const host = this.contentEl.getBoundingClientRect();
		for (const pop of this.contentEl.querySelectorAll<HTMLElement>(':scope > .database-popover')) {
			const b = this.contentEl.querySelector<HTMLElement>(`[data-focus-key="${pop.dataset.for}"]`);
			if (!b) continue;
			const r = b.getBoundingClientRect();
			pop.style.top = `${r.bottom - host.top + this.contentEl.scrollTop + 4}px`;
			pop.style.left = `${Math.max(8, Math.min(r.left - host.left, host.width - pop.offsetWidth - 8))}px`;
		}
	}

	/** The Sort button: the sorts' rows, shown or hidden; shown with none yet, with a first one to choose. */
	private toggleSorts(): void {
		if (this.sortsOpen) { this.closePopovers(); return; }
		this.filtersOpen = false;
		this.sortsOpen = true;
		if (this.sortsOpen && !this.view.sort?.length) { this.addSortRow(); return; }
		this.render();
		this.contentEl.querySelector<HTMLElement>(`[data-focus-key="${this.sortsOpen ? 'sort-0-prop' : 'sort'}"]`)?.focus();
	}

	/** A sort after the others: the first column shown that is not sorted yet (the names last), ascending. */
	private addSortRow(): void {
		const sorts = this.view.sort ?? [];
		const used = new Set(sorts.map((x) => propertyId(x.property)));
		const shown = (this.view.order ?? ['file.name']).map((c) => String(c));
		const cols = [...shown.filter((c) => c !== 'file.name'), 'file.name'];
		const next = cols.find((c) => !used.has(propertyId(c))) ?? FILE_PROPERTIES.find((c) => !used.has(c)) ?? 'file.name';
		this.sortsOpen = true;
		void this.change(withSorts(this.view, [...sorts, { property: next, direction: 'ASC' }])).then(() => {
			this.contentEl.querySelector<HTMLElement>(`[data-focus-key="sort-${sorts.length}-prop"]`)?.focus();
		});
	}

	/** Which way a sort goes, in words that suit its kind: oldest first, smallest first, A to Z. */
	private directions(prop: string): [string, string] {
		const kind = this.filterKind(propertyId(prop));
		if (kind === 'date') return ['Oldest first', 'Newest first'];
		if (kind === 'number') return ['Smallest first', 'Largest first'];
		if (kind === 'checkbox') return ['Unticked first', 'Ticked first'];
		return ['A to Z', 'Z to A'];
	}

	/** The sorts, a row each: by what, which way, moved up or down (the first decides, the next breaks ties), removed. */
	private sortEditor(el: HTMLElement): void {
		if (!this.sortsOpen) return;
		const sorts: Sort[] = [...(this.view.sort ?? [])];
		const box = this.popover(el, 'sort', 'database-sorts', 'Sorts');
		const save = (next: Sort[], focus?: string) => {
			if (!next.length) this.sortsOpen = false;
			void this.change(withSorts(this.view, next)).then(() => { if (focus) this.contentEl.querySelector<HTMLElement>(`[data-focus-key="${next.length ? focus : 'sort'}"]`)?.focus(); });
		};
		sorts.forEach((sort, i) => {
			const line = box.createDiv({ cls: 'database-filter database-sort-row', attr: { 'data-index': String(i) } });
			line.createSpan({ cls: 'database-filter-lead', text: i === 0 ? 'Sort by' : 'then by' });
			const sel = line.createEl('select', { cls: 'database-filter-prop', attr: { 'aria-label': i === 0 ? 'Sort by' : 'Then by', 'data-focus-key': `sort-${i}-prop` } });
			this.sortOptions(sel, sort.property, sorts.filter((_, j) => j !== i).map((x) => propertyId(x.property)));
			sel.addEventListener('change', () => { sorts[i] = { ...sort, property: sel.value }; save(sorts, `sort-${i}-prop`); });
			const dir = line.createEl('select', { cls: 'database-filter-op', attr: { 'aria-label': 'Which way', 'data-focus-key': `sort-${i}-dir` } });
			const [asc, desc] = this.directions(sort.property);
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
		add.addEventListener('click', () => this.addSortRow());
	}

	/** What a sort can be by: the notes' properties by kind, the file's own, and the view's formulas; `current` always. */
	private sortOptions(sel: HTMLSelectElement, current: string, taken: string[]): void {
		const want = propertyId(current);
		const seen = new Set<string>();
		const option = (parent: HTMLElement, id: string, text: string) => {
			if (taken.includes(id) && id !== want) return;
			parent.createEl('option', { text, value: id });
			seen.add(id);
		};
		const props = this.properties();
		for (const kind of PROPERTY_TYPES) {
			const of = props.filter((p) => p.type === kind.type);
			if (!of.length) continue;
			const g = sel.createEl('optgroup', { attr: { label: kind.name } });
			for (const p of of) option(g, `note.${p.key}`, p.key);
		}
		const file = sel.createEl('optgroup', { attr: { label: 'File' } });
		for (const id of FILE_PROPERTIES) option(file, id, propertyName(this.base!, id));
		const formulas = (this.view.order ?? []).map((c) => String(c)).filter((c) => c.startsWith('formula.'));
		if (formulas.length) { const g = sel.createEl('optgroup', { attr: { label: 'Formulas' } }); for (const f of formulas) option(g, f, propertyName(this.base!, f)); }
		// A property no note has any more (a sort written earlier) is still offered, as it is chosen.
		if (!seen.has(want)) sel.createEl('option', { text: propertyName(this.base!, want), value: want });
		sel.value = want;
	}

	// ---------------------------------------------------------------------------------------------
	// Filters: a row for each, "Where [property] [test] [value]", all or any of them

	/** What a property holds, for its tests: a file property's own kind, else the kind chosen or seen in the trove. */
	private filterKind(prop: string): FilterKind {
		const own = fileKind(prop);
		if (own) return own;
		const key = prop.replace(/^note\./, '');
		const t = this.app.metadataCache.getPropertyKind(key) ?? this.properties().find((p) => p.key === key)?.type ?? 'text';
		return t === 'list' || t === 'number' || t === 'date' || t === 'checkbox' ? t : 'text';
	}

	/** The rows the editor shows: those being edited while they still say what the view has, else the view's. */
	private rowsOfFilters(): FilterRow[] {
		const saved = filterList(this.view);
		if (this.filterRows && JSON.stringify(this.compiledFilters(this.filterRows)) === JSON.stringify(saved)) return this.filterRows;
		this.filterRows = saved.map((f): FilterRow => (typeof f === 'string' ? { c: parseCondition(f, (p) => this.filterKind(p)) } : { c: { prop: '', op: 'expr', value: describeFilter(this.base!, f) }, obj: f }));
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
	private async saveFilters(mode = filterMode(this.view)): Promise<void> {
		if (!this.filterRows || !this.base) return;
		const list = this.compiledFilters(this.filterRows);
		if (JSON.stringify(list) === JSON.stringify(filterList(this.view)) && mode === filterMode(this.view)) { this.render(); return; }
		await this.change(withFilters(this.view, list, mode));
	}

	/**
	 * Keys in the toolbar: ← → between its buttons, ↓ into the table (the cell last used) or the board, when no
	 * drop-down of the toolbar is open.
	 */
	private toolbarKeys(bar: HTMLElement): void {
		// In a note, the button that shows the block's (or the embed's) text is the toolbar's last stop.
		const edit = this.opts.embedded ? this.contentEl.closest('.cm-code-block-widget, .cm-media-embed')?.querySelector<HTMLElement>(':scope > .cm-embed-edit') ?? null : null;
		const keys = (e: KeyboardEvent) => {
			if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
			const at = e.target as HTMLElement;
			const buttons = [...bar.querySelectorAll<HTMLElement>('button'), ...(edit ? [edit] : [])].filter((b) => b.offsetParent !== null);
			const i = buttons.indexOf(at);
			if (i === -1) return;
			if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
				e.preventDefault();
				buttons[(i + (e.key === 'ArrowLeft' ? buttons.length - 1 : 1)) % buttons.length]?.focus();
			} else if (e.key === 'ArrowDown' && ((this.filtersOpen && at.dataset.focusKey === 'filter') || (this.sortsOpen && at.dataset.focusKey === 'sort'))) {
				// From an open drop-down's button, into it.
				e.preventDefault();
				this.contentEl.querySelector<HTMLElement>('.database-popover :is(select, input, button)')?.focus();
			} else if (e.key === 'ArrowDown' && !this.filtersOpen && !this.sortsOpen) {
				e.preventDefault();
				if (!this.focusContent()) this.leave(true);
			} else if (e.key === 'ArrowUp' && !this.filtersOpen && !this.sortsOpen) {
				if (this.leave(false)) e.preventDefault();
			}
		};
		bar.addEventListener('keydown', keys);
		// The button outlives this drawing of the toolbar: its keys follow the toolbar drawn last.
		if (edit) {
			if (!editKeys.has(edit)) edit.addEventListener('keydown', (e) => editKeys.get(edit)?.(e));
			editKeys.set(edit, keys);
		}
	}

	/** Into the notes from above: the table's cell last used (else its first), or the board's card. False if there are none. */
	private focusContent(): boolean {
		const el = this.contentEl;
		const cell = (this.activeKey && el.querySelector<HTMLElement>(`.database-table [data-focus-key="${CSS.escape(this.activeKey)}"]`)) || el.querySelector<HTMLElement>('.database-table tbody td');
		if (cell) { this.focusCell(cell); return true; }
		const other = el.querySelector<HTMLElement>('.database-card[tabindex="0"]') ?? el.querySelector<HTMLElement>('.database-card') ?? el.querySelector<HTMLElement>('.database-group-toggle');
		other?.focus();
		return !!other;
	}

	/** Into the notes from below (the note's text after a database in it): the last row, or the board's card. */
	private focusLast(): boolean {
		const rows = [...this.contentEl.querySelectorAll<HTMLElement>('.database-table tbody tr')];
		const last = rows[rows.length - 1];
		if (last?.classList.contains('database-group')) { last.querySelector<HTMLElement>('.database-group-toggle')?.focus(); return true; }
		if (last) { this.focusCell(last.querySelector<HTMLElement>('td')); return true; }
		return this.focusContent() || this.focusToolbar();
	}

	/** Up out of the notes, to the toolbar's first button. */
	private focusToolbar(): boolean {
		const b = [...this.contentEl.querySelectorAll<HTMLElement>('.database-toolbar button')].find((x) => x.offsetParent !== null);
		b?.focus();
		return !!b;
	}

	/** Out of a database in a note, into its text above or below (`reedlight-leave`); false where there is none (a pane). */
	private leave(down: boolean): boolean {
		if (!this.opts.embedded) return false;
		return !this.contentEl.dispatchEvent(new CustomEvent('reedlight-leave', { bubbles: true, cancelable: true, detail: { down } }));
	}

	/**
	 * The New button: the New note box, for a note in the folder the filters name (else the database's own), starting
	 * with the properties the filters ask for and an empty one for each column shown, left closed. Its row is then
	 * found in the table and its first empty property opened, to fill in here.
	 */
	private newNote(columns: string[]): void {
		const base = this.base!;
		const kind = (p: string) => this.filterKind(p);
		const conditions = [...requiredFilters(base.filters), ...requiredFilters(this.view.filters)].map((f) => parseCondition(f, kind));
		const { folder, properties } = newNoteDefaults(conditions, formatPropertyDate(new Date()));
		for (const col of columns) {
			const pid = propertyId(col);
			if (pid.startsWith('note.') && !(pid.slice(5) in properties)) properties[pid.slice(5)] = null;
		}
		const path = (folder ?? this.source.folder?.() ?? '').replace(/^\/+|\/+$/g, '');
		const root = this.app.vault.getRoot();
		const go = (into: TFolder) => this.app.commands.executeCommandById('app:new-note', {
			folder: into,
			note: { title: `New note in ${this.source.name}`, properties, open: false, onCreate: (file: TFile) => void this.showNew(file) },
		});
		const there = path ? this.app.vault.getFolderByPath(path) : root;
		if (there) { go(there); return; }
		// A folder the filters name that is not there yet: made, so the note can go in it.
		this.app.vault.createFolder(path).then(() => go(this.app.vault.getFolderByPath(path) ?? root), () => go(root));
	}

	/** A note just made from New: its row, with its first empty property being edited (or a word, if it is not shown). */
	private async showNew(file: TFile): Promise<void> {
		const find = () => [...this.contentEl.querySelectorAll<HTMLElement>('.database-table tbody tr[data-path], .database-card[data-path]')].find((r) => r.dataset.path === file.path);
		for (let i = 0; i < 40 && !find(); i++) await new Promise((r) => window.setTimeout(r, 50));
		const row = find();
		if (!row) { new Notice(`Made “${file.basename}”, but this view’s filters don’t show it.`); return; }
		row.scrollIntoView({ block: 'nearest' });
		if (row.matches('.database-card')) { row.focus(); return; }
		const cells = [...row.querySelectorAll<HTMLElement>('td[data-col^="note."]')];
		const empty = cells.find((td) => isEmpty(this.current(file.path, propertyId(td.dataset.col!).slice(5))));
		const td = empty ?? cells[0] ?? row.querySelector<HTMLElement>('td');
		if (!td) return;
		this.focusCell(td);
		if (empty) this.edit(td);
	}

	/** The Filter button: a new row, its property chosen first. */
	private addFilterRow(): void {
		const rows = this.rowsOfFilters();
		// The first of this view's own columns that is a note's property, else the trove's most used one.
		const shown = (this.view.order ?? []).map((c) => propertyId(String(c))).find((c) => c.startsWith('note.') && !rows.some((r) => r.c.prop === c));
		const first = this.properties()[0]?.key;
		const prop = shown ?? (first ? `note.${first}` : 'file.folder');
		rows.push({ c: { prop, op: defaultOp(this.filterKind(prop)).id, value: '' } });
		this.filtersOpen = true;
		this.sortsOpen = false;
		this.render();
		this.contentEl.querySelector<HTMLElement>(`[data-focus-key="filter-${rows.length - 1}-prop"]`)?.focus();
	}

	private filterEditor(el: HTMLElement): void {
		const rows = this.rowsOfFilters();
		if (!this.filtersOpen) return;
		const box = this.popover(el, 'filter', 'database-filter-box', 'Filters');
		const mode = filterMode(this.view);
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
				if (!rows.length) this.filtersOpen = false;
				void this.saveFilters();
				this.contentEl.querySelector<HTMLElement>(`[data-focus-key="${rows.length ? `filter-${Math.min(i, rows.length - 1)}-remove` : 'filter'}"]`)?.focus();
			});
		});
		const foot = box.createDiv({ cls: 'database-filter-foot' });
		const add = foot.createEl('button', { cls: 'database-filter-add', attr: { type: 'button', 'data-focus-key': 'filter-add' } });
		setIcon(add.createSpan({ cls: 'database-tool-icon' }), 'plus');
		add.createSpan({ text: 'Add filter' });
		add.addEventListener('click', () => {
			this.addFilterRow();
			this.contentEl.querySelector<HTMLElement>(`[data-focus-key="filter-${this.filterRows!.length - 1}-prop"]`)?.focus();
		});
		if (rows.length) {
			const clear = foot.createEl('button', { cls: 'database-filter-add', text: 'Clear all', attr: { type: 'button', 'data-focus-key': 'filter-clear' } });
			clear.addEventListener('click', () => this.clearFilters());
		}
	}

	/** The property a row tests: the trove's properties by kind, then the file's own, then a written expression. */
	private filterProp(line: HTMLElement, r: FilterRow, i: number): void {
		const sel = line.createEl('select', { cls: 'database-filter-prop', attr: { 'aria-label': 'Property', 'data-focus-key': `filter-${i}-prop` } });
		const props = this.properties();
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
		for (const id of ['file.name', 'file.folder', 'file.tags', 'file.links', 'file.mtime', 'file.ctime', 'file.ext', 'file.size']) file.createEl('option', { text: propertyName(this.base!, id), value: id });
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
		if (kind === 'folder') return this.app.vault.getAllFolders(false).map((f) => f.path).sort((a, b) => a.localeCompare(b));
		if (kind === 'tag') return [...new Set(troveRows(this.app).flatMap((r) => r.tags))].sort();
		if (kind === 'link') return this.app.vault.getMarkdownFiles().map((f) => f.basename).sort();
		if (!prop.startsWith('note.')) return [];
		return propertyValues(troveRows(this.app), prop.slice(5)).map((v) => text(v.value)).filter(Boolean);
	}

	private table(parent: HTMLElement, result: Result): void {
		const base = this.base!;
		const table = parent.createEl('table', { cls: 'database-table', attr: { role: 'grid', 'aria-label': this.source.name, 'aria-rowcount': String(result.total + 1) } });
		const head = table.createEl('thead').createEl('tr');
		const sorts = this.view.sort ?? [];
		const sizes = columnSizes(this.view);
		for (const col of result.columns) {
			const th = head.createEl('th', { attr: { scope: 'col', 'data-col': col } });
			if (sizes[propertyId(col)]) sizeCell(th, sizes[propertyId(col)]!);
			const level = sorts.findIndex((x) => propertyId(x.property) === propertyId(col));
			const sorted = level === -1 ? null : sorts[level]!.direction;
			// aria-sort is for the column the table is sorted by first; the others show their place in the order.
			if (sorted && level === 0) th.setAttribute('aria-sort', sorted === 'ASC' ? 'ascending' : 'descending');
			const b = th.createEl('button', { cls: 'database-heading', attr: { type: 'button', title: `Sort by this column (again to reverse, a third time to stop); Shift-click to sort by it as well; right-click for more. ${ALT}← ${ALT}→ narrower or wider`, 'data-focus-key': `col-${col}`, 'data-alt-arrows': '' } });
			b.createSpan({ text: propertyName(base, col) });
			if (sorted) {
				const mark = b.createSpan({ cls: 'database-sort', attr: { 'aria-label': `${level === 0 ? 'Sorted' : `Then sorted (${level + 1})`} ${sorted === 'ASC' ? 'ascending' : 'descending'}` } });
				setIcon(mark, sorted === 'ASC' ? 'arrow-up' : 'arrow-down');
				if (sorts.length > 1) mark.createSpan({ cls: 'database-sort-level', text: String(level + 1) });
			}
			b.addEventListener('click', (e) => void this.change(e.shiftKey ? addSort(this.view, col) : nextSort(this.view, col)));
			b.addEventListener('contextmenu', (e) => { e.preventDefault(); this.headingMenu(col, e); });
			this.columnDrag(table, th, b, col, result.columns);
			this.resizeHandle(table, th, col);
			b.addEventListener('keydown', (e) => {
				if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
					e.preventDefault();
					const r = b.getBoundingClientRect();
					this.headingMenu(col, { x: r.left, y: r.bottom });
				} else if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
					// ⌥← ⌥→ (Alt): narrower or wider by a step, as dragging its edge would (Shift: a smaller step).
					e.preventDefault();
					this.resizeBy(th, col, (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 4 : 24));
				} else if (e.key === 'ArrowUp') {
					e.preventDefault();
					this.focusToolbar();
				} else if (e.key === 'ArrowDown') {
					e.preventDefault();
					this.focusCell(table.querySelector<HTMLElement>(`tbody td[data-col="${CSS.escape(col)}"]`));
				} else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
					e.preventDefault();
					const ths = [...head.querySelectorAll<HTMLElement>('.database-heading')];
					ths[ths.indexOf(b) + (e.key === 'ArrowLeft' ? -1 : 1)]?.focus();
				}
			});
		}
		const grouped = !!this.view.groupBy?.property;
		let drawn = 0;
		for (const g of result.groups) {
			const body = table.createEl('tbody');
			const id = g.label.toLowerCase();
			if (grouped) {
				const open = !this.collapsed.has(id);
				const th = body.createEl('tr', { cls: 'database-group' }).createEl('th', { attr: { colspan: String(result.columns.length), scope: 'rowgroup' } });
				const b = th.createEl('button', { cls: 'database-group-toggle', attr: { type: 'button', 'aria-expanded': String(open), 'data-focus-key': `group-${id}` } });
				setIcon(b.createSpan({ cls: 'database-group-chevron' }), open ? 'chevron-down' : 'chevron-right');
				b.createSpan({ cls: g.key === null ? 'database-group-label is-none' : 'database-group-label', text: g.key === null ? 'No value' : this.groupLabel(g.key) });
				b.createSpan({ cls: 'database-group-count', text: String(g.rows.length) });
				b.addEventListener('click', () => { if (open) this.collapsed.add(id); else this.collapsed.delete(id); this.render(); });
				b.addEventListener('keydown', (e) => {
					if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
					e.preventDefault();
					this.moveFrom(b.closest('tr')!, e.key === 'ArrowDown' ? 1 : -1, 0);
				});
				if (!open) continue;
			}
			for (const r of g.rows) {
				if (drawn++ >= MAX_ROWS) break;
				const tr = body.createEl('tr', { attr: { 'data-path': r.path } });
				for (const col of result.columns) {
					const td = tr.createEl('td', { attr: { 'data-col': col, tabindex: '-1', 'data-focus-key': `cell:${g.label}:${r.path}:${col}` } });
					if (sizes[propertyId(col)]) sizeCell(td, sizes[propertyId(col)]!);
					this.cell(td, r, col);
				}
			}
		}
		if (drawn > MAX_ROWS) parent.createDiv({ cls: 'database-more', text: `The first ${MAX_ROWS.toLocaleString()} rows are shown: filter to see the rest.` });
		table.addEventListener('keydown', (e) => this.cellKey(e));
		// One click on a value starts editing it (a note's name opens the note; a checkbox ticks itself).
		table.addEventListener('click', (e) => {
			const target = e.target as HTMLElement;
			const td = target.closest<HTMLElement>('tbody td');
			if (!td || !td.hasClass('is-editable') || td.hasClass('is-editing') || td.hasClass('is-checkbox') || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
			if (target.closest('input, button, a, .database-note')) return;
			// A drag across the text to select it is not a click to edit.
			if (!window.getSelection()?.isCollapsed) return;
			this.rove(td);
			this.edit(td);
		});
		table.addEventListener('focusin', (e) => {
			const td = (e.target as HTMLElement).closest<HTMLElement>('tbody td');
			if (td) this.rove(td);
		});
		// One stop for Tab in the table: the cell last used, or the first.
		const start = (this.activeKey && table.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(this.activeKey)}"]`)) || table.querySelector<HTMLElement>('tbody td');
		if (start) start.tabIndex = 0;
	}

	/** The cell Tab returns to, kept across redraws. */
	private activeKey: string | null = null;
	/** The control to focus once the view is drawn again, when it is not the one focused now (a card moved by keys). */
	private focusNext: string | null = null;
	/** The columns drawn last, for ⌘N's New. */
	private shownColumns: string[] = [];

	private rove(td: HTMLElement): void {
		for (const c of this.contentEl.querySelectorAll<HTMLElement>('.database-table td[tabindex="0"]')) if (c !== td) c.tabIndex = -1;
		td.tabIndex = 0;
		this.activeKey = td.dataset.focusKey ?? null;
	}

	private focusCell(td: HTMLElement | null | undefined): void {
		if (!td) return;
		this.rove(td);
		td.focus();
	}

	/** The row `rows` away from `tr` (group headings included, which take focus on their toggle). */
	private moveFrom(tr: HTMLElement, rows: number, col: number): void {
		const all = [...this.contentEl.querySelectorAll<HTMLElement>('.database-table tbody tr')];
		const next = all[all.indexOf(tr) + rows];
		if (!next) {
			if (rows < 0) {
				const cols = [...this.contentEl.querySelectorAll<HTMLElement>('.database-heading')];
				cols[Math.min(col, cols.length - 1)]?.focus();
			} else this.leave(true);
			return;
		}
		if (next.classList.contains('database-group')) next.querySelector<HTMLElement>('.database-group-toggle')?.focus();
		else this.focusCell(next.querySelectorAll<HTMLElement>('td')[col]);
	}

	/** Keys on a cell: arrows move, Enter or F2 edits (opens a note's name), Space ticks, Delete clears, typing replaces. */
	private cellKey(e: KeyboardEvent): void {
		const td = (e.target as HTMLElement).closest<HTMLElement>('tbody td');
		if (!td || e.target !== td) return;
		const tr = td.parentElement!;
		const cells = [...tr.querySelectorAll<HTMLElement>('td')];
		const col = cells.indexOf(td);
		const pid = propertyId(td.dataset.col!);
		const mod = e.metaKey || e.ctrlKey;
		switch (e.key) {
			case 'ArrowRight': e.preventDefault(); this.focusCell(cells[col + 1]); return;
			case 'ArrowLeft': e.preventDefault(); this.focusCell(cells[col - 1]); return;
			case 'ArrowDown': e.preventDefault(); this.moveFrom(tr, 1, col); return;
			case 'ArrowUp': e.preventDefault(); this.moveFrom(tr, -1, col); return;
			case 'Home': e.preventDefault(); this.focusCell(mod ? this.contentEl.querySelector<HTMLElement>('.database-table tbody td') : cells[0]); return;
			case 'End': e.preventDefault(); this.focusCell(mod ? [...this.contentEl.querySelectorAll<HTMLElement>('.database-table tbody tr:last-child td')].pop() : cells[cells.length - 1]); return;
		}
		if (pid === 'file.name') {
			if (e.key === 'Enter') { e.preventDefault(); void this.openNote(tr.dataset.path!, !mod); }
			return;
		}
		if (!pid.startsWith('note.') || mod || e.altKey) return;
		const kind = this.editKind(tr.dataset.path!, pid.slice(5));
		if (kind === 'checkbox' && (e.key === ' ' || e.key === 'Enter')) {
			e.preventDefault();
			void this.write(tr.dataset.path!, pid.slice(5), !this.current(tr.dataset.path!, pid.slice(5)));
		} else if (e.key === 'Enter' || e.key === 'F2') {
			e.preventDefault();
			this.edit(td);
		} else if (e.key === 'Delete' || e.key === 'Backspace') {
			e.preventDefault();
			void this.write(tr.dataset.path!, pid.slice(5), kind === 'list' ? [] : kind === 'checkbox' ? false : null);
		} else if (e.key.length === 1 && kind !== 'checkbox' && kind !== 'date') {
			// Typing on a cell starts editing it with what was typed, as in a spreadsheet.
			e.preventDefault();
			this.edit(td, e.key);
		}
	}

	private cell(td: HTMLElement, r: Row, col: string): void {
		const pid = propertyId(col);
		if (pid === 'file.name') {
			const b = td.createEl('button', { cls: 'database-note', text: r.name, attr: { type: 'button', tabindex: '-1', title: `Open ${r.path} in a new tab (${MOD}click or ${MOD}Enter for this tab)` } });
			b.addEventListener('click', (e) => void this.openNote(r.path, !(e.metaKey || e.ctrlKey)));
			b.addEventListener('auxclick', (e) => { if (e.button === 1) void this.openNote(r.path, true); });
			return;
		}
		let v: unknown;
		try { v = valueOf(this.base!, r, col); } catch { td.addClass('is-error'); td.setText('?'); return; }
		const editable = pid.startsWith('note.');
		if (editable) td.addClass('is-editable');
		const kind = editable ? this.editKind(r.path, pid.slice(5), v) : isEmpty(v) ? 'text' : this.kindOf(pid, v);
		td.addClass(`is-${kind}`);
		if (kind === 'checkbox' && editable) {
			// A real checkbox, ticked with a click (or Space on the cell).
			const box = td.createEl('input', { type: 'checkbox', attr: { tabindex: '-1', 'aria-label': `${propertyName(this.base!, col)} for ${r.name}` } });
			box.checked = v === true;
			box.addEventListener('change', () => void this.write(r.path, pid.slice(5), box.checked));
			return;
		}
		if (isEmpty(v)) return;
		if (v instanceof Date) { td.setText(v.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })); return; }
		switch (kind) {
			case 'list': {
				// The properties table's chips, so a list looks the same in both.
				const chips = td.createDiv({ cls: 'metadata-chips' });
				for (const item of Array.isArray(v) ? v : [v]) if (!isEmpty(item)) chips.createSpan({ cls: 'metadata-chip', text: linkText(text(item)) });
				return;
			}
			case 'checkbox':
				if (v === true) setIcon(td.createSpan({ cls: 'database-check', attr: { 'aria-label': 'Yes', role: 'img' } }), 'check');
				return;
			case 'date': td.setText(formatPropertyDate(v)); return;
			// In a span, which is cut short after the view's lines.
			default: td.createSpan({ cls: 'database-text', text: pid === 'file.size' ? `${Math.max(1, Math.round(Number(v) / 1024))} KB` : linkText(text(v)) });
		}
	}

	// ---------------------------------------------------------------------------------------------
	// Editing a value

	/** A note's property as it is now, from the metadata cache. */
	private current(path: string, key: string): unknown {
		const f = this.app.vault.getFileByPath(path);
		return f ? this.app.metadataCache.getFileCache(f)?.frontmatter?.[key] ?? null : null;
	}

	/** The kind a property is edited as: as chosen for it, else as its value (or the trove's use of it) looks. */
	private editKind(path: string, key: string, v: unknown = this.current(path, key)): PropertyType {
		const chosen = this.app.metadataCache.getPropertyKind(key);
		if (chosen) return chosen;
		if (!isEmpty(v)) return propertyType(v);
		return this.properties().find((p) => p.key === key)?.type ?? 'text';
	}

	/** Undo for changes made in the table (Mod+Z in the table), newest last. */
	private undo: { path: string; key: string; had: boolean; value: unknown }[] = [];
	/** A field open in a cell: redraws wait until it closes, so what is typed is not lost. */
	private editing = false;

	/** Edit a cell's value in a field in place: Enter or Tab keeps it (Tab moves on), Esc puts it back. */
	private edit(td: HTMLElement, typed?: string): void {
		const tr = td.parentElement!;
		const path = tr.dataset.path!;
		const pid = propertyId(td.dataset.col!);
		if (!pid.startsWith('note.')) return;
		const key = pid.slice(5);
		const value = this.current(path, key);
		const kind = this.editKind(path, key, value);
		if (kind === 'checkbox') { void this.write(path, key, value !== true); return; }
		if (kind === 'list') { this.editList(td, path, key, value, typed); return; }
		this.editing = true;
		// Text shown on more than one line is edited as it is shown: wrapped, the field growing with it.
		const wraps = kind === 'text' && linesOf(this.view) !== 1;
		const height = td.getBoundingClientRect().height;
		td.empty();
		td.addClass('is-editing');
		const label = `${propertyName(this.base!, td.dataset.col!)} for ${tr.querySelector('.database-note')?.textContent ?? path}`;
		const input: HTMLInputElement | HTMLTextAreaElement = wraps
			? td.createEl('textarea', { cls: 'database-input is-wrapped', attr: { 'aria-label': label, spellcheck: 'false', rows: '1' } })
			: td.createEl('input', { cls: 'database-input', type: kind === 'number' ? 'number' : kind === 'date' ? 'date' : 'text', attr: { 'aria-label': label, spellcheck: 'false' } });
		input.value = typed ?? (kind === 'date' ? text(value).slice(0, 10) : text(value));
		if (input instanceof HTMLTextAreaElement) {
			const grow = () => { input.style.height = 'auto'; input.style.height = `${Math.max(input.scrollHeight, height)}px`; };
			// A property's value is one line: a pasted line break becomes a space.
			input.addEventListener('input', () => {
				if (/\n/.test(input.value)) { const at = input.selectionStart; input.value = input.value.replace(/\s*\n\s*/g, ' '); input.setSelectionRange(at, at); }
				grow();
			});
			requestAnimationFrame(grow);
			grow();
		}
		let closed = false;
		const close = async (keep: boolean, move?: 1 | -1) => {
			if (closed) return;
			let next: unknown;
			if (keep) {
				const raw = input.value.trim();
				if (kind === 'number') {
					if (raw !== '' && !Number.isFinite(Number(raw))) { input.addClass('is-invalid'); input.title = 'Not a number'; return; }
					next = raw === '' ? null : Number(raw);
				} else next = raw === '' ? null : raw;
			}
			closed = true;
			this.editing = false;
			const key2 = td.dataset.focusKey!;
			this.activeKey = key2;
			if (keep && JSON.stringify(next) !== JSON.stringify(value ?? null)) await this.write(path, key, next);
			this.render();
			const cell = this.findCell(key2, path, td.dataset.col!);
			if (move) {
				const cells = cell ? [...cell.parentElement!.querySelectorAll<HTMLElement>('td')] : [];
				this.focusCell(cells[cells.indexOf(cell!) + move] ?? cell);
			} else this.focusCell(cell);
		};
		(input as HTMLElement).addEventListener('keydown', (e) => {
			e.stopPropagation();
			if (e.key === 'Enter') { e.preventDefault(); void close(true); }
			else if (e.key === 'Escape') { e.preventDefault(); void close(false); }
			else if (e.key === 'Tab') { e.preventDefault(); void close(true, e.shiftKey ? -1 : 1); }
		});
		input.addEventListener('blur', () => { if (!closed) void close(true).then(() => undefined); });
		input.focus();
		if (typed === undefined) input.select();
	}

	/**
	 * Edit a list as chips, as in a note's properties: type an item and press Enter (or a comma) to add it, choose
	 * one the trove already uses from the suggestions, Backspace in the empty field removes the last chip, × removes
	 * any. Enter in the empty field (or Tab, or leaving it) keeps the list; Esc puts it back as it was.
	 */
	private editList(td: HTMLElement, path: string, key: string, value: unknown, typed?: string): void {
		const original = (Array.isArray(value) ? value : isEmpty(value) ? [] : [value]).map(text);
		let items = [...original];
		this.editing = true;
		td.empty();
		td.addClass('is-editing', 'is-editing-list');
		const chips = td.createDiv({ cls: 'metadata-chips database-chips-editor' });
		const input = createEl('input', {
			cls: 'metadata-chip-input database-chip-input',
			type: 'text',
			attr: { 'aria-label': `Add to ${key} for ${td.parentElement!.querySelector('.database-note')?.textContent ?? path}`, spellcheck: 'false' },
		});
		const draw = () => {
			chips.querySelectorAll('.metadata-chip').forEach((c) => c.remove());
			items.forEach((item, i) => {
				const chip = createSpan({ cls: 'metadata-chip', text: linkText(item) });
				chip.title = item;
				const x = chip.createEl('button', { cls: 'metadata-chip-remove', text: '×', attr: { type: 'button', tabindex: '-1', 'aria-label': `Remove ${item}` } });
				// Keep the focus in the field: a click on × must not end the editing.
				x.addEventListener('mousedown', (e) => e.preventDefault());
				x.addEventListener('click', () => { items = items.filter((_, j) => j !== i); draw(); input.focus(); });
				chips.insertBefore(chip, input);
			});
			input.placeholder = items.length ? '' : 'Add…';
		};
		chips.appendChild(input);
		draw();
		const add = () => {
			const parts = input.value.split(',').map((p) => p.trim()).filter((p) => p && !items.some((i) => i.toLowerCase() === p.toLowerCase()));
			input.value = '';
			if (parts.length) { items = [...items, ...parts]; draw(); }
		};
		const suggestions = () => {
			const have = new Set(items.map((i) => i.toLowerCase()));
			return propertyValues(troveRows(this.app), key).map((v) => v.label).filter((l) => !have.has(l.toLowerCase()));
		};
		const suggest = new InputSuggest(input, { source: suggestions, onChoose: () => { add(); suggest.refresh(); }, cls: 'mod-property-suggest', anchor: td });
		let closed = false;
		const close = async (keep: boolean, move?: 1 | -1) => {
			if (closed) return;
			closed = true;
			if (keep) add();
			suggest.close();
			this.editing = false;
			const focusKey = td.dataset.focusKey!;
			const col = td.dataset.col!;
			this.activeKey = focusKey;
			if (keep && JSON.stringify(items) !== JSON.stringify(original)) await this.write(path, key, items);
			this.render();
			const cell = this.findCell(focusKey, path, col);
			if (move && cell) {
				const cells = [...cell.parentElement!.querySelectorAll<HTMLElement>('td')];
				this.focusCell(cells[cells.indexOf(cell) + move] ?? cell);
			} else this.focusCell(cell);
		};
		input.addEventListener('keydown', (e) => {
			e.stopPropagation();
			if (e.key === 'Enter') { e.preventDefault(); if (input.value.trim()) add(); else void close(true); }
			else if (e.key === ',') { e.preventDefault(); add(); }
			else if (e.key === 'Backspace' && input.value === '' && items.length) { e.preventDefault(); items = items.slice(0, -1); draw(); }
			else if (e.key === 'Escape') { e.preventDefault(); void close(false); }
			else if (e.key === 'Tab') { e.preventDefault(); void close(true, e.shiftKey ? -1 : 1); }
		});
		input.addEventListener('blur', () => {
			// Focus stays in the cell (a chip's ×, the suggestions) or the editing ends, keeping the list.
			setTimeout(() => { if (!closed && document.activeElement !== input) void close(true); }, 0);
		});
		if (typed !== undefined) input.value = typed;
		input.focus();
	}

	/** A cell by its key, or, when its note moved to another group, the same note's cell in the same column. */
	private findCell(key: string, path: string, col: string): HTMLElement | null {
		return this.contentEl.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(key)}"]`)
			?? this.contentEl.querySelector<HTMLElement>(`tr[data-path="${CSS.escape(path)}"] td[data-col="${CSS.escape(col)}"]`);
	}

	/** Set a note's property (only it: the rest of the note's YAML is kept as written), remembering it for undo. */
	private async write(path: string, key: string, value: unknown, remember = true): Promise<void> {
		const f = this.app.vault.getFileByPath(path);
		if (!f) return;
		const before = this.app.metadataCache.getFileCache(f)?.frontmatter ?? {};
		const had = Object.prototype.hasOwnProperty.call(before, key);
		const old = before[key];
		try {
			await this.app.fileManager.processFrontMatter(f, (fm: Record<string, unknown>) => {
				if (value === undefined) delete fm[key]; else fm[key] = value;
			});
			if (remember) {
				this.undo.push({ path, key, had, value: old });
				if (this.undo.length > 100) this.undo.shift();
			}
		} catch (e) {
			new Notice(`${f.basename} was not changed: ${(e as Error).message}`);
		}
	}

	/** Put back the last change made in the table. */
	private async undoLast(): Promise<void> {
		const u = this.undo.pop();
		if (!u) { new Notice('Nothing to undo in this database.'); return; }
		await this.write(u.path, u.key, u.had ? u.value : undefined, false);
	}

	private groupLabel(v: unknown): string {
		const s = text(v);
		return /^\d{4}-\d{2}-\d{2}$/.test(s) ? formatPropertyDate(s) : linkText(s);
	}

	/** The kind of value a column holds: as chosen for the property (Properties), else as the value looks. */
	private kindOf(pid: string, v: unknown): PropertyType {
		if (pid.startsWith('note.')) {
			const chosen = this.app.metadataCache.getPropertyKind(pid.slice(5));
			if (chosen && (chosen !== 'list' || Array.isArray(v))) return chosen;
		}
		return propertyType(v);
	}

	private async openNote(path: string, newTab: boolean): Promise<void> {
		const f = this.app.vault.getFileByPath(path);
		if (f) await this.app.workspace.getLeaf(newTab ? 'tab' : false).openFile(f);
	}

	// ---------------------------------------------------------------------------------------------
	// Menus

	/** The trove's properties, most used first, each with its kind. */
	private properties(): { key: string; type: PropertyType; count: number }[] {
		return this.app.metadataCache.getPropertyKeys();
	}

	/** Items for every property, in sections by kind ("Text", "List" …), then the file's own (Name, Folder …). */
	private propertyItems(menu: Menu, checked: (id: string) => boolean, choose: (id: string) => void, withFile = true): void {
		const props = this.properties();
		for (const kind of PROPERTY_TYPES) {
			const of = props.filter((p) => p.type === kind.type);
			if (!of.length) continue;
			menu.addItem((i) => i.setTitle(kind.name).setIsLabel(true));
			for (const p of of) menu.addItem((i) => i.setTitle(p.key).setIcon(kind.icon).setChecked(checked(`note.${p.key}`)).onClick(() => choose(`note.${p.key}`)));
		}
		if (!withFile) return;
		menu.addItem((i) => i.setTitle('File').setIsLabel(true));
		for (const id of FILE_PROPERTIES) menu.addItem((i) => i.setTitle(propertyName(this.base!, id)).setIcon('file').setChecked(checked(id)).onClick(() => choose(id)));
	}

	private show(menu: Menu, at: HTMLElement | { x: number; y: number }): void {
		if (at instanceof HTMLElement) { const r = at.getBoundingClientRect(); menu.showAtPosition({ x: r.left, y: r.bottom + 2 }); } else menu.showAtPosition(at);
	}

	/** The values `key` has across the trove, most used first, and "is empty". */
	private chooseValue(key: string, type: PropertyType): void {
		const values = propertyValues(troveRows(this.app), key);
		const choices: ({ value: unknown; count: number } | null)[] = [...values, null];
		const label = (c: { value: unknown; count: number } | null) => (c === null ? `${key} is empty` : `${this.groupLabel(c.value)} (${c.count})`);
		new ChoiceModal(this.app, `${key} is…`, choices, label, (c) => void this.addFilter(valueFilter(key, c?.value ?? null, type === 'list'))).open();
	}

	/** Add a filter (from a heading's "Filter by a value…", and for checks), joined as the view's others are. */
	async addFilter(f: string): Promise<void> {
		const list = filterList(this.view);
		if (list.includes(f)) return;
		this.filterRows = null;
		await this.change(withFilters(this.view, [...list, f], filterMode(this.view)));
	}

	private clearFilters(): void {
		this.filterRows = null;
		this.filtersOpen = false;
		void this.change(withFilters(this.view, [], 'and')).then(() => {
			// Back to the Filter button, unless the keyboard has gone on to something else since.
			const now = document.activeElement;
			if (!now || now === document.body || !this.contentEl.contains(now)) this.contentEl.querySelector<HTMLElement>('[data-focus-key="filter"]')?.focus();
		});
	}

	private groupMenu(at: HTMLElement): void {
		const menu = new Menu();
		const by = this.view.groupBy?.property;
		const set = (id: string | null) => {
			const next = { ...this.view };
			if (id) next.groupBy = { property: id, direction: 'ASC' }; else delete next.groupBy;
			this.collapsed.clear();
			void this.change(next);
		};
		menu.addItem((i) => i.setTitle('Not grouped').setChecked(!by).onClick(() => set(null)));
		menu.addItem((i) => i.setTitle('Folder').setIcon('folder').setChecked(by === 'file.folder').onClick(() => set('file.folder')));
		if (by) {
			const dir = this.view.groupBy!.direction;
			menu.addItem((i) => i.setTitle(dir === 'DESC' ? 'Groups A to Z' : 'Groups Z to A').setIcon('arrow-up-down').onClick(() => void this.change({ ...this.view, groupBy: { property: by, direction: dir === 'DESC' ? 'ASC' : 'DESC' } })));
		}
		menu.addSeparator();
		this.propertyItems(menu, (id) => !!by && propertyId(by) === id, (id) => set(id), false);
		this.show(menu, at);
	}

	private columnMenu(at: HTMLElement, columns: string[]): void {
		const menu = new Menu();
		const shown = columns.map(propertyId);
		this.propertyItems(menu, (id) => shown.includes(id), (id) => {
			const next = shown.includes(id) ? columns.filter((c) => propertyId(c) !== id) : [...columns, id];
			void this.change({ ...this.view, order: next.length ? next : ['file.name'] });
		});
		this.show(menu, at);
	}

	/** Give the keyboard to a column's heading (after it moved, so a second Move left goes on from there). */
	private focusHeading(col: string): void {
		this.contentEl.querySelector<HTMLElement>(`[data-focus-key="col-${CSS.escape(col)}"]`)?.focus();
	}

	/** The column's cells, heading and all, in this table. */
	private columnCells(table: HTMLElement, col: string): HTMLElement[] {
		return [...table.querySelectorAll<HTMLElement>(`:is(th, td)[data-col="${CSS.escape(col)}"]`)];
	}

	/**
	 * The edge at a heading's right: drag it to make the column wider or narrower (saved as the view's columnSize
	 * when let go), double-click it to fit the column to its values again.
	 */
	private resizeHandle(table: HTMLElement, th: HTMLElement, col: string): void {
		const grip = th.createSpan({ cls: 'database-resize', attr: { 'aria-hidden': 'true', title: 'Drag to resize; double-click to fit the values' } });
		grip.addEventListener('pointerdown', (e) => {
			if (e.button !== 0) return;
			e.preventDefault();
			e.stopPropagation();
			// Moves keep coming to the edge while the button is held, wherever the pointer goes.
			try { grip.setPointerCapture(e.pointerId); } catch { /* a pointer the page does not know (made by a script) */ }
			const startX = e.clientX;
			const startW = th.getBoundingClientRect().width;
			const cells = this.columnCells(table, col);
			let width = startW;
			table.addClass('is-resizing');
			const move = (ev: PointerEvent) => {
				width = Math.max(MIN_COLUMN_WIDTH, Math.round(startW + ev.clientX - startX));
				for (const c of cells) sizeCell(c, width);
			};
			const up = () => {
				grip.removeEventListener('pointermove', move);
				grip.removeEventListener('pointerup', up);
				grip.removeEventListener('pointercancel', up);
				table.removeClass('is-resizing');
				if (Math.abs(width - startW) >= 1) void this.change(setColumnSize(this.view, col, width));
			};
			grip.addEventListener('pointermove', move);
			grip.addEventListener('pointerup', up);
			grip.addEventListener('pointercancel', up);
		});
		grip.addEventListener('click', (e) => e.stopPropagation());
		grip.addEventListener('dblclick', (e) => {
			e.preventDefault();
			e.stopPropagation();
			if (columnSizes(this.view)[propertyId(col)]) void this.change(setColumnSize(this.view, col, null));
		});
	}

	/** A heading dragged onto another moves its column there (before or after it, by which half it is over). */
	private columnDrag(table: HTMLElement, th: HTMLElement, b: HTMLElement, col: string, columns: string[]): void {
		const TYPE = 'application/x-reedlight-database-column';
		const names = propertyId(col) === 'file.name';
		if (!names) {
			b.draggable = true;
			b.addEventListener('dragstart', (e) => {
				e.dataTransfer?.setData(TYPE, col);
				if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
				table.dataset.dragging = col;
				th.addClass('is-dragging');
			});
			b.addEventListener('dragend', () => {
				delete table.dataset.dragging;
				th.removeClass('is-dragging');
				table.querySelectorAll('.is-drop-before, .is-drop-after').forEach((x) => x.removeClass('is-drop-before', 'is-drop-after'));
			});
		}
		const side = (e: DragEvent): 'before' | 'after' => {
			const r = th.getBoundingClientRect();
			return names || e.clientX > r.left + r.width / 2 ? 'after' : 'before';
		};
		th.addEventListener('dragover', (e) => {
			const from = table.dataset.dragging;
			if (!from || from === col || !e.dataTransfer?.types.includes(TYPE)) return;
			e.preventDefault();
			e.dataTransfer.dropEffect = 'move';
			const s = side(e);
			th.toggleClass('is-drop-before', s === 'before');
			th.toggleClass('is-drop-after', s === 'after');
		});
		th.addEventListener('dragleave', () => th.removeClass('is-drop-before', 'is-drop-after'));
		th.addEventListener('drop', (e) => {
			const from = e.dataTransfer?.getData(TYPE);
			th.removeClass('is-drop-before', 'is-drop-after');
			if (!from || from === col) return;
			e.preventDefault();
			const at = columns.indexOf(col);
			const before = side(e) === 'before' ? col : columns[at + 1] ?? null;
			void this.change(moveColumn(this.view, columns, from, before));
		});
	}

	// ---------------------------------------------------------------------------------------------
	// Layout: a table, or a kanban board

	private layoutMenu(at: HTMLElement, columns: string[]): void {
		const menu = new Menu();
		const now = layoutOf(this.view);
		const set = (l: Layout) => { if (l !== now) { this.collapsed.clear(); void this.change(withLayout(this.view, l, () => this.boardProperty(columns))); } };
		menu.addItem((i) => i.setTitle('Table').setIcon('table-2').setChecked(now === 'table').onClick(() => set('table')));
		menu.addItem((i) => i.setTitle('Kanban').setIcon('square-kanban').setChecked(now === 'kanban').onClick(() => set('kanban')));
		// Lines in a cell, and how many notes are shown.
		menu.addSeparator();
		menu.addItem((i) => i.setTitle('Lines in a cell').setIsLabel(true));
		const lines = linesOf(this.view);
		for (const [n, label] of [[1, '1 line'], [2, '2 lines'], [3, '3 lines'], [0, 'All lines']] as const) {
			menu.addItem((i) => i.setTitle(label).setChecked(lines === n).onClick(() => { if (lines !== n) void this.change(withLines(this.view, n)); }));
		}
		menu.addSeparator();
		menu.addItem((i) => i.setTitle('Notes shown').setIsLabel(true));
		const limit = typeof this.view.limit === 'number' && this.view.limit > 0 ? this.view.limit : null;
		const choices: (number | null)[] = [null, 10, 25, 50, 100];
		// A limit written in the file that is none of these is offered as it is.
		if (limit !== null && !choices.includes(limit)) choices.push(limit);
		for (const n of choices) {
			menu.addItem((i) => i.setTitle(n === null ? 'All notes' : `First ${n}`).setChecked(limit === n).onClick(() => { if (limit !== n) void this.change(withLimit(this.view, n)); }));
		}
		this.show(menu, at);
	}

	/** The property a new board's columns are by: a status if there is one, else the first text or list property shown, else any. */
	private boardProperty(columns: string[]): string | null {
		const props = this.properties();
		const status = props.find((p) => p.key.toLowerCase() === 'status');
		if (status) return `note.${status.key}`;
		const shown = columns.map(propertyId).find((c) => c.startsWith('note.') && ['text', 'list', 'checkbox'].includes(this.filterKind(c)));
		if (shown) return shown;
		const any = props.find((p) => p.type === 'text' || p.type === 'list');
		return any ? `note.${any.key}` : 'file.folder';
	}

	/**
	 * The notes as cards in a column for each value of the view's Group property, and for values the database's other
	 * notes have (so a card can go where none of this view's is yet). A card dragged to another column, or moved with its menu, takes that value.
	 */
	private board(parent: HTMLElement, result: Result): void {
		const base = this.base!;
		const by = this.view.groupBy?.property;
		if (!by) {
			const hint = parent.createDiv({ cls: 'database-empty' });
			hint.createDiv({ text: 'A board has a column for each value of a property: choose one with Group.' });
			const b = hint.createEl('button', { text: 'Choose a property', attr: { type: 'button', 'data-focus-key': 'board-group' } });
			b.addEventListener('click', () => this.groupMenu(b));
			return;
		}
		const pid = propertyId(by);
		const key = pid.startsWith('note.') ? pid.slice(5) : null;
		// Values this database's notes have (those this view's own filters hide too), so a card can go to any of them.
		const own = key ? run(base, { type: 'table', name: '' }, troveRows(this.app)).groups[0]?.rows ?? [] : [];
		const known = key ? propertyValues(own, key).map((v) => v.value) : [];
		const columns = boardColumns(this.view, result.groups, known);
		const fields = result.columns.filter((c) => propertyId(c) !== 'file.name' && propertyId(c) !== pid);
		const board = parent.createDiv({ cls: 'database-board', attr: { 'aria-label': `${this.source.name}, by ${propertyName(base, by)}` } });
		const TYPE = 'application/x-reedlight-database-card';
		let drawn = 0;
		for (const col of columns) {
			const column = board.createDiv({ cls: 'database-board-column', attr: { role: 'group', 'data-column': col.label } });
			const title = col.key === null ? `No ${propertyName(base, by)}` : this.groupLabel(col.key);
			column.setAttribute('aria-label', title);
			const head = column.createDiv({ cls: 'database-board-head' });
			head.createSpan({ cls: 'database-board-title', text: title });
			head.createSpan({ cls: 'database-board-count', text: String(col.rows.length) });
			const cards = column.createDiv({ cls: 'database-board-cards' });
			for (const r of col.rows) {
				if (drawn++ >= MAX_ROWS) break;
				this.card(cards, r, col, columns, fields, key, TYPE);
			}
			if (!key) continue;
			// A card dropped here takes this column's value.
			column.addEventListener('dragover', (e) => {
				const from = board.dataset.dragFrom;
				if (from === undefined || from === col.label || !e.dataTransfer?.types.includes(TYPE)) return;
				e.preventDefault();
				e.dataTransfer.dropEffect = 'move';
				column.addClass('is-drop-target');
			});
			column.addEventListener('dragleave', (e) => { if (!column.contains(e.relatedTarget as Node | null)) column.removeClass('is-drop-target'); });
			column.addEventListener('drop', (e) => {
				column.removeClass('is-drop-target');
				const raw = e.dataTransfer?.getData(TYPE);
				if (!raw) return;
				e.preventDefault();
				const { path, from } = JSON.parse(raw) as { path: string; from: string };
				const source = columns.find((c) => c.label === from);
				if (source && source !== col) void this.moveCard(path, key, source, col);
			});
		}
		if (drawn > MAX_ROWS) parent.createDiv({ cls: 'database-more', text: `The first ${MAX_ROWS.toLocaleString()} notes are shown: filter to see the rest.` });
		// One Tab stop on the board: the card last used, else the first; the arrows move between them.
		const all = [...board.querySelectorAll<HTMLElement>('.database-card')];
		const stop = all.find((c) => c.dataset.focusKey === this.activeKey) ?? all[0];
		for (const c of all) c.tabIndex = c === stop ? 0 : -1;
	}

	/** The card to go to from `card` by an arrow key: up and down its column, left and right to the next column with cards. */
	private cardFrom(card: HTMLElement, key: string): HTMLElement | null {
		const column = card.closest<HTMLElement>('.database-board-column')!;
		const mine = [...column.querySelectorAll<HTMLElement>('.database-card')];
		const at = mine.indexOf(card);
		if (key === 'ArrowUp') return mine[at - 1] ?? null;
		if (key === 'ArrowDown') return mine[at + 1] ?? null;
		if (key === 'Home') return mine[0] ?? null;
		if (key === 'End') return mine[mine.length - 1] ?? null;
		const columns = [...column.parentElement!.querySelectorAll<HTMLElement>('.database-board-column')];
		const step = key === 'ArrowLeft' ? -1 : 1;
		for (let i = columns.indexOf(column) + step; i >= 0 && i < columns.length; i += step) {
			const cards = [...columns[i]!.querySelectorAll<HTMLElement>('.database-card')];
			if (cards.length) return cards[Math.min(at, cards.length - 1)]!;
		}
		return null;
	}

	/** A note's card: its name (which opens it) and the view's other columns, as the table draws them. */
	private card(parent: HTMLElement, r: Row, col: Group, columns: Group[], fields: string[], key: string | null, TYPE: string): void {
		const card = parent.createDiv({ cls: 'database-card', attr: { tabindex: '0', role: 'listitem', 'data-path': r.path, 'data-focus-key': `card:${col.label}:${r.path}`, 'data-alt-arrows': '' } });
		this.cell(card.createDiv({ cls: 'database-card-title' }), r, 'file.name');
		for (const c of fields) {
			let v: unknown;
			try { v = valueOf(this.base!, r, c); } catch { v = null; }
			if (isEmpty(v) || v === false) continue;
			const field = card.createDiv({ cls: 'database-card-field' });
			field.createSpan({ cls: 'database-card-label', text: propertyName(this.base!, c) });
			this.cell(field.createDiv({ cls: 'database-card-value', attr: { 'data-col': c } }), r, c);
		}
		const menu = (at: { x: number; y: number }) => {
			const m = new Menu();
			m.addItem((i) => i.setTitle('Open note').setIcon('file-text').onClick((e) => void this.openNote(r.path, !(e.metaKey || e.ctrlKey))));
			if (key) {
				m.addSeparator();
				for (const other of columns) if (other !== col) m.addItem((i) => i.setTitle(`Move to ${other.key === null ? `no ${key}` : this.groupLabel(other.key)}`).setIcon('arrow-right').onClick(() => void this.moveCard(r.path, key, col, other)));
			}
			m.showAtPosition(at);
		};
		card.addEventListener('contextmenu', (e) => { e.preventDefault(); menu(e); });
		card.addEventListener('focus', () => {
			for (const c of card.closest('.database-board')?.querySelectorAll<HTMLElement>('.database-card') ?? []) c.tabIndex = c === card ? 0 : -1;
			this.activeKey = card.dataset.focusKey ?? null;
		});
		card.addEventListener('keydown', (e) => {
			if (e.target !== card) return;
			if (e.key === 'Enter') { e.preventDefault(); void this.openNote(r.path, !(e.metaKey || e.ctrlKey)); return; }
			if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const b = card.getBoundingClientRect(); menu({ x: b.left, y: b.bottom }); return; }
			if (e.ctrlKey || e.metaKey || e.shiftKey) return;
			// ⌥← ⌥→ (Alt): the card to the column beside, taking its value, and the keyboard with it.
			if (e.altKey) {
				if (!key || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
				e.preventDefault();
				const to = columns[columns.indexOf(col) + (e.key === 'ArrowLeft' ? -1 : 1)];
				if (!to) return;
				this.focusNext = `card:${to.label}:${r.path}`;
				this.activeKey = this.focusNext;
				void this.moveCard(r.path, key, col, to);
				return;
			}
			if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
			e.preventDefault();
			const next = this.cardFrom(card, e.key);
			if (next) next.focus();
			else if (e.key === 'ArrowUp') this.focusToolbar();
			else if (e.key === 'ArrowDown') this.leave(true);
		});
		if (!key) return;
		card.draggable = true;
		card.addEventListener('dragstart', (e) => {
			e.dataTransfer?.setData(TYPE, JSON.stringify({ path: r.path, from: col.label }));
			if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
			const board = card.closest<HTMLElement>('.database-board');
			if (board) board.dataset.dragFrom = col.label;
			card.addClass('is-dragging');
		});
		card.addEventListener('dragend', () => {
			const board = card.closest<HTMLElement>('.database-board');
			if (board) delete board.dataset.dragFrom;
			card.removeClass('is-dragging');
			board?.querySelectorAll('.is-drop-target').forEach((x) => x.removeClass('is-drop-target'));
		});
	}

	/** A card moved from one column to another: the note's property takes the new column's value (undo with Mod+Z). */
	private async moveCard(path: string, key: string, from: Group, to: Group): Promise<void> {
		const current = this.current(path, key);
		const list = this.editKind(path, key, current) === 'list';
		await this.write(path, key, movedValue(current, from.key, to.key, list));
	}

	private headingMenu(col: string, at: { x: number; y: number }): void {
		const menu = new Menu();
		const sortBy = (direction: 'ASC' | 'DESC') => void this.change({ ...this.view, sort: [{ property: col, direction }] });
		menu.addItem((i) => i.setTitle('Sort ascending').setIcon('arrow-up').onClick(() => sortBy('ASC')));
		menu.addItem((i) => i.setTitle('Sort descending').setIcon('arrow-down').onClick(() => sortBy('DESC')));
		menu.addItem((i) => i.setTitle('Group by this').setIcon('rows-3').onClick(() => { this.collapsed.clear(); void this.change({ ...this.view, groupBy: { property: col, direction: 'ASC' } }); }));
		if (propertyId(col).startsWith('note.')) {
			const key = propertyId(col).slice(5);
			const type = this.properties().find((p) => p.key === key)?.type ?? 'text';
			menu.addItem((i) => i.setTitle('Filter by a value…').setIcon('filter').onClick(() => this.chooseValue(key, type)));
		}
		const order = this.contentEl.querySelectorAll('.database-table thead th').length;
		// Move left or right, past one column (the names stay first); fit the width again if it was set by hand.
		const columns = [...this.contentEl.querySelectorAll<HTMLElement>('.database-table thead th')].map((th) => th.dataset.col!);
		const at2 = columns.indexOf(col);
		const movable = propertyId(col) !== 'file.name';
		const first = columns[0] && propertyId(columns[0]) === 'file.name' ? 1 : 0;
		if (movable && (at2 > first || at2 < columns.length - 1)) menu.addSeparator();
		if (movable && at2 > first) menu.addItem((i) => i.setTitle('Move left').setIcon('arrow-left').onClick(() => void this.change(moveColumn(this.view, columns, col, columns[at2 - 1]!)).then(() => this.focusHeading(col))));
		if (movable && at2 !== -1 && at2 < columns.length - 1) menu.addItem((i) => i.setTitle('Move right').setIcon('arrow-right').onClick(() => void this.change(moveColumn(this.view, columns, col, columns[at2 + 2] ?? null)).then(() => this.focusHeading(col))));
		const th = this.contentEl.querySelector<HTMLElement>(`.database-table thead th[data-col="${CSS.escape(col)}"]`);
		if (th) {
			menu.addSeparator();
			menu.addItem((i) => i.setTitle(`Wider (${ALT}→)`).setIcon('chevrons-right').onClick(() => this.resizeBy(th, col, 24)));
			menu.addItem((i) => i.setTitle(`Narrower (${ALT}←)`).setIcon('chevrons-left').onClick(() => this.resizeBy(th, col, -24)));
		}
		if (columnSizes(this.view)[propertyId(col)]) menu.addItem((i) => i.setTitle('Fit the width to the values').setIcon('move-horizontal').onClick(() => void this.change(setColumnSize(this.view, col, null))));
		if (order > 1) {
			menu.addSeparator();
			menu.addItem((i) => i.setTitle('Hide column').setIcon('eye-off').onClick(() => {
				const cols = [...this.contentEl.querySelectorAll<HTMLElement>('.database-heading')].map((b) => b.dataset.focusKey!.slice(4));
				void this.change({ ...this.view, order: cols.filter((c) => c !== col) });
			}));
		}
		menu.showAtPosition(at);
	}
}

/** A heading or cell of a column given a width by hand: that wide, its values cut short with … when they are longer. */
function sizeCell(el: HTMLElement, width: number): void {
	el.addClass('is-sized');
	el.style.width = el.style.minWidth = el.style.maxWidth = `${width}px`;
}

/** A `.base` file open in a pane. */
export class DatabaseView extends FileView {
	private body: DatabaseBody | null = null;

	getViewType(): string { return DATABASE_VIEW; }
	override getIcon(): string { return 'table'; }
	override canAcceptExtension(ext: string): boolean { return ext === 'base'; }

	override async onLoadFile(file: TFile): Promise<void> {
		this.contentEl.empty();
		this.body = this.addChild(new DatabaseBody(this.app, this.contentEl, fileSource(this.app, file)));
	}

	override async onUnloadFile(): Promise<void> {
		if (this.body) this.removeChild(this.body);
		this.body = null;
	}

	/** Add a filter to the database shown (for checks). */
	async addFilter(f: string): Promise<void> { await this.body?.addFilter(f); }
}

/** A `.base` file as a database's source. */
export function fileSource(app: App, file: TFile): BaseSource {
	return {
		get name() { return file.basename; },
		read: () => app.vault.read(file),
		write: (yaml) => app.vault.modify(file, yaml),
		watches: (f) => f === file,
		folder: () => file.parent?.path ?? '',
	};
}

/** "[[Torts/Duty|duty of care]]" → "duty of care"; "[[Caparo]]" → "Caparo"; other text as it is. */
function linkText(s: string): string {
	const m = /^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]$/.exec(s.trim());
	if (!m) return s;
	return m[2] ?? m[1]!.slice(m[1]!.lastIndexOf('/') + 1);
}

/** Say why a database was not saved, rather than lose the change quietly. */
export function saveFailed(e: unknown): void {
	new Notice(`The database could not be saved: ${(e as Error).message}`);
}
