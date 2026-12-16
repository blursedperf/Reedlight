import { describe, expect, it } from 'vitest';
import { USER_DATA_NAME } from '../src/main/user-data';
import { displayLocation, shortPath } from '../src/renderer/troves';

describe('the rename from Fen to Reedlight', () => {
	it('keeps the settings in a folder named for the app', () => {
		expect(USER_DATA_NAME).toBe('Reedlight');
	});

	it('shows the app\'s folders on iPhone and iPad by the new name, and nothing else changes', () => {
		expect(displayLocation('iCloud Drive/Fen/Torts')).toBe('iCloud Drive/Reedlight/Torts');
		expect(displayLocation('iCloud Drive/Fen')).toBe('iCloud Drive/Reedlight');
		expect(displayLocation('On My iPhone/Fen/Reedlight example')).toBe('On My iPhone/Reedlight/Reedlight example');
		expect(displayLocation('On My iPad/Fen/Notes')).toBe('On My iPad/Reedlight/Notes');
		expect(displayLocation('iCloud Drive/Fenland/Notes')).toBe('iCloud Drive/Fenland/Notes');
		expect(displayLocation('iCloud Drive/Law/Fen')).toBe('iCloud Drive/Law/Fen');
		expect(displayLocation('/Users/me/Fen/Notes')).toBe('/Users/me/Fen/Notes');
		expect(shortPath('/Users/me/Fen/Notes', '/Users/me')).toBe('~/Fen/Notes');
		expect(shortPath('iCloud Drive/Fen/Torts', null)).toBe('iCloud Drive/Reedlight/Torts');
	});
});
