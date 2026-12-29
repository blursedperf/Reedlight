import { describe, expect, it } from 'vitest';
import { OLD_AFTER_DAYS, ageInDays, oldVersionText } from '../src/renderer/app-age';

const built = '2026-12-29T03:00:00Z';
const after = (days: number) => new Date(Date.parse(built) + days * 24 * 60 * 60 * 1000);

describe('an old copy of Reedlight', () => {
	it('counts whole days since it was made', () => {
		expect(ageInDays(built, after(0))).toBe(0);
		expect(ageInDays(built, after(1.9))).toBe(1);
	});
	it('says nothing until it is old', () => {
		expect(oldVersionText('2.13.2', built, after(OLD_AFTER_DAYS - 0.1))).toBeNull();
		expect(oldVersionText('2.13.2', built, after(OLD_AFTER_DAYS))).toContain('Reedlight 2.13.2 is 45 days old');
	});
	it('says nothing when the clock is wrong or the date is missing', () => {
		expect(oldVersionText('2.13.2', built, after(-1))).toBeNull();
		expect(oldVersionText('2.13.2', '', after(400))).toBeNull();
	});
});
