/**
 * Pure context-to-shortcuts builder for the contextual shortcuts tooltip (`app:context-shortcuts`).
 * Given the active/hovered region, panel, caret context, and a live command hotkey lookup, returns
 * the concise set of shortcuts available right where the user is working.
 */

export type ShortcutRegion =
	| 'jetty-search'
	| 'jetty-panel'
	| 'pinned-panel'
	| 'tab-bar'
	| 'editor-table'
	| 'editor-citation'
	| 'editor-selection'
	| 'editor'
	| 'reading'
	| 'pdf'
	| 'media'
	| 'workspace';

export interface ShortcutEntry {
	keys: string;
	label: string;
}

export interface ShortcutGroup {
	title: string;
	items: ShortcutEntry[];
}

export interface ShortcutContextSnapshot {
	region: ShortcutRegion;
	panelId?: string | null;
	panelTitle?: string | null;
	isMac: boolean;
	jettyIsSidebar?: boolean;
	hasMultiplePanes?: boolean;
	/** Live formatted hotkey for a registered command ID, or null if unbound/unavailable. */
	keyOf: (commandId: string) => string | null;
}

export interface ContextShortcutsResult {
	heading: string;
	groups: ShortcutGroup[];
}

function cmdEntry(snap: ShortcutContextSnapshot, id: string, label: string): ShortcutEntry | null {
	const keys = snap.keyOf(id);
	return keys ? { keys, label } : null;
}

function compact(list: (ShortcutEntry | null | false | undefined)[]): ShortcutEntry[] {
	return list.filter((x): x is ShortcutEntry => Boolean(x));
}

function panelSpecificItems(panelId: string | null | undefined, isMac: boolean): ShortcutEntry[] {
	const mod = isMac ? '⌘' : 'Ctrl+';
	const alt = isMac ? '⌥' : 'Alt+';
	const shift = isMac ? '⇧' : 'Shift+';
	const del = isMac ? '⌘⌫' : 'Del';
	switch (panelId) {
		case 'core:outline':
			return [
				{ keys: '↑ ↓', label: 'Move between headings' },
				{ keys: '↵', label: 'Jump to heading' },
				{ keys: `${shift}↵`, label: 'Insert heading link' },
				{ keys: `${alt}↑ ↓`, label: 'Move section up or down' },
				{ keys: `${alt}← →`, label: 'Promote or demote heading' },
			];
		case 'core:subjects':
			return [
				{ keys: '↑ ↓', label: 'Move through stashes' },
				{ keys: '↵', label: 'Open note or toggle folder' },
				{ keys: 'N', label: 'New note in folder' },
				{ keys: 'T', label: 'New topic in folder' },
				{ keys: 'F2', label: 'Rename selected item' },
				{ keys: del, label: 'Delete selected item' },
				{ keys: '→', label: 'More actions' },
			];
		case 'core:authorities':
			return [
				{ keys: '↑ ↓', label: 'Move through authorities' },
				{ keys: '↵', label: 'Jump to next occurrence' },
				{ keys: '→', label: 'Citing notes, confirm or cite again' },
			];
		case 'core:cite':
			return [
				{ keys: '↑ ↓', label: 'Choose source kind' },
				{ keys: '↵', label: 'Insert citation' },
				{ keys: 'Esc', label: 'Back to source kinds' },
			];
		case 'core:homebase':
			return [
				{ keys: '↑ ↓', label: 'Move through files and tools' },
				{ keys: '↵', label: 'Open or toggle folder' },
				{ keys: 'N', label: 'New note here' },
				{ keys: 'F', label: 'New folder here' },
				{ keys: 'F2', label: 'Rename' },
				{ keys: '→', label: 'More actions' },
			];
		case 'core:layout':
			return [
				{ keys: '↑ ↓', label: 'Move through presets and panes' },
				{ keys: '↵', label: 'Apply preset or focus pane' },
				{ keys: '→', label: 'Split, move or close pane' },
			];
		default:
			return [
				{ keys: '↑ ↓', label: 'Move between items' },
				{ keys: '↵', label: 'Open selected item' },
				{ keys: `${mod}↵`, label: 'Open to the right' },
				{ keys: `${shift}↵`, label: 'Insert as a link' },
				{ keys: '→', label: 'More actions' },
			];
	}
}

export function buildContextShortcuts(snap: ShortcutContextSnapshot): ContextShortcutsResult {
	const mod = snap.isMac ? '⌘' : 'Ctrl+';
	const alt = snap.isMac ? '⌥' : 'Alt+';
	const shift = snap.isMac ? '⇧' : 'Shift+';
	const groups: ShortcutGroup[] = [];

	const addGroup = (title: string, items: (ShortcutEntry | null | false | undefined)[]) => {
		const list = compact(items);
		if (list.length) groups.push({ title, items: list });
	};

	switch (snap.region) {
		case 'jetty-search': {
			addGroup('Results', [
				{ keys: '↑ ↓', label: 'Move selection' },
				{ keys: '↵', label: 'Open' },
				{ keys: `${mod}↵`, label: 'Open to the right' },
				{ keys: `${alt}↵`, label: 'Open below' },
				{ keys: `${shift}↵`, label: 'Insert as a link' },
				{ keys: '→', label: 'Actions for result' },
				{ keys: 'Esc', label: 'Clear search or close' },
			]);
			addGroup('Search prefixes', [
				{ keys: '>', label: 'Commands' },
				{ keys: '#', label: 'Folders & tags' },
				{ keys: '/', label: 'Headings in note' },
				{ keys: '@', label: 'Authorities in note' },
				{ keys: '+', label: 'New note' },
				{ keys: '?', label: 'All shortcuts' },
			]);
			return { heading: 'Jetty · Search', groups };
		}

		case 'jetty-panel': {
			const name = snap.panelTitle || 'Plank';
			addGroup(name, panelSpecificItems(snap.panelId, snap.isMac));
			addGroup('Jetty', [
				{ keys: `${mod}1–9`, label: 'Switch plank' },
				{ keys: '← →', label: 'Switch planks (in tab bar)' },
				!snap.jettyIsSidebar && cmdEntry(snap, 'app:jetty-toggle-mode', 'Pin / peek above editor'),
				cmdEntry(snap, 'app:jetty', snap.jettyIsSidebar ? 'Collapse or focus sidebar' : 'Close the Jetty'),
			]);
			return { heading: `Jetty · ${name}`, groups };
		}

		case 'pinned-panel': {
			const name = snap.panelTitle || 'Pinned plank';
			addGroup(name, panelSpecificItems(snap.panelId, snap.isMac));
			addGroup('Sidebar', [
				{ keys: '←', label: 'Collapse folder or go to parent' },
				cmdEntry(snap, 'app:jetty', 'Open the Jetty'),
			]);
			return { heading: `Sidebar · ${name}`, groups };
		}

		case 'tab-bar': {
			addGroup('Tabs & panes', [
				cmdEntry(snap, 'app:new-tab', 'New tab'),
				cmdEntry(snap, 'app:close-tab', 'Close tab'),
				cmdEntry(snap, 'app:reopen-closed-tab', 'Reopen closed tab'),
				cmdEntry(snap, 'app:next-tab', 'Next tab'),
				cmdEntry(snap, 'app:previous-tab', 'Previous tab'),
				cmdEntry(snap, 'app:split-right', 'Split right'),
				cmdEntry(snap, 'app:split-down', 'Split down'),
				snap.hasMultiplePanes && cmdEntry(snap, 'app:zoom-pane', 'Zoom active pane'),
			]);
			return { heading: 'Tabs', groups };
		}

		case 'editor-table': {
			addGroup('Table cell', [
				{ keys: 'Tab', label: 'Next cell' },
				{ keys: `${shift}Tab`, label: 'Previous cell' },
				{ keys: '↵', label: 'Row below (or add row)' },
				{ keys: `${shift}↵`, label: 'Line break in cell' },
				cmdEntry(snap, 'editor:table-row-below', 'Add row below'),
				cmdEntry(snap, 'editor:table-column-right', 'Add column to right'),
				cmdEntry(snap, 'editor:toggle-bold', 'Bold'),
				cmdEntry(snap, 'editor:toggle-italics', 'Italic'),
			]);
			addGroup('Navigation', [
				cmdEntry(snap, 'app:jetty', 'Open the Jetty'),
				cmdEntry(snap, 'app:toggle-reading', 'Toggle reading view'),
			]);
			return { heading: 'Editing · Table', groups };
		}

		case 'editor-citation': {
			addGroup('Citation at cursor', [
				cmdEntry(snap, 'app:jetty', 'Open Authorities / Cite in the Jetty'),
				cmdEntry(snap, 'aglc-citations:insert-footnote', 'Insert AGLC4 footnote'),
				cmdEntry(snap, 'bluebook-citations:insert-footnote', 'Insert Bluebook footnote'),
				cmdEntry(snap, 'editor:toggle-italics', 'Italicise case name'),
			]);
			addGroup('Editor', [
				cmdEntry(snap, 'app:toggle-reading', 'Toggle reading view'),
				cmdEntry(snap, 'app:quick-switcher', 'Find a note'),
			]);
			return { heading: 'Editing · Citation', groups };
		}

		case 'editor-selection': {
			addGroup('Format selection', [
				cmdEntry(snap, 'editor:toggle-bold', 'Bold'),
				cmdEntry(snap, 'editor:toggle-italics', 'Italic'),
				cmdEntry(snap, 'editor:insert-wikilink', 'Insert link'),
				cmdEntry(snap, 'editor:toggle-highlight', 'Highlight'),
				cmdEntry(snap, 'editor:toggle-task', 'Toggle task'),
			]);
			addGroup('Workspace', [
				cmdEntry(snap, 'app:jetty', 'Open the Jetty'),
				cmdEntry(snap, 'app:toggle-reading', 'Toggle reading view'),
			]);
			return { heading: 'Editing · Selection', groups };
		}

		case 'editor': {
			addGroup('Editing', [
				cmdEntry(snap, 'editor:toggle-bold', 'Bold'),
				cmdEntry(snap, 'editor:toggle-italics', 'Italic'),
				cmdEntry(snap, 'editor:insert-wikilink', 'Insert link'),
				cmdEntry(snap, 'editor:toggle-highlight', 'Highlight'),
				cmdEntry(snap, 'editor:toggle-task', 'Toggle task'),
				cmdEntry(snap, 'editor:add-property', 'Add property'),
				cmdEntry(snap, 'app:toggle-reading', 'Toggle reading view'),
				cmdEntry(snap, 'app:save', 'Save note'),
			]);
			addGroup('Navigate', [
				cmdEntry(snap, 'app:jetty', 'Open the Jetty'),
				cmdEntry(snap, 'app:quick-switcher', 'Find a note'),
				cmdEntry(snap, 'app:new-note', 'New note'),
				cmdEntry(snap, 'app:split-right', 'Split right'),
				snap.hasMultiplePanes && cmdEntry(snap, 'app:zoom-pane', 'Zoom active pane'),
			]);
			return { heading: 'Editing', groups };
		}

		case 'reading': {
			addGroup('Reading view', [
				cmdEntry(snap, 'app:toggle-reading', 'Switch to editing view'),
				cmdEntry(snap, 'app:jetty', 'Open the Jetty'),
				cmdEntry(snap, 'app:quick-switcher', 'Find a note'),
				cmdEntry(snap, 'app:go-back', 'Go back'),
				cmdEntry(snap, 'app:go-forward', 'Go forward'),
				cmdEntry(snap, 'app:split-right', 'Split right'),
			]);
			return { heading: 'Reading view', groups };
		}

		case 'pdf': {
			addGroup('PDF viewer', [
				cmdEntry(snap, 'pdf:quote-selection', 'Quote selection into note'),
				{ keys: `${mod}F`, label: 'Find in PDF' },
				{ keys: `${mod}+ / -`, label: 'Zoom in or out' },
				cmdEntry(snap, 'app:jetty', 'Open the Jetty'),
				cmdEntry(snap, 'app:close-tab', 'Close tab'),
			]);
			return { heading: 'PDF viewer', groups };
		}

		case 'media': {
			addGroup('Recording', [
				cmdEntry(snap, 'media:play-pause', 'Play or pause recording'),
				cmdEntry(snap, 'media:back', 'Skip back'),
				cmdEntry(snap, 'media:forward', 'Skip forward'),
				cmdEntry(snap, 'media:insert-timestamp', 'Insert timestamp link'),
				cmdEntry(snap, 'media:faster', 'Speed up'),
				cmdEntry(snap, 'media:slower', 'Slow down'),
			]);
			return { heading: 'Recording', groups };
		}

		default: {
			addGroup('Workspace', [
				cmdEntry(snap, 'app:jetty', 'Open the Jetty'),
				cmdEntry(snap, 'app:quick-switcher', 'Find a note'),
				cmdEntry(snap, 'app:new-note', 'New note'),
				cmdEntry(snap, 'app:new-tab', 'New tab'),
				cmdEntry(snap, 'app:open-settings', 'Settings'),
			]);
			return { heading: 'Workspace', groups };
		}
	}
}
