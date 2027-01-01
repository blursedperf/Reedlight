/** Pure settings and pagination helpers for embedded databases (zero DOM dependencies). */

export interface DatabaseSettings {
	/** Rows shown at first in an embedded database (0: all). */
	embedDefaultRows: number;
	/** Extra rows revealed each time Show more is pressed (0: all remaining). */
	embedShowMoreStep: number;
}

export const DEFAULT_SETTINGS: DatabaseSettings = {
	embedDefaultRows: 10,
	embedShowMoreStep: 10,
};

export const EMBED_DEFAULT_OPTIONS = [5, 10, 15, 20, 25, 50, 0] as const;
export const EMBED_STEP_OPTIONS = [5, 10, 20, 25, 50, 0] as const;

export function cleanCount(value: unknown, fallback: number): number {
	const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
	return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

/** Read saved Database settings, falling back to safe defaults for missing or invalid values. */
export function readSettings(raw: unknown): DatabaseSettings {
	if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
	const obj = raw as Record<string, unknown>;
	return {
		embedDefaultRows: cleanCount(obj.embedDefaultRows, DEFAULT_SETTINGS.embedDefaultRows),
		embedShowMoreStep: cleanCount(obj.embedShowMoreStep, DEFAULT_SETTINGS.embedShowMoreStep),
	};
}

export interface EmbedPage {
	/** Maximum rows to draw now. */
	limit: number;
	/** Rows still hidden after `limit`. */
	remaining: number;
	/** True when expanded beyond the default quantity and collapsible back to it. */
	canCollapse: boolean;
}

/** How many rows an embedded database draws now, how many remain, and whether Show fewer applies. */
export function embedPage(settings: DatabaseSettings, expanded: number | null, totalRows: number, maxRows: number): EmbedPage {
	const cap = Math.min(totalRows, maxRows);
	const def = settings.embedDefaultRows > 0 ? settings.embedDefaultRows : cap;
	const target = expanded !== null ? Math.min(expanded, cap) : Math.min(def, cap);
	const limit = Math.max(0, target);
	const remaining = Math.max(0, cap - limit);
	const canCollapse = settings.embedDefaultRows > 0 && expanded !== null && limit > settings.embedDefaultRows && cap > settings.embedDefaultRows;
	return { limit, remaining, canCollapse };
}

/** Next visible row count after pressing Show more with `step` (0: show all remaining). */
export function nextEmbedShown(currentShown: number, step: number, totalRows: number, maxRows: number): number {
	const cap = Math.min(totalRows, maxRows);
	if (step <= 0) return cap;
	return Math.min(cap, currentShown + step);
}
