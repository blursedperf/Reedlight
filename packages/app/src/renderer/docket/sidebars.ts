/**
 * Pinned Docket panel sidebars: drag any Docket panel tab to the left or right edge of the workspace
 * (or right-click a tab / run a command) to pin it as a collapsible, resizable sidebar beside your notes.
 * When no panels are pinned on a side, nothing is rendered on that side.
 */
import { type App, type DocketPanel, type DocketPanelUI, Menu, Notice, Platform, setIcon } from '@fen/api';
import { type Docket, revealInList } from './docket';
import { empty, row, section } from './panels/common';
import {
	type DocketSidebarsConfig,
	type SidebarSide,
	clampSidebarWidth,
	parseSidebarsConfig,
	pinPanelToSide,
	pinnedSideOf,
	reorderSidebarPanel,
	selectSidebarPanel,
	setSidebarWidth,
	toggleSidebarCollapsed,
	unpinPanel,
} from './sidebars-model';

const PANEL_MIME = 'text/x-fen-panel';

interface SideDom {
	root: HTMLElement;
	rail: HTMLElement;
	railTop: HTMLElement;
	railTabs: HTMLElement;
	pane: HTMLElement;
	head: HTMLElement;
	tabs: HTMLElement;
	controls: HTMLElement;
	body: HTMLElement;
	resize: HTMLElement;
	dropzone: HTMLElement;
	renderedId: string | null;
	shownPanel: DocketPanel | null;
	renderSeq: number;
}

export class DocketSidebars {
	private sides: Record<SidebarSide, SideDom>;
	private draggingPanel: string | null = null;
	private detach: (() => void)[] = [];
	private refreshTimer = 0;
	private editTimer = 0;

	constructor(private app: App, private docket: Docket) {
		const ws = app.workspace.containerEl;
		ws.addClass('has-docket-sidebars');
		const rootSplit = ws.querySelector<HTMLElement>('.workspace-split.mod-root');

		this.sides = {
			left: this.buildSide('left', ws, rootSplit),
			right: this.buildSide('right', ws, rootSplit),
		};

		// Hook into Docket tab dragging, context menus, dock changes, and panel refreshes.
		docket.onPanelDragStart = (id) => this.startDrag(id);
		docket.onPanelDragEnd = () => this.endDrag();
		docket.onTabContextMenu = (e, id) => this.showTabMenu(e, id);
		docket.onPanelRefresh = () => this.scheduleRefresh(0);
		docket.onDockChange = () => { this.endDrag(); this.renderAll(); };

		const on = <T extends { offref(r: unknown): void }>(target: T, ref: unknown) => {
			this.detach.push(() => target.offref(ref));
		};
		on(app.docket, app.docket.on('changed', () => this.renderAll()));
		on(app.docket, app.docket.on('refresh-panel', (id: string) => this.refreshPanelId(id)));
		on(app.workspace, app.workspace.on('active-leaf-change', () => this.scheduleRefresh(20)));
		on(app.workspace, app.workspace.on('subjects-changed', () => this.scheduleRefresh(20)));
		on(app.workspace, app.workspace.on('editor-change', () => this.scheduleEditRefresh()));
		for (const ev of ['create', 'delete', 'rename'] as const) {
			on(app.vault, app.vault.on(ev, () => this.scheduleRefresh(120)));
		}
		on(app, app.on('lock-change', () => this.scheduleRefresh(20)));
		on(app, app.on('config-changed', (key: string) => {
			if (key === 'docketSidebars' || key === 'docketDock') this.renderAll();
		}));

		// Clean up drop zones if a drag ends outside the window.
		const onGlobalDragEnd = () => this.endDrag();
		window.addEventListener('dragend', onGlobalDragEnd);
		window.addEventListener('drop', onGlobalDragEnd);
		this.detach.push(() => {
			window.removeEventListener('dragend', onGlobalDragEnd);
			window.removeEventListener('drop', onGlobalDragEnd);
		});

		this.renderAll();
	}

	/** Pinned panel sidebars are only available while the Docket is docked at the top. */
	private get allowed(): boolean { return !this.docket.isSidebar; }

	private config(): DocketSidebarsConfig {
		return parseSidebarsConfig(this.app.config.docketSidebars);
	}

	private save(next: DocketSidebarsConfig): void {
		void this.app.setConfig('docketSidebars', next);
		this.renderAll(next);
	}

	private buildSide(side: SidebarSide, ws: HTMLElement, rootSplit: HTMLElement | null): SideDom {
		const root = createDiv({ cls: `docket-pinned-sidebar mod-${side}`, attr: { hidden: '', 'data-side': side } });
		const rail = root.createDiv({ cls: 'docket-pinned-rail' });
		const railTop = rail.createDiv({ cls: 'docket-pinned-rail-top' });
		const railTabs = rail.createDiv({ cls: 'docket-pinned-rail-tabs' });
		const pane = root.createDiv({ cls: 'docket-pinned-pane' });
		const head = pane.createDiv({ cls: 'docket-pinned-head' });
		const tabs = head.createDiv({ cls: 'docket-pinned-tabs', attr: { role: 'tablist', 'aria-label': `${side === 'left' ? 'Left' : 'Right'} pinned planks` } });
		const controls = head.createDiv({ cls: 'docket-pinned-controls' });
		const body = pane.createDiv({ cls: 'docket-panel docket-pinned-body', attr: { role: 'tabpanel', tabindex: '-1' } });
		body.addEventListener('scroll', () => this.updateScrollFade(body), { passive: true });
		const resize = root.createDiv({
			cls: 'docket-pinned-resize',
			attr: { role: 'separator', 'aria-orientation': 'vertical', 'aria-label': `Resize ${side} sidebar`, 'aria-valuemin': '200', 'aria-valuemax': '560' },
		});

		// Drop zone shown along the edge of .workspace while dragging any Docket panel tab.
		const dropzone = ws.createDiv({ cls: `docket-sidebar-dropzone mod-${side}`, attr: { hidden: '', 'data-drop-side': side } });
		const badge = dropzone.createDiv({ cls: 'docket-sidebar-dropzone-label' });
		setIcon(badge.createSpan({ cls: 'docket-option-icon' }), side === 'left' ? 'panel-left' : 'panel-right');
		badge.createSpan({ text: `Pin to ${side} sidebar` });

		if (rootSplit) {
			if (side === 'left') rootSplit.before(root);
			else rootSplit.after(root);
		} else {
			if (side === 'left') ws.prepend(root);
			else ws.append(root);
		}

		const wireDropTarget = (el: HTMLElement) => {
			el.addEventListener('dragover', (e) => {
				if (!this.isPanelDrag(e)) return;
				e.preventDefault();
				if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
				el.addClass('is-drag-over');
			});
			el.addEventListener('dragleave', (e) => {
				if (!el.contains(e.relatedTarget as Node | null)) el.removeClass('is-drag-over');
			});
			el.addEventListener('drop', (e) => {
				el.removeClass('is-drag-over');
				const id = this.draggedPanelId(e);
				if (!id) return;
				e.preventDefault();
				e.stopPropagation();
				this.endDrag();
				this.pin(id, side);
			});
		};
		wireDropTarget(dropzone);
		wireDropTarget(root);

		resize.addEventListener('pointerdown', (e) => this.startResize(side, e));
		body.addEventListener('keydown', (e) => this.onBodyKey(body, e));

		return { root, rail, railTop, railTabs, pane, head, tabs, controls, body, resize, dropzone, renderedId: null, shownPanel: null, renderSeq: 0 };
	}

	private isPanelDrag(e: DragEvent): boolean {
		return !!this.draggingPanel || !!e.dataTransfer?.types.includes(PANEL_MIME);
	}

	private draggedPanelId(e: DragEvent): string | null {
		const raw = e.dataTransfer?.getData(PANEL_MIME) || this.draggingPanel;
		return raw || null;
	}

	private startDrag(panelId: string): void {
		if (!this.allowed) return;
		this.draggingPanel = panelId;
		for (const side of ['left', 'right'] as const) {
			this.sides[side].dropzone.removeAttribute('hidden');
		}
	}

	private endDrag(): void {
		this.draggingPanel = null;
		for (const side of ['left', 'right'] as const) {
			const s = this.sides[side];
			s.dropzone.setAttribute('hidden', '');
			s.dropzone.removeClass('is-drag-over');
			s.root.removeClass('is-drag-over');
		}
	}

	/** Pin `panelId` to `side`, expand that sidebar, and dismiss peek Docket if open. Only active when Docket is at the top. */
	pin(panelId: string, side: SidebarSide): void {
		if (!this.allowed) return;
		const id = panelId;
		const panel = this.app.docket.panels.get(id);
		if (!panel) return;
		const next = pinPanelToSide(this.config(), id, side);
		this.save(next);
		if (this.docket.isOpen && this.docket.mode === 'peek' && !this.docket.isSidebar) this.docket.close(true);
		new Notice(`Pinned “${panel.title}” to the ${side} sidebar.`);
	}

	/** Unpin `panelId` from whichever sidebar holds it. */
	unpin(panelId: string): void {
		const id = panelId;
		const prev = this.config();
		if (!pinnedSideOf(prev, id)) return;
		this.save(unpinPanel(prev, id));
	}

	/** Collapse or expand the pinned sidebar on `side`. Returns false if unavailable or empty. */
	toggle(side: SidebarSide): boolean {
		if (!this.allowed) return false;
		const cur = this.config();
		const live = cur[side].panels.filter((id) => this.app.docket.panels.has(id));
		if (!live.length) return false;
		this.save(toggleSidebarCollapsed(cur, side));
		return true;
	}

	/** Context menu for a Docket panel tab: pin to left/right sidebar, or unpin (top-docked Docket only). */
	showTabMenu(e: MouseEvent, panelId: string): void {
		if (!this.allowed) return;
		e.preventDefault();
		e.stopPropagation();
		const id = panelId;
		const side = pinnedSideOf(this.config(), id);
		const menu = new Menu();
		if (side !== 'left') menu.addItem((i) => i.setTitle('Pin to left sidebar').setIcon('panel-left').onClick(() => this.pin(id, 'left')));
		if (side !== 'right') menu.addItem((i) => i.setTitle('Pin to right sidebar').setIcon('panel-right').onClick(() => this.pin(id, 'right')));
		if (side) menu.addItem((i) => i.setTitle('Unpin from sidebar').setIcon('pin-off').onClick(() => this.unpin(id)));
		menu.showAtMouseEvent(e);
	}

	private scheduleRefresh(delayMs: number): void {
		window.clearTimeout(this.refreshTimer);
		if (delayMs === 0) { this.refreshVisible(); return; }
		this.refreshTimer = window.setTimeout(() => this.refreshVisible(), delayMs);
	}

	private scheduleEditRefresh(): void {
		window.clearTimeout(this.editTimer);
		this.editTimer = window.setTimeout(() => this.refreshVisible(), 350);
	}

	private refreshPanelId(id: string): void {
		if (!this.allowed) return;
		const target = id;
		const cfg = this.config();
		for (const side of ['left', 'right'] as const) {
			if (!cfg[side].collapsed && cfg[side].active === target) void this.renderBody(side, target);
		}
	}

	private refreshVisible(): void {
		if (!this.allowed) return;
		const cfg = this.config();
		for (const side of ['left', 'right'] as const) {
			const s = cfg[side];
			if (s.collapsed || !s.active || !this.app.docket.panels.has(s.active)) continue;
			void this.renderBody(side, s.active);
		}
	}

	renderAll(cfg = this.config()): void {
		this.renderSide('left', cfg);
		this.renderSide('right', cfg);
	}

	private renderSide(side: SidebarSide, cfg: DocketSidebarsConfig): void {
		const dom = this.sides[side];
		const state = cfg[side];
		const panels = this.allowed
			? state.panels
				.map((id) => this.app.docket.panels.get(id))
				.filter((p): p is DocketPanel => Boolean(p))
			: [];

		if (!panels.length) {
			dom.renderSeq++;
			dom.shownPanel?.hide?.();
			dom.shownPanel = null;
			dom.renderedId = null;
			dom.body.empty();
			dom.root.setAttribute('hidden', '');
			dom.root.removeClass('is-collapsed');
			return;
		}

		const activePanel = panels.find((p) => p.id === state.active) ?? panels[0]!;
		dom.root.removeAttribute('hidden');
		dom.root.toggleClass('is-collapsed', state.collapsed);
		dom.root.style.setProperty('--sidebar-width', `${state.width}px`);
		dom.resize.setAttribute('aria-valuenow', String(state.width));

		// Collapsed rail: top header-band expand button + panel icon strip below the hairline.
		dom.railTop.empty();
		const expandBtn = dom.railTop.createEl('button', {
			cls: 'clickable-icon docket-pinned-rail-btn',
			attr: { type: 'button', 'aria-label': `Expand ${side} sidebar`, title: `Expand ${side} sidebar` },
		});
		setIcon(expandBtn, side === 'left' ? 'panel-left' : 'panel-right');
		expandBtn.addEventListener('click', () => this.save(toggleSidebarCollapsed(this.config(), side, false)));
		dom.railTabs.empty();
		for (const p of panels) {
			const b = dom.railTabs.createEl('button', {
				cls: `clickable-icon docket-pinned-rail-btn${p.id === activePanel.id ? ' is-active' : ''}`,
				attr: { type: 'button', 'aria-label': p.title, title: p.title, 'data-panel': p.id },
			});
			setIcon(b, p.icon ?? 'layout-panel-left');
			b.addEventListener('click', () => this.save(selectSidebarPanel(this.config(), side, p.id)));
		}

		if (state.collapsed) {
			dom.renderSeq++;
			dom.shownPanel?.hide?.();
			dom.shownPanel = null;
			dom.renderedId = null;
			return;
		}

		// Expanded header tabs.
		dom.tabs.empty();
		let activeTabEl: HTMLElement | null = null;
		for (const p of panels) {
			const active = p.id === activePanel.id;
			const tab = dom.tabs.createEl('button', {
				cls: `docket-pinned-tab${active ? ' is-active' : ''}`,
				attr: { type: 'button', role: 'tab', 'aria-selected': String(active), 'data-panel': p.id, title: p.title },
			});
			if (p.icon) setIcon(tab.createSpan({ cls: 'docket-tab-icon' }), p.icon);
			tab.createSpan({ cls: 'docket-pinned-tab-title', text: p.title });
			if (active) activeTabEl = tab;
			tab.addEventListener('click', () => this.save(selectSidebarPanel(this.config(), side, p.id)));
			tab.addEventListener('contextmenu', (e) => this.showTabMenu(e, p.id));

			// Drag tabs to reorder within this sidebar or move to the opposite sidebar.
			tab.draggable = true;
			tab.addEventListener('dragstart', (e) => {
				e.dataTransfer?.setData(PANEL_MIME, p.id);
				if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
				tab.addClass('is-dragging');
				this.startDrag(p.id);
			});
			tab.addEventListener('dragend', () => {
				tab.removeClass('is-dragging');
				this.endDrag();
			});
			tab.addEventListener('dragover', (e) => {
				if (!this.isPanelDrag(e)) return;
				e.preventDefault();
				tab.addClass('is-drop-target');
			});
			tab.addEventListener('dragleave', (e) => { if (!tab.contains(e.relatedTarget as Node | null)) tab.removeClass('is-drop-target'); });
			tab.addEventListener('drop', (e) => {
				tab.removeClass('is-drop-target');
				const id = this.draggedPanelId(e);
				if (!id) return;
				e.preventDefault();
				e.stopPropagation();
				this.endDrag();
				const cur = this.config();
				if (cur[side].panels.includes(id)) {
					if (id !== p.id) this.save(reorderSidebarPanel(cur, side, id, p.id));
				} else {
					this.pin(id, side);
				}
			});
		}

		// Header controls: unpin active panel + collapse sidebar.
		dom.controls.empty();
		const unpinBtn = dom.controls.createEl('button', {
			cls: 'clickable-icon docket-pinned-unpin',
			attr: { type: 'button', 'aria-label': `Unpin ${activePanel.title}`, title: `Unpin ${activePanel.title}` },
		});
		setIcon(unpinBtn, 'pin-off');
		unpinBtn.addEventListener('click', () => this.unpin(activePanel.id));

		const collapseBtn = dom.controls.createEl('button', {
			cls: 'clickable-icon docket-pinned-collapse',
			attr: { type: 'button', 'aria-label': `Collapse ${side} sidebar`, title: `Collapse ${side} sidebar` },
		});
		setIcon(collapseBtn, side === 'left' ? 'panel-left-close' : 'panel-right-close');
		collapseBtn.addEventListener('click', () => this.save(toggleSidebarCollapsed(this.config(), side, true)));

		activeTabEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		void this.renderBody(side, activePanel.id);
	}

	private updateScrollFade(el: HTMLElement): void {
		const more = el.scrollHeight - el.scrollTop - el.clientHeight > 4;
		el.toggleClass('has-more-below', more);
	}

	private async renderBody(side: SidebarSide, panelId: string): Promise<void> {
		const dom = this.sides[side];
		const panel = this.app.docket.panels.get(panelId) ?? null;
		if (!panel) return;
		const seq = ++dom.renderSeq;
		if (dom.shownPanel && dom.shownPanel !== panel) dom.shownPanel.hide?.();
		dom.shownPanel = panel;
		const samePanel = dom.renderedId === panelId;
		const scroll = samePanel ? dom.body.scrollTop : 0;
		dom.renderedId = panelId;
		const stage = createDiv();
		const ui: DocketPanelUI = {
			row: (parent, title, run, o) => row(parent, this.docket, title, run, o),
			section,
			empty,
			refresh: () => this.renderBody(side, panelId),
			showActions: (title, actions) => {
				if (!this.docket.isOpen) this.docket.open();
				this.docket.showActionList(title, actions);
			},
			close: () => undefined,
		};
		try {
			await Promise.resolve(panel.render(stage, { ui }));
		} catch {
			console.error(`Pinned sidebar panel ${panel.id} failed`);
		}
		if (seq !== dom.renderSeq || dom.root.hasAttribute('hidden') || dom.root.hasClass('is-collapsed')) return;
		dom.body.replaceChildren(...stage.childNodes);
		dom.body.scrollTop = samePanel ? scroll : 0;
		requestAnimationFrame(() => this.updateScrollFade(dom.body));
	}

	private startResize(side: SidebarSide, e: PointerEvent): void {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		const dom = this.sides[side];
		try { dom.resize.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
		const rect = dom.root.getBoundingClientRect();
		let w = clampSidebarWidth(rect.width || this.config()[side].width, 280);
		const move = (ev: PointerEvent) => {
			w = clampSidebarWidth(side === 'left' ? ev.clientX - rect.left : rect.right - ev.clientX, w);
			dom.root.style.setProperty('--sidebar-width', `${w}px`);
			dom.resize.setAttribute('aria-valuenow', String(w));
			this.app.workspace.trigger('resize');
		};
		const up = () => {
			try { dom.resize.releasePointerCapture(e.pointerId); } catch { /* synthetic event */ }
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('pointercancel', up);
			dom.resize.removeClass('is-dragging');
			document.body.removeClass('is-resizing');
			this.save(setSidebarWidth(this.config(), side, w));
			this.app.workspace.trigger('resize');
		};
		dom.resize.addClass('is-dragging');
		document.body.addClass('is-resizing');
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('pointercancel', up);
	}

	/** Keyboard navigation inside a pinned sidebar panel (↑/↓, Enter, → actions, ← parent). */
	private onBodyKey(body: HTMLElement, e: KeyboardEvent): void {
		if (e.isComposing) return;
		const active = document.activeElement as HTMLElement | null;
		if (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName)) return;
		const mod = Platform.isMacOS ? e.metaKey : e.ctrlKey;
		if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey && !mod) {
			const items = Array.from(body.querySelectorAll<HTMLElement>('[data-docket-item]'));
			if (!items.length) return;
			e.preventDefault();
			const at = items.indexOf(active!);
			const step = e.key === 'ArrowDown' ? 1 : -1;
			const next = items[at === -1 ? 0 : Math.max(0, Math.min(items.length - 1, at + step))]!;
			next.focus({ preventScroll: true });
			revealInList(body, next);
			return;
		}
		if (e.key === 'Enter' && active?.dataset.docketItem !== undefined) {
			e.preventDefault();
			const where = e.shiftKey ? 'insert' : mod ? 'right' : e.altKey ? 'below' : 'current';
			active.dispatchEvent(new CustomEvent('docket-choose', { detail: where }));
			return;
		}
		if (((e.key === 'ArrowRight' && !e.altKey) || (e.key === '.' && mod)) && active?.dataset.docketActions !== undefined) {
			e.preventDefault();
			active.dispatchEvent(new CustomEvent('docket-actions'));
			return;
		}
		if (e.key === 'ArrowLeft' && !e.altKey && active) {
			if (active.getAttribute('aria-expanded') === 'true') { e.preventDefault(); active.click(); return; }
			const path = active.dataset.path;
			const slash = path ? path.lastIndexOf('/') : -1;
			if (slash > 0) {
				const parentPath = path!.slice(0, slash);
				const parentRow = Array.from(body.querySelectorAll<HTMLElement>('[data-docket-item][data-path]')).find((r) => r.dataset.path === parentPath);
				if (parentRow) { e.preventDefault(); parentRow.focus({ preventScroll: true }); revealInList(body, parentRow); }
			}
		}
	}

	destroy(): void {
		window.clearTimeout(this.refreshTimer);
		window.clearTimeout(this.editTimer);
		this.docket.onPanelDragStart = null;
		this.docket.onPanelDragEnd = null;
		this.docket.onTabContextMenu = null;
		this.docket.onPanelRefresh = null;
		this.docket.onDockChange = null;
		for (const d of this.detach) d();
		this.detach = [];
		for (const side of ['left', 'right'] as const) {
			this.sides[side].shownPanel?.hide?.();
			this.sides[side].root.remove();
			this.sides[side].dropzone.remove();
		}
		this.app.workspace.containerEl.removeClass('has-docket-sidebars');
	}
}
