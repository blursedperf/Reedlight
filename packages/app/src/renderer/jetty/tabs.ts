/** The Jetty's slab tabs: one for each slab, chosen, dragged to reorder and opened from the keyboard, with fades where they overflow. */
import { addTabFrame, frameBox, glideFrame, placeTabLine, setIcon } from '@ragstone/api';
import type { Jetty } from './jetty';

export function renderTabs(jetty: Jetty): void {
	const frameWas = frameBox(jetty.tabsEl);
	jetty.tabsEl.empty();
	jetty.app.jetty.orderedSlabs().forEach((p, i) => {
		const active = p.id === jetty.slabId;
		const tab = jetty.tabsEl.createEl('button', {
			cls: 'jetty-tab',
			attr: { type: 'button', role: 'tab', id: `jetty-tab-${i}`, 'aria-selected': String(active), tabindex: active ? '0' : '-1', 'data-slab': p.id, title: p.title },
		});
		addTabFrame(tab);
		if (p.icon) setIcon(tab.createSpan({ cls: 'jetty-tab-icon' }), p.icon);
		tab.createSpan({ cls: 'jetty-tab-title', text: p.title });
		tab.toggleClass('is-active', active);
		tab.addEventListener('click', () => { jetty.showSlab(p.id); jetty.focusZone('tabs'); });
		// Drag a tab onto another to reorder, or (when docked at top) onto a window edge to pin it as a sidebar.
		tab.draggable = true;
		tab.addEventListener('dragstart', (e) => {
			jetty.draggingSlabId = p.id;
			e.dataTransfer?.setData('text/x-ragstone-slab', p.id);
			if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
			tab.addClass('is-dragging');
			if (!jetty.isSidebar) jetty.onSlabDragStart?.(p.id);
		});
		tab.addEventListener('dragend', () => {
			jetty.draggingSlabId = null;
			tab.removeClass('is-dragging');
			jetty.onSlabDragEnd?.();
		});
		tab.addEventListener('contextmenu', (e) => { if (!jetty.isSidebar) jetty.onTabContextMenu?.(e, p.id); });
		const isSlabDrag = (e: DragEvent) => !!jetty.draggingSlabId || !!e.dataTransfer?.types.includes('text/x-ragstone-slab');
		tab.addEventListener('dragenter', (e) => {
			if (!isSlabDrag(e)) return;
			e.preventDefault();
			if (jetty.draggingSlabId !== p.id) tab.addClass('is-drop-target');
		});
		tab.addEventListener('dragover', (e) => {
			if (!isSlabDrag(e)) return;
			e.preventDefault();
			if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
			if (jetty.draggingSlabId !== p.id) tab.addClass('is-drop-target');
		});
		tab.addEventListener('dragleave', (e) => { if (!tab.contains(e.relatedTarget as Node | null)) tab.removeClass('is-drop-target'); });
		tab.addEventListener('drop', (e) => {
			tab.removeClass('is-drop-target');
			const id = e.dataTransfer?.getData('text/x-ragstone-slab') || jetty.draggingSlabId;
			jetty.draggingSlabId = null;
			if (!id || id === p.id) return;
			e.preventDefault();
			e.stopPropagation();
			jetty.onSlabDragEnd?.();
			jetty.app.workspace.trigger('jetty-move-slab', id, p.id);
		});
		if (active) jetty.slabEl.setAttribute('aria-labelledby', tab.id);
	});
	// Docked at a side or on a phone the row scrolls: keep the chosen slab in view.
	if (jetty.isSidebar || document.body.hasClass('is-compact')) jetty.tabsEl.querySelector<HTMLElement>('.jetty-tab.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	updateTabsOverflow(jetty);
	glideFrame(jetty.tabsEl, frameWas);
}

/** Mark which ends of the slab row hide tabs, so only those ends fade (compact.css), and where its line is firm. */
export function updateTabsOverflow(jetty: Jetty): void {
	const s = jetty.tabsEl;
	const over = s.scrollWidth - s.clientWidth > 1;
	s.toggleClass('mod-overflowing', over);
	s.toggleClass('mod-hidden-start', over && s.scrollLeft > 1);
	s.toggleClass('mod-hidden-end', over && s.scrollLeft < s.scrollWidth - s.clientWidth - 1);
	placeTabLine(s, s);
}
