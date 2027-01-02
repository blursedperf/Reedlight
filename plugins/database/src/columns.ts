/** A database's columns: their widths, resized and moved by the mouse or the keys. */
import { MIN_COLUMN_WIDTH, columnSizes, moveColumn, propertyId, setColumnSize } from './base';
import type { BodyContext } from './body-context';

/** A heading or cell of a column given a width by hand: that wide, its values cut short with … when they are longer. */
export function sizeCell(el: HTMLElement, width: number): void {
	el.addClass('is-sized');
	el.style.width = el.style.minWidth = el.style.maxWidth = `${width}px`;
}

/** A column `by` pixels wider (or narrower), saved as a drag of its edge is; the keyboard stays on its heading. */
export function resizeBy(ctx: BodyContext, th: HTMLElement, col: string, by: number): void {
	const width = Math.max(MIN_COLUMN_WIDTH, Math.round(th.getBoundingClientRect().width + by));
	void ctx.change(setColumnSize(ctx.view, col, width)).then(() => focusHeading(ctx, col));
}

/** Give the keyboard to a column's heading (after it moved, so a second Move left goes on from there). */
export function focusHeading(ctx: BodyContext, col: string): void {
	ctx.find(`[data-focus-key="col-${CSS.escape(col)}"]`)?.focus();
}

/** The column's cells, heading and all, in this table. */
function columnCells(_ctx: BodyContext, table: HTMLElement, col: string): HTMLElement[] {
	return [...table.querySelectorAll<HTMLElement>(`:is(th, td)[data-col="${CSS.escape(col)}"]`)];
}

/**
 * The edge at a heading's right: drag it to make the column wider or narrower (saved as the view's columnSize
 * when let go), double-click it to fit the column to its values again.
 */
export function resizeHandle(ctx: BodyContext, table: HTMLElement, th: HTMLElement, col: string): void {
	const grip = th.createSpan({ cls: 'database-resize', attr: { 'aria-hidden': 'true', title: 'Drag to resize; double-click to fit the values' } });
	grip.addEventListener('pointerdown', (e) => {
		if (e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		// Moves keep coming to the edge while the button is held, wherever the pointer goes.
		try { grip.setPointerCapture(e.pointerId); } catch { /* a pointer the page does not know (made by a script) */ }
		const startX = e.clientX;
		const startW = th.getBoundingClientRect().width;
		const cells = columnCells(ctx, table, col);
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
			if (Math.abs(width - startW) >= 1) void ctx.change(setColumnSize(ctx.view, col, width));
		};
		grip.addEventListener('pointermove', move);
		grip.addEventListener('pointerup', up);
		grip.addEventListener('pointercancel', up);
	});
	grip.addEventListener('click', (e) => e.stopPropagation());
	grip.addEventListener('dblclick', (e) => {
		e.preventDefault();
		e.stopPropagation();
		if (columnSizes(ctx.view)[propertyId(col)]) void ctx.change(setColumnSize(ctx.view, col, null));
	});
}

/**
 * A heading dragged onto another moves its column there (before or after it, by which half it is over). Before the
 * first, it becomes the one that stays in view as the table scrolls sideways.
 */
export function columnDrag(ctx: BodyContext, table: HTMLElement, th: HTMLElement, b: HTMLElement, col: string, columns: string[]): void {
	const TYPE = 'application/x-ragstone-database-column';
	// On touch screens, native draggable hijacks horizontal swipes across the heading row (reorder via the heading menu instead).
	if (!document.body.classList.contains('is-touch')) b.draggable = true;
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
	const side = (e: DragEvent): 'before' | 'after' => {
		const r = th.getBoundingClientRect();
		return e.clientX > r.left + r.width / 2 ? 'after' : 'before';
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
		void ctx.change(moveColumn(ctx.view, columns, from, before));
	});
}
