/**
 * Callouts: a quote that begins with a kind in brackets, such as "> [!tip] Water early". Written as Obsidian and
 * GitHub write them, and drawn as a coloured box headed by its title, or by its kind if it has none.
 */
export const CALLOUT_KINDS = ['note', 'tip', 'question', 'warning', 'danger', 'example', 'quote'] as const;
export type CalloutKind = (typeof CALLOUT_KINDS)[number];

/** Other names in use for the same thing. One that is not known is a note. */
const OTHER_NAMES: Record<string, CalloutKind> = {
	hint: 'tip', important: 'tip', success: 'tip', check: 'tip', done: 'tip',
	help: 'question', faq: 'question',
	caution: 'warning', attention: 'warning',
	error: 'danger', bug: 'danger', failure: 'danger', fail: 'danger', missing: 'danger',
	cite: 'quote',
};

export interface Callout {
	kind: CalloutKind;
	/** The kind as a heading ("Tip"), for a callout with no title. */
	name: string;
	/** Length of "[!tip] ", with the space after it and the + or - some apps fold it with. */
	length: number;
}

/** The callout that the text of a quote's first line starts, or null for an ordinary quote. */
export function parseCallout(text: string): Callout | null {
	const m = /^\[!([\w-]{1,24})\][-+]?(?:[ \t]+|$)/.exec(text);
	if (!m) return null;
	const written = m[1]!.toLowerCase();
	const kind = CALLOUT_KINDS.find((k) => k === written) ?? (Object.hasOwn(OTHER_NAMES, written) ? OTHER_NAMES[written]! : 'note');
	return { kind, name: written.charAt(0).toUpperCase() + written.slice(1).replace(/-/g, ' '), length: m[0].length };
}
