/**
 * The frame around the shown tab, in every row of tabs (a pane's tab bar, the Jetty's planks, pinned planks). Each tab
 * holds one, showing only on the shown tab, so it scrolls, narrows and is dragged with its tab. When another tab is
 * shown, that tab's frame starts where the last one was and glides home, so one frame seems to move along the row.
 */
import { motionOK } from './workspace-item';

/** Where a frame is on the screen. */
export interface FrameBox { left: number; top: number; width: number; height: number }

/** Whether a row of tabs runs down the side (Settings: Vertical tabs) rather than along the top. */
export function isColumn(row: HTMLElement): boolean { return row.hasClass('is-column'); }

/** Put a frame in a tab, before what the tab shows. */
export function addTabFrame(tab: HTMLElement): void {
	const frame = createDiv({ cls: 'tab-frame', attr: { 'aria-hidden': 'true' } });
	tab.prepend(frame);
}

function shownFrame(row: HTMLElement): HTMLElement | null {
	return row.querySelector<HTMLElement>(':scope > .is-active > .tab-frame');
}

/** Where the shown tab's frame is now, part-way through a glide included; null when none shows. */
export function frameBox(row: HTMLElement): FrameBox | null {
	const r = shownFrame(row)?.getBoundingClientRect();
	return r?.width ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
}

/** Glide the shown tab's frame from `from` to its own place. */
export function glideFrame(row: HTMLElement, from: FrameBox | null): void {
	const frame = shownFrame(row);
	if (!frame) return;
	for (const a of frame.getAnimations()) a.cancel();
	// When keyboard focus is on a tab in this strip, snap the frame in lockstep with the instant focus ring so nothing flashes.
	if (!from || !motionOK() || row.contains(document.activeElement)) return;
	const to = frame.getBoundingClientRect();
	if (!to.width) return;
	const column = isColumn(row);
	const by = column ? from.top - to.top : from.left - to.left;
	const [was, now] = column ? [from.height, to.height] : [from.width, to.width];
	if (Math.abs(by) < 1 && Math.abs(was - now) < 1) return;
	const style = getComputedStyle(frame);
	const edge = column ? 'top' : 'left', size = column ? 'height' : 'width';
	const at = parseFloat(style[edge]) || 0;
	// By `left` (or `top`), not a transform, so it keeps step with a closing tab's own animation (is-closing), which moves the tabs
	// along under the frame.
	frame.animate(
		[{ [edge]: `${at + by}px`, [size]: `${was}px` }, { [edge]: `${at}px`, [size]: `${now}px` }],
		{ duration: parseFloat(style.getPropertyValue('--tab-time')) || 180, easing: style.getPropertyValue('--tab-ease').trim() || 'ease-out' },
	);
}

/**
 * Tell `bar` where the shown tab stands, for the line along its foot (a column's, down its side): firm beside that tab, lighter further away
 * (layout.css). `row` is what holds the tabs: the bar itself, or a part of it that scrolls.
 */
export function placeTabLine(bar: HTMLElement, row: HTMLElement): void {
	const tab = row.querySelector<HTMLElement>(':scope > .is-active');
	if (!tab?.offsetWidth) { bar.style.removeProperty('--tab-line-start'); bar.style.removeProperty('--tab-line-end'); return; }
	// Worked out from the layout, not from where the tab is drawn: a sliding tab's line goes straight to its new place.
	const r = row.getBoundingClientRect(), b = bar.getBoundingClientRect(), column = isColumn(row);
	const start = column ? r.top - b.top + tab.offsetTop - row.scrollTop : r.left - b.left + tab.offsetLeft - row.scrollLeft;
	bar.style.setProperty('--tab-line-start', `${Math.round(start)}px`);
	bar.style.setProperty('--tab-line-end', `${Math.round(start + (column ? tab.offsetHeight : tab.offsetWidth))}px`);
}

/** Mark the titles too long for their tabs, so only those fade out at their end. */
export function markLongTitles(row: HTMLElement): void {
	const titles = [...row.querySelectorAll<HTMLElement>('.tab-title')];
	const long = titles.map((t) => t.scrollWidth > t.clientWidth);
	titles.forEach((t, i) => t.toggleClass('is-long', long[i]!));
}
