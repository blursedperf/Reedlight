/**
 * The keys at a table's edges in live preview: the arrows, Enter, Tab, Backspace and Delete on the line before or
 * after a drawn table go into it or past it, as they would across any other block (tables-editor.ts).
 */
import { type EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { parseTable } from './tables';
import { cachedTables, docLines, widgetAt } from './tables-ops';
import { focusCell, fromCell } from './tables-cells';

/** When `pos` sits right on the outer edge before (`from`) or after (`to`) a table, return that boundary. */
function tableBoundaryAt(state: EditorState, pos: number): { from: number; to: number; fromPos: number; toPos: number; side: 'before' | 'after' } | null {
	for (const t of cachedTables(state.doc)) {
		const fromPos = state.doc.line(t.from + 1).from;
		const toPos = state.doc.line(t.to + 1).to;
		if (pos === fromPos) return { ...t, fromPos, toPos, side: 'before' };
		if (pos === toPos) return { ...t, fromPos, toPos, side: 'after' };
	}
	return null;
}

/** Pick the column in `row` whose horizontal bounds best match `clientX` (0 when at line start or unmeasured). */
function columnForX(wrap: HTMLElement, row: number, clientX: number | null): number {
	if (clientX === null) return 0;
	const cells = [...wrap.querySelectorAll<HTMLElement>(`[data-row="${row}"]`)];
	if (cells.length <= 1) return 0;
	for (let i = 0; i < cells.length; i++) {
		const r = cells[i]!.getBoundingClientRect();
		if (clientX <= r.right) return i;
	}
	return cells.length - 1;
}

/**
 * Caret & editing boundaries around Live Preview tables:
 * - Return above a top-of-note table (or below a bottom-of-note table) inserts a blank line and moves the table down/up.
 * - Backspace directly below a table or Delete directly above it never merges prose into Markdown `|` syntax.
 * - Arrow keys & Tab enter cleanly from adjacent lines or top/bottom boundaries, preserving horizontal column alignment.
 */
export const enterKeys = Prec.high(keymap.of([
	{ key: 'Enter', run: handleBoundaryEnter },
	{ key: 'Backspace', run: handleBoundaryBackspace },
	{ key: 'Delete', run: handleBoundaryDelete },
	{ key: 'Tab', run: handleBoundaryTab },
	{ key: 'ArrowDown', run: (v) => enter(v, true) },
	{ key: 'ArrowUp', run: (v) => enter(v, false) },
	{ key: 'ArrowRight', run: (v) => enterEdge(v, true) },
	{ key: 'ArrowLeft', run: (v) => enterEdge(v, false) },
]));

/** Typing directly at the boundary before a top-of-note table or after a bottom-of-note table creates a prose line instead of corrupting `|`. */
export const tableBoundaryInput = EditorView.inputHandler.of((view, from, to, text) => {
	if (from !== to || !text) return false;
	const b = tableBoundaryAt(view.state, from);
	if (!b) return false;
	if (b.side === 'before') {
		view.dispatch({ changes: { from, insert: `${text}\n` }, selection: { anchor: from + text.length }, scrollIntoView: true, userEvent: 'input.type' });
		return true;
	}
	view.dispatch({ changes: { from, insert: `\n${text}` }, selection: { anchor: from + 1 + text.length }, scrollIntoView: true, userEvent: 'input.type' });
	return true;
});

function handleBoundaryEnter(view: EditorView): boolean {
	const sel = view.state.selection.main;
	if (!sel.empty) return false;
	const b = tableBoundaryAt(view.state, sel.head);
	if (!b) return false;
	if (b.side === 'before') {
		// Push the table down a line and keep the caret on the brand-new empty line above it.
		view.dispatch({ changes: { from: b.fromPos, insert: '\n' }, selection: { anchor: b.fromPos }, scrollIntoView: true, userEvent: 'input.enter' });
		return true;
	}
	// Insert a fresh empty line below a bottom-of-note table and move the caret onto it.
	view.dispatch({ changes: { from: b.toPos, insert: '\n' }, selection: { anchor: b.toPos + 1 }, scrollIntoView: true, userEvent: 'input.enter' });
	return true;
}

function handleBoundaryTab(view: EditorView): boolean {
	const sel = view.state.selection.main;
	if (!sel.empty) return false;
	const b = tableBoundaryAt(view.state, sel.head);
	if (!b) return false;
	const w = widgetAt(view, b.fromPos);
	if (!w) return false;
	if (b.side === 'before') return focusCell(w, -1, 0, 0);
	return false;
}

function handleBoundaryBackspace(view: EditorView): boolean {
	const sel = view.state.selection.main;
	if (!sel.empty) return false;
	const doc = view.state.doc;
	const b = tableBoundaryAt(view.state, sel.head);
	if (b) {
		if (b.side === 'before' && b.from === 0) return true;
		if (b.side === 'after') {
			const w = widgetAt(view, b.fromPos);
			if (!w) return false;
			const rows = b.to - b.from - 1;
			const cols = parseTable(docLines(doc, b.from, b.to)).header.length;
			return focusCell(w, rows - 1, cols - 1);
		}
		return false;
	}
	const line = doc.lineAt(sel.head);
	if (sel.head !== line.from) return false;
	for (const t of cachedTables(doc)) {
		if (line.number !== t.to + 2) continue;
		if (line.text === '') {
			// Empty line directly below table: remove it cleanly without touching the table's last row.
			if (line.number < doc.lines) {
				view.dispatch({ changes: { from: line.from, to: line.to + 1 }, selection: { anchor: line.from }, scrollIntoView: true, userEvent: 'delete.backward' });
			} else {
				view.dispatch({ changes: { from: line.from - 1, to: line.from }, selection: { anchor: line.from - 1 }, scrollIntoView: true, userEvent: 'delete.backward', annotations: fromCell.of(true) });
			}
			return true;
		}
		// Non-empty line right under the table: stop at the boundary instead of merging text onto `| ... |`.
		return true;
	}
	return false;
}

function handleBoundaryDelete(view: EditorView): boolean {
	const sel = view.state.selection.main;
	if (!sel.empty) return false;
	const doc = view.state.doc;
	const b = tableBoundaryAt(view.state, sel.head);
	if (b?.side === 'before') return true; // never strip the table's leading pipe
	const line = doc.lineAt(sel.head);
	if (sel.head !== line.to) return false;
	for (const t of cachedTables(doc)) {
		if (line.number !== t.from) continue;
		if (line.text === '') {
			// Empty line directly above table: pull the table up 1 line without trapping the caret inside it.
			view.dispatch({ changes: { from: line.from, to: line.to + 1 }, selection: { anchor: line.from }, scrollIntoView: true, userEvent: 'delete.forward', annotations: fromCell.of(true) });
			return true;
		}
		// Non-empty line right above the table: stop at the boundary instead of merging `| Header |` onto this line.
		return true;
	}
	return false;
}

function enterEdge(view: EditorView, right: boolean): boolean {
	const sel = view.state.selection.main;
	if (!sel.empty) return false;
	const doc = view.state.doc;
	const b = tableBoundaryAt(view.state, sel.head);
	if (b) {
		const w = widgetAt(view, b.fromPos);
		if (!w) return false;
		if (right && b.side === 'before') return focusCell(w, -1, 0, 0);
		if (!right && b.side === 'after') {
			const rows = b.to - b.from - 1;
			const cols = parseTable(docLines(doc, b.from, b.to)).header.length;
			return focusCell(w, rows - 1, cols - 1);
		}
		return false;
	}
	const line = doc.lineAt(sel.head);
	if (right ? sel.head !== line.to : sel.head !== line.from) return false;
	const tables = cachedTables(doc);
	for (const t of tables) {
		if (right && line.number === t.from) {
			const w = widgetAt(view, doc.line(t.from + 1).from);
			return w ? focusCell(w, -1, 0, 0) : false;
		}
		if (!right && line.number === t.to + 2) {
			const w = widgetAt(view, doc.line(t.from + 1).from);
			if (!w) return false;
			const rows = t.to - t.from - 1;
			const cols = parseTable(docLines(doc, t.from, t.to)).header.length;
			return focusCell(w, rows - 1, cols - 1);
		}
	}
	return false;
}

function enter(view: EditorView, down: boolean): boolean {
	const sel = view.state.selection.main;
	if (!sel.empty) return false;
	const doc = view.state.doc;
	const b = tableBoundaryAt(view.state, sel.head);
	if (b) {
		const w = widgetAt(view, b.fromPos);
		if (!w) return false;
		if (down && b.side === 'before') return focusCell(w, -1, 0, 0);
		if (!down && b.side === 'after') {
			const rows = b.to - b.from - 1;
			return focusCell(w, rows - 1, 0);
		}
		return false;
	}
	const tables = cachedTables(doc);
	if (!tables.length) return false;
	const line = doc.lineAt(sel.head);
	const target = view.moveVertically(sel, down).head;
	const caretX = sel.head > line.from ? (view.coordsAtPos(sel.head)?.left ?? null) : null;
	for (const t of tables) {
		const from = doc.line(t.from + 1).from;
		const to = doc.line(t.to + 1).to;
		const crosses = down ? sel.head < from && target >= from : sel.head > to && target <= to;
		if (!crosses) continue;
		const w = widgetAt(view, from);
		if (!w) return false;
		const rows = t.to - t.from - 1; // body rows
		const targetRow = down ? -1 : rows - 1;
		const col = columnForX(w, targetRow, caretX);
		return focusCell(w, targetRow, col, down ? 0 : undefined);
	}
	return false;
}
