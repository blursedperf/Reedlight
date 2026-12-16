/**
 * Dates in the example trove. Its notes are written with `{{example-date:+3}}` (3 days on), `{{example-date:-2}}`
 * or `{{example-date:0}}`, and the first time the trove opens each becomes a date (2026-12-12), counted from that
 * day: so its tasks, deadlines and reviews fall around whenever someone first tries it.
 */

/** The file that marks a folder as Reedlight's example trove. */
export const EXAMPLE_MARKER_FILE = 'example.json';

const TOKEN = /\{\{example-date:([+-]?\d{1,4})\}\}/g;

/** A date as YYYY-MM-DD, in local time. */
function iso(d: Date): string {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** `text` with every example date filled in, counted from `today`; the same text when it has none. */
export function fillExampleDates(text: string, today = new Date()): string {
	return text.replace(TOKEN, (_, days: string) => {
		const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + Number(days));
		return iso(d);
	});
}

/** Whether `text` has example dates still to fill. */
export function hasExampleDates(text: string): boolean {
	return /\{\{example-date:[+-]?\d{1,4}\}\}/.test(text);
}

/**
 * A date in a file's name, such as a daily note's (`Daily/{{example-date+0}}.md`): written with the sign in place of
 * the colon, which Windows does not allow in a name.
 */
const PATH_TOKEN = /\{\{example-date([+-]\d{1,4})\}\}/g;

/** `path` with every example date in it filled in, counted from `today`; the same path when it has none. */
export function fillExamplePath(path: string, today = new Date()): string {
	return path.replace(PATH_TOKEN, (_, days: string) => fillExampleDates(`{{example-date:${days}}}`, today));
}

/** Whether `path` has example dates still to fill. */
export function hasExamplePathDates(path: string): boolean {
	return /\{\{example-date[+-]\d{1,4}\}\}/.test(path);
}
