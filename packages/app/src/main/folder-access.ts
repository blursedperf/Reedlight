/**
 * The Mac App Store copy runs in Apple's sandbox: it may open only the folders the person picks, and only until it quits.
 * macOS gives a "bookmark" for each folder picked, which opens it again next time. They are kept in the app-wide
 * settings (`folderAccess`), by folder, for as long as a trove in the recent list needs them. Other copies need none.
 *
 * Kept free of Electron so it can be tested with plain Node.
 */
import * as path from 'node:path';

/** Bookmarks by folder, as the settings file has them, so anything; only what is usable is returned. */
export function savedAccess(value: unknown): Record<string, string> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
	return Object.fromEntries(Object.entries(value).filter((e): e is [string, string] => path.isAbsolute(e[0]) && typeof e[1] === 'string' && e[1] !== ''));
}

/** `saved` with the bookmark of a folder just picked. */
export function withAccess(saved: unknown, folder: string, bookmark: string): Record<string, string> {
	return { ...savedAccess(saved), [path.resolve(folder)]: bookmark };
}

/** `saved` without the folders that no trove in `troves` is, or is in. */
export function neededAccess(saved: unknown, troves: string[]): Record<string, string> {
	const kept = troves.map((t) => path.resolve(t));
	return Object.fromEntries(Object.entries(savedAccess(saved)).filter(([folder]) => kept.some((t) => t === folder || t.startsWith(folder.endsWith(path.sep) ? folder : folder + path.sep))));
}

/** Open every saved folder again with `start`, until the app quits. Returns those macOS no longer gives. */
export function startAccess(saved: unknown, start: (bookmark: string) => unknown): string[] {
	const refused: string[] = [];
	for (const [folder, bookmark] of Object.entries(savedAccess(saved))) {
		try { start(bookmark); } catch { refused.push(folder); }
	}
	return refused;
}
