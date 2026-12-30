/**
 * Folding a note's properties table, the same in the editor and the reading view: closed (its heading alone), in part
 * (the first few, with "Show 5 more" under them) or open. The heading folds and opens the table; the row under the
 * properties shows the rest, or fewer again. How a note starts is worked out as it opens (Settings › Editor).
 */
import { setIcon } from './icons';

export type PropertiesFold = 'closed' | 'part' | 'open';

/** A table's fold: how it is now, how many properties are left out in part, and what to do when it changes. */
export interface PropertiesFolding {
	get(): PropertiesFold;
	/** How the table looks when its heading opens it. */
	opened(count: number): PropertiesFold;
	/** How many of `count` properties are left out in part: 0 when the table is not one that folds in part. */
	hidden(count: number): number;
	/** `chosen` by the user, rather than opened to show a property just added. */
	set(fold: PropertiesFold, chosen: boolean): void;
}

/** What Settings › Editor says: fold from this many properties up (0: never), and show the first few (0: the heading alone). */
export interface FoldSettings { from: number; shown: number }

/** How many of `count` properties are left out in part. Never one alone: "Show 1 more" would take the room it saves. */
export function hiddenProperties(count: number, { from, shown }: FoldSettings): number {
	return from > 0 && shown > 0 && count >= from && count - shown >= 2 ? count - shown : 0;
}

/** How a note with `count` properties starts: closed or open as it was `left`, otherwise as the settings say. */
export function startingFold(count: number, settings: FoldSettings, left?: PropertiesFold): PropertiesFold {
	if (count === 0) return 'open';
	if (left === 'closed' || left === 'open') return left;
	if (hiddenProperties(count, settings)) return 'part';
	return settings.from > 0 && settings.shown === 0 && count >= settings.from ? 'closed' : 'open';
}

/** A table nobody keeps the fold of: open, until its heading closes it. */
export function plainFolding(): PropertiesFolding {
	let fold: PropertiesFold = 'open';
	return { get: () => fold, opened: () => 'open', hidden: () => 0, set: (f) => { fold = f; } };
}

/** The parts of a table that show its fold. */
export interface FoldedTable { box: HTMLElement; toggle: HTMLElement; chevron: HTMLElement; rows: HTMLElement; count: number }

/**
 * Draw `table`'s fold and keep it drawn as its heading and its "Show 5 more" (made here, when there are properties to
 * leave out) are pressed. `onMore`: the rest were shown, the first of them given. Returns how to change it from code.
 */
export function foldTable({ box, toggle, chevron, rows, count }: FoldedTable, folding: PropertiesFolding, onMore?: (first: HTMLElement) => void): (fold: PropertiesFold) => void {
	const hidden = folding.hidden(count);
	const beyond = hidden ? Array.from(rows.children).slice(count - hidden) as HTMLElement[] : [];
	for (const row of beyond) row.addClass('is-beyond');
	const more = hidden ? box.createDiv({ cls: 'metadata-more-row' }).createEl('button', { cls: 'metadata-more-button', attr: { type: 'button' } }) : null;
	const moreIcon = more?.createSpan({ cls: 'metadata-more-icon' });
	const moreText = more?.createSpan();
	const draw = () => {
		const fold = folding.get();
		const closed = fold === 'closed';
		const part = fold === 'part' && hidden > 0;
		box.toggleClass('is-collapsed', closed);
		box.toggleClass('is-part', part);
		toggle.setAttribute('aria-expanded', String(!closed));
		toggle.setAttribute('aria-label', closed ? 'Show properties' : 'Hide properties');
		chevron.empty();
		setIcon(chevron, closed ? 'chevron-right' : 'chevron-down');
		if (!more || !moreIcon || !moreText) return;
		more.setAttribute('aria-expanded', String(!part));
		moreText.setText(part ? `Show ${hidden} more` : 'Show fewer');
		moreIcon.empty();
		setIcon(moreIcon, part ? 'chevron-down' : 'chevron-up');
	};
	const change = (fold: PropertiesFold, chosen: boolean) => { folding.set(fold, chosen); draw(); };
	toggle.addEventListener('click', () => change(folding.get() === 'closed' ? folding.opened(count) : 'closed', true));
	more?.addEventListener('click', () => {
		const showing = folding.get() === 'part';
		change(showing ? 'open' : 'part', true);
		if (showing && beyond[0]) onMore?.(beyond[0]);
	});
	draw();
	return (fold) => change(fold, false);
}
