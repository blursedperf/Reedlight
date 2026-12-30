import { describe, expect, it } from 'vitest';
import { hiddenProperties, startingFold } from '../src/properties-fold';

const first3 = { from: 3, shown: 3 };
const heading = { from: 3, shown: 0 };
const never = { from: 0, shown: 3 };

describe('hiddenProperties', () => {
	it('leaves out what is past the first few, never one alone', () => {
		expect([0, 2, 3, 4, 5, 8].map((n) => hiddenProperties(n, first3))).toEqual([0, 0, 0, 0, 2, 5]);
	});
	it('waits for the number to fold from, and leaves none out with never or the heading alone', () => {
		expect(hiddenProperties(5, { from: 6, shown: 3 })).toBe(0);
		expect(hiddenProperties(8, never)).toBe(0);
		expect(hiddenProperties(8, heading)).toBe(0);
	});
});

describe('startingFold', () => {
	it('goes by the settings', () => {
		expect([0, 3, 4, 5].map((n) => startingFold(n, first3))).toEqual(['open', 'open', 'open', 'part']);
		expect([0, 2, 3, 9].map((n) => startingFold(n, heading))).toEqual(['open', 'open', 'closed', 'closed']);
		expect(startingFold(9, never)).toBe('open');
	});
	it('goes by how the note was left, when that is remembered', () => {
		expect(startingFold(9, first3, 'open')).toBe('open');
		expect(startingFold(1, never, 'closed')).toBe('closed');
		// Left in part: as the settings now say.
		expect(startingFold(9, first3, 'part')).toBe('part');
		expect(startingFold(9, never, 'part')).toBe('open');
		expect(startingFold(9, heading, 'part')).toBe('closed');
	});
});
