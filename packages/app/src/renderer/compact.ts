/**
 * The compact layout (body.is-compact: a narrow window, such as an iPhone; docs/mobile/PLAN.md, Phase 2): one pane
 * at a time, its tabs behind an "Open tabs" button in the view header instead of a tab bar, no tiling, and a
 * swipe in from the left edge to go back. Panes already open stay open, out of sight: widening the window shows
 * them again. The Jetty is a sheet that rises from a button at the bottom, within thumb's reach and away from
 * the iPhone's Dynamic Island (decisions.md §9), and stays above the keyboard.
 */
import { type App, ItemView, Modal, type WorkspaceLeaf, setIcon } from '@ragstone/api';

/** True while the window has the compact layout. */
export function isCompact(): boolean {
	return document.body.classList.contains('is-compact');
}

/**
 * Not offered in the compact layout (docs/mobile/PLAN.md, Phase 2): making or moving between panes, arranging and
 * editing the Jetty's planks, and AGLC4's page preview, which needs a page's width beside the note.
 */
export const COMPACT_HIDDEN = new RegExp([
	/^app:(split-|focus-pane-|move-tab-|pane-|equalise-panes|zoom-pane|next-pane|previous-pane|rotate-split|close-pane|close-other-panes|merge-panes|layout-|save-layout|apply-layout|saved-layout-|toggle-stacked-tabs|toggle-vertical-tabs|toggle-vertical-plank-tabs)/.source,
	/^app:(?:arrange-planks|new-plank|jetty-dock-(?:top|left|right)|jetty-pin-plank-(?:left|right)|jetty-toggle-(?:left|right)-sidebar)$/.source,
	/^aglc-citations:(page-preview|ribbon-open-aglc4-page-preview)$/.source,
	/^bluebook-citations:(page-preview|ribbon-open-bluebook-page-preview)$/.source,
].join('|'));

/** How far in from the left edge a swipe back starts (CSS pixels), and how far it must travel. */
export const EDGE = 24;
export const SWIPE = 70;

export function registerCompact(app: App): void {
	const { workspace } = app;

	// One pane at a time while compact; the active one is what shows.
	const follow = () => {
		const compact = isCompact();
		workspace.singlePane = compact;
		if (compact && !workspace.activeLeaf) {
			let first: WorkspaceLeaf | null = null;
			workspace.iterateRootLeaves((l) => { first ??= l; });
			if (first) workspace.setActiveLeaf(first, { focus: false });
		}
	};
	follow();
	new MutationObserver(follow).observe(document.body, { attributes: true, attributeFilter: ['class'] });

	// Left out while compact, plugins' commands too (their own checks apply otherwise).
	app.commands.hidden = (c) => isCompact() && COMPACT_HIDDEN.test(c.id);

	// "Open tabs" in every view's header (shown only while compact).
	const withButton = new WeakSet<ItemView>();
	const addButtons = () => workspace.iterateRootLeaves((leaf) => {
		const view = leaf.view;
		if (!(view instanceof ItemView) || withButton.has(view)) return;
		withButton.add(view);
		const b = view.addAction('layers', 'Open tabs', () => new TabsModal(app).open());
		b.addClass('mod-open-tabs');
	});
	addButtons();

	// The tab bar is hidden: the title in the view's header opens the tab's menu (rename, Share…, export, close).
	workspace.containerEl.addEventListener('contextmenu', (e) => {
		const title = e.target instanceof Element ? e.target.closest('.view-header-title') : null;
		if (!isCompact() || !title) return;
		let leaf: WorkspaceLeaf | null = null;
		workspace.iterateRootLeaves((l) => { if (!leaf && l.view.containerEl.contains(title)) leaf = l; });
		if (!leaf) return;
		e.preventDefault();
		(leaf as WorkspaceLeaf).tabHeaderEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }));
	});
	workspace.on('layout-change', addButtons);
	workspace.on('active-leaf-change', addButtons);

	// Swipe in from the left edge: back to what this pane showed before (unless inside a horizontally scrolled area).
	let start: { x: number; y: number } | null = null;
	let done = false;
	const root = workspace.containerEl;
	const scrolledRight = (target: EventTarget | null): boolean => {
		let el = target instanceof Element ? target : null;
		while (el && el !== root) {
			if (el.scrollLeft > 1 && el.scrollWidth > el.clientWidth + 1) return true;
			el = el.parentElement;
		}
		return false;
	};
	root.addEventListener('touchstart', (e) => {
		const t = e.touches[0];
		start = isCompact() && e.touches.length === 1 && t && t.clientX <= EDGE && !scrolledRight(e.target) ? { x: t.clientX, y: t.clientY } : null;
		done = false;
	}, { passive: true });
	root.addEventListener('touchmove', (e) => {
		const t = e.touches[0];
		if (!start || done || !t) return;
		const dx = t.clientX - start.x, dy = Math.abs(t.clientY - start.y);
		if (dy > SWIPE) { start = null; return; }
		if (dx >= SWIPE && dx > dy * 2) {
			done = true;
			app.commands.executeCommandById('app:go-back');
		}
	}, { passive: true });
	root.addEventListener('touchend', () => { start = null; }, { passive: true });

	dockAtTheBottom(app);
	watchScrollFade(app.statusBarEl);
}

/** Mark horizontal overflow on a compact chrome strip so sticky chrome-coloured fades appear only when clipped. */
function watchScrollFade(el: HTMLElement | null): void {
	if (!el) return;
	let queued = false;
	const sync = () => {
		queued = false;
		const over = el.scrollWidth - el.clientWidth > 1;
		const hideStart = over && el.scrollLeft > 1;
		const hideEnd = over && el.scrollLeft < el.scrollWidth - el.clientWidth - 1;
		if (el.classList.contains('mod-hidden-start') !== hideStart) el.classList.toggle('mod-hidden-start', hideStart);
		if (el.classList.contains('mod-hidden-end') !== hideEnd) el.classList.toggle('mod-hidden-end', hideEnd);
	};
	const schedule = () => {
		if (queued) return;
		queued = true;
		requestAnimationFrame(sync);
	};
	el.addEventListener('scroll', schedule, { passive: true });
	if (typeof ResizeObserver !== 'undefined') new ResizeObserver(schedule).observe(el);
	// Observe child/text changes only (never attributes: toggling mod-hidden-* would re-trigger the observer).
	new MutationObserver(schedule).observe(el, { childList: true, subtree: true, characterData: true });
	window.addEventListener('resize', schedule);
	sync();
}

/** How far a swipe down on the Jetty's top closes it (CSS pixels). */
export const SHEET_SWIPE = 70;

/**
 * The Jetty on a narrow window: a full-width button at the bottom opens it, it rises as a sheet (styles in
 * styles/compact.css), sits above the keyboard, and a swipe down on its grab bar or search row closes it.
 */
function dockAtTheBottom(app: App): void {
	const container = document.querySelector<HTMLElement>('.app-container');
	if (!container) return;
	const button = container.createEl('button', { cls: 'compact-jetty-button', attr: { type: 'button', 'aria-label': 'Open the Jetty: notes, search, commands and planks' } });
	setIcon(button.createSpan({ cls: 'compact-jetty-icon' }), 'search');
	button.createSpan({ text: 'Jetty' });
	// On a touch screen it opens without the cursor in its search field, so no keyboard covers the planks (a tap on
	// the field brings it); with a mouse, the cursor is there as usual.
	button.addEventListener('click', () => {
		const ui = (app as unknown as { jettyUI?: { isOpen: boolean; open(o?: { focus?: boolean }): void; close(hide?: boolean): void } }).jettyUI;
		if (!ui) return;
		if (ui.isOpen) ui.close(true);
		else ui.open({ focus: !document.body.classList.contains('is-touch') });
	});

	// The sheet stands on the keyboard (--keyboard-inset: layout-mode.ts).

	// A grab bar on the Jetty, whenever one is built (it is built after this, and again in tests).
	const grab = () => {
		for (const d of Array.from(container.querySelectorAll<HTMLElement>('.jetty'))) {
			if (!d.querySelector(':scope > .compact-jetty-grab')) d.prepend(createDiv({ cls: 'compact-jetty-grab', attr: { 'aria-hidden': 'true' } }));
		}
	};
	grab();
	new MutationObserver(grab).observe(container, { childList: true });

	// A swipe down on the grab bar or the search row closes it.
	let from: { x: number; y: number } | null = null;
	document.addEventListener('touchstart', (e) => {
		const ui = (app as unknown as { jettyUI?: { isOpen: boolean } }).jettyUI;
		const t = e.touches[0];
		const onTop = e.target instanceof Element && !!e.target.closest('.jetty .compact-jetty-grab, .jetty .jetty-head');
		from = isCompact() && ui?.isOpen && e.touches.length === 1 && onTop && t ? { x: t.clientX, y: t.clientY } : null;
	}, { passive: true });
	document.addEventListener('touchmove', (e) => {
		const t = e.touches[0];
		if (!from || !t) return;
		const dy = t.clientY - from.y;
		const dx = Math.abs(t.clientX - from.x);
		if (dx > SHEET_SWIPE) { from = null; return; }
		if (dy >= SHEET_SWIPE && dy > dx * 1.5) {
			from = null;
			(app as unknown as { jettyUI?: { close(hide?: boolean): void } }).jettyUI?.close(true);
		}
	}, { passive: true });
	document.addEventListener('touchend', () => { from = null; }, { passive: true });
	document.addEventListener('touchcancel', () => { from = null; }, { passive: true });
}

/** Every open tab, in every pane: go to one, close one, or open a new one. */
export class TabsModal extends Modal {
	override onOpen(): void {
		this.setTitle('Open tabs');
		this.modalEl.addClass('mod-open-tabs');
		this.draw();
	}

	private draw(): void {
		const { contentEl } = this;
		contentEl.empty();
		const { workspace } = this.app;
		const leaves: WorkspaceLeaf[] = [];
		workspace.iterateRootLeaves((l) => { leaves.push(l); });
		const list = contentEl.createDiv({ cls: 'open-tabs-list', attr: { role: 'list' } });
		for (const leaf of leaves) {
			const row = list.createDiv({ cls: `open-tabs-item${leaf === workspace.activeLeaf ? ' is-active' : ''}`, attr: { role: 'listitem' } });
			const go = row.createEl('button', { cls: 'open-tabs-go', attr: { type: 'button' } });
			setIcon(go.createSpan({ cls: 'open-tabs-icon' }), leaf.view.getIcon());
			go.createSpan({ cls: 'open-tabs-title', text: leaf.getDisplayText() || 'New tab' });
			go.addEventListener('click', () => {
				leaf.parent?.selectTab(leaf);
				workspace.setActiveLeaf(leaf, { focus: true });
				this.close();
			});
			const close = row.createEl('button', { cls: 'clickable-icon open-tabs-close', attr: { type: 'button', 'aria-label': `Close ${leaf.getDisplayText() || 'tab'}` } });
			setIcon(close, 'x');
			close.addEventListener('click', () => { leaf.detach(); window.setTimeout(() => this.draw(), 80); });
		}
		const add = contentEl.createEl('button', { cls: 'mod-cta open-tabs-new', text: 'New tab', attr: { type: 'button' } });
		add.addEventListener('click', () => {
			const leaf = workspace.getLeaf('tab');
			workspace.setActiveLeaf(leaf, { focus: true });
			this.close();
		});
	}
}
