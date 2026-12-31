/**
 * Tiling from the keyboard: split, move between panes, move tabs between panes, resize, equalise, zoom,
 * reopen a closed tab; layout presets and saved layouts. All are commands, so they are in the Jetty.
 */
import { type App, type Direction, type Hotkey, Notice, PRESETS, Platform, type Preset, TFile, type WorkspaceLeaf } from '@ragstone/api';
import { NameModal } from './dialogs';

const ARROW: Record<Direction, string> = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' };
const NAME: Record<Direction, string> = { left: 'left', right: 'right', up: 'above', down: 'below' };

/**
 * Resizing: Mod+Ctrl+arrows on macOS, as planned. Elsewhere Mod+Ctrl is just Ctrl, and Ctrl+arrows move
 * by word in the editor, so Mod+Alt with [ ] (narrower, wider) and - = (shorter, taller) instead.
 */
function resizeKeys(which: 'wider' | 'narrower' | 'taller' | 'shorter'): Hotkey[] {
	if (Platform.isMacOS) return [{ modifiers: ['Mod', 'Ctrl'], key: { wider: 'ArrowRight', narrower: 'ArrowLeft', taller: 'ArrowDown', shorter: 'ArrowUp' }[which] }];
	return [{ modifiers: ['Mod', 'Alt'], key: { wider: ']', narrower: '[', taller: '=', shorter: '-' }[which] }];
}

export function registerTiling(app: App): { applyPreset(p: Preset): Promise<void>; saveLayout(): void; applySaved(name: string): Promise<void> } {
	const { workspace } = app;
	const add = (c: Parameters<App['commands']['addCommand']>[0]) => app.commands.addCommand({ section: 'Layout', ...c });
	const hasPanes = () => workspace.rootTabs().length > 1;

	for (const dir of ['left', 'right', 'up', 'down'] as Direction[]) {
		add({ id: `app:focus-pane-${dir}`, name: `Go to pane ${NAME[dir]}`, icon: `arrow-${dir}`, hotkeys: [{ modifiers: ['Mod', 'Alt'], key: ARROW[dir] }], when: hasPanes, run: () => { workspace.focusPane(dir); } });
		add({
			id: `app:move-tab-${dir}`, name: `Move tab ${NAME[dir]}`, icon: 'move', hotkeys: [{ modifiers: ['Mod', 'Alt', 'Shift'], key: ARROW[dir] }],
			when: () => !!workspace.activeLeaf && !workspace.activeLeaf.isSidebar(),
			run: () => { if (!workspace.moveLeafToPane(workspace.activeLeaf!, dir)) new Notice('Nothing to move: this is the only tab, and there is no pane that way.'); },
		});
	}
	// A tab one place along its pane (⌥← ⌥→ on the tab itself), as dragging it would.
	for (const [dir, by] of [['left', -1], ['right', 1]] as const) {
		add({
			id: `app:move-tab-${dir}-in-pane`, name: `Move tab one place ${NAME[dir]}`, icon: `arrow-${dir}`, aliases: ['Reorder tab', 'Move tab along'],
			when: () => (workspace.activeLeaf?.parent?.children.length ?? 0) > 1,
			run: () => { const leaf = workspace.activeLeaf!; leaf.parent?.moveTab(leaf, by); },
		});
	}
	const resize = (id: string, name: string, which: 'wider' | 'narrower' | 'taller' | 'shorter', axis: 'width' | 'height', amount: number) =>
		add({ id, name, icon: 'move-horizontal', hotkeys: resizeKeys(which), when: hasPanes, run: () => { workspace.resizeActivePane(axis, amount); } });
	resize('app:pane-wider', 'Widen pane', 'wider', 'width', 0.05);
	resize('app:pane-narrower', 'Narrow pane', 'narrower', 'width', -0.05);
	resize('app:pane-taller', 'Heighten pane', 'taller', 'height', 0.05);
	resize('app:pane-shorter', 'Shorten pane', 'shorter', 'height', -0.05);
	add({ id: 'app:equalise-panes', name: 'Equalise panes', icon: 'columns-3', aliases: ['Equalize panes'], hotkeys: [{ modifiers: ['Mod', 'Shift'], key: '=' }], when: hasPanes, run: () => workspace.equalisePanes() });
	add({ id: 'app:zoom-pane', name: 'Zoom pane', icon: 'maximize-2', aliases: ['Maximise pane', 'Full screen pane'], hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'Enter' }], when: () => hasPanes() || workspace.zoomed, run: () => { workspace.toggleZoom(); } });
	// Back and Forward through what the pane has shown: ⌘[ ⌘] on macOS (⌥← moves by word there), Alt+← Alt+→ elsewhere.
	const pane = () => workspace.activeLeaf && !workspace.activeLeaf.isSidebar() ? workspace.activeLeaf : null;
	add({
		id: 'app:go-back', name: 'Go back', icon: 'arrow-left', aliases: ['Back', 'Previous note', 'Navigate back'],
		hotkeys: [Platform.isMacOS ? { modifiers: ['Mod'], key: '[' } : { modifiers: ['Alt'], key: 'ArrowLeft' }],
		when: () => !app.jettyOpen && !!pane()?.canGoBack, run: () => pane()?.goBack(),
	});
	add({
		id: 'app:go-forward', name: 'Go forward', icon: 'arrow-right', aliases: ['Forward', 'Navigate forward'],
		hotkeys: [Platform.isMacOS ? { modifiers: ['Mod'], key: ']' } : { modifiers: ['Alt'], key: 'ArrowRight' }],
		when: () => !app.jettyOpen && !!pane()?.canGoForward, run: () => pane()?.goForward(),
	});
	// The mouse's back and forward buttons, over a pane.
	workspace.containerEl.addEventListener('mouseup', (e) => {
		if (e.button !== 3 && e.button !== 4) return;
		const el = (e.target as HTMLElement).closest('.workspace-leaf');
		let target: WorkspaceLeaf | null = null;
		workspace.iterateAllLeaves((l) => { if (l.containerEl === el) target = l; });
		if (!target) return;
		e.preventDefault();
		void (e.button === 3 ? (target as WorkspaceLeaf).goBack() : (target as WorkspaceLeaf).goForward());
	});
	add({
		id: 'app:toggle-stacked-tabs', name: 'Toggle looseleaf tabs', icon: 'layers', aliases: ['Looseleaf tabs', 'Stacked tabs', 'Stack tabs', 'Sliding panes', 'Unstack tabs'],
		// Ctrl+Alt+L locks the screen on some Linux desktops.
		hotkeys: [{ modifiers: Platform.isLinux ? ['Mod', 'Shift'] : ['Mod', 'Alt'], key: 'l' }],
		when: () => !!pane()?.parent, run: () => { const t = pane()?.parent; if (t) t.setStacked(!t.stacked); },
	});
	add({
		id: 'app:toggle-vertical-tabs', name: 'Toggle vertical tabs', icon: 'panel-left', aliases: ['Vertical tabs', 'Side tabs', 'Tabs down the side', 'Tab list at the side'],
		run: () => { void app.setConfig('verticalTabs', app.config.verticalTabs !== true); },
	});
	add({
		id: 'app:toggle-vertical-plank-tabs', name: 'Toggle vertical plank tabs', icon: 'panel-left', aliases: ['Vertical planks', 'Jetty tabs down the side'],
		run: () => { void app.setConfig('jettyVerticalTabs', app.config.jettyVerticalTabs === false); },
	});
	// More tiling, without keys of their own: give them one in Settings → Hotkeys.
	for (const dir of ['left', 'right', 'up', 'down'] as Direction[]) {
		add({
			id: `app:swap-pane-${dir}`, name: `Swap pane ${NAME[dir]}`, icon: 'arrow-left-right', aliases: ['Exchange panes'],
			when: hasPanes, run: () => { if (!workspace.swapPane(dir)) new Notice(`There is no pane ${NAME[dir]}.`); },
		});
	}
	add({ id: 'app:next-pane', name: 'Next pane', icon: 'arrow-right', aliases: ['Cycle panes'], when: hasPanes, run: () => { workspace.cyclePane(1); } });
	add({ id: 'app:previous-pane', name: 'Previous pane', icon: 'arrow-left', when: hasPanes, run: () => { workspace.cyclePane(-1); } });
	for (let n = 1; n <= 9; n++) {
		add({ id: `app:focus-pane-${n}`, name: `Go to pane ${n}`, icon: 'square', keywords: ['number'], when: () => workspace.rootTabs().length >= n, run: () => { workspace.focusPaneNumber(n); } });
	}
	add({ id: 'app:rotate-split', name: 'Rotate split', icon: 'rotate-cw', aliases: ['Rotate panes', 'Flip split'], when: hasPanes, run: () => { workspace.rotateSplit(); } });
	add({ id: 'app:close-pane', name: 'Close pane', icon: 'x-square', aliases: ['Close all tabs in this pane'], when: hasPanes, run: () => { workspace.closePane(); } });
	add({ id: 'app:close-other-panes', name: 'Close other panes', icon: 'square', aliases: ['Only this pane'], when: hasPanes, run: () => { workspace.closeOtherPanes(); } });
	add({ id: 'app:close-other-tabs', name: 'Close other tabs', icon: 'x', aliases: ['Close others'], when: () => (pane()?.parent?.children.length ?? 0) > 1, run: () => { workspace.closeOtherTabs(); } });
	add({ id: 'app:merge-panes', name: 'Merge all panes', icon: 'combine', aliases: ['Merge panes', 'Unsplit'], when: hasPanes, run: () => { workspace.mergeAllPanes(); } });
	add({ id: 'app:reopen-closed-tab', name: 'Reopen closed tab', icon: 'rotate-ccw', hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 't' }], when: () => workspace.closedTabs.length > 0, run: () => workspace.reopenClosed() });
	// Split right and down get their planned shortcuts (the commands exist already).
	const split = (id: string, keys: Hotkey[]) => { const c = app.commands.findCommand(id); if (c) c.hotkeys = keys; };
	split('app:split-right', [{ modifiers: ['Mod'], key: '\\' }]);
	split('app:split-down', [{ modifiers: ['Mod', 'Shift'], key: '\\' }]);
	// Zooming out again whenever the layout changes underneath.
	workspace.on('layout-change', () => { if (workspace.zoomed && workspace.rootTabs().length < 2) workspace.toggleZoom(); });

	/** The most recently used note other than `not`, for "previous" columns. */
	const previous = (not: TFile | null): TFile | null => {
		for (const p of app.search.usage.recent('note', 20)) {
			const f = app.vault.getFileByPath(p);
			if (f && f !== not && !app.isLocked(f)) return f;
		}
		return null;
	};

	const applyPreset = async (p: Preset) => {
		const current = workspace.getActiveFile();
		workspace.mergeAllPanes();
		let leaf = workspace.activeLeaf && !workspace.activeLeaf.isSidebar() ? workspace.activeLeaf : workspace.rootTabs()[0]?.activeLeaf ?? null;
		if (!leaf) return;
		const first = leaf;
		for (const col of p.columns.slice(1)) {
			leaf = workspace.createLeafBySplit(leaf, 'vertical');
			const file = col.show === 'previous' ? previous(current) : null;
			if (file) await leaf.openFile(file);
		}
		const split = first.parent?.parent;
		if (split && p.columns.length > 1) { split.children.forEach((c, i) => { c.weight = p.columns[i]?.weight ?? 1; }); split.render(); }
		workspace.setActiveLeaf(first, { focus: true });
		workspace.onResized();
		if (p.jetty) {
			await app.setConfig('jettyMode', p.jetty.mode);
			await app.setConfig('jettyPlank', p.jetty.plank);
		}
		app.trigger('layout-preset', p.id);
		new Notice(`Layout: ${p.name}.`);
	};
	for (const p of PRESETS) add({ id: `app:layout-${p.id}`, name: `${p.name} layout`, icon: 'layout-panel-left', keywords: [p.description], run: () => applyPreset(p) });

	const saveLayout = () => new NameModal(app, 'Save layout', '', 'Save', (name) => {
		const n = name.trim();
		if (!n) return;
		void app.setConfig('savedLayouts', { ...(app.config.savedLayouts ?? {}), [n]: workspace.getMainLayout() }).then(() => new Notice(`Saved layout “${n}”.`));
	}).open();
	add({ id: 'app:save-layout', name: 'Save layout…', icon: 'save', run: saveLayout });
	const applySaved = async (name: string) => {
		const data = app.config.savedLayouts?.[name];
		if (data) await workspace.setMainLayout(data);
	};
	// A command for each saved layout, so each can have a hotkey; they follow the layouts saved and deleted.
	let savedIds: string[] = [];
	const savedCommands = () => {
		for (const id of savedIds) app.commands.removeCommand(id);
		savedIds = Object.keys(app.config.savedLayouts ?? {}).map((name) => {
			const id = `app:saved-layout-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'layout'}`;
			add({ id, name: `${name} layout (saved)`, icon: 'layout-panel-left', run: () => applySaved(name) });
			return id;
		});
	};
	savedCommands();
	app.on('config-changed', (key: string) => { if (key === 'savedLayouts') savedCommands(); });
	return { applyPreset, saveLayout, applySaved };
}
