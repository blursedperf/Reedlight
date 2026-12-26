/** Dragging a tab: the drop overlay and marker that follow the pointer, and putting the tab where it is dropped. */
import { type DropTarget, sameDrop } from './workspace-item';
import type { SplitDirection, Workspace } from './workspace';
import type { WorkspaceLeaf } from './workspace-leaf';
import { WorkspaceSplit } from './workspace-split';
import { WorkspaceTabs } from './workspace-tabs';
import { insertBeside, tidyEmpty } from './workspace-panes';
import type { Direction } from './layout-tree';

/** A workspace's tab dragging. The workspace keeps one and passes its drag calls on to it. */
export class TabDrag {
	constructor(private readonly ws: Workspace) {}

	private dragLeaf: WorkspaceLeaf | null = null;
	private dropTarget: DropTarget = null;
	private overlayEl: HTMLElement | null = null;
	private markerEl: HTMLElement | null = null;
	private dragWired = false;

	startTabDrag(leaf: WorkspaceLeaf): void {
		this.dragLeaf = leaf;
		document.body.addClass('is-dragging-tab');
		// Dim the tab being dragged once the browser has taken its picture to drag (not before, or that fades too).
		requestAnimationFrame(() => {
			if (this.dragLeaf !== leaf) return;
			leaf.tabHeaderEl.addClass('is-dragging');
			leaf.containerEl.querySelector('.workspace-leaf-spine')?.addClass('is-dragging');
		});
		if (this.dragWired) return;
		this.dragWired = true;
		// Capture phase: the editor must not take the drop as text.
		this.ws.containerEl.addEventListener('dragover', (e) => this.onTabDragOver(e), true);
		this.ws.containerEl.addEventListener('drop', (e) => this.onTabDrop(e), true);
		this.ws.containerEl.addEventListener('dragleave', (e) => { if (!this.ws.containerEl.contains(e.relatedTarget as Node | null)) this.showDrop(null); }, true);
	}

	endTabDrag(): void {
		this.dragLeaf?.tabHeaderEl.removeClass('is-dragging');
		this.dragLeaf?.containerEl.querySelector('.workspace-leaf-spine')?.removeClass('is-dragging');
		this.dragLeaf = null;
		this.showDrop(null);
		document.body.removeClass('is-dragging-tab');
		// Once they have faded out, take the overlay and marker away (unless another drag has begun).
		window.setTimeout(() => {
			if (this.dragLeaf) return;
			this.overlayEl?.remove();
			this.markerEl?.remove();
			this.overlayEl = null;
			this.markerEl = null;
		}, 200);
	}

	/**
	 * Where a dragged tab would go, for the pointer at (x, y). A tab bar comes before everything else, the window's edges
	 * included, and a drag along one may stray a bar's height below it: tiling takes a clear move down into the page.
	 */
	private dropAt(x: number, y: number, target: Element | null): typeof this.dropTarget {
		const tabsEl = target?.closest('.workspace-tabs');
		const tabs = this.ws.rootTabs().find((t) => t.containerEl === tabsEl);
		const root = this.ws.rootSplit.containerEl.getBoundingClientRect();
		const spine = target?.closest('.workspace-leaf-spine');
		const bar = tabs?.headerEl.getBoundingClientRect();
		if (tabs && bar) {
			const alongBar = !tabs.stacked && (!this.dropTarget || this.dropTarget.kind === 'tab');
			if (target?.closest('.workspace-tab-header-container') || (alongBar && y < bar.bottom + bar.height)) {
				// Between tabs: before the first tab whose middle is right of the pointer.
				const index = tabs.children.findIndex((l) => { const r = l.tabHeaderEl.getBoundingClientRect(); return x < r.left + r.width / 2; });
				return { kind: 'tab', tabs, index: index < 0 ? tabs.children.length : index };
			}
		}
		// Over a looseleaf spine the window's edge is a thin band, so a spine against it still takes a drop.
		const edge = tabs?.stacked && spine ? 8 : 24;
		if (x - root.left < edge) return { kind: 'window', side: 'left' };
		if (root.right - x < edge) return { kind: 'window', side: 'right' };
		if (root.bottom - y < edge) return { kind: 'window', side: 'down' };
		if (!tabs || !bar) return null;
		if (tabs.stacked && spine) {
			// On a looseleaf spine: before its tab, or after it on the spine's right half.
			const at = tabs.children.findIndex((l) => l.containerEl.contains(spine));
			const r = spine.getBoundingClientRect();
			if (at >= 0) return { kind: 'tab', tabs, index: x < r.left + r.width / 2 ? at : at + 1 };
		}
		// Across the top of the window: a band below a top pane's tab bar, past where a drag along the bar may stray.
		if (bar.top - root.top < 1 && y < bar.bottom + bar.height + edge) return { kind: 'window', side: 'up' };
		const r = tabs.contentEl.getBoundingClientRect();
		const fx = (x - r.left) / r.width;
		const fy = (y - r.top) / r.height;
		const side: Direction | 'center' = fx < 0.25 ? 'left' : fx > 0.75 ? 'right' : fy < 0.25 ? 'up' : fy > 0.75 ? 'down' : 'center';
		return { kind: 'pane', tabs, side };
	}

	private onTabDragOver(e: DragEvent): void {
		if (!this.dragLeaf) return;
		e.preventDefault();
		e.stopPropagation();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
		const t = this.dropAt(e.clientX, e.clientY, e.target as Element | null);
		// dragover repeats while the pointer rests: only a new place moves the overlay.
		if (!sameDrop(t, this.dropTarget)) this.showDrop(t);
	}

	/**
	 * Show where the tab would land: a marker between tabs, or the area it would fill. The same overlay and marker
	 * serve the whole drag, gliding from place to place and fading in and out, rather than blinking as new ones.
	 */
	private showDrop(t: typeof this.dropTarget): void {
		this.dropTarget = t;
		const host = this.ws.containerEl.getBoundingClientRect();
		const hide = (el: HTMLElement | null) => el?.addClass('is-hidden');
		/** Put `el` at `r`: straight there if it was hidden (then fade in), else gliding from where it is. */
		const place = (el: HTMLElement, r: { left: number; top: number; width: number; height: number }) => {
			const appearing = el.hasClass('is-hidden');
			if (appearing) el.addClass('is-fresh');
			el.setCssStyles({ left: `${r.left - host.left}px`, top: `${r.top - host.top}px`, width: `${r.width}px`, height: `${r.height}px` });
			if (!appearing) return;
			void el.offsetWidth;
			el.removeClass('is-hidden');
			requestAnimationFrame(() => el.removeClass('is-fresh'));
		};
		const made = (el: HTMLElement | null, cls: string): HTMLElement => {
			if (el?.isConnected) return el;
			const fresh = createDiv({ cls: `${cls} is-hidden` });
			this.ws.containerEl.appendChild(fresh);
			return fresh;
		};
		if (!t) { hide(this.overlayEl); hide(this.markerEl); return; }
		if (t.kind === 'tab' && t.tabs.stacked) {
			const spines = t.tabs.children.map((l) => (l.containerEl.querySelector('.workspace-leaf-spine') ?? l.containerEl).getBoundingClientRect());
			const box = t.tabs.contentEl.getBoundingClientRect();
			const x = t.index < spines.length ? spines[t.index]!.left : spines.length ? spines[spines.length - 1]!.right : box.left;
			const at = Math.max(box.left + 1, Math.min(box.right - 1, x));
			hide(this.overlayEl);
			this.markerEl = made(this.markerEl, 'workspace-tab-drop-marker');
			place(this.markerEl, { left: at - 1, top: box.top + 4, width: 2, height: box.height - 8 });
			return;
		}
		if (t.kind === 'tab') {
			const headers = t.tabs.children.map((l) => l.tabHeaderEl.getBoundingClientRect());
			const bar = t.tabs.headerEl.getBoundingClientRect();
			const strip = t.tabs.tabsEl.getBoundingClientRect();
			const x = t.index < headers.length ? headers[t.index]!.left : headers.length ? headers[headers.length - 1]!.right : bar.left;
			// Kept inside the strip, so it does not vanish under a faded or scrolled-off end.
			const at = Math.max(strip.left + 1, Math.min(strip.right - 1, x));
			hide(this.overlayEl);
			this.markerEl = made(this.markerEl, 'workspace-tab-drop-marker');
			place(this.markerEl, { left: at - 1, top: bar.top + 4, width: 2, height: bar.height - 8 });
			return;
		}
		const box = t.kind === 'window' ? this.ws.rootSplit.containerEl.getBoundingClientRect() : t.tabs.containerEl.getBoundingClientRect();
		const half = (side: Direction | 'center') => {
			switch (side) {
				case 'left': return { left: box.left, top: box.top, width: box.width / 2, height: box.height };
				case 'right': return { left: box.left + box.width / 2, top: box.top, width: box.width / 2, height: box.height };
				case 'up': return { left: box.left, top: box.top, width: box.width, height: box.height / 2 };
				case 'down': return { left: box.left, top: box.top + box.height / 2, width: box.width, height: box.height / 2 };
				default: return { left: box.left, top: box.top, width: box.width, height: box.height };
			}
		};
		// Inset a little, so its border shows clear of the pane's edges and dividers.
		const r = half(t.side);
		const inset = 3;
		hide(this.markerEl);
		this.overlayEl = made(this.overlayEl, 'workspace-drop-overlay');
		this.overlayEl.toggleClass('mod-window', t.kind === 'window');
		place(this.overlayEl, { left: r.left + inset, top: r.top + inset, width: Math.max(0, r.width - 2 * inset), height: Math.max(0, r.height - 2 * inset) });
	}

	private onTabDrop(e: DragEvent): void {
		const leaf = this.dragLeaf;
		if (!leaf) return;
		e.preventDefault();
		e.stopPropagation();
		const t = this.dropAt(e.clientX, e.clientY, e.target as Element | null);
		this.endTabDrag();
		if (t) this.dropTab(leaf, t);
	}

	/** Put a tab where it was dropped (also used by tests). */
	dropTab(leaf: WorkspaceLeaf, t: NonNullable<typeof this.dropTarget>): boolean {
		const from = leaf.parent;
		if (!from) return false;
		if (t.kind === 'tab' || (t.kind === 'pane' && t.side === 'center')) {
			const to = t.tabs;
			let index = t.kind === 'tab' ? t.index : to.children.length;
			if (to === from) {
				const at = from.children.indexOf(leaf);
				if (index > at) index--;
				if (index === at) return false;
			}
			if (to === from) {
				to.slideTabs(() => { from.removeChild(leaf); to.insertChild(Math.min(index, to.children.length), leaf); });
			} else {
				from.removeChild(leaf);
				to.insertChild(Math.min(index, to.children.length), leaf);
				to.animateIn(leaf);
				tidyEmpty(this.ws, from);
			}
		} else {
			// A new pane beside a pane, or along a whole side of the window.
			if (t.kind === 'pane' && t.tabs === from && from.children.length === 1) return false;
			const fresh = new WorkspaceTabs(this.ws);
			const direction: SplitDirection = t.side === 'left' || t.side === 'right' ? 'vertical' : 'horizontal';
			const before = t.side === 'left' || t.side === 'up';
			if (t.kind === 'window') {
				const root = this.ws.rootSplit;
				if (root.direction !== direction && root.children.length === 1) {
					root.setDirection(direction);
				} else if (root.direction !== direction) {
					// Wrap what is there, so the new pane spans the whole side.
					const inner = new WorkspaceSplit(this.ws, root.direction);
					for (const c of [...root.children]) { root.removeChild(c); inner.insertChild(inner.children.length, c); }
					root.setDirection(direction);
					root.insertChild(0, inner);
				}
				root.insertChild(before ? 0 : root.children.length, fresh);
			} else {
				insertBeside(this.ws, t.tabs, fresh, direction, before);
			}
			from.removeChild(leaf);
			fresh.insertChild(0, leaf);
			fresh.animateIn(leaf);
			tidyEmpty(this.ws, from);
		}
		this.ws.setActiveLeaf(leaf, { focus: true });
		this.ws.layoutChanged();
		return true;
	}
}
