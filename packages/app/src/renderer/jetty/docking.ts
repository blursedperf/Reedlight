/** Where the Jetty docks: the top tray or a sidebar on the left or right, the folded side strip and its keys, and the dock menu. */
import { Menu, Notice, setIcon, setTooltip } from '@ragstone/api';
import type { Jetty } from './jetty';
import type { JettyDock } from './sidebars-model';
import { applySidebarWidth, syncScrollFades } from './sizing';

/** Switch where the Jetty docks: top tray, left sidebar, or right sidebar. */
export function setDock(jetty: Jetty, dock: JettyDock, opts: { announce?: boolean; open?: boolean } = {}): void {
	const prev = jetty.dock;
	void jetty.app.setConfig('jettyDock', dock);
	if (dock !== 'top') void jetty.app.setConfig('jettySidebarOpen', true);
	applyDock(jetty, dock);
	if (opts.open !== false && dock !== 'top' && !jetty.opened) jetty.open({ focus: false });
	if (opts.announce !== false && prev !== dock) {
		const msg = dock === 'top' ? 'Jetty docked at the top.' : `Jetty docked as a collapsible ${dock} sidebar.`;
		new Notice(msg);
	}
}

/** Show the dock position the settings now say. */
export function applyDockFromConfig(jetty: Jetty): void {
	applyDock(jetty);
	if (jetty.isSidebar && jetty.app.config.jettySidebarOpen !== false && !jetty.opened) jetty.open({ focus: false });
}

/** Restore expanded sidebar if saved on launch (called after planks are registered). */
export function restoreSidebarIfOpen(jetty: Jetty): void {
	if (jetty.isSidebar && jetty.app.config.jettySidebarOpen !== false && !jetty.opened) jetty.open({ focus: false });
}

export function applyDock(jetty: Jetty, dock = jetty.dock): void {
	const sidebar = dock !== 'top';
	const ws = jetty.app.workspace.containerEl;
	jetty.el.toggleClass('is-sidebar', sidebar);
	jetty.el.toggleClass('is-sidebar-left', dock === 'left');
	jetty.el.toggleClass('is-sidebar-right', dock === 'right');
	jetty.railEl.toggleClass('mod-left', dock === 'left');
	jetty.railEl.toggleClass('mod-right', dock === 'right');
	jetty.handleEl.toggleClass('is-sidebar-docked', sidebar);
	if (dock === 'left') {
		ws.prepend(jetty.railEl, jetty.el);
	} else if (dock === 'right') {
		ws.append(jetty.el, jetty.railEl);
	} else {
		jetty.railEl.remove();
		jetty.handleEl.after(jetty.el);
	}
	jetty.applyMode();
	setIcon(jetty.handleIconEl, dock === 'left' ? 'panel-left' : dock === 'right' ? 'panel-right' : 'chevron-down');
	jetty.dockBtn.empty();
	setIcon(jetty.dockBtn, 'picture-in-picture');
	const dockLabel = dock === 'top' ? 'Jetty position (Top tray)…' : `Jetty position (${dock === 'left' ? 'Left' : 'Right'} sidebar)…`;
	jetty.dockBtn.setAttribute('aria-label', dockLabel);
	jetty.dockBtn.title = dockLabel;
	jetty.closeBtn.empty();
	if (sidebar) {
		setIcon(jetty.closeBtn, dock === 'left' ? 'panel-left-close' : 'panel-right-close');
		jetty.closeBtn.setAttribute('aria-label', 'Collapse Jetty sidebar');
		jetty.closeBtn.title = 'Collapse Jetty sidebar';
		jetty.railBtn.empty();
		setIcon(jetty.railBtn, dock === 'left' ? 'panel-left' : 'panel-right');
		jetty.resizeEl.setAttribute('aria-orientation', 'vertical');
		jetty.resizeEl.setAttribute('aria-label', 'Jetty sidebar width');
		jetty.resizeEl.setAttribute('aria-valuemin', '200');
		jetty.resizeEl.setAttribute('aria-valuemax', '560');
	} else {
		setIcon(jetty.closeBtn, 'x');
		jetty.closeBtn.setAttribute('aria-label', 'Close the Jetty (Esc)');
		jetty.closeBtn.title = 'Close the Jetty (Esc)';
		jetty.resizeEl.setAttribute('aria-orientation', 'horizontal');
		jetty.resizeEl.setAttribute('aria-label', 'Jetty height');
		jetty.resizeEl.setAttribute('aria-valuemin', '20');
		jetty.resizeEl.setAttribute('aria-valuemax', '80');
	}
	syncSidebarRail(jetty);
	applySidebarWidth(jetty);
	syncScrollFades(jetty);
	jetty.onDockChange?.(dock);
}

/** The keyboard to the folded sidebar's strip: its open plank's button. */
export function focusRail(jetty: Jetty): void {
	(jetty.railEl.querySelector<HTMLElement>('.jetty-sidebar-rail-tabs .is-active') ?? jetty.railBtn).focus();
}

/** ↑ ↓ along the strip (Home, End), Enter opens; → (← on the right) back to the notes beside it. */
export function railKeys(jetty: Jetty, e: KeyboardEvent): void {
	if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
	const btns = [...jetty.railEl.querySelectorAll<HTMLElement>('.jetty-sidebar-rail-btn')];
	const at = btns.indexOf(e.target as HTMLElement);
	if (at < 0) return;
	const to = (i: number) => { e.preventDefault(); btns[(i + btns.length) % btns.length]!.focus(); };
	if (e.key === 'ArrowDown') to(at + 1);
	else if (e.key === 'ArrowUp') to(at - 1);
	else if (e.key === 'Home') to(0);
	else if (e.key === 'End') to(btns.length - 1);
	else if (e.key === (jetty.dock === 'left' ? 'ArrowRight' : 'ArrowLeft')) {
		const leaf = jetty.app.workspace.getMostRecentLeaf?.() ?? jetty.app.workspace.activeLeaf;
		if (!leaf) return;
		e.preventDefault();
		if (!leaf.parent?.focusStrip(leaf)) jetty.app.workspace.setActiveLeaf(leaf, { focus: true });
	}
}

export function syncSidebarRail(jetty: Jetty): void {
	const showRail = jetty.isSidebar && !jetty.opened;
	if (showRail) jetty.railEl.removeAttribute('hidden');
	else jetty.railEl.setAttribute('hidden', '');
	jetty.railTabsEl.empty();
	if (!showRail) return;
	for (const p of jetty.app.jetty.orderedPlanks()) {
		const b = jetty.railTabsEl.createEl('button', {
			cls: `clickable-icon jetty-sidebar-rail-btn${p.id === jetty.plankId ? ' is-active' : ''}`,
			attr: { type: 'button', 'aria-label': p.title, 'data-plank': p.id },
		});
		setTooltip(b, p.title);
		setIcon(b, p.icon ?? 'layout-panel-left');
		b.addEventListener('click', () => jetty.open({ plank: p.id }));
	}
}

export function showDockMenu(jetty: Jetty): void {
	const menu = new Menu();
	const cur = jetty.dock;
	const addOpt = (dock: JettyDock, title: string, icon: string) => {
		menu.addItem((i) => i.setTitle(cur === dock ? `${title} ✓` : title).setIcon(icon).onClick(() => setDock(jetty, dock)));
	};
	addOpt('top', 'Top tray', 'panel-top');
	addOpt('left', 'Left sidebar', 'panel-left');
	addOpt('right', 'Right sidebar', 'panel-right');
	if (cur === 'top') {
		menu.addSeparator();
		const w = jetty.width;
		menu.addItem((i) => i.setTitle(w === 'readable' ? 'Readable width ✓' : 'Readable width').setIcon('fold-horizontal').onClick(() => jetty.setWidth('readable')));
		menu.addItem((i) => i.setTitle(w === 'window' ? 'Window width ✓' : 'Window width').setIcon('unfold-horizontal').onClick(() => jetty.setWidth('window')));
	}
	menu.addSeparator();
	const side = jetty.app.config.jettyVerticalTabs !== false;
	menu.addItem((i) => i.setTitle(side ? 'Plank tabs along the top' : 'Plank tabs down the side').setIcon(side ? 'panel-top' : 'panel-left').onClick(() => { void jetty.app.setConfig('jettyVerticalTabs', !side); }));
	const r = jetty.dockBtn.getBoundingClientRect();
	menu.showAtPosition({ x: r.left, y: r.bottom + 2 });
}

/**
 * The keys from the tab bars to the Jetty: ↑ from a tab, and ← or → past the end of the tab bar beside the folded
 * sidebar. Listened for on the document, and never removed (fixed after the moves: SPLIT_PLAN.md).
 */
export function listenAtTabEdges(jetty: Jetty, handleBtn: HTMLElement): void {
	document.addEventListener('ragstone-tabs-up', (e) => {
		// Docked as a sidebar: ↑ goes to its strip when folded, to its search field when open.
		if (jetty.isSidebar) {
			if (!jetty.opened && !jetty.railEl.hasAttribute('hidden')) { e.preventDefault(); focusRail(jetty); }
			else if (jetty.opened) { e.preventDefault(); jetty.focusZone('input'); }
			return;
		}
		if (jetty.opened) { e.preventDefault(); jetty.focusZone('input'); return; }
		if (handleBtn.getClientRects().length) { e.preventDefault(); handleBtn.focus(); }
	});
	// ← (→ on the right) past the end of the tab bar beside the folded sidebar: to the strip's plank.
	document.addEventListener('ragstone-tabs-edge', (e) => {
		if (e.defaultPrevented || !jetty.isSidebar || jetty.opened || jetty.railEl.hasAttribute('hidden')) return;
		const dir = (e as CustomEvent<number>).detail;
		if ((jetty.dock === 'left') !== (dir < 0)) return;
		// Only from a pane on the strip's side of the window (the nearest edge of every pane's tab bar).
		// The pane, not its tab bar: a looseleaf spine is in its page, outside the bar.
		const bar = (e.target as HTMLElement).closest<HTMLElement>('.workspace-tabs');
		if (!bar) return;
		const edge = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return jetty.dock === 'left' ? r.left : -r.right; };
		const bars = [...document.querySelectorAll<HTMLElement>('.workspace-tabs')].filter((el) => el.getClientRects().length);
		const nearest = Math.min(...bars.map(edge));
		if (edge(bar) > nearest + 8) return;
		e.preventDefault();
		focusRail(jetty);
	});
}
