/**
 * Pure state helpers for Docket docking (top tray vs. collapsible left/right sidebar) and panels
 * dragged out and pinned as collapsible left/right sidebars. Kept free of DOM so it is unit-tested.
 */

export type DocketDock = 'top' | 'left' | 'right';
export type SidebarSide = 'left' | 'right';

export interface PinnedSidebarState {
	/** Canonical panel ids pinned to this side, in tab order. */
	panels: string[];
	/** Currently shown panel id on this side, or null when empty. */
	active: string | null;
	/** Collapsed to a slim icon rail when true (only shown while `panels` is non-empty). */
	collapsed: boolean;
	/** Width in CSS pixels (clamped to MIN_SIDEBAR_WIDTH..MAX_SIDEBAR_WIDTH). */
	width: number;
}

export interface DocketSidebarsConfig {
	left: PinnedSidebarState;
	right: PinnedSidebarState;
}

export const MIN_SIDEBAR_WIDTH = 176;
export const MAX_SIDEBAR_WIDTH = 560;
export const DEFAULT_DOCKET_SIDEBAR_WIDTH = 240;
export const DEFAULT_PINNED_SIDEBAR_WIDTH = 220;

export function parseDocketDock(raw: unknown): DocketDock {
	return raw === 'left' || raw === 'right' ? raw : 'top';
}

export function clampSidebarWidth(w: unknown, fallback = DEFAULT_PINNED_SIDEBAR_WIDTH): number {
	const n = typeof w === 'number' && Number.isFinite(w) ? w : fallback;
	return Math.round(Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, n)));
}

export function emptySideState(width = DEFAULT_PINNED_SIDEBAR_WIDTH): PinnedSidebarState {
	return { panels: [], active: null, collapsed: false, width };
}

export function emptySidebarsConfig(): DocketSidebarsConfig {
	return { left: emptySideState(), right: emptySideState() };
}

function parseSide(raw: unknown): PinnedSidebarState {
	const r = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
	const panels: string[] = [];
	if (Array.isArray(r.panels)) {
		for (const x of r.panels) {
			if (typeof x !== 'string' || !x) continue;
			const id = x;
			if (!panels.includes(id)) panels.push(id);
		}
	}
	const rawActive = typeof r.active === 'string' && r.active ? r.active : null;
	const active = rawActive && panels.includes(rawActive) ? rawActive : (panels[0] ?? null);
	return {
		panels,
		active,
		collapsed: Boolean(r.collapsed),
		width: clampSidebarWidth(r.width, DEFAULT_PINNED_SIDEBAR_WIDTH),
	};
}

/** Read `app.config.docketSidebars` tolerantly (missing or malformed entries fall back cleanly). */
export function parseSidebarsConfig(raw: unknown): DocketSidebarsConfig {
	const r = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
	const left = parseSide(r.left);
	const rightRaw = parseSide(r.right);
	// A panel may be pinned on one side at most: left wins if corrupted config lists it on both.
	const rightPanels = rightRaw.panels.filter((id) => !left.panels.includes(id));
	const rightActive = rightRaw.active && rightPanels.includes(rightRaw.active) ? rightRaw.active : (rightPanels[0] ?? null);
	return { left, right: { ...rightRaw, panels: rightPanels, active: rightActive } };
}

/** Which side `panelId` is currently pinned to, or null. */
export function pinnedSideOf(cfg: DocketSidebarsConfig, panelId: string): SidebarSide | null {
	const id = panelId;
	if (cfg.left.panels.includes(id)) return 'left';
	if (cfg.right.panels.includes(id)) return 'right';
	return null;
}

/** Pin `panelId` to `side` (moving it if pinned on the other side), select it, and expand that side. */
export function pinPanelToSide(cfg: DocketSidebarsConfig, panelId: string, side: SidebarSide): DocketSidebarsConfig {
	const id = panelId;
	const other: SidebarSide = side === 'left' ? 'right' : 'left';
	const otherPanels = cfg[other].panels.filter((p) => p !== id);
	const otherActive = cfg[other].active === id ? (otherPanels[0] ?? null) : cfg[other].active;
	const targetPanels = cfg[side].panels.includes(id) ? cfg[side].panels : [...cfg[side].panels, id];
	return {
		...cfg,
		[other]: { ...cfg[other], panels: otherPanels, active: otherActive, collapsed: otherPanels.length ? cfg[other].collapsed : false },
		[side]: { ...cfg[side], panels: targetPanels, active: id, collapsed: false },
	};
}

/** Remove `panelId` from whichever sidebar holds it. */
export function unpinPanel(cfg: DocketSidebarsConfig, panelId: string): DocketSidebarsConfig {
	const id = panelId;
	const drop = (s: PinnedSidebarState): PinnedSidebarState => {
		if (!s.panels.includes(id)) return s;
		const panels = s.panels.filter((p) => p !== id);
		const active = s.active === id ? (panels[0] ?? null) : s.active;
		return { ...s, panels, active, collapsed: panels.length ? s.collapsed : false };
	};
	return { left: drop(cfg.left), right: drop(cfg.right) };
}

/** Reorder a pinned panel within `side` before `beforeId`. */
export function reorderSidebarPanel(cfg: DocketSidebarsConfig, side: SidebarSide, panelId: string, beforeId: string): DocketSidebarsConfig {
	const id = panelId;
	const target = beforeId;
	const s = cfg[side];
	if (id === target || !s.panels.includes(id) || !s.panels.includes(target)) return cfg;
	const without = s.panels.filter((p) => p !== id);
	const at = without.indexOf(target);
	without.splice(at, 0, id);
	return { ...cfg, [side]: { ...s, panels: without } };
}

/** Select `panelId` on `side` and expand that sidebar. */
export function selectSidebarPanel(cfg: DocketSidebarsConfig, side: SidebarSide, panelId: string): DocketSidebarsConfig {
	const id = panelId;
	const s = cfg[side];
	if (!s.panels.includes(id)) return cfg;
	return { ...cfg, [side]: { ...s, active: id, collapsed: false } };
}

/** Toggle (or explicitly set) collapsed state for `side`. */
export function toggleSidebarCollapsed(cfg: DocketSidebarsConfig, side: SidebarSide, collapsed?: boolean): DocketSidebarsConfig {
	const s = cfg[side];
	if (!s.panels.length) return cfg;
	return { ...cfg, [side]: { ...s, collapsed: collapsed ?? !s.collapsed } };
}

/** Set width for `side`, clamped to safe bounds. */
export function setSidebarWidth(cfg: DocketSidebarsConfig, side: SidebarSide, width: number): DocketSidebarsConfig {
	return { ...cfg, [side]: { ...cfg[side], width: clampSidebarWidth(width, cfg[side].width) } };
}
