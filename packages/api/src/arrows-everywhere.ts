/**
 * The arrow keys everywhere: what a control, a list or a view does not take itself goes to the nearest control in the
 * arrow's direction, in the same pane first, then across the window (the tabs, the Jetty, the sidebars, the status bar).
 * So no control is a dead end. Text, sliders and dates keep the arrows they use, and a page scrolls first.
 */
import type { App } from './app';
import { type ArrowKey, ARROWS, FOCUSABLE, focusStop, nearestInDirection, usable } from './arrow-keys';
import { topModal } from './ui';
import type { WorkspaceLeaf } from './workspace-leaf';

/** Edges to drag: Tab reaches them, and the arrows pass them by. */
const EDGES = '[role="separator"], .workspace-leaf-resize-handle, .jetty-resize, .jetty-pinned-resize';

/** A tab holds its Close button, but is a stop itself: the arrows go to the tab, never to the button in it. */
const TAB = '.workspace-tab-header, .workspace-leaf-spine';

/** Whether what has the keyboard uses this arrow itself. */
function keeps(el: HTMLElement, key: ArrowKey): boolean {
	const vertical = key === 'ArrowUp' || key === 'ArrowDown';
	if (el.closest('.cm-editor, textarea, [contenteditable=""], [contenteditable="true"], audio, video, [role="slider"], [role="separator"]')) return true;
	const page = el.closest('.markdown-reading-view');
	if (page && page !== el) return true;
	if (el instanceof HTMLInputElement) {
		if (/^(radio|date|time|month|week|datetime-local)$/.test(el.type)) return true;
		if (el.type === 'range' && !vertical) return true;
		if (el.type === 'number' && vertical) return true;
		// ← → are the cursor's, unless there is nothing to move it through (or, where a field says so, at its end).
		if (!vertical && !/^(checkbox|button|submit|reset|color)$/.test(el.type) && el.value) {
			return !(el.dataset.arrowsLeave !== undefined && key === 'ArrowRight' && el.selectionStart === el.value.length);
		}
	}
	// A page that can still scroll that way scrolls; it is left only upwards, from its top.
	if (el.scrollHeight > el.clientHeight + 1 && vertical && /auto|scroll/.test(getComputedStyle(el).overflowY)) return key === 'ArrowDown' || el.scrollTop > 0;
	return false;
}

/** The controls the arrows stop on in `root`: not the edges to drag, a box round other controls, nor what is in a note's text. */
function stopsIn(root: HTMLElement): HTMLElement[] {
	const all = Array.from(root.querySelectorAll<HTMLElement>(`${FOCUSABLE}, .cm-content`)).filter((el) => {
		if (el.matches(EDGES) || el.parentElement?.closest(TAB)) return false;
		if (el.matches('.cm-content')) return el.getClientRects().length > 0 && !el.closest('[inert]') && !el.parentElement?.closest('.cm-content');
		return usable(el) && (!el.closest('.cm-editor') || el.matches('.inline-title'));
	});
	return all.filter((el) => el.matches('.markdown-reading-view, .cm-content') || !all.some((x) => x !== el && el.contains(x)));
}

/** Listen for the arrows nothing else took. Returns how to stop. */
export function arrowsEverywhere(app: App): () => void {
	const leafOf = (el: HTMLElement): WorkspaceLeaf | null => {
		const box = el.closest<HTMLElement>('.workspace-leaf');
		let found: WorkspaceLeaf | null = null;
		if (box) app.workspace.iterateAllLeaves((l) => { if (l.containerEl === box) found = l; });
		return found;
	};
	/** The nearest control in `root`; false when there is none that way. `level`: ← → only to what is level with it. */
	const step = (from: HTMLElement, root: HTMLElement, key: ArrowKey, level = false): boolean => {
		const a = from.getBoundingClientRect();
		const beside = (el: HTMLElement) => { const b = el.getBoundingClientRect(); return b.top < a.bottom && b.bottom > a.top; };
		const stops = stopsIn(root);
		// From a box round them (a dialog just opened): ↓ and → go in, to the section that shows, or the first control.
		const inside = stops.filter((s) => s !== from && from.contains(s));
		const to = inside.length ? (/Down|Right/.test(key) ? inside.find((s) => s.getAttribute('aria-selected') === 'true') ?? inside[0]! : null) : nearestInDirection(from, level && /Left|Right/.test(key) ? stops.filter(beside) : stops, key);
		if (!to) return false;
		const leaf = to.matches('.cm-content') ? leafOf(to) : null;
		if (leaf) app.workspace.setActiveLeaf(leaf, { focus: true });
		else focusStop(to);
		return true;
	};
	const move = (e: KeyboardEvent): void => {
		if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !ARROWS.has(e.key)) return;
		const key = e.key as ArrowKey, from = e.target;
		if (!(from instanceof HTMLElement) || document.querySelector('.menu') || keeps(from, key)) return;
		const done = (moved: boolean) => { if (moved) e.preventDefault(); return moved; };
		const modal = topModal();
		// Nothing has the keyboard (what had it has gone): the arrow brings it to the dialog, or the tab open.
		if (from === document.body) {
			if (modal) { done(step(modal.containerEl, modal.containerEl, 'ArrowDown')); return; }
			const open = app.workspace.activeLeaf;
			open?.view.focus();
			done(document.activeElement !== from || !!open?.focusBody());
			return;
		}
		if (modal) { done(step(from, modal.containerEl, key)); return; }
		const leaf = leafOf(from);
		if (leaf) {
			if (key === 'ArrowDown' && from.closest('.view-header') && done(leaf.focusBody())) return;
			// ← → in a header go along it, not down into the page.
			const header = /Left|Right/.test(key) ? from.closest<HTMLElement>('.view-header') : null;
			if (done(step(from, header ?? leaf.containerEl, key))) return;
			if (key === 'ArrowUp' && done(leaf.focusAbove(from))) return;
			if (key === 'ArrowLeft' && done(leaf.focusBeside())) return;
		} else {
			const box = from.closest<HTMLElement>('.jetty, .jetty-pinned-sidebar');
			if (box && done(step(from, box, key))) return;
			// The Jetty open over the notes: leaving it would close it.
			if (box?.matches('.jetty.is-peek:not(.is-sidebar)')) return;
		}
		// A key held down stops at the edge of what it is moving through.
		if (!e.repeat) done(step(from, document.body, key, true));
	};
	const onKey = (e: KeyboardEvent): void => {
		move(e);
		// With nowhere to go, a drop-down stays as it is: the browser would open its list, or change its choice.
		if (e.target instanceof HTMLSelectElement && ARROWS.has(e.key) && !e.altKey) e.preventDefault();
	};
	window.addEventListener('keydown', onKey);
	return () => window.removeEventListener('keydown', onKey);
}
