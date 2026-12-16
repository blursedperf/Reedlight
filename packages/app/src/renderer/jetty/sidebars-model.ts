/**
 * Pure state helpers for Jetty docking (top tray vs. collapsible left/right sidebar) and planks
 * dragged out and pinned as collapsible left/right sidebars. Kept free of DOM so it is unit-tested.
 */

export type JettyDock = 'top' | 'left' | 'right';
export type SidebarSide = 'left' | 'right';

export interface PinnedSidebarState {
	/** Canonical plank ids pinned to this side, in tab order. */
	planks: string[];
	/** Currently shown plank id on this side, or null when empty. */
	active: string | null;
	/** Collapsed to a slim icon rail when true (only shown while `planks` is non-empty). */
	collapsed: boolean;
	/** Width in CSS pixels (clamped to MIN_SIDEBAR_WIDTH..MAX_SIDEBAR_WIDTH). */
	width: number;
}

export interface JettySidebarsConfig {
	left: PinnedSidebarState;
	right: PinnedSidebarState;
}

export const MIN_SIDEBAR_WIDTH = 176;
export const MAX_SIDEBAR_WIDTH = 560;
export const DEFAULT_JETTY_SIDEBAR_WIDTH = 240;
export const DEFAULT_PINNED_SIDEBAR_WIDTH = 220;

export function parseJettyDock(raw: unknown): JettyDock {
	return raw === 'left' || raw === 'right' ? raw : 'top';
}

export function clampSidebarWidth(w: unknown, fallback = DEFAULT_PINNED_SIDEBAR_WIDTH): number {
	const n = typeof w === 'number' && Number.isFinite(w) ? w : fallback;
	return Math.round(Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, n)));
}

export function emptySideState(width = DEFAULT_PINNED_SIDEBAR_WIDTH): PinnedSidebarState {
	return { planks: [], active: null, collapsed: false, width };
}

export function emptySidebarsConfig(): JettySidebarsConfig {
	return { left: emptySideState(), right: emptySideState() };
}

function parseSide(raw: unknown): PinnedSidebarState {
	const r = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
	const planks: string[] = [];
	if (Array.isArray(r.planks)) {
		for (const x of r.planks) {
			if (typeof x !== 'string' || !x) continue;
			const id = x;
			if (!planks.includes(id)) planks.push(id);
		}
	}
	const rawActive = typeof r.active === 'string' && r.active ? r.active : null;
	const active = rawActive && planks.includes(rawActive) ? rawActive : (planks[0] ?? null);
	return {
		planks,
		active,
		collapsed: Boolean(r.collapsed),
		width: clampSidebarWidth(r.width, DEFAULT_PINNED_SIDEBAR_WIDTH),
	};
}

/** Read `app.config.jettySidebars` tolerantly (missing or malformed entries fall back cleanly). */
export function parseSidebarsConfig(raw: unknown): JettySidebarsConfig {
	const r = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
	const left = parseSide(r.left);
	const rightRaw = parseSide(r.right);
	// A plank may be pinned on one side at most: left wins if corrupted config lists it on both.
	const rightPlanks = rightRaw.planks.filter((id) => !left.planks.includes(id));
	const rightActive = rightRaw.active && rightPlanks.includes(rightRaw.active) ? rightRaw.active : (rightPlanks[0] ?? null);
	return { left, right: { ...rightRaw, planks: rightPlanks, active: rightActive } };
}

/** Which side `plankId` is currently pinned to, or null. */
export function pinnedSideOf(cfg: JettySidebarsConfig, plankId: string): SidebarSide | null {
	const id = plankId;
	if (cfg.left.planks.includes(id)) return 'left';
	if (cfg.right.planks.includes(id)) return 'right';
	return null;
}

/** Pin `plankId` to `side` (moving it if pinned on the other side), select it, and expand that side. */
export function pinPlankToSide(cfg: JettySidebarsConfig, plankId: string, side: SidebarSide): JettySidebarsConfig {
	const id = plankId;
	const other: SidebarSide = side === 'left' ? 'right' : 'left';
	const otherPlanks = cfg[other].planks.filter((p) => p !== id);
	const otherActive = cfg[other].active === id ? (otherPlanks[0] ?? null) : cfg[other].active;
	const targetPlanks = cfg[side].planks.includes(id) ? cfg[side].planks : [...cfg[side].planks, id];
	return {
		...cfg,
		[other]: { ...cfg[other], planks: otherPlanks, active: otherActive, collapsed: otherPlanks.length ? cfg[other].collapsed : false },
		[side]: { ...cfg[side], planks: targetPlanks, active: id, collapsed: false },
	};
}

/** Remove `plankId` from whichever sidebar holds it. */
export function unpinPlank(cfg: JettySidebarsConfig, plankId: string): JettySidebarsConfig {
	const id = plankId;
	const drop = (s: PinnedSidebarState): PinnedSidebarState => {
		if (!s.planks.includes(id)) return s;
		const planks = s.planks.filter((p) => p !== id);
		const active = s.active === id ? (planks[0] ?? null) : s.active;
		return { ...s, planks, active, collapsed: planks.length ? s.collapsed : false };
	};
	return { left: drop(cfg.left), right: drop(cfg.right) };
}

/** Reorder a pinned plank within `side` before `beforeId`. */
export function reorderSidebarPlank(cfg: JettySidebarsConfig, side: SidebarSide, plankId: string, beforeId: string): JettySidebarsConfig {
	const id = plankId;
	const target = beforeId;
	const s = cfg[side];
	if (id === target || !s.planks.includes(id) || !s.planks.includes(target)) return cfg;
	const without = s.planks.filter((p) => p !== id);
	const at = without.indexOf(target);
	without.splice(at, 0, id);
	return { ...cfg, [side]: { ...s, planks: without } };
}

/** Select `plankId` on `side` and expand that sidebar. */
export function selectSidebarPlank(cfg: JettySidebarsConfig, side: SidebarSide, plankId: string): JettySidebarsConfig {
	const id = plankId;
	const s = cfg[side];
	if (!s.planks.includes(id)) return cfg;
	return { ...cfg, [side]: { ...s, active: id, collapsed: false } };
}

/** Toggle (or explicitly set) collapsed state for `side`. */
export function toggleSidebarCollapsed(cfg: JettySidebarsConfig, side: SidebarSide, collapsed?: boolean): JettySidebarsConfig {
	const s = cfg[side];
	if (!s.planks.length) return cfg;
	return { ...cfg, [side]: { ...s, collapsed: collapsed ?? !s.collapsed } };
}

/** Set width for `side`, clamped to safe bounds. */
export function setSidebarWidth(cfg: JettySidebarsConfig, side: SidebarSide, width: number): JettySidebarsConfig {
	return { ...cfg, [side]: { ...cfg[side], width: clampSidebarWidth(width, cfg[side].width) } };
}
