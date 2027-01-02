/**
 * A database, in a tab (file-view.ts) or embedded in a note: its notes in a table, filtered, sorted and grouped as
 * its `.base` file says. The toolbar and the column headings change the view and save it to the file; the notes
 * themselves are read from the metadata cache, so the table follows them as they change.
 */
import {
	type App, Component, type DataView, type DataViewSource, Menu, type TFolder, Notice, PROPERTY_TYPES, type PropertyType, type TAbstractFile, type TFile, debounce, formatPropertyDate, parseYaml, propertyType, setIcon, setTooltip, stringifyYaml,
} from '@ragstone/api';
import {
	type Base, type ViewSpec, type Group, linesOf, layoutOf, movedValue, propertyId,
	readBase, run,
} from './base';
import { type Row, isEmpty, rowId, text } from './expr';
import { filterList, newNoteDefaults, parseCondition, requiredFilters } from './filters';
import { NoteRows } from './rows';
import { MAX_ROWS, focusCell, linkText, table } from './table';
import type { BodyContext, OpenPopover, PropertyKind } from './body-context';
import { CellEditor } from './cell-editor';
import { FilterEditor } from './filter-editor';
import { closePopovers } from './popover';
import { toolbar } from './toolbar';
import { board } from './board';
import { SaveGuard } from './save-guard';
import { DEFAULT_SETTINGS, type DatabaseSettings, EMBED_DEFAULT_OPTIONS, EMBED_STEP_OPTIONS, type EmbedPage, embedPage, nextEmbedShown } from './settings';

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
	/** Shown inside a note (an embed or a block): a compact frame, paginated with Show more instead of vertical scrolling. */
	embedded?: boolean;
	/** Settings for embedded pagination (default rows shown and Show more step). */
	embedSettings?: () => DatabaseSettings;
	/** Save updated embedded pagination settings. */
	setEmbedSettings?: (patch: Partial<DatabaseSettings>) => Promise<void>;
	/** Subscribe to embedded pagination setting changes; returns an unsubscribe callback. */
	onEmbedSettingsChange?: (cb: () => void) => () => void;
	/** The view to show first, by name ("Cases" from ![[Cases.base#Cases]]). */
	viewName?: string;
	/** Open the database in a pane (an embed's Open button). */
	open?: () => void;
	/** Where to draw the toolbar: a pane's toolbar on the line under its tab. Without one, it is the block's first row. */
	toolbar?: HTMLElement;
	/** The rows to show, when they are not the trove's notes. */
	rows?: DataViewSource;
	/** Told the view's name when another is chosen. */
	onViewChange?: (name: string) => void;
}

/**
 * A database drawn into an element: the toolbar, the table, its menus and editing. The pane view, an embed and a
 * ```base block each host one, with the source it reads its settings from and saves them to.
 */
export class DatabaseBody extends Component implements BodyContext, DataView {
	readonly rows: DataViewSource;
	base: Base | null = null;
	private readError: string | null = null;
	/** Settles once it has been read and drawn, so what opens it can then give it the keyboard. */
	drawn: Promise<void> = Promise.resolve();
	viewIndex = 0;
	readonly collapsed = new Set<string>();
	/** Its own saves, told from changes made elsewhere (save-guard.ts). */
	private readonly saveGuard = new SaveGuard();
	/** The Filter button's rows, and the filters being edited (filter-editor.ts). */
	readonly filters = new FilterEditor(this);
	/** Editing the cells, and undo (cell-editor.ts). */
	readonly cells = new CellEditor(this);
	/** The row being ticked from the keyboard, as it was: it stays in the view, and in its place in a table, for more presses. */
	private held: Row | null = null;
	private readonly redraw = debounce(() => { if (this.editing) this.redraw(); else this.render(); }, 150, true);
	/** The drop-down shown under the toolbar: the filters' (the Filter button pressed, even with none yet) or the sorts'. */
	popover: OpenPopover = null;
	/** The keys of the toolbar drawn last, on a pane's header line. */
	barKeys: ((e: KeyboardEvent) => void) | null = null;
	/** Expanded row count for an embedded database (null: use the default setting). */
	private embedShown: number | null = null;
	private lastEmbedDefault = DEFAULT_SETTINGS.embedDefaultRows;

	constructor(readonly app: App, readonly contentEl: HTMLElement, readonly source: BaseSource, readonly opts: BodyOptions = {}) {
		super();
		this.rows = opts.rows ?? new NoteRows(app);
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
		if (this.opts.embedded) this.registerDomEvent(this.contentEl, 'ragstone-enter' as keyof HTMLElementEventMap, (e) => {
			const above = (e as CustomEvent<{ from?: string }>).detail?.from !== 'below';
			if (above ? this.focusToolbar() : this.focusLast()) e.preventDefault();
		});
		// A press outside an open Filter or Sort drop-down (and outside the menus and lists it opens) closes it.
		this.registerDomEvent(document, 'mousedown', (e) => {
			if (!this.popover) return;
			const t = e.target as HTMLElement | null;
			if (!t?.closest) return;
			const own = t.closest('.database-popover, [data-focus-key="filter"], [data-focus-key="sort"]');
			if ((own && this.owns(own)) || t.closest('.menu, .suggestion-container, .modal-container, .modal-bg')) return;
			closePopovers(this, false);
		}, true);
		// The keyboard gone elsewhere (Tab out, ↑ to the text) folds an open Filter or Sort drop-down, as a press outside
		// does. Looked at once focus has landed: drawing again moves it within the drop-down, and a menu, or
		// another window taking the focus, leaves it open.
		for (const where of this.parts()) this.registerDomEvent(where, 'focusout', () => {
			if (!this.popover) return;
			window.setTimeout(() => {
				if (!this.popover) return;
				const at = document.activeElement as HTMLElement | null;
				if (!at || at === document.body || at.closest('.menu, .suggestion-container, .modal-container')) return;
				if (this.owns(at) && at.closest('.database-popover, [data-focus-key="filter"], [data-focus-key="sort"]')) return;
				closePopovers(this, false);
			}, 0);
		});
		if (this.rows.onChange) {
			// The source has gathered its changes already: drawn at once, unless a field is open.
			this.register(this.rows.onChange(() => { if (this.editing) this.redraw(); else if (this.base) this.render(); }));
		} else {
			this.registerEvent(cache.on('changed', () => this.redraw()));
			this.registerEvent(cache.on('deleted', () => this.redraw()));
			this.registerEvent(this.app.vault.on('rename', () => this.redraw()));
		}
		// ⌘N (New note) with the focus in the database: a note for it, as New in the toolbar.
		for (const where of this.parts()) this.registerDomEvent(where, 'ragstone-new-note' as keyof HTMLElementEventMap, (e) => {
			if (!this.base) return;
			e.preventDefault();
			this.newNote(this.shownColumns);
		});
		// The keyboard gone from a row held in place: the row goes where it belongs.
		for (const where of this.parts()) for (const what of ['focusout', 'keydown'] as const) this.registerDomEvent(where, what, () => { if (this.held) window.setTimeout(() => this.afterHeld(), 0); });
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
		if (this.opts.embedded) {
			this.lastEmbedDefault = this.embedSettings().embedDefaultRows;
			if (this.opts.onEmbedSettingsChange) {
				this.register(this.opts.onEmbedSettingsChange(() => {
					const nextDefault = this.embedSettings().embedDefaultRows;
					if (nextDefault !== this.lastEmbedDefault) {
						this.lastEmbedDefault = nextDefault;
						this.embedShown = null;
					}
					if (this.base && !this.editing) this.render();
				}));
			}
		}
		this.drawn = this.reload(true).catch((e) => console.error('The database could not be drawn', e));
	}

	override onunload(): void {
		this.contentEl.empty();
	}

	private async reload(first = false): Promise<void> {
		const before = this.saveGuard.beforeRead();
		let data: string;
		try { data = await this.source.read(); } catch (e) { data = ''; this.readError = (e as Error).message; }
		// Taken away while it was read.
		if (!this.loaded) return;
		if (!first && this.saveGuard.isOwn(data, before)) return;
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
		this.saveGuard.remember(yaml);
		this.render();
		await this.saveGuard.save(() => this.source.write(yaml), saveFailed);
	}

	hold(id: string): void {
		if (this.held && rowId(this.held) === id) return;
		this.held = this.keyboardRow() === id ? this.rows.rows().find((r) => rowId(r) === id) ?? null : null;
	}

	letGo(): void { this.held = null; }

	/** The row the keyboard is on. */
	private keyboardRow(): string | undefined {
		const at = document.activeElement;
		return at && this.contentEl.contains(at) ? at.closest<HTMLElement>('[data-row]')?.dataset.row : undefined;
	}

	/** Draw a held row where it belongs, once the keyboard is somewhere else (not nowhere, nor in a menu). */
	private afterHeld(): void {
		const at = document.activeElement;
		if (!this.held || !this.loaded || this.editing || !at || at === document.body || at.closest('.menu, .modal-container')) return;
		if (this.keyboardRow() === rowId(this.held)) return;
		this.held = null;
		this.render();
	}

	/** The rows to draw: a held one as it was in a table, so it keeps its place, and as it is on a board. */
	private rowsNow(): Row[] {
		const rows = this.rows.rows();
		const { held } = this;
		if (!held) return rows;
		if (!rows.some((r) => rowId(r) === rowId(held))) this.held = null;
		return layoutOf(this.view) === 'kanban' ? rows : rows.map((r) => (rowId(r) === rowId(held) ? { ...r, props: held.props } : r));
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
		// The row the keyboard is on and its place, for when that row moves to another group or leaves the view.
		const ROWS = '.database-table tr[data-row], .database-card';
		const row = active && el.contains(active) ? active.closest<HTMLElement>(ROWS) : null;
		const place = row ? [...el.querySelectorAll<HTMLElement>(ROWS)].indexOf(row) : -1;
		const column = active?.closest<HTMLElement>('td')?.dataset.col;
		const caret = active instanceof HTMLInputElement && el.contains(active) && /^(text|search)$/.test(active.type) ? [active.selectionStart, active.selectionEnd] as const : null;
		el.empty();
		if (!this.base) {
			const box = el.createDiv({ cls: 'database-problem' });
			box.createDiv({ text: 'This database cannot be read.' });
			if (this.readError) box.createDiv({ cls: 'database-problem-detail', text: this.readError });
			return;
		}
		const result = run(this.base, this.view, this.rowsNow(), (id) => (id.startsWith('note.') ? this.rows.values?.(id.slice(5)) : null), this.held ? rowId(this.held) : undefined);
		this.shownColumns = result.columns;
		const totalRows = result.groups.reduce((n, g) => n + g.rows.length, 0);
		const page = this.opts.embedded
			? embedPage(this.embedSettings(), this.embedShown, totalRows, MAX_ROWS)
			: { limit: MAX_ROWS, remaining: Math.max(0, totalRows - MAX_ROWS), canCollapse: false };
		const shownRows = Math.min(totalRows, page.limit);
		// More than one line in a cell: values wrap, cut short with … after that many lines (0: never).
		const lines = linesOf(this.view);
		el.toggleClass('has-lines', lines !== 1);
		el.toggleClass('has-all-lines', lines === 0);
		el.style.setProperty('--database-lines', String(lines || 1));
		toolbar(this, el, result, this.opts.embedded ? shownRows : undefined);
		if (result.error) el.createDiv({ cls: 'database-problem', text: `${result.error} Every ${this.rows.noun.one} is shown until it is fixed in the file.` });
		const scroll = el.createDiv({ cls: 'database-scroll' });
		if (result.total === 0) {
			const empty = scroll.createDiv({ cls: 'database-empty empty-state-container' });
			empty.createDiv({ cls: 'empty-state-text', text: filterList(this.view).length ? `No ${this.rows.noun.many} match these filters.` : `No ${this.rows.noun.many} yet.` });
			if (filterList(this.view).length) {
				const b = empty.createEl('button', { text: 'Clear filters', attr: { type: 'button', 'data-focus-key': 'clear-filters' } });
				b.addEventListener('click', () => this.filters.clearFilters());
			}
		} else if (layoutOf(this.view) === 'kanban') board(this, scroll, result, page.limit);
		else table(this, scroll, result, page.limit);
		if (this.opts.embedded && (page.remaining > 0 || page.canCollapse)) this.renderEmbedFooter(el, totalRows, page);
		// A cell scrolled into view stops clear of the sticky first column and heading row (when sticky).
		const first = scroll.querySelector<HTMLElement>('thead th');
		if (first) {
			const firstStyle = getComputedStyle(first);
			const r = first.getBoundingClientRect();
			const pad = getComputedStyle(scroll);
			if (firstStyle.position === 'sticky') {
				scroll.style.scrollPaddingLeft = `${Math.floor(r.width + (parseFloat(pad.paddingLeft) || 0))}px`;
				scroll.style.scrollPaddingTop = `${Math.ceil(r.height + (parseFloat(pad.paddingTop) || 0))}px`;
			}
		}
		scroll.scrollTop = top;
		scroll.scrollLeft = left;
		if (focusKey) {
			const back = this.find(`[data-focus-key="${CSS.escape(focusKey)}"]`);
			if (back) back.focus();
			else if (row) {
				// The same row where it is now, else the one that took its place.
				const all = [...el.querySelectorAll<HTMLElement>(ROWS)];
				const next = all.find((r) => r.dataset.row === row.dataset.row) ?? all[Math.min(place, all.length - 1)];
				if (next?.matches('tr')) focusCell(this, next.querySelector<HTMLElement>(`td[data-col="${CSS.escape(column ?? '')}"]`) ?? next.querySelector<HTMLElement>('td'));
				else if (next) next.focus();
				else this.focusToolbar();
			} else if (active?.matches('.database-group-toggle')) this.focus(); // its group went with its last row
			if (caret && back instanceof HTMLInputElement) { try { back.setSelectionRange(caret[0], caret[1]); } catch { /* not a text field */ } }
		}
	}

	/** Show the base's view `i`, with all its groups open. */
	showView(i: number): void {
		// Chosen from the keyboard: it stays on the views, on the one now shown.
		if ((document.activeElement as HTMLElement | null)?.closest('.database-views')) this.focusNext = `view-${i}`;
		this.viewIndex = i;
		this.embedShown = null;
		this.held = null;
		this.collapsed.clear();
		this.render();
		this.opts.onViewChange?.(this.view.name);
	}

	private embedSettings(): DatabaseSettings {
		return this.opts.embedSettings?.() ?? DEFAULT_SETTINGS;
	}

	private renderEmbedFooter(el: HTMLElement, totalRows: number, page: EmbedPage): void {
		const settings = this.embedSettings();
		const bar = el.createDiv({ cls: 'database-more-row', attr: { role: 'group', 'aria-label': 'More rows' } });
		const expandBy = (step: number) => {
			const before = page.limit;
			const next = nextEmbedShown(page.limit, step, totalRows, MAX_ROWS);
			const cap = Math.min(totalRows, MAX_ROWS);
			this.embedShown = next;
			this.focusNext = next < cap ? 'show-more' : null;
			this.render();
			if (next >= cap) {
				const allRows = [...this.contentEl.querySelectorAll<HTMLElement>('.database-table tbody tr[data-row], .database-card')];
				const revealed = allRows[before];
				if (revealed?.matches('tr')) focusCell(this, revealed.querySelector<HTMLElement>('td'));
				else revealed?.focus();
			}
		};
		if (page.remaining > 0) {
			const step = settings.embedShowMoreStep;
			const add = step > 0 && step < page.remaining ? step : page.remaining;
			const label = add === page.remaining
				? (page.remaining === 1 ? 'Show 1 more' : `Show all ${page.remaining.toLocaleString()} more`)
				: `Show ${add.toLocaleString()} more`;
			const moreBtn = bar.createEl('button', { cls: 'database-more-button', attr: { type: 'button', 'data-focus-key': 'show-more' } });
			setIcon(moreBtn.createSpan({ cls: 'database-more-icon' }), 'chevron-down');
			moreBtn.createSpan({ text: label });
			if (add < page.remaining) moreBtn.createSpan({ cls: 'database-more-meta', text: `${page.remaining.toLocaleString()} remaining` });
			moreBtn.addEventListener('click', () => expandBy(step));

			const optBtn = bar.createEl('button', {
				cls: 'database-more-options',
				attr: { type: 'button', 'aria-label': 'Options for how many more to show', 'aria-haspopup': 'menu', 'data-focus-key': 'show-more-options' },
			});
			setIcon(optBtn.createSpan({ cls: 'database-more-icon' }), 'sliders-horizontal');
			setTooltip(optBtn, 'Choose how many more to show or change default rows');
			optBtn.addEventListener('click', () => {
				const menu = new Menu();
				menu.addItem((i) => i.setTitle('Show now').setIsLabel(true));
				for (const n of [5, 10, 25, 50]) {
					if (n < page.remaining) menu.addItem((i) => i.setTitle(`Show ${n} more`).onClick(() => expandBy(n)));
				}
				menu.addItem((i) => i.setTitle(`Show all ${page.remaining.toLocaleString()} more`).onClick(() => expandBy(0)));
				if (this.opts.setEmbedSettings) {
					menu.addSeparator();
					menu.addItem((i) => i.setTitle('Default rows shown').setIsLabel(true));
					for (const n of EMBED_DEFAULT_OPTIONS) {
						menu.addItem((i) => i.setTitle(n === 0 ? 'All rows' : `${n} rows`).setChecked(settings.embedDefaultRows === n).onClick(() => {
							void this.opts.setEmbedSettings?.({ embedDefaultRows: n });
						}));
					}
					menu.addSeparator();
					menu.addItem((i) => i.setTitle('Show more adds').setIsLabel(true));
					for (const n of EMBED_STEP_OPTIONS) {
						menu.addItem((i) => i.setTitle(n === 0 ? 'All remaining' : `${n} more`).setChecked(settings.embedShowMoreStep === n).onClick(() => {
							void this.opts.setEmbedSettings?.({ embedShowMoreStep: n });
						}));
					}
				}
				const r = optBtn.getBoundingClientRect();
				menu.showAtPosition({ x: r.left, y: r.bottom + 4 });
			});
		}
		if (page.canCollapse) {
			const fewerBtn = bar.createEl('button', { cls: 'database-more-fewer', attr: { type: 'button', 'data-focus-key': 'show-fewer' } });
			setIcon(fewerBtn.createSpan({ cls: 'database-more-icon' }), 'chevron-up');
			fewerBtn.createSpan({ text: 'Show fewer' });
			fewerBtn.addEventListener('click', () => {
				this.embedShown = null;
				this.focusNext = 'show-more';
				this.render();
			});
		}
		bar.addEventListener('keydown', (e) => {
			if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
			const buttons = [...bar.querySelectorAll<HTMLElement>('button')];
			const i = buttons.indexOf(e.target as HTMLElement);
			if (i === -1) return;
			if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
				const next = buttons[i + (e.key === 'ArrowLeft' ? -1 : 1)];
				if (next) { e.preventDefault(); next.focus(); }
			} else if (e.key === 'ArrowUp') {
				e.preventDefault();
				this.focusLastRow();
			} else if (e.key === 'ArrowDown') {
				if (this.leave(true)) e.preventDefault();
			}
		});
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

	/** Into the notes from below (the note's text after a database in it): Show more if shown, else the last row or card. */
	private focusLast(): boolean {
		const more = this.contentEl.querySelector<HTMLElement>('.database-more-row button');
		if (more) { more.focus(); return true; }
		return this.focusLastRow();
	}

	private focusLastRow(): boolean {
		const rows = [...this.contentEl.querySelectorAll<HTMLElement>('.database-table tbody tr')];
		const last = rows[rows.length - 1];
		if (last?.classList.contains('database-group')) { last.querySelector<HTMLElement>('.database-group-toggle')?.focus(); return true; }
		if (last) { focusCell(this, last.querySelector<HTMLElement>('td')); return true; }
		const cards = [...this.contentEl.querySelectorAll<HTMLElement>('.database-card')];
		const lastCard = cards[cards.length - 1];
		if (lastCard) { lastCard.focus(); return true; }
		return this.focusContent() || this.focusToolbar();
	}

	/** The keyboard to the rows, else the toolbar (a tab shown, for another plugin's view). */
	focus(): void {
		if (!this.focusContent()) this.focusToolbar();
	}

	/** Up out of the notes, to the toolbar's first button. */
	focusToolbar(): boolean {
		const bar = this.opts.toolbar ?? this.contentEl.querySelector<HTMLElement>('.database-toolbar');
		const b = [...bar?.querySelectorAll<HTMLElement>('button') ?? []].find((x) => x.offsetParent !== null && x.tabIndex >= 0);
		b?.focus();
		return !!b;
	}

	/** Out of a database in a note, into its text above or below (`ragstone-leave`); false where there is none (a pane). */
	leave(down: boolean): boolean {
		if (!this.opts.embedded) return false;
		return !this.contentEl.dispatchEvent(new CustomEvent('ragstone-leave', { bubbles: true, cancelable: true, detail: { down } }));
	}

	/**
	 * The New button: the New note box, for a note in the folder the filters name (else the database's own), starting
	 * with the properties the filters ask for and an empty one for each column shown, left closed. Its row is then
	 * found in the table and its first empty property opened, to fill in here.
	 */
	newNote(columns: string[]): void {
		if (this.rows.add) { this.rows.add(); return; }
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
		const empty = cells.find((td) => isEmpty(this.rows.current(file.path, propertyId(td.dataset.col!).slice(5))));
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
	// What the parts call back for: a group's label, a value's kind, opening a note, a filter added, the
	// trove's properties and a card moved on the board

	/** A field open in a cell: redraws wait until it closes, so what is typed is not lost. */
	editing = false;

	groupLabel(v: unknown): string {
		const s = text(v);
		return /^\d{4}-\d{2}-\d{2}$/.test(s) ? formatPropertyDate(s) : linkText(s);
	}

	/** The kind of value a column holds: as chosen for the property (Properties), else as the value looks. */
	kindOf(pid: string, v: unknown): PropertyType {
		if (pid.startsWith('note.')) {
			const chosen = this.rows.kind(pid.slice(5));
			if (chosen && (chosen !== 'list' || Array.isArray(v))) return chosen;
		}
		return propertyType(v);
	}

	openNote(id: string, newTab: boolean): Promise<void> { return this.rows.open(id, newTab); }

	/** Add a filter to the view (filter-editor.ts); the database's tab and the smoke checks call it. */
	async addFilter(f: string): Promise<void> {
		await this.filters.addFilter(f);
	}

	/** The trove's properties, most used first, each with its kind. */
	properties(): { key: string; type: PropertyType; count: number }[] {
		return this.rows.properties();
	}

	/** The trove's properties in sections by kind ("Text", "List" …), leaving out kinds no note has: what each property list offers. */
	propertiesByKind(): PropertyKind[] {
		const props = this.properties();
		return PROPERTY_TYPES.map((kind) => ({ ...kind, keys: props.filter((p) => p.type === kind.type).map((p) => p.key) })).filter((k) => k.keys.length);
	}

	/** A card moved from one column to another: the note's property takes the new column's value (undo with Mod+Z). */
	async moveCard(id: string, key: string, from: Group, to: Group): Promise<void> {
		const current = this.rows.current(id, key);
		const list = this.cells.editKind(id, key, current) === 'list';
		await this.cells.write(id, key, movedValue(current, from.key, to.key, list));
	}
}

/** Say why a database was not saved, rather than lose the change quietly. */
export function saveFailed(e: unknown): void {
	new Notice(`The database could not be saved: ${(e as Error).message}`);
}
