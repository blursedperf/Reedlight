import type { App } from './app';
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
			if (e.key === 'Escape' && this.searchEl.value) { e.preventDefault(); e.stopPropagation(); this.searchEl.value = ''; this.search(''); }
		});
		this.navEl = side.createDiv({ cls: 'vertical-tab-header', attr: { role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': 'Settings sections' } });
		this.pageEl = wrap.createDiv({ cls: 'vertical-tab-content-container' });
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

	private renderNav() {
		this.navEl.empty();
		const group = (title: string, tabs: SettingTab[]) => {
			tabs = tabs.filter((t) => t.shown());
			if (!tabs.length) return;
			this.navEl.createDiv({ cls: 'vertical-tab-header-group-title', text: title });
			for (const t of tabs) {
				const active = t === this.current && !this.searching;
				const item = this.navEl.createDiv({ cls: 'vertical-tab-nav-item', text: t.name, attr: { role: 'tab', tabindex: '0', 'aria-selected': String(active) } });
				if (active) item.addClass('is-active');
				item.addEventListener('click', () => this.openTab(t));
				item.addEventListener('keydown', (e) => {
					if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.openTab(t); return; }
					if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
						// Past the first, the search field above; the last is the last (arrows-everywhere.ts).
						const items = Array.from(this.navEl.querySelectorAll<HTMLElement>('.vertical-tab-nav-item'));
						const next = items[items.indexOf(item) + (e.key === 'ArrowDown' ? 1 : -1)];
						if (next) { e.preventDefault(); next.focus(); }
					}
				});
			}
		};
		group('Options', this.coreTabs);
		group('Plugin options', [...this.pluginTabs].sort((a, b) => a.name.localeCompare(b.name)));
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

	/** The keyboard to a page's field once the page is drawn; not while searching, which draws every page as each letter is typed. */
	focusField(el: HTMLElement): void {
		if (!this.searching && !this.clearing) window.setTimeout(() => el.focus(), 0);
	}

	openTab(tab: SettingTab): void {
		if (this.searching) { this.searching = false; this.searchEl.value = ''; }
		this.current?.hide();
		this.current = tab;
		this.pageEl.empty();
		this.pageEl.scrollTop = 0;
		this.pageEl.appendChild(tab.containerEl);
		tab.containerEl.empty();
		tab.display();
		this.currentEl.setText(tab.name);
		this.renderNav();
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
