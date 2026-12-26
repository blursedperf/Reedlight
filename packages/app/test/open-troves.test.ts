import { describe, expect, it } from 'vitest';
import { partitionOf, trovesAtStart } from '../src/main/open-troves';
import { troveOf } from '../src/main/senders';

describe('open troves', () => {
	it('have a session each, which does not give the folder away', () => {
		const a = partitionOf('/Users/me/Law', true);
		expect(a).toMatch(/^persist:trove-[0-9a-f]{32}$/);
		expect(partitionOf('/Users/me/Law', true)).toBe(a);
		expect(partitionOf('/Users/me/Law 2', true)).not.toBe(a);
	});

	it('keep nothing in a test run, or for the welcome window', () => {
		expect(partitionOf('/t', false)).not.toContain('persist:');
		expect(partitionOf(null, true)).toBe('welcome');
	});

	it('at the start are those open at the last quit, else the last one, else none', () => {
		expect(trovesAtStart({ open: ['/a', '/b', '/a'], last: '/c' })).toEqual(['/a', '/b']);
		expect(trovesAtStart({ open: [], last: '/c' })).toEqual(['/c']);
		expect(trovesAtStart({ last: '/c' })).toEqual(['/c']);
		expect(trovesAtStart({ last: null })).toEqual([]);
		expect(trovesAtStart({ open: ['/a'] }, '/asked')).toEqual(['/asked']);
		expect(trovesAtStart({ open: [1, null, '', '/a'], last: 3 })).toEqual(['/a']);
		expect(trovesAtStart({ open: 'x', last: {} })).toEqual([]);
	});

	it('are told apart by the window that asks', () => {
		const a = { win: { webContents: { id: 1 } } };
		const b = { win: { webContents: { id: 2 } } };
		const closed = { win: null };
		expect(troveOf(b.win.webContents, [a, closed, b])).toBe(b);
		expect(troveOf({ id: 1 }, [a, closed, b])).toBeNull();
		expect(troveOf(undefined, [a, closed, b])).toBeNull();
	});
});
