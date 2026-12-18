/**
 * Smoke helpers: whether the arrow keys reach every control of a view or plank. They move by where things are drawn
 * (`nearestInDirection`, as `moveByArrows` and the planks do), so from a start control this walks every arrow from
 * every control reached and lists what was never reached.
 */
import { type ArrowKey, nearestInDirection } from '@reedlight/api';

const KEYS: ArrowKey[] = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

/** A view's controls the arrows stop on: shown, enabled and Tab stops (as `moveByArrows` takes them). */
export function viewStops(scope: HTMLElement): HTMLElement[] {
	return Array.from(scope.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')).filter((el) =>
		el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && !(el instanceof HTMLInputElement && el.type === 'hidden')
		&& el.getClientRects().length > 0 && !el.closest('[inert], [aria-hidden="true"]'));
}

/** A plank's items that are drawn (as the Jetty's arrows take them). */
export function plankStops(body: HTMLElement): HTMLElement[] {
	return Array.from(body.querySelectorAll<HTMLElement>('[data-jetty-item]')).filter((el) => el.getClientRects().length > 0);
}

/** The arrows a control lets go of: a text field keeps ← → for its cursor, a drop-down ↑ ↓ for its list. */
function keysFrom(el: HTMLElement): ArrowKey[] {
	if (el instanceof HTMLInputElement && !/^(checkbox|radio|button|submit|reset)$/.test(el.type)) return ['ArrowUp', 'ArrowDown'];
	if (el instanceof HTMLSelectElement) return ['ArrowLeft', 'ArrowRight'];
	if (el instanceof HTMLTextAreaElement) return [];
	return KEYS;
}

/** The stops the arrows never reach from `start`, named as a person would know them. */
export function unreachable(stops: HTMLElement[], start: HTMLElement): string[] {
	const seen = new Set<HTMLElement>([start]);
	const queue = [start];
	while (queue.length) {
		const el = queue.shift()!;
		for (const k of keysFrom(el)) {
			const to = nearestInDirection(el, stops, k);
			if (to && !seen.has(to)) { seen.add(to); queue.push(to); }
		}
	}
	return stops.filter((s) => !seen.has(s)).map((s) =>
		s.getAttribute('aria-label') || s.textContent?.trim().slice(0, 30) || s.getAttribute('title') || s.className);
}
