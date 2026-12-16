/**
 * Table commands on a note's Markdown: where the cursor's table is, the operations of TableOp, and the source-mode
 * Tab keys (tables-editor.ts draws the table in live preview).
 */
import { type ChangeSpec, type EditorState, type Extension, Prec, type Text } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { addColumn, addRow, allTables, type CellRange, cellStart, columnAt, deleteColumn, deleteRow, duplicateRow, formatTable, moveColumn, moveRow, parseTable, rangeBounds, sortByColumn, type Table } from './tables';

export type TableOp =
	| 'row-below' | 'row-above' | 'column-right' | 'column-left'
	| 'delete-row' | 'delete-column' | 'delete-table' | 'format'
	| 'move-row-up' | 'move-row-down' | 'move-column-left' | 'move-column-right'
	| 'duplicate-row' | 'sort-asc' | 'sort-desc'
	| 'next-cell' | 'previous-cell';

interface Here { from: number; to: number; table: Table; row: number; col: number }

const tableRangeCache = new WeakMap<Text, { from: number; to: number }[]>();

/** Cached 0-based line spans of every Markdown table in `doc`. */
export function cachedTables(doc: Text): { from: number; to: number }[] {
	let cached = tableRangeCache.get(doc);
	if (!cached) {
		cached = allTables(doc.toString().split('\n'));
		tableRangeCache.set(doc, cached);
	}
	return cached;
}

/** Find the cached table span containing 0-based line `lineIndex`, if any. */
export function findTableRange(doc: Text, lineIndex: number): { from: number; to: number } | null {
	for (const t of cachedTables(doc)) {
		if (lineIndex < t.from) break;
		if (lineIndex <= t.to) return t;
	}
	return null;
}

/** Read lines `from..to` (0-based, inclusive) directly from `doc`. */
export function docLines(doc: Text, from: number, to: number): string[] {
	const out: string[] = [];
	for (let i = from; i <= to; i++) out.push(doc.line(i + 1).text);
	return out;
}

/** The table at the cursor: its lines (0-based), contents, and the cell (row -1 for the header). */
export function tableHere(state: EditorState): Here | null {
	const line = state.doc.lineAt(state.selection.main.head);
	if (!line.text.includes('|')) return null;
	const n = line.number - 1;
	const at = findTableRange(state.doc, n);
	if (!at) return null;
	const table = parseTable(docLines(state.doc, at.from, at.to));
	const row = n === at.from || n === at.from + 1 ? -1 : n - at.from - 2;
	const col = Math.min(table.header.length - 1, columnAt(line.text, state.selection.main.head - line.from));
	return { ...at, table, row, col };
}

/**
 * The changes that turn lines `from`..`to` (0-based) into `text`: only the characters that differ, line by line where
 * the line count is the same, so undo history and anything mapped through the change (marks, the scroll anchor) move
 * no more than the edit did.
 */
export function tableChanges(doc: Text, from: number, to: number, text: string[]): ChangeSpec[] {
	const diff = (start: number, old: string, next: string): ChangeSpec[] => {
		let a = 0;
		while (a < old.length && a < next.length && old[a] === next[a]) a++;
		let b = 0;
		while (b < old.length - a && b < next.length - a && old[old.length - 1 - b] === next[next.length - 1 - b]) b++;
		return a === old.length && a === next.length ? [] : [{ from: start + a, to: start + old.length - b, insert: next.slice(a, next.length - b) }];
	};
	if (to - from + 1 === text.length) return text.flatMap((l, i) => { const line = doc.line(from + i + 1); return diff(line.from, line.text, l); });
	const start = doc.line(from + 1).from;
	return diff(start, doc.sliceString(start, doc.line(to + 1).to), text.join('\n'));
}

/**
 * Take the table on lines `from`..`to` (0-based) out of the note, with a blank line around it when there was one on
 * each side (so the paragraphs either side stay one blank line apart), and put the cursor where it was.
 */
export function deleteTable(view: EditorView, t: { from: number; to: number }): void {
	const doc = view.state.doc;
	const blank = (n: number) => n >= 1 && n <= doc.lines && doc.line(n).text.trim() === '';
	let start = doc.line(t.from + 1).from;
	let end = doc.line(t.to + 1).to;
	if (t.to + 2 <= doc.lines) end += 1; // the line break after it
	else if (t.from > 0) start -= 1; // the last lines of the note: the line break before it
	if (blank(t.from) && blank(t.to + 2)) end = Math.min(doc.length, doc.line(t.to + 2).to + 1);
	view.dispatch({ changes: { from: start, to: end }, selection: { anchor: start }, userEvent: 'delete.table' });
	view.focus();
}

/** Whether a range is every cell of the table. */
export const wholeTable = (t: Table, r: CellRange) => {
	const b = rangeBounds(r);
	return b.top === -1 && b.bottom === t.rows.length - 1 && b.left === 0 && b.right === t.header.length - 1;
};

/** Write `t` over lines `from`..`to` and put the cursor in cell (`row`, `col`) (row -1: the header). */
function write(view: EditorView, from: number, to: number, t: Table, row: number, col: number): void {
	const doc = view.state.doc;
	const text = formatTable(t);
	const start = doc.line(from + 1).from;
	const lineNo = row < 0 ? 0 : row + 2;
	const before = text.slice(0, lineNo).reduce((sum, l) => sum + l.length + 1, 0);
	const anchor = start + before + cellStart(text[lineNo]!, col);
	view.dispatch({ changes: tableChanges(doc, from, to, text), selection: { anchor }, scrollIntoView: true, userEvent: 'input.table' });
}

/** Do `op` on the table at the cursor; false when the cursor is not in one. */
export function tableOp(view: EditorView, op: TableOp): boolean {
	const h = tableHere(view.state);
	if (!h) return false;
	const { from, to, table: t, row, col } = h;
	const cols = t.header.length;
	switch (op) {
		case 'row-below': write(view, from, to, addRow(t, row), row + 1, col); break;
		case 'row-above': write(view, from, to, addRow(t, Math.max(-1, row - 1)), Math.max(0, row), col); break;
		case 'column-right': write(view, from, to, addColumn(t, col), row, col + 1); break;
		case 'column-left': write(view, from, to, addColumn(t, col - 1), row, col); break;
		case 'delete-row': if (row >= 0) write(view, from, to, deleteRow(t, row), Math.min(row, t.rows.length - 2), col); break;
		case 'delete-column': if (cols > 1) write(view, from, to, deleteColumn(t, col), row, Math.min(col, cols - 2)); break;
		case 'delete-table': deleteTable(view, h); break;
		case 'format': write(view, from, to, t, row, col); break;
		case 'move-row-up': if (row > 0) write(view, from, to, moveRow(t, row, row - 1), row - 1, col); break;
		case 'move-row-down': if (row >= 0 && row < t.rows.length - 1) write(view, from, to, moveRow(t, row, row + 1), row + 1, col); break;
		case 'move-column-left': if (col > 0) write(view, from, to, moveColumn(t, col, col - 1), row, col - 1); break;
		case 'move-column-right': if (col < cols - 1) write(view, from, to, moveColumn(t, col, col + 1), row, col + 1); break;
		case 'duplicate-row': if (row >= 0) write(view, from, to, duplicateRow(t, row), row + 1, col); break;
		case 'sort-asc': write(view, from, to, sortByColumn(t, col, 'asc'), row, col); break;
		case 'sort-desc': write(view, from, to, sortByColumn(t, col, 'desc'), row, col); break;
		case 'next-cell':
			if (col < cols - 1) write(view, from, to, t, row, col + 1);
			else if (row < t.rows.length - 1) write(view, from, to, t, row + 1, 0);
			else write(view, from, to, addRow(t, row), row + 1, 0); // past the last cell: a new row
			break;
		case 'previous-cell':
			if (col > 0) write(view, from, to, t, row, col - 1);
			else if (row > -1) write(view, from, to, t, row - 1, cols - 1);
			else write(view, from, to, t, row, col);
			break;
	}
	return true;
}

/** Tab and Shift+Tab in a table: the next and previous cell. Elsewhere they do what they did. */
export function tableKeymap(): Extension {
	return Prec.high(keymap.of([
		{
			key: 'Tab',
			run: (v) => {
				const h = tableHere(v.state);
				if (!h) return false;
				const sel = v.state.selection.main;
				// In live preview, sitting at the outer boundary before/after a table is handled by enterKeys.
				if (sel.empty && (sel.head === v.state.doc.line(h.from + 1).from || sel.head === v.state.doc.line(h.to + 1).to) && widgetAt(v, v.state.doc.line(h.from + 1).from)) return false;
				return tableOp(v, 'next-cell');
			},
		},
		{
			key: 'Shift-Tab',
			run: (v) => {
				const h = tableHere(v.state);
				if (!h) return false;
				const sel = v.state.selection.main;
				if (sel.empty && (sel.head === v.state.doc.line(h.from + 1).from || sel.head === v.state.doc.line(h.to + 1).to) && widgetAt(v, v.state.doc.line(h.from + 1).from)) return false;
				return tableOp(v, 'previous-cell');
			},
		},
	]));
}

/** The widget drawing the table that starts at `pos`, if it is on screen. */
export function widgetAt(view: EditorView, pos: number): HTMLElement | null {
	for (const w of view.contentDOM.querySelectorAll<HTMLElement>('.cm-table-widget')) {
		try { if (view.posAtDOM(w) === pos) return w; } catch { /* not in the view */ }
	}
	return null;
}
