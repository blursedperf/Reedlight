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
		if (initialPluginsJson !== undefined) files.set('.fen/plugins.json', initialPluginsJson);
		const app = {
			host: {
				plugins: {
					list: async () => [
						{ manifest: { id: 'aglc-citations', name: 'AGLC4', version: '1.0.0' }, source: 'builtin' as const, hasStyles: false },
						{ manifest: { id: 'task-docket', name: 'Task Docket', version: '1.0.0' }, source: 'builtin' as const, hasStyles: false },
						{ manifest: { id: 'always-on', name: 'Always On', version: '1.0.0', defaultEnabled: true }, source: 'builtin' as const, hasStyles: false },
					],
				},
			},
			vault: {
				configDir: '.fen',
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
		expect(JSON.parse(files.get('.fen/plugins.json')!)).toEqual(['always-on']);
	});

	it('keeps an existing trove\'s chosen plugins without auto-enabling other built-ins', async () => {
		const { pm, enabled } = await makeManager(JSON.stringify(['aglc-citations']));
		await pm.initialize();
		expect(enabled).toEqual(['aglc-citations']);
	});
});

describe("a trove's own plugins", () => {
	const makeManager = async (pluginsJson: string, trustedTroves?: unknown) => {
		const { PluginManager } = await import('../src/app');
		const files = new Map<string, string>([['.fen/plugins.json', pluginsJson]]);
		const config: Record<string, unknown> = trustedTroves === undefined ? {} : { trustedTroves };
		const app = {
			host: {
				vault: { path: '/Users/me/Troves/Shared', name: 'Shared' },
				app: {
					getConfig: async () => ({ ...config }),
					setConfig: async () => { throw new Error('the trusted list is not the page\'s to write'); },
					setTroveTrusted: async (on: boolean) => {
						const list = (Array.isArray(config.trustedTroves) ? config.trustedTroves : []).filter((p) => p !== '/Users/me/Troves/Shared');
						config.trustedTroves = on ? [...list, '/Users/me/Troves/Shared'] : list;
					},
				},
				plugins: {
					list: async () => [
						{ manifest: { id: 'task-docket', name: 'Task Docket', version: '1.0.0' }, source: 'builtin' as const, hasStyles: false },
						{ manifest: { id: 'theirs', name: 'Their Plugin', version: '1.0.0' }, source: 'vault' as const, hasStyles: false },
					],
				},
			},
			vault: {
				configDir: '.fen',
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
		return { pm, enabled, files, config };
	};

	it('do not run in a trove not trusted on this device; built-in plugins still do, and the plugins file keeps them', async () => {
		const { pm, enabled, files, config } = await makeManager(JSON.stringify(['task-docket', 'theirs']));
		await pm.initialize();
		expect(enabled).toEqual(['task-docket']);
		expect(pm.waitingForTrust).toEqual(['theirs']);
		await pm.disablePluginAndSave('task-docket');
		expect(JSON.parse(files.get('.fen/plugins.json')!)).toEqual(['theirs']);
		expect(config.trustedTroves).toBeUndefined();
	});

	it('run once the trove is trusted, and from then on (trust is kept in the app, by the trove\'s path)', async () => {
		const first = await makeManager(JSON.stringify(['theirs']));
		await first.pm.initialize();
		await first.pm.trustAndEnableWaiting();
		expect(first.enabled).toEqual(['theirs']);
		expect(first.pm.waitingForTrust).toEqual([]);
		expect(first.config.trustedTroves).toEqual(['/Users/me/Troves/Shared']);
		const again = await makeManager(JSON.stringify(['theirs']), first.config.trustedTroves);
		await again.pm.initialize();
		expect(again.enabled).toEqual(['theirs']);
		const other = await makeManager(JSON.stringify(['theirs']), ['/Users/me/Troves/Other', 7]);
		await other.pm.initialize();
		expect(other.enabled).toEqual([]);
	});

	it('stop running, and wait to be asked again, when the trove is no longer trusted', async () => {
		const { pm, files, config } = await makeManager(JSON.stringify(['task-docket', 'theirs']), ['/Users/me/Troves/Shared']);
		await pm.initialize();
		expect([...pm.enabledPlugins]).toEqual(['task-docket', 'theirs']);
		await pm.distrustTrove();
		expect([...pm.enabledPlugins]).toEqual(['task-docket']);
		expect(pm.waitingForTrust).toEqual(['theirs']);
		expect(config.trustedTroves).toEqual([]);
		expect(JSON.parse(files.get('.fen/plugins.json')!)).toEqual(['task-docket', 'theirs']);
	});

	it('turning one on in Settings trusts the trove', async () => {
		const { pm, enabled, config } = await makeManager(JSON.stringify(['theirs']));
		await pm.initialize();
		await pm.enablePluginAndSave('theirs');
		expect(enabled).toEqual(['theirs']);
		expect(pm.waitingForTrust).toEqual([]);
		expect(config.trustedTroves).toEqual(['/Users/me/Troves/Shared']);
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
