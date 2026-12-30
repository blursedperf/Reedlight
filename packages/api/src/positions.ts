/**
 * Where you were in each recording and PDF, so it opens there again: a recording's time and speed, a PDF's page
 * and zoom; and whether a note's properties were folded. Kept for the trove in `.ragstone/positions.json`, newest
 * first, at most MAX_KEPT files; it follows a file renamed or moved, and forgets one deleted. Opening a link to a time or page still goes there.
 */
import type { App } from './app';
import type { PropertiesFold } from './properties-fold';

export interface Position {
	/** Seconds into a recording. */
	time?: number;
	/** A recording's playback speed. */
	speed?: number;
	/** A PDF's page (1-based). */
	page?: number;
	/** A PDF's zoom: a scale, or 'fit' to the width. */
	scale?: number | 'fit';
	/** How the user left a note's properties table (startingFold). */
	properties?: PropertiesFold;
	/** When it was last changed (ms since 1970), for keeping the newest. */
	at?: number;
}

export const MAX_KEPT = 1000;
const SAVE_AFTER = 1000;

/** A stored position, kept only if it says something useful. */
function clean(v: unknown): Position | null {
	if (!v || typeof v !== 'object') return null;
	const r = v as Record<string, unknown>;
	const out: Position = {};
	if (typeof r.time === 'number' && Number.isFinite(r.time) && r.time >= 0) out.time = r.time;
	if (typeof r.speed === 'number' && r.speed >= 0.25 && r.speed <= 4) out.speed = r.speed;
	if (typeof r.page === 'number' && Number.isInteger(r.page) && r.page >= 1) out.page = r.page;
	if (r.scale === 'fit' || (typeof r.scale === 'number' && r.scale > 0 && r.scale <= 10)) out.scale = r.scale as number | 'fit';
	if (r.properties === 'closed' || r.properties === 'part' || r.properties === 'open') out.properties = r.properties;
	if (typeof r.at === 'number') out.at = r.at;
	return Object.keys(out).some((k) => k !== 'at') ? out : null;
}

/** The newest `max` positions of `data`. */
export function trimPositions(data: Record<string, Position>, max = MAX_KEPT): Record<string, Position> {
	const entries = Object.entries(data);
	if (entries.length <= max) return data;
	entries.sort((a, b) => (b[1].at ?? 0) - (a[1].at ?? 0));
	return Object.fromEntries(entries.slice(0, max));
}

/**
 * Where a recording should start when opened without a time: where it was left, unless that was in the first few
 * seconds or by the end (then from the start).
 */
export function resumeTime(saved: number | undefined, duration: number): number {
	if (!saved || saved < 5) return 0;
	if (Number.isFinite(duration) && duration > 0 && saved > duration - 10) return 0;
	return saved;
}

export class Positions {
	private data: Record<string, Position> = {};
	private loading: Promise<void> | null = null;
	private timer: ReturnType<typeof setTimeout> | null = null;
	/** Changed since last written. */
	private dirty = false;

	constructor(private app: App) {}

	private get path(): string { return `${this.app.vault.configDir}/positions.json`; }

	/** Read the trove's file (once). Until it is read, nothing is remembered. */
	load(): Promise<void> {
		this.loading ??= (async () => {
			try {
				if (!(await this.app.vault.adapter.exists(this.path))) return;
				const raw = JSON.parse(await this.app.vault.adapter.read(this.path)) as Record<string, unknown>;
				for (const [k, v] of Object.entries(raw ?? {})) {
					const p = clean(v);
					if (p && typeof k === 'string' && k) this.data[k] = p;
				}
			} catch {
				// A damaged file: start afresh (it is rewritten at the next change).
			}
		})();
		return this.loading;
	}

	get(path: string): Position | undefined { return this.data[path]; }

	set(path: string, p: Position): void {
		const next = clean({ ...this.data[path], ...p, at: Date.now() });
		if (!next) return;
		this.data[path] = next;
		this.saveSoon();
	}

	/** A file renamed or moved keeps its place; a deleted one is forgotten. */
	rename(from: string, to: string): void {
		const p = this.data[from];
		if (!p) return;
		delete this.data[from];
		this.data[to] = p;
		this.saveSoon();
	}

	remove(path: string): void {
		if (!(path in this.data)) return;
		delete this.data[path];
		this.saveSoon();
	}

	private saveSoon(): void {
		this.dirty = true;
		if (this.timer) clearTimeout(this.timer);
		this.timer = setTimeout(() => { this.timer = null; void this.save(); }, SAVE_AFTER);
	}

	/** Write now, if anything changed (when the trove closes). */
	async save(): Promise<void> {
		if (this.timer) { clearTimeout(this.timer); this.timer = null; }
		if (!this.dirty) return;
		this.dirty = false;
		this.data = trimPositions(this.data);
		try {
			await this.app.vault.adapter.write(this.path, JSON.stringify(this.data));
		} catch {
			// Not saved: it is only where you were, and the next change tries again.
		}
	}
}
