/**
 * How old this copy of Reedlight is. The app never goes online, so it cannot know of a newer version; it can only say
 * that it has grown old, when a newer one is likely to have security fixes. Kept free of the DOM so it can be tested.
 */

/** Days after which a copy is called old. */
export const OLD_AFTER_DAYS = 45;

const DAY = 24 * 60 * 60 * 1000;

/** Whole days since `built` (an ISO date), or null when it is not a date or this computer's clock is before it. */
export function ageInDays(built: string, now: Date): number | null {
	const days = Math.floor((now.getTime() - Date.parse(built)) / DAY);
	return Number.isFinite(days) && days >= 0 ? days : null;
}

/** What to say about an old copy, or null while it is recent. */
export function oldVersionText(version: string, built: string, now: Date): string | null {
	const days = ageInDays(built, now);
	if (days === null || days < OLD_AFTER_DAYS) return null;
	return `Reedlight ${version} is ${days} days old, and a newer version may have security fixes. `
		+ 'Reedlight never goes online, so it cannot check: look on its website, blursedperf.github.io/Reedlight.';
}
