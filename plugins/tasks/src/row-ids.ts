/** Which task is which after its note changed: a task has no id of its own, only its place and its text. */
export interface Known { id: string; path: string; line: number; raw: string }

/**
 * An id for each of `next`: the one it had in `known`, or a new one. A task is the same if its line is unchanged where it
 * was; else if the same line is elsewhere in its note (lines came or went above it); else if it is the task on that line
 * (its text changed).
 */
export function matchIds(known: Known[], next: { path: string; line: number; raw: string }[], newId: () => string): string[] {
	const byPath = new Map<string, Known[]>();
	for (const k of known) { const list = byPath.get(k.path); if (list) list.push(k); else byPath.set(k.path, [k]); }
	const ids: (string | undefined)[] = next.map(() => undefined);
	const tests: ((k: Known, t: { line: number; raw: string }) => boolean)[] = [
		(k, t) => k.line === t.line && k.raw === t.raw,
		(k, t) => k.raw === t.raw,
		(k, t) => k.line === t.line,
	];
	for (const same of tests) {
		next.forEach((t, i) => {
			if (ids[i] !== undefined) return;
			const left = byPath.get(t.path);
			const at = left?.findIndex((k) => same(k, t)) ?? -1;
			if (at !== -1) ids[i] = left!.splice(at, 1)[0].id;
		});
	}
	return ids.map((id) => id ?? newId());
}
