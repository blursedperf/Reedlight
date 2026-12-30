import { describe, expect, it } from 'vitest';
import {
	DEFAULT_PINNED_SIDEBAR_WIDTH,
	MAX_SIDEBAR_WIDTH,
	MIN_SIDEBAR_WIDTH,
	clampSidebarWidth,
	emptySidebarsConfig,
	parseJettyDock,
	parseSidebarsConfig,
	pinPlankToSide,
	pinnedSideOf,
	placeSidebarPlank,
	selectSidebarPlank,
	setSidebarWidth,
	toggleSidebarCollapsed,
	unpinPlank,
} from '../src/renderer/jetty/sidebars-model';

describe('Jetty sidebar model', () => {
	it('parses dock positions and clamps widths', () => {
		expect(parseJettyDock('left')).toBe('left');
		expect(parseJettyDock('right')).toBe('right');
		expect(parseJettyDock('top')).toBe('top');
		expect(parseJettyDock('bogus')).toBe('top');
		expect(clampSidebarWidth(50)).toBe(MIN_SIDEBAR_WIDTH);
		expect(clampSidebarWidth(9999)).toBe(MAX_SIDEBAR_WIDTH);
		expect(clampSidebarWidth(310.4)).toBe(310);
		expect(clampSidebarWidth('bad')).toBe(DEFAULT_PINNED_SIDEBAR_WIDTH);
	});

	it('pins, moves across sides, selects, reorders, collapses and unpins planks cleanly', () => {
		let cfg = emptySidebarsConfig();
		cfg = pinPlankToSide(cfg, 'core:trove', 'left');
		expect(cfg.left.planks).toEqual(['core:trove']);
		expect(cfg.left.active).toBe('core:trove');
		expect(pinnedSideOf(cfg, 'core:trove')).toBe('left');

		cfg = pinPlankToSide(cfg, 'core:outline', 'left');
		expect(cfg.left.planks).toEqual(['core:trove', 'core:outline']);
		expect(cfg.left.active).toBe('core:outline');

		cfg = placeSidebarPlank(cfg, 'left', 'core:trove', 1);
		expect(cfg.left.planks).toEqual(['core:outline', 'core:trove']);
		// One not pinned there changes nothing.
		expect(placeSidebarPlank(cfg, 'left', 'core:cite', 0)).toBe(cfg);

		cfg = toggleSidebarCollapsed(cfg, 'left');
		expect(cfg.left.collapsed).toBe(true);

		// Selecting a plank expands the collapsed sidebar.
		cfg = selectSidebarPlank(cfg, 'left', 'core:trove');
		expect(cfg.left.collapsed).toBe(false);
		expect(cfg.left.active).toBe('core:trove');

		// Moving a plank to the right side removes it from the left side.
		cfg = pinPlankToSide(cfg, 'core:outline', 'right');
		expect(cfg.left.planks).toEqual(['core:trove']);
		expect(cfg.right.planks).toEqual(['core:outline']);
		expect(pinnedSideOf(cfg, 'core:outline')).toBe('right');

		cfg = setSidebarWidth(cfg, 'right', 360);
		expect(cfg.right.width).toBe(360);

		cfg = unpinPlank(cfg, 'core:outline');
		expect(cfg.right.planks).toEqual([]);
		expect(cfg.right.active).toBeNull();
		expect(pinnedSideOf(cfg, 'core:outline')).toBeNull();
	});

	it('deduplicates planks listed on both sides when reading saved config', () => {
		const parsed = parseSidebarsConfig({
			left: { planks: ['core:outline', 'core:outline'], active: 'core:outline', collapsed: false, width: 300 },
			right: { planks: ['core:outline', 'core:authorities'], active: 'core:outline', collapsed: true, width: 10 },
		});
		expect(parsed.left.planks).toEqual(['core:outline']);
		expect(parsed.right.planks).toEqual(['core:authorities']);
		expect(parsed.right.active).toBe('core:authorities');
		expect(parsed.right.width).toBe(MIN_SIDEBAR_WIDTH);
	});
});
