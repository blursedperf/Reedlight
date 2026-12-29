/**
 * The Jetty: a tray that drops from the top of the window with search, commands and slabs, all from
 * the keyboard. Peek overlays the editor and keeps focus until dismissed; pinned docks above the editor.
 * It replaced the sidebars in Phase 6 (docs/jetty/PLAN.md).
 */
import type { EditorView } from '@codemirror/view';
import {
	type App, type JettySlab, type JettySlabUI, type SearchResult,
	MarkdownView, Notice, contextSlab, formatHotkey, setIcon, topModal,
} from '@ragstone/api';

import { FocusMemory } from './focus-memory';
import { buildJetty } from './build';
import { type Zone, focusZone, onKey } from './keys';
import { JettyResults } from './results';
import { applyDock, applyDockFromConfig, listenAtTabEdges, railKeys, restoreSidebarIfOpen, setDock, showDockMenu, syncSidebarRail } from './docking';
import { renderTabs, updateTabsOverflow } from './tabs';
import { applyHeight, applySidebarWidth, resize, resizeKeys, startResize, syncScrollFades, updateScrollFade } from './sizing';
import { empty, row, section } from './slabs/common';
import { type JettyDock, parseJettyDock } from './sidebars-model';
import { revealInList } from './render';
import { findSlabFocus } from './slab-keys';

export interface ActionItem { title: string; icon?: string; run: () => unknown }

export class Jetty {
	readonly el: HTMLElement;
	private containerEl: HTMLElement;
	handleEl: HTMLElement;
	handleIconEl: HTMLElement;
	railEl: HTMLElement;
	railBtn: HTMLElement;
	railTabsEl: HTMLElement;
	inputEl: HTMLInputElement;
	prefixEl: HTMLElement;
	dockBtn: HTMLElement;
	private modeBtn: HTMLElement;
	closeBtn: HTMLElement;
	tabsEl: HTMLElement;
	resultsEl: HTMLElement;
	slabEl: HTMLElement;
	liveEl: HTMLElement;
	resizeEl: HTMLElement;

	/** Optional callbacks used by the pinned-slab sidebars manager (sidebars.ts). */
	onSlabRefresh: (() => void) | null = null;
	onSlabDragStart: ((slabId: string) => void) | null = null;
	onSlabDragEnd: (() => void) | null = null;
	onTabContextMenu: ((e: MouseEvent, slabId: string) => void) | null = null;
	onDockChange: ((dock: JettyDock) => void) | null = null;

	/** The slab whose tab is being dragged (tabs.ts). */
	draggingSlabId: string | null = null;

	opened = false;
	/** The search results and a result's actions, and the prefixes (results.ts). */
	readonly results = new JettyResults(this);
	slabId: string;
	/** The slab on screen (not hidden behind search results), if any. */
	get shownSlabId(): string | null { return this.slabEl.hasAttribute('hidden') ? null : this.shownSlab?.id ?? null; }
	private slabFocus: string | undefined;
	private shownSlab: JettySlab | null = null;
	/** Where the keyboard was before the Jetty took it, to go back to (focus-memory.ts). */
	readonly focusMemory = new FocusMemory(this);
	seq = 0;
	/** "Show all" of one group. */
	only: string | null = null;
	/** The index of the slab row that last had the keyboard (to return to it after a dialog). */
	private lastSlabRow = -1;
	/** A list a slab or action asked to show ("Notes citing Mabo"); Esc returns. */
	custom: { title: string; items: SearchResult[]; onBack?: () => void; stay?: boolean } | null = null;
	private detach: (() => void)[] = [];

	constructor(readonly app: App) {
		const parts = buildJetty();
		const container = parts.containerEl;
		this.containerEl = container;
		this.handleEl = parts.handleEl;
		this.handleIconEl = parts.handleIconEl;
		this.railEl = parts.railEl;
		this.railBtn = parts.railBtn;
		this.railTabsEl = parts.railTabsEl;
		this.el = parts.el;
		this.prefixEl = parts.prefixEl;
		this.inputEl = parts.inputEl;
		this.dockBtn = parts.dockBtn;
		this.modeBtn = parts.modeBtn;
		this.closeBtn = parts.closeBtn;
		this.tabsEl = parts.tabsEl;
		this.resultsEl = parts.resultsEl;
		this.slabEl = parts.slabEl;
		this.resizeEl = parts.resizeEl;
		this.liveEl = parts.liveEl;
		const { handleBtn, handleKeyEl } = parts;
		const syncHandleTitle = () => {
			const k = this.shortcutText();
			handleBtn.title = k ? `Open or close the Jetty (${k})` : 'Open or close the Jetty';
			handleBtn.setAttribute('aria-label', handleBtn.title);
			handleBtn.dataset.shortcut = k;
			handleKeyEl.setText(k);
			handleKeyEl.toggle(!!k);
		};
		syncHandleTitle();
		handleBtn.addEventListener('click', () => { if (this.opened) this.close(true); else this.open(); });
		// ↓ from the handle to the tabs below it; ↑ from a tab (the workspace's ragstone-tabs-up) to the Jetty: its search
		// field when it is open along the top, else this handle.
		handleBtn.addEventListener('keydown', (e) => {
			if (e.key !== 'ArrowDown' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
			const leaf = this.app.workspace.getMostRecentLeaf?.() ?? this.app.workspace.activeLeaf;
			const tab = (leaf as { tabHeaderEl?: HTMLElement } | null)?.tabHeaderEl;
			if (tab && tab.getClientRects().length) { e.preventDefault(); tab.focus(); }
		});
		listenAtTabEdges(this, handleBtn);

		this.railBtn.addEventListener('click', () => this.open());
		this.railEl.addEventListener('keydown', (e) => railKeys(this, e));

		this.prefixEl.addEventListener('click', () => this.results.showPrefixMenu());
		this.dockBtn.addEventListener('click', () => showDockMenu(this));
		this.modeBtn.addEventListener('click', () => this.toggleMode());
		this.closeBtn.addEventListener('click', () => this.close(true));

		this.tabsEl.addEventListener('scroll', () => updateTabsOverflow(this), { passive: true });
		const onResize = () => updateTabsOverflow(this);
		window.addEventListener('resize', onResize);
		this.detach.push(() => window.removeEventListener('resize', onResize));
		this.resultsEl.addEventListener('scroll', () => updateScrollFade(this, this.resultsEl), { passive: true });
		this.slabEl.addEventListener('scroll', () => updateScrollFade(this, this.slabEl), { passive: true });

		container.prepend(this.handleEl, this.el);
		container.addClass('has-jetty');
		this.slabId = String(app.config.jettySlab || 'core:outline');
		this.applyMode();
		applyDock(this);
		applyHeight(this);
		this.applyWidth();
		applySidebarWidth(this);

		this.inputEl.addEventListener('input', () => {
			if (this.results.allActions) {
				const q = this.inputEl.value.trim().toLowerCase();
				this.results.actions = q ? this.results.allActions.filter((a) => a.title.toLowerCase().includes(q)) : this.results.allActions;
				this.results.renderActions();
				return;
			}
			this.results.actions = null;
			this.results.actionsOf = null;
			if (!this.inputEl.value) this.only = null;
			void this.results.update();
		});
		this.el.addEventListener('keydown', (e) => onKey(this, e));
		this.el.addEventListener('focusin', (e) => {
			app.jettyOpen = true;
			const rows = Array.from(this.slabEl.querySelectorAll('[data-jetty-item]'));
			const i = rows.indexOf(e.target as Element);
			if (i >= 0) this.lastSlabRow = i;
		});
		this.el.addEventListener('focusout', () => window.setTimeout(() => this.onFocusOut(), 0));
		this.resizeEl.addEventListener('pointerdown', (e) => startResize(this, e));
		this.resizeEl.addEventListener('keydown', (e) => resizeKeys(this, e));
		document.addEventListener('mousedown', this.onOutsideMouseDown, true);
		this.detach.push(() => document.removeEventListener('mousedown', this.onOutsideMouseDown, true));
		this.results.describePrefixes();
		const ref = app.jetty.on('changed', () => {
			this.results.describePrefixes();
			if (this.opened) {
				const visible = app.jetty.orderedSlabs();
				if (visible.length && !visible.some((p) => p.id === this.slabId) && !this.inputEl.value.trim() && !this.custom && !this.results.actions) {
					this.slabId = visible[0]!.id;
					void this.results.update();
				}
				renderTabs(this);
			} else {
				syncSidebarRail(this);
			}
		});
		this.detach.push(() => app.jetty.offref(ref));
		// The Jetty key can be changed (Settings → Hotkeys): keep the handle tooltip in sync.
		const keys = app.on('hotkeys-changed', (id: string) => {
			if (id !== 'app:jetty') return;
			syncHandleTitle();
		});
		this.detach.push(() => app.offref(keys));
	}

	get isOpen(): boolean { return this.opened; }

	dismissHint(): void {
		if (!this.app.config.jettyHintSeen) void this.app.setConfig('jettyHintSeen', true);
	}
	get mode(): 'peek' | 'pinned' { return this.app.config.jettyMode === 'pinned' ? 'pinned' : 'peek'; }
	get dock(): JettyDock { return parseJettyDock(this.app.config.jettyDock); }
	/** The top tray's width: the readable line length (the default), or the whole window. */
	get width(): 'readable' | 'window' { return this.app.config.jettyWidth === 'window' ? 'window' : 'readable'; }

	/** Narrow the top tray to the readable line length, or widen it to the window. */
	setWidth(width: 'readable' | 'window'): void {
		void this.app.setConfig('jettyWidth', width);
		this.applyWidth(width);
	}

	applyWidth(width = this.width): void {
		this.el.toggleClass('is-window-width', width === 'window');
	}
	get isSidebar(): boolean { return this.dock !== 'top'; }
	/** The slab currently selected in the Jetty (for "Pin current slab to sidebar"). */
	get activeSlabId(): string { return this.slabId; }

	destroy(): void {
		if (this.opened) this.close(true);
		this.focusMemory.saved = null;
		for (const d of this.detach) d();
		this.el.remove();
		this.railEl.remove();
		this.handleEl.remove();
		this.containerEl.removeClass('has-jetty');
		this.app.jettyOpen = false;
	}

	private shortcutText(): string {
		const cmd = this.app.commands.findCommand('app:jetty');
		const key = cmd ? this.app.commands.hotkeysFor(cmd)[0] : undefined;
		return key ? formatHotkey(key) : '';
	}

	// -----------------------------------------------------------------------------------------------
	// Opening and closing

	/** The Jetty key (Super+J unless changed): open (on the slab the cursor suggests), focus it when pinned/sidebar elsewhere, or close/collapse. */
	toggle(): void {
		if (!this.opened) this.open();
		else if ((this.mode === 'pinned' || this.isSidebar) && !this.el.contains(document.activeElement)) focusZone(this, 'input');
		else this.close(true);
	}

	/**
	 * Open, with the cursor in the input (unless `focus` is false: a phone's Jetty button, so no keyboard rises
	 * and the slabs can be scrolled; tapping the search field brings it). Returns how long it took (ms).
	 */
	open(opts: { slab?: string; query?: string; focus?: boolean } = {}): number {
		const t0 = performance.now();
		if (!this.app.config.jettyHintSeen) this.dismissHint();
		if (!this.opened) this.focusMemory.saveFocus();
		let slab = opts.slab;
		this.slabFocus = undefined;
		const visibleIds = new Set(this.app.jetty.orderedSlabs().map((p) => p.id));
		if (!slab && this.focusMemory.saved?.cm) {
			const cm = this.focusMemory.saved.cm;
			const head = cm.state.selection.main.head;
			const line = cm.state.doc.lineAt(head);
			const ctx = contextSlab(line.text, head - line.from);
			if (ctx?.slab === 'cite' && visibleIds.has('core:cite')) slab = 'core:cite';
			else if (ctx?.slab === 'authorities' && visibleIds.has('core:authorities')) { slab = 'core:authorities'; this.slabFocus = ctx.focus; }
		}
		if (slab && this.app.jetty.slabs.has(slab)) this.slabId = slab;
		if (!this.app.jetty.slabs.has(this.slabId) || (!slab && visibleIds.size > 0 && !visibleIds.has(this.slabId))) {
			this.slabId = this.app.jetty.orderedSlabs()[0]?.id ?? '';
		}
		this.opened = true;
		window.clearTimeout(this.hiding);
		this.el.removeClass('is-closing');
		this.el.inert = false;
		this.el.removeAttribute('hidden');
		this.el.addClass('is-open');
		this.handleEl.addClass('is-open');
		syncSidebarRail(this);
		if (this.isSidebar && this.app.config.jettySidebarOpen !== true) void this.app.setConfig('jettySidebarOpen', true);
		this.inputEl.value = opts.query ?? '';
		this.only = null;
		this.custom = null;
		this.results.actions = null;
		this.results.allActions = null;
		this.results.savedQuery = null;
		this.results.actionsOf = null;
		renderTabs(this);
		void this.results.update();
		if (opts.focus !== false) this.inputEl.focus();
		else if (this.focusMemory.saved) {
			// The keyboard goes; the note gets it back on closing only if it was being written in.
			if (!this.focusMemory.saved.cm?.hasFocus) this.focusMemory.saved.quiet = true;
			(document.activeElement as HTMLElement | null)?.blur();
		}
		this.app.jettyOpen = true;
		this.app.trigger('jetty-open');
		return performance.now() - t0;
	}

	/** Close (peek, or `hide`), or in pinned/sidebar mode give the keyboard back to the editor while staying open. */
	close(hide = this.mode === 'peek' && !this.isSidebar): void {
		if (!this.opened) return;
		if (hide) {
			this.opened = false;
			this.shownSlab?.hide?.();
			this.shownSlab = null;
			this.hideEl();
			syncSidebarRail(this);
			if (this.isSidebar && this.app.config.jettySidebarOpen !== false) void this.app.setConfig('jettySidebarOpen', false);
		}
		this.focusMemory.restoreFocus();
		if (hide) this.focusMemory.saved = null;
		this.app.jettyOpen = false;
	}

	private onFocusOut(): void {
		const active = document.activeElement;
		const inside = this.el.contains(active);
		// Pressing the Jetty button moves the keyboard to it: the button's click opens or closes the Jetty, so leave it
		// to that (dismissing here first made the click open it again).
		if (active && this.handleEl.contains(active)) return;
		// Focus can drop to the page when the Jetty redraws the row that had it (clicking a slab tab or a
		// slab row redraws them). That is not leaving: keep the keyboard in the Jetty.
		if (!inside && this.opened && (!active || active === document.body) && !topModal() && !document.querySelector('.menu')) {
			focusZone(this, 'input');
			return;
		}
		this.app.jettyOpen = inside;
		if (inside || !this.opened || this.mode !== 'peek' || this.isSidebar) return;
		// Peek keeps the keyboard until dismissed: moving focus elsewhere (into the note, say) dismisses it.
		// A dialog or menu opened from it (a confirmation) is not leaving.
		if (topModal() || document.querySelector('.menu')) return;
		this.dismissPeek();
	}

	private dismissPeek(): void {
		this.opened = false;
		this.shownSlab?.hide?.();
		this.shownSlab = null;
		this.focusMemory.saved = null;
		this.hideEl();
		this.app.jettyOpen = false;
	}

	/** The timer that hides the Jetty once it has lifted away (see hideEl). */
	private hiding = 0;

	/**
	 * Take the Jetty off screen. Floating over the notes (peek), it lifts away first, out of reach of the pointer
	 * and keys meanwhile; nothing moves under it, so nothing waits on it. Elsewhere it goes at once.
	 */
	private hideEl(): void {
		this.el.removeClass('is-open');
		this.handleEl.removeClass('is-open');
		window.clearTimeout(this.hiding);
		const body = document.body.classList;
		const lift = this.el.hasClass('is-peek') && !body.contains('is-shots') && !body.contains('is-compact') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!lift) { this.el.setAttribute('hidden', ''); return; }
		this.el.addClass('is-closing');
		this.el.inert = true;
		this.hiding = window.setTimeout(() => {
			this.el.removeClass('is-closing');
			this.el.inert = false;
			if (!this.opened) this.el.setAttribute('hidden', '');
		}, 110);
	}

	/** A click outside the Jetty dismisses it in peek mode, even on something that cannot take focus. */
	private onOutsideMouseDown = (e: MouseEvent): void => {
		if (!this.opened || this.mode !== 'peek' || this.isSidebar) return;
		const t = e.target as Node | null;
		if (!t || this.el.contains(t) || this.handleEl.contains(t)) return;
		// Other ways in (the Jetty button at the bottom of a narrow window) open and close it themselves.
		if (topModal() || (t instanceof Element && t.closest('.menu, .modal-container, .notice-container, .compact-jetty-button'))) return;
		this.dismissPeek();
	};

	// -----------------------------------------------------------------------------------------------
	// Mode and height

	toggleMode(): void {
		// setConfig changes the value at once (and saves in the background).
		void this.app.setConfig('jettyMode', this.mode === 'peek' ? 'pinned' : 'peek');
		this.applyMode();
		new Notice(this.mode === 'pinned' ? 'Jetty pinned above the editor.' : 'Jetty in peek mode: it closes when you are done.');
	}

	/** Show the mode the settings now say (after a layout preset changed it). */
	applyModeFromConfig(): void { this.applyMode(); }

	/** Switch where the Jetty docks: top tray, left sidebar, or right sidebar. */
	setDock(dock: JettyDock, opts: { announce?: boolean; open?: boolean } = {}): void { setDock(this, dock, opts); }

	/** Show the dock position the settings now say. */
	applyDockFromConfig(): void { applyDockFromConfig(this); }

	/** Restore expanded sidebar if saved on launch (called after slabs are registered). */
	restoreSidebarIfOpen(): void { restoreSidebarIfOpen(this); }

	applyMode(mode = this.mode): void {
		const sidebar = this.isSidebar;
		this.el.toggleClass('is-pinned', !sidebar && mode === 'pinned');
		this.el.toggleClass('is-peek', !sidebar && mode === 'peek');
		this.el.setAttribute('aria-modal', String(!sidebar && mode === 'peek'));
		this.modeBtn.empty();
		setIcon(this.modeBtn, mode === 'peek' ? 'pin' : 'pin-off');
		this.modeBtn.setAttribute('aria-label', mode === 'peek' ? 'Pin the Jetty above the editor' : 'Unpin (peek mode)');
	}

	/** Change the height by `delta` (top tray) or width by `delta * 600` px (sidebar). */
	resize(delta: number): void { resize(this, delta); }

	// -----------------------------------------------------------------------------------------------
	// Slabs

	/** Show slab number `n` (1-based, in Mod+number order). */
	showSlabNumber(n: number): boolean {
		const p = this.app.jetty.orderedSlabs()[n - 1];
		if (!p) return false;
		this.showSlab(p.id);
		return true;
	}

	showSlab(id: string, focus?: string): void {
		if (!this.opened) { this.open({ slab: id }); return; }
		this.slabId = id;
		this.slabFocus = focus;
		void this.app.setConfig('jettySlab', id);
		this.inputEl.value = '';
		this.results.actions = null;
		this.results.allActions = null;
		this.results.savedQuery = null;
		this.results.actionsOf = null;
		this.custom = null;
		renderTabs(this);
		void this.results.update();
	}

	/** The editor the Jetty was opened from (or the active note's editor for pinned sidebars), if connected. */
	get targetEditor(): EditorView | null {
		const cm = this.focusMemory.saved?.cm;
		if (cm?.dom.isConnected) return cm;
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		return view && view.getMode() === 'source' ? view.editor.cm : null;
	}

	/** Insert `text` into the target editor (Shift+Enter / Shift+Click) and close the Jetty. */
	insertText(text: string): boolean {
		const cm = this.targetEditor;
		if (!cm) { new Notice('Open a note in editing view to insert a link.'); return false; }
		this.close();
		cm.dispatch(cm.state.replaceSelection(text));
		cm.focus();
		return true;
	}

	/** Show a list of results under a title (typing filters it); Esc returns to where it was. */
	/**
	 * Show a list in place of the slab. `stay`: its items lead to another list or a slab (Arrange slabs,
	 * Customise a slab), so choosing one keeps the Jetty open rather than closing it and dropping it down again.
	 */
	showList(title: string, items: SearchResult[], opts: { preserve?: boolean; onBack?: () => void; stay?: boolean } = {}): void {
		const keep = !!(opts.preserve && this.opened && this.custom?.title === title);
		const prevQuery = keep ? this.inputEl.value : '';
		const prevSelected = keep ? this.results.selected : 0;
		const prevScroll = keep ? this.resultsEl.scrollTop : 0;
		if (!this.opened) this.open();
		this.custom = { title, items, onBack: opts.onBack, stay: opts.stay };
		this.results.actions = null;
		this.results.allActions = null;
		this.results.savedQuery = null;
		this.results.actionsOf = null;
		this.inputEl.value = prevQuery;
		void this.results.update().then(() => {
			if (!keep) return;
			this.resultsEl.scrollTop = prevScroll;
			this.results.select(Math.min(prevSelected, Math.max(0, this.results.items.length - 1)), false);
		});
		focusZone(this, 'input');
	}

	/** Show a list of actions (for a slab item); Esc or ← returns to the slab. */
	showActionList(title: string, actions: ActionItem[]): void {
		if (!actions.length) return;
		this.results.savedQuery = this.inputEl.value;
		this.inputEl.value = '';
		this.results.allActions = actions;
		this.results.actions = actions;
		this.results.actionsOf = { id: 'jetty:slab', type: '', title };
		this.results.renderActions();
		focusZone(this, 'input');
	}

	renderSlab(): Promise<void> {
		const slab = this.app.jetty.slabs.get(this.slabId) ?? null;
		if (this.shownSlab && this.shownSlab !== slab) this.shownSlab.hide?.();
		this.shownSlab = slab;
		this.slabEl.empty();
		if (!slab) { this.slabEl.createDiv({ cls: 'jetty-empty', text: 'No slabs.' }); return Promise.resolve(); }
		try {
			const ui: JettySlabUI = {
				row: (parent, title, run, o) => row(parent, this, title, run, o),
				section, empty,
				refresh: () => this.refreshSlab(),
				showActions: (title, actions) => this.showActionList(title, actions),
				close: () => this.close(),
			};
			return Promise.resolve(slab.render(this.slabEl, { focus: this.slabFocus, ui }))
				.catch(() => console.error(`Jetty slab ${slab.id} failed`))
				.finally(() => syncScrollFades(this));
		} catch {
			console.error(`Jetty slab ${slab.id} failed`);
			syncScrollFades(this);
			return Promise.resolve();
		}
	}

	/** Draw again what is showing (results or the slab), keeping the keyboard where it was. */
	async refresh(): Promise<void> {
		if (!this.opened || this.results.actions) return;
		if (!this.slabEl.hasAttribute('hidden')) await this.refreshSlab();
		else { const sel = this.results.selected; await this.results.update(); this.results.select(sel, false); }
	}

	/** Draw the slab again (after a change it made), keeping the keyboard on the same row. */
	async refreshSlab(focusIndex?: number): Promise<void> {
		this.onSlabRefresh?.();
		if (!this.opened) return;
		const rows = () => Array.from(this.slabEl.querySelectorAll<HTMLElement>('[data-jetty-item]'));
		const now = rows().indexOf(document.activeElement as HTMLElement);
		// An item with a key (data-jetty-key) is found again by it, wherever it is drawn.
		const key = now >= 0 ? (document.activeElement as HTMLElement).dataset.jettyKey : undefined;
		// Focus may have dropped to the page (a confirmation closed, its row deleted): use the last row it was on.
		const dropped = !this.el.contains(document.activeElement) && (document.activeElement === document.body || !document.activeElement) && this.lastSlabRow >= 0;
		const at = focusIndex ?? (now >= 0 ? now : dropped ? this.lastSlabRow : -1);
		const wasSlab = this.slabEl.contains(document.activeElement) || dropped;
		// Shown as selected again only if it was before: a row clicked with the mouse stays unhighlighted when redrawn.
		const shown = (document.activeElement as HTMLElement | null)?.matches(':focus-visible') ?? true;
		// Drawn again in place: the list keeps its scroll, and the row its focus without the browser scrolling to it.
		const scroll = this.slabEl.scrollTop;
		await this.renderSlab();
		this.slabEl.scrollTop = scroll;
		const list = rows();
		if ((wasSlab || focusIndex !== undefined) && list.length) {
			const row = (focusIndex === undefined ? findSlabFocus(this.slabEl, { key, index: at }) : null) ?? list[Math.max(0, Math.min(list.length - 1, at))]!;
			row.focus({ preventScroll: true, focusVisible: now >= 0 ? shown : true } as FocusOptions);
			revealInList(this.slabEl, row);
		}
	}

	/** Show the slab (empty input) or search the providers for the prefix. */
	async update(): Promise<void> { await this.results.update(); }

	/** Every result of one group. Esc returns to all groups. */
	showAll(type: string): void { this.results.showAll(type); }

	/**
	 * A right-click menu of `items` at the mouse: the same actions → offers. The keyboard comes back to the Jetty
	 * when it closes.
	 */
	showMenu(e: MouseEvent, items: ActionItem[]): void { this.results.showMenu(e, items); }

	// -----------------------------------------------------------------------------------------------
	// Keyboard

	/** Put the keyboard in a zone of the Jetty (keys.ts). */
	focusZone(z: Zone): void { focusZone(this, z); }
}
