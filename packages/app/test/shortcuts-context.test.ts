import { describe, expect, it } from 'vitest';
import { buildContextShortcuts } from '../src/renderer/shortcuts-context';

const MOCK_KEYS: Record<string, string> = {
	'app:jetty': '⌘J',
	'app:jetty-toggle-mode': '⌘⇧J',
	'app:quick-switcher': '⌘O',
	'app:new-note': '⌘N',
	'app:new-tab': '⌘T',
	'app:close-tab': '⌘W',
	'app:reopen-closed-tab': '⌘⇧T',
	'app:toggle-reading': '⌘E',
	'app:save': '⌘S',
	'app:split-right': '⌘\\',
	'app:split-down': '⌘⇧\\',
	'app:zoom-pane': '⌘⇧↵',
	'editor:toggle-bold': '⌘B',
	'editor:toggle-italics': '⌘I',
	'editor:insert-wikilink': '⌘K',
	'editor:toggle-highlight': '⌘⇧H',
	'editor:toggle-task': '⌘↵',
	'editor:add-property': '⌘;',
	'editor:table-row-below': '⌥↵',
	'editor:table-column-right': '⌥⇧↵',
	'pdf:quote-selection': '⌥Q',
	'media:play-pause': '⌥K',
};

const keyOf = (id: string) => MOCK_KEYS[id] ?? null;

describe('buildContextShortcuts', () => {
	it('returns table cell shortcuts when caret is in a table', () => {
		const res = buildContextShortcuts({ region: 'editor-table', isMac: true, keyOf });
		expect(res.heading).toBe('Editing · Table');
		expect(res.groups[0]!.items.some((i) => i.keys === 'Tab' && i.label.includes('Next cell'))).toBe(true);
		expect(res.groups[0]!.items.some((i) => i.keys === '⌘B')).toBe(true);
	});

	it('returns citation shortcuts when caret is on a citation', () => {
		const res = buildContextShortcuts({ region: 'editor-citation', isMac: true, keyOf });
		expect(res.heading).toBe('Editing · Citation');
		expect(res.groups[0]!.items.some((i) => i.keys === '⌘J')).toBe(true);
		expect(res.groups[0]!.items.some((i) => i.keys === '⌘I')).toBe(true);
	});

	it('returns selection formatting shortcuts when text is selected', () => {
		const res = buildContextShortcuts({ region: 'editor-selection', isMac: true, keyOf });
		expect(res.heading).toBe('Editing · Selection');
		expect(res.groups[0]!.items.map((i) => i.keys)).toContain('⌘B');
		expect(res.groups[0]!.items.map((i) => i.keys)).toContain('⌘⇧H');
	});

	it('returns plank-specific shortcuts for Jetty and pinned sidebars', () => {
		const outline = buildContextShortcuts({ region: 'jetty-plank', plankId: 'core:outline', plankTitle: 'Outline', isMac: true, jettyIsSidebar: true, keyOf });
		expect(outline.heading).toBe('Jetty · Outline');
		expect(outline.groups[0]!.items.some((i) => i.label.includes('Move section'))).toBe(true);
		// Peek/pin toggle is omitted when Jetty is docked as a sidebar.
		expect(outline.groups[1]!.items.some((i) => i.keys === '⌘⇧J')).toBe(false);

		const subjects = buildContextShortcuts({ region: 'pinned-plank', plankId: 'core:subjects', plankTitle: 'Subjects', isMac: false, keyOf });
		expect(subjects.heading).toBe('Sidebar · Subjects');
		expect(subjects.groups[0]!.items.some((i) => i.keys === 'Del')).toBe(true);
	});

	it('returns tab shortcuts when hovering the tab bar and omits zoom when single pane', () => {
		const single = buildContextShortcuts({ region: 'tab-bar', isMac: true, hasMultiplePanes: false, keyOf });
		expect(single.heading).toBe('Tabs');
		expect(single.groups[0]!.items.some((i) => i.keys === '⌘T')).toBe(true);
		expect(single.groups[0]!.items.some((i) => i.keys === '⌘⇧↵')).toBe(false);

		const split = buildContextShortcuts({ region: 'tab-bar', isMac: true, hasMultiplePanes: true, keyOf });
		expect(split.groups[0]!.items.some((i) => i.keys === '⌘⇧↵')).toBe(true);
	});

	it('returns PDF and media shortcuts for those active views', () => {
		const pdf = buildContextShortcuts({ region: 'pdf', isMac: true, keyOf });
		expect(pdf.heading).toBe('PDF viewer');
		expect(pdf.groups[0]!.items.some((i) => i.keys === '⌥Q')).toBe(true);

		const media = buildContextShortcuts({ region: 'media', isMac: true, keyOf });
		expect(media.heading).toBe('Recording');
		expect(media.groups[0]!.items.some((i) => i.keys === '⌥K')).toBe(true);
	});
});
