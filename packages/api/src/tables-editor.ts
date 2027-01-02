/**
 * Tables in the editor. In live preview a table stays drawn as a table, also while you type in it: each cell is
 * edited in place (showing its Markdown while it has the cursor) and every keystroke is written back to the note
 * with the columns lined up. Tab / Shift+Tab and the arrow keys move between cells, Enter goes down a row (adding one
 * at the foot), Escape leaves the table; the arrow keys enter it from the lines around it. The + at the right edge
 * and foot add a column or a row. In source mode the Markdown shows, and Tab and Shift+Tab go to the next and
 * previous cell, tidying the table. Commands add and delete rows and columns (see TableOp) in both.
 *
 * A block of cells is selected by dragging across them, Shift+clicking, or Shift and the arrow keys from a cell's edge
 * (⌘A twice: the whole table). Delete clears the block (or deletes the table, when it is all of it), copying gives it as tab-separated text (what spreadsheets paste),
 * and pasting such text fills the block from its top left corner, growing the table to fit. Right-clicking a cell or
 * block opens the table's menu (tableCellsAt gives what it acts on).
 *
 * This file draws the table (TableWidget) and keeps it in step with the note; tables-ops.ts has the commands and
 * source-mode keys, tables-cells.ts the cells' editing, tables-boundary.ts the keys at a table's edges.
 */
import { type ChangeDesc, type EditorState, type Extension, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
import { redo, undo } from '@codemirror/commands';
import { renderInlineInto } from './markdown-render';
import { setIcon } from './icons';
import { type Align, type CellRange, type Table, addColumn, addRow, allTables, cellStart, clearRange, columnAt, deleteColumn, deleteRow, duplicateRow, fillRange, formatTable, moveColumn, moveRow, parseCells, parseTable, rangeBounds, rangeCells, rangeText, sortByColumn } from './tables';
import { cachedTables, deleteTable, docLines, findTableRange, tableChanges, tableHere, wholeTable, widgetAt } from './tables-ops';
import { atVerticalEdge, caretOffset, cellEl, cellPos, clickOffsetInCell, focusCell, focusOffset, fromCell, insertCellBreak, setCellSelection, syncTrailingBreak, toSource, toTyped, verticalCellOffset } from './tables-cells';
import { enterKeys, tableBoundaryInput } from './tables-boundary';

// -------------------------------------------------------------------------------------------------
// Live preview: tables drawn as tables, edited in place

/** Tables whose current focus change should not overwrite CodeMirror's selection (e.g. /table selecting "Column 1"). */
const preserveCmSelection = new WeakSet<HTMLElement>();

/** The table the widget `wrap` draws, as it is in the note now. */
function tableOf(view: EditorView, wrap: HTMLElement): { from: number; to: number; table: Table } | null {
	let pos: number;
	try { pos = view.posAtDOM(wrap); } catch { return null; }
	const doc = view.state.doc;
	const at = findTableRange(doc, doc.lineAt(pos).number - 1);
	return at ? { ...at, table: parseTable(docLines(doc, at.from, at.to)) } : null;
}
/** Put the keyboard in a cell, the caret at its end (or at `offset`). */
/** Tables being redrawn inside an editor update: their cells' focus must not dispatch until the update is over. */
const redrawing = new WeakSet<HTMLElement>();
/** Toggle inline Markdown markers (`**`, `*`, `==`, `` ` ``, `~~`, `[[`/`]]`) around the selection in a focused cell. */
function wrapCellSelection(el: HTMLElement, before: string, after = before): void {
	const text = el.textContent ?? '';
	const a = caretOffset(el);
	const b = focusOffset(el);
	const from = Math.min(a, b);
	const to = Math.max(a, b);
	const bl = before.length;
	const al = after.length;
	const wrappedOutside = from >= bl && text.slice(from - bl, from) === before && text.slice(to, to + al) === after;
	const wrappedInside = to - from >= bl + al && text.slice(from, from + bl) === before && text.slice(to - al, to) === after;
	let next: string;
	let selFrom: number;
	let selTo: number;
	if (wrappedOutside) {
		next = text.slice(0, from - bl) + text.slice(from, to) + text.slice(to + al);
		selFrom = from - bl;
		selTo = to - bl;
	} else if (wrappedInside) {
		next = text.slice(0, from) + text.slice(from + bl, to - al) + text.slice(to);
		selFrom = from;
		selTo = to - bl - al;
	} else {
		next = text.slice(0, from) + before + text.slice(from, to) + after + text.slice(to);
		selFrom = from + bl;
		selTo = to + bl;
	}
	el.textContent = next;
	setCellSelection(el, selFrom, selTo);
	el.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

/**
 * If focus is currently inside an editable Live Preview table cell, wrap or unwrap its text selection with
 * `before`/`after` and return true; otherwise return false so the editor handles the command normally.
 */
export function wrapActiveTableCell(before: string, after = before): boolean {
	const active = typeof document !== 'undefined' ? document.activeElement : null;
	if (!(active instanceof HTMLElement) || active.dataset.row === undefined || !active.closest('.cm-table-widget')) return false;
	wrapCellSelection(active, before, after);
	return true;
}
/** Fill `wrap` with the table inside its horizontal scroll container, showing rendered Markdown until a cell is edited. */
function draw(wrap: HTMLElement, t: Table): void {
	let scroll = wrap.querySelector<HTMLElement>('.cm-table-scroll');
	if (!scroll) {
		scroll = document.createElement('div');
		scroll.className = 'cm-table-scroll';
		wrap.prepend(scroll);
		// A table wider than its pane fades at the edge it is cut at, so the rest reads as "scroll for more".
		const el = scroll;
		const edges = () => {
			el.classList.toggle('has-more-right', el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
			el.classList.toggle('has-more-left', el.scrollLeft > 1);
		};
		el.addEventListener('scroll', edges, { passive: true });
		new ResizeObserver(edges).observe(el);
	}
	scroll.replaceChildren();
	const table = document.createElement('table');
	scroll.appendChild(table);
	// Once drawn: whether the new table is cut off at either edge.
	const el = scroll;
	requestAnimationFrame(() => {
		el.classList.toggle('has-more-right', el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
		el.classList.toggle('has-more-left', el.scrollLeft > 1);
	});
	const cell = (tag: 'th' | 'td', raw: string, row: number, col: number) => {
		const el = document.createElement(tag);
		el.contentEditable = 'plaintext-only';
		el.spellcheck = false;
		el.dataset.row = String(row);
		el.dataset.col = String(col);
		el.dataset.raw = raw;
		el.dataset.align = t.aligns[col] ?? '';
		if (t.aligns[col]) el.style.textAlign = t.aligns[col]!;
		if (raw) renderInlineInto(el, raw);
		el.setAttribute('aria-label', row < 0 ? `Column ${col + 1} heading` : `Row ${row + 1}, column ${col + 1}`);
		return el;
	};
	const head = table.createTHead().insertRow();
	t.header.forEach((c, i) => head.appendChild(cell('th', c, -1, i)));
	const body = table.createTBody();
	t.rows.forEach((r, ri) => { const tr = body.insertRow(); r.forEach((c, i) => tr.appendChild(cell('td', c, ri, i))); });
}

// Blocks of cells

/** The block of cells selected in each table, if any. */
const ranges = new WeakMap<HTMLElement, CellRange>();

/** The hidden field that has the keyboard while a block is selected: it takes the keys, copy, cut and paste. */
const keysOf = (wrap: HTMLElement) => wrap.querySelector<HTMLTextAreaElement>('.cm-table-keys');

/** Mark the selected cells, and put their text in the hidden field (so copying works however it is asked for). */
function paint(wrap: HTMLElement, t: Table): void {
	let r = ranges.get(wrap);
	if (r) {
		// The table may have shrunk (undo, a row deleted): keep the block inside it.
		const fit = (p: { row: number; col: number }) => ({ row: Math.max(-1, Math.min(t.rows.length - 1, p.row)), col: Math.max(0, Math.min(t.header.length - 1, p.col)) });
		r = { a: fit(r.a), b: fit(r.b) };
		ranges.set(wrap, r);
	}
	const b = r && rangeBounds(r);
	wrap.classList.toggle('has-cell-range', !!b);
	for (const el of wrap.querySelectorAll<HTMLElement>('[data-row]')) {
		const { row, col } = cellPos(el);
		el.classList.toggle('is-selected', !!b && row >= b.top && row <= b.bottom && col >= b.left && col <= b.right);
	}
	const keys = keysOf(wrap);
	if (!keys || !r || !b) return;
	keys.value = rangeText(t, r);
	keys.setAttribute('aria-label', `${b.bottom - b.top + 1} by ${b.right - b.left + 1} cells selected`);
	if (document.activeElement === keys) keys.select();
}

/** Select a block of cells (null: none), the keyboard going to the hidden field. */
function selectRange(wrap: HTMLElement, t: Table, r: CellRange | null): void {
	if (r) ranges.set(wrap, r);
	else ranges.delete(wrap);
	const keys = keysOf(wrap);
	if (r && keys && document.activeElement !== keys) keys.focus({ preventScroll: true });
	paint(wrap, t);
	if (r) cellEl(wrap, r.b.row, r.b.col)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** A block of cells as an HTML table, for pasting into a word processor. */
function rangeHTML(t: Table, r: CellRange): string {
	const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	return `<table>${rangeCells(t, r).map((line) => `<tr>${line.map((c) => `<td>${esc(c.replace(/\\\|/g, '|'))}</td>`).join('')}</tr>`).join('')}</table>`;
}

/** Write `next` over the table at from..to (lines), keeping the keyboard where it is. */
function replaceTable(view: EditorView, t: { from: number; to: number }, next: Table): void {
	view.dispatch({ changes: tableChanges(view.state.doc, t.from, t.to, formatTable(next)), userEvent: 'input.table', annotations: fromCell.of(true) });
}

/** Write `next` over the table at from..to (lines), the note's selection in cell (row, col). */
function writeTable(view: EditorView, from: number, to: number, next: Table, row: number, col: number, keep: boolean): void {
	const doc = view.state.doc;
	const text = formatTable(next);
	const start = doc.line(from + 1).from;
	const lineNo = row < 0 ? 0 : row + 2;
	const before = text.slice(0, lineNo).reduce((sum, l) => sum + l.length + 1, 0);
	const anchor = start + before + cellStart(text[lineNo]!, col);
	view.dispatch({ changes: tableChanges(doc, from, to, text), selection: { anchor }, userEvent: 'input.table', annotations: fromCell.of(keep) });
}

/** The widget each table's DOM is drawing now (updateDOM hands the DOM on to the next one). */
const owners = new WeakMap<HTMLElement, TableWidget>();
let sizes: ResizeObserver | null = null;

/** Keep the widget drawing `wrap` told its height, as the table is drawn and redrawn. */
function watchHeight(wrap: HTMLElement, widget: TableWidget): void {
	owners.set(wrap, widget);
	sizes ??= new ResizeObserver((entries) => {
		for (const e of entries) {
			const w = owners.get(e.target as HTMLElement);
			if (w) w.height = (e.target as HTMLElement).getBoundingClientRect().height;
		}
	});
	sizes.observe(wrap);
}

export type TableLinkOpener = (link: { type: 'wiki' | 'url'; target: string }, newTab: boolean) => void;

class TableWidget extends WidgetType {
	/**
	 * The height the table was last drawn at (-1: not yet). Each edit makes a new widget, and without this the editor
	 * took the changed table for one line tall until it measured it again, losing its place in the note: the page
	 * jumped down by the table's height when the table ran past the top of the window.
	 */
	height: number;
	constructor(readonly source: string, height = -1, readonly onOpenLink?: TableLinkOpener) { super(); this.height = height; }
	override eq(other: WidgetType): boolean { return other instanceof TableWidget && other.source === this.source; }
	override get estimatedHeight(): number { return this.height; }

	/**
	 * Draw a normal single-line caret above (pos === 0) or below (pos > 0) the table instead of CodeMirror's default
	 * full-block-height cursor, so sitting above a top-of-note table or below a bottom-of-note table feels natural.
	 */
	override coordsAt(dom: HTMLElement, pos: number, _side: number): { left: number; right: number; top: number; bottom: number } | null {
		const table = dom.querySelector('table');
		const tr = (table ?? dom).getBoundingClientRect();
		if (!tr.width && !tr.height) return null;
		const h = Math.max(16, Math.round((parseFloat(getComputedStyle(dom).fontSize) || 15) * 1.35));
		if (pos === 0) return { left: tr.left, right: tr.left, top: tr.top - h - 2, bottom: tr.top - 2 };
		return { left: tr.left, right: tr.left, top: tr.bottom + 4, bottom: tr.bottom + 4 + h };
	}

	toDOM(view: EditorView): HTMLElement {
		const wrap = document.createElement('div');
		wrap.className = 'cm-table-widget';
		const keys = wrap.appendChild(document.createElement('textarea'));
		keys.className = 'cm-table-keys';
		keys.tabIndex = -1;
		keys.readOnly = true;
		keys.setAttribute('aria-label', 'Selected cells');
		draw(wrap, parseTable(this.source.split('\n')));
		this.wire(view, wrap);
		watchHeight(wrap, this);
		return wrap;
	}

	override destroy(dom: HTMLElement): void {
		sizes?.unobserve(dom);
		owners.delete(dom);
	}

	/**
	 * The note's table changed. Typing in a cell changes only that cell (the rest is lining up), so the cells stay as
	 * they are and keep the caret; anything else (undo, a row added) draws the table again, the keyboard staying in the
	 * same cell.
	 */
	override updateDOM(wrap: HTMLElement): boolean {
		const was = owners.get(wrap);
		if (this.height < 0 && was) this.height = was.height;
		owners.set(wrap, this);
		const t = parseTable(this.source.split('\n'));
		const cells = [...wrap.querySelectorAll<HTMLElement>('[data-row]')];
		const same = cells.length === t.header.length * (t.rows.length + 1) && cells.every((el) => {
			const { row, col } = cellPos(el);
			return (row < 0 ? t.header[col] : t.rows[row]?.[col]) === el.dataset.raw
				&& (t.aligns[col] ?? '') === (el.dataset.align ?? '');
		});
		if (same) return true;
		const active = document.activeElement instanceof HTMLElement && wrap.contains(document.activeElement) ? document.activeElement : null;
		const at = active?.dataset.row !== undefined ? { ...cellPos(active), offset: caretOffset(active) } : null;
		draw(wrap, t);
		paint(wrap, t);
		if (at) {
			const row = Math.min(at.row, t.rows.length - 1);
			const col = Math.min(at.col, t.header.length - 1);
			const el = cellEl(wrap, row, col);
			if (el) {
				el.dataset.editing = 'true';
				el.textContent = toTyped(el.dataset.raw ?? '');
				syncTrailingBreak(el);
				// Focusing runs focusin at once in WebKit, inside this update: follow() waits for it to end.
				redrawing.add(wrap);
				try { focusCell(wrap, row, col, at.offset); } finally { redrawing.delete(wrap); }
			}
		}
		return true;
	}

	private wire(view: EditorView, wrap: HTMLElement): void {
		const cellOf = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>('[data-row]');
		/** Approximate click offset captured before focusin swaps rendered Markdown for raw text. */
		let pendingClick: { el: HTMLElement; offset: number } | null = null;
		/** Keep the note's selection in the cell being edited, so the table commands (and Alt+Enter) act on it. */
		const follow = (el: HTMLElement) => {
			if (preserveCmSelection.has(wrap)) return;
			const t = tableOf(view, wrap);
			if (!t) return;
			const { row, col } = cellPos(el);
			const line = view.state.doc.line(t.from + 1 + (row < 0 ? 0 : row + 2));
			view.dispatch({ selection: { anchor: line.from + cellStart(line.text, col) }, annotations: fromCell.of(true) });
		};
		/** follow(), but after the editor update in progress when the table is being redrawn (updateDOM). */
		const followSoon = (el: HTMLElement) => {
			if (redrawing.has(wrap)) queueMicrotask(() => { if (el.isConnected) follow(el); });
			else follow(el);
		};
		wrap.addEventListener('mousedown', (e) => {
			if (e.button !== 0 || e.detail !== 1 || e.shiftKey || e.metaKey || e.ctrlKey) { pendingClick = null; return; }
			const el = cellOf(e);
			if (!el || el.dataset.editing === 'true') { pendingClick = null; return; }
			const offset = clickOffsetInCell(el, e.clientX, e.clientY);
			pendingClick = offset !== null ? { el, offset } : null;
		}, true);
		wrap.addEventListener('focusin', (e) => {
			const el = cellOf(e);
			if (!el) return;
			// Editing a cell lets a selected block go, however the cell was reached.
			const t = tableOf(view, wrap);
			if (ranges.has(wrap) && t) selectRange(wrap, t.table, null);
			wrap.classList.add('is-editing');
			// The cell's Markdown while it has the cursor (**bold** rather than bold).
			if (el.dataset.editing !== 'true') {
				el.dataset.editing = 'true';
				el.textContent = toTyped(el.dataset.raw ?? '');
				syncTrailingBreak(el);
				if (pendingClick && pendingClick.el === el) {
					const offset = pendingClick.offset;
					pendingClick = null;
					requestAnimationFrame(() => { if (document.activeElement === el && window.getSelection()?.isCollapsed) setCellSelection(el, offset); });
				}
			}
			pendingClick = null;
			followSoon(el);
		});
		wrap.addEventListener('focusout', (e) => {
			const el = cellOf(e);
			if (!el) return;
			delete el.dataset.editing;
			el.textContent = '';
			if (el.dataset.raw) renderInlineInto(el, el.dataset.raw);
			if (!wrap.contains(e.relatedTarget as Node | null)) wrap.classList.remove('is-editing');
		});
		wrap.addEventListener('input', (e) => {
			const el = cellOf(e);
			const t = tableOf(view, wrap);
			if (!el || !t) return;
			syncTrailingBreak(el);
			const { row, col } = cellPos(el);
			// Trim to match Markdown cell parsing so trailing/leading spaces stay in the DOM cell without triggering a redraw.
			const raw = toSource(el.textContent ?? '').trim();
			if (raw === el.dataset.raw) return;
			el.dataset.raw = raw;
			const next: Table = { ...t.table, header: [...t.table.header], rows: t.table.rows.map((r) => [...r]) };
			if (row < 0) next.header[col] = raw;
			else next.rows[row]![col] = raw;
			writeTable(view, t.from, t.to, next, row, col, true);
		});
		wrap.addEventListener('keydown', (e) => {
			const el = cellOf(e);
			const t = tableOf(view, wrap);
			if (!el || !t) return;
			const { row, col } = cellPos(el);
			const cols = t.table.header.length;
			const last = t.table.rows.length - 1;
			const mod = e.metaKey || e.ctrlKey;
			const go = (r: number, c: number, offset?: number) => { e.preventDefault(); focusCell(wrap, r, c, offset); };
			const text = el.textContent ?? '';
			const caret = caretOffset(el);
			if (mod && !e.altKey && (e.key === 'z' || e.key === 'Z' || e.key === 'y')) {
				e.preventDefault();
				if (e.key === 'y' || e.shiftKey) redo(view); else undo(view);
				return;
			}
			// ⌘A with the cell's text all selected already: every cell of the table.
			if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'a' && (window.getSelection()?.toString().length ?? 0) === text.length) {
				e.preventDefault();
				selectRange(wrap, t.table, { a: { row: -1, col: 0 }, b: { row: last, col: cols - 1 } });
				return;
			}
			// Inline Markdown formatting right inside the focused cell (Bold, Italics, Highlight, Code, Strikethrough).
			if (mod && !e.altKey) {
				const k = e.key.toLowerCase();
				const mark = !e.shiftKey && k === 'b' ? '**'
					: !e.shiftKey && k === 'i' ? '*'
					: e.shiftKey && k === 'h' ? '=='
					: e.shiftKey && k === 'x' ? '~~'
					: !e.shiftKey && k === '`' ? '`'
					: null;
				if (mark) {
					e.preventDefault();
					e.stopPropagation();
					wrapCellSelection(el, mark);
					return;
				}
			}
			// Alt+Arrows: reorder the current row up/down or column left/right, matching prose line movement.
			if (e.altKey && !mod && !e.shiftKey) {
				if (e.key === 'ArrowUp' && row > 0) {
					e.preventDefault(); e.stopPropagation();
					writeTable(view, t.from, t.to, moveRow(t.table, row, row - 1), row - 1, col, false);
					return;
				}
				if (e.key === 'ArrowDown' && row >= 0 && row < last) {
					e.preventDefault(); e.stopPropagation();
					writeTable(view, t.from, t.to, moveRow(t.table, row, row + 1), row + 1, col, false);
					return;
				}
				if (e.key === 'ArrowLeft' && col > 0) {
					e.preventDefault(); e.stopPropagation();
					writeTable(view, t.from, t.to, moveColumn(t.table, col, col - 1), row, col - 1, false);
					return;
				}
				if (e.key === 'ArrowRight' && col < cols - 1) {
					e.preventDefault(); e.stopPropagation();
					writeTable(view, t.from, t.to, moveColumn(t.table, col, col + 1), row, col + 1, false);
					return;
				}
			}
			if (e.altKey || mod) return; // Alt+Enter and the like: the table commands, through the app's keys.
			// Shift and an arrow from the cell's edge (up and down always): select this cell and the next.
			const step = STEPS[e.key];
			if (e.shiftKey && step) {
				const edge = step[0] !== 0 || (step[1] < 0 ? focusOffset(el) === 0 : focusOffset(el) === text.length);
				if (!edge) return; // selecting the cell's text
				e.preventDefault();
				const to = { row: Math.max(-1, Math.min(last, row + step[0])), col: Math.max(0, Math.min(cols - 1, col + step[1])) };
				selectRange(wrap, t.table, { a: { row, col }, b: to });
				return;
			}
			switch (e.key) {
				case 'Tab':
					if (e.shiftKey) {
						if (col > 0) go(row, col - 1);
						else if (row > -1) go(row - 1, cols - 1);
						else e.preventDefault();
					} else if (col < cols - 1) go(row, col + 1);
					else if (row < last) go(row + 1, 0);
					else { e.preventDefault(); writeTable(view, t.from, t.to, addRow(t.table, row), row + 1, 0, false); }
					return;
				case 'Enter':
					if (e.shiftKey) {
						e.preventDefault();
						insertCellBreak(el);
						return;
					}
					if (row < last) go(row + 1, col, 0);
					else if (row === last && t.table.rows.length > 1 && t.table.rows[row]!.every((c) => c === '')) {
						// Pressing Enter on an empty trailing row cleans it up and exits smoothly below the table.
						e.preventDefault();
						const trimmed = deleteRow(t.table, row);
						replaceTable(view, t, trimmed);
						leave(view, { from: t.from, to: t.to - 1 }, 'after');
					} else {
						e.preventDefault();
						writeTable(view, t.from, t.to, addRow(t.table, Math.max(row, last)), Math.max(row, last) + 1, col, false);
					}
					return;
				case 'ArrowUp':
					if (!atVerticalEdge(el, 'top')) return;
					if (row > -1) {
						const target = cellEl(wrap, row - 1, col);
						const nextText = toTyped(target?.dataset.raw ?? '');
						go(row - 1, col, verticalCellOffset(text, caret, nextText, false));
					} else { e.preventDefault(); leave(view, t, 'before'); }
					return;
				case 'ArrowDown':
					if (!atVerticalEdge(el, 'bottom')) return;
					if (row < last) {
						const target = cellEl(wrap, row + 1, col);
						const nextText = toTyped(target?.dataset.raw ?? '');
						go(row + 1, col, verticalCellOffset(text, caret, nextText, true));
					} else { e.preventDefault(); leave(view, t, 'after'); }
					return;
				case 'ArrowLeft':
					if (caret > 0 || window.getSelection()?.isCollapsed === false) return;
					if (col > 0) go(row, col - 1);
					else if (row > -1) go(row - 1, cols - 1);
					else { e.preventDefault(); leave(view, t, 'before'); }
					return;
				case 'ArrowRight':
					if (caret < text.length || window.getSelection()?.isCollapsed === false) return;
					if (col < cols - 1) go(row, col + 1, 0);
					else if (row < last) go(row + 1, 0, 0);
					else { e.preventDefault(); leave(view, t, 'after'); }
					return;
				case 'Escape':
					e.preventDefault();
					leave(view, t, 'after');
					return;
			}
		});
		this.wireRange(view, wrap, cellOf);
		this.wireHandles(view, wrap, cellOf);
		// The mouse's way to grow it: + at the right edge (a column) and at the foot (a row), focusing the new cell.
		const grow = (cls: string, title: string, run: (t: { from: number; to: number; table: Table }) => void) => {
			const b = wrap.appendChild(document.createElement('button'));
			b.className = `cm-table-add ${cls}`;
			b.type = 'button';
			b.textContent = '+';
			b.title = title;
			b.setAttribute('aria-label', title);
			b.tabIndex = -1;
			b.addEventListener('mousedown', (e) => {
				e.preventDefault();
				e.stopPropagation();
				const t = tableOf(view, wrap);
				if (t) run(t);
			});
		};
		grow('cm-table-add-column', 'Add a column', (t) => {
			const next = addColumn(t.table, t.table.header.length - 1);
			writeTable(view, t.from, t.to, next, -1, next.header.length - 1, false);
		});
		grow('cm-table-add-row', 'Add a row', (t) => {
			const next = addRow(t.table, t.table.rows.length - 1);
			writeTable(view, t.from, t.to, next, next.rows.length - 1, 0, false);
		});
	}

	/**
	 * Row and column handles: a grip on the table's edge beside the cell under the pointer. Click or right-click one
	 * to select its row or column; drag it to move them. While dragging, what moves is dimmed and a line shows where
	 * it will go (no line where dropping changes nothing); Esc cancels, and a wide table scrolls at its edges.
	 */
	private wireHandles(view: EditorView, wrap: HTMLElement, cellOf: (e: Event) => HTMLElement | null): void {
		const makeHandle = (axis: 'col' | 'row') => {
			const h = wrap.appendChild(document.createElement('button'));
			h.className = `cm-table-handle cm-table-${axis}-handle`;
			h.type = 'button';
			h.tabIndex = -1;
			const what = axis === 'col' ? 'column' : 'row';
			h.title = `Drag to move this ${what}; click to select it`;
			h.setAttribute('aria-label', `Move or select this ${what}`);
			setIcon(h, axis === 'col' ? 'grip-horizontal' : 'grip-vertical');
			return h;
		};
		const colHandle = makeHandle('col');
		const rowHandle = makeHandle('row');

		const dropLine = wrap.appendChild(document.createElement('div'));
		dropLine.className = 'cm-table-drop-line';
		dropLine.setAttribute('aria-hidden', 'true');

		let dragging = false;
		const hideHandles = () => {
			if (dragging) return;
			colHandle.classList.remove('is-visible');
			rowHandle.classList.remove('is-visible');
		};
		const positionFor = (el: HTMLElement) => {
			if (dragging) return;
			const table = wrap.querySelector('table');
			if (!table) return;
			const wr = wrap.getBoundingClientRect();
			const tr = table.getBoundingClientRect();
			const er = el.getBoundingClientRect();
			if (!er.width && !er.height) return;
			const { row, col } = cellPos(el);
			// On the table's own edges, centred on the cell's column and row.
			colHandle.dataset.handleCol = String(col);
			colHandle.style.left = `${Math.round((er.left + er.right) / 2 - wr.left)}px`;
			colHandle.style.top = `${Math.round(tr.top - wr.top)}px`;
			colHandle.classList.add('is-visible');
			if (row >= 0) {
				rowHandle.dataset.handleRow = String(row);
				rowHandle.style.top = `${Math.round((er.top + er.bottom) / 2 - wr.top)}px`;
				rowHandle.style.left = `${Math.round(tr.left - wr.left)}px`;
				rowHandle.classList.add('is-visible');
			} else {
				rowHandle.classList.remove('is-visible');
			}
		};

		const EDGE = 14;
		const updateHandlesAt = (e: MouseEvent) => {
			if (dragging || document.body.classList.contains('is-touch')) return;
			const target = e.target instanceof Element ? e.target : null;
			if (target?.closest('.cm-table-handle')) return;
			const table = wrap.querySelector('table');
			if (!table) { hideHandles(); return; }
			const wr = wrap.getBoundingClientRect();
			const tr = table.getBoundingClientRect();
			const nearTop = e.clientY >= tr.top - EDGE && e.clientY <= tr.top + EDGE && e.clientX >= tr.left && e.clientX <= tr.right;
			const nearLeft = e.clientX >= tr.left - EDGE && e.clientX <= tr.left + EDGE && e.clientY >= tr.top && e.clientY <= tr.bottom;
			let showCol = false;
			if (nearTop) {
				const th = [...table.querySelectorAll<HTMLElement>('thead th')].find((c) => {
					const r = c.getBoundingClientRect();
					return e.clientX >= r.left && e.clientX <= r.right;
				});
				if (th) {
					const r = th.getBoundingClientRect();
					colHandle.dataset.handleCol = String(cellPos(th).col);
					colHandle.style.left = `${Math.round((r.left + r.right) / 2 - wr.left)}px`;
					colHandle.style.top = `${Math.round(tr.top - wr.top)}px`;
					colHandle.classList.add('is-visible');
					showCol = true;
				}
			}
			if (!showCol) colHandle.classList.remove('is-visible');
			let showRow = false;
			if (nearLeft) {
				const bodyRow = [...table.querySelectorAll<HTMLElement>('tbody tr')].find((r) => {
					const b = r.getBoundingClientRect();
					return e.clientY >= b.top && e.clientY <= b.bottom;
				});
				if (bodyRow) {
					const b = bodyRow.getBoundingClientRect();
					const first = bodyRow.querySelector<HTMLElement>('td');
					if (first) {
						rowHandle.dataset.handleRow = String(cellPos(first).row);
						rowHandle.style.top = `${Math.round((b.top + b.bottom) / 2 - wr.top)}px`;
						rowHandle.style.left = `${Math.round(tr.left - wr.left)}px`;
						rowHandle.classList.add('is-visible');
						showRow = true;
					}
				}
			}
			if (!showRow) rowHandle.classList.remove('is-visible');
		};

		wrap.addEventListener('focusin', (e) => {
			if (!document.body.classList.contains('is-touch')) return;
			const el = cellOf(e);
			if (el) positionFor(el);
		});
		wrap.addEventListener('mousemove', updateHandlesAt, { passive: true });
		wrap.addEventListener('mouseover', (e) => {
			if (e.clientX === 0 && e.clientY === 0) { const el = cellOf(e); if (el) positionFor(el); }
			else updateHandlesAt(e);
		});
		wrap.addEventListener('mouseleave', hideHandles);
		wrap.addEventListener('focusout', (e) => {
			if (!wrap.contains(e.relatedTarget as Node | null)) hideHandles();
		});
		wrap.querySelector('.cm-table-scroll')?.addEventListener('scroll', () => {
			if (document.body.classList.contains('is-touch')) {
				const active = document.activeElement instanceof HTMLElement && wrap.contains(document.activeElement)
					? document.activeElement.closest<HTMLElement>('[data-row]')
					: null;
				if (active) { positionFor(active); return; }
			}
			hideHandles();
		}, { passive: true });

		const selectWhole = (axis: 'col' | 'row', i: number) => {
			const t = tableOf(view, wrap);
			if (!t) return;
			if (axis === 'col') selectRange(wrap, t.table, { a: { row: -1, col: i }, b: { row: t.table.rows.length - 1, col: i } });
			else if (i >= 0 && i < t.table.rows.length) selectRange(wrap, t.table, { a: { row: i, col: 0 }, b: { row: i, col: t.table.header.length - 1 } });
		};

		const startDrag = (axis: 'col' | 'row', handle: HTMLElement, src: number, e: MouseEvent) => {
			const horizontal = axis === 'col';
			const start = horizontal ? e.clientX : e.clientY;
			const scroller = wrap.querySelector<HTMLElement>('.cm-table-scroll');
			const items = () => [...wrap.querySelectorAll<HTMLElement>(horizontal ? 'thead th' : 'tbody tr')];
			const moving = [...wrap.querySelectorAll<HTMLElement>(horizontal ? `[data-col="${src}"]` : `tbody tr:nth-child(${src + 1}) > *`)];
			let moved = false;
			/** The gap the pointer is nearest: 0 before the first, n after the last. */
			let gap = src;
			const finish = (apply: boolean) => {
				document.removeEventListener('mousemove', onMove, true);
				document.removeEventListener('mouseup', onUp, true);
				document.removeEventListener('keydown', onKey, true);
				dragging = false;
				handle.classList.remove('is-dragging');
				wrap.classList.remove('is-moving-part');
				document.body.classList.remove('is-dragging-table-part');
				for (const c of moving) c.classList.remove('is-moving');
				dropLine.classList.remove('is-visible');
				if (!apply) return;
				if (!moved) { selectWhole(axis, src); return; }
				// Dropping in a gap past the item itself lands one index earlier, once it has left its place.
				const dest = gap > src ? gap - 1 : gap;
				const t = tableOf(view, wrap);
				if (t && dest !== src) replaceTable(view, t, horizontal ? moveColumn(t.table, src, dest) : moveRow(t.table, src, dest));
			};
			const onMove = (ev: MouseEvent) => {
				const at = horizontal ? ev.clientX : ev.clientY;
				if (!moved && Math.abs(at - start) < 4) return;
				if (!moved) {
					moved = true;
					dragging = true;
					handle.classList.add('is-dragging');
					wrap.classList.add('is-moving-part');
					document.body.classList.add('is-dragging-table-part');
					for (const c of moving) c.classList.add('is-moving');
				}
				// A wide table scrolls when a column is dragged to its edge.
				if (horizontal && scroller) {
					const sr = scroller.getBoundingClientRect();
					if (ev.clientX > sr.right - 28) scroller.scrollLeft += 14;
					else if (ev.clientX < sr.left + 28) scroller.scrollLeft -= 14;
				}
				const list = items();
				gap = list.length;
				for (let i = 0; i < list.length; i++) {
					const r = list[i]!.getBoundingClientRect();
					if (at < (horizontal ? (r.left + r.right) / 2 : (r.top + r.bottom) / 2)) { gap = i; break; }
				}
				const table = wrap.querySelector('table');
				if (!table || gap === src || gap === src + 1) { dropLine.classList.remove('is-visible'); return; }
				const wr = wrap.getBoundingClientRect();
				// The part of the table in view: a wide table scrolls, and the line stays within what shows.
				const full = table.getBoundingClientRect();
				const sr = scroller?.getBoundingClientRect() ?? full;
				const tr = { left: Math.max(full.left, sr.left), top: full.top, width: Math.min(full.right, sr.right) - Math.max(full.left, sr.left), height: full.height };
				const edge = gap === 0
					? (horizontal ? list[0]!.getBoundingClientRect().left : list[0]!.getBoundingClientRect().top)
					: (horizontal ? list[gap - 1]!.getBoundingClientRect().right : list[gap - 1]!.getBoundingClientRect().bottom);
				if (horizontal && (edge < sr.left - 1 || edge > sr.right + 1)) { dropLine.classList.remove('is-visible'); return; }
				dropLine.classList.toggle('is-vertical', horizontal);
				if (horizontal) {
					dropLine.style.left = `${Math.round(edge - wr.left)}px`;
					dropLine.style.top = `${Math.round(tr.top - wr.top)}px`;
					dropLine.style.width = '';
					dropLine.style.height = `${Math.round(tr.height)}px`;
				} else {
					dropLine.style.left = `${Math.round(tr.left - wr.left)}px`;
					dropLine.style.top = `${Math.round(edge - wr.top)}px`;
					dropLine.style.width = `${Math.round(tr.width)}px`;
					dropLine.style.height = '';
				}
				dropLine.classList.add('is-visible');
			};
			const onUp = () => finish(true);
			const onKey = (ev: KeyboardEvent) => {
				if (ev.key !== 'Escape') return;
				ev.preventDefault();
				ev.stopPropagation();
				finish(false);
			};
			document.addEventListener('mousemove', onMove, true);
			document.addEventListener('mouseup', onUp, true);
			document.addEventListener('keydown', onKey, true);
		};

		for (const [axis, handle] of [['col', colHandle], ['row', rowHandle]] as const) {
			handle.addEventListener('mousedown', (e) => {
				e.stopPropagation();
				const src = Number(axis === 'col' ? handle.dataset.handleCol : handle.dataset.handleRow);
				if (Number.isNaN(src) || src < 0) return;
				if (e.button === 2) { selectWhole(axis, src); return; }
				if (e.button !== 0) return;
				e.preventDefault();
				startDrag(axis, handle, src, e);
			});
		}
	}

	/** Blocks of cells: chosen with the mouse, then worked on from the keyboard and the clipboard. */
	private wireRange(view: EditorView, wrap: HTMLElement, cellOf: (e: Event) => HTMLElement | null): void {
		const keys = keysOf(wrap)!;
		const activeCell = () => {
			const a = document.activeElement;
			return a instanceof HTMLElement && a.dataset.row !== undefined && wrap.contains(a) ? a : null;
		};
		// Drag from one cell to another, or Shift+click from the cell being edited.
		let dragFrom: { row: number; col: number } | null = null;
		const endDrag = () => { dragFrom = null; document.removeEventListener('mouseup', endDrag, true); };
		wrap.addEventListener('mousedown', (e) => {
			const el = cellOf(e);
			if (e.button === 0 && this.onOpenLink && ((e.metaKey || e.ctrlKey) || el?.dataset.editing !== 'true')) {
				const link = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a.internal-link, a.external-link');
				const href = link?.dataset.href ?? link?.getAttribute('href') ?? '';
				if (link && href) {
					e.preventDefault();
					e.stopPropagation();
					this.onOpenLink({ type: link.classList.contains('external-link') ? 'url' : 'wiki', target: href }, e.metaKey || e.ctrlKey || e.altKey);
					return;
				}
			}
			const t = tableOf(view, wrap);
			if (!t) return;
			// Clicking empty padding around the table widget places the caret cleanly above or below the table.
			if (!el) {
				if (e.button !== 0 || (e.target as HTMLElement).closest('.cm-table-add, .cm-table-handle')) return;
				const tr = wrap.querySelector('table')?.getBoundingClientRect();
				if (!tr) return;
				e.preventDefault();
				leave(view, t, e.clientY < tr.top ? 'before' : 'after');
				return;
			}
			if (e.button === 2) {
				// A right-click in the block keeps it (for the menu); elsewhere the cell clicked is what the menu acts on.
				const r = ranges.get(wrap);
				const b = r && rangeBounds(r);
				const { row, col } = cellPos(el);
				if (b && row >= b.top && row <= b.bottom && col >= b.left && col <= b.right) e.preventDefault();
				else if (r) selectRange(wrap, t.table, null);
				return;
			}
			if (e.button !== 0) return;
			const active = activeCell();
			const from = ranges.get(wrap)?.a ?? (active ? cellPos(active) : null);
			if (e.shiftKey && from) {
				e.preventDefault();
				selectRange(wrap, t.table, { a: from, b: cellPos(el) });
				return;
			}
			if (ranges.has(wrap)) selectRange(wrap, t.table, null);
			dragFrom = cellPos(el);
			document.addEventListener('mouseup', endDrag, true);
		});
		wrap.addEventListener('mouseover', (e) => {
			const el = cellOf(e);
			if (!dragFrom || !el || !(e.buttons & 1)) { if (dragFrom && !(e.buttons & 1)) endDrag(); return; }
			const to = cellPos(el);
			if (to.row === dragFrom.row && to.col === dragFrom.col && !ranges.has(wrap)) return; // still in the first cell
			const t = tableOf(view, wrap);
			if (!t) return;
			window.getSelection()?.removeAllRanges();
			selectRange(wrap, t.table, { a: dragFrom, b: to });
		});
		// Focus leaving the table lets the block go.
		keys.addEventListener('focusout', (e) => {
			if (wrap.contains(e.relatedTarget as Node | null)) return;
			const t = tableOf(view, wrap);
			if (t) selectRange(wrap, t.table, null);
		});
		keys.addEventListener('keydown', (e) => {
			const r = ranges.get(wrap);
			const t = tableOf(view, wrap);
			if (!r || !t) return;
			const last = t.table.rows.length - 1;
			const cols = t.table.header.length;
			const fit = (row: number, col: number) => ({ row: Math.max(-1, Math.min(last, row)), col: Math.max(0, Math.min(cols - 1, col)) });
			const mod = e.metaKey || e.ctrlKey;
			const step = STEPS[e.key];
			const toCell = (p: { row: number; col: number }) => { e.preventDefault(); selectRange(wrap, t.table, null); focusCell(wrap, p.row, p.col); };
			if (mod && !e.altKey && (e.key === 'z' || e.key === 'Z' || e.key === 'y')) {
				e.preventDefault();
				if (e.key === 'y' || e.shiftKey) redo(view); else undo(view);
				return;
			}
			if (mod && !e.altKey && e.key === 'a') { e.preventDefault(); selectRange(wrap, t.table, { a: { row: -1, col: 0 }, b: { row: last, col: cols - 1 } }); return; }
			if (e.altKey || mod) return; // copy, cut and paste come as their own events
			if (step && e.shiftKey) { e.preventDefault(); selectRange(wrap, t.table, { a: r.a, b: fit(r.b.row + step[0], r.b.col + step[1]) }); return; }
			if (step) return toCell(fit(r.b.row + step[0], r.b.col + step[1]));
			switch (e.key) {
				case 'Escape': return toCell(r.a);
				case 'Enter': case 'Tab': case 'F2': return toCell(r.b);
				case 'Backspace': case 'Delete':
					// The whole table selected: delete it; otherwise empty the cells.
					e.preventDefault();
					if (wholeTable(t.table, r)) { ranges.delete(wrap); deleteTable(view, t); }
					else replaceTable(view, t, clearRange(t.table, r));
					return;
			}
			// Typing starts over in the first cell of the block, as in a spreadsheet.
			if (e.key.length === 1 && !e.isComposing) {
				toCell(r.a);
				const el = cellEl(wrap, r.a.row, r.a.col);
				if (!el) return;
				el.textContent = e.key;
				focusCell(wrap, r.a.row, r.a.col);
				el.dispatchEvent(new InputEvent('input', { bubbles: true }));
			}
		});
		const copy = (e: ClipboardEvent) => {
			const r = ranges.get(wrap);
			const t = tableOf(view, wrap);
			if (!r || !t || !e.clipboardData) return null;
			e.preventDefault();
			e.clipboardData.setData('text/plain', rangeText(t.table, r));
			e.clipboardData.setData('text/html', rangeHTML(t.table, r));
			return { r, t };
		};
		keys.addEventListener('copy', copy);
		keys.addEventListener('cut', (e) => {
			const got = copy(e);
			if (!got) return;
			if (wholeTable(got.t.table, got.r)) { ranges.delete(wrap); deleteTable(view, got.t); }
			else replaceTable(view, got.t, clearRange(got.t.table, got.r));
		});
		// Pasting cells: TSV/spreadsheet grid, Markdown table, or clean single-cell text (without stray trailing <br>).
		wrap.addEventListener('paste', (e) => {
			const text = e.clipboardData?.getData('text/plain') ?? '';
			const t = tableOf(view, wrap);
			const el = cellOf(e);
			if (!t || !text) return;
			const mdLines = text.replace(/\r\n?/g, '\n').trim().split('\n');
			const mdSpans = !text.includes('\t') && mdLines.length >= 2 ? allTables(mdLines) : [];
			const isMdTable = mdSpans.length === 1 && mdSpans[0]!.from === 0 && mdSpans[0]!.to === mdLines.length - 1;
			const r = e.target === keys ? ranges.get(wrap) : el && (text.includes('\t') || isMdTable) ? { a: cellPos(el), b: cellPos(el) } : null;
			if (r) {
				e.preventDefault();
				const cells = isMdTable ? (() => { const pt = parseTable(mdLines); return [pt.header, ...pt.rows]; })() : parseCells(text);
				const next = fillRange(t.table, r, cells);
				const { top, left } = rangeBounds(r);
				const one = cells.length === 1 && cells[0]!.length === 1;
				const block = one ? r : { a: { row: top, col: left }, b: { row: top + cells.length - 1, col: left + Math.max(...cells.map((l) => l.length)) - 1 } };
				ranges.set(wrap, block); // what was pasted stays selected
				if (document.activeElement !== keys) keys.focus({ preventScroll: true });
				replaceTable(view, t, next);
				return;
			}
			// Single-cell paste: strip a single trailing newline (common when copying a line) so it doesn't leave a stray <br>.
			if (el && /\r?\n$/.test(text)) {
				e.preventDefault();
				const clean = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
				const cur = el.textContent ?? '';
				const a = caretOffset(el);
				const b = focusOffset(el);
				const from = Math.min(a, b);
				const to = Math.max(a, b);
				el.textContent = cur.slice(0, from) + clean + cur.slice(to);
				syncTrailingBreak(el);
				setCellSelection(el, from + clean.length);
				el.dispatchEvent(new InputEvent('input', { bubbles: true }));
			}
		});
	}

	/** The editor handles nothing in the table but the right-click, for which it opens the table's menu. */
	override ignoreEvent(e: Event): boolean { return e.type !== 'contextmenu'; }
}

/** What the table's right-click menu acts on: the block of cells selected, or the cell clicked. */
export interface TableCells {
	/** More than one cell. */
	block: boolean;
	/** Whether the cells include the header row, and every column. */
	header: boolean;
	allColumns: boolean;
	/** Body rows and columns the cells cover. */
	rows: number;
	columns: number;
	/** The columns' alignment, when they all have the same one (null: none set; undefined: mixed). */
	align: Align | undefined;
	/** The cells as tab-separated text. */
	text(): string;
	clear(): void;
	/** Fill the cells from tab-separated text (one value fills them all). */
	paste(text: string): void;
	addRow(below: boolean): void;
	addColumn(right: boolean): void;
	duplicateRow(): void;
	moveRow(delta: -1 | 1): void;
	moveColumn(delta: -1 | 1): void;
	canMoveRow(delta: -1 | 1): boolean;
	canMoveColumn(delta: -1 | 1): boolean;
	sort(dir: 'asc' | 'desc'): void;
	canSort: boolean;
	deleteRows(): void;
	deleteColumns(): void;
	setAlign(align: Align): void;
	selectTable(): void;
	/** Take the whole table out of the note. */
	deleteTable(): void;
}

/** The cells a right-click on `target` in a live preview table acts on, or null when it was not on a table cell. */
export function tableCellsAt(view: EditorView, target: Element): TableCells | null {
	const wrap = target.closest<HTMLElement>('.cm-table-widget');
	if (!wrap || !view.contentDOM.contains(wrap)) return null;
	const t0 = tableOf(view, wrap);
	if (!t0) return null;
	const el = target.closest<HTMLElement>('[data-row]');
	const colHandle = target.closest<HTMLElement>('.cm-table-col-handle');
	const rowHandle = target.closest<HTMLElement>('.cm-table-row-handle');
	const held = ranges.get(wrap);
	const fromHandle: CellRange | null = colHandle?.dataset.handleCol !== undefined
		? { a: { row: -1, col: Number(colHandle.dataset.handleCol) }, b: { row: t0.table.rows.length - 1, col: Number(colHandle.dataset.handleCol) } }
		: rowHandle?.dataset.handleRow !== undefined
			? { a: { row: Number(rowHandle.dataset.handleRow), col: 0 }, b: { row: Number(rowHandle.dataset.handleRow), col: t0.table.header.length - 1 } }
			: null;
	const r: CellRange | null = held ?? fromHandle ?? (el ? { a: cellPos(el), b: cellPos(el) } : null);
	if (!r) return null;
	const b = rangeBounds(r);
	const cols = t0.table.header.length;
	const aligns = new Set(t0.table.aligns.slice(b.left, b.right + 1));
	/** Change the table; `keep`: the block stays selected (its cells are still where they were). */
	const change = (f: (t: Table) => Table, keep = true) => {
		const t = tableOf(view, wrap);
		if (!t) return;
		if (!keep) ranges.delete(wrap);
		replaceTable(view, t, f(t.table));
		if (!keep) { const now = tableOf(view, wrap); if (now) paint(wrap, now.table); }
	};
	return {
		block: b.top !== b.bottom || b.left !== b.right,
		header: b.top < 0,
		allColumns: b.left === 0 && b.right === cols - 1,
		rows: b.bottom - Math.max(0, b.top) + 1,
		columns: b.right - b.left + 1,
		align: aligns.size === 1 ? [...aligns][0] : undefined,
		text: () => { const t = tableOf(view, wrap); return t ? rangeText(t.table, r) : ''; },
		clear: () => change((t) => clearRange(t, r)),
		paste: (text) => change((t) => fillRange(t, r, parseCells(text))),
		addRow: (below) => change((t) => addRow(t, below ? b.bottom : Math.max(-1, b.top - 1)), false),
		addColumn: (right) => change((t) => addColumn(t, right ? b.right : b.left - 1), false),
		duplicateRow: () => change((t) => duplicateRow(t, b.bottom), false),
		moveRow: (delta) => change((t) => moveRow(t, b.top, b.top + delta), false),
		moveColumn: (delta) => change((t) => moveColumn(t, b.left, b.left + delta), false),
		canMoveRow: (delta) => b.top === b.bottom && b.top >= 0 && b.top + delta >= 0 && b.top + delta < t0.table.rows.length,
		canMoveColumn: (delta) => b.left === b.right && b.left + delta >= 0 && b.left + delta < cols,
		sort: (dir) => change((t) => sortByColumn(t, b.left, dir), false),
		canSort: t0.table.rows.length >= 2,
		deleteRows: () => change((t) => ({ ...t, rows: t.rows.filter((_, i) => i < b.top || i > b.bottom) }), false),
		deleteColumns: () => change((t) => { let n = t; for (let c = b.right; c >= b.left; c--) n = deleteColumn(n, c); return n; }, false),
		setAlign: (align) => change((t) => ({ ...t, aligns: t.aligns.map((a, i) => (i >= b.left && i <= b.right ? align : a)) })),
		deleteTable: () => { const t = tableOf(view, wrap); if (t) { ranges.delete(wrap); deleteTable(view, t); } },
		selectTable: () => { const t = tableOf(view, wrap); if (t) selectRange(wrap, t.table, { a: { row: -1, col: 0 }, b: { row: t.table.rows.length - 1, col: t.table.header.length - 1 } }); },
	};
}

/** Arrow keys as a step of [rows, columns]. */
const STEPS: Record<string, [number, number] | undefined> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

/** Leave the table for the line before or after it (making an empty line after a table that ends the note). */
function leave(view: EditorView, t: { from: number; to: number }, where: 'before' | 'after'): void {
	const doc = view.state.doc;
	if (where === 'before') {
		const anchor = t.from > 0 ? doc.line(t.from).to : doc.line(1).from;
		view.dispatch({ selection: { anchor }, scrollIntoView: true, annotations: fromCell.of(true) });
	} else if (t.to + 2 <= doc.lines) {
		view.dispatch({ selection: { anchor: doc.line(t.to + 2).from }, scrollIntoView: true, annotations: fromCell.of(true) });
	} else {
		const end = doc.line(t.to + 1).to;
		view.dispatch({ changes: { from: end, insert: '\n' }, selection: { anchor: end + 1 }, scrollIntoView: true, annotations: fromCell.of(true) });
	}
	view.focus();
}

/** Every table as a widget; `prev` and `changes`: the widgets before the change, whose heights the new ones keep. */
function build(state: EditorState, prev?: DecorationSet, changes?: ChangeDesc, onOpenLink?: TableLinkOpener): DecorationSet {
	const heights = new Map<number, number>();
	if (prev && changes) {
		for (const it = prev.iter(); it.value; it.next()) {
			const w = it.value.spec.widget;
			if (w instanceof TableWidget && w.height >= 0) heights.set(changes.mapPos(it.from, -1), w.height);
		}
	}
	const decos = [];
	for (const t of cachedTables(state.doc)) {
		const from = state.doc.line(t.from + 1).from;
		const to = state.doc.line(t.to + 1).to;
		decos.push(Decoration.replace({ widget: new TableWidget(docLines(state.doc, t.from, t.to).join('\n'), heights.get(from), onOpenLink), block: true }).range(from, to));
	}
	return Decoration.set(decos);
}
/**
 * The keyboard follows the note's selection into a table: when something puts the cursor in one (a table command,
 * a search result, undo), the matching cell takes the keyboard. Outer boundary positions (`from` before a top-of-note
 * table, or `to` after a bottom-of-note table) stay in CodeMirror so Return and typing work cleanly outside the table.
 */
const followSelection = ViewPlugin.fromClass(class {
	update(u: ViewUpdate) {
		if (!u.selectionSet || u.transactions.some((tr) => tr.annotation(fromCell))) return;
		const isTableEdit = u.transactions.some((tr) => tr.isUserEvent('input.table'));
		if (!u.view.hasFocus && !isTableEdit) return;
		const sel = u.state.selection.main;
		const here = tableHere(u.state);
		if (!here) return;
		const start = u.state.doc.line(here.from + 1).from;
		const end = u.state.doc.line(here.to + 1).to;
		if (sel.empty && !isTableEdit && (sel.head === start || sel.head === end)) return;
		let selectStart: number | undefined;
		let selectEnd: number | undefined;
		if (!sel.empty) {
			// Single-cell selection (e.g. /table selecting "Column 1"): focus that cell and mirror its text selection.
			const lineA = u.state.doc.lineAt(sel.from);
			const lineB = u.state.doc.lineAt(sel.to);
			if (lineA.number !== lineB.number) return;
			if (columnAt(lineA.text, sel.from - lineA.from) !== here.col) return;
			const cellFrom = cellStart(lineA.text, here.col);
			selectStart = Math.max(0, sel.from - lineA.from - cellFrom);
			selectEnd = Math.max(selectStart, sel.to - lineA.from - cellFrom);
		}
		const view = u.view;
		requestAnimationFrame(() => {
			const w = widgetAt(view, start);
			if (!w) return;
			if (selectEnd !== undefined) {
				preserveCmSelection.add(w);
				try { focusCell(w, here.row, here.col, selectStart, selectEnd); } finally { preserveCmSelection.delete(w); }
			} else {
				focusCell(w, here.row, here.col);
			}
		});
	}
});
/** Draw tables as tables in live preview, edited in place. */
export function tablePreview(onOpenLink?: TableLinkOpener): Extension {
	return [
		StateField.define<DecorationSet>({
			create: (state) => build(state, undefined, undefined, onOpenLink),
			update: (deco, tr) => (tr.docChanged ? build(tr.state, deco, tr.changes, onOpenLink) : deco),
			provide: (f) => EditorView.decorations.from(f),
		}),
		followSelection,
		enterKeys,
		tableBoundaryInput,
	];
}
