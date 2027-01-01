/** The Jetty's plank tabs: one for each plank, chosen, dragged to reorder and opened from the keyboard, with fades where they overflow. */
import { addTabFrame, frameBox, glideFrame, isColumn, placeTabLine, setIcon } from '@ragstone/api';
import type { Jetty } from './jetty';
import { startPlankDrag } from './plank-drag';

/** Plank tabs down the Jetty's side or along its top (Settings: Vertical plank tabs). A phone's are always along the top. */
export function syncTabSide(jetty: Jetty): void {
	const column = jetty.app.config.jettyVerticalTabs !== false && !document.body.hasClass('is-compact');
	jetty.el.toggleClass('has-side-tabs', column);
	jetty.tabsEl.toggleClass('is-column', column);
	jetty.tabsEl.setAttribute('aria-orientation', column ? 'vertical' : 'horizontal');
}

export function renderTabs(jetty: Jetty, glide = true): void {
	syncTabSide(jetty);
	const frameWas = glide ? frameBox(jetty.tabsEl) : null;
	const planks = jetty.app.jetty.orderedPlanks();
	const existing = Array.from(jetty.tabsEl.querySelectorAll<HTMLElement>(':scope > .jetty-tab'));
	const same = existing.length === planks.length && planks.every((p, i) => existing[i]!.dataset.plank === p.id && existing[i]!.title === p.title);
	if (same) {
		planks.forEach((p, i) => {
			const tab = existing[i]!;
			const active = p.id === jetty.plankId;
			tab.setAttribute('aria-selected', String(active));
			tab.tabIndex = active ? 0 : -1;
			tab.toggleClass('is-active', active);
			if (active) jetty.plankEl.setAttribute('aria-labelledby', tab.id);
		});
	} else {
		jetty.tabsEl.empty();
		planks.forEach((p, i) => {
			const active = p.id === jetty.plankId;
			const tab = jetty.tabsEl.createEl('button', {
				cls: 'jetty-tab',
				attr: { type: 'button', role: 'tab', id: `jetty-tab-${i}`, 'aria-selected': String(active), tabindex: active ? '0' : '-1', 'data-plank': p.id, title: p.title },
			});
			addTabFrame(tab);
			if (p.icon) setIcon(tab.createSpan({ cls: 'jetty-tab-icon' }), p.icon);
			tab.createSpan({ cls: 'jetty-tab-title', text: p.title });
			tab.toggleClass('is-active', active);
			tab.addEventListener('click', () => { jetty.showPlank(p.id); jetty.focusZone('tabs'); });
			// Drag a tab along the row to reorder (plank-drag.ts), or (when docked at top) onto a window edge to pin it as a sidebar.
			tab.draggable = true;
			tab.addEventListener('dragstart', (e) => {
				e.dataTransfer?.setData('text/x-ragstone-plank', p.id);
				if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
				startPlankDrag(tab, p.id, e);
				if (!jetty.isSidebar) jetty.onPlankDragStart?.(p.id);
			});
			tab.addEventListener('dragend', () => jetty.onPlankDragEnd?.());
			tab.addEventListener('contextmenu', (e) => { if (!jetty.isSidebar) jetty.onTabContextMenu?.(e, p.id); });
			if (active) jetty.plankEl.setAttribute('aria-labelledby', tab.id);
		});
	}
	// Docked at a side or on a phone the row scrolls: keep the chosen plank in view.
	if (jetty.isSidebar || isColumn(jetty.tabsEl) || document.body.hasClass('is-compact')) jetty.tabsEl.querySelector<HTMLElement>('.jetty-tab.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	updateTabsOverflow(jetty);
	glideFrame(jetty.tabsEl, frameWas);
}

/** Put plank `id` at `index` among the row's planks, itself not counted (a drop in the row). */
export function placePlank(jetty: Jetty, id: string, index: number): void {
	jetty.onPlankDragEnd?.();
	const others = jetty.app.jetty.orderedPlanks().map((p) => p.id);
	// The plank there now, whose place it takes: the move counts from where the plank was.
	const onto = others[Math.min(index, others.length - 1)];
	if (onto && onto !== id) jetty.app.workspace.trigger('jetty-move-plank', id, onto);
}

/** Mark which ends of the plank row hide tabs, so only those ends fade (compact.css), and where its line is firm. */
export function updateTabsOverflow(jetty: Jetty): void {
	const s = jetty.tabsEl;
	const over = !isColumn(s) && s.scrollWidth - s.clientWidth > 1;
	s.toggleClass('mod-overflowing', over);
	s.toggleClass('mod-hidden-start', over && s.scrollLeft > 1);
	s.toggleClass('mod-hidden-end', over && s.scrollLeft < s.scrollWidth - s.clientWidth - 1);
	placeTabLine(s, s);
}
