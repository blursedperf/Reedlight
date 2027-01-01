/** A database's toolbar: its views, Filter, Sort, Group, Columns, Layout, the count and New, and the keys along it. */
import { Menu, Segments, setIcon, setTooltip } from '@ragstone/api';
import { type Result, layoutOf, propertyName } from './base';
import type { BodyContext } from './body-context';
import { filterList } from './filters';
import { columnMenu, groupMenu, layoutMenu, show } from './menus';
import { placePopovers } from './popover';
import { sortEditor, toggleSorts } from './sort-editor';

/** The keys of the toolbar last drawn beside an embed's show-its-text button. */
const editKeys = new WeakMap<HTMLElement, (e: KeyboardEvent) => void>();
/** Pane toolbars already listening for their keys. */
const toolbarKeyed = new WeakSet<HTMLElement>();

function button(_ctx: BodyContext, parent: HTMLElement, label: string, icon: string, tip: string, key: string, run: (b: HTMLElement) => void): HTMLElement {
	const b = parent.createEl('button', { cls: `toolbar-button database-tool${label ? '' : ' is-icon-only'}`, attr: { type: 'button', 'data-focus-key': key } });
	setIcon(b.createSpan({ cls: 'toolbar-button-icon database-tool-icon' }), icon);
	if (label) b.createSpan({ cls: 'toolbar-button-label database-tool-label', text: label });
	setTooltip(b, tip);
	b.addEventListener('click', () => run(b));
	return b;
}

export function toolbar(ctx: BodyContext, el: HTMLElement, result: Result, shownCount?: number): void {
	// A pane's toolbar is on the line under its tab (drawn again here each time); in a note, the block's first row.
	const host = ctx.opts.toolbar;
	host?.empty();
	const bar = host ?? el.createDiv({ cls: 'view-toolbar', attr: { role: 'toolbar', 'aria-label': 'Database' } });
	bar.addClass('database-toolbar');
	const views = ctx.base!.views;
	if (views.length > 1) {
		const seg = new Segments(bar, {
			label: 'Database view', cls: 'database-views', value: String(ctx.viewIndex),
			options: views.map((v, i) => ({ value: String(i), label: v.name })),
			onChange: (v) => ctx.showView(Number(v)),
		});
		seg.el.querySelectorAll<HTMLElement>('.segment').forEach((b) => { b.dataset.focusKey = `view-${b.dataset.value}`; });
		// In a narrow pane the views give way to one button with the view's name, which lists the views.
		const pick = bar.createEl('button', { cls: 'toolbar-button database-view-picker', attr: { type: 'button', 'aria-label': `View: ${views[ctx.viewIndex]?.name ?? ''}`, 'aria-haspopup': 'menu', 'data-focus-key': 'view-picker' } });
		pick.createSpan({ cls: 'database-view-picker-name', text: views[ctx.viewIndex]?.name ?? '' });
		setIcon(pick.createSpan({ cls: 'toolbar-button-icon database-tool-icon' }), 'chevron-down');
		pick.addEventListener('click', () => {
			const menu = new Menu();
			views.forEach((v, i) => menu.addItem((it) => it.setTitle(v.name).setChecked(i === ctx.viewIndex).onClick(() => ctx.showView(i))));
			show(ctx, menu, pick);
		});
	}
	const { one, many } = ctx.rows.noun;
	const notes = !ctx.rows.add;
	const filters = filterList(ctx.view);
	const f = button(ctx, bar, 'Filter', 'filter', notes ? 'Show only some notes: by a property, a folder, a tag or a link' : `Show only some ${many}: by a property or a folder`, 'filter', () => ctx.filters.toggleFilters());
	f.setAttribute('aria-expanded', String(ctx.popover === 'filter'));
	// How many filters: a badge, which stays when a narrow pane shows the buttons as icons.
	if (filters.length) { f.addClass('is-on'); f.createSpan({ cls: 'database-tool-badge', text: String(filters.length) }); }
	const by = ctx.view.groupBy?.property;
	const g = button(ctx, bar, by ? `Group · ${propertyName(ctx.base!, by)}` : 'Group', 'rows-3', by ? `Grouped by ${propertyName(ctx.base!, by)}: change or stop grouping` : `Group the ${many} by a property’s value, or by folder`, 'group', (b) => groupMenu(ctx, b));
	g.toggleClass('is-on', !!by);
	const sorts = ctx.view.sort ?? [];
	const first = sorts[0];
	const s = button(ctx, bar, first ? `Sort · ${propertyName(ctx.base!, first.property)}` : 'Sort', 'arrow-up-down',
		sorts.length ? `Sorted by ${sorts.map((x) => propertyName(ctx.base!, x.property)).join(', then ')}: change the order` : `Sort the ${many} by a property, then by others`, 'sort', () => toggleSorts(ctx));
	s.toggleClass('is-on', sorts.length > 0);
	s.setAttribute('aria-expanded', String(ctx.popover === 'sort'));
	if (sorts.length > 1) s.createSpan({ cls: 'database-tool-badge', text: String(sorts.length) });
	const board = layoutOf(ctx.view) === 'kanban';
	button(ctx, bar, board ? 'Fields' : 'Columns', 'columns-3', board ? 'Choose the properties shown on the cards' : 'Choose the properties shown as columns', 'columns', (b) => columnMenu(ctx, b, result.columns));
	button(ctx, bar, board ? 'Kanban' : 'Table', board ? 'square-kanban' : 'table-2', `Show the ${many} as a table or as cards on a kanban board; lines in a cell; how many ${many}`, 'layout', (b) => layoutMenu(ctx, b, result.columns));
	// With a limit or embed cap below the number found: "10 of 42".
	const viewLimit = typeof ctx.view.limit === 'number' && ctx.view.limit > 0 && ctx.view.limit < result.total ? ctx.view.limit : null;
	const embedLimit = typeof shownCount === 'number' && shownCount < result.total ? shownCount : null;
	const limited = viewLimit !== null && embedLimit !== null ? Math.min(viewLimit, embedLimit) : embedLimit ?? viewLimit;
	const shown = `${limited === null ? '' : `${limited.toLocaleString()} of `}${result.total === 1 ? `1 ${one}` : `${result.total.toLocaleString()} ${many}`}`;
	// The number, then its word: kept in a narrow pane too, where a bare number beside icons says nothing.
	const count = bar.createDiv({ cls: 'toolbar-text database-count', attr: { 'aria-live': 'polite', 'aria-label': shown } });
	count.createSpan({ text: limited === null ? result.total.toLocaleString() : `${limited.toLocaleString()} of ${result.total.toLocaleString()}` });
	count.createSpan({ cls: 'database-count-word', text: result.total === 1 ? ` ${one}` : ` ${many}` });
	button(ctx, bar, 'New', 'plus', notes ? 'Add a note to this database: name it, then fill in its properties here' : `Add a ${one}`, 'new-note', () => ctx.newNote(result.columns));
	if (ctx.opts.open) button(ctx, bar, '', 'external-link', `Open ${ctx.source.name} in a pane`, 'open', () => ctx.opts.open!());
	toolbarKeys(ctx, bar);
	ctx.filters.filterEditor(el);
	sortEditor(ctx, el);
	placePopovers(ctx);
}

/**
 * Keys in the toolbar: ← → between its buttons, ↓ into the table (the cell last used) or the board, when no
 * drop-down of the toolbar is open.
 */
function toolbarKeys(ctx: BodyContext, bar: HTMLElement): void {
	// In a note, the button that shows the block's (or the embed's) text is the toolbar's last stop.
	const edit = ctx.opts.embedded ? ctx.contentEl.closest('.cm-code-block-widget, .cm-media-embed')?.querySelector<HTMLElement>(':scope > .cm-embed-edit') ?? null : null;
	const keys = (e: KeyboardEvent) => {
		// The views' own arrows (Segments) choose a view; Tab and the other arrows reach the chosen one only.
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
		const at = e.target as HTMLElement;
		const buttons = [...bar.querySelectorAll<HTMLElement>('button'), ...(edit ? [edit] : [])].filter((b) => b.offsetParent !== null && b.tabIndex >= 0);
		const i = buttons.indexOf(at);
		if (i === -1) return;
		if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
			const next = buttons[i + (e.key === 'ArrowLeft' ? -1 : 1)];
			if (next) { e.preventDefault(); next.focus(); }
		} else if (e.key === 'ArrowDown' && ctx.popover && at.dataset.focusKey === ctx.popover) {
			// From an open drop-down's button, into it.
			e.preventDefault();
			ctx.contentEl.querySelector<HTMLElement>('.database-popover :is(select, input, button)')?.focus();
		} else if (e.key === 'ArrowDown' && !ctx.popover) {
			if (ctx.focusContent() || ctx.leave(true)) e.preventDefault();
		} else if (e.key === 'ArrowUp' && !ctx.popover) {
			if (ctx.leave(false)) e.preventDefault();
		}
	};
	// A pane's toolbar outlives each drawing: one listener, calling the keys of the toolbar drawn last.
	if (ctx.opts.toolbar) {
		ctx.barKeys = keys;
		if (!toolbarKeyed.has(bar)) { toolbarKeyed.add(bar); bar.addEventListener('keydown', (e) => ctx.barKeys?.(e)); }
	} else bar.addEventListener('keydown', keys);
	// The button outlives this drawing of the toolbar: its keys follow the toolbar drawn last.
	if (edit) {
		if (!editKeys.has(edit)) edit.addEventListener('keydown', (e) => editKeys.get(edit)?.(e));
		editKeys.set(edit, keys);
	}
}
