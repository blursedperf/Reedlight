/**
 * Which attachments go with notes that move into or out of a locked folder (or that a folder is locked around).
 * Pure, so it can be tested on its own. See docs/jetty/locking.md, "Attachments go with their notes".
 */

export interface MovedNote {
	/** Where it is before the move, and after it. */
	from: string;
	to: string;
	/** The locked folder it was in, and the one it will be in; null for none. */
	was: string | null;
	now: string | null;
}

export interface Companion {
	path: string;
	/** The note it goes with, and the locked folder it goes to (null: out of one). */
	note: string;
	now: string | null;
}

export interface Trove {
	/** Each note's links: the files they lead to. */
	links: Record<string, Record<string, number>>;
	isAttachment(path: string): boolean;
	/** The locked folder a file is in. */
	lockedFolder(path: string): string | null;
	isEncrypted(path: string): boolean;
}

/**
 * An attachment goes into the locked folder when only notes in it (once they are there) use it, and comes out when
 * no note left in it does. `shared` are those left where they are, readable, because a readable note uses them too.
 */
export function companions(notes: MovedNote[], trove: Trove): { move: Companion[]; shared: string[] } {
	const moved = new Map(notes.map((n) => [n.from, n]));
	const users = new Map<string, string[]>();
	for (const [note, links] of Object.entries(trove.links)) {
		for (const to of Object.keys(links)) users.set(to, [...(users.get(to) ?? []), note]);
	}
	const folderAfter = (note: string) => { const m = moved.get(note); return m ? m.now : trove.lockedFolder(note); };
	const move = new Map<string, Companion>();
	const shared = new Set<string>();
	for (const n of notes) {
		if (n.was === n.now) continue;
		for (const path of Object.keys(trove.links[n.from] ?? {})) {
			if (!trove.isAttachment(path) || move.has(path)) continue;
			const at = trove.lockedFolder(path);
			const by = users.get(path) ?? [];
			// In a locked folder that has nothing to do with this move: it stays.
			if (at === n.now || (at !== null && at !== n.was)) continue;
			if (n.now === null ? by.some((u) => folderAfter(u) === at) : by.some((u) => folderAfter(u) !== n.now)) {
				if (!trove.isEncrypted(path) && by.some((u) => folderAfter(u) === null && !trove.isEncrypted(u))) shared.add(path);
				continue;
			}
			move.set(path, { path, note: n.to, now: n.now });
		}
	}
	return { move: [...move.values()], shared: [...shared] };
}
