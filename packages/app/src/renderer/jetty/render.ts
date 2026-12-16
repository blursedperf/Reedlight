/**
 * Drawing the Jetty's lists: rows with their matches marked, outlines under a result, and keeping the selected row
 * in view (jetty.ts, sidebars.ts).
 */
import type { SearchResult } from '@reedlight/api';
/**
 * Keep the selected row in view by scrolling its list only (never the window or the panes), with a fixed margin of
 * one row above and below it. A fixed margin, not "the next row", keeps the selection at the same place on screen
 * step after step while the list moves under it by whatever lies between two rows (a group's title and gap
 * included), so nothing lurches, also through short groups. A row is shown below its group's title, which stays at the
 * top while its rows scroll; a group's first row shows the title in its place above it.
 */
export function revealInList(list: HTMLElement, el: HTMLElement): void {
	const r = el.getBoundingClientRect();
	// A row's height of room either side; a tall row (an outline from ~) keeps an ordinary row's worth, not its own.
	const margin = Math.min(r.height, 48);
	const group = el.closest<HTMLElement>('.jetty-group, .jetty-section-wrap');
	const first = group?.querySelector('.jetty-option, [data-jetty-item]') === el;
	const head = group?.querySelector<HTMLElement>(':scope > .jetty-group-title, :scope > .jetty-section-title');
	const top = (group && first ? group.getBoundingClientRect().top : r.top - (head?.offsetHeight ?? 0)) - margin;
	const bottom = r.bottom + margin;
	const box = list.getBoundingClientRect();
	let delta = 0;
	if (bottom > box.bottom) delta = bottom - box.bottom;
	if (top - delta < box.top) delta = top - box.top;
	// Going up with less than a row left above: go right to the top rather than stop just short of it.
	if (delta < 0 && list.scrollTop + delta < margin) delta = -list.scrollTop;
	if (delta) list.scrollTop += delta;
}

/** `text` into `el`, the parts in `ranges` (start, end, in order) marked; a range overlapping the one before is left out. */
export function appendMarked(el: HTMLElement, text: string, ranges: readonly [number, number][]): void {
	let at = 0;
	for (const [a, b] of ranges) {
		if (a < at) continue;
		el.appendText(text.slice(at, a));
		el.createEl('mark', { text: text.slice(a, b) });
		at = b;
	}
	el.appendText(text.slice(at));
}

/** A result's outline lines under its title, each indented by its depth, the matching line marked. */
export function renderTree(opt: HTMLElement, lines: NonNullable<SearchResult['tree']>): void {
	opt.addClass('mod-tree');
	const box = opt.querySelector('.jetty-option-text')!.createDiv({ cls: 'jetty-option-tree' });
	for (const l of lines.slice(0, 40)) {
		const el = box.createDiv({ cls: `jetty-tree-line${l.match ? ' is-match' : ''}` });
		el.style.setProperty('--depth', String(Math.max(0, Math.min(l.depth, 12))));
		appendMarked(el, l.text, [...(l.ranges ?? [])].filter(([, b]) => b <= l.text.length).sort((x, y) => x[0] - y[0]));
	}
	if (lines.length > 40) box.createDiv({ cls: 'jetty-tree-line is-more', text: `${lines.length - 40} more lines` });
}
