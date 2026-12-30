import { describe, expect, it } from 'vitest';
import { branchesOf } from '../src/renderer/jetty/branches';

/** Drawn as text, a row a line, to read the tree at a glance. */
const draw = (levels: number[]) => branchesOf(levels).map((b, i) => {
	if (!b) return 'o';
	const cells = Array.from({ length: levels[i]! }, (_, l) => (l === b.from ? (b.last ? '└' : '├') : l > b.from ? '─' : b.through.includes(l) ? '│' : ' '));
	return cells.join('') + (b.leaf ? '•' : '┐');
});

describe('branches of a tree', () => {
	it('joins rows to the one they are in, with a corner at the last', () => {
		expect(draw([0, 1, 2, 2, 1, 2, 1])).toEqual(['o', '├┐', '│├•', '│└•', '├┐', '│└•', '└•']);
	});
	it('draws no line past the last row of a group', () => {
		expect(draw([0, 1, 1, 2, 3, 2])).toEqual(['o', '├•', '└┐', ' ├┐', ' │└•', ' └•']);
	});
	it('takes an outline that skips a level back to the heading it is under', () => {
		expect(draw([0, 2, 1, 0, 1])).toEqual(['o', '├─•', '└•', 'o', '└•']);
	});
	it('leaves rows that are in no other alone', () => {
		expect(draw([0, 0])).toEqual(['o', 'o']);
		expect(branchesOf([])).toEqual([]);
	});
});
