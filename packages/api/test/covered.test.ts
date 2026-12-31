import { describe, expect, it } from 'vitest';
import { coveredBy } from '../src/covered';

describe('coveredBy', () => {
	it('answers as walking the ranges does: any order, overlapping, touching, nested or empty', () => {
		const ranges: [number, number][] = [[20, 30], [2, 5], [25, 40], [5, 7], [50, 90], [60, 61], [95, 95]];
		const covered = coveredBy(ranges);
		for (let at = -1; at < 100; at++) expect(covered(at), String(at)).toBe(ranges.some(([a, b]) => at >= a && at < b));
	});
	it('covers nothing without ranges', () => { expect(coveredBy([])(0)).toBe(false); });
});
