/** Opening things in the workspace: links, sources beside the note, what plugins would put in a sidebar, and a tab bar's menu. */
import { MarkdownView } from './markdown-view';
import { mediaKind, timeFromSubpath } from './media';
import { parseLinktext } from './metadata';
import type { TFile } from './files';
import { neighbour } from './layout-tree';
import { Menu, Notice } from './ui';
import { FileView } from './view';
import type { OpenViewState, PaneType, Workspace } from './workspace';
import type { WorkspaceLeaf } from './workspace-leaf';
import type { WorkspaceTabs } from './workspace-tabs';

/** Sources that open beside the note linking to them: recordings and PDFs. */
function opensBeside(path: string): boolean {
	return mediaKind(path) !== null || /\.pdf$/i.test(path);
}

/** A new tab in the active pane: where views plugins open "in a sidebar" go (there are no sidebars). */
/**
 * What a plugin would put in the right sidebar (a page preview, a version history) opens beside the note
 * instead, as PDFs and recordings do: a new tab in the pane to the right of the one in use, or a new pane
 * split off to the right when there is none.
 */
export function getRightLeaf(ws: Workspace, _split = false): WorkspaceLeaf {
	return leafBeside(ws, 'right');
}

/** The left sidebar's equivalent: beside the note, to the left. */
export function getLeftLeaf(ws: Workspace, _split = false): WorkspaceLeaf {
	return leafBeside(ws, 'left');
}

function leafBeside(ws: Workspace, dir: 'left' | 'right'): WorkspaceLeaf {
	const leaf = ws.activeRootLeaf() ?? ws.getMostRecentLeaf();
	if (!leaf?.parent) return ws.createLeafInTabs(ws.activeRootTabs());
	if (ws.singlePane) return ws.createLeafBySplit(leaf, 'vertical', dir === 'left');
	const { tree, panes, idOf } = ws.layoutTree();
	const id = idOf(leaf.parent);
	const next = id ? neighbour(tree, id, dir) : null;
	const tabs = next ? panes.get(next) : null;
	if (tabs) return ws.createLeafInTabs(tabs);
	return ws.createLeafBySplit(leaf, 'vertical', dir === 'left');
}

export function ensureSideLeaf(ws: Workspace, type: string, side: 'left' | 'right', opts: { active?: boolean; reveal?: boolean; state?: Record<string, unknown> } = {}): Promise<WorkspaceLeaf> {
	const existing = ws.getLeavesOfType(type)[0];
	if (existing) {
		if (opts.reveal) void ws.revealLeaf(existing);
		return Promise.resolve(existing);
	}
	const leaf = side === 'left' ? ws.getLeftLeaf() : ws.getRightLeaf();
	return leaf.setViewState({ type, state: opts.state, active: opts.active }).then(() => {
		if (opts.reveal) void ws.revealLeaf(leaf);
		return leaf;
	});
}

/** The right-click menu of a pane's tab bar (its empty part): new tabs, splits and the pane itself. */
export function showTabBarMenu(ws: Workspace, tabs: WorkspaceTabs, e: MouseEvent): void {
	e.preventDefault();
	const leaf = tabs.activeLeaf;
	if (leaf) ws.setActiveLeaf(leaf, { focus: false });
	const menu = new Menu();
	const cmd = (title: string, icon: string, id: string, args: Record<string, unknown> = {}) =>
		menu.addItem((i) => i.setTitle(title).setIcon(icon).setHotkey(ws.app.commands.hotkeyFor(id)).onClick(() => { ws.app.commands.executeCommandById(id, args); }));
	menu.addItem((i) => i.setTitle('New tab').setIcon('plus').onClick(() => { const l = ws.createLeafInTabs(tabs); ws.setActiveLeaf(l, { focus: true }); }));
	if (ws.closedTabs.length) cmd('Reopen closed tab', 'rotate-ccw', 'app:reopen-closed-tab');
	menu.addSeparator();
	if (leaf) {
		cmd('Split right', 'separator-vertical', 'app:split-right', { leaf });
		cmd('Split down', 'separator-horizontal', 'app:split-down', { leaf });
	}
	menu.addItem((i) => i.setTitle(tabs.stacked ? 'Turn off looseleaf tabs' : 'Looseleaf tabs').setIcon('layers').onClick(() => tabs.setStacked(!tabs.stacked)));
	const side = ws.app.config.verticalTabs === true;
	menu.addItem((i) => i.setTitle(side ? 'Tabs along the top' : 'Tabs down the side').setIcon(side ? 'panel-top' : 'panel-left').onClick(() => { void ws.app.setConfig('verticalTabs', !side); }));
	const several = ws.rootTabs().length > 1;
	if (several) {
		menu.addSeparator();
		menu.addItem((i) => i.setTitle(ws.zoomed ? 'Show every pane' : 'Zoom this pane').setIcon('maximize-2').onClick(() => { ws.toggleZoom(); }));
		menu.addItem((i) => i.setTitle('Equalise panes').setIcon('columns-3').onClick(() => ws.equalisePanes()));
		menu.addItem((i) => i.setTitle('Turn the split').setIcon('rotate-cw').onClick(() => { ws.rotateSplit(); }));
		menu.addItem((i) => i.setTitle('Merge all panes').setIcon('combine').onClick(() => ws.mergeAllPanes()));
		menu.addItem((i) => i.setTitle('Close other panes').setIcon('square').onClick(() => { ws.closeOtherPanes(); }));
		menu.addItem((i) => i.setTitle('Close pane').setIcon('x-square').setWarning(true).onClick(() => { ws.closePane(); }));
	}
	menu.showAtMouseEvent(e);
}

/** The tab already showing `file`: the one in use if it does, else the one used last. */
function tabShowing(ws: Workspace, file: TFile): WorkspaceLeaf | null {
	const showing = (l: WorkspaceLeaf | null) => !!l && !ws.floatingLeaves.has(l) && l.view instanceof FileView && l.view.file === file;
	if (showing(ws.activeLeaf)) return ws.activeLeaf;
	let found: WorkspaceLeaf | null = null;
	ws.iterateAllLeaves((l) => { if (showing(l) && (!found || l.activeTime > found.activeTime)) found = l; });
	return found;
}

/**
 * Open a [[link]] from the note at `sourcePath`, creating the note if it does not exist. Unless `newLeaf` says where,
 * it goes in the tab already showing the note, or else a new tab (Settings › Files and links, *Open links in a new
 * tab*); with that off, or one pane at a time, in the tab in use.
 */
export async function openLinkText(ws: Workspace, linktext: string, sourcePath: string, newLeaf?: boolean | PaneType, openViewState?: OpenViewState): Promise<void> {
	const { path, subpath } = parseLinktext(linktext);
	let file = ws.app.metadataCache.getFirstLinkpathDest(path, sourcePath);
	if (opensBeside(path)) {
		if (file) await ws.openBeside(file, subpath, newLeaf);
		else new Notice(`“${path}” is not in this trove.`);
		return;
	}
	if (!file) {
		const folder = ws.app.fileManager.getNewFileParent(sourcePath);
		const name = path.endsWith('.md') ? path : `${path}.md`;
		file = await ws.app.vault.create(folder.isRoot() || name.includes('/') ? name : `${folder.path}/${name}`, '');
	}
	const tabs = !newLeaf && !ws.singlePane && ws.app.config.linksNewTab !== false;
	const open = tabs ? tabShowing(ws, file) : null;
	const leaf = open ?? ws.getLeaf(tabs ? 'tab' : newLeaf);
	if (open) ws.setActiveLeaf(open, { focus: true });
	else await leaf.openFile(file, openViewState);
	if (subpath && leaf.view instanceof MarkdownView) leaf.view.scrollToSubpath(subpath);
}

/**
 * Open a source (a recording or a PDF) from a link, beside the note so the note stays in view. A tab
 * already showing it is reused, and the link's subpath (`#t=12:34`, `#page=12`) is passed to it. For a
 * recording, a timestamp first seeks a player already on screen, embedded in a note or in a tab.
 */
export async function openBeside(ws: Workspace, file: TFile, subpath = '', newLeaf?: boolean | PaneType): Promise<void> {
	const t = mediaKind(file.name) ? timeFromSubpath(subpath) : null;
	if (t !== null && !newLeaf) {
		const el = ws.app.media.seek(file, t);
		if (el) {
			// In a background tab: bring the tab forward, but leave the keyboard in the note.
			ws.iterateAllLeaves((l) => { if (l.containerEl.contains(el)) l.parent?.selectTab(l); });
			return;
		}
	}
	let open: WorkspaceLeaf | null = null;
	if (!newLeaf) ws.iterateAllLeaves((l) => { if (!open && l.view instanceof FileView && l.view.file === file && l.view.getViewType() !== 'markdown') open = l; });
	const leaf: WorkspaceLeaf = open ?? besideLeaf(ws, newLeaf);
	if (open) {
		if (subpath) leaf.view.setEphemeralState({ subpath });
	} else {
		await leaf.openFile(file, subpath ? { eState: { subpath } } : {});
	}
	leaf.parent?.selectTab(leaf);
}

/**
 * Where a source opened from a note goes: a new tab in the pane beside the note (the next one along, else the one
 * before) when there is one, so the note keeps its width and the source gets a whole pane; a new split beside the
 * note when it is alone; the pane in use when the active pane is not a note. An explicit `newLeaf` wins.
 */
function besideLeaf(ws: Workspace, newLeaf?: boolean | PaneType): WorkspaceLeaf {
	if (newLeaf) return ws.getLeaf(newLeaf);
	// From a hover preview being edited: beside the pane it was opened over.
	const from = ws.activeLeaf && ws.floatingLeaves.has(ws.activeLeaf) ? ws.getMostRecentLeaf() : ws.activeLeaf;
	if (!(from?.view instanceof MarkdownView)) return ws.getLeaf(false);
	const groups = ws.rootTabs();
	const at = from.parent ? groups.indexOf(from.parent) : -1;
	const next = at === -1 ? null : groups[at + 1] ?? groups[at - 1] ?? null;
	if (next && !ws.singlePane) return ws.createLeafInTabs(next);
	return ws.getLeaf('split');
}
