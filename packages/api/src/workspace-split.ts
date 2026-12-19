import type { SplitDirection, Workspace } from './workspace';
import { WorkspaceItem } from './workspace-item';
import type { WorkspaceTabs } from './workspace-tabs';
/**
 * A row or column of tab groups and splits (workspace.ts).
 */

/** A row (vertical) or column (horizontal) of tab groups and splits. */
export class WorkspaceSplit extends WorkspaceItem {
	children: (WorkspaceSplit | WorkspaceTabs)[] = [];
	constructor(workspace: Workspace, public direction: SplitDirection, cls = '') {
		super(workspace, `workspace-split mod-${direction} ${cls}`.trim());
	}

	/** Change between a row and a column (the main area, when a tab is dropped at the window's edge). */
	setDirection(direction: SplitDirection): void {
		this.containerEl.removeClass(`mod-${this.direction}`);
		this.direction = direction;
		this.containerEl.addClass(`mod-${direction}`);
		this.render();
	}

	insertChild(index: number, child: WorkspaceSplit | WorkspaceTabs): void {
		child.parent = this;
		this.children.splice(index, 0, child);
		this.render();
	}

	removeChild(child: WorkspaceSplit | WorkspaceTabs): void {
		this.children = this.children.filter((c) => c !== child);
		child.parent = null;
		child.containerEl.detach();
		this.render();
	}

	replaceChild(old: WorkspaceSplit | WorkspaceTabs, next: WorkspaceSplit | WorkspaceTabs): void {
		const i = this.children.indexOf(old);
		if (i === -1) return;
		next.parent = this;
		next.weight = old.weight;
		old.parent = null;
		old.containerEl.detach();
		this.children[i] = next;
		this.render();
	}

	/** Lay out children with resize handles between them. */
	render(): void {
		this.containerEl.empty();
		// Weights are shares of the row (or column): as flex-grow they must add up to at least 1, or the children
		// leave the rest empty (a pane left alone after its neighbour closed kept 0.5, so half the window stayed blank).
		const total = this.children.reduce((sum, c) => sum + (c.weight > 0 ? c.weight : 0), 0) || 1;
		this.children.forEach((child, i) => {
			if (i > 0) {
				const handle = this.containerEl.createDiv({ cls: 'workspace-leaf-resize-handle', attr: { role: 'separator', tabindex: '0', 'aria-orientation': this.direction === 'vertical' ? 'vertical' : 'horizontal', 'aria-label': 'Resize the panes' } });
				const before = this.children[i - 1]!;
				handle.addEventListener('pointerdown', (e) => this.startResize(e, handle, before, child));
				handle.addEventListener('keydown', (e) => this.resizeKeys(e, before, child));
			}
			child.containerEl.setCssStyles({ flexGrow: String((child.weight > 0 ? child.weight : 0) / total || 1), flexBasis: '0' });
			this.containerEl.appendChild(child.containerEl);
		});
	}

	/** The keyboard on the divider: the arrows across it move it (Shift, in bigger steps), keeping each pane in sight. */
	private resizeKeys(e: KeyboardEvent, a: WorkspaceItem, b: WorkspaceItem): void {
		if (e.altKey || e.ctrlKey || e.metaKey) return;
		const horizontal = this.direction === 'vertical';
		const less = horizontal ? 'ArrowLeft' : 'ArrowUp', more = horizontal ? 'ArrowRight' : 'ArrowDown';
		if (e.key !== less && e.key !== more) return;
		e.preventDefault();
		const weights = a.weight + b.weight;
		const share = Math.max(0.08, Math.min(0.92, a.weight / weights + (e.shiftKey ? 0.15 : 0.04) * (e.key === more ? 1 : -1)));
		a.weight = share * weights;
		b.weight = (1 - share) * weights;
		const all = this.children.reduce((sum, c) => sum + (c.weight > 0 ? c.weight : 0), 0) || 1;
		a.containerEl.style.flexGrow = String(a.weight / all);
		b.containerEl.style.flexGrow = String(b.weight / all);
		this.workspace.trigger('resize');
		this.workspace.onResized();
	}

	private startResize(e: PointerEvent, handle: HTMLElement, a: WorkspaceItem, b: WorkspaceItem) {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		e.preventDefault();
		try { handle.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
		const horizontal = this.direction === 'vertical';
		const ra = a.containerEl.getBoundingClientRect();
		const rb = b.containerEl.getBoundingClientRect();
		const total = horizontal ? ra.width + rb.width : ra.height + rb.height;
		const weights = a.weight + b.weight;
		const start = horizontal ? e.clientX : e.clientY;
		const sizeA = horizontal ? ra.width : ra.height;
		document.body.addClass('is-resizing');
		document.body.toggleClass('mod-rows', !horizontal);
		handle.addClass('is-dragging');
		// At most one layout a frame, however fast the pointer reports: the panes follow it without stutter.
		let at = start;
		let frame = 0;
		const apply = () => {
			frame = 0;
			const d = at - start;
			const share = Math.max(0.08, Math.min(0.92, (sizeA + d) / total));
			a.weight = share * weights;
			b.weight = (1 - share) * weights;
			const all = this.children.reduce((sum, c) => sum + (c.weight > 0 ? c.weight : 0), 0) || 1;
			a.containerEl.style.flexGrow = String(a.weight / all);
			b.containerEl.style.flexGrow = String(b.weight / all);
			this.workspace.trigger('resize');
		};
		const move = (ev: PointerEvent) => {
			at = horizontal ? ev.clientX : ev.clientY;
			if (!frame) frame = requestAnimationFrame(apply);
		};
		const up = () => {
			if (frame) { cancelAnimationFrame(frame); apply(); }
			document.body.removeClass('is-resizing', 'mod-rows');
			handle.removeClass('is-dragging');
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('pointercancel', up);
			this.workspace.onResized();
		};
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('pointercancel', up);
	}
}

/**
 * What plugins written for sidebars find at `workspace.leftSplit` / `rightSplit`. Reedlight has no sidebars
 * (the Jetty replaces them): always collapsed, and expanding does nothing. Views such plugins open in a
 * sidebar open as tabs instead (`getRightLeaf`).
 */
export class WorkspaceSidedock {
	readonly collapsed = true;
	collapse(): void { /* no sidebars */ }
	expand(): void { /* no sidebars */ }
	toggle(): void { /* no sidebars */ }
}
