/**
 * The arrow keys in a plank, in the Jetty and in a pinned sidebar alike: they move between its items (rows, chips,
 * a calendar's days: whatever is marked `data-jetty-item`) by where they are drawn, so ← → go along a row of chips
 * or across columns, and ↑ ↓ up and down a list or a calendar's weeks. An item marked `data-jetty-key` is found by
 * that key when the plank is drawn again, so the keyboard stays on it even when items before it come or go.
 */
import { type ArrowKey, nearestInDirection } from '@ragstone/api';

/** The plank's items that are drawn. */
export function plankItems(body: HTMLElement): HTMLElement[] {
	return Array.from(body.querySelectorAll<HTMLElement>('[data-jetty-item]')).filter((el) => el.getClientRects().length > 0);
}

/** The item an arrow goes to from `from`; from outside the items, ↓ and → go to the first. Null at an edge. */
export function plankStep(body: HTMLElement, from: HTMLElement | null, key: ArrowKey): HTMLElement | null {
	const items = plankItems(body);
	// A control among them that is not one of them (a heading's button) goes by where it is, too.
	const among = !!from && from !== body && body.contains(from) && !items.some((x) => x !== from && from.contains(x));
	if (!from || !among) return key === 'ArrowDown' || key === 'ArrowRight' ? items[0] ?? null : null;
	return nearestInDirection(from, items, key);
}

/** An item's place in its plank, to find it again: its key, its file or folder, and how far down it is. */
export interface PlankPlace { key?: string; path?: string; index: number }

/** Files and folders renamed or moved, old path to new, so the keyboard stays on one whose row has changed place. */
const moved = new Map<string, string>();
export function noteMoved(from: string, to: string): void {
	moved.delete(to);
	moved.set(from, to);
}

/** Where the keyboard is among a plank's items. Null if it is not on one. */
export function savePlankFocus(body: HTMLElement): PlankPlace | null {
	const active = document.activeElement as HTMLElement | null;
	if (!active || !body.contains(active) || active.dataset.jettyItem === undefined) return null;
	return { key: active.dataset.jettyKey, path: active.dataset.path, index: Array.from(body.querySelectorAll('[data-jetty-item]')).indexOf(active) };
}

/**
 * The item to put the keyboard back on after drawing the plank again: the one with the same key, else the same file or
 * folder (the nearest row for it, as a note can be in Pinned and in Files), else the same place.
 */
export function findPlankFocus(body: HTMLElement, saved: PlankPlace): HTMLElement | null {
	const items = Array.from(body.querySelectorAll<HTMLElement>('[data-jetty-item]'));
	if (!items.length) return null;
	const byKey = saved.key !== undefined ? items.find((el) => el.dataset.jettyKey === saved.key) : undefined;
	if (byKey) return byKey;
	for (let path = saved.path, n = 0; path !== undefined && n < 20; path = moved.get(path), n++) {
		const rows = items.map((el, i) => ({ el, far: Math.abs(i - saved.index) })).filter((r) => r.el.dataset.path === path);
		if (rows.length) return rows.reduce((a, b) => (b.far < a.far ? b : a)).el;
	}
	return items[Math.max(0, Math.min(items.length - 1, saved.index))]!;
}
