/**
 * What the pane layout is made of: every split and tab group is a WorkspaceItem with a parent (workspace.ts).
 */
import type { Direction } from './layout-tree';
import { Events } from './events';
import type { Workspace } from './workspace';
import type { WorkspaceSplit } from './workspace-split';
import type { WorkspaceTabs } from './workspace-tabs';

export abstract class WorkspaceItem extends Events {
	parent: WorkspaceSplit | null = null;
	containerEl: HTMLElement;
	/** Share of the parent split's size. */
	weight = 1;
	constructor(public workspace: Workspace, cls: string) {
		super();
		this.containerEl = createDiv({ cls });
	}
	getRoot(): WorkspaceItem {
		let x: WorkspaceItem = this;
		while (x.parent) x = x.parent;
		return x;
	}
}

/** Whether to animate the layout: not when the system asks for less motion, nor while taking screenshots. */
export function motionOK(): boolean {
	return !document.body.hasClass('is-shots') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Where a dragged tab would land: between tabs, on part of a pane, or along a side of the window. */
export type DropTarget = { kind: 'tab'; tabs: WorkspaceTabs; index: number } | { kind: 'pane'; tabs: WorkspaceTabs; side: Direction | 'center' } | { kind: 'window'; side: Direction } | null;

/** Whether two places to drop a tab are the same place. */
export function sameDrop(a: DropTarget, b: DropTarget): boolean {
	if (!a || !b || a.kind !== b.kind) return a === b;
	if (a.kind === 'tab' && b.kind === 'tab') return a.tabs === b.tabs && a.index === b.index;
	if (a.kind === 'pane' && b.kind === 'pane') return a.tabs === b.tabs && a.side === b.side;
	return a.kind === 'window' && b.kind === 'window' && a.side === b.side;
}
