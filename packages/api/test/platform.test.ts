import { describe, expect, it } from 'vitest';
import { applyHostPlatform, layoutMode, Platform, pointerMoved } from '../src/util';

const fresh = () => ({ ...Platform, isMacOS: false, isWin: false, isLinux: true });

describe('Platform from the host', () => {
	it('desktop keeps the desktop flags', () => {
		const p = fresh();
		applyHostPlatform({ platform: 'linux' }, p);
		expect(p).toMatchObject({ isDesktop: true, isDesktopApp: true, isMobile: false, isMobileApp: false, isIosApp: false, isPhone: false, isTablet: false, isLinux: true });
	});
	it('an iPad is a tablet, an iOS app, and macOS for its keys', () => {
		const p = fresh();
		applyHostPlatform({ platform: 'ios', formFactor: 'tablet' }, p);
		expect(p).toMatchObject({ isDesktop: false, isDesktopApp: false, isMobile: true, isMobileApp: true, isIosApp: true, isTablet: true, isPhone: false, isMacOS: true, isLinux: false, isWin: false, isSafari: true });
	});
	it('an iPhone is a phone', () => {
		const p = fresh();
		applyHostPlatform({ platform: 'ios', formFactor: 'phone' }, p);
		expect(p).toMatchObject({ isMobile: true, isPhone: true, isTablet: false, isIosApp: true, isMacOS: true });
	});
});

describe('layout mode', () => {
	it('is compact below 700 CSS pixels, whatever the device', () => {
		expect(layoutMode(393)).toBe('compact'); // iPhone
		expect(layoutMode(320)).toBe('compact'); // iPad in Slide Over
		expect(layoutMode(699)).toBe('compact');
		expect(layoutMode(700)).toBe('regular');
		expect(layoutMode(1194)).toBe('regular'); // iPad landscape
	});
});

describe('desktop-only plugins', () => {
	it('are not loaded on iPhone or iPad, and say why', async () => {
		const { cannotRunHere } = await import('../src/app');
		expect(cannotRunHere({ isDesktopOnly: true }, { isMobileApp: true })).toBe('Only for the desktop app');
		expect(cannotRunHere({ isDesktopOnly: true }, { isMobileApp: false })).toBeNull();
		expect(cannotRunHere({ isDesktopOnly: false }, { isMobileApp: true })).toBeNull();
		expect(cannotRunHere({}, { isMobileApp: true })).toBeNull();
	});
});

describe('opt-in built-in plugins', () => {
	const makeManager = async (initialPluginsJson?: string) => {
		const { PluginManager } = await import('../src/app');
		const files = new Map<string, string>();
		if (initialPluginsJson !== undefined) files.set('.reedlight/plugins.json', initialPluginsJson);
		const app = {
			host: {
				plugins: {
					list: async () => [
						{ manifest: { id: 'aglc-citations', name: 'AGLC4', version: '1.0.0' }, source: 'builtin' as const, hasStyles: false },
						{ manifest: { id: 'tasks', name: 'Tasks', version: '1.0.0' }, source: 'builtin' as const, hasStyles: false },
						{ manifest: { id: 'always-on', name: 'Always On', version: '1.0.0', defaultEnabled: true }, source: 'builtin' as const, hasStyles: false },
					],
				},
			},
			vault: {
				configDir: '.reedlight',
				adapter: {
					exists: async (p: string) => files.has(p),
					read: async (p: string) => files.get(p) ?? '',
					write: async (p: string, data: string) => { files.set(p, data); },
				},
			},
		};
		const pm = new PluginManager(app as never);
		const enabled: string[] = [];
		pm.enablePlugin = async (id: string) => { enabled.push(id); pm.enabledPlugins.add(id); return true; };
		return { pm, enabled, files };
	};

	it('leaves built-in plugins off in a new trove unless defaultEnabled is explicitly true', async () => {
		const { pm, enabled, files } = await makeManager();
		await pm.initialize();
		expect(enabled).toEqual(['always-on']);
		expect(JSON.parse(files.get('.reedlight/plugins.json')!)).toEqual(['always-on']);
	});

	it('keeps an existing trove\'s chosen plugins without auto-enabling other built-ins', async () => {
		const { pm, enabled } = await makeManager(JSON.stringify(['aglc-citations']));
		await pm.initialize();
		expect(enabled).toEqual(['aglc-citations']);
	});
});

describe("a trove's own plugins", () => {
	/** A host as the desktop's is: restricted unless turned off, approvals kept by id, and `says` for its dialogs' answers. */
	const makeManager = async (pluginsJson: string, start: { restricted?: boolean; approval?: 'approved' | 'new' | 'changed'; says?: boolean } = {}) => {
		const { PluginManager } = await import('../src/app');
		const files = new Map<string, string>([['.reedlight/plugins.json', pluginsJson]]);
		const state = { restricted: start.restricted ?? false, approval: start.approval ?? 'new', says: start.says ?? true, asked: [] as string[][] };
		const app = {
			host: {
				plugins: {
					list: async () => [
						{ manifest: { id: 'tasks', name: 'Tasks', version: '1.0.0' }, source: 'builtin' as const, hasStyles: false },
						...(state.restricted ? [] : [{ manifest: { id: 'theirs', name: 'Their Plugin', version: '1.0.0' }, source: 'vault' as const, hasStyles: false, approval: state.approval }]),
					],
					restricted: async () => state.restricted,
					setRestricted: async (on: boolean) => { if (!on && !state.says) return false; state.restricted = on; return true; },
					approve: async (ids: string[]) => { state.asked.push(ids); if (!state.says) return []; state.approval = 'approved'; return ids; },
					forget: async () => { state.approval = 'new'; },
				},
			},
			vault: {
				configDir: '.reedlight',
				adapter: {
					exists: async (p: string) => files.has(p),
					read: async (p: string) => files.get(p) ?? '',
					write: async (p: string, data: string) => { files.set(p, data); },
				},
			},
			workspace: { updateOptions: () => {} },
		};
		const pm = new PluginManager(app as never);
		const enabled: string[] = [];
		pm.enablePlugin = async (id: string) => { enabled.push(id); pm.enabledPlugins.add(id); return true; };
		return { pm, enabled, state, saved: () => JSON.parse(files.get('.reedlight/plugins.json')!) as string[] };
	};

	it('are not there in restricted mode, nothing is asked, and the plugins file keeps them for other devices', async () => {
		const { pm, enabled, state, saved } = await makeManager(JSON.stringify(['tasks', 'theirs']), { restricted: true, approval: 'approved' });
		await pm.initialize();
		await pm.approveWaiting();
		expect(pm.restricted).toBe(true);
		expect(enabled).toEqual(['tasks']);
		expect(pm.source('theirs')).toBeNull();
		expect(state.asked).toEqual([]);
		await pm.disablePluginAndSave('tasks');
		expect(saved()).toEqual(['theirs']);
	});

	it('wait to be approved once restricted mode is turned off, which can be refused', async () => {
		const { pm, enabled, state } = await makeManager(JSON.stringify(['theirs']), { restricted: true, says: false });
		await pm.initialize();
		expect(await pm.setRestricted(false)).toBe(false);
		expect(pm.restricted).toBe(true);
		state.says = true;
		expect(await pm.setRestricted(false)).toBe(true);
		expect(pm.restricted).toBe(false);
		expect(pm.waiting).toEqual(['theirs']);
		expect(enabled).toEqual([]);
	});

	it('run without asking once approved, but not when new or changed since', async () => {
		const approved = await makeManager(JSON.stringify(['theirs']), { approval: 'approved' });
		await approved.pm.initialize();
		expect(approved.enabled).toEqual(['theirs']);
		for (const approval of ['new', 'changed'] as const) {
			const { pm, enabled, state } = await makeManager(JSON.stringify(['tasks', 'theirs']), { approval });
			await pm.initialize();
			expect(enabled).toEqual(['tasks']);
			expect(pm.waiting).toEqual(['theirs']);
			await pm.approveWaiting();
			expect(state.asked).toEqual([['theirs']]);
			expect(enabled).toEqual(['tasks', 'theirs']);
			expect(pm.waiting).toEqual([]);
		}
	});

	it('stay off, and on in the plugins file, when the answer is no', async () => {
		const { pm, enabled, saved } = await makeManager(JSON.stringify(['theirs']), { says: false });
		await pm.initialize();
		await pm.approveWaiting();
		expect(await pm.enablePluginAndSave('theirs')).toBe(false);
		expect(enabled).toEqual([]);
		expect(pm.waiting).toEqual(['theirs']);
		expect(saved()).toEqual(['theirs']);
	});

	it('ask when turned on in Settings, and again after being turned off', async () => {
		const { pm, enabled, state } = await makeManager('[]');
		await pm.initialize();
		expect(await pm.enablePluginAndSave('theirs')).toBe(true);
		expect(pm.approval('theirs')).toBe('approved');
		await pm.disablePluginAndSave('theirs');
		expect(pm.approval('theirs')).toBe('new');
		await pm.enablePluginAndSave('theirs');
		expect(state.asked).toHaveLength(2);
		expect(enabled).toEqual(['theirs', 'theirs']);
	});
});

describe('pointerMoved', () => {
	const at = (x: number, y: number) => ({ screenX: x, screenY: y }) as MouseEvent;
	it('is false for a mousemove at the spot the mouse already was (a list scrolling under it)', () => {
		expect(pointerMoved(at(10, 20))).toBe(true);
		expect(pointerMoved(at(10, 20))).toBe(false);
		expect(pointerMoved(at(10, 20))).toBe(false);
		expect(pointerMoved(at(11, 20))).toBe(true);
		expect(pointerMoved(at(11, 21))).toBe(true);
	});
});
