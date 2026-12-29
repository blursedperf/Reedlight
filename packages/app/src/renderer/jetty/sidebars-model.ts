/**
 * Pure state helpers for Jetty docking (top tray vs. collapsible left/right sidebar) and slabs
 * dragged out and pinned as collapsible left/right sidebars. Kept free of DOM so it is unit-tested.
 */

export type JettyDock = 'top' | 'left' | 'right';
export type SidebarSide = 'left' | 'right';

export interface PinnedSidebarState {
	/** Canonical slab ids pinned to this side, in tab order. */
	slabs: string[];
	/** Currently shown slab id on this side, or null when empty. */
	active: string | null;
	/** Collapsed to a slim icon rail when true (only shown while `slabs` is non-empty). */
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
	return { slabs: [], active: null, collapsed: false, width };
}

export function emptySidebarsConfig(): JettySidebarsConfig {
	return { left: emptySideState(), right: emptySideState() };
}

function parseSide(raw: unknown): PinnedSidebarState {
	const r = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
	const slabs: string[] = [];
	if (Array.isArray(r.slabs)) {
		for (const x of r.slabs) {
			if (typeof x !== 'string' || !x) continue;
			const id = x;
			if (!slabs.includes(id)) slabs.push(id);
		}
	}
	const rawActive = typeof r.active === 'string' && r.active ? r.active : null;
	const active = rawActive && slabs.includes(rawActive) ? rawActive : (slabs[0] ?? null);
	return {
		slabs,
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
	// A slab may be pinned on one side at most: left wins if corrupted config lists it on both.
	const rightSlabs = rightRaw.slabs.filter((id) => !left.slabs.includes(id));
	const rightActive = rightRaw.active && rightSlabs.includes(rightRaw.active) ? rightRaw.active : (rightSlabs[0] ?? null);
	return { left, right: { ...rightRaw, slabs: rightSlabs, active: rightActive } };
}

/** Which side `slabId` is currently pinned to, or null. */
export function pinnedSideOf(cfg: JettySidebarsConfig, slabId: string): SidebarSide | null {
	const id = slabId;
	if (cfg.left.slabs.includes(id)) return 'left';
	if (cfg.right.slabs.includes(id)) return 'right';
	return null;
}

/** Pin `slabId` to `side` (moving it if pinned on the other side), select it, and expand that side. */
export function pinSlabToSide(cfg: JettySidebarsConfig, slabId: string, side: SidebarSide): JettySidebarsConfig {
	const id = slabId;
	const other: SidebarSide = side === 'left' ? 'right' : 'left';
	const otherSlabs = cfg[other].slabs.filter((p) => p !== id);
	const otherActive = cfg[other].active === id ? (otherSlabs[0] ?? null) : cfg[other].active;
	const targetSlabs = cfg[side].slabs.includes(id) ? cfg[side].slabs : [...cfg[side].slabs, id];
	return {
		...cfg,
		[other]: { ...cfg[other], slabs: otherSlabs, active: otherActive, collapsed: otherSlabs.length ? cfg[other].collapsed : false },
		[side]: { ...cfg[side], slabs: targetSlabs, active: id, collapsed: false },
	};
}

/** Remove `slabId` from whichever sidebar holds it. */
export function unpinSlab(cfg: JettySidebarsConfig, slabId: string): JettySidebarsConfig {
	const id = slabId;
	const drop = (s: PinnedSidebarState): PinnedSidebarState => {
		if (!s.slabs.includes(id)) return s;
		const slabs = s.slabs.filter((p) => p !== id);
		const active = s.active === id ? (slabs[0] ?? null) : s.active;
		return { ...s, slabs, active, collapsed: slabs.length ? s.collapsed : false };
	};
	return { left: drop(cfg.left), right: drop(cfg.right) };
}

/** Reorder a pinned slab within `side` before `beforeId`. */
export function reorderSidebarSlab(cfg: JettySidebarsConfig, side: SidebarSide, slabId: string, beforeId: string): JettySidebarsConfig {
	const id = slabId;
	const target = beforeId;
	const s = cfg[side];
	if (id === target || !s.slabs.includes(id) || !s.slabs.includes(target)) return cfg;
	const without = s.slabs.filter((p) => p !== id);
	const at = without.indexOf(target);
	without.splice(at, 0, id);
	return { ...cfg, [side]: { ...s, slabs: without } };
}

/** Select `slabId` on `side` and expand that sidebar. */
export function selectSidebarSlab(cfg: JettySidebarsConfig, side: SidebarSide, slabId: string): JettySidebarsConfig {
	const id = slabId;
	const s = cfg[side];
	if (!s.slabs.includes(id)) return cfg;
	return { ...cfg, [side]: { ...s, active: id, collapsed: false } };
}

/** Toggle (or explicitly set) collapsed state for `side`. */
export function toggleSidebarCollapsed(cfg: JettySidebarsConfig, side: SidebarSide, collapsed?: boolean): JettySidebarsConfig {
	const s = cfg[side];
	if (!s.slabs.length) return cfg;
	return { ...cfg, [side]: { ...s, collapsed: collapsed ?? !s.collapsed } };
}

/** Set width for `side`, clamped to safe bounds. */
export function setSidebarWidth(cfg: JettySidebarsConfig, side: SidebarSide, width: number): JettySidebarsConfig {
	return { ...cfg, [side]: { ...cfg[side], width: clampSidebarWidth(width, cfg[side].width) } };
}
