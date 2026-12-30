/**
 * The lines of a tree in a plank (Files, Recent, an outline, a property's values): each row hangs off the one it is in
 * by a branch, as a file manager draws it. A branch ends in a dot at a row with nothing in it, and turns a corner at the
 * last row of its group. Rows give only their level; a plank's trees are drawn once it is.
 */

/** How one row is joined to the tree. */
export interface Branch {
	/** The level of the row it is in, where its branch starts. */
	from: number;
	/** The last row in that row: the line down stops here. */
	last: boolean;
	/** Nothing is in it. */
	leaf: boolean;
	/** Levels whose line passes this row, on the way to a later one. */
	through: number[];
}

/** The branches of rows at these levels, in the order they are shown; null for a row that is in no other. */
export function branchesOf(levels: number[]): (Branch | null)[] {
	const parent: number[] = [];
	const lastIn = new Map<number, number>();
	const open: number[] = [];
	levels.forEach((level, i) => {
		while (open.length && levels[open[open.length - 1]!]! >= level) open.pop();
		const p = open[open.length - 1] ?? -1;
		parent.push(p);
		if (p >= 0) lastIn.set(p, i);
		open.push(i);
	});
	return levels.map((_, i) => {
		const p = parent[i]!;
		if (p < 0) return null;
		const through: number[] = [];
		for (let at = p; parent[at]! >= 0; at = parent[at]!) if (lastIn.get(parent[at]!) !== at) through.push(levels[parent[at]!]!);
		return { from: levels[p]!, last: lastIn.get(p) === i, leaf: !lastIn.has(i), through };
	});
}

/** Draw the branches of every tree in `plank`. */
export function drawBranches(plank: HTMLElement): void {
	const rows = Array.from(plank.querySelectorAll<HTMLElement>('.jetty-item:not(.jetty-chip)'));
	const branches = branchesOf(rows.map((r) => Number(r.dataset.level ?? 0)));
	rows.forEach((row, i) => {
		row.querySelector(':scope > .jetty-branches')?.remove();
		const b = branches[i];
		if (!b) return;
		const box = createSpan({ cls: 'jetty-branches', attr: { 'aria-hidden': 'true' } });
		for (const level of b.through) box.createSpan({ cls: 'jetty-branch' }).style.setProperty('--at', String(level));
		// A folder has no dot, even with nothing in it or while it is closed.
		const dot = b.leaf && !row.hasClass('jetty-folder');
		const own = box.createSpan({ cls: `jetty-branch is-own${b.last ? ' is-last' : ''}${dot ? ' is-leaf' : ''}` });
		own.style.setProperty('--at', String(b.from));
		own.style.setProperty('--span', String(Number(row.dataset.level) - b.from));
		row.prepend(box);
	});
}
