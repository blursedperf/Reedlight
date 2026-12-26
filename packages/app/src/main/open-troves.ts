/**
 * Which troves are open: each has a window of its own, and storage of its own (an Electron session) that no other
 * trove's page can read.
 *
 * Kept free of Electron so it can be tested with plain Node.
 */
import { createHash } from 'node:crypto';

/** The name of a trove's session. `real` is its folder with links followed; `keep` is whether what it stores is kept. */
export function partitionOf(real: string | null, keep: boolean): string {
	const name = real === null ? 'welcome' : `trove-${createHash('sha256').update(real).digest('hex').slice(0, 32)}`;
	return keep && real !== null ? `persist:${name}` : name;
}

/**
 * The troves to open at the start: the one asked for, or those open when Reedlight last quit, or the last one opened.
 * The settings are as the file has them, so anything.
 */
export function trovesAtStart(config: { open?: unknown; last?: unknown }, asked?: string): string[] {
	if (asked) return [asked];
	const open = Array.isArray(config.open) ? config.open.filter((p): p is string => typeof p === 'string' && p !== '') : [];
	if (open.length) return [...new Set(open)];
	return typeof config.last === 'string' && config.last ? [config.last] : [];
}
