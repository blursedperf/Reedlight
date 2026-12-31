/** The main area's panes as commands: the layout tree, moving between panes and tabs, resizing, zoom, swapping, closing. */
import { type Direction, type LayoutNode, neighbour, resizePane } from './layout-tree';
import { isColumn } from './tab-frame';
import type { SplitDirection, Workspace } from './workspace';
import type { WorkspaceItem } from './workspace-item';
import type { WorkspaceLeaf } from './workspace-leaf';
import { WorkspaceSplit } from './workspace-split';
import { WorkspaceTabs } from './workspace-tabs';

/** Remove a tab group left empty, and splits left with one child. */
export function tidyEmpty(ws: Workspace, tabs: WorkspaceTabs): void {
	if (tabs.children.length === 0) {
		tabs.destroy();
		let node: WorkspaceSplit | WorkspaceTabs = tabs;
		let parent = node.parent;
		while (parent && parent !== ws.rootSplit && parent.children.length === 1) {
			node = parent;
			parent = parent.parent;
		}
		parent?.removeChild(node);
		// Collapse splits left with one child, and fold a row inside a row (or a column inside a column) into it.
		const collapse = (s: WorkspaceSplit) => {
			for (const c of [...s.children]) if (c instanceof WorkspaceSplit) collapse(c);
			const parent = s.parent;
			if (s === ws.rootSplit || !parent) return;
			let node: WorkspaceSplit | WorkspaceTabs = s;
			if (s.children.length === 1) {
				node = s.children[0]!;
				s.children = [];
				parent.replaceChild(s, node);
			}
			if (node instanceof WorkspaceSplit && node.direction === parent.direction) {
				const at = parent.children.indexOf(node);
				parent.removeChild(node);
				foldInto(parent, node, at);
			}
		};
		collapse(ws.rootSplit);
		// The main area left with one child: a split there becomes the main area's own row or column, and a pane
		// there takes the whole room again (it kept the share it had beside others).
		const root = ws.rootSplit;
		const only = root.children.length === 1 ? root.children[0]! : null;
		if (only instanceof WorkspaceSplit) {
			root.removeChild(only);
			root.setDirection(only.direction);
			only.weight = 1;
			foldInto(root, only, 0);
		} else if (only) {
			only.weight = 1;
			root.render();
		}
		if (ws.rootTabs().length === 0) {
			const fresh = new WorkspaceTabs(ws);
			ws.rootSplit.insertChild(0, fresh);
			ws.createLeafInTabs(fresh);
		}
	}
}

/** What `layoutTree` gives: the tree, and the tab groups and splits behind its ids and paths. */
export interface LayoutTree {
	tree: LayoutNode;
	panes: Map<string, WorkspaceTabs>;
	/** A tab group's id in the tree (undefined when it is not in the main area). */
	idOf(tabs: WorkspaceTabs | null | undefined): string | undefined;
	splitAt(path: number[]): WorkspaceSplit;
}

/** Move `inner`'s children into `outer` at `at`, each keeping its share of the room `inner` had. */
function foldInto(outer: WorkspaceSplit, inner: WorkspaceSplit, at: number): void {
	const kids = [...inner.children];
	const total = kids.reduce((sum, c) => sum + c.weight, 0) || 1;
	inner.children = [];
	kids.forEach((c, i) => {
		c.weight = (inner.weight * c.weight) / total;
		outer.insertChild(at + i, c);
	});
}

/** The main area as a tree, with the tab groups and splits behind its ids and paths. */
export function layoutTree(ws: Workspace): LayoutTree {
	const panes = new Map<string, WorkspaceTabs>();
	const build = (x: WorkspaceSplit | WorkspaceTabs): LayoutNode => {
		if (x instanceof WorkspaceTabs) {
			let id = ws.paneIds.get(x);
			if (!id) { id = `p${++ws.nextPaneId}`; ws.paneIds.set(x, id); }
			panes.set(id, x);
			return { kind: 'pane', id };
		}
		return { kind: 'split', dir: x.direction === 'vertical' ? 'row' : 'column', weights: x.children.map((c) => c.weight), children: x.children.map(build) };
	};
	const tree = build(ws.rootSplit);
	const splitAt = (path: number[]) => {
		let n: WorkspaceSplit | WorkspaceTabs = ws.rootSplit;
		for (const i of path) n = (n as WorkspaceSplit).children[i]!;
		return n as WorkspaceSplit;
	};
	const idOf = (tabs: WorkspaceTabs | null | undefined) => [...panes].find(([, t]) => t === tabs)?.[0];
	return { tree, panes, idOf, splitAt };
}

/**
 * Put the new tab group `fresh` after `target` (before it, with `before`) along `direction`: in the target's split
 * when that runs the same way, taking half the target's room; otherwise the two share a new split in its place.
 */
export function insertBeside(ws: Workspace, target: WorkspaceTabs, fresh: WorkspaceTabs, direction: SplitDirection, before: boolean): void {
	const split = target.parent!;
	if (split.direction === direction) {
		fresh.weight = target.weight / 2;
		target.weight /= 2;
		split.insertChild(split.children.indexOf(target) + (before ? 0 : 1), fresh);
	} else {
		const sub = new WorkspaceSplit(ws, direction);
		split.replaceChild(target, sub);
		target.weight = 1;
		fresh.weight = 1;
		sub.insertChild(0, before ? fresh : target);
		sub.insertChild(1, before ? target : fresh);
	}
}

const OPPOSITE: Record<Direction, Direction> = { left: 'right', right: 'left', up: 'down', down: 'up' };
/** For each pane, the one the keyboard came to it from, so the opposite arrow goes back there, not to one beside it. */
const cameFrom = new WeakMap<WorkspaceTabs, { dir: Direction; pane: WorkspaceTabs }>();

/** The pane next to `pane` in a direction. */
export function paneBeside(ws: Workspace, pane: WorkspaceTabs | null | undefined, dir: Direction): WorkspaceTabs | null {
	const { tree, panes, idOf } = ws.layoutTree();
	const id = idOf(pane), back = pane ? cameFrom.get(pane) : undefined;
	const next = id ? neighbour(tree, id, dir, back?.dir === dir ? idOf(back.pane) : undefined) : null;
	return next ? panes.get(next) ?? null : null;
}

/**
 * The keyboard from one pane's tabs to those of the next pane in a direction, which becomes the active pane. `along`:
 * the arrow runs the way the tabs do, so it lands on the nearest tab if the next pane's run that way too, as if they
 * were one row; else on the tab that shows. False when no pane shows there.
 */
export function stepToPaneTabs(ws: Workspace, from: WorkspaceTabs, dir: Direction, along: boolean): boolean {
	const to = paneBeside(ws, from, dir), leaf = to?.activeLeaf;
	if (!to || !leaf || !to.containerEl.getClientRects().length) return false;
	const nearest = along && isColumn(to.tabsEl) === isColumn(from.tabsEl);
	const land = nearest ? to.children[dir === 'left' || dir === 'up' ? to.children.length - 1 : 0]! : leaf;
	ws.setActiveLeaf(leaf, { focus: false });
	if (!to.focusStrip(land)) return false;
	cameFrom.set(to, { dir: OPPOSITE[dir], pane: from });
	return true;
}

/** Give the keyboard to the pane next to the active one: from its tabs, to that pane's tabs. */
export function focusPane(ws: Workspace, dir: Direction): boolean {
	const strip = ws.rootTabs().find((t) => t.hasStripFocus);
	if (strip && stepToPaneTabs(ws, strip, dir, false)) return true;
	const from = strip ?? ws.activeRootLeaf()?.parent;
	const to = paneBeside(ws, from, dir), target = to?.activeLeaf;
	if (!from || !to || !target) return false;
	cameFrom.set(to, { dir: OPPOSITE[dir], pane: from });
	ws.setActiveLeaf(target, { focus: true });
	return true;
}

/** Move a tab into the pane next to it, making a new pane there when there is none. */
export function moveLeafToPane(ws: Workspace, leaf: WorkspaceLeaf, dir: Direction): boolean {
	const from = leaf.parent;
	if (!from) return false;
	const { tree, panes, idOf } = ws.layoutTree();
	const id = idOf(from);
	const next = id ? neighbour(tree, id, dir) : null;
	let target = next ? panes.get(next)! : null;
	if (!target) {
		if (from.children.length < 2) return false; // alone in its pane: nothing to move away from
		target = new WorkspaceTabs(ws);
		insertBeside(ws, from, target, dir === 'left' || dir === 'right' ? 'vertical' : 'horizontal', dir === 'left' || dir === 'up');
	}
	from.removeChild(leaf);
	target.insertChild(target.children.length, leaf);
	tidyEmpty(ws, from);
	ws.setActiveLeaf(leaf, { focus: true });
	ws.layoutChanged();
	return true;
}

/** Make the active pane wider or narrower, taller or shorter, by `amount` of its split. */
export function resizeActivePane(ws: Workspace, axis: 'width' | 'height', amount: number): boolean {
	const leaf = ws.activeRootLeaf();
	if (!leaf?.parent) return false;
	const { tree, idOf, splitAt } = ws.layoutTree();
	const id = idOf(leaf.parent);
	const r = id ? resizePane(tree, id, axis, amount) : null;
	if (!r) return false;
	const split = splitAt(r.path);
	split.children.forEach((c, i) => { c.weight = r.weights[i]!; });
	split.render();
	ws.onResized();
	return true;
}

/** Every pane the same size within its split. */
export function equalisePanes(ws: Workspace): void {
	const visit = (s: WorkspaceSplit) => {
		for (const c of s.children) { c.weight = 1; if (c instanceof WorkspaceSplit) visit(c); }
		s.render();
	};
	visit(ws.rootSplit);
	ws.onResized();
}

/** Show only the active pane, or everything again. */
export function toggleZoom(ws: Workspace): boolean {
	const root = ws.rootSplit.containerEl;
	for (const el of Array.from(root.querySelectorAll('.is-zoom-keep'))) el.removeClass('is-zoom-keep');
	if (ws.zoomed) { root.removeClass('is-zoomed'); ws.onResized(); return false; }
	const leaf = ws.activeRootLeaf();
	if (!leaf?.parent) return false;
	for (let x: WorkspaceItem | null = leaf.parent; x && x !== ws.rootSplit; x = x.parent) x.containerEl.addClass('is-zoom-keep');
	root.addClass('is-zoomed');
	ws.onResized();
	return true;
}

/** Open the most recently closed note again, as a tab in the active pane. */
export async function reopenClosed(ws: Workspace): Promise<WorkspaceLeaf | null> {
	while (ws.closedTabs.length) {
		const st = ws.closedTabs.pop()!;
		const file = typeof st.state?.file === 'string' ? st.state.file : null;
		if (file && !ws.app.vault.getAbstractFileByPath(file)) continue;
		const leaf = ws.getLeaf('tab');
		await leaf.setViewState({ ...st, active: true });
		ws.setActiveLeaf(leaf, { focus: true });
		return leaf;
	}
	return null;
}

/** Every main-area tab moved into one pane (the active one's). */
export function mergeAllPanes(ws: Workspace): void {
	const keep = ws.activeRootLeaf()?.parent ?? ws.rootTabs()[0];
	if (!keep) return;
	for (const tabs of ws.rootTabs()) {
		if (tabs === keep) continue;
		for (const leaf of [...tabs.children]) { tabs.removeChild(leaf); keep.insertChild(keep.children.length, leaf); }
		tidyEmpty(ws, tabs);
	}
	if (ws.zoomed) ws.toggleZoom();
	ws.layoutChanged();
}

/** Give the keyboard to the next pane (or the previous one), going round. */
export function cyclePane(ws: Workspace, step: 1 | -1): boolean {
	const panes = ws.panesInOrder();
	const at = panes.indexOf(ws.activePane()!);
	if (panes.length < 2) return false;
	const next = panes[(at + step + panes.length) % panes.length]!;
	if (next.activeLeaf) ws.setActiveLeaf(next.activeLeaf, { focus: true });
	return true;
}

/** Give the keyboard to pane `n` (from 1, in reading order). */
export function focusPaneNumber(ws: Workspace, n: number): boolean {
	const pane = ws.panesInOrder()[n - 1];
	if (!pane?.activeLeaf) return false;
	ws.setActiveLeaf(pane.activeLeaf, { focus: true });
	return true;
}

/** Swap the active pane's tabs with those of the pane next to it; the keyboard goes with them. */
export function swapPane(ws: Workspace, dir: Direction): boolean {
	const from = ws.activePane();
	if (!from) return false;
	const { tree, panes, idOf } = ws.layoutTree();
	const id = idOf(from);
	const next = id ? neighbour(tree, id, dir) : null;
	const to = next ? panes.get(next) : null;
	if (!to) return false;
	const active = from.activeLeaf;
	const mine = [...from.children];
	const theirs = [...to.children];
	const theirActive = to.activeLeaf;
	for (const l of mine) from.removeChild(l);
	for (const l of theirs) to.removeChild(l);
	theirs.forEach((l, i) => from.insertChild(i, l));
	mine.forEach((l, i) => to.insertChild(i, l));
	if (theirActive) from.selectTab(theirActive);
	if (active) ws.setActiveLeaf(active, { focus: true });
	ws.layoutChanged();
	return true;
}

/** Turn the split the active pane is in: side by side becomes one above the other, and back. */
export function rotateSplit(ws: Workspace): boolean {
	const split = ws.activePane()?.parent;
	if (!split || split.children.length < 2) return false;
	split.setDirection(split.direction === 'vertical' ? 'horizontal' : 'vertical');
	ws.layoutChanged();
	return true;
}

/** Close every tab in the active pane (they can be reopened); the pane goes. */
export function closePane(ws: Workspace): boolean {
	const pane = ws.activePane();
	if (!pane || ws.panesInOrder().length < 2) return false;
	for (const l of [...pane.children]) l.detach();
	return true;
}

/** Close every pane but the active one (their tabs can be reopened). */
export function closeOtherPanes(ws: Workspace): boolean {
	const keep = ws.activePane();
	if (!keep) return false;
	const others = ws.panesInOrder().filter((p) => p !== keep);
	for (const p of others) for (const l of [...p.children]) l.detach();
	if (ws.zoomed) ws.toggleZoom();
	return others.length > 0;
}

/** Close every tab in a pane but `keep` (the active tab by default); pinned tabs stay. */
export function closeOtherTabs(ws: Workspace, keep: WorkspaceLeaf | null = ws.activePane()?.activeLeaf ?? null): boolean {
	const pane = keep?.parent;
	if (!pane || !keep || pane.children.length < 2) return false;
	for (const l of [...pane.children]) if (l !== keep && !l.pinned) l.detach();
	return true;
}

/** Close the tabs after `leaf` in its pane; pinned tabs stay. */
export function closeTabsToRight(_ws: Workspace, leaf: WorkspaceLeaf): boolean {
	const pane = leaf.parent;
	if (!pane) return false;
	const after = pane.children.slice(pane.children.indexOf(leaf) + 1).filter((l) => !l.pinned);
	for (const l of after) l.detach();
	return after.length > 0;
}
