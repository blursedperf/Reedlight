import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, chosenSettings, readSettings } from '../src/app';

describe('settings files', () => {
	it('save only what was chosen', () => {
		const saved = chosenSettings({ ...DEFAULT_CONFIG, fontSize: 18 });
		expect(saved).toEqual({ settingsFormat: 2, fontSize: 18 });
	});
	it('give old files the new defaults for what was never chosen', () => {
		const c = readSettings({ fontSize: 16, jettyHeight: 0.35, theme: 'dark' });
		expect(c.fontSize).toBe(DEFAULT_CONFIG.fontSize);
		expect(c.jettyHeight).toBe(DEFAULT_CONFIG.jettyHeight);
		expect(c.theme).toBe('dark');
	});
	it('give old files holding the half-height default the new one', () => {
		expect(readSettings({ jettyHeight: 0.5 }).jettyHeight).toBe(0.7);
	});
	it('keep other values in old files, and every value in new ones', () => {
		expect(readSettings({ fontSize: 18 }).fontSize).toBe(18);
		expect(readSettings({ settingsFormat: 2, fontSize: 16 }).fontSize).toBe(16);
	});
	it('leave out the title bar, a setting of the device (kept in the app, not the trove), so it is not saved back', () => {
		const c = readSettings({ settingsFormat: 2, windowFrame: 'native', fontSize: 18 } as never);
		expect(c).not.toHaveProperty('windowFrame');
		expect(chosenSettings(c)).toEqual({ settingsFormat: 2, fontSize: 18 });
		expect(DEFAULT_CONFIG).not.toHaveProperty('windowFrame');
	});
});
