import { describe, expect, it } from 'vitest';
import { shortPath } from '../src/renderer/troves';

describe('shortPath', () => {
	it('writes a place in the home folder from ~, and any other place as it is', () => {
		expect(shortPath('/Users/me/Law/Notes', '/Users/me')).toBe('~/Law/Notes');
		expect(shortPath('/Users/me', '/Users/me')).toBe('~');
		expect(shortPath('C:\\Users\\me\\Law', 'C:\\Users\\me')).toBe('~\\Law');
		expect(shortPath('/Users/meg/Law', '/Users/me')).toBe('/Users/meg/Law');
		expect(shortPath('iCloud Drive/Reedlight/Torts', null)).toBe('iCloud Drive/Reedlight/Torts');
	});
});
