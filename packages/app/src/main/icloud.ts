/**
 * The iPhone and iPad app's own iCloud folder ("iCloud Drive › Ragstone"), as it syncs to a Mac: troves made on
 * the iPhone or iPad are found there and listed with the recent ones, and a new trove is offered there first.
 * macOS keeps the folder in sync; Ragstone only reads and writes files in it. Not on other systems.
 */
import { readdirSync, statSync, existsSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

/**
 * The folder the iOS app's container syncs to on a Mac (its Documents), or null when there is none. By the account's own
 * home folder: in the Mac App Store copy `homedir()` is the sandbox's.
 */
export function cloudTrovesFolder(platform = process.platform, home = os.userInfo().homedir): string | null {
	if (platform !== 'darwin') return null;
	const folder = path.join(home, 'Library', 'Mobile Documents', 'iCloud~io~github~blursedperf~ragstone', 'Documents');
	return existsSync(folder) ? folder : null;
}

/** The troves in that folder: its folders, not hidden ones, by name. */
export function cloudTroves(folder: string | null): { path: string; name: string }[] {
	if (!folder) return [];
	try {
		return readdirSync(folder)
			.filter((n) => !n.startsWith('.'))
			.map((n) => ({ path: path.join(folder, n), name: n }))
			.filter((h) => { try { return statSync(h.path).isDirectory(); } catch { return false; } })
			.sort((a, b) => a.name.localeCompare(b.name));
	} catch {
		return [];
	}
}
