/** A database as a kanban board: a column for each value of its Group property, a card for each note, moved by drag or keys. */
import { Menu } from '@ragstone/api';
import { type Group, type Result, boardColumns, propertyId, propertyName, run, valueOf } from './base';
import type { BodyContext } from './body-context';
import { type Row, isEmpty, rowId } from './expr';
import { propertyValues } from './rows';
import { groupMenu } from './menus';
import { MAX_ROWS, cell } from './table';

/**
 * The notes as cards in a column for each value of the view's Group property, and for values the database's other
 * notes have (so a card can go where none of this view's is yet). A card dragged to another column, or moved with its menu, takes that value.
 */
export function board(ctx: BodyContext, parent: HTMLElement, result: Result, rowLimit = MAX_ROWS): void {
	const base = ctx.base!;
	const by = ctx.view.groupBy?.property;
	if (!by) {
		const hint = parent.createDiv({ cls: 'database-empty' });
		hint.createDiv({ text: 'A board has a column for each value of a property: choose one with Group.' });
		const b = hint.createEl('button', { text: 'Choose a property', attr: { type: 'button', 'data-focus-key': 'board-group' } });
		b.addEventListener('click', () => groupMenu(ctx, b));
		return;
	}
	const pid = propertyId(by);
	const own = pid.startsWith('note.') ? pid.slice(5) : null;
	// The property a move changes; null when the cards cannot be moved (by folder, say).
	const key = own && (ctx.rows.movable ?? ctx.rows.editable).call(ctx.rows, own) ? own : null;
	const values = own ? ctx.rows.values?.(own) : null;
	// Values this database's notes have (those this view's own filters hide too), so a card can go to any of them.
	const known = values ?? (key ? propertyValues(run(base, { type: 'table', name: '' }, ctx.rows.rows()).groups[0]?.rows ?? [], key).map((v) => v.value) : []);
	const columns = boardColumns(ctx.view, result.groups, [...known], values);
	const takes = (col: Group) => key !== null && (ctx.rows.accepts?.(key, col.key) ?? true);
	const fields = result.columns.filter((c) => propertyId(c) !== 'file.name' && propertyId(c) !== pid);
	const board = parent.createDiv({ cls: 'database-board', attr: { 'aria-label': `${ctx.source.name}, by ${propertyName(base, by)}` } });
	const TYPE = 'application/x-ragstone-database-card';
	let drawn = 0;
	let clipped = false;
	for (const col of columns) {
		const column = board.createDiv({ cls: 'database-board-column', attr: { role: 'group', 'data-column': col.label } });
		const title = col.key === null ? `No ${propertyName(base, by)}` : ctx.groupLabel(col.key);
		column.setAttribute('aria-label', title);
		const head = column.createDiv({ cls: 'database-board-head' });
		head.createSpan({ cls: 'database-board-title', text: title });
		head.createSpan({ cls: 'database-board-count', text: String(col.rows.length) });
		const cards = column.createDiv({ cls: 'database-board-cards' });
		for (const r of col.rows) {
			if (drawn >= rowLimit) { clipped = true; break; }
			drawn++;
			card(ctx, cards, r, col, columns, fields, key, takes, TYPE);
		}
		if (!key || !takes(col)) continue;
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
			const { id, from } = JSON.parse(raw) as { id: string; from: string };
			const source = columns.find((c) => c.label === from);
			if (source && source !== col) void ctx.moveCard(id, key, source, col);
		});
	}
	if (!ctx.opts.embedded && clipped && rowLimit >= MAX_ROWS) parent.createDiv({ cls: 'database-more', text: `The first ${MAX_ROWS.toLocaleString()} ${ctx.rows.noun.many} are shown: filter to see the rest.` });
	// One Tab stop on the board: the card last used, else the first; the arrows move between them.
	const all = [...board.querySelectorAll<HTMLElement>('.database-card')];
	const stop = all.find((c) => c.dataset.focusKey === ctx.activeKey) ?? all[0];
	for (const c of all) c.tabIndex = c === stop ? 0 : -1;
}

/** The card to go to from `card` by an arrow key: up and down its column, left and right to the next column with cards. */
function cardFrom(_ctx: BodyContext, card: HTMLElement, key: string): HTMLElement | null {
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
function card(ctx: BodyContext, parent: HTMLElement, r: Row, col: Group, columns: Group[], fields: string[], key: string | null, takes: (col: Group) => boolean, TYPE: string): void {
	const id = rowId(r);
	const card = parent.createDiv({ cls: `database-card${r.cls ? ` ${r.cls}` : ''}`, attr: { tabindex: '0', role: 'listitem', 'data-path': r.path, 'data-row': id, 'data-focus-key': `card:${col.label}:${id}`, 'data-alt-arrows': '' } });
	cell(ctx, card.createDiv({ cls: 'database-card-title' }), r, 'file.name');
	for (const c of fields) {
		let v: unknown;
		try { v = valueOf(ctx.base!, r, c); } catch { v = null; }
		if (isEmpty(v) || v === false || (c.startsWith('note.') && v === ctx.rows.usual?.(c.slice(5)))) continue;
		const field = card.createDiv({ cls: 'database-card-field' });
		field.createSpan({ cls: 'database-card-label', text: propertyName(ctx.base!, c) });
		cell(ctx, field.createDiv({ cls: 'database-card-value', attr: { 'data-col': c } }), r, c);
	}
	const menu = (at: { x: number; y: number }) => {
		const m = new Menu();
		m.addItem((i) => i.setTitle('Open note').setIcon('file-text').onClick((e) => void ctx.openNote(id, !(e.metaKey || e.ctrlKey))));
		if (key) {
			m.addSeparator();
			for (const other of columns) if (other !== col && takes(other)) m.addItem((i) => i.setTitle(`Move to ${other.key === null ? `no ${key}` : ctx.groupLabel(other.key)}`).setIcon('arrow-right').onClick(() => void ctx.moveCard(id, key, col, other)));
		}
		m.showAtPosition(at);
	};
	card.addEventListener('contextmenu', (e) => { e.preventDefault(); menu(e); });
	card.addEventListener('focus', () => {
		for (const c of card.closest('.database-board')?.querySelectorAll<HTMLElement>('.database-card') ?? []) c.tabIndex = c === card ? 0 : -1;
		ctx.activeKey = card.dataset.focusKey ?? null;
	});
	card.addEventListener('keydown', (e) => {
		// The name, clicked, has the keyboard itself: the card takes it.
		if ((e.target as HTMLElement).matches('.database-note')) card.focus();
		else if (e.target !== card) return;
		if (e.key === 'Enter') { e.preventDefault(); void ctx.openNote(id, !(e.metaKey || e.ctrlKey)); return; }
		if (e.key === ' ' && ctx.rows.toggle && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); if (!e.repeat) void ctx.cells.toggle(id); return; }
		if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const b = card.getBoundingClientRect(); menu({ x: b.left, y: b.bottom }); return; }
		if (e.ctrlKey || e.metaKey || e.shiftKey) return;
		// ⌥← ⌥→ (Alt): the card to the column beside, taking its value, and the keyboard with it.
		if (e.altKey) {
			if (!key || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
			e.preventDefault();
			// The next column that way that takes it.
			const step = e.key === 'ArrowLeft' ? -1 : 1;
			let i = columns.indexOf(col) + step;
			while (columns[i] && !takes(columns[i]!)) i += step;
			const to = columns[i];
			if (!to) return;
			ctx.focusNext = `card:${to.label}:${id}`;
			ctx.activeKey = ctx.focusNext;
			void ctx.moveCard(id, key, col, to);
			return;
		}
		if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
		e.preventDefault();
		const next = cardFrom(ctx, card, e.key);
		if (next) next.focus();
		else if (e.key === 'ArrowUp') ctx.focusToolbar();
		else if (e.key === 'ArrowDown') {
			const more = ctx.contentEl.querySelector<HTMLElement>('.database-more-row button');
			if (more) more.focus();
			else ctx.leave(true);
		}
	});
	if (!key) return;
	// On touch screens, native draggable hijacks horizontal swipes across the board (move cards via the long-press menu instead).
	if (!document.body.classList.contains('is-touch')) card.draggable = true;
	card.addEventListener('dragstart', (e) => {
		e.dataTransfer?.setData(TYPE, JSON.stringify({ id, from: col.label }));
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
