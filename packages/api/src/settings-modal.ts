import type { App } from './app';
import { FOCUSABLE, focusStop, nearestInDirection, usable } from './arrow-keys';
import { type ListedSetting, type SettingState, changeSetting, settingState } from './listed-settings';
import { Modal, type SettingTab, settingOf } from './ui';

/** A setting's name, without what is beside it (a command's section, on the Hotkeys page). */
function nameOf(el: Element | null): string {
	const own = [...(el?.childNodes ?? [])].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? '').join('').trim();
	return own || (el?.textContent?.trim() ?? '');
}

/** The settings dialog: core pages, then a page per plugin that has one. */
export class SettingsModal extends Modal {
	coreTabs: SettingTab[] = [];
	pluginTabs: SettingTab[] = [];
	private navEl: HTMLElement;
	private pageEl: HTMLElement;
	private current: SettingTab | null = null;
	private isOpen = false;
	private currentEl: HTMLElement;
	private searchEl: HTMLInputElement;
	private searching = false;
	/** The search was just emptied: the page comes back, and the keyboard stays in the search. */
	private clearing = false;
	/** Moving through the section tabs with the keyboard: the page must not steal focus from the tab. */
	private keepingNavFocus = false;
	private navItems = new Map<SettingTab, HTMLElement>();
	private navTabs: SettingTab[] = [];

	constructor(app: App) {
		super(app);
		this.modalEl.addClass('mod-settings');
		this.modalEl.removeAttribute('aria-labelledby');
		this.modalEl.setAttr('aria-label', 'Settings');
		this.titleEl.detach();
		const bar = this.contentEl.createDiv({ cls: 'settings-titlebar' });
		bar.createSpan({ text: 'Settings ›' });
		this.currentEl = bar.createSpan({ cls: 'settings-titlebar-current' });
		const wrap = this.contentEl.createDiv({ cls: 'vertical-tabs-container' });
		const side = wrap.createDiv({ cls: 'vertical-tab-sidebar' });
		this.searchEl = side.createEl('input', { cls: 'settings-search', attr: { type: 'search', placeholder: 'Search settings…', spellcheck: 'false', 'aria-label': 'Search settings' } });
		this.searchEl.addEventListener('input', () => this.search(this.searchEl.value));
		this.searchEl.addEventListener('keydown', (e) => {
			if (e.key === 'Escape' && this.searchEl.value) { e.preventDefault(); e.stopPropagation(); this.searchEl.value = ''; this.search(''); return; }
			if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
			if (!this.searchEl.value && !this.searching) {
				if (e.key === 'ArrowDown') {
					const first = this.shownTabs()[0];
					if (first) { e.preventDefault(); e.stopPropagation(); this.openTab(first, { keepNavFocus: true }); }
				} else if (e.key === 'ArrowRight' && !this.isHorizontalNav()) {
					if (this.enterPage()) { e.preventDefault(); e.stopPropagation(); }
				}
			}
		});
		this.navEl = side.createDiv({ cls: 'vertical-tab-header', attr: { role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': 'Settings sections' } });
		this.navEl.addEventListener('scroll', () => this.syncNavFade(), { passive: true });
		if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.syncNavFade()).observe(this.navEl);
		this.pageEl = wrap.createDiv({ cls: 'vertical-tab-content-container' });
		this.pageEl.addEventListener('keydown', (e) => {
			if (e.key !== 'ArrowLeft' || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
			if (this.isHorizontalNav() || this.searching || !this.current || document.querySelector('.menu')) return;
			const from = e.target;
			if (!(from instanceof HTMLElement) || from.closest('textarea, [contenteditable=""], [contenteditable="true"], [role="slider"]')) return;
			if (from instanceof HTMLInputElement) {
				if (/^(radio|date|time|month|week|datetime-local|range)$/.test(from.type)) return;
				if (!/^(checkbox|button|submit|reset|color)$/.test(from.type) && from.value) return;
			}
			const row = from.closest<HTMLElement>('.setting-item');
			const sameRow = row ? Array.from(row.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(usable) : [];
			if (nearestInDirection(from, sameRow, 'ArrowLeft')) return;
			const item = this.navItems.get(this.current);
			if (item) { e.preventDefault(); e.stopPropagation(); focusStop(item); }
		});
	}

	/** Add one of Ragstone's own pages: last, or just above the page with the id `before`. */
	addCoreTab(tab: SettingTab, before?: string): void {
		const at = this.coreTabs.findIndex((t) => t.id === before);
		this.coreTabs.splice(at < 0 ? this.coreTabs.length : at, 0, tab);
		if (this.isOpen) this.renderNav();
	}

	addSettingTab(tab: SettingTab): void {
		this.pluginTabs.push(tab);
		if (this.isOpen) this.renderNav();
	}

	removeSettingTab(tab: SettingTab): void {
		this.pluginTabs = this.pluginTabs.filter((t) => t !== tab);
		if (this.current === tab) { tab.hide(); this.current = null; if (this.isOpen) this.openTab(this.coreTabs[0]!); }
		if (this.isOpen) this.renderNav();
	}

	private isHorizontalNav(): boolean {
		return document.body.classList.contains('is-compact');
	}

	private shownGroups(): [string, SettingTab[]][] {
		const groups: [string, SettingTab[]][] = [
			['Options', this.coreTabs.filter((t) => t.shown())],
			['Plugin options', [...this.pluginTabs].filter((t) => t.shown()).sort((a, b) => a.name.localeCompare(b.name))],
		];
		return groups.filter(([, tabs]) => tabs.length > 0);
	}

	private shownTabs(): SettingTab[] {
		return this.shownGroups().flatMap(([, tabs]) => tabs);
	}

	private enterPage(): boolean {
		const first = Array.from(this.pageEl.querySelectorAll<HTMLElement>(FOCUSABLE)).find(usable);
		if (!first) return false;
		focusStop(first);
		return true;
	}

	private stepTab(current: SettingTab, by: 1 | -1): void {
		const tabs = this.shownTabs();
		const at = tabs.indexOf(current);
		const nextIndex = at + by;
		if (nextIndex < 0) {
			if (!this.isHorizontalNav()) this.searchEl.focus();
			return;
		}
		const next = tabs[nextIndex];
		if (next) this.openTab(next, { keepNavFocus: true });
	}

	private onNavKey(tab: SettingTab, e: KeyboardEvent): void {
		if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		const horizontal = this.isHorizontalNav();
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			this.openTab(tab, { keepNavFocus: true });
			return;
		}
		if (e.key === 'Home' || e.key === 'End') {
			const tabs = this.shownTabs();
			const target = e.key === 'Home' ? tabs[0] : tabs[tabs.length - 1];
			if (target) { e.preventDefault(); this.openTab(target, { keepNavFocus: true }); }
			return;
		}
		if (horizontal ? (e.key === 'ArrowRight' || e.key === 'ArrowLeft') : (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
			e.preventDefault();
			e.stopPropagation();
			this.stepTab(tab, (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? 1 : -1);
			return;
		}
		if (horizontal ? e.key === 'ArrowDown' : e.key === 'ArrowRight') {
			if (this.enterPage()) { e.preventDefault(); e.stopPropagation(); }
			return;
		}
		if (horizontal && e.key === 'ArrowUp') {
			e.preventDefault();
			e.stopPropagation();
			this.searchEl.focus();
		}
	}

	private syncNavFade(): void {
		const el = this.navEl;
		const over = this.isHorizontalNav() && el.scrollWidth - el.clientWidth > 1;
		el.toggleClass('mod-hidden-start', over && el.scrollLeft > 1);
		el.toggleClass('mod-hidden-end', over && el.scrollLeft < el.scrollWidth - el.clientWidth - 1);
	}

	private renderNav() {
		const groups = this.shownGroups();
		const tabs = groups.flatMap(([, list]) => list);
		this.navEl.setAttr('aria-orientation', this.isHorizontalNav() ? 'horizontal' : 'vertical');
		const activeTab = !this.searching ? this.current : null;
		const stopTab = activeTab ?? (this.current && tabs.includes(this.current) ? this.current : tabs[0] ?? null);
		const same = tabs.length === this.navTabs.length && tabs.every((t, i) => this.navTabs[i] === t && this.navItems.get(t)?.textContent === t.name);
		if (same) {
			for (const t of tabs) {
				const item = this.navItems.get(t)!;
				const active = t === activeTab;
				item.toggleClass('is-active', active);
				item.setAttr('aria-selected', String(active));
				item.tabIndex = t === stopTab ? 0 : -1;
			}
			if (this.isHorizontalNav() && activeTab) this.navItems.get(activeTab)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
			this.syncNavFade();
			return;
		}
		const focusedTab = tabs.find((t) => this.navItems.get(t) === document.activeElement) ?? null;
		this.navEl.empty();
		this.navItems.clear();
		this.navTabs = tabs;
		for (const [title, list] of groups) {
			this.navEl.createDiv({ cls: 'vertical-tab-header-group-title', text: title });
			for (const t of list) {
				const active = t === activeTab;
				const item = this.navEl.createDiv({
					cls: 'vertical-tab-nav-item',
					text: t.name,
					attr: { role: 'tab', tabindex: t === stopTab ? '0' : '-1', 'aria-selected': String(active) },
				});
				if (active) item.addClass('is-active');
				this.navItems.set(t, item);
				item.addEventListener('click', () => this.openTab(t));
				item.addEventListener('keydown', (e) => this.onNavKey(t, e));
			}
		}
		if (focusedTab) this.navItems.get(focusedTab)?.focus({ preventScroll: true });
		if (this.isHorizontalNav() && activeTab) this.navItems.get(activeTab)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		this.syncNavFade();
	}

	/** Draw a page out of sight, give its settings to `read`, and clear it away. Not while the dialog is open. */
	private offScreen<T>(tab: SettingTab, read: (rows: HTMLElement[]) => T): T | undefined {
		tab.containerEl.empty();
		try { tab.display(); } catch { console.error(`Settings page ${tab.name} failed`); return undefined; }
		try { return read([...tab.containerEl.querySelectorAll<HTMLElement>('.setting-item:not(.setting-item-heading):not(.mod-buttons)')]); } finally {
			try { tab.hide(); } catch { /* nothing to undo */ }
			tab.containerEl.empty();
		}
	}

	/** The settings on a page, as its rows say them. */
	private listed(tab: SettingTab, rows: HTMLElement[]): ListedSetting[] {
		const seen = new Map<string, number>();
		const out: ListedSetting[] = [];
		for (const row of rows) {
			const name = nameOf(row.querySelector('.setting-item-name'));
			if (!name) continue;
			const at = seen.get(name) ?? 0;
			seen.set(name, at + 1);
			out.push({ tabId: tab.id, tabName: tab.name, name, at, desc: row.querySelector('.setting-item-description')?.textContent?.trim() ?? '', state: settingState(settingOf(row)) });
		}
		return out;
	}

	/** Every setting by page, for the Jetty's search. Empty while the dialog is open. */
	listSettings(): ListedSetting[] {
		if (this.isOpen) return [];
		return [...this.coreTabs, ...this.pluginTabs].filter((t) => t.shown()).flatMap((tab) => this.offScreen(tab, (rows) => this.listed(tab, rows)) ?? []);
	}

	/** A listed setting as it is now, first changed to what `change` answers, if given. Null if it is no longer there. */
	readSetting(s: ListedSetting, change?: (now: SettingState) => SettingState['value']): ListedSetting | null {
		const tab = [...this.coreTabs, ...this.pluginTabs].find((t) => t.id === s.tabId && t.shown());
		if (this.isOpen || !tab) return null;
		return this.offScreen(tab, (rows) => {
			const now = () => this.listed(tab, rows).find((x) => x.name === s.name && x.at === s.at) ?? null;
			const state = change && now()?.state;
			if (state) changeSetting(rows.map(settingOf).filter((x) => x && nameOf(x.nameEl) === s.name)[s.at], change(state));
			return now();
		}) ?? null;
	}

	/**
	 * Show the settings of every page whose name or description has all the words of `query`, grouped
	 * by page. The rows are the pages' own, so their controls work as usual.
	 */
	search(query: string): void {
		const words = query.toLowerCase().split(/\s+/).filter(Boolean);
		if (words.length === 0) {
			if (!this.searching) return;
			this.searching = false;
			this.clearing = true;
			this.openTab(this.current ?? this.coreTabs[0]!);
			this.clearing = false;
			return;
		}
		this.searching = true;
		if (this.searchEl.value !== query) this.searchEl.value = query;
		this.current?.hide();
		this.pageEl.empty();
		this.pageEl.scrollTop = 0;
		this.renderNav();
		this.currentEl.setText(`Search: ${query.trim()}`);
		const results = this.pageEl.createDiv({ cls: 'vertical-tab-content settings-search-results' });
		let found = 0;
		for (const tab of [...this.coreTabs, ...[...this.pluginTabs].sort((a, b) => a.name.localeCompare(b.name))].filter((t) => t.shown())) {
			tab.containerEl.empty();
			try { tab.display(); } catch (e) { console.error(`Settings page ${tab.name} failed`, e); continue; }
			const rows = [...tab.containerEl.querySelectorAll<HTMLElement>('.setting-item:not(.setting-item-heading):not(.mod-buttons)')].filter((row) => {
				const text = `${row.querySelector('.setting-item-name')?.textContent ?? ''} ${row.querySelector('.setting-item-description')?.textContent ?? ''}`.toLowerCase();
				return words.every((w) => text.includes(w));
			});
			if (rows.length === 0) continue;
			found += rows.length;
			const head = results.createDiv({ cls: 'setting-item setting-item-heading settings-search-group' });
			const name = head.createDiv({ cls: 'setting-item-info' }).createDiv({ cls: 'setting-item-name', text: tab.name, attr: { role: 'button', tabindex: '0' } });
			const openGroup = () => { this.searchEl.value = ''; this.searching = false; this.openTab(tab); };
			name.addEventListener('click', openGroup);
			name.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openGroup(); } });
			for (const row of rows) results.appendChild(row);
		}
		if (found === 0) results.createDiv({ cls: 'settings-search-empty', text: `No settings match “${query.trim()}”.` });
	}

	/** The keyboard to a page's field once the page is drawn; not while searching or stepping through section tabs. */
	focusField(el: HTMLElement): void {
		if (!this.searching && !this.clearing && !this.keepingNavFocus) window.setTimeout(() => el.focus(), 0);
	}

	openTab(tab: SettingTab, opts: { keepNavFocus?: boolean } = {}): void {
		if (opts.keepNavFocus && tab === this.current && !this.searching && this.pageEl.contains(tab.containerEl)) {
			const item = this.navItems.get(tab);
			if (item) focusStop(item);
			return;
		}
		if (this.searching) { this.searching = false; this.searchEl.value = ''; }
		this.current?.hide();
		this.current = tab;
		this.pageEl.empty();
		this.pageEl.scrollTop = 0;
		this.pageEl.appendChild(tab.containerEl);
		tab.containerEl.empty();
		this.keepingNavFocus = !!opts.keepNavFocus;
		try {
			tab.display();
		} finally {
			this.keepingNavFocus = false;
		}
		this.currentEl.setText(tab.name);
		this.renderNav();
		if (opts.keepNavFocus) {
			const item = this.navItems.get(tab);
			if (item) focusStop(item);
		} else {
			this.navItems.get(tab)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		}
	}

	openTabById(id: string): void {
		const tab = [...this.coreTabs, ...this.pluginTabs].find((t) => t.id === id && t.shown());
		if (!this.isOpen) this.open();
		if (tab) this.openTab(tab);
	}

	override onOpen(): void {
		this.isOpen = true;
		this.searchEl.value = '';
		this.searching = false;
		this.renderNav();
		this.openTab(this.current?.shown() ? this.current : this.coreTabs[0]!);
		// On a touch screen, the section's tab rather than the search box: a focused field brings up the on-screen
		// keyboard, which hides half the settings before anything is asked for.
		if (document.body.classList.contains('is-touch')) this.navEl.querySelector<HTMLElement>('.vertical-tab-nav-item.is-active')?.focus({ preventScroll: true });
	}

	override onClose(): void {
		this.isOpen = false;
		this.current?.hide();
		this.app.trigger('settings-closed');
	}
}
