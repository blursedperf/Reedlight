/**
 * The tab in your hand while you drag one, a note's or a plank's: a copy that follows the pointer (in place of the
 * browser's own picture of it). Along a row of tabs it stays in the row, drawn as the shown tab, as if the tab itself
 * were sliding; elsewhere it is a small card beside the pointer.
 */
import { isColumn } from './tab-frame';
import { motionOK } from './workspace-item';

/** Where in a row the copy may go, on the screen: along its foot, or down its right side when it is a column. */
export interface GhostBar { left: number; right: number; top: number; bottom: number; column: boolean }

/** The part of `row` its tabs fill, for the copy to stay in. */
export function ghostBar(row: HTMLElement): GhostBar {
	const box = row.getBoundingClientRect();
	const style = getComputedStyle(row);
	const last = row.lastElementChild as HTMLElement | null;
	if (isColumn(row)) {
		const foot = last ? box.top + last.offsetTop + last.offsetHeight - row.scrollTop : box.bottom;
		return { left: box.left, right: box.right, top: box.top + parseFloat(style.paddingTop), bottom: Math.min(box.bottom - parseFloat(style.paddingBottom), foot), column: true };
	}
	const end = last ? box.left + last.offsetLeft + last.offsetWidth - row.scrollLeft : box.right;
	return { left: box.left + parseFloat(style.paddingLeft), right: Math.min(box.right - parseFloat(style.paddingRight), end), top: box.top, bottom: box.bottom, column: false };
}

export class TabGhost {
	private readonly el: HTMLElement;
	readonly width: number;
	readonly height: number;
	/** Where on the tab it was picked up, from its left and its top. */
	private readonly grab: number;
	private readonly grabY: number;
	private at: { x: number; y: number };
	private to: { x: number; y: number };
	private frame = 0;
	private shown = false;

	/** Begin a drag of `tab`: the copy replaces the browser's picture, when `e` is a real drag's start. */
	constructor(tab: HTMLElement, e?: DragEvent) {
		const box = tab.getBoundingClientRect();
		const inRow = box.width > 0;
		// A looseleaf page's tab is not in a row: its copy is an ordinary tab's size.
		this.width = Math.round(box.width) || 180;
		this.height = Math.round(box.height) || 30;
		this.grab = inRow ? Math.max(0, Math.min(this.width, (e?.clientX ?? 0) - box.left)) : 24;
		this.grabY = inRow ? Math.max(0, Math.min(this.height, (e?.clientY ?? 0) - box.top)) : 0;
		this.at = this.to = { x: box.left, y: box.top };
		this.el = document.body.createDiv({ cls: 'workspace-tab-ghost is-hidden', attr: { 'aria-hidden': 'true' } });
		this.el.createDiv({ cls: 'tab-frame' });
		for (const part of Array.from(tab.children)) {
			if (part.matches('.tab-frame')) continue;
			const copy = part.cloneNode(true) as HTMLElement;
			// A plank that shows only its icon in the row has its name too once it is out of it.
			if (inRow && !part.getClientRects().length) copy.addClass('is-off-row');
			// In the row it is the tab to the last detail, so taking it up changes nothing; the card has no buttons.
			if (part.matches('.workspace-tab-header-inner-close-button, .jetty-tab-key')) copy.addClass('is-off-card');
			this.el.appendChild(copy);
		}
		// Its look is the row's own: the Jetty can be in other colours than the page.
		const style = getComputedStyle(tab);
		const frame = getComputedStyle(tab.querySelector(':scope > .tab-frame') ?? tab);
		const set = (name: string, value: string) => this.el.style.setProperty(name, value);
		for (const name of ['--tab-fill', '--tab-line']) set(name.replace('--tab', '--ghost'), frame.getPropertyValue(name));
		for (const name of ['--tab-shadow', '--rs-shadow-sm', '--text-normal', '--rs-accent-text']) set(name, style.getPropertyValue(name));
		set('--ghost-width', `${this.width}px`);
		set('height', `${this.height}px`);
		set('font-size', style.fontSize);
		set('gap', style.columnGap);
		if (inRow) { set('--ghost-padding', `0 ${style.paddingRight} ${style.paddingBottom} ${style.paddingLeft}`); set('--ghost-align', style.justifyContent); }
		if (e?.dataTransfer) {
			// An empty picture, which must be in the page to be used.
			const none = document.body.createDiv({ cls: 'workspace-tab-drag-none' });
			e.dataTransfer.setDragImage(none, 0, 0);
			window.setTimeout(() => none.remove(), 0);
		}
	}

	/** Where its top left corner is on the screen now, or null while it is not in a row. */
	get place(): { x: number; y: number } | null { return this.shown && this.el.hasClass('mod-in-bar') ? { ...this.at } : null; }

	/** Follow the pointer: along `bar`, or freely when there is none. */
	follow(x: number, y: number, bar: GhostBar | null): void {
		this.to = bar?.column
			? { x: bar.right - this.width, y: Math.max(bar.top, Math.min(bar.bottom - this.height, y - this.grabY)) }
			: bar ? { x: Math.max(bar.left, Math.min(bar.right - this.width, x - this.grab)), y: bar.bottom - this.height }
			: { x: x - Math.min(this.grab, 40), y: y + 10 };
		this.el.toggleClass('mod-in-bar', !!bar);
		this.el.toggleClass('mod-in-column', !!bar?.column);
		if (!this.shown) {
			this.shown = true;
			this.at = { ...this.to };
			this.draw();
			this.el.removeClass('is-hidden');
		}
		if (!motionOK()) { this.at = { ...this.to }; this.draw(); return; }
		if (!this.frame) this.frame = requestAnimationFrame(this.step);
	}

	/** A little closer to the pointer each frame, so uneven pointer events still make one smooth movement. */
	private readonly step = (): void => {
		const dx = this.to.x - this.at.x, dy = this.to.y - this.at.y;
		const near = Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5;
		this.at = near ? { ...this.to } : { x: this.at.x + dx * 0.45, y: this.at.y + dy * 0.45 };
		this.draw();
		this.frame = near ? 0 : requestAnimationFrame(this.step);
	};

	private draw(): void { this.el.style.transform = `translate(${this.at.x}px, ${this.at.y}px)`; }

	/** Nowhere to drop here (off the panes): fade away until there is. */
	hide(): void {
		this.shown = false;
		this.el.addClass('is-hidden');
	}

	/** The drag is over: `landed` when the real tab has taken its place, else it fades. */
	remove(landed: boolean): void {
		cancelAnimationFrame(this.frame);
		if (landed || !motionOK()) { this.el.remove(); return; }
		this.hide();
		window.setTimeout(() => this.el.remove(), 200);
	}
}

/** A tab just put in its place goes there along its row from `from`, where its copy was. */
export function landTab(tab: HTMLElement, from: { x: number; y: number }): void {
	if (!motionOK()) return;
	// The frame comes with the tab, rather than gliding over from the one shown before.
	for (const a of tab.querySelector('.tab-frame')?.getAnimations() ?? []) a.cancel();
	const box = tab.getBoundingClientRect();
	const column = !!tab.parentElement && isColumn(tab.parentElement);
	const by = column ? from.y - box.top : from.x - box.left;
	if (Math.abs(by) < 1) return;
	const style = getComputedStyle(tab);
	tab.animate([{ transform: `translate${column ? 'Y' : 'X'}(${by}px)` }, { transform: 'none' }],
		{ duration: parseFloat(style.getPropertyValue('--tab-time')) || 180, easing: style.getPropertyValue('--tab-ease').trim() || 'ease-out' });
}
