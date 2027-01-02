/**
 * The arrow keys between a view's controls, by where they are drawn: ↓ goes to the nearest control below, → to the
 * nearest on the right, and so on. Controls that take arrows of their own (segments, calendars, a list's rows)
 * handle them first and leave them here only at their edges.
 */

export type ArrowKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

export const ARROWS = new Set<string>(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** What can take the keyboard. */
export const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]';

/** Whether a control can be moved to: shown, enabled and a Tab stop (one of a group that takes arrows of its own). */
export function usable(el: HTMLElement): boolean {
	if (el.tabIndex < 0 || (el as HTMLButtonElement).disabled) return false;
	if (el instanceof HTMLInputElement && el.type === 'hidden') return false;
	return el.getClientRects().length > 0 && !el.closest('[inert], [aria-hidden="true"]');
}

/** True if `el` is clipped on the entry edge of a scrollable ancestor that does not contain `from`. */
function clippedAtEntry(from: HTMLElement, el: HTMLElement, b: DOMRect, key: ArrowKey): boolean {
	const vertical = key === 'ArrowDown' || key === 'ArrowUp';
	for (let p = el.parentElement; p; p = p.parentElement) {
		if (p.contains(from)) break;
		const ov = vertical ? getComputedStyle(p).overflowY : getComputedStyle(p).overflowX;
		if (ov !== 'auto' && ov !== 'scroll' && ov !== 'hidden' && ov !== 'clip') continue;
		const r = p.getBoundingClientRect();
		if (!r.width && !r.height) continue;
		if (key === 'ArrowDown' && b.top < r.top - 0.5) return true;
		if (key === 'ArrowUp' && b.bottom > r.bottom + 0.5) return true;
		if (key === 'ArrowRight' && b.left < r.left - 0.5) return true;
		if (key === 'ArrowLeft' && b.right > r.right + 0.5) return true;
	}
	return false;
}

/**
 * The nearest of `candidates` from `from` in the arrow's direction, or null. Nearest along the arrow first; of
 * those on the next line (or column), the one most squarely in line, then the first.
 */
export function nearestInDirection(from: HTMLElement, candidates: Iterable<HTMLElement>, key: ArrowKey): HTMLElement | null {
	const a = from.getBoundingClientRect();
	const down = key === 'ArrowDown', up = key === 'ArrowUp', right = key === 'ArrowRight';
	const vertical = down || up;
	let best: HTMLElement | null = null;
	let bestScore = Infinity;
	for (const el of candidates) {
		if (el === from || el.contains(from) || from.contains(el)) continue;
		const b = el.getBoundingClientRect();
		if (!b.width && !b.height) continue;
		if (clippedAtEntry(from, el, b, key)) continue;
		// How far it lies along the arrow (it must lie beyond `from`, give or take a hairline) …
		const gap = vertical
			? (down ? b.top - a.bottom : a.top - b.bottom)
			: (right ? b.left - a.right : a.left - b.right);
		const beyond = vertical
			? (down ? b.top >= a.bottom - 2 : b.bottom <= a.top + 2)
			: (right ? b.left >= a.right - 2 : b.right <= a.left + 2);
		if (!beyond) continue;
		// … and how far out of line it is across the arrow: none when it overlaps fully, more the less it overlaps.
		const overlap = vertical
			? Math.min(a.right, b.right) - Math.max(a.left, b.left)
			: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
		const span = vertical ? Math.min(a.width, b.width) : Math.min(a.height, b.height);
		const off = overlap > 0 ? (1 - Math.min(1, overlap / Math.max(1, span))) * 8 : 8 + -overlap * 3;
		const score = Math.max(0, gap) + off;
		if (score < bestScore) { best = el; bestScore = score; }
	}
	return best;
}

export interface ArrowKeyOptions {
	/** ↑ with nothing above: go on out (to the view's tab). True if it did. */
	up?: () => boolean;
}

/**
 * Move the keyboard from the event's target to the nearest control in `root` in the arrow's direction. Text fields
 * keep ← → for the cursor (↑ ↓ leave them); a drop-down's list opens with Enter, so every arrow leaves it. From `root` itself, or
 * a box in it that is not a control, ↓ and → go to its first control. True if it moved (the event is then handled).
 */
export function moveByArrows(e: KeyboardEvent, root: HTMLElement, opts: ArrowKeyOptions = {}): boolean {
	if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !ARROWS.has(e.key)) return false;
	const key = e.key as ArrowKey;
	const from = e.target;
	if (!(from instanceof HTMLElement) || !root.contains(from)) return false;
	const vertical = key === 'ArrowUp' || key === 'ArrowDown';
	if (from.closest('textarea, [contenteditable=""], [contenteditable="true"], .cm-editor')) return false;
	if (from instanceof HTMLInputElement && !/^(checkbox|radio|button|submit|reset)$/.test(from.type) && !vertical) return false;
	const stops = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(usable);
	let to: HTMLElement | null;
	if (!stops.includes(from) && (from === root || stops.some((s) => from.contains(s)))) {
		to = key === 'ArrowDown' || key === 'ArrowRight' ? stops.find((s) => from.contains(s)) ?? stops[0] ?? null : null;
	} else {
		to = nearestInDirection(from, stops, key);
	}
	if (!to) {
		if (key === 'ArrowUp' && opts.up?.()) { e.preventDefault(); return true; }
		return false;
	}
	e.preventDefault();
	focusStop(to);
	return true;
}

/** The keyboard to a control, scrolled into view no further than it needs. */
export function focusStop(to: HTMLElement): void {
	to.focus({ preventScroll: true });
	to.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
