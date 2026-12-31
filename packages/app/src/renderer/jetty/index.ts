/**
 * The Jetty's commands, and building it. The Jetty is the way into everything since the sidebars
 * went (Phase 6): its key (Super+J, ⌘J on macOS, Ctrl+P on Windows) opens it; the old palette, switcher and sidebar commands open it where their
 * feature now lives. The `jetty` setting exists only so tests can take it down and build it again.
 */
import { type App, Platform, defaultJettyKey, defaultJettyModeKey, defaultPlankKey } from '@ragstone/api';
import { Jetty } from './jetty';
import { registerCorePlanks } from './planks';
import { registerCoreProviders } from './providers';
import { registerNoteCommands, showLinksFrom, showLinksTo, showMentions } from './actions';
import { revealInTroveFiles } from './planks/trove';
import { registerCustomPlanks } from './custom-planks';
import { JettySidebars } from './sidebars';
import { ShortcutsTooltip } from '../shortcuts-tooltip';


export function registerJetty(app: App): { start(): void; get(): Jetty | null } {
	let jetty: Jetty | null = null;
	let sidebars: JettySidebars | null = null;
	let shortcutsTip: ShortcutsTooltip | null = null;
	let cleanup: (() => void)[] = [];
	// Always on since Phase 6 (the sidebars are gone); the flag stays for the tests that build and remove it.
	const on = () => app.config.jetty !== false;
	const add = (c: Parameters<App['commands']['addCommand']>[0]) => app.commands.addCommand({ section: 'Jetty', ...c });

	add({
		id: 'app:jetty', name: 'Open or close the Jetty', icon: 'panel-top', aliases: ['Jetty', 'Everything'],
		hotkeys: [defaultJettyKey(Platform)], when: on, run: () => jetty?.toggle(),
	});
	add({
		id: 'app:jetty-search', name: 'Search everything', icon: 'search', aliases: ['Universal search', 'Jetty search'],
		hotkeys: [defaultPlankKey(Platform, 1)], when: on, run: () => jetty?.focusSearch(),
	});
	add({
		id: 'app:jetty-toggle-mode', name: 'Jetty peek or pinned', icon: 'pin',
		hotkeys: [defaultJettyModeKey(Platform)], when: on, run: () => { jetty?.toggleMode(); if (!jetty?.isOpen) jetty?.open(); },
	});
	add({ id: 'app:jetty-width', name: 'Jetty readable or window width', icon: 'unfold-horizontal', aliases: ['Jetty full width', 'Jetty wide', 'Jetty narrow'], when: on, run: () => { jetty?.setWidth(jetty.width === 'window' ? 'readable' : 'window'); if (!jetty?.isOpen) jetty?.open(); } });
	add({ id: 'app:jetty-dock-top', name: 'Jetty at top', icon: 'panel-top', aliases: ['Jetty top tray'], when: on, run: () => jetty?.setDock('top') });
	add({ id: 'app:jetty-dock-left', name: 'Jetty on left', icon: 'panel-left', aliases: ['Jetty sidebar left', 'Collapsible sidebar'], when: on, run: () => jetty?.setDock('left') });
	add({ id: 'app:jetty-dock-right', name: 'Jetty on right', icon: 'panel-right', aliases: ['Jetty sidebar right', 'Collapsible sidebar'], when: on, run: () => jetty?.setDock('right') });
	const topOnly = () => !!jetty && !!sidebars && !jetty.isSidebar;
	add({
		id: 'app:jetty-pin-plank-left', name: 'Pin plank on left', icon: 'panel-left',
		aliases: ['Pin plank left', 'Sidebar plank left'], when: topOnly,
		run: () => { if (jetty) sidebars?.pin(jetty.activePlankId, 'left'); },
	});
	add({
		id: 'app:jetty-pin-plank-right', name: 'Pin plank on right', icon: 'panel-right',
		aliases: ['Pin plank right', 'Sidebar plank right'], when: topOnly,
		run: () => { if (jetty) sidebars?.pin(jetty.activePlankId, 'right'); },
	});
	add({
		id: 'app:jetty-toggle-left-sidebar', name: 'Toggle left sidebar', icon: 'panel-left',
		aliases: ['Collapse left sidebar', 'Expand left sidebar'], when: topOnly,
		run: () => { sidebars?.toggle('left'); },
	});
	add({
		id: 'app:jetty-toggle-right-sidebar', name: 'Toggle right sidebar', icon: 'panel-right',
		aliases: ['Collapse right sidebar', 'Expand right sidebar'], when: topOnly,
		run: () => { sidebars?.toggle('right'); },
	});
	add({ id: 'app:jetty-taller', name: 'Make Jetty taller', context: 'jetty', hotkeys: [{ modifiers: ['Mod', 'Alt'], key: 'ArrowDown' }], when: () => !!jetty?.isOpen, run: () => jetty?.resize(0.05) });
	add({ id: 'app:jetty-shorter', name: 'Make Jetty shorter', context: 'jetty', hotkeys: [{ modifiers: ['Mod', 'Alt'], key: 'ArrowUp' }], when: () => !!jetty?.isOpen, run: () => jetty?.resize(-0.05) });
	for (let n = 1; n <= 9; n++) {
		add({
			id: `app:jetty-plank-${n}`, name: `Show plank ${n}`, hotkeys: n > 1 ? [defaultPlankKey(Platform, n)] : [], // 1 is the search's
			// From anywhere: closed, the Jetty opens at it.
			when: () => on() && !!jetty && app.jetty.orderedPlanks().length >= n,
			run: () => jetty?.showPlankNumber(n),
		});
	}

	registerNoteCommands(app);

	/** The note or folder of the focused Jetty row, if any (rows in Trove and other planks set data-path). */
	const rowTarget = () => {
		const el = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.jetty-plank [data-path]');
		const path = el?.dataset.path;
		return path ? app.vault.getAbstractFileByPath(path) : null;
	};
	add({
		id: 'app:jetty-delete-row', name: 'Delete selected note or folder', icon: 'trash-2', context: 'jetty',
		hotkeys: [{ modifiers: [], key: 'Delete' }, { modifiers: ['Mod'], key: 'Backspace' }],
		when: () => !!rowTarget(), run: () => { app.commands.executeCommandById('app:delete-file', { file: rowTarget() }); },
	});
	add({
		id: 'app:jetty-rename-row', name: 'Rename selected note or folder', icon: 'pencil', context: 'jetty',
		hotkeys: [{ modifiers: [], key: 'F2' }],
		when: () => !!rowTarget(), run: () => { app.commands.executeCommandById('app:rename-file', { file: rowTarget() }); },
	});

	/**
	 * The old palette, switcher and sidebar commands, kept by id (so remapped keys and plugins calling them
	 * still work) and now opening the Jetty where each feature lives.
	 */
	const note = () => app.workspace.getActiveFile();
	const open = (o?: { query?: string; plank?: string }) => { if (jetty) { if (o?.plank) jetty.showPlank(o.plank); else jetty.open(o); } };
	add({ id: 'app:command-palette', name: 'Commands', icon: 'terminal', section: 'Search', aliases: ['Command palette'], when: () => !!jetty, run: () => open({ query: '>' }) });
	add({ id: 'app:quick-switcher', name: 'Find a note', icon: 'search', section: 'Search', aliases: ['Quick switcher', 'Open note', 'Go to file'], hotkeys: [{ modifiers: ['Mod'], key: 'o' }], when: () => !!jetty, run: () => open() });
	add({ id: 'app:search', name: 'Search notes', icon: 'search', section: 'Search', aliases: ['Find in notes', 'Full-text search'], hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'f' }], when: () => !!jetty, run: () => open() });
	add({ id: 'app:show-outline', name: 'Show outline', icon: 'list-tree', section: 'View', when: () => !!jetty, run: () => open({ plank: 'core:outline' }) });
	add({ id: 'app:show-tags', name: 'Show tags', icon: 'tags', section: 'View', when: () => !!jetty, run: () => open({ query: '#' }) });
	add({ id: 'app:reveal-file', name: 'Show in Trove', icon: 'folders', section: 'Notes', aliases: ['Reveal current file in navigation'], when: () => !!jetty && !!note(), run: () => { const f = note(); if (f) revealInTroveFiles(f.path); open({ plank: 'core:trove' }); } });
	add({ id: 'app:show-backlinks', name: 'Show backlinks', icon: 'link', section: 'View', aliases: ['Backlinks'], when: () => !!jetty && !!note(), run: () => { const f = note(); if (f && jetty) { jetty.open(); void showLinksTo(app, jetty, f); } } });
	add({ id: 'app:show-outgoing-links', name: 'Show outgoing links', icon: 'arrow-up-right', section: 'View', aliases: ['Outgoing links'], when: () => !!jetty && !!note(), run: () => { const f = note(); if (f && jetty) { jetty.open(); showLinksFrom(app, jetty, f); } } });
	add({ id: 'app:show-mentions', name: 'Show mentions', icon: 'text-search', section: 'View', aliases: ['Unlinked mentions'], when: () => !!jetty && !!note(), run: () => { const f = note(); if (f && jetty) { jetty.open(); void showMentions(app, jetty, f); } } });

	add({
		id: 'app:context-shortcuts', name: 'Shortcuts for here', icon: 'keyboard', section: 'Help',
		aliases: ['Shortcuts tooltip', 'Context shortcuts', 'Available shortcuts', 'Keybindings here', 'Help shortcuts'],
		hotkeys: [{ modifiers: ['Mod', 'Shift'], key: '/' }],
		when: () => !!shortcutsTip,
		run: () => shortcutsTip?.toggle(),
	});

	const apply = () => {
		if (on() && !jetty) {
			jetty = new Jetty(app);
			(app as unknown as { jettyUI?: Jetty }).jettyUI = jetty;
			cleanup = [registerCoreProviders(app, jetty), registerCorePlanks(app, jetty), registerCustomPlanks(app, jetty)];
			sidebars = new JettySidebars(app, jetty);
			(app as unknown as { jettySidebars?: JettySidebars }).jettySidebars = sidebars;
			shortcutsTip = new ShortcutsTooltip(app, jetty);
			(app as unknown as { shortcutsTooltip?: ShortcutsTooltip }).shortcutsTooltip = shortcutsTip;
			jetty.restoreSidebarIfOpen();
		} else if (!on() && jetty) {
			shortcutsTip?.destroy();
			shortcutsTip = null;
			delete (app as unknown as { shortcutsTooltip?: ShortcutsTooltip }).shortcutsTooltip;
			sidebars?.destroy();
			sidebars = null;
			delete (app as unknown as { jettySidebars?: JettySidebars }).jettySidebars;
			jetty.destroy();
			jetty = null;
			delete (app as unknown as { jettyUI?: Jetty }).jettyUI;
			for (const c of cleanup) c();
			cleanup = [];
		}
	};
	// A plugin asking to show its plank.
	app.jetty.on('show-plank', (id: string) => { if (!jetty) return; jetty.showPlank(id); });
	app.jetty.on('search', (text: string) => { jetty?.open({ query: text }); });
	app.jetty.on('refresh-plank', (id: string) => { if (jetty?.isOpen && jetty.shownPlankId === id) void jetty.refreshPlank(); });
	// A folder clicked in a note's header band: show it in Trove › Files.
	app.workspace.on('reveal-folder', (path: string) => {
		if (!jetty) return;
		revealInTroveFiles(path);
		jetty.showPlank('core:trove');
	});
	// Notes and folders made, renamed, moved or deleted: what the Jetty shows follows (once things settle).
	let pending = 0;
	const follow = () => { if (!jetty?.isOpen) return; window.clearTimeout(pending); pending = window.setTimeout(() => { void jetty?.refresh(); }, 120); };
	for (const ev of ['create', 'delete', 'rename'] as const) app.vault.on(ev, follow);
	// Locking or unlocking changes what planks may show.
	app.on('lock-change', () => { if (jetty?.isOpen) void jetty.refreshPlank(); });
	// What Settings changed while it was open over the Jetty.
	app.on('settings-closed', () => window.setTimeout(() => { if (jetty?.isOpen) void jetty.refresh(); }, 0));
	app.on('config-changed', (key: string) => {
		if (key === 'jetty') apply();
		if (key === 'jettyMode') jetty?.applyModeFromConfig();
		if (key === 'jettyDock') jetty?.applyDockFromConfig();
		if (key === 'jettyWidth') jetty?.applyWidth();
		if (key === 'jettyVerticalTabs') jetty?.applyTabSide();
	});
	// A layout preset that brings the Jetty (Revision: pinned on Authorities).
	app.on('layout-preset', () => { if (jetty && app.config.jettyMode === 'pinned') jetty.open({ plank: String(app.config.jettyPlank) }); });
	return { start: apply, get: () => jetty };
}
