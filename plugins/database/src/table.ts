/** A database's notes as a table: its headings, groups and rows, how its cells show their values, and the keys in it. */
import { formatPropertyDate, setIcon } from '@ragstone/api';
import { type Result, addSort, columnSizes, nextSort, propertyId, propertyName, valueOf } from './base';
import type { BodyContext } from './body-context';
import { columnDrag, resizeBy, resizeHandle, sizeCell } from './columns';
import { type Row, isEmpty, rowId, text } from './expr';
import { ALT, MOD } from './keys';
import { headingMenu } from './menus';

/** Notes drawn at most in one table; more say how many are left out. */
export const MAX_ROWS = 2000;

/** "[[Torts/Duty|duty of care]]" → "duty of care"; "[[Caparo]]" → "Caparo"; other text as it is. */
export function linkText(s: string): string {
	const m = /^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]$/.exec(s.trim());
	if (!m) return s;
	return m[2] ?? m[1]!.slice(m[1]!.lastIndexOf('/') + 1);
}

export function table(ctx: BodyContext, parent: HTMLElement, result: Result, rowLimit = MAX_ROWS): void {
	const base = ctx.base!;
	const table = parent.createEl('table', { cls: 'database-table', attr: { role: 'grid', 'aria-label': ctx.source.name, 'aria-rowcount': String(result.total + 1) } });
	const head = table.createEl('thead').createEl('tr');
	const sorts = ctx.view.sort ?? [];
	const sizes = columnSizes(ctx.view);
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
		b.addEventListener('click', (e) => void ctx.change(e.shiftKey ? addSort(ctx.view, col) : nextSort(ctx.view, col)));
		b.addEventListener('contextmenu', (e) => { e.preventDefault(); headingMenu(ctx, col, e); });
		columnDrag(ctx, table, th, b, col, result.columns);
		resizeHandle(ctx, table, th, col);
		b.addEventListener('keydown', (e) => {
			if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
				e.preventDefault();
				const r = b.getBoundingClientRect();
				headingMenu(ctx, col, { x: r.left, y: r.bottom });
			} else if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
				// ⌥← ⌥→ (Alt): narrower or wider by a step, as dragging its edge would (Shift: a smaller step).
				e.preventDefault();
				resizeBy(ctx, th, col, (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 4 : 24));
			} else if (e.key === 'ArrowUp') {
				e.preventDefault();
				ctx.focusToolbar();
			} else if (e.key === 'ArrowDown') {
				e.preventDefault();
				focusCell(ctx, table.querySelector<HTMLElement>(`tbody td[data-col="${CSS.escape(col)}"]`));
			} else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
				e.preventDefault();
				const ths = [...head.querySelectorAll<HTMLElement>('.database-heading')];
				ths[ths.indexOf(b) + (e.key === 'ArrowLeft' ? -1 : 1)]?.focus();
			}
		});
	}
	const grouped = !!ctx.view.groupBy?.property;
	let drawn = 0;
	let clipped = false;
	for (const g of result.groups) {
		if (drawn >= rowLimit) { clipped = true; break; }
		const body = table.createEl('tbody');
		const id = g.label.toLowerCase();
		if (grouped) {
			const open = !ctx.collapsed.has(id);
			const th = body.createEl('tr', { cls: 'database-group' }).createEl('th', { attr: { colspan: String(result.columns.length), scope: 'rowgroup' } });
			const b = th.createEl('button', { cls: 'database-group-toggle', attr: { type: 'button', 'aria-expanded': String(open), 'data-focus-key': `group-${id}` } });
			setIcon(b.createSpan({ cls: 'database-group-chevron' }), open ? 'chevron-down' : 'chevron-right');
			b.createSpan({ cls: g.key === null ? 'database-group-label is-none' : 'database-group-label', text: g.key === null ? 'No value' : ctx.groupLabel(g.key) });
			b.createSpan({ cls: 'database-group-count', text: String(g.rows.length) });
			b.addEventListener('click', () => { if (open) ctx.collapsed.add(id); else ctx.collapsed.delete(id); ctx.render(); });
			b.addEventListener('keydown', (e) => {
				if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
				e.preventDefault();
				moveFrom(ctx, b.closest('tr')!, e.key === 'ArrowDown' ? 1 : -1, 0);
			});
			if (!open) continue;
		}
		for (const r of g.rows) {
			if (drawn >= rowLimit) { clipped = true; break; }
			drawn++;
			const tr = body.createEl('tr', { cls: r.cls, attr: { 'data-path': r.path, 'data-row': rowId(r) } });
			for (const col of result.columns) {
				const td = tr.createEl('td', { attr: { 'data-col': col, tabindex: '-1', 'data-focus-key': `cell:${g.label}:${rowId(r)}:${col}` } });
				if (sizes[propertyId(col)]) sizeCell(td, sizes[propertyId(col)]!);
				cell(ctx, td, r, col);
			}
		}
	}
	if (!ctx.opts.embedded && clipped && rowLimit >= MAX_ROWS) parent.createDiv({ cls: 'database-more', text: `The first ${MAX_ROWS.toLocaleString()} rows are shown: filter to see the rest.` });
	table.addEventListener('keydown', (e) => cellKey(ctx, e));
	// One click on a value starts editing it (a note's name opens the note; a checkbox ticks itself).
	table.addEventListener('click', (e) => {
		const target = e.target as HTMLElement;
		const td = target.closest<HTMLElement>('tbody td');
		if (!td || !td.hasClass('is-editable') || td.hasClass('is-editing') || td.hasClass('is-checkbox') || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		if (target.closest('input, button, a, .database-note')) return;
		// A drag across the text to select it is not a click to edit.
		if (!window.getSelection()?.isCollapsed) return;
		rove(ctx, td);
		ctx.cells.edit(td);
	});
	table.addEventListener('focusin', (e) => {
		const td = (e.target as HTMLElement).closest<HTMLElement>('tbody td');
		if (td) rove(ctx, td);
	});
	// One stop for Tab in the table: the cell last used, or the first.
	const start = (ctx.activeKey && table.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(ctx.activeKey)}"]`)) || table.querySelector<HTMLElement>('tbody td');
	if (start) start.tabIndex = 0;
}

function rove(ctx: BodyContext, td: HTMLElement): void {
	for (const c of ctx.contentEl.querySelectorAll<HTMLElement>('.database-table td[tabindex="0"]')) if (c !== td) c.tabIndex = -1;
	td.tabIndex = 0;
	ctx.activeKey = td.dataset.focusKey ?? null;
}

/** The row `rows` away from `tr` (group headings included, which take focus on their toggle). */
function moveFrom(ctx: BodyContext, tr: HTMLElement, rows: number, col: number): void {
	const all = [...ctx.contentEl.querySelectorAll<HTMLElement>('.database-table tbody tr')];
	const next = all[all.indexOf(tr) + rows];
	if (!next) {
		if (rows < 0) {
			const cols = [...ctx.contentEl.querySelectorAll<HTMLElement>('.database-heading')];
			cols[Math.min(col, cols.length - 1)]?.focus();
		} else {
			const more = ctx.contentEl.querySelector<HTMLElement>('.database-more-row button');
			if (more) more.focus();
			else ctx.leave(true);
		}
		return;
	}
	if (next.classList.contains('database-group')) next.querySelector<HTMLElement>('.database-group-toggle')?.focus();
	else focusCell(ctx, next.querySelectorAll<HTMLElement>('td')[col]);
}

export function focusCell(ctx: BodyContext, td: HTMLElement | null | undefined): void {
	if (!td) return;
	rove(ctx, td);
	td.focus();
}

/**
 * Keys on a cell: arrows move, Enter or F2 edits (a name, or a cell that can't be edited, opens the note), Space ticks (rows
 * with a box: from any cell), Delete clears, typing replaces.
 */
function cellKey(ctx: BodyContext, e: KeyboardEvent): void {
	const td = (e.target as HTMLElement).closest<HTMLElement>('tbody td');
	if (!td) return;
	// The name, clicked, has the keyboard itself: its cell takes it, so Space ticks and the arrows move.
	if ((e.target as HTMLElement).matches('.database-note')) focusCell(ctx, td);
	else if (e.target !== td) return;
	const tr = td.parentElement!;
	const cells = [...tr.querySelectorAll<HTMLElement>('td')];
	const col = cells.indexOf(td);
	const pid = propertyId(td.dataset.col!);
	const mod = e.metaKey || e.ctrlKey;
	switch (e.key) {
		case 'ArrowRight': e.preventDefault(); focusCell(ctx, cells[col + 1]); return;
		case 'ArrowLeft': e.preventDefault(); focusCell(ctx, cells[col - 1]); return;
		case 'ArrowDown': e.preventDefault(); moveFrom(ctx, tr, 1, col); return;
		case 'ArrowUp': e.preventDefault(); moveFrom(ctx, tr, -1, col); return;
		case 'Home': e.preventDefault(); focusCell(ctx, mod ? ctx.contentEl.querySelector<HTMLElement>('.database-table tbody td') : cells[0]); return;
		case 'End': e.preventDefault(); focusCell(ctx, mod ? [...ctx.contentEl.querySelectorAll<HTMLElement>('.database-table tbody tr:last-child td')].pop() : cells[cells.length - 1]); return;
	}
	if (e.key === ' ' && ctx.rows.toggle && !mod && !e.altKey && !td.hasClass('is-checkbox')) {
		e.preventDefault();
		if (!e.repeat) void ctx.cells.toggle(tr.dataset.row!);
		return;
	}
	if (!pid.startsWith('note.') || !ctx.rows.editable(pid.slice(5))) {
		if (e.key === 'Enter' && !e.altKey) { e.preventDefault(); void ctx.openNote(tr.dataset.row!, !mod); }
		return;
	}
	if (mod || e.altKey) return;
	const kind = ctx.cells.editKind(tr.dataset.row!, pid.slice(5));
	if (kind === 'checkbox' && (e.key === ' ' || e.key === 'Enter')) {
		e.preventDefault();
		void ctx.cells.write(tr.dataset.row!, pid.slice(5), !ctx.rows.current(tr.dataset.row!, pid.slice(5)));
	} else if (e.key === 'Enter' || e.key === 'F2') {
		e.preventDefault();
		ctx.cells.edit(td);
	} else if (e.key === 'Delete' || e.key === 'Backspace') {
		e.preventDefault();
		void ctx.cells.write(tr.dataset.row!, pid.slice(5), kind === 'list' ? [] : kind === 'checkbox' ? false : null);
	} else if (e.key.length === 1 && kind !== 'checkbox' && kind !== 'date') {
		// Typing on a cell starts editing it with what was typed, as in a spreadsheet.
		e.preventDefault();
		ctx.cells.edit(td, e.key);
	}
}

export function cell(ctx: BodyContext, td: HTMLElement, r: Row, col: string): void {
	const pid = propertyId(col);
	if (pid === 'file.name') {
		const id = rowId(r);
		const box = ctx.rows.box?.(r);
		if (box) {
			// A click on the box is the box's own: the keyboard stays where it was.
			box.addClass('database-box');
			box.addEventListener('mousedown', (e) => e.preventDefault());
			box.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); void ctx.cells.toggle(id); });
		}
		// The box and the name side by side.
		const into = box ? td.createDiv({ cls: 'database-named' }) : td;
		if (box) into.appendChild(box);
		const b = into.createEl('button', {
			cls: 'database-note',
			text: r.name,
			attr: {
				type: 'button',
				tabindex: '-1',
				title: `Open ${r.path} in a new tab (${MOD}click or ${MOD}Enter for this tab)`,
				...(r.path ? { 'data-hover-link': r.path } : {}),
			},
		});
		b.addEventListener('click', (e) => void ctx.openNote(id, !(e.metaKey || e.ctrlKey)));
		b.addEventListener('auxclick', (e) => { if (e.button === 1) void ctx.openNote(id, true); });
		return;
	}
	let v: unknown;
	try { v = valueOf(ctx.base!, r, col); } catch { td.addClass('is-error'); td.setText('?'); return; }
	const editable = pid.startsWith('note.') && ctx.rows.editable(pid.slice(5));
	if (editable) td.addClass('is-editable');
	const kind = editable ? ctx.cells.editKind(rowId(r), pid.slice(5), v) : isEmpty(v) ? 'text' : ctx.kindOf(pid, v);
	td.addClass(`is-${kind}`);
	if (kind === 'checkbox' && editable) {
		// A real checkbox, ticked with a click (or Space on the cell).
		const box = td.createEl('input', { type: 'checkbox', attr: { tabindex: '-1', 'aria-label': `${propertyName(ctx.base!, col)} for ${r.name}` } });
		box.checked = v === true;
		box.addEventListener('change', () => void ctx.cells.write(rowId(r), pid.slice(5), box.checked));
		return;
	}
	if (isEmpty(v)) return;
	if (pid.startsWith('note.') && v === ctx.rows.usual?.(pid.slice(5))) td.addClass('is-usual');
	if (v instanceof Date) { td.createSpan({ cls: 'database-date', text: v.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) }); return; }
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
		case 'date': {
			const label = pid.startsWith('note.') ? ctx.rows.dateLabel?.(pid.slice(5), text(v)) : null;
			td.createSpan({ cls: 'database-date', text: label ?? formatPropertyDate(v), attr: label ? { title: formatPropertyDate(v) } : {} });
			return;
		}
		// In a span, which is cut short after the view's lines.
		default: td.createSpan({ cls: 'database-text', text: pid === 'file.size' ? `${Math.max(1, Math.round(Number(v) / 1024))} KB` : linkText(text(v)) });
	}
}
