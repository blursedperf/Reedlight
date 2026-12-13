/**
 * The menu key, or Shift+F10: the right-click menu of what has the keyboard. A Mac keyboard has neither key
 * by default, and Windows and Linux would open the system's menu for some things, not the app's. In the text
 * the menu opens at the cursor, on the word there (its spelling fixes), the table cell, or the embed. The menu's
 * first item takes the keyboard; Escape gives it back.
 */
import { EditorView } from '@codemirror/view';

/** Whether `e` asks for the menu of what has the keyboard. */
export function isMenuKey(e: KeyboardEvent): boolean {
	if (e.key === 'ContextMenu') return !e.altKey && !e.ctrlKey && !e.metaKey;
	return e.key === 'F10' && e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey;
}

/** Where, and on what, a menu asked for from the keyboard opens: at the cursor in the text, else under the control. */
export function menuPlace(at: HTMLElement): { target: Element; x: number; y: number } {
	const view = EditorView.findFromDOM(at);
	if (view && view.contentDOM.contains(at)) {
		const head = view.state.selection.main.head;
		const c = view.coordsAtPos(head) ?? view.coordsAtPos(head, -1);
		if (c) {
			const y = (c.top + c.bottom) / 2;
			// The element under the cursor, preferring a word marked as misspelt on either side of it.
			const sides = [document.elementFromPoint(c.left - 2, y), document.elementFromPoint(c.left + 2, y)].filter((el): el is Element => !!el && view.contentDOM.contains(el));
			const target = sides.find((el) => el.closest('.cm-misspelled')) ?? sides[0] ?? view.contentDOM;
			// The middle of the line: where the editor's menu looks for the word, link or embed it is on.
			return { target, x: c.left, y };
		}
		return { target: view.contentDOM, x: view.contentDOM.getBoundingClientRect().left, y: view.contentDOM.getBoundingClientRect().top };
	}
	const r = at.getBoundingClientRect();
	return { target: at, x: r.left + Math.min(r.width / 2, 24), y: r.bottom };
}

export function registerContextKey(win: Window = window): void {
	const doc = win.document;
	win.addEventListener('keydown', (e) => {
		if (e.defaultPrevented || !isMenuKey(e)) return;
		const at = doc.activeElement as HTMLElement | null;
		if (!at || at === doc.body || at.closest('.menu')) return;
		// A plain field's own menu (cut, copy, paste) is the system's: left to it.
		if ((at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement || at instanceof HTMLSelectElement) && !EditorView.findFromDOM(at)) return;
		const { target, x, y } = menuPlace(at);
		e.preventDefault();
		e.stopPropagation();
		const before = new Set(doc.querySelectorAll('.menu'));
		target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }));
		// The menu that opened (if one did) takes the keyboard at its first item.
		win.setTimeout(() => {
			const menu = [...doc.querySelectorAll<HTMLElement>('.menu')].find((m) => !before.has(m));
			menu?.querySelector<HTMLElement>('.menu-item:not(.is-disabled):not(.is-label)')?.focus();
		}, 0);
	});
}
