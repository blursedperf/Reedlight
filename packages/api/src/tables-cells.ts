/**
 * The cells of a table drawn in live preview: each is edited in place (contenteditable), and these find, focus and
 * measure them, and turn what is typed into a cell's Markdown and back (tables-editor.ts).
 */
import { Annotation } from '@codemirror/state';

/** A cell's Markdown as typed into it: non-breaking spaces normalize, line breaks become <br>, and | stays text. */
export const toSource = (typed: string) => typed.replace(/\u00a0/g, ' ').replace(/\r\n?/g, '\n').replace(/\n/g, '<br>').replace(/(?<!\\)\|/g, '\\|');

/** A cell's Markdown as shown while editing it (<br> shows as a line break, \| shows as |). */
export const toTyped = (raw: string) => raw.replace(/<br\s*\/?>/gi, '\n').replace(/\\\|/g, '|');

export const cellEl = (wrap: HTMLElement, row: number, col: number) => wrap.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`);

export const cellPos = (el: HTMLElement) => ({ row: Number(el.dataset.row), col: Number(el.dataset.col) });

export function focusCell(wrap: HTMLElement, row: number, col: number, offset?: number, selectEnd?: number): boolean {
	const el = cellEl(wrap, row, col);
	if (!el) return false;
	el.focus({ preventScroll: true });
	el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	const text = el.firstChild;
	const sel = window.getSelection();
	if (sel) {
		const r = document.createRange();
		if (text && text.nodeType === Node.TEXT_NODE) {
			const len = text.textContent!.length;
			const start = Math.max(0, Math.min(offset ?? len, len));
			r.setStart(text, start);
			if (selectEnd !== undefined) r.setEnd(text, Math.max(start, Math.min(selectEnd, len)));
			else r.collapse(true);
		} else {
			r.selectNodeContents(el);
			if (selectEnd === undefined) r.collapse(offset === 0);
		}
		sel.removeAllRanges();
		sel.addRange(r);
	}
	return true;
}

/** Set the text selection inside a plain-text cell element by character offsets. */
export function setCellSelection(el: HTMLElement, start: number, end = start): void {
	const text = el.firstChild;
	const sel = window.getSelection();
	if (!sel) return;
	const r = document.createRange();
	if (text && text.nodeType === Node.TEXT_NODE) {
		const len = text.textContent!.length;
		r.setStart(text, Math.max(0, Math.min(start, len)));
		r.setEnd(text, Math.max(0, Math.min(end, len)));
	} else {
		r.selectNodeContents(el);
		r.collapse(start === 0);
	}
	sel.removeAllRanges();
	sel.addRange(r);
}

/** Keep a trailing <br data-sentinel> on cells ending with "\n" so Chromium paints the empty new line for the caret. */
export function syncTrailingBreak(el: HTMLElement): void {
	const text = el.textContent ?? '';
	const existing = el.querySelector<HTMLBRElement>('br[data-sentinel]');
	if (text.endsWith('\n')) {
		if (!existing) {
			const br = document.createElement('br');
			br.dataset.sentinel = 'true';
			el.appendChild(br);
		} else if (el.lastChild !== existing) {
			el.appendChild(existing);
		}
	} else if (existing) {
		existing.remove();
	}
}

/** Insert a literal newline (`\n` → `<br>` in Markdown) at the caret in a focused cell. */
export function insertCellBreak(el: HTMLElement): void {
	const text = el.textContent ?? '';
	const a = caretOffset(el);
	const b = focusOffset(el);
	const from = Math.min(a, b);
	const to = Math.max(a, b);
	el.textContent = `${text.slice(0, from)}\n${text.slice(to)}`;
	syncTrailingBreak(el);
	setCellSelection(el, from + 1);
	el.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

/** Whether the collapsed caret sits on the top or bottom visual line of a cell (handles wrapped & multi-line cells). */
export function atVerticalEdge(el: HTMLElement, edge: 'top' | 'bottom'): boolean {
	const text = el.textContent ?? '';
	if (!text) return true;
	const sel = window.getSelection();
	if (!sel || !sel.rangeCount || !sel.isCollapsed) return true;
	const caret = caretOffset(el);
	// Explicit line breaks (<br> → \n) are authoritative even when the caret sits on a trailing empty line.
	if (edge === 'top' && text.slice(0, caret).includes('\n')) return false;
	if (edge === 'bottom' && text.slice(caret).includes('\n')) return false;
	const caretRange = sel.getRangeAt(0);
	const caretRect = caretRange.getBoundingClientRect();
	if (!caretRect.height) return true;
	const full = document.createRange();
	full.selectNodeContents(el);
	const rects = Array.from(full.getClientRects()).filter((r) => r.height > 0);
	if (rects.length <= 1) return true;
	const tolerance = Math.max(3, caretRect.height * 0.4);
	if (edge === 'top') {
		const minTop = Math.min(...rects.map((r) => r.top));
		return caretRect.top <= minTop + tolerance;
	}
	const maxBottom = Math.max(...rects.map((r) => r.bottom));
	return caretRect.bottom >= maxBottom - tolerance;
}

/** Character offset in `targetText` on its first (`down`) or last (`!down`) line, preserving horizontal column offset. */
export function verticalCellOffset(sourceText: string, caret: number, targetText: string, down: boolean): number {
	const lineStart = sourceText.lastIndexOf('\n', Math.max(0, caret - 1)) + 1;
	const colOffset = Math.max(0, caret - lineStart);
	if (down) {
		const nl = targetText.indexOf('\n');
		const firstLen = nl === -1 ? targetText.length : nl;
		return Math.min(colOffset, firstLen);
	}
	const lastNl = targetText.lastIndexOf('\n');
	if (lastNl === -1) return Math.min(colOffset, targetText.length);
	return lastNl + 1 + Math.min(colOffset, targetText.length - lastNl - 1);
}

/** Approximate plain-text character offset for a pointer click inside a rendered cell before raw Markdown replaces it. */
export function clickOffsetInCell(el: HTMLElement, x: number, y: number): number | null {
	const raw = toTyped(el.dataset.raw ?? '');
	if (!raw) return 0;
	const visible = el.textContent ?? '';
	if (!visible) return 0;
	let node: Node | null = null;
	let offset = 0;
	const doc = document as Document & {
		caretRangeFromPoint?: (px: number, py: number) => Range | null;
		caretPositionFromPoint?: (px: number, py: number) => { offsetNode: Node; offset: number } | null;
	};
	if (doc.caretRangeFromPoint) {
		const r = doc.caretRangeFromPoint(x, y);
		if (r && el.contains(r.startContainer)) { node = r.startContainer; offset = r.startOffset; }
	} else if (doc.caretPositionFromPoint) {
		const pos = doc.caretPositionFromPoint(x, y);
		if (pos && el.contains(pos.offsetNode)) { node = pos.offsetNode; offset = pos.offset; }
	}
	if (!node) return null;
	const before = document.createRange();
	before.selectNodeContents(el);
	before.setEnd(node, offset);
	const visOffset = before.toString().length;
	if (raw === visible) return visOffset;
	// Proportional mapping keeps the caret near where the user clicked even when Markdown marks expand the string.
	return Math.round((visOffset / Math.max(1, visible.length)) * raw.length);
}

/** Where the moving end of the selection (the end Shift+arrow moves) is in a focused cell's text. */
export function focusOffset(el: HTMLElement): number {
	const sel = window.getSelection();
	if (!sel || !sel.rangeCount || !el.contains(sel.focusNode)) return el.textContent?.length ?? 0;
	const r = document.createRange();
	r.selectNodeContents(el);
	r.setEnd(sel.focusNode!, sel.focusOffset);
	return r.toString().length;
}

/** Where the caret is in a focused cell's text. */
export function caretOffset(el: HTMLElement): number {
	const sel = window.getSelection();
	if (!sel || !sel.rangeCount || !el.contains(sel.anchorNode)) return el.textContent?.length ?? 0;
	const r = document.createRange();
	r.selectNodeContents(el);
	r.setEnd(sel.anchorNode!, sel.anchorOffset);
	return r.toString().length;
}

/** A change made from a cell (typing, or the selection following the cell): the cell keeps the keyboard. */
export const fromCell = Annotation.define<boolean>();
