import { describe, expect, it } from 'vitest';
import { layoutFiles } from '../src/workspace';

describe('the pane layout, per kind of device', () => {
	it('desktop keeps workspace.json, as before', () => {
		expect(layoutFiles('.ragstone')).toEqual({ save: '.ragstone/workspace.json', read: ['.ragstone/workspace.json'] });
		expect(layoutFiles('.ragstone', 'desktop')).toEqual({ save: '.ragstone/workspace.json', read: ['.ragstone/workspace.json'] });
	});
	it('an iPad and an iPhone keep their own, and start from the desktop one', () => {
		expect(layoutFiles('.ragstone', 'tablet')).toEqual({ save: '.ragstone/workspace.ipad.json', read: ['.ragstone/workspace.ipad.json', '.ragstone/workspace.json'] });
		expect(layoutFiles('.ragstone', 'phone')).toEqual({ save: '.ragstone/workspace.iphone.json', read: ['.ragstone/workspace.iphone.json', '.ragstone/workspace.json'] });
	});
});
