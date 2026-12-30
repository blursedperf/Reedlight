/** Room in a row of tabs (a pane's, the Jetty's planks, pinned planks) for the one being dragged: the others slide apart. */

/**
 * Where among `tabs` a tab let go at `x` goes: before the first whose middle is right of it. By where the tabs are laid
 * out, not where they have slid to make room, so a tab moving aside does not change the answer.
 */
export function slotAt(row: HTMLElement, tabs: HTMLElement[], x: number): number {
	const at = x - row.getBoundingClientRect().left + row.scrollLeft;
	const i = tabs.findIndex((t) => at < t.offsetLeft + t.offsetWidth / 2);
	return i < 0 ? tabs.length : i;
}

export class TabRoom {
	private gap: HTMLElement | null = null;
	private tabs: HTMLElement[] = [];

	/** `held` is the dragged tab when it is one of this row's own: the row has its room already, and that moves along. */
	constructor(readonly row: HTMLElement, private readonly held: HTMLElement | null) {}

	/** Slide the tabs apart at `index` (as slotAt counts), by `width` in a row the dragged tab is not from. */
	open(tabs: HTMLElement[], index: number, width: number): void {
		this.tabs = tabs;
		this.row.addClass('is-making-room');
		const by = this.held?.offsetWidth ?? width;
		if (!this.held) {
			// A gap at the end gives the tabs somewhere to slide to.
			if (!this.gap) { this.gap = this.row.createDiv({ cls: 'workspace-tab-gap' }); void this.gap.offsetWidth; }
			this.gap.style.flexBasis = `${by}px`;
		}
		const from = this.held ? tabs.indexOf(this.held) : -1;
		const to = index > from ? index - 1 : index;
		tabs.forEach((t, i) => {
			const shift = !this.held ? (i >= index ? by : 0) : i > from && i <= to ? -by : i < from && i >= to ? by : 0;
			t.style.transform = shift ? `translateX(${shift}px)` : '';
		});
		this.held?.addClass('is-in-hand');
	}

	/** The pointer has left the row: the tabs close up again. */
	close(): void {
		for (const t of this.tabs) t.style.transform = '';
		if (this.gap) this.gap.style.flexBasis = '0px';
		this.held?.removeClass('is-in-hand');
	}

	/** Put the row back as it was, at once: its tabs are about to be laid out where they now seem to be. */
	clear(): void {
		this.row.removeClass('is-making-room');
		this.close();
		this.held?.removeClass('is-dragging');
		this.gap?.remove();
		this.gap = null;
	}
}
