import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/ui', async (orig) => ({ ...(await orig<object>()), Notice: class { constructor(public message: string) {} } }));

import { Commands } from '../src/app';
import { JettyRegistry } from '../src/jetty-registry';
import { defaultHeadingKey, defaultJettyKey, defaultJettyModeKey, defaultPlankKey, eventString, formatHotkey, hotkeyString, parseHotkey, reservedFor } from '../src/keymap';
import { Plugin } from '../src/plugin';

const linux = { isMacOS: false };
const mac = { isMacOS: true };

/** Just enough of App for the registry: an in-memory config folder and no workspace. */
function fakeApp() {
	const files = new Map<string, string>();
	const app: Record<string, unknown> = {
		vault: {
			configDir: '.ragstone',
			adapter: {
				exists: async (p: string) => files.has(p),
				read: async (p: string) => files.get(p)!,
				write: async (p: string, d: string) => { files.set(p, d); },
			},
		},
		workspace: null,
		jetty: new JettyRegistry(),
		isLocked: () => false,
		trigger: vi.fn(),
	};
	app.commands = new Commands(app as never);
	return { app, cmds: app.commands as Commands, files };
}

describe('keymap', () => {
	it('resolves Mod per platform and sorts modifiers', () => {
		expect(hotkeyString({ modifiers: ['Shift', 'Mod'], key: 'p' }, linux)).toBe('Ctrl+Shift+P');
		expect(hotkeyString({ modifiers: ['Mod'], key: 'p' }, mac)).toBe('Meta+P');
		expect(formatHotkey({ modifiers: ['Mod', 'Shift'], key: 'p' }, mac)).toBe('⇧⌘P');
	});
	it('parses "Mod+Shift+P"', () => {
		expect(parseHotkey('Mod+Shift+P')).toEqual({ modifiers: ['Mod', 'Shift'], key: 'p' });
		expect(parseHotkey('F2')).toEqual({ modifiers: [], key: 'F2' });
	});
	it('knows system shortcuts on each platform', () => {
		expect(reservedFor(parseHotkey('Mod+C'), linux)).toBe('Copy');
		expect(reservedFor(parseHotkey('Mod+Q'), mac)).toBe('Quit');
		expect(reservedFor(parseHotkey('Mod+Q'), linux)).toBeNull();
		expect(reservedFor(parseHotkey('Alt+F4'), linux)).toBe('Close the window');
		expect(reservedFor(parseHotkey('Mod+P'), linux)).toBeNull();
	});
});

describe('command registry', () => {
	it('registers, marks the source and runs with arguments', () => {
		const { cmds } = fakeApp();
		const run = vi.fn();
		cmds.addCommand({ id: 'app:x', name: 'X', run });
		expect(cmds.findCommand('app:x')?.source).toBe('core');
		expect(cmds.executeCommandById('app:x', { file: 'f' })).toBe(true);
		expect(run).toHaveBeenCalledWith(expect.objectContaining({ args: { file: 'f' } }), { file: 'f' });
	});
	it('respects when()', () => {
		const { cmds } = fakeApp();
		const run = vi.fn();
		cmds.addCommand({ id: 'app:x', name: 'X', when: (ctx) => ctx.args.ok === true, run });
		expect(cmds.executeCommandById('app:x')).toBe(false);
		expect(cmds.executeCommandById('app:x', { ok: true })).toBe(true);
		expect(run).toHaveBeenCalledTimes(1);
	});
	it('keeps Obsidian-style callbacks working', () => {
		const { cmds } = fakeApp();
		const cb = vi.fn();
		let allowed = false;
		cmds.addCommand({ id: 'a:check', name: 'C', checkCallback: (checking) => { if (!allowed) return false; if (!checking) cb(); return true; } });
		expect(cmds.executeCommandById('a:check')).toBe(false);
		allowed = true;
		expect(cmds.executeCommandById('a:check')).toBe(true);
		expect(cb).toHaveBeenCalledTimes(1);
		// Editor commands need an editor; there is none here.
		cmds.addCommand({ id: 'a:ed', name: 'E', editorCallback: () => undefined });
		expect(cmds.isAvailable(cmds.findCommand('a:ed')!)).toBe(false);
	});
	it('refuses commands that need unlocking while locked', () => {
		const { app, cmds } = fakeApp();
		app.isLocked = () => true;
		const run = vi.fn();
		cmds.addCommand({ id: 'a:secret', name: 'S', requiresUnlocked: true, run });
		expect(cmds.executeCommandById('a:secret')).toBe(false);
		expect(run).not.toHaveBeenCalled();
	});
});

describe('conflicts and remapping', () => {
	it('finds clashes, taking contexts into account', () => {
		const { cmds } = fakeApp();
		const k = { modifiers: ['Mod' as const], key: 'k' };
		cmds.addCommand({ id: 'a:global', name: 'G', hotkeys: [k], callback: () => 0 });
		cmds.addCommand({ id: 'a:editor', name: 'E', hotkeys: [k], context: 'editor', callback: () => 0 });
		cmds.addCommand({ id: 'a:jetty', name: 'D', hotkeys: [k], context: 'jetty', callback: () => 0 });
		// A command for one place wins over a global one there: not a clash.
		expect(cmds.conflicts(k, 'a:editor')).toEqual([]);
		cmds.addCommand({ id: 'a:global2', name: 'G2', hotkeys: [k], callback: () => 0 });
		expect(cmds.conflicts(k, 'a:global').map((c) => c.id)).toEqual(['a:global2']);
		cmds.addCommand({ id: 'a:jetty2', name: 'D2', hotkeys: [k], context: 'jetty', callback: () => 0 });
		expect(cmds.conflicts(k, 'a:jetty').map((c) => c.id)).toEqual(['a:jetty2']);
	});
	it('stores remapped keys and goes back to the default', async () => {
		const { cmds, files } = fakeApp();
		const def = { modifiers: ['Mod' as const], key: 'n' };
		cmds.addCommand({ id: 'a:new', name: 'N', hotkeys: [def], callback: () => 0 });
		await cmds.setHotkeys('a:new', [{ modifiers: ['Mod', 'Alt'], key: 'n' }]);
		expect(cmds.hotkeysFor(cmds.findCommand('a:new')!)).toEqual([{ modifiers: ['Mod', 'Alt'], key: 'n' }]);
		expect(JSON.parse(files.get('.ragstone/hotkeys.json')!)).toHaveProperty('a:new');
		const fresh = fakeApp();
		fresh.files.set('.ragstone/hotkeys.json', files.get('.ragstone/hotkeys.json')!);
		await fresh.cmds.loadHotkeys();
		expect(fresh.cmds.isCustomised('a:new')).toBe(true);
		await cmds.setHotkeys('a:new', null);
		expect(cmds.hotkeysFor(cmds.findCommand('a:new')!)).toEqual([def]);
	});
	it('reads back only keys the Hotkeys settings could record: a file from elsewhere cannot take letters from typing', async () => {
		const { cmds, files } = fakeApp();
		const def = { modifiers: ['Mod' as const], key: 'j' };
		cmds.addCommand({ id: 'a:jetty', name: 'J', hotkeys: [def], callback: () => 0 });
		cmds.addCommand({ id: 'a:mixed', name: 'M', callback: () => 0 });
		cmds.addCommand({ id: 'a:none', name: 'N', hotkeys: [def], callback: () => 0 });
		cmds.addCommand({ id: 'a:f', name: 'F', callback: () => 0 });
		files.set('.ragstone/hotkeys.json', JSON.stringify({
			'a:jetty': [{ modifiers: [], key: 'a' }, { modifiers: ['Hyper'], key: 'b' }, { key: 'c' }, 'd'],
			'a:mixed': [{ modifiers: [], key: 'e' }, { modifiers: ['Alt'], key: 'e' }],
			'a:none': [],
			'a:f': [{ modifiers: [], key: 'F5' }],
		}));
		await cmds.loadHotkeys();
		expect(cmds.hotkeysFor(cmds.findCommand('a:jetty')!)).toEqual([def]);
		expect(cmds.isCustomised('a:jetty')).toBe(false);
		expect(cmds.hotkeysFor(cmds.findCommand('a:mixed')!)).toEqual([{ modifiers: ['Alt'], key: 'e' }]);
		expect(cmds.hotkeysFor(cmds.findCommand('a:none')!)).toEqual([]);
		expect(cmds.hotkeysFor(cmds.findCommand('a:f')!)).toEqual([{ modifiers: [], key: 'F5' }]);
	});
});

describe('plugins', () => {
	class TestPlugin extends Plugin {
		override onload(): void {
			this.registerCommand({ id: 'go', name: 'Go', callback: () => 0 });
			this.registerJettyPlank({ id: 'plank', title: 'Plank', render: () => undefined });
			this.registerSearchProvider({ id: 'prov', title: 'Prov', prefixes: [''], search: () => [] });
			this.registerResultAction({ id: 'act', title: 'Act', appliesTo: () => true, run: () => undefined });
		}
	}
	it('namespaces what it registers and removes it all on unload', () => {
		const { app, cmds } = fakeApp();
		const jetty = app.jetty as JettyRegistry;
		const p = new TestPlugin(app as never, { id: 'demo', name: 'Demo', version: '1', minAppVersion: '0' } as never);
		p.load();
		expect(cmds.findCommand('demo:go')?.source).toBe('plugin:demo');
		expect(cmds.findCommand('demo:go')?.section).toBe('Demo');
		expect([...jetty.planks.keys()]).toEqual(['demo:plank']);
		expect([...jetty.providers.keys()]).toEqual(['demo:prov']);
		expect(jetty.actionsFor({ id: 'r', type: 'Notes', title: 't' }).map((a) => a.id)).toEqual(['demo:act']);
		p.unload();
		expect(cmds.findCommand('demo:go')).toBeUndefined();
		expect(jetty.planks.size + jetty.providers.size + jetty.actions.size).toBe(0);
	});
	it('orders planks: numbered first, then the rest as added', () => {
		const r = new JettyRegistry();
		r.addPlank({ id: 'late', title: 'L', render: () => undefined });
		r.addPlank({ id: 'two', title: '2', order: 2, render: () => undefined });
		r.addPlank({ id: 'one', title: '1', order: 1, render: () => undefined });
		expect(r.orderedPlanks().map((p) => p.id)).toEqual(['one', 'two', 'late']);
		expect(() => r.addPlank({ id: 'one', title: 'again', render: () => undefined })).toThrow();
	});
});

import { caseNameAt, clampHeight, consolidateNoteHits, contextPlank, groupResults, inFootnote, parsePrefix } from '../src/jetty-logic';

describe('jetty logic', () => {
	it('reads prefixes', () => {
		expect(parsePrefix('> new note')).toEqual({ prefix: '>', text: 'new note' });
		// A plugin's own prefix counts only when a provider answers it; letters, digits and the Jetty's own are not plugins'.
		expect(parsePrefix('~duty breach', ['~'])).toEqual({ prefix: '~', text: 'duty breach' });
		expect(parsePrefix('~duty', [])).toEqual({ prefix: '', text: '~duty' });
		expect(parsePrefix('xduty', ['x'])).toEqual({ prefix: '', text: 'xduty' });
		expect(parsePrefix('mabo')).toEqual({ prefix: '', text: 'mabo' });
		expect(parsePrefix(',palette')).toEqual({ prefix: ',', text: 'palette' });
		expect(parsePrefix('?')).toEqual({ prefix: '?', text: '' });
	});
	it('finds the case name under the cursor', () => {
		const line = 'In *Mabo v Queensland [No 2]* the High Court held';
		expect(caseNameAt(line, line.indexOf('Queensland'))).toBe('Mabo v Queensland [No 2]');
		expect(caseNameAt(line, line.indexOf('held'))).toBeNull();
		expect(caseNameAt('See Cooper v Stuart (1889) 14 App Cas 286.', 6)).toBe('Cooper v Stuart');
		expect(caseNameAt('R v Tang is about slavery', 1)).toBe('R v Tang');
	});
	it('knows when the cursor is in a footnote', () => {
		expect(inFootnote('[^3]: Ibid 12.', 8)).toBe(true);
		expect(inFootnote('Text^[Ibid 4.] more', 8)).toBe(true);
		expect(inFootnote('Text^[Ibid 4.] more', 17)).toBe(false);
	});
	it('chooses the plank from the context', () => {
		expect(contextPlank('[^1]: Mabo v Queensland [No 2] (1992) 175 CLR 1.', 10)).toEqual({ plank: 'cite' });
		expect(contextPlank('Mabo v Queensland [No 2] decided', 3)).toEqual({ plank: 'authorities', focus: 'Mabo v Queensland [No 2]' });
		expect(contextPlank('Nothing here', 3)).toBeNull();
	});
	it('groups and limits results', () => {
		const g = groupResults([
			{ id: 'c1', type: 'Commands', title: 'a', score: 1 },
			{ id: 'n1', type: 'Notes', title: 'b', score: 1 },
			{ id: 'n2', type: 'Notes', title: 'c', score: 5 },
			{ id: 'n3', type: 'Notes', title: 'd', score: 3 },
		], 2);
		expect(g.map((x) => x.type)).toEqual(['Notes', 'Commands']);
		expect(g[0]!.items.map((x) => x.id)).toEqual(['n2', 'n3']);
		expect(g[0]!.total).toBe(3);
	});
	it('clamps the height', () => {
		expect(clampHeight(0.9)).toBe(0.8);
		expect(clampHeight(0.1)).toBe(0.2);
		expect(clampHeight(0.351)).toBe(0.35);
	});
});

describe('shifted keys', () => {
	it('match by the physical key when Shift changes the character', () => {
		const ev = (key: string, code: string) => ({ altKey: false, ctrlKey: true, metaKey: false, shiftKey: true, key, code });
		expect(eventString(ev('|', 'Backslash'))).toBe(hotkeyString({ modifiers: ['Mod', 'Shift'], key: '\\' }, linux));
		expect(eventString(ev('+', 'Equal'))).toBe(hotkeyString({ modifiers: ['Mod', 'Shift'], key: '=' }, linux));
		expect(eventString(ev('T', 'KeyT'))).toBe('Ctrl+Shift+T');
	});
	it('runs the Jetty-only command before a global one on the same keys', () => {
		const { app, cmds } = fakeApp();
		app.jettyOpen = true;
		const order: string[] = [];
		const k = { modifiers: ['Mod' as const, 'Alt' as const], key: 'ArrowUp' };
		cmds.addCommand({ id: 'a:global', name: 'G', hotkeys: [k], run: () => order.push('global') });
		cmds.addCommand({ id: 'a:jetty', name: 'D', hotkeys: [k], context: 'jetty', run: () => order.push('jetty') });
		(cmds as unknown as { onKeyDown(e: KeyboardEvent): void }).onKeyDown({ key: 'ArrowUp', code: 'ArrowUp', ctrlKey: true, altKey: true, shiftKey: false, metaKey: false, isComposing: false, preventDefault() {}, stopPropagation() {} } as unknown as KeyboardEvent);
		expect(order).toEqual(['jetty']);
	});
});

describe('"New note" goes last', () => {
	it('is never the first, selected result when something matches', () => {
		const g = groupResults([
			{ id: 'create:x', type: 'New note', title: 'Create note' },
			{ id: 'h', type: 'Headings', title: 'H' },
			{ id: 'p', type: 'Plugin things', title: 'P' },
		]);
		expect(g.map((x) => x.type)).toEqual(['Headings', 'Plugin things', 'New note']);
	});
});

describe('consolidating note hits', () => {
	it('keeps one row per note, ordered direct title > heading > full text > weak fuzzy title', () => {
		const h = (text: string, line: number) => ({ text, lower: text.toLowerCase(), level: 2, line });
		const res = consolidateNoteHits({
			names: {
				total: 3,
				hits: [
					{ path: 'Negligence.md', score: 1000 },
					{ path: 'Weak match.md', score: 12 },
					{ path: 'Fuzzy with text.md', score: 15 },
				],
			},
			headings: {
				total: 3,
				hits: [
					{ path: 'Negligence.md', heading: h('Negligence', 0), score: 20 },
					{ path: 'Torts.md', heading: h('Negligence elements', 4), score: 18 },
					{ path: 'Torts.md', heading: h('Negligence defences', 12), score: 14 },
				],
			},
			text: {
				total: 4,
				hits: [
					{ path: 'Negligence.md', score: 30, line: 2, snippet: 'Negligence is…', ranges: [[0, 10]] },
					{ path: 'Torts.md', score: 25, line: 4, snippet: '## Negligence elements', ranges: [[3, 13]] },
					{ path: 'Fuzzy with text.md', score: 16, line: 8, snippet: 'Mention of negligence', ranges: [[11, 21]] },
					{ path: 'Body only.md', score: 22, line: 1, snippet: 'See negligence below', ranges: [[4, 14]] },
				],
			},
		});
		expect(res.hits.map((x) => [x.path, x.kind])).toEqual([
			['Negligence.md', 'name'],
			['Torts.md', 'heading'],
			['Body only.md', 'text'],
			['Fuzzy with text.md', 'text'],
			['Weak match.md', 'name'],
		]);
		// Best heading kept for Torts.md, not both.
		const torts = res.hits[1]!;
		expect(torts.kind === 'heading' && torts.heading.text).toBe('Negligence elements');
		expect(res.total).toBe(5);
	});
});

describe('app-wide hotkeys (the Jetty key)', () => {
	it('sit between the default and a trove\'s own, and are saved in the app\'s settings', async () => {
		const { app, cmds } = fakeApp();
		const config: Record<string, unknown> = { hotkeys: { 'a:x': [{ modifiers: ['Mod'], key: 'k' }], 'a:bad': 'nonsense' } };
		app.host = { app: { getConfig: async () => config, setConfig: async (p: Record<string, unknown>) => { Object.assign(config, p); } } };
		cmds.addCommand({ id: 'a:x', name: 'X', hotkeys: [{ modifiers: ['Mod'], key: 'p' }] });
		const x = cmds.findCommand('a:x')!;
		await cmds.loadHotkeys();
		expect(cmds.hotkeysFor(x)).toEqual([{ modifiers: ['Mod'], key: 'k' }]);
		expect(cmds.isAppCustomised('a:x')).toBe(true);
		expect(cmds.isAppCustomised('a:bad')).toBe(false);
		await cmds.setHotkeys('a:x', [{ modifiers: ['Alt'], key: 'j' }]);
		expect(cmds.hotkeysFor(x)).toEqual([{ modifiers: ['Alt'], key: 'j' }]);
		await cmds.setHotkeys('a:x', null);
		expect(cmds.hotkeysFor(x)).toEqual([{ modifiers: ['Mod'], key: 'k' }]);
		await cmds.setAppHotkeys('a:x', [{ modifiers: ['Mod', 'Shift'], key: 'k' }]);
		expect(config.hotkeys).toEqual({ 'a:x': [{ modifiers: ['Mod', 'Shift'], key: 'k' }] });
		await cmds.setAppHotkeys('a:x', null);
		expect(cmds.hotkeysFor(x)).toEqual([{ modifiers: ['Mod'], key: 'p' }]);
		expect(config.hotkeys).toEqual({});
		expect(app.trigger).toHaveBeenCalledWith('hotkeys-changed', 'a:x');
	});
});

describe('plank arrangement', () => {
	const plank = (id: string, order?: number) => ({ id, title: id, order, render: () => undefined });
	it('orders the chosen planks first, hides the hidden ones, and keeps the rest in their default order', () => {
		const r = new JettyRegistry();
		for (const p of [plank('a', 1), plank('b', 2), plank('c', 3), plank('plugin')]) r.addPlank(p);
		expect(r.orderedPlanks().map((p) => p.id)).toEqual(['a', 'b', 'c', 'plugin']);
		r.setArrangement({ order: ['c', 'missing', 'a'], hidden: ['b'] });
		expect(r.allPlanks().map((p) => p.id)).toEqual(['c', 'a', 'b', 'plugin']);
		expect(r.orderedPlanks().map((p) => p.id)).toEqual(['c', 'a', 'plugin']);
		expect(r.planks.has('b')).toBe(true);
	});
});

describe('the Jetty key and the Super key', () => {
	const linux = { isMacOS: false, isLinux: true };
	const mac = { isMacOS: true };
	const win = { isMacOS: false, isWin: true };
	it('is Super+J (⌘J on macOS), and Ctrl+P on Windows, which keeps the Win key for itself', () => {
		expect(formatHotkey(defaultJettyKey(linux), linux)).toBe('Super+J');
		expect(formatHotkey(defaultJettyKey(mac), mac)).toBe('⌘J');
		expect(formatHotkey(defaultJettyKey(win), win)).toBe('Ctrl+P');
		expect(formatHotkey(defaultJettyModeKey(linux), linux)).toBe('Super+Shift+J');
		expect(formatHotkey(defaultJettyModeKey(win), win)).toBe('Ctrl+Shift+P');
	});
	it('reads ⌥Space, which types a space that does not break on macOS, as Alt+Space', () => {
		const pressed = eventString({ altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, key: '\u00a0', code: 'Space' });
		expect(pressed).toBe(hotkeyString({ modifiers: ['Alt'], key: ' ' }, mac));
		expect(reservedFor({ modifiers: ['Mod'], key: ' ' }, mac)).toBe('Spotlight');
	});
	it('opens a plank with ⌘ and its number, Alt on Windows, where headings then take Ctrl', () => {
		expect([mac, win, linux].map((p) => formatHotkey(defaultPlankKey(p, 2), p))).toEqual(['⌘2', 'Alt+2', 'Ctrl+2']);
		expect([mac, win, linux].map((p) => formatHotkey(defaultHeadingKey(p, 2), p))).toEqual(['⌥2', 'Ctrl+2', 'Alt+2']);
		// Alt and the number pad type a character by its code on Windows.
		const alt = { altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, key: '2' };
		expect(eventString({ ...alt, code: 'Digit2' })).toBe('Alt+2');
		expect(eventString({ ...alt, code: 'Numpad2' })).not.toBe('Alt+2');
	});
	it('calls the Meta key Super on Linux and Win on Windows', () => {
		const footnote = { modifiers: ['Meta' as const, 'Alt' as const], key: 'f' };
		expect(formatHotkey(footnote, linux)).toBe('Super+Alt+F');
		expect(formatHotkey(footnote, win)).toBe('Win+Alt+F');
		expect(formatHotkey(footnote, mac)).toBe('⌥⌘F');
		expect(formatHotkey({ modifiers: ['Mod', 'Shift', 'Alt'], key: 'k' }, linux)).toBe('Ctrl+Alt+Shift+K');
		expect(formatHotkey({ modifiers: ['Mod', 'Alt', 'Shift'], key: 'ArrowUp' }, mac)).toBe('⌥⇧⌘↑');
		expect(formatHotkey({ modifiers: ['Alt', 'Shift'], key: 'Enter' }, mac)).toBe('⌥⇧↩');
		expect(formatHotkey({ modifiers: ['Mod', 'Alt', 'Shift'], key: 'ArrowUp' }, linux)).toBe('Ctrl+Alt+Shift+Up');
	});
	it('keeps Win+D for the system on Windows only', () => {
		expect(reservedFor({ modifiers: ['Meta'], key: 'd' }, win)).toBe('Show the desktop');
		expect(reservedFor({ modifiers: ['Meta'], key: 'd' }, linux)).toBeNull();
		expect(reservedFor({ modifiers: ['Meta'], key: 'd' }, mac)).toBeNull();
	});
});
