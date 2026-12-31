/**
 * A group of tabs, one showing at a time: its tab strip, dragging tabs and dropping them (workspace.ts).
 */
import { setIcon } from './icons';
import { type FrameBox, frameBox, glideFrame, isColumn, markLongTitles, placeTabLine } from './tab-frame';
import { Menu } from './ui';
import type { Workspace } from './workspace';
import { motionOK, WorkspaceItem } from './workspace-item';
import { stepToPaneTabs } from './workspace-panes';
import type { WorkspaceLeaf } from './workspace-leaf';
import type { WorkspaceSplit } from './workspace-split';

/** A group of tabs; one leaf shows at a time. */
export class WorkspaceTabs extends WorkspaceItem {
	children: WorkspaceLeaf[] = [];
	currentTab = 0;
	headerEl: HTMLElement;
	tabsEl: HTMLElement;
	contentEl: HTMLElement;
	override parent: WorkspaceSplit | null = null;
	private tabsObserver: ResizeObserver;
	/** Looseleaf's sideways scrollbar, drawn over the foot of the pages and spines rather than below them. */
	private stackBarEl!: HTMLElement;
	private stackThumbEl!: HTMLElement;

	/** Always false: there are no sidebar tab groups (kept for plugins that check). */
	readonly sidebar = false;

	constructor(workspace: Workspace) {
		super(workspace, 'workspace-tabs');
		this.headerEl = this.containerEl.createDiv({ cls: 'workspace-tab-header-container' });
		this.tabsEl = this.headerEl.createDiv({ cls: 'workspace-tab-header-container-inner', attr: { role: 'tablist' } });
		{
			const add = this.headerEl.createDiv({ cls: 'workspace-tab-header-new-tab clickable-icon', attr: { role: 'button', tabindex: '0', 'aria-label': 'New tab' } });
			setIcon(add, 'plus');
			const addTab = () => {
				const leaf = this.workspace.createLeafInTabs(this);
				this.workspace.setActiveLeaf(leaf, { focus: true });
			};
			add.addEventListener('click', addTab);
			add.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); addTab(); } else this.stripKeys(e, add); });
			// Shown for three tabs or more (updateOverflow), looseleaf or not: a menu of every tab in the pane.
			const list = this.headerEl.createDiv({ cls: 'workspace-tab-header-tab-list clickable-icon', attr: { role: 'button', tabindex: '0', 'aria-label': 'All tabs in this pane' } });
			setIcon(list, 'chevron-down');
			list.addEventListener('click', () => this.showTabList(list));
			list.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.showTabList(list); } else this.stripKeys(e, list); });
			this.headerEl.createDiv({ cls: 'workspace-tab-header-spacer' });
		}
		// Tabs that do not fit: the mouse wheel scrolls the strip, and its edges fade where tabs are hidden.
		this.tabsEl.addEventListener('wheel', (e) => {
			const s = this.tabsEl;
			if (isColumn(s)) { this.wheelTarget = null; return; }
			if (Math.abs(e.deltaX) >= Math.abs(e.deltaY) || s.scrollWidth <= s.clientWidth) return;
			e.preventDefault();
			const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * s.clientWidth : e.deltaY;
			// A mouse wheel turns in notches: each glides, and quick turns add up. A trackpad's many small steps
			// follow the fingers as they are.
			if (Math.abs(px) < 50 || !motionOK()) { this.wheelTarget = null; s.scrollLeft += px; return; }
			const now = performance.now();
			const from = this.wheelTarget !== null && now - this.wheelTime < 250 ? this.wheelTarget : s.scrollLeft;
			this.wheelTarget = Math.max(0, Math.min(s.scrollWidth - s.clientWidth, from + px));
			this.wheelTime = now;
			s.scrollTo({ left: this.wheelTarget, behavior: 'smooth' });
		}, { passive: false });
		this.tabsEl.addEventListener('scroll', () => this.updateEnds(), { passive: true });
		this.tabsObserver = new ResizeObserver(() => { this.syncSide(); this.updateOverflow(); this.updateStackInsets(); });
		this.tabsObserver.observe(this.tabsEl);
		this.contentEl = this.containerEl.createDiv({ cls: 'workspace-tab-container' });
		this.tabsObserver.observe(this.contentEl);
		this.contentEl.addEventListener('scroll', () => this.updateStackInsets(), { passive: true });
		this.buildStackBar();
		this.syncSide();
		// The empty part of the tab bar (a tab has a menu of its own).
		this.headerEl.addEventListener('contextmenu', (e) => {
			if ((e.target as HTMLElement).closest('.workspace-tab-header')) return;
			this.workspace.showTabBarMenu(this, e);
		});
	}

	/**
	 * Tabs down the pane's left side (Settings: Vertical tabs) or along its top. Looseleaf tabs keep their bar: their
	 * spines are upright already. A narrow pane's column shows icons alone.
	 */
	syncSide(): void {
		const column = document.body.hasClass('vertical-tabs') && !this.stacked;
		this.containerEl.toggleClass('mod-side-tabs', column);
		this.containerEl.toggleClass('mod-narrow-tabs', column && this.containerEl.clientWidth > 0 && this.containerEl.clientWidth < 480);
		if (isColumn(this.tabsEl) === column) return;
		this.tabsEl.toggleClass('is-column', column);
		this.tabsEl.setAttr('aria-orientation', column ? 'vertical' : 'horizontal');
		this.tabsEl.scrollTo(0, 0);
		this.updateOverflow();
	}

	/** Disconnect internal observers when this tab group is removed from the layout. */
	destroy(): void { this.tabsObserver.disconnect(); }

	/** Where a notched wheel is taking the strip, and when it last turned (see the wheel listener). */
	private wheelTarget: number | null = null;
	private wheelTime = 0;

	/** Where the shown tab's frame was before the tabs changed, for the next tab's to glide from (see selectTab). */
	private frameWas: FrameBox | null = null;
	/** While tabs slide to new places, the frame waits for them (see slideTabs). */
	private holdFrame = false;

	insertChild(index: number, leaf: WorkspaceLeaf): void {
		leaf.parent = this;
		this.frameWas = frameBox(this.tabsEl);
		// Before the tab now at `index` (not the element there: a closing tab can still be shrinking in the strip).
		const next = this.children[index];
		this.children.splice(index, 0, leaf);
		this.tabsEl.insertBefore(leaf.tabHeaderEl, next?.tabHeaderEl ?? null);
		this.contentEl.insertBefore(leaf.containerEl, next?.containerEl ?? null);
		this.selectTab(leaf);
	}

	/** A new tab rises into its place. */
	animateIn(leaf: WorkspaceLeaf): void {
		const el = leaf.tabHeaderEl;
		if (!motionOK() || !this.workspace.layoutReady) return;
		el.removeClass('is-entering');
		void el.offsetWidth;
		el.addClass('is-entering');
		el.addEventListener('animationend', () => el.removeClass('is-entering'), { once: true });
	}

	/** Leave a copy of a tab about to close in its place, shrinking away, so the tabs after it close up smoothly. */
	leaveClosingCopy(leaf: WorkspaceLeaf): void {
		const el = leaf.tabHeaderEl;
		if (!motionOK() || this.children.length < 2 || !el.isConnected || !el.offsetWidth) return;
		const copy = el.cloneNode(true) as HTMLElement;
		copy.removeAttribute('draggable');
		copy.removeAttribute('aria-label');
		copy.setAttribute('aria-hidden', 'true');
		copy.removeClass('is-active', 'is-entering', 'is-sliding', 'is-dragging');
		copy.addClass('is-closing');
		copy.style.maxWidth = `${el.offsetWidth}px`;
		// Before the copy, which pushes the tab along.
		if (leaf === this.activeLeaf) this.frameWas = frameBox(this.tabsEl);
		el.before(copy);
		let gone = false;
		const done = () => { if (gone) return; gone = true; copy.remove(); this.updateOverflow(); };
		copy.addEventListener('animationend', done, { once: true });
		window.setTimeout(done, 400);
	}

	/** Move `leaf` one place along the strip (-1 left or up, 1 right or down), sliding; false at the end. Its tab keeps the keyboard. */
	moveTab(leaf: WorkspaceLeaf, by: -1 | 1): boolean {
		const at = this.children.indexOf(leaf);
		const to = at + by;
		if (at === -1 || to < 0 || to >= this.children.length) return false;
		const had = document.activeElement === leaf.tabHeaderEl;
		const open = this.workspace.activeLeaf === leaf;
		this.slideTabs(() => { this.removeChild(leaf); this.insertChild(to, leaf); });
		// Taken out and put back, it stays the tab open (and the one with the keyboard, if it had it).
		if (open) this.workspace.setActiveLeaf(leaf, { focus: false });
		if (had) leaf.tabHeaderEl.focus();
		this.workspace.requestSaveLayout();
		return true;
	}

	/** Rearrange the tabs, those that move sliding from where they were rather than jumping. */
	slideTabs(change: () => void): void {
		if (!motionOK()) { change(); return; }
		const was = new Map(this.children.map((l) => [l, l.tabHeaderEl.getBoundingClientRect()]));
		const frameWas = frameBox(this.tabsEl);
		this.holdFrame = true;
		try { change(); } finally { this.holdFrame = false; }
		for (const l of this.children) {
			const from = was.get(l);
			const el = l.tabHeaderEl;
			if (from === undefined || !el.offsetWidth) continue;
			const to = el.getBoundingClientRect();
			const column = isColumn(this.tabsEl);
			const by = column ? from.top - to.top : from.left - to.left;
			if (Math.abs(by) < 1) continue;
			el.removeClass('is-sliding');
			el.style.transform = `translate${column ? 'Y' : 'X'}(${by}px)`;
			void el.offsetWidth;
			el.addClass('is-sliding');
			el.style.transform = '';
			const end = (e: TransitionEvent) => {
				if (e.propertyName !== 'transform') return;
				el.removeClass('is-sliding');
				el.removeEventListener('transitionend', end);
			};
			el.addEventListener('transitionend', end);
		}
		// The frame rides on its own tab's slide; this is only for a different tab now shown.
		glideFrame(this.tabsEl, frameWas);
	}

	/**
	 * Stacked tabs: every tab shown side by side at a reading width, scrolling sideways, each with a spine carrying
	 * its title; as they scroll, earlier tabs fold into spines at the left and later ones at the right.
	 */
	stacked = false;

	setStacked(on: boolean): void {
		this.stacked = on;
		this.containerEl.toggleClass('mod-stacked', on);
		this.syncSide();
		const current = this.activeLeaf;
		if (current) this.selectTab(current);
		this.updateStackInsets();
		this.workspace.requestSaveLayout();
	}

	/**
	 * Looseleaf: keep the tab strip over the pages' bodies only. On the left it starts after the spine of the first page
	 * that is not folded (those before it are folded spines); on the right it ends where the spines folded there begin.
	 */
	updateStackInsets(): void {
		this.updateStackBar();
		const strip = this.headerEl.style;
		if (!this.stacked || !this.children.length) {
			strip.removeProperty('--stack-inset-start');
			strip.removeProperty('--stack-inset-end');
			return;
		}
		const box = this.contentEl.getBoundingClientRect();
		if (!box.width) return;
		const rects = this.children.map((l) => l.containerEl.getBoundingClientRect());
		const spines = this.children.map((l) => l.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine')?.getBoundingClientRect() ?? null);
		// A page is folded at the left when the next page lies over its body, at the right when it sits past the pane.
		let first = 0;
		while (first < rects.length - 1 && rects[first + 1]!.left <= (spines[first]?.right ?? rects[first]!.left) + 1) first++;
		let last = rects.length - 1;
		while (last > first && rects[last]!.left >= box.right - (rects.length - last) * (spines[last]?.width ?? 0) - 1) last--;
		const start = Math.max(0, (spines[first]?.right ?? box.left) - box.left);
		const end = last < rects.length - 1 ? Math.max(0, box.right - rects[last + 1]!.left) : 0;
		strip.setProperty('--stack-inset-start', `${Math.round(start)}px`);
		strip.setProperty('--stack-inset-end', `${Math.round(end)}px`);
	}

	/**
	 * The pages' own scrollbar is hidden (it took a strip off the foot of every spine); this one lies over that strip
	 * instead: a thumb to drag, and a click beside it moves a page's width.
	 */
	private buildStackBar(): void {
		this.stackBarEl = this.containerEl.createDiv({ cls: 'workspace-stack-scrollbar', attr: { 'aria-hidden': 'true' } });
		this.stackThumbEl = this.stackBarEl.createDiv({ cls: 'workspace-stack-scrollbar-thumb' });
		const s = this.contentEl;
		this.stackThumbEl.addEventListener('pointerdown', (e) => {
			e.preventDefault();
			e.stopPropagation();
			const thumb = this.stackThumbEl;
			thumb.setPointerCapture(e.pointerId);
			thumb.addClass('is-dragging');
			const startX = e.clientX;
			const startLeft = s.scrollLeft;
			const track = this.stackBarEl.clientWidth - thumb.offsetWidth;
			const range = s.scrollWidth - s.clientWidth;
			const move = (ev: PointerEvent) => { if (track > 0) s.scrollLeft = startLeft + ((ev.clientX - startX) / track) * range; };
			const up = () => {
				thumb.removeClass('is-dragging');
				thumb.removeEventListener('pointermove', move);
				thumb.removeEventListener('pointerup', up);
				thumb.removeEventListener('pointercancel', up);
			};
			thumb.addEventListener('pointermove', move);
			thumb.addEventListener('pointerup', up);
			thumb.addEventListener('pointercancel', up);
		});
		this.stackBarEl.addEventListener('pointerdown', (e) => {
			if (e.target !== this.stackBarEl) return;
			e.preventDefault();
			const thumb = this.stackThumbEl.getBoundingClientRect();
			const page = Math.max(40, s.clientWidth * 0.8);
			s.scrollBy({ left: e.clientX < thumb.left ? -page : page, behavior: motionOK() ? 'smooth' : 'auto' });
		});
	}

	private updateStackBar(): void {
		const bar = this.stackBarEl;
		if (!bar) return;
		const s = this.contentEl;
		const over = this.stacked && s.scrollWidth - s.clientWidth > 1;
		bar.toggleClass('is-shown', over);
		if (!over) return;
		const track = bar.clientWidth;
		const width = Math.max(32, (s.clientWidth / s.scrollWidth) * track);
		const left = (s.scrollLeft / (s.scrollWidth - s.clientWidth)) * (track - width);
		this.stackThumbEl.style.width = `${Math.round(width)}px`;
		this.stackThumbEl.style.transform = `translateX(${Math.round(left)}px)`;
	}

	removeChild(leaf: WorkspaceLeaf): void {
		const i = this.children.indexOf(leaf);
		if (i === -1) return;
		const active = this.activeLeaf;
		if (active === leaf) this.frameWas ??= frameBox(this.tabsEl);
		this.children.splice(i, 1);
		leaf.tabHeaderEl.detach();
		leaf.containerEl.detach();
		leaf.parent = null;
		if (this.children.length) {
			this.selectTab(active && active !== leaf ? active : this.children[Math.min(i, this.children.length - 1)]!);
		}
		this.updateOverflow();
	}

	/** Mark which ends of the tab strip hide tabs, and whether there are enough tabs for the tab list button. */
	updateOverflow(): void {
		this.headerEl.toggleClass('mod-many-tabs', this.children.length > 2);
		// Narrow tabs: the room goes to the titles, and only the shown tab keeps its close button.
		const width = this.children[0]?.tabHeaderEl.offsetWidth ?? 0;
		this.headerEl.toggleClass('mod-tight-tabs', !isColumn(this.tabsEl) && width > 0 && width < 124);
		this.updateEnds();
		markLongTitles(this.tabsEl);
	}

	/** What scrolling the strip changes: which ends hide tabs, and where the shown tab stands on the strip's line. */
	private updateEnds(): void {
		const s = this.tabsEl;
		// By where the last tab is laid out as well: a frame gliding in from a tab that has gone (glideFrame) reaches past
		// the end for a moment, and is not a hidden tab.
		const last = s.lastElementChild as HTMLElement | null;
		if (isColumn(s)) {
			const more = s.scrollHeight - s.clientHeight > 1 && !!last && last.offsetTop + last.offsetHeight + parseFloat(getComputedStyle(s).paddingBottom) - s.clientHeight > 1;
			this.headerEl.toggleClass('mod-overflowing', more);
			s.toggleClass('mod-hidden-start', more && s.scrollTop > 1);
			s.toggleClass('mod-hidden-end', more && s.scrollTop < s.scrollHeight - s.clientHeight - 1);
			placeTabLine(this.headerEl, s);
			return;
		}
		const over = s.scrollWidth - s.clientWidth > 1 && !!last && last.offsetLeft + last.offsetWidth + parseFloat(getComputedStyle(s).paddingRight) - s.clientWidth > 1;
		this.headerEl.toggleClass('mod-overflowing', over);
		s.toggleClass('mod-hidden-start', over && s.scrollLeft > 1);
		s.toggleClass('mod-hidden-end', over && s.scrollLeft < s.scrollWidth - s.clientWidth - 1);
		placeTabLine(this.headerEl, s);
	}

	/** Scroll the tab strip so a tab is in full view, clear of the faded edges. */
	revealTab(leaf: WorkspaceLeaf): void {
		const s = this.tabsEl;
		if (isColumn(s)) {
			if (s.scrollHeight <= s.clientHeight) return;
			const el = leaf.tabHeaderEl, fade = Math.max(0, Math.min(24, (s.clientHeight - el.offsetHeight) / 2));
			const top = el.offsetTop - fade, foot = el.offsetTop + el.offsetHeight + fade - s.clientHeight;
			const to = s.scrollTop > top ? top : s.scrollTop < foot ? foot : s.scrollTop;
			if (to !== s.scrollTop) s.scrollTo({ top: Math.max(0, to), behavior: motionOK() ? 'smooth' : 'auto' });
			this.updateOverflow();
			return;
		}
		if (s.scrollWidth <= s.clientWidth) return;
		const strip = s.getBoundingClientRect();
		const tab = leaf.tabHeaderEl.getBoundingClientRect();
		if (!strip.width || !tab.width) return;
		const fade = Math.min(24, (strip.width - tab.width) / 2);
		let to: number | null = null;
		if (tab.left < strip.left + fade) to = s.scrollLeft - (strip.left + fade - tab.left);
		else if (tab.right > strip.right - fade) to = s.scrollLeft + tab.right - (strip.right - fade);
		if (to !== null) {
			this.wheelTarget = null;
			s.scrollTo({ left: Math.max(0, Math.min(s.scrollWidth - s.clientWidth, to)), behavior: motionOK() ? 'smooth' : 'auto' });
		}
		this.updateOverflow();
	}

	/** Where looseleaf tabs are sliding to, and when they will be there at the latest. */
	private slide = { to: 0, until: 0 };

	/**
	 * Slide looseleaf tabs so a tab is in full view, clear of the spines folded at either side. The tabs are sticky,
	 * so scrollIntoView takes a folded one for shown: work from where each would sit unstuck instead.
	 */
	revealStacked(leaf: WorkspaceLeaf, smooth = motionOK()): void {
		const s = this.contentEl;
		const i = this.children.indexOf(leaf);
		if (i === -1 || s.scrollWidth <= s.clientWidth) return;
		let x = 0;
		for (let k = 0; k < i; k++) x += this.children[k]!.containerEl.offsetWidth;
		const w = leaf.containerEl.offsetWidth;
		const spine = leaf.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine')?.offsetWidth ?? 0;
		const max = s.scrollWidth - s.clientWidth;
		// Shown in full when its left edge is past the spines before it and its right edge short of those after it.
		const lo = x + w - s.clientWidth + (this.children.length - 1 - i) * spine;
		const hi = x - i * spine;
		// Too many spines to show it whole: its start, whichever way it is come to; the last tab, which has none after
		// it, flush with the end.
		const crowded = i === this.children.length - 1 ? lo : hi;
		// Part-way through a slide, go by where it is heading: a tab in view now may be about to be covered.
		const from = performance.now() < this.slide.until ? this.slide.to : s.scrollLeft;
		const to = Math.max(0, Math.min(max, lo > hi ? crowded : from > hi ? hi : from < lo ? lo : from));
		if (Math.abs(to - from) <= 1 && Math.abs(to - s.scrollLeft) <= 1) return;
		this.slide = { to, until: smooth ? performance.now() + 1000 : 0 };
		s.scrollTo({ left: to, behavior: smooth ? 'smooth' : 'auto' });
	}

	/** The tab list button's menu: every tab in the pane, the shown one ticked. */
	/** A leaf's tab for the keyboard: its spine in looseleaf tabs, else its tab. */
	private tabOf(leaf: WorkspaceLeaf): HTMLElement {
		return (this.stacked && leaf.spine) || leaf.tabHeaderEl;
	}

	/**
	 * What the arrows stop on along the tab bar: the tabs that show (in looseleaf, the spines, which are its tabs), then
	 * the bar's buttons (New tab, the tab list).
	 */
	private stripStops(): HTMLElement[] {
		const shown = (el: HTMLElement) => el.isConnected && el.getClientRects().length > 0;
		const tabs = this.children.map((l) => this.tabOf(l));
		return [
			...tabs.filter(shown),
			...[...this.headerEl.querySelectorAll<HTMLElement>(':scope > .clickable-icon[tabindex]')].filter(shown),
		];
	}

	/**
	 * What an arrow does on the tab bar: go along it (`by`), into the page, or out of it (up from a bar, left from a
	 * column). Null for any other key.
	 */
	stripKey(key: string): { by: 1 | -1 } | 'in' | 'out' | null {
		const [back, on, into, out] = isColumn(this.tabsEl)
			? ['ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'];
		return key === back ? { by: -1 } : key === on ? { by: 1 } : key === into ? 'in' : key === out ? 'out' : null;
	}

	/** Whether the keyboard is on this pane's tabs: a tab, a looseleaf spine or one of the bar's buttons. */
	get hasStripFocus(): boolean {
		const el = document.activeElement;
		return !!el && (this.headerEl.contains(el) || !!el.closest('.workspace-leaf-spine') && this.containerEl.contains(el));
	}

	/**
	 * The keyboard out of the tabs: from a bar, up; from a column, left. To the tabs of the pane there, else to what is
	 * at the window's edge (the Jetty, or a folded sidebar's strip).
	 */
	leaveStrip(from: HTMLElement): boolean {
		const column = isColumn(this.tabsEl);
		if (stepToPaneTabs(this.workspace, this, column ? 'left' : 'up', false)) return true;
		const e = new CustomEvent(column ? 'ragstone-tabs-edge' : 'ragstone-tabs-up', { bubbles: true, cancelable: true, detail: -1 });
		from.dispatchEvent(e);
		return e.defaultPrevented;
	}

	/** Whether this pane's tabs run down its left side. */
	get tabsBeside(): boolean { return isColumn(this.tabsEl) && !this.stacked; }

	/** The keyboard from the page up past a column of tabs, to the pane above or the Jetty. False when the tabs are above the page. */
	leaveTop(from: HTMLElement): boolean {
		if (!this.tabsBeside) return false;
		if (stepToPaneTabs(this.workspace, this, 'up', from.getAttribute('role') === 'tab')) return true;
		const up = new CustomEvent('ragstone-tabs-up', { bubbles: true, cancelable: true });
		from.dispatchEvent(up);
		return up.defaultPrevented;
	}

	/**
	 * ← → (↑ ↓ in a column) from `from` to the next stop along the tab bar, then on to the tabs of the pane beside it.
	 * With no pane there, up past the first of a column sends `ragstone-tabs-up`, as ↑ from a bar does, and past either
	 * end of a bar it sends `ragstone-tabs-edge` (detail: the direction), so a folded sidebar's strip beside it can take the keyboard, by cancelling it. False when nothing did.
	 */
	stepStrip(from: HTMLElement, dir: 1 | -1): boolean {
		const stops = this.stripStops();
		const next = stops[stops.indexOf(from) + dir];
		// The last looseleaf spine leads straight to the next pane's first, the two rows as one: New tab is above, by ↑.
		if (this.stacked && dir > 0 && from.matches('.workspace-leaf-spine') && !next?.matches('.workspace-leaf-spine') && stepToPaneTabs(this.workspace, this, 'right', true)) return true;
		if (next) { next.focus(); return true; }
		if (isColumn(this.tabsEl)) return dir < 0 ? this.leaveTop(from) : stepToPaneTabs(this.workspace, this, 'down', true);
		if (stepToPaneTabs(this.workspace, this, dir < 0 ? 'left' : 'right', true)) return true;
		const edge = new CustomEvent('ragstone-tabs-edge', { bubbles: true, cancelable: true, detail: dir });
		from.dispatchEvent(edge);
		return edge.defaultPrevented;
	}

	/** The keyboard to `leaf`'s tab from below (its spine in looseleaf tabs). False when it does not show. */
	focusStrip(leaf: WorkspaceLeaf): boolean {
		const to = this.tabOf(leaf);
		if (!this.stripStops().includes(to)) return false;
		to.focus();
		return true;
	}

	/** The keyboard to the bar's New tab button, from a looseleaf spine below it. False when it does not show. */
	focusNewTab(): boolean {
		const add = this.headerEl.querySelector<HTMLElement>(':scope > .workspace-tab-header-new-tab');
		if (!add || !add.getClientRects().length) return false;
		add.focus();
		return true;
	}

	/**
	 * Arrows on one of the tab bar's buttons (in a column, turned: stripKey): ← → along the bar, ↓ to the current page's spine in looseleaf tabs (else
	 * into the page), ↑ to what is above (the Jetty).
	 */
	private stripKeys(e: KeyboardEvent, button: HTMLElement): void {
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		const to = this.stripKey(e.key);
		if (!to) return;
		if (typeof to === 'object') {
			if (this.stepStrip(button, to.by)) e.preventDefault();
		} else if (to === 'in') {
			const leaf = this.currentTab >= 0 ? this.children[this.currentTab] : this.children[0];
			if (!leaf) return;
			e.preventDefault();
			if (!(this.stacked && this.focusStrip(leaf))) leaf.focusFromStrip();
		} else if (this.leaveStrip(button)) {
			e.preventDefault();
		}
	}

	showTabList(anchor: HTMLElement): void {
		const menu = new Menu();
		for (const leaf of this.children) {
			menu.addItem((i) => {
				i.setTitle(leaf.getDisplayText()).setIcon(leaf.getIcon()).onClick(() => {
					this.workspace.setActiveLeaf(leaf, { focus: true });
				});
				if (leaf === this.activeLeaf) i.setChecked(true);
			});
		}
		const r = anchor.getBoundingClientRect();
		menu.showAtPosition({ x: r.left, y: r.bottom });
	}

	selectTab(leaf: WorkspaceLeaf): void {
		const changes = !leaf.tabHeaderEl.hasClass('is-active');
		const frameWas = this.frameWas ?? (changes ? frameBox(this.tabsEl) : null);
		this.frameWas = null;
		this.currentTab = Math.max(0, this.children.indexOf(leaf));
		const n = this.children.length;
		this.children.forEach((l, i) => {
			const on = i === this.currentTab;
			l.containerEl.toggle(on || this.stacked);
			l.tabHeaderEl.toggleClass('is-active', on);
			l.tabHeaderEl.setAttr('aria-selected', String(on));
			l.containerEl.toggleClass('is-stack-active', this.stacked && on);
			l.setSpine(this.stacked);
			// Where it sticks while scrolling: after the spines before it, before the spines after it.
			l.containerEl.style.setProperty('--stack-before', String(i));
			l.containerEl.style.setProperty('--stack-after', String(n - 1 - i));
		});
		if (frameWas && !this.holdFrame && this.workspace.layoutReady) glideFrame(this.tabsEl, frameWas);
		placeTabLine(this.headerEl, this.tabsEl);
		// First, so the tab list button has its place before the shown tab is brought into view beside it.
		this.updateOverflow();
		if (this.stacked) this.revealStacked(leaf);
		else this.revealTab(leaf);
		this.updateStackBar();
		if (leaf.view) leaf.view.onResize();
	}

	get activeLeaf(): WorkspaceLeaf | null { return this.children[this.currentTab] ?? null; }
}
