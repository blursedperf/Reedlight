/** The day's timeline: how long a block is, and where concurrent blocks sit side by side. */
import type { TimeBlock } from './parser';

export interface PositionedBlock {
	block: TimeBlock;
	col: number;
	cols: number;
}

/** Format a block duration in minutes cleanly ("30m", "1h", "1h 30m"). */
export function formatDuration(minutes: number): string {
	const m = Math.max(0, Math.round(minutes));
	const h = Math.floor(m / 60);
	const rem = m % 60;
	if (h === 0) return `${rem}m`;
	if (rem === 0) return `${h}h`;
	return `${h}h ${rem}m`;
}

/** Assign non-overlapping columns to concurrent time blocks for clean side-by-side timeline layout. */
export function layoutBlocks(blocks: TimeBlock[]): PositionedBlock[] {
	const sorted = [...blocks].sort((a, b) => a.startMin - b.startMin || (b.endMin - b.startMin) - (a.endMin - a.startMin));
	const placed: PositionedBlock[] = [];
	let cluster: PositionedBlock[] = [];
	let clusterEnd = -1;
	const colEnds: number[] = [];

	const flush = () => {
		const totalCols = Math.max(1, colEnds.length);
		for (const item of cluster) item.cols = totalCols;
		cluster = [];
		colEnds.length = 0;
		clusterEnd = -1;
	};

	for (const block of sorted) {
		if (cluster.length > 0 && block.startMin >= clusterEnd) flush();
		let col = colEnds.findIndex((end) => end <= block.startMin);
		if (col === -1) {
			col = colEnds.length;
			colEnds.push(block.endMin);
		} else {
			colEnds[col] = block.endMin;
		}
		clusterEnd = Math.max(clusterEnd, block.endMin);
		const item: PositionedBlock = { block, col, cols: 1 };
		cluster.push(item);
		placed.push(item);
	}
	if (cluster.length > 0) flush();
	return placed;
}
