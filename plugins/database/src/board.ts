/** A database as a kanban board: a column for each value of its Group property, a card for each note, moved by drag or keys. */
import { Menu } from '@reedlight/api';
import { type Group, type Result, boardColumns, propertyId, propertyName, run, valueOf } from './base';
import type { BodyContext } from './body-context';
import { type Row, isEmpty } from './expr';
import { propertyValues, troveRows } from './rows';
import { MAX_ROWS } from './table';

/** The property a new board's columns are by: a status if there is one, else the first text or list property shown, else any. */
export function boardProperty(ctx: BodyContext, columns: string[]): string | null {
	const props = ctx.properties();
	const status = props.find((p) => p.key.toLowerCase() === 'status');
	if (status) return `note.${status.key}`;
	const shown = columns.map(propertyId).find((c) => c.startsWith('note.') && ['text', 'list', 'checkbox'].includes(ctx.filterKind(c)));
	if (shown) return shown;
	const any = props.find((p) => p.type === 'text' || p.type === 'list');
	return any ? `note.${any.key}` : 'file.folder';
}

/**
 * The notes as cards in a column for each value of the view's Group property, and for values the database's other
 * notes have (so a card can go where none of this view's is yet). A card dragged to another column, or moved with its menu, takes that value.
 */
export function board(ctx: BodyContext, parent: HTMLElement, result: Result): void {
	const base = ctx.base!;
	const by = ctx.view.groupBy?.property;
	if (!by) {
		const hint = parent.createDiv({ cls: 'database-empty' });
		hint.createDiv({ text: 'A board has a column for each value of a property: choose one with Group.' });
		const b = hint.createEl('button', { text: 'Choose a property', attr: { type: 'button', 'data-focus-key': 'board-group' } });
		b.addEventListener('click', () => ctx.groupMenu(b));
		return;
	}
	const pid = propertyId(by);
	const key = pid.startsWith('note.') ? pid.slice(5) : null;
	// Values this database's notes have (those this view's own filters hide too), so a card can go to any of them.
	const own = key ? run(base, { type: 'table', name: '' }, troveRows(ctx.app)).groups[0]?.rows ?? [] : [];
	const known = key ? propertyValues(own, key).map((v) => v.value) : [];
	const columns = boardColumns(ctx.view, result.groups, known);
	const fields = result.columns.filter((c) => propertyId(c) !== 'file.name' && propertyId(c) !== pid);
	const board = parent.createDiv({ cls: 'database-board', attr: { 'aria-label': `${ctx.source.name}, by ${propertyName(base, by)}` } });
	const TYPE = 'application/x-reedlight-database-card';
	let drawn = 0;
	for (const col of columns) {
		const column = board.createDiv({ cls: 'database-board-column', attr: { role: 'group', 'data-column': col.label } });
		const title = col.key === null ? `No ${propertyName(base, by)}` : ctx.groupLabel(col.key);
		column.setAttribute('aria-label', title);
		const head = column.createDiv({ cls: 'database-board-head' });
		head.createSpan({ cls: 'database-board-title', text: title });
		head.createSpan({ cls: 'database-board-count', text: String(col.rows.length) });
		const cards = column.createDiv({ cls: 'database-board-cards' });
		for (const r of col.rows) {
			if (drawn++ >= MAX_ROWS) break;
			card(ctx, cards, r, col, columns, fields, key, TYPE);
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
			if (source && source !== col) void ctx.moveCard(path, key, source, col);
		});
	}
	if (drawn > MAX_ROWS) parent.createDiv({ cls: 'database-more', text: `The first ${MAX_ROWS.toLocaleString()} notes are shown: filter to see the rest.` });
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
function card(ctx: BodyContext, parent: HTMLElement, r: Row, col: Group, columns: Group[], fields: string[], key: string | null, TYPE: string): void {
	const card = parent.createDiv({ cls: 'database-card', attr: { tabindex: '0', role: 'listitem', 'data-path': r.path, 'data-focus-key': `card:${col.label}:${r.path}`, 'data-alt-arrows': '' } });
	ctx.cell(card.createDiv({ cls: 'database-card-title' }), r, 'file.name');
	for (const c of fields) {
		let v: unknown;
		try { v = valueOf(ctx.base!, r, c); } catch { v = null; }
		if (isEmpty(v) || v === false) continue;
		const field = card.createDiv({ cls: 'database-card-field' });
		field.createSpan({ cls: 'database-card-label', text: propertyName(ctx.base!, c) });
		ctx.cell(field.createDiv({ cls: 'database-card-value', attr: { 'data-col': c } }), r, c);
	}
	const menu = (at: { x: number; y: number }) => {
		const m = new Menu();
		m.addItem((i) => i.setTitle('Open note').setIcon('file-text').onClick((e) => void ctx.openNote(r.path, !(e.metaKey || e.ctrlKey))));
		if (key) {
			m.addSeparator();
			for (const other of columns) if (other !== col) m.addItem((i) => i.setTitle(`Move to ${other.key === null ? `no ${key}` : ctx.groupLabel(other.key)}`).setIcon('arrow-right').onClick(() => void ctx.moveCard(r.path, key, col, other)));
		}
		m.showAtPosition(at);
	};
	card.addEventListener('contextmenu', (e) => { e.preventDefault(); menu(e); });
	card.addEventListener('focus', () => {
		for (const c of card.closest('.database-board')?.querySelectorAll<HTMLElement>('.database-card') ?? []) c.tabIndex = c === card ? 0 : -1;
		ctx.activeKey = card.dataset.focusKey ?? null;
	});
	card.addEventListener('keydown', (e) => {
		if (e.target !== card) return;
		if (e.key === 'Enter') { e.preventDefault(); void ctx.openNote(r.path, !(e.metaKey || e.ctrlKey)); return; }
		if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const b = card.getBoundingClientRect(); menu({ x: b.left, y: b.bottom }); return; }
		if (e.ctrlKey || e.metaKey || e.shiftKey) return;
		// ⌥← ⌥→ (Alt): the card to the column beside, taking its value, and the keyboard with it.
		if (e.altKey) {
			if (!key || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
			e.preventDefault();
			const to = columns[columns.indexOf(col) + (e.key === 'ArrowLeft' ? -1 : 1)];
			if (!to) return;
			ctx.focusNext = `card:${to.label}:${r.path}`;
			ctx.activeKey = ctx.focusNext;
			void ctx.moveCard(r.path, key, col, to);
			return;
		}
		if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
		e.preventDefault();
		const next = cardFrom(ctx, card, e.key);
		if (next) next.focus();
		else if (e.key === 'ArrowUp') ctx.focusToolbar();
		else if (e.key === 'ArrowDown') ctx.leave(true);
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
