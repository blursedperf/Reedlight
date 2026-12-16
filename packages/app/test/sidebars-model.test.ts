import { describe, expect, it } from 'vitest';
import {
	DEFAULT_PINNED_SIDEBAR_WIDTH,
	MAX_SIDEBAR_WIDTH,
	MIN_SIDEBAR_WIDTH,
	clampSidebarWidth,
	emptySidebarsConfig,
	parseDocketDock,
	parseSidebarsConfig,
	pinPanelToSide,
	pinnedSideOf,
	reorderSidebarPanel,
	selectSidebarPanel,
	setSidebarWidth,
	toggleSidebarCollapsed,
	unpinPanel,
} from '../src/renderer/docket/sidebars-model';

describe('Jetty sidebar model', () => {
	it('parses dock positions and clamps widths', () => {
		expect(parseDocketDock('left')).toBe('left');
		expect(parseDocketDock('right')).toBe('right');
		expect(parseDocketDock('top')).toBe('top');
		expect(parseDocketDock('bogus')).toBe('top');
		expect(clampSidebarWidth(50)).toBe(MIN_SIDEBAR_WIDTH);
		expect(clampSidebarWidth(9999)).toBe(MAX_SIDEBAR_WIDTH);
		expect(clampSidebarWidth(310.4)).toBe(310);
		expect(clampSidebarWidth('bad')).toBe(DEFAULT_PINNED_SIDEBAR_WIDTH);
	});

	it('pins, moves across sides, selects, reorders, collapses and unpins panels cleanly', () => {
		let cfg = emptySidebarsConfig();
		cfg = pinPanelToSide(cfg, 'core:subjects', 'left');
		expect(cfg.left.panels).toEqual(['core:subjects']);
		expect(cfg.left.active).toBe('core:subjects');
		expect(pinnedSideOf(cfg, 'core:subjects')).toBe('left');

		cfg = pinPanelToSide(cfg, 'core:outline', 'left');
		expect(cfg.left.panels).toEqual(['core:subjects', 'core:outline']);
		expect(cfg.left.active).toBe('core:outline');

		cfg = reorderSidebarPanel(cfg, 'left', 'core:outline', 'core:subjects');
		expect(cfg.left.panels).toEqual(['core:outline', 'core:subjects']);

		cfg = toggleSidebarCollapsed(cfg, 'left');
		expect(cfg.left.collapsed).toBe(true);

		// Selecting a panel expands the collapsed sidebar.
		cfg = selectSidebarPanel(cfg, 'left', 'core:subjects');
		expect(cfg.left.collapsed).toBe(false);
		expect(cfg.left.active).toBe('core:subjects');

		// Moving a panel to the right side removes it from the left side.
		cfg = pinPanelToSide(cfg, 'core:outline', 'right');
		expect(cfg.left.panels).toEqual(['core:subjects']);
		expect(cfg.right.panels).toEqual(['core:outline']);
		expect(pinnedSideOf(cfg, 'core:outline')).toBe('right');

		cfg = setSidebarWidth(cfg, 'right', 360);
		expect(cfg.right.width).toBe(360);

		cfg = unpinPanel(cfg, 'core:outline');
		expect(cfg.right.panels).toEqual([]);
		expect(cfg.right.active).toBeNull();
		expect(pinnedSideOf(cfg, 'core:outline')).toBeNull();
	});

	it('deduplicates panels listed on both sides when reading saved config', () => {
		const parsed = parseSidebarsConfig({
			left: { panels: ['core:outline', 'core:outline'], active: 'core:outline', collapsed: false, width: 300 },
			right: { panels: ['core:outline', 'core:authorities'], active: 'core:outline', collapsed: true, width: 10 },
		});
		expect(parsed.left.panels).toEqual(['core:outline']);
		expect(parsed.right.panels).toEqual(['core:authorities']);
		expect(parsed.right.active).toBe('core:authorities');
		expect(parsed.right.width).toBe(MIN_SIDEBAR_WIDTH);
	});
});
