import { describe, expect, it } from 'vitest';
import {
	DEFAULT_PINNED_SIDEBAR_WIDTH,
	MAX_SIDEBAR_WIDTH,
	MIN_SIDEBAR_WIDTH,
	clampSidebarWidth,
	emptySidebarsConfig,
	parseJettyDock,
	parseSidebarsConfig,
	pinSlabToSide,
	pinnedSideOf,
	reorderSidebarSlab,
	selectSidebarSlab,
	setSidebarWidth,
	toggleSidebarCollapsed,
	unpinSlab,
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

	it('pins, moves across sides, selects, reorders, collapses and unpins slabs cleanly', () => {
		let cfg = emptySidebarsConfig();
		cfg = pinSlabToSide(cfg, 'core:trove', 'left');
		expect(cfg.left.slabs).toEqual(['core:trove']);
		expect(cfg.left.active).toBe('core:trove');
		expect(pinnedSideOf(cfg, 'core:trove')).toBe('left');

		cfg = pinSlabToSide(cfg, 'core:outline', 'left');
		expect(cfg.left.slabs).toEqual(['core:trove', 'core:outline']);
		expect(cfg.left.active).toBe('core:outline');

		cfg = reorderSidebarSlab(cfg, 'left', 'core:outline', 'core:trove');
		expect(cfg.left.slabs).toEqual(['core:outline', 'core:trove']);

		cfg = toggleSidebarCollapsed(cfg, 'left');
		expect(cfg.left.collapsed).toBe(true);

		// Selecting a slab expands the collapsed sidebar.
		cfg = selectSidebarSlab(cfg, 'left', 'core:trove');
		expect(cfg.left.collapsed).toBe(false);
		expect(cfg.left.active).toBe('core:trove');

		// Moving a slab to the right side removes it from the left side.
		cfg = pinSlabToSide(cfg, 'core:outline', 'right');
		expect(cfg.left.slabs).toEqual(['core:trove']);
		expect(cfg.right.slabs).toEqual(['core:outline']);
		expect(pinnedSideOf(cfg, 'core:outline')).toBe('right');

		cfg = setSidebarWidth(cfg, 'right', 360);
		expect(cfg.right.width).toBe(360);

		cfg = unpinSlab(cfg, 'core:outline');
		expect(cfg.right.slabs).toEqual([]);
		expect(cfg.right.active).toBeNull();
		expect(pinnedSideOf(cfg, 'core:outline')).toBeNull();
	});

	it('deduplicates slabs listed on both sides when reading saved config', () => {
		const parsed = parseSidebarsConfig({
			left: { slabs: ['core:outline', 'core:outline'], active: 'core:outline', collapsed: false, width: 300 },
			right: { slabs: ['core:outline', 'core:authorities'], active: 'core:outline', collapsed: true, width: 10 },
		});
		expect(parsed.left.slabs).toEqual(['core:outline']);
		expect(parsed.right.slabs).toEqual(['core:authorities']);
		expect(parsed.right.active).toBe('core:authorities');
		expect(parsed.right.width).toBe(MIN_SIDEBAR_WIDTH);
	});
});
