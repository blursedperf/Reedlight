/** The Jetty's plank tabs: one for each plank, chosen, dragged to reorder and opened from the keyboard, with fades where they overflow. */
import { addTabFrame, frameBox, glideFrame, placeTabLine, setIcon } from '@reedlight/api';
import type { Jetty } from './jetty';

export function renderTabs(jetty: Jetty): void {
	const frameWas = frameBox(jetty.tabsEl);
	jetty.tabsEl.empty();
	jetty.app.jetty.orderedPlanks().forEach((p, i) => {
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
		// Drag a tab onto another to reorder, or (when docked at top) onto a window edge to pin it as a sidebar.
		tab.draggable = true;
		tab.addEventListener('dragstart', (e) => {
			jetty.draggingPlankId = p.id;
			e.dataTransfer?.setData('text/x-reedlight-plank', p.id);
			if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
			tab.addClass('is-dragging');
			if (!jetty.isSidebar) jetty.onPlankDragStart?.(p.id);
		});
		tab.addEventListener('dragend', () => {
			jetty.draggingPlankId = null;
			tab.removeClass('is-dragging');
			jetty.onPlankDragEnd?.();
		});
		tab.addEventListener('contextmenu', (e) => { if (!jetty.isSidebar) jetty.onTabContextMenu?.(e, p.id); });
		const isPlankDrag = (e: DragEvent) => !!jetty.draggingPlankId || !!e.dataTransfer?.types.includes('text/x-reedlight-plank');
		tab.addEventListener('dragenter', (e) => {
			if (!isPlankDrag(e)) return;
			e.preventDefault();
			if (jetty.draggingPlankId !== p.id) tab.addClass('is-drop-target');
		});
		tab.addEventListener('dragover', (e) => {
			if (!isPlankDrag(e)) return;
			e.preventDefault();
			if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
			if (jetty.draggingPlankId !== p.id) tab.addClass('is-drop-target');
		});
		tab.addEventListener('dragleave', (e) => { if (!tab.contains(e.relatedTarget as Node | null)) tab.removeClass('is-drop-target'); });
		tab.addEventListener('drop', (e) => {
			tab.removeClass('is-drop-target');
			const id = e.dataTransfer?.getData('text/x-reedlight-plank') || jetty.draggingPlankId;
			jetty.draggingPlankId = null;
			if (!id || id === p.id) return;
			e.preventDefault();
			e.stopPropagation();
			jetty.onPlankDragEnd?.();
			jetty.app.workspace.trigger('jetty-move-plank', id, p.id);
		});
		if (active) jetty.plankEl.setAttribute('aria-labelledby', tab.id);
	});
	// Docked at a side or on a phone the row scrolls: keep the chosen plank in view.
	if (jetty.isSidebar || document.body.hasClass('is-compact')) jetty.tabsEl.querySelector<HTMLElement>('.jetty-tab.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	updateTabsOverflow(jetty);
	glideFrame(jetty.tabsEl, frameWas);
}

/** Mark which ends of the plank row hide tabs, so only those ends fade (compact.css), and where its line is firm. */
export function updateTabsOverflow(jetty: Jetty): void {
	const s = jetty.tabsEl;
	const over = s.scrollWidth - s.clientWidth > 1;
	s.toggleClass('mod-overflowing', over);
	s.toggleClass('mod-hidden-start', over && s.scrollLeft > 1);
	s.toggleClass('mod-hidden-end', over && s.scrollLeft < s.scrollWidth - s.clientWidth - 1);
	placeTabLine(s, s);
}
