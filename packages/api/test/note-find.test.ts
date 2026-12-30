import { describe, expect, it } from 'vitest';
import { matchesIn } from '../src/note-find';

describe('finding words in a note', () => {
	it('finds every place, whatever the capitals', () => {
		expect(matchesIn('Duty, duty and DUTY', 'duty')).toEqual([{ from: 0, to: 4 }, { from: 6, to: 10 }, { from: 15, to: 19 }]);
	});
	it('takes the words as written, not as a pattern', () => {
		expect(matchesIn('s 5(1) and s 51', '5(1)')).toEqual([{ from: 2, to: 6 }]);
		expect(matchesIn('a.b axb [x] {y} a/b \\\\ -', 'a.b')).toHaveLength(1);
		for (const q of ['[x]', '{y}', 'a/b', '\\\\', '-']) expect(matchesIn('[x] {y} a/b \\\\ -', q)).toHaveLength(1);
	});
	it('starts where it is told, and finds nothing for nothing', () => {
		expect(matchesIn('one one', 'one', 1)).toEqual([{ from: 4, to: 7 }]);
		expect(matchesIn('one', '')).toEqual([]);
	});
});
