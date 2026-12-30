/**
 * The tab in your hand while you drag one: a copy that follows the pointer (in place of the browser's own picture of
 * it). Along a tab bar it stays in the bar, as if the tab itself were sliding; elsewhere it floats beside the pointer.
 */
import { motionOK } from './workspace-item';

/** A tab bar for the copy to stay in: its box, and the top of its tabs. */
export interface GhostBar { left: number; right: number; top: number }

export class TabGhost {
	private readonly el: HTMLElement;
	readonly width: number;
	/** Where on the tab it was picked up, from its left. */
	private readonly grab: number;
	private at: { x: number; y: number };
	private to: { x: number; y: number };
	private frame = 0;
	private shown = false;

	constructor(tab: HTMLElement, pointerX: number) {
		const box = tab.getBoundingClientRect();
		// A looseleaf page's tab is not in a bar: its copy is an ordinary tab's width.
		this.width = Math.round(box.width) || 180;
		this.grab = box.width ? Math.max(0, Math.min(this.width, pointerX - box.left)) : 24;
		this.at = this.to = { x: box.left, y: box.top };
		this.el = document.body.createDiv({ cls: 'workspace-tab-ghost is-hidden', attr: { 'aria-hidden': 'true' } });
		for (const part of Array.from(tab.querySelectorAll(':scope > .workspace-tab-header-inner-icon, :scope > .workspace-tab-header-inner-title'))) this.el.appendChild(part.cloneNode(true));
		this.el.style.width = `${this.width}px`;
	}

	/** Its left edge on the screen now, or null while it does not show. */
	get left(): number | null { return this.shown ? this.at.x : null; }

	/** Follow the pointer: along `bar`, or freely when there is none. */
	follow(x: number, y: number, bar: GhostBar | null): void {
		this.to = bar
			? { x: Math.max(bar.left, Math.min(Math.max(bar.left, bar.right - this.width), x - this.grab)), y: bar.top }
			: { x: x - Math.min(this.grab, 40), y: y + 10 };
		this.el.toggleClass('mod-in-bar', !!bar);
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
