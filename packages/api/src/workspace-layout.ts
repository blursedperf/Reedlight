/** The workspace's saved layout: where it is kept, and saving and restoring the panes. */
import type { FormFactor } from './host';
import type { ViewState, Workspace } from './workspace';
import type { WorkspaceItem } from './workspace-item';
import type { WorkspaceLeaf } from './workspace-leaf';
import { WorkspaceSplit } from './workspace-split';
import { WorkspaceTabs } from './workspace-tabs';

/**
 * Where the pane layout is kept: each kind of device has its own (an iPad's panes do not fit an iPhone, nor a
 * laptop's), and settings, pinned notes, hotkeys and planks stay shared. A device with none yet starts from the
 * desktop's layout. `read` is in the order to try.
 */
export function layoutFiles(configDir: string, formFactor: FormFactor = 'desktop'): { save: string; read: string[] } {
	const desktop = `${configDir}/workspace.json`;
	if (formFactor === 'desktop') return { save: desktop, read: [desktop] };
	const own = `${configDir}/workspace.${formFactor === 'tablet' ? 'ipad' : 'iphone'}.json`;
	return { save: own, read: [own, desktop] };
}

export function serialize(ws: Workspace, x: WorkspaceItem): unknown {
	if (x instanceof WorkspaceTabs) {
		return { type: 'tabs', weight: x.weight, current: x.currentTab, ...(x.stacked ? { stacked: true } : {}), children: x.children.map((l) => ({ ...l.getViewState(), active: l === ws.layoutActiveLeaf })) };
	}
	const s = x as WorkspaceSplit;
	return { type: 'split', direction: s.direction, weight: s.weight, children: s.children.map((c) => serialize(ws, c)) };
}

export function getLayout(ws: Workspace): Record<string, unknown> {
	return {
		main: serialize(ws, ws.rootSplit),
	};
}

export async function saveLayout(ws: Workspace): Promise<void> {
	if (!ws.layoutReady) return;
	try {
		await ws.app.vault.adapter.write(layoutFiles(ws.app.vault.configDir, ws.app.host.formFactor).save, JSON.stringify(getLayout(ws), null, '\t'));
	} catch (e) {
		console.error('Could not save the workspace layout', e);
	}
}

/** Restore the saved layout; views of types no longer registered are skipped. */
export async function loadLayout(ws: Workspace, layout: any): Promise<void> {
	let active: WorkspaceLeaf | null = null;
	const fillTabs = async (tabs: WorkspaceTabs, data: any) => {
		for (const st of (data?.children ?? []) as (ViewState & { active?: boolean })[]) {
			if (!ws.viewCreators.has(st.type) || st.type === 'empty') continue;
			const file = typeof st.state?.file === 'string' ? st.state.file : null;
			if (file !== null && !ws.app.vault.getAbstractFileByPath(file)) continue;
			// Locked notes stay closed at start (Reedlight starts locked; no passphrase prompt on launch).
			const f = file !== null ? ws.app.vault.getFileByPath(file) : null;
			if (f && ws.app.isLocked(f)) continue;
			const leaf = ws.createLeafInTabs(tabs, tabs.children.length);
			try {
				await leaf.setViewState({ type: st.type, state: st.state, pinned: st.pinned });
			} catch (e) {
				console.error('Could not restore a pane', e);
			}
			if (st.active) active = leaf;
		}
		const cur = tabs.children[Math.min(Number(data?.current ?? 0), tabs.children.length - 1)];
		if (cur) tabs.selectTab(cur);
	};
	const build = async (data: any): Promise<WorkspaceSplit | WorkspaceTabs | null> => {
		if (data?.type === 'tabs') {
			const tabs = new WorkspaceTabs(ws);
			tabs.weight = Number(data.weight) || 1;
			await fillTabs(tabs, data);
			if (data.stacked === true) tabs.setStacked(true);
			return tabs.children.length ? tabs : null;
		}
		if (data?.type === 'split') {
			const s = new WorkspaceSplit(ws, data.direction === 'horizontal' ? 'horizontal' : 'vertical');
			s.weight = Number(data.weight) || 1;
			for (const c of data.children ?? []) {
				const child = await build(c);
				if (child) s.insertChild(s.children.length, child);
			}
			if (s.children.length === 0) return null;
			if (s.children.length === 1) { const only = s.children[0]!; only.weight = s.weight; return only; }
			return s;
		}
		return null;
	};
	if (layout?.main?.type === 'split') {
		// The main area can be a column too (after a tab was dropped at the top or bottom edge).
		ws.rootSplit.setDirection(layout.main.direction === 'horizontal' ? 'horizontal' : 'vertical');
		for (const c of layout.main.children ?? []) {
			const child = await build(c);
			if (child) ws.rootSplit.insertChild(ws.rootSplit.children.length, child);
		}
	}
	if (ws.rootTabs().length === 0) {
		const tabs = new WorkspaceTabs(ws);
		ws.rootSplit.insertChild(0, tabs);
		ws.createLeafInTabs(tabs);
	}
	const first = active ?? ws.getMostRecentLeaf() ?? ws.rootTabs()[0]?.activeLeaf ?? null;
	if (first) ws.setActiveLeaf(first, { focus: true });
	else { const l = ws.rootTabs()[0]?.activeLeaf; if (l) ws.setActiveLeaf(l, { focus: true }); }
}
