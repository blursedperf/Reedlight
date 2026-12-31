/**
 * Whether a place in a note is inside any of `ranges` (each from its start up to, not including, its end; in any
 * order, overlapping or not). For asking about many places: the ranges are put in order once, not walked each time.
 */
export function coveredBy(ranges: readonly (readonly [number, number])[]): (at: number) => boolean {
	const starts: number[] = [];
	const ends: number[] = [];
	for (const [from, to] of [...ranges].sort((a, b) => a[0] - b[0])) {
		if (to <= from) continue;
		const last = ends.length - 1;
		if (last >= 0 && from <= ends[last]!) ends[last] = Math.max(ends[last]!, to);
		else { starts.push(from); ends.push(to); }
	}
	return (at) => {
		let low = 0;
		let high = starts.length;
		while (low < high) {
			const mid = (low + high) >> 1;
			if (starts[mid]! <= at) low = mid + 1; else high = mid;
		}
		return low > 0 && at < ends[low - 1]!;
	};
}
