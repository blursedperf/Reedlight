/**
 * A database, in a tab (file-view.ts) or embedded in a note: its notes in a table, filtered, sorted and grouped as
 * its `.base` file says. The toolbar and the column headings change the view and save it to the file; the notes
 * themselves are read from the metadata cache, so the table follows them as they change.
 */
import {
	type App, Component, type TFolder, Menu, Notice, openSelectMenu, type PropertyType, Segments, type TAbstractFile, type TFile, debounce, formatPropertyDate, parseYaml, propertyType, setIcon, setTooltip, stringifyYaml,
} from '@reedlight/api';
import {
	type Base, type Result, type ViewSpec, type Group, linesOf, layoutOf, movedValue, propertyId,
	propertyName, readBase, run,
} from './base';
import { isEmpty, text } from './expr';
import { filterList, newNoteDefaults, parseCondition, requiredFilters } from './filters';
import { troveRows } from './rows';
import { columnMenu, groupMenu, layoutMenu, show } from './menus';
import { focusCell, linkText, table } from './table';
import type { BodyContext } from './body-context';
import { CellEditor } from './cell-editor';
import { FilterEditor } from './filter-editor';
import { sortEditor, toggleSorts } from './sort-editor';
import { board } from './board';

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
	/** Where to draw the toolbar: a pane's toolbar on the line under its tab. Without one, it is the block's first row. */
	toolbar?: HTMLElement;
}

/**
 * A database drawn into an element: the toolbar, the table, its menus and editing. The pane view, an embed and a
 * ```base block each host one, with the source it reads its settings from and saves them to.
 */

/** The keys of the toolbar last drawn beside an embed's show-its-text button. */
const editKeys = new WeakMap<HTMLElement, (e: KeyboardEvent) => void>();
/** Pane toolbars already listening for their keys. */
const toolbarKeyed = new WeakSet<HTMLElement>();

export class DatabaseBody extends Component implements BodyContext {
	base: Base | null = null;
	private readError: string | null = null;
	viewIndex = 0;
	readonly collapsed = new Set<string>();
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
	/** The Filter button's rows, and the filters being edited (filter-editor.ts). */
	readonly filters = new FilterEditor(this);
	/** Editing the cells, and undo (cell-editor.ts). */
	readonly cells = new CellEditor(this);
	private readonly redraw = debounce(() => { if (this.editing) this.redraw(); else this.render(); }, 150, true);
	/** The filters' row shown with none in it yet (the Filter button pressed). */
	filtersOpen = false;
	/** The sorts' rows shown (the Sort button pressed). */
	sortsOpen = false;
	/** The keys of the toolbar drawn last, on a pane's header line. */
	barKeys: ((e: KeyboardEvent) => void) | null = null;

	constructor(readonly app: App, readonly contentEl: HTMLElement, readonly source: BaseSource, readonly opts: BodyOptions = {}) {
		super();
		contentEl.addClass('database-view');
		if (opts.embedded) contentEl.addClass('is-embedded');
	}

	/** The elements this database is drawn in: its body, and a pane's toolbar. */
	private parts(): HTMLElement[] {
		return this.opts.toolbar ? [this.contentEl, this.opts.toolbar] : [this.contentEl];
	}

	/** Whether a node is part of this database: its body, or its toolbar on a pane's header line. */
	owns(node: Node | null): boolean {
		return !!node && (this.contentEl.contains(node) || !!this.opts.toolbar?.contains(node));
	}

	/** An element of this database (the body first, then the toolbar), by selector. */
	find(selector: string): HTMLElement | null {
		return this.contentEl.querySelector<HTMLElement>(selector) ?? this.opts.toolbar?.querySelector<HTMLElement>(selector) ?? null;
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
			if ((own && this.owns(own)) || t.closest('.menu, .suggestion-container, .modal-container, .modal-bg')) return;
			this.closePopovers(false);
		}, true);
		// The keyboard gone elsewhere (Tab out, ↑ to the text) folds an open Filter or Sort drop-down, as a press outside
		// does. Looked at once focus has landed: drawing again moves it within the drop-down, and a menu, or
		// another window taking the focus, leaves it open.
		for (const where of this.parts()) this.registerDomEvent(where, 'focusout', () => {
			if (!this.filtersOpen && !this.sortsOpen) return;
			window.setTimeout(() => {
				if (!this.filtersOpen && !this.sortsOpen) return;
				const at = document.activeElement as HTMLElement | null;
				if (!at || at === document.body || at.closest('.menu, .suggestion-container, .modal-container')) return;
				if (this.owns(at) && at.closest('.database-popover, [data-focus-key="filter"], [data-focus-key="sort"]')) return;
				this.closePopovers(false);
			}, 0);
		});
		this.registerEvent(cache.on('changed', () => this.redraw()));
		this.registerEvent(cache.on('deleted', () => this.redraw()));
		this.registerEvent(this.app.vault.on('rename', () => this.redraw()));
		// ⌘N (New note) with the focus in the database: a note for it, as New in the toolbar.
		for (const where of this.parts()) this.registerDomEvent(where, 'reedlight-new-note' as keyof HTMLElementEventMap, (e) => {
			if (!this.base) return;
			e.preventDefault();
			this.newNote(this.shownColumns);
		});
		for (const where of this.parts()) this.registerDomEvent(where, 'keydown', (e) => {
			if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !(e.target as HTMLElement).closest('input')) {
				e.preventDefault();
				e.stopPropagation();
				void this.cells.undoLast();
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

	get view(): ViewSpec { return this.base!.views[this.viewIndex]!; }

	/** Change the current view and save the file. */
	async change(next: ViewSpec): Promise<void> {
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

	render(): void {
		const el = this.contentEl;
		// Keep the place: the focused control (by its role in the table) and the scroll.
		const scroller = el.querySelector('.database-scroll');
		const top = scroller?.scrollTop ?? 0;
		const left = scroller?.scrollLeft ?? 0;
		const active = document.activeElement as HTMLElement | null;
		const focusKey = this.focusNext ?? (active && this.owns(active) ? active.closest<HTMLElement>('[data-focus-key]')?.dataset.focusKey : undefined);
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
			const empty = scroll.createDiv({ cls: 'database-empty empty-state-container' });
			empty.createDiv({ cls: 'empty-state-text', text: filterList(this.view).length ? 'No notes match these filters.' : 'No notes yet.' });
			if (filterList(this.view).length) {
				const b = empty.createEl('button', { text: 'Clear filters', attr: { type: 'button', 'data-focus-key': 'clear-filters' } });
				b.addEventListener('click', () => this.filters.clearFilters());
			}
		} else if (layoutOf(this.view) === 'kanban') board(this, scroll, result);
		else table(this, scroll, result);
		// A cell scrolled into view stops clear of the names, which stay put at the left.
		const names = scroll.querySelector<HTMLElement>('th[data-col="file.name"]');
		if (names) scroll.style.scrollPaddingLeft = `${names.getBoundingClientRect().width + (parseFloat(getComputedStyle(scroll).paddingLeft) || 0)}px`;
		scroll.scrollTop = top;
		scroll.scrollLeft = left;
		if (focusKey) {
			const back = this.find(`[data-focus-key="${CSS.escape(focusKey)}"]`);
			back?.focus();
			if (caret && back instanceof HTMLInputElement) { try { back.setSelectionRange(caret[0], caret[1]); } catch { /* not a text field */ } }
		}
	}

	private button(parent: HTMLElement, label: string, icon: string, tip: string, key: string, run: (b: HTMLElement) => void): HTMLElement {
		const b = parent.createEl('button', { cls: `toolbar-button database-tool${label ? '' : ' is-icon-only'}`, attr: { type: 'button', 'data-focus-key': key } });
		setIcon(b.createSpan({ cls: 'toolbar-button-icon database-tool-icon' }), icon);
		if (label) b.createSpan({ cls: 'toolbar-button-label database-tool-label', text: label });
		setTooltip(b, tip);
		b.addEventListener('click', () => run(b));
		return b;
	}

	private toolbar(el: HTMLElement, result: Result): void {
		// A pane's toolbar is on the line under its tab (drawn again here each time); in a note, the block's first row.
		const host = this.opts.toolbar;
		host?.empty();
		const bar = host ?? el.createDiv({ cls: 'view-toolbar', attr: { role: 'toolbar', 'aria-label': 'Database' } });
		bar.addClass('database-toolbar');
		const views = this.base!.views;
		if (views.length > 1) {
			const seg = new Segments(bar, {
				label: 'Database view', cls: 'database-views', value: String(this.viewIndex),
				options: views.map((v, i) => ({ value: String(i), label: v.name })),
				onChange: (v) => this.showView(Number(v)),
			});
			seg.el.querySelectorAll<HTMLElement>('.segment').forEach((b) => { b.dataset.focusKey = `view-${b.dataset.value}`; });
			// In a narrow pane the views give way to one button with the view's name, which lists the views.
			const pick = bar.createEl('button', { cls: 'toolbar-button database-view-picker', attr: { type: 'button', 'aria-label': `View: ${views[this.viewIndex]?.name ?? ''}`, 'aria-haspopup': 'menu', 'data-focus-key': 'view-picker' } });
			pick.createSpan({ cls: 'database-view-picker-name', text: views[this.viewIndex]?.name ?? '' });
			setIcon(pick.createSpan({ cls: 'toolbar-button-icon database-tool-icon' }), 'chevron-down');
			pick.addEventListener('click', () => {
				const menu = new Menu();
				views.forEach((v, i) => menu.addItem((it) => it.setTitle(v.name).setChecked(i === this.viewIndex).onClick(() => this.showView(i))));
				show(this, menu, pick);
			});
		}
		const filters = filterList(this.view);
		const f = this.button(bar, 'Filter', 'filter', 'Show only some notes: by a property, a folder, a tag or a link', 'filter', () => this.filters.toggleFilters());
		f.setAttribute('aria-expanded', String(this.filtersOpen));
		// How many filters: a badge, which stays when a narrow pane shows the buttons as icons.
		if (filters.length) { f.addClass('is-on'); f.createSpan({ cls: 'database-tool-badge', text: String(filters.length) }); }
		const by = this.view.groupBy?.property;
		const g = this.button(bar, by ? `Group · ${propertyName(this.base!, by)}` : 'Group', 'rows-3', by ? `Grouped by ${propertyName(this.base!, by)}: change or stop grouping` : 'Group the notes by a property’s value, or by folder', 'group', (b) => groupMenu(this, b));
		g.toggleClass('is-on', !!by);
		const sorts = this.view.sort ?? [];
		const first = sorts[0];
		const s = this.button(bar, first ? `Sort · ${propertyName(this.base!, first.property)}` : 'Sort', 'arrow-up-down',
			sorts.length ? `Sorted by ${sorts.map((x) => propertyName(this.base!, x.property)).join(', then ')}: change the order` : 'Sort the notes by a property, then by others', 'sort', () => toggleSorts(this));
		s.toggleClass('is-on', sorts.length > 0);
		s.setAttribute('aria-expanded', String(this.sortsOpen));
		if (sorts.length > 1) s.createSpan({ cls: 'database-tool-badge', text: String(sorts.length) });
		const board = layoutOf(this.view) === 'kanban';
		this.button(bar, board ? 'Fields' : 'Columns', 'columns-3', board ? 'Choose the properties shown on the cards' : 'Choose the properties shown as columns', 'columns', (b) => columnMenu(this, b, result.columns));
		this.button(bar, board ? 'Kanban' : 'Table', board ? 'square-kanban' : 'table-2', 'Show the notes as a table or as cards on a kanban board; lines in a cell; how many notes', 'layout', (b) => layoutMenu(this, b, result.columns));
		// With a limit below the number found: "10 of 42".
		const limited = typeof this.view.limit === 'number' && this.view.limit > 0 && this.view.limit < result.total ? this.view.limit : null;
		const shown = `${limited === null ? '' : `${limited.toLocaleString()} of `}${result.total === 1 ? '1 note' : `${result.total.toLocaleString()} notes`}`;
		// The number, then its word: kept in a narrow pane too, where a bare number beside icons says nothing.
		const count = bar.createDiv({ cls: 'toolbar-text database-count', attr: { 'aria-live': 'polite', 'aria-label': shown } });
		count.createSpan({ text: limited === null ? result.total.toLocaleString() : `${limited.toLocaleString()} of ${result.total.toLocaleString()}` });
		count.createSpan({ cls: 'database-count-word', text: result.total === 1 ? ' note' : ' notes' });
		this.button(bar, 'New', 'plus', 'Add a note to this database: name it, then fill in its properties here', 'new-note', () => this.newNote(result.columns));
		if (this.opts.open) this.button(bar, '', 'external-link', `Open ${this.source.name} in a pane`, 'open', () => this.opts.open!());
		this.toolbarKeys(bar);
		this.filters.filterEditor(el);
		sortEditor(this, el);
		this.placePopovers();
	}

	/** Show the base's view `i`, with all its groups open. */
	showView(i: number): void {
		// Chosen from the keyboard: it stays on the views, on the one now shown.
		if ((document.activeElement as HTMLElement | null)?.closest('.database-views')) this.focusNext = `view-${i}`;
		this.viewIndex = i;
		this.collapsed.clear();
		this.render();
	}

	/** Close the Filter or Sort drop-down, and give the keyboard back to its button. */
	closePopovers(focus = true): void {
		const was = this.filtersOpen ? 'filter' : this.sortsOpen ? 'sort' : null;
		if (!was) return;
		this.filtersOpen = false;
		this.sortsOpen = false;
		this.render();
		if (focus) this.find(`[data-focus-key="${was}"]`)?.focus();
	}

	/**
	 * A drop-down under the button `key` (filter, sort). Escape closes it. Its rows are a grid: ← → move between a
	 * row's fields (from a text field's ends), ↑ ↓ between rows (a number, a date or a field's suggestions keep
	 * them), ↑ from the first row goes back to its button and ↓ from the foot folds it and goes on into the notes.
	 * Enter or Space opens a choice's list.
	 */
	popover(el: HTMLElement, key: string, cls: string, label: string): HTMLElement {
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
				// The app's own list (a touch screen keeps the system's picker, as every drop-down does there).
				if (document.body.hasClass('is-touch')) { try { t.showPicker(); } catch { /* not offered here */ } } else openSelectMenu(t);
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
				if (e.key === 'ArrowUp') { this.find(`[data-focus-key="${key}"]`)?.focus(); return; }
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
			const b = this.find(`[data-focus-key="${pop.dataset.for}"]`);
			if (!b) continue;
			const r = b.getBoundingClientRect();
			pop.style.top = `${r.bottom - host.top + this.contentEl.scrollTop + 4}px`;
			pop.style.left = `${Math.max(8, Math.min(r.left - host.left, host.width - pop.offsetWidth - 8))}px`;
		}
	}

	/**
	 * Keys in the toolbar: ← → between its buttons, ↓ into the table (the cell last used) or the board, when no
	 * drop-down of the toolbar is open.
	 */
	private toolbarKeys(bar: HTMLElement): void {
		// In a note, the button that shows the block's (or the embed's) text is the toolbar's last stop.
		const edit = this.opts.embedded ? this.contentEl.closest('.cm-code-block-widget, .cm-media-embed')?.querySelector<HTMLElement>(':scope > .cm-embed-edit') ?? null : null;
		const keys = (e: KeyboardEvent) => {
			// The views' own arrows (Segments) choose a view; Tab and the other arrows reach the chosen one only.
			if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
			const at = e.target as HTMLElement;
			const buttons = [...bar.querySelectorAll<HTMLElement>('button'), ...(edit ? [edit] : [])].filter((b) => b.offsetParent !== null && b.tabIndex >= 0);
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
		// A pane's toolbar outlives each drawing: one listener, calling the keys of the toolbar drawn last.
		if (this.opts.toolbar) {
			this.barKeys = keys;
			if (!toolbarKeyed.has(bar)) { toolbarKeyed.add(bar); bar.addEventListener('keydown', (e) => this.barKeys?.(e)); }
		} else bar.addEventListener('keydown', keys);
		// The button outlives this drawing of the toolbar: its keys follow the toolbar drawn last.
		if (edit) {
			if (!editKeys.has(edit)) edit.addEventListener('keydown', (e) => editKeys.get(edit)?.(e));
			editKeys.set(edit, keys);
		}
	}

	/** Into the notes from above: the table's cell last used (else its first), or the board's card. False if there are none. */
	focusContent(): boolean {
		const el = this.contentEl;
		const cell = (this.activeKey && el.querySelector<HTMLElement>(`.database-table [data-focus-key="${CSS.escape(this.activeKey)}"]`)) || el.querySelector<HTMLElement>('.database-table tbody td');
		if (cell) { focusCell(this, cell); return true; }
		const other = el.querySelector<HTMLElement>('.database-card[tabindex="0"]') ?? el.querySelector<HTMLElement>('.database-card') ?? el.querySelector<HTMLElement>('.database-group-toggle');
		other?.focus();
		return !!other;
	}

	/** Into the notes from below (the note's text after a database in it): the last row, or the board's card. */
	private focusLast(): boolean {
		const rows = [...this.contentEl.querySelectorAll<HTMLElement>('.database-table tbody tr')];
		const last = rows[rows.length - 1];
		if (last?.classList.contains('database-group')) { last.querySelector<HTMLElement>('.database-group-toggle')?.focus(); return true; }
		if (last) { focusCell(this, last.querySelector<HTMLElement>('td')); return true; }
		return this.focusContent() || this.focusToolbar();
	}

	/** Up out of the notes, to the toolbar's first button. */
	focusToolbar(): boolean {
		const bar = this.opts.toolbar ?? this.contentEl.querySelector<HTMLElement>('.database-toolbar');
		const b = [...bar?.querySelectorAll<HTMLElement>('button') ?? []].find((x) => x.offsetParent !== null && x.tabIndex >= 0);
		b?.focus();
		return !!b;
	}

	/** Out of a database in a note, into its text above or below (`reedlight-leave`); false where there is none (a pane). */
	leave(down: boolean): boolean {
		if (!this.opts.embedded) return false;
		return !this.contentEl.dispatchEvent(new CustomEvent('reedlight-leave', { bubbles: true, cancelable: true, detail: { down } }));
	}

	/**
	 * The New button: the New note box, for a note in the folder the filters name (else the database's own), starting
	 * with the properties the filters ask for and an empty one for each column shown, left closed. Its row is then
	 * found in the table and its first empty property opened, to fill in here.
	 */
	newNote(columns: string[]): void {
		const base = this.base!;
		const kind = (p: string) => this.filters.filterKind(p);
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
		const empty = cells.find((td) => isEmpty(this.cells.current(file.path, propertyId(td.dataset.col!).slice(5))));
		const td = empty ?? cells[0] ?? row.querySelector<HTMLElement>('td');
		if (!td) return;
		focusCell(this, td);
		if (empty) this.cells.edit(td);
	}

	/** The cell Tab returns to, kept across redraws. */
	activeKey: string | null = null;
	/** The control to focus once the view is drawn again, when it is not the one focused now (a card moved by keys). */
	focusNext: string | null = null;
	/** The columns drawn last, for ⌘N's New. */
	private shownColumns: string[] = [];

	// ---------------------------------------------------------------------------------------------
	// Editing a value

	/** A field open in a cell: redraws wait until it closes, so what is typed is not lost. */
	editing = false;

	groupLabel(v: unknown): string {
		const s = text(v);
		return /^\d{4}-\d{2}-\d{2}$/.test(s) ? formatPropertyDate(s) : linkText(s);
	}

	/** The kind of value a column holds: as chosen for the property (Properties), else as the value looks. */
	kindOf(pid: string, v: unknown): PropertyType {
		if (pid.startsWith('note.')) {
			const chosen = this.app.metadataCache.getPropertyKind(pid.slice(5));
			if (chosen && (chosen !== 'list' || Array.isArray(v))) return chosen;
		}
		return propertyType(v);
	}

	async openNote(path: string, newTab: boolean): Promise<void> {
		const f = this.app.vault.getFileByPath(path);
		if (f) await this.app.workspace.getLeaf(newTab ? 'tab' : false).openFile(f);
	}

	// ---------------------------------------------------------------------------------------------
	// Menus

	/** Add a filter to the view (filter-editor.ts); the database's tab and the smoke checks call it. */
	async addFilter(f: string): Promise<void> {
		await this.filters.addFilter(f);
	}

	/** The trove's properties, most used first, each with its kind. */
	properties(): { key: string; type: PropertyType; count: number }[] {
		return this.app.metadataCache.getPropertyKeys();
	}

	// ---------------------------------------------------------------------------------------------
	// Layout: a table, or a kanban board

	/** A card moved from one column to another: the note's property takes the new column's value (undo with Mod+Z). */
	async moveCard(path: string, key: string, from: Group, to: Group): Promise<void> {
		const current = this.cells.current(path, key);
		const list = this.cells.editKind(path, key, current) === 'list';
		await this.cells.write(path, key, movedValue(current, from.key, to.key, list));
	}
}

/** Say why a database was not saved, rather than lose the change quietly. */
export function saveFailed(e: unknown): void {
	new Notice(`The database could not be saved: ${(e as Error).message}`);
}
