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

/** Where the keyboard is among a plank's items: the item's key and its place. Null if it is not on one. */
export function savePlankFocus(body: HTMLElement): { key: string | undefined; index: number } | null {
	const active = document.activeElement as HTMLElement | null;
	if (!active || !body.contains(active) || active.dataset.jettyItem === undefined) return null;
	return { key: active.dataset.jettyKey, index: Array.from(body.querySelectorAll('[data-jetty-item]')).indexOf(active) };
}

/** The item to put the keyboard back on after drawing the plank again: the one with the same key, else the same place. */
export function findPlankFocus(body: HTMLElement, saved: { key?: string; index: number }): HTMLElement | null {
	const items = Array.from(body.querySelectorAll<HTMLElement>('[data-jetty-item]'));
	if (!items.length) return null;
	const byKey = saved.key !== undefined ? items.find((el) => el.dataset.jettyKey === saved.key) : undefined;
	return byKey ?? items[Math.max(0, Math.min(items.length - 1, saved.index))]!;
}
