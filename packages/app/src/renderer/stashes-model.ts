/**
 * Which folders the Stashes plank lists: stashes and the topics inside them. Kept by path in `.reedlight/stashes.json`
 * ({ "Torts": "stash", "Torts/Negligence": "topic" }); the folders themselves are untouched. Pure functions
 * here (paths only), tested on their own; the store that loads and saves them is stashes-store.ts.
 */

export type StashKind = 'stash' | 'topic';
export type StashTagMap = Record<string, StashKind>;

/** Parse the file's JSON: unknown kinds and bad entries are dropped. */
export function parseStashTags(json: string): StashTagMap {
	const out: StashTagMap = {};
	try {
		const data: unknown = JSON.parse(json);
		if (data && typeof data === 'object' && !Array.isArray(data)) {
			for (const [path, kind] of Object.entries(data as Record<string, unknown>)) {
				if (typeof path === 'string' && path && (kind === 'stash' || kind === 'topic')) out[path] = kind;
			}
		}
	} catch { /* an unreadable file means no tags */ }
	return out;
}

/** The nearest tagged folder above `path` (not `path` itself), or null. */
export function taggedParent(tags: StashTagMap, path: string): string | null {
	const parts = path.split('/');
	for (let i = parts.length - 1; i > 0; i--) {
		const p = parts.slice(0, i).join('/');
		if (tags[p]) return p;
	}
	return null;
}

/** Tagged folders shown at the top of Stashes: those with no tagged folder above them. */
export function stashRoots(tags: StashTagMap): string[] {
	return Object.keys(tags).filter((p) => taggedParent(tags, p) === null);
}

/** Tagged folders shown directly under `path`: those whose nearest tagged folder above is `path`. */
export function stashChildren(tags: StashTagMap, path: string): string[] {
	return Object.keys(tags).filter((p) => p.startsWith(`${path}/`) && taggedParent(tags, p) === path);
}

/** After `from` was renamed or moved to `to`: tags on it and on folders inside it follow. */
export function renameStashTags(tags: StashTagMap, from: string, to: string): StashTagMap {
	const out: StashTagMap = {};
	for (const [p, k] of Object.entries(tags)) {
		if (p === from) out[to] = k;
		else if (p.startsWith(`${from}/`)) out[`${to}${p.slice(from.length)}`] = k;
		else out[p] = k;
	}
	return out;
}

/** After `path` was deleted: its tag and those of folders inside it go. */
export function deleteStashTags(tags: StashTagMap, path: string): StashTagMap {
	const out: StashTagMap = {};
	for (const [p, k] of Object.entries(tags)) if (p !== path && !p.startsWith(`${path}/`)) out[p] = k;
	return out;
}

/**
 * What tagging an existing trove's folders would give, the way Stashes showed them before tags: each top folder a
 * stash, each folder directly inside one a topic. `folders` are every folder's path; `skip` are folders that are
 * not stashes (attachments, the archive, hidden ones).
 */
export function suggestedStashTags(folders: string[], skip: (path: string) => boolean): StashTagMap {
	const out: StashTagMap = {};
	for (const p of folders) {
		if (skip(p) || p.split('/').some((part) => part.startsWith('.'))) continue;
		const depth = p.split('/').length;
		if (depth === 1) out[p] = 'stash';
		else if (depth === 2 && !skip(p.split('/')[0]!)) out[p] = 'topic';
	}
	return out;
}
