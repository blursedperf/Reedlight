import { describe, expect, it } from 'vitest';
import { layoutFiles } from '../src/workspace';

describe('the pane layout, per kind of device', () => {
	it('desktop keeps workspace.json, as before', () => {
		expect(layoutFiles('.reedlight')).toEqual({ save: '.reedlight/workspace.json', read: ['.reedlight/workspace.json'] });
		expect(layoutFiles('.reedlight', 'desktop')).toEqual({ save: '.reedlight/workspace.json', read: ['.reedlight/workspace.json'] });
	});
	it('an iPad and an iPhone keep their own, and start from the desktop one', () => {
		expect(layoutFiles('.reedlight', 'tablet')).toEqual({ save: '.reedlight/workspace.ipad.json', read: ['.reedlight/workspace.ipad.json', '.reedlight/workspace.json'] });
		expect(layoutFiles('.reedlight', 'phone')).toEqual({ save: '.reedlight/workspace.iphone.json', read: ['.reedlight/workspace.iphone.json', '.reedlight/workspace.json'] });
	});
});
