/**
 * Soft nudge for cloud-synced troves (especially iCloud for Windows):
 *
 * 1. On Windows, writes a timestamp to `.reedlight/windows-sync-nudge.txt` in the trove. A real local
 *    write wakes Windows' Cloud Filter driver (`cldflt.sys`), which often prompts `iCloudDrive.exe` to run
 *    a CloudKit sync round-trip for that folder. Because only Windows writes this file, macOS and iOS never
 *    edit it (no conflict copies), and `.reedlight/` is hidden from the note tree and search.
 * 2. Walks the trove and touch-reads the first byte of text/config files (`.md`, `.json`, etc., never
 *    gigabyte media recordings) so Windows' Cloud Filter driver hydrates any cloud-only placeholders and
 *    populates unexpanded subfolders.
 *
 * Pure `node:fs` (no child processes or network calls), kept free of Electron so it can be tested with Node.
 */
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';

/** File name of the Windows sync-nudge marker inside `.reedlight/`. */
export const WINDOWS_NUDGE_NAME = 'windows-sync-nudge.txt';

/** Hidden file written only on Windows to nudge iCloud Drive's Cloud Filter sync engine. */
export const WINDOWS_NUDGE_FILE = path.join('.reedlight', WINDOWS_NUDGE_NAME);

/** Extensions touch-read during a refresh to hydrate cloud placeholders without downloading large media. */
const HYDRATE_EXTS = new Set(['.md', '.markdown', '.txt', '.json', '.css', '.canvas', '.csv']);

/** How many files to touch-read in parallel during hydration. */
const HYDRATE_CONCURRENCY = 8;

export interface NudgeResult {
	ok: boolean;
	/** True when the Windows sync-nudge marker file was written. */
	nudged: boolean;
	/** Number of text/config files successfully touch-read. */
	filesChecked: number;
	/** Number of files that failed to read (for example, offline placeholders). */
	failed: number;
}

export interface NudgeOptions {
	platform?: NodeJS.Platform;
	now?: Date;
}

function shouldHydrate(name: string): boolean {
	return HYDRATE_EXTS.has(path.extname(name).toLowerCase());
}

/** Collect every text/config file to touch-read under `dir` (recursing into `.reedlight`, skipping other dotfiles and symlinks). */
async function collectHydrateTargets(root: string, dir: string, out: string[]): Promise<void> {
	let entries;
	try {
		entries = await fsp.readdir(dir, { withFileTypes: true });
	} catch {
		return;
	}
	for (const e of entries) {
		if (e.isSymbolicLink()) continue;
		const isConfigDir = dir === root && e.name === '.reedlight';
		if (e.name.startsWith('.') && !isConfigDir) continue;
		if (e.name === WINDOWS_NUDGE_NAME) continue;
		const abs = path.join(dir, e.name);
		if (e.isDirectory()) {
			await collectHydrateTargets(root, abs, out);
		} else if (e.isFile() && shouldHydrate(e.name)) {
			out.push(abs);
		} else if (!e.isFile() && !e.isDirectory()) {
			// Some Windows cloud placeholders report unknown Dirent types; fall back to stat.
			try {
				const st = await fsp.stat(abs);
				if (st.isDirectory()) await collectHydrateTargets(root, abs, out);
				else if (st.isFile() && shouldHydrate(e.name)) out.push(abs);
			} catch { /* skip unreadable entries */ }
		}
	}
}

/** Read a single byte from `abs` so Windows' Cloud Filter driver hydrates a cloud-only placeholder. */
async function touchRead(abs: string): Promise<boolean> {
	let fh: fsp.FileHandle | null = null;
	try {
		fh = await fsp.open(abs, 'r');
		const buf = Buffer.allocUnsafe(1);
		await fh.read(buf, 0, 1, 0);
		return true;
	} catch {
		return false;
	} finally {
		await fh?.close().catch(() => undefined);
	}
}

/**
 * Nudge Windows cloud sync for the trove at `root` and hydrate text/config placeholders.
 * Never throws on missing folders or individual unreadable files; reports counts in the result.
 */
export async function nudgeTrove(root: string, options: NudgeOptions = {}): Promise<NudgeResult> {
	const platform = options.platform ?? process.platform;
	const now = options.now ?? new Date();
	try {
		const st = await fsp.stat(root);
		if (!st.isDirectory()) return { ok: false, nudged: false, filesChecked: 0, failed: 0 };
	} catch {
		return { ok: false, nudged: false, filesChecked: 0, failed: 0 };
	}

	let nudged = false;
	if (platform === 'win32') {
		try {
			const marker = path.join(root, WINDOWS_NUDGE_FILE);
			await fsp.mkdir(path.dirname(marker), { recursive: true });
			// Direct in-place write (not temp+rename) so iCloud for Windows sees one clean modification without temp-file churn.
			await fsp.writeFile(marker, `${now.toISOString()}\n`, 'utf8');
			nudged = true;
		} catch {
			nudged = false;
		}
	}

	const targets: string[] = [];
	await collectHydrateTargets(root, root, targets);

	let filesChecked = 0;
	let failed = 0;
	let cursor = 0;
	const worker = async () => {
		while (cursor < targets.length) {
			const abs = targets[cursor++]!;
			if (await touchRead(abs)) filesChecked++;
			else failed++;
		}
	};
	const workers = Array.from({ length: Math.min(HYDRATE_CONCURRENCY, targets.length) }, () => worker());
	await Promise.all(workers);

	return { ok: true, nudged, filesChecked, failed };
}
