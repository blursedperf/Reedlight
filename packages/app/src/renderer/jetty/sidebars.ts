/**
 * Pinned Jetty plank sidebars: drag any Jetty plank tab to the left or right edge of the workspace
 * (or right-click a tab / run a command) to pin it as a collapsible, resizable sidebar beside your notes.
 * When no planks are pinned on a side, nothing is rendered on that side.
 */
import { addTabFrame, type App, frameBox, glideFrame, type JettyPlank, type JettyPlankUI, markLongTitles, Menu, Notice, placeTabLine, Platform, setIcon } from '@reedlight/api';
import type { Jetty } from './jetty';
import { revealInList } from './render';
import { empty, row, section } from './planks/common';
import { findPlankFocus, plankItems, plankStep, savePlankFocus } from './plank-keys';
import {
	type JettySidebarsConfig,
	type SidebarSide,
	clampSidebarWidth,
	parseSidebarsConfig,
	pinPlankToSide,
	pinnedSideOf,
	reorderSidebarPlank,
	selectSidebarPlank,
	setSidebarWidth,
	toggleSidebarCollapsed,
	unpinPlank,
} from './sidebars-model';

const PLANK_MIME = 'text/x-reedlight-plank';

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
	shownPlank: JettyPlank | null;
	renderSeq: number;
}

export class JettySidebars {
	private sides: Record<SidebarSide, SideDom>;
	private draggingPlank: string | null = null;
	private detach: (() => void)[] = [];
	private refreshTimer = 0;
	private editTimer = 0;

	constructor(private app: App, private jetty: Jetty) {
		const ws = app.workspace.containerEl;
		ws.addClass('has-jetty-sidebars');
		const rootSplit = ws.querySelector<HTMLElement>('.workspace-split.mod-root');

		this.sides = {
			left: this.buildSide('left', ws, rootSplit),
			right: this.buildSide('right', ws, rootSplit),
		};

		// Hook into Jetty tab dragging, context menus, dock changes, and plank refreshes.
		jetty.onPlankDragStart = (id) => this.startDrag(id);
		jetty.onPlankDragEnd = () => this.endDrag();
		jetty.onTabContextMenu = (e, id) => this.showTabMenu(e, id);
		jetty.onPlankRefresh = () => this.scheduleRefresh(0);
		jetty.onDockChange = () => { this.endDrag(); this.renderAll(); };

		const on = <T extends { offref(r: unknown): void }>(target: T, ref: unknown) => {
			this.detach.push(() => target.offref(ref));
		};
		on(app.jetty, app.jetty.on('changed', () => this.renderAll()));
		on(app.jetty, app.jetty.on('refresh-plank', (id: string) => this.refreshPlankId(id)));
		on(app.workspace, app.workspace.on('active-leaf-change', () => this.scheduleRefresh(20)));
		on(app.workspace, app.workspace.on('editor-change', () => this.scheduleEditRefresh()));
		for (const ev of ['create', 'delete', 'rename'] as const) {
			on(app.vault, app.vault.on(ev, () => this.scheduleRefresh(120)));
		}
		on(app, app.on('lock-change', () => this.scheduleRefresh(20)));
		on(app, app.on('config-changed', (key: string) => {
			if (key === 'jettySidebars' || key === 'jettyDock') this.renderAll();
		}));

		// The keyboard on a folded sidebar's strip: ← (→ on the right) past the end of the tab bar beside it reaches it;
		// ↑ ↓ Home End move along it, Enter opens a plank, → (←) goes back to the notes.
		const onEdge = (e: Event) => {
			if (e.defaultPrevented || !this.allowed) return;
			const dir = (e as CustomEvent<number>).detail;
			const side: SidebarSide = dir < 0 ? 'left' : 'right';
			const dom = this.sides[side];
			if (dom.root.hasAttribute('hidden') || !dom.root.hasClass('is-collapsed')) return;
			const bar = (e.target as HTMLElement).closest<HTMLElement>('.workspace-tabs');
			if (!bar) return;
			const edge = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return side === 'left' ? r.left : -r.right; };
			const bars = [...document.querySelectorAll<HTMLElement>('.workspace-tabs')].filter((el) => el.getClientRects().length);
			if (edge(bar) > Math.min(...bars.map(edge)) + 8) return;
			const to = dom.railTabs.querySelector<HTMLElement>('.is-active') ?? dom.rail.querySelector<HTMLElement>('button');
			if (!to) return;
			e.preventDefault();
			to.focus();
		};
		document.addEventListener('reedlight-tabs-edge', onEdge);
		this.detach.push(() => document.removeEventListener('reedlight-tabs-edge', onEdge));
		for (const side of ['left', 'right'] as const) {
			const dom = this.sides[side];
			dom.rail.addEventListener('keydown', (e) => {
				if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
				const btns = [...dom.rail.querySelectorAll<HTMLElement>('button')];
				const at = btns.indexOf(e.target as HTMLElement);
				if (at < 0) return;
				const to = (i: number) => { e.preventDefault(); btns[(i + btns.length) % btns.length]!.focus(); };
				if (e.key === 'ArrowDown') to(at + 1);
				else if (e.key === 'ArrowUp') to(at - 1);
				else if (e.key === 'Home') to(0);
				else if (e.key === 'End') to(btns.length - 1);
				else if (e.key === (side === 'left' ? 'ArrowRight' : 'ArrowLeft')) {
					const leaf = this.app.workspace.getMostRecentLeaf?.() ?? this.app.workspace.activeLeaf;
					if (!leaf) return;
					e.preventDefault();
					if (!leaf.parent?.focusStrip(leaf)) this.app.workspace.setActiveLeaf(leaf, { focus: true });
				}
			});
		}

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

	/** Pinned plank sidebars are only available while the Jetty is docked at the top. */
	private get allowed(): boolean { return !this.jetty.isSidebar; }

	private config(): JettySidebarsConfig {
		return parseSidebarsConfig(this.app.config.jettySidebars);
	}

	private save(next: JettySidebarsConfig): void {
		void this.app.setConfig('jettySidebars', next);
		this.renderAll(next);
	}

	private buildSide(side: SidebarSide, ws: HTMLElement, rootSplit: HTMLElement | null): SideDom {
		const root = createDiv({ cls: `jetty-pinned-sidebar mod-${side}`, attr: { hidden: '', 'data-side': side } });
		const rail = root.createDiv({ cls: 'jetty-pinned-rail' });
		const railTop = rail.createDiv({ cls: 'jetty-pinned-rail-top' });
		const railTabs = rail.createDiv({ cls: 'jetty-pinned-rail-tabs' });
		const pane = root.createDiv({ cls: 'jetty-pinned-pane' });
		const head = pane.createDiv({ cls: 'jetty-pinned-head' });
		const tabs = head.createDiv({ cls: 'jetty-pinned-tabs', attr: { role: 'tablist', 'aria-label': `${side === 'left' ? 'Left' : 'Right'} pinned planks` } });
		tabs.addEventListener('scroll', () => placeTabLine(head, tabs), { passive: true });
		const controls = head.createDiv({ cls: 'jetty-pinned-controls' });
		const body = pane.createDiv({ cls: 'jetty-plank jetty-pinned-body', attr: { role: 'tabpanel', tabindex: '-1' } });
		body.addEventListener('scroll', () => this.updateScrollFade(body), { passive: true });
		const resize = root.createDiv({
			cls: 'jetty-pinned-resize',
			attr: { role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': `Resize ${side} sidebar`, 'aria-valuemin': '200', 'aria-valuemax': '560' },
		});

		// Drop zone shown along the edge of .workspace while dragging any Jetty plank tab.
		const dropzone = ws.createDiv({ cls: `jetty-sidebar-dropzone mod-${side}`, attr: { hidden: '', 'data-drop-side': side } });
		const badge = dropzone.createDiv({ cls: 'jetty-sidebar-dropzone-label' });
		setIcon(badge.createSpan({ cls: 'jetty-option-icon' }), side === 'left' ? 'panel-left' : 'panel-right');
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
				if (!this.isPlankDrag(e)) return;
				e.preventDefault();
				if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
				el.addClass('is-drag-over');
			});
			el.addEventListener('dragleave', (e) => {
				if (!el.contains(e.relatedTarget as Node | null)) el.removeClass('is-drag-over');
			});
			el.addEventListener('drop', (e) => {
				el.removeClass('is-drag-over');
				const id = this.draggedPlankId(e);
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
		// The keyboard: ← → make the sidebar narrower or wider (Shift, in bigger steps).
		resize.addEventListener('keydown', (e) => {
			if (e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
			e.preventDefault();
			const grow = (e.key === 'ArrowRight') === (side === 'left');
			const cur = this.config()[side].width;
			const w = clampSidebarWidth(cur + (e.shiftKey ? 64 : 16) * (grow ? 1 : -1), cur);
			this.save(setSidebarWidth(this.config(), side, w));
			this.app.workspace.trigger('resize');
		});
		body.addEventListener('keydown', (e) => this.onBodyKey(body, e));

		return { root, rail, railTop, railTabs, pane, head, tabs, controls, body, resize, dropzone, renderedId: null, shownPlank: null, renderSeq: 0 };
	}

	private isPlankDrag(e: DragEvent): boolean {
		return !!this.draggingPlank || !!e.dataTransfer?.types.includes(PLANK_MIME);
	}

	private draggedPlankId(e: DragEvent): string | null {
		const raw = e.dataTransfer?.getData(PLANK_MIME) || this.draggingPlank;
		return raw || null;
	}

	private startDrag(plankId: string): void {
		if (!this.allowed) return;
		this.draggingPlank = plankId;
		for (const side of ['left', 'right'] as const) {
			this.sides[side].dropzone.removeAttribute('hidden');
		}
	}

	private endDrag(): void {
		this.draggingPlank = null;
		for (const side of ['left', 'right'] as const) {
			const s = this.sides[side];
			s.dropzone.setAttribute('hidden', '');
			s.dropzone.removeClass('is-drag-over');
			s.root.removeClass('is-drag-over');
		}
	}

	/** Pin `plankId` to `side`, expand that sidebar, and dismiss peek Jetty if open. Only active when Jetty is at the top. */
	pin(plankId: string, side: SidebarSide): void {
		if (!this.allowed) return;
		const id = plankId;
		const plank = this.app.jetty.planks.get(id);
		if (!plank) return;
		const next = pinPlankToSide(this.config(), id, side);
		this.save(next);
		if (this.jetty.isOpen && this.jetty.mode === 'peek' && !this.jetty.isSidebar) this.jetty.close(true);
		new Notice(`Pinned “${plank.title}” to the ${side} sidebar.`);
	}

	/** Unpin `plankId` from whichever sidebar holds it. */
	unpin(plankId: string): void {
		const id = plankId;
		const prev = this.config();
		if (!pinnedSideOf(prev, id)) return;
		this.save(unpinPlank(prev, id));
	}

	/** Collapse or expand the pinned sidebar on `side`. Returns false if unavailable or empty. */
	toggle(side: SidebarSide): boolean {
		if (!this.allowed) return false;
		const cur = this.config();
		const live = cur[side].planks.filter((id) => this.app.jetty.planks.has(id));
		if (!live.length) return false;
		this.save(toggleSidebarCollapsed(cur, side));
		return true;
	}

	/** Context menu for a Jetty plank tab: pin to left/right sidebar, or unpin (top-docked Jetty only). */
	showTabMenu(e: MouseEvent, plankId: string): void {
		if (!this.allowed) return;
		e.preventDefault();
		e.stopPropagation();
		const id = plankId;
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

	private refreshPlankId(id: string): void {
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
			if (s.collapsed || !s.active || !this.app.jetty.planks.has(s.active)) continue;
			void this.renderBody(side, s.active);
		}
	}

	renderAll(cfg = this.config()): void {
		this.renderSide('left', cfg);
		this.renderSide('right', cfg);
	}

	private renderSide(side: SidebarSide, cfg: JettySidebarsConfig): void {
		const dom = this.sides[side];
		const state = cfg[side];
		const planks = this.allowed
			? state.planks
				.map((id) => this.app.jetty.planks.get(id))
				.filter((p): p is JettyPlank => Boolean(p))
			: [];

		if (!planks.length) {
			dom.renderSeq++;
			dom.shownPlank?.hide?.();
			dom.shownPlank = null;
			dom.renderedId = null;
			dom.body.empty();
			dom.root.setAttribute('hidden', '');
			dom.root.removeClass('is-collapsed');
			return;
		}

		const activePlank = planks.find((p) => p.id === state.active) ?? planks[0]!;
		dom.root.removeAttribute('hidden');
		dom.root.toggleClass('is-collapsed', state.collapsed);
		dom.root.style.setProperty('--sidebar-width', `${state.width}px`);
		dom.resize.setAttribute('aria-valuenow', String(state.width));

		// Collapsed rail: top header-band expand button + plank icon strip below the hairline.
		dom.railTop.empty();
		const expandBtn = dom.railTop.createEl('button', {
			cls: 'clickable-icon jetty-pinned-rail-btn',
			attr: { type: 'button', 'aria-label': `Expand ${side} sidebar`, title: `Expand ${side} sidebar` },
		});
		setIcon(expandBtn, side === 'left' ? 'panel-left' : 'panel-right');
		expandBtn.addEventListener('click', () => this.save(toggleSidebarCollapsed(this.config(), side, false)));
		dom.railTabs.empty();
		for (const p of planks) {
			const b = dom.railTabs.createEl('button', {
				cls: `clickable-icon jetty-pinned-rail-btn${p.id === activePlank.id ? ' is-active' : ''}`,
				attr: { type: 'button', 'aria-label': p.title, title: p.title, 'data-plank': p.id },
			});
			setIcon(b, p.icon ?? 'layout-panel-left');
			b.addEventListener('click', () => this.save(selectSidebarPlank(this.config(), side, p.id)));
		}

		if (state.collapsed) {
			dom.renderSeq++;
			dom.shownPlank?.hide?.();
			dom.shownPlank = null;
			dom.renderedId = null;
			return;
		}

		// Expanded header tabs.
		const frameWas = frameBox(dom.tabs);
		dom.tabs.empty();
		let activeTabEl: HTMLElement | null = null;
		for (const p of planks) {
			const active = p.id === activePlank.id;
			const tab = dom.tabs.createEl('button', {
				cls: `jetty-pinned-tab${active ? ' is-active' : ''}`,
				attr: { type: 'button', role: 'tab', 'aria-selected': String(active), 'data-plank': p.id, title: p.title },
			});
			addTabFrame(tab);
			if (p.icon) setIcon(tab.createSpan({ cls: 'jetty-tab-icon' }), p.icon);
			tab.createSpan({ cls: 'jetty-pinned-tab-title tab-title', text: p.title });
			if (active) activeTabEl = tab;
			tab.addEventListener('click', () => this.save(selectSidebarPlank(this.config(), side, p.id)));
			tab.addEventListener('contextmenu', (e) => this.showTabMenu(e, p.id));

			// Drag tabs to reorder within this sidebar or move to the opposite sidebar.
			tab.draggable = true;
			tab.addEventListener('dragstart', (e) => {
				e.dataTransfer?.setData(PLANK_MIME, p.id);
				if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
				tab.addClass('is-dragging');
				this.startDrag(p.id);
			});
			tab.addEventListener('dragend', () => {
				tab.removeClass('is-dragging');
				this.endDrag();
			});
			tab.addEventListener('dragover', (e) => {
				if (!this.isPlankDrag(e)) return;
				e.preventDefault();
				tab.addClass('is-drop-target');
			});
			tab.addEventListener('dragleave', (e) => { if (!tab.contains(e.relatedTarget as Node | null)) tab.removeClass('is-drop-target'); });
			tab.addEventListener('drop', (e) => {
				tab.removeClass('is-drop-target');
				const id = this.draggedPlankId(e);
				if (!id) return;
				e.preventDefault();
				e.stopPropagation();
				this.endDrag();
				const cur = this.config();
				if (cur[side].planks.includes(id)) {
					if (id !== p.id) this.save(reorderSidebarPlank(cur, side, id, p.id));
				} else {
					this.pin(id, side);
				}
			});
		}

		// Header controls: unpin active plank + collapse sidebar.
		dom.controls.empty();
		const unpinBtn = dom.controls.createEl('button', {
			cls: 'clickable-icon jetty-pinned-unpin',
			attr: { type: 'button', 'aria-label': `Unpin ${activePlank.title}`, title: `Unpin ${activePlank.title}` },
		});
		setIcon(unpinBtn, 'pin-off');
		unpinBtn.addEventListener('click', () => this.unpin(activePlank.id));

		const collapseBtn = dom.controls.createEl('button', {
			cls: 'clickable-icon jetty-pinned-collapse',
			attr: { type: 'button', 'aria-label': `Collapse ${side} sidebar`, title: `Collapse ${side} sidebar` },
		});
		setIcon(collapseBtn, side === 'left' ? 'panel-left-close' : 'panel-right-close');
		collapseBtn.addEventListener('click', () => this.save(toggleSidebarCollapsed(this.config(), side, true)));

		activeTabEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		placeTabLine(dom.tabs.parentElement!, dom.tabs);
		markLongTitles(dom.tabs);
		glideFrame(dom.tabs, frameWas);
		void this.renderBody(side, activePlank.id);
	}

	private updateScrollFade(el: HTMLElement): void {
		const more = el.scrollHeight - el.scrollTop - el.clientHeight > 4;
		el.toggleClass('has-more-below', more);
	}

	private async renderBody(side: SidebarSide, plankId: string): Promise<void> {
		const dom = this.sides[side];
		const plank = this.app.jetty.planks.get(plankId) ?? null;
		if (!plank) return;
		const seq = ++dom.renderSeq;
		if (dom.shownPlank && dom.shownPlank !== plank) dom.shownPlank.hide?.();
		dom.shownPlank = plank;
		const samePlank = dom.renderedId === plankId;
		const scroll = samePlank ? dom.body.scrollTop : 0;
		dom.renderedId = plankId;
		const stage = createDiv();
		const ui: JettyPlankUI = {
			row: (parent, title, run, o) => row(parent, this.jetty, title, run, o),
			section,
			empty,
			refresh: () => this.renderBody(side, plankId),
			showActions: (title, actions) => {
				if (!this.jetty.isOpen) this.jetty.open();
				this.jetty.showActionList(title, actions);
			},
			close: () => undefined,
		};
		try {
			await Promise.resolve(plank.render(stage, { ui }));
		} catch {
			console.error(`Pinned sidebar plank ${plank.id} failed`);
		}
		if (seq !== dom.renderSeq || dom.root.hasAttribute('hidden') || dom.root.hasClass('is-collapsed')) return;
		// Drawn again after a change it made: the keyboard stays on the same item (by its key, else its place).
		const kept = samePlank ? savePlankFocus(dom.body) : null;
		dom.body.replaceChildren(...stage.childNodes);
		dom.body.scrollTop = samePlank ? scroll : 0;
		const back = kept ? findPlankFocus(dom.body, kept) : null;
		if (back) { back.focus({ preventScroll: true }); revealInList(dom.body, back); }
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

	/** Keyboard navigation inside a pinned sidebar plank (↑/↓, Enter, → actions, ← parent). */
	private onBodyKey(body: HTMLElement, e: KeyboardEvent): void {
		if (e.isComposing) return;
		const active = document.activeElement as HTMLElement | null;
		if (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName)) return;
		const mod = Platform.isMacOS ? e.metaKey : e.ctrlKey;
		if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey && !mod) {
			// The item below or above, by where items are drawn (plank-keys.ts); at the top or bottom it stays.
			if (!plankItems(body).length) return;
			e.preventDefault();
			const next = plankStep(body, active, e.key);
			if (!next) return;
			next.focus({ preventScroll: true });
			revealInList(body, next);
			return;
		}
		if (e.key === 'Enter' && active?.dataset.jettyItem !== undefined) {
			e.preventDefault();
			const where = e.shiftKey ? 'insert' : mod ? 'right' : e.altKey ? 'below' : 'current';
			active.dispatchEvent(new CustomEvent('jetty-choose', { detail: where }));
			return;
		}
		if (((e.key === 'ArrowRight' && !e.altKey) || (e.key === '.' && mod)) && active?.dataset.jettyActions !== undefined) {
			e.preventDefault();
			active.dispatchEvent(new CustomEvent('jetty-actions'));
			return;
		}
		if (e.key === 'ArrowLeft' && !e.altKey && active) {
			if (active.getAttribute('aria-expanded') === 'true') { e.preventDefault(); active.click(); return; }
			const path = active.dataset.path;
			const slash = path ? path.lastIndexOf('/') : -1;
			if (slash > 0) {
				const parentPath = path!.slice(0, slash);
				const parentRow = Array.from(body.querySelectorAll<HTMLElement>('[data-jetty-item][data-path]')).find((r) => r.dataset.path === parentPath);
				if (parentRow) { e.preventDefault(); parentRow.focus({ preventScroll: true }); revealInList(body, parentRow); return; }
			}
		}
		// ← → otherwise to the item beside: along a row of chips, across a calendar's days, into the next column.
		if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && !e.shiftKey && !mod && active?.dataset.jettyItem !== undefined) {
			const beside = plankStep(body, active, e.key);
			if (beside) { e.preventDefault(); beside.focus({ preventScroll: true }); revealInList(body, beside); }
		}
	}

	destroy(): void {
		window.clearTimeout(this.refreshTimer);
		window.clearTimeout(this.editTimer);
		this.jetty.onPlankDragStart = null;
		this.jetty.onPlankDragEnd = null;
		this.jetty.onTabContextMenu = null;
		this.jetty.onPlankRefresh = null;
		this.jetty.onDockChange = null;
		for (const d of this.detach) d();
		this.detach = [];
		for (const side of ['left', 'right'] as const) {
			this.sides[side].shownPlank?.hide?.();
			this.sides[side].root.remove();
			this.sides[side].dropzone.remove();
		}
		this.app.workspace.containerEl.removeClass('has-jetty-sidebars');
	}
}
