/**
 * The Jetty: a tray that drops from the top of the window with search, commands and planks, all from
 * the keyboard. Peek overlays the editor and keeps focus until dismissed; pinned docks above the editor.
 * It replaced the sidebars in Phase 6 (docs/jetty/PLAN.md).
 */
import type { EditorView } from '@codemirror/view';
import {
	type App, type JettyPlank, type JettyPlankUI, type SearchResult,
	MarkdownView, Notice, Platform, contextPlank, formatHotkey, setIcon, topModal,
} from '@reedlight/api';

import { FocusMemory } from './focus-memory';
import { buildJetty } from './build';
import { JettyResults } from './results';
import { applyDock, applyDockFromConfig, listenAtTabEdges, railKeys, restoreSidebarIfOpen, setDock, showDockMenu, syncSidebarRail } from './docking';
import { renderTabs, updateTabsOverflow } from './tabs';
import { applyHeight, applySidebarWidth, resize, resizeKeys, startResize, syncScrollFades, updateScrollFade } from './sizing';
import { empty, row, section } from './planks/common';
import { type JettyDock, parseJettyDock } from './sidebars-model';
import { revealInList } from './render';
import { findPlankFocus, plankItems, plankStep } from './plank-keys';

type Zone = 'input' | 'results' | 'plank' | 'tabs';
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
	plankEl: HTMLElement;
	liveEl: HTMLElement;
	resizeEl: HTMLElement;

	/** Optional callbacks used by the pinned-plank sidebars manager (sidebars.ts). */
	onPlankRefresh: (() => void) | null = null;
	onPlankDragStart: ((plankId: string) => void) | null = null;
	onPlankDragEnd: (() => void) | null = null;
	onTabContextMenu: ((e: MouseEvent, plankId: string) => void) | null = null;
	onDockChange: ((dock: JettyDock) => void) | null = null;

	/** The plank whose tab is being dragged (tabs.ts). */
	draggingPlankId: string | null = null;

	opened = false;
	/** The search results and a result's actions, and the prefixes (results.ts). */
	readonly results = new JettyResults(this);
	plankId: string;
	/** The plank on screen (not hidden behind search results), if any. */
	get shownPlankId(): string | null { return this.plankEl.hasAttribute('hidden') ? null : this.shownPlank?.id ?? null; }
	private plankFocus: string | undefined;
	private shownPlank: JettyPlank | null = null;
	/** Where the keyboard was before the Jetty took it, to go back to (focus-memory.ts). */
	readonly focusMemory = new FocusMemory(this);
	seq = 0;
	/** "Show all" of one group. */
	only: string | null = null;
	/** The index of the plank row that last had the keyboard (to return to it after a dialog). */
	private lastPlankRow = -1;
	/** A list a plank or action asked to show ("Notes citing Mabo"); Esc returns. */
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
		this.plankEl = parts.plankEl;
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
		// ↓ from the handle to the tabs below it; ↑ from a tab (the workspace's reedlight-tabs-up) to the Jetty: its search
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
		this.plankEl.addEventListener('scroll', () => updateScrollFade(this, this.plankEl), { passive: true });

		container.prepend(this.handleEl, this.el);
		container.addClass('has-jetty');
		this.plankId = String(app.config.jettyPlank || 'core:outline');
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
		this.el.addEventListener('keydown', (e) => this.onKey(e));
		this.el.addEventListener('focusin', (e) => {
			app.jettyOpen = true;
			const rows = Array.from(this.plankEl.querySelectorAll('[data-jetty-item]'));
			const i = rows.indexOf(e.target as Element);
			if (i >= 0) this.lastPlankRow = i;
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
				const visible = app.jetty.orderedPlanks();
				if (visible.length && !visible.some((p) => p.id === this.plankId) && !this.inputEl.value.trim() && !this.custom && !this.results.actions) {
					this.plankId = visible[0]!.id;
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
	/** The plank currently selected in the Jetty (for "Pin current plank to sidebar"). */
	get activePlankId(): string { return this.plankId; }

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

	/** The Jetty key (Super+J unless changed): open (on the plank the cursor suggests), focus it when pinned/sidebar elsewhere, or close/collapse. */
	toggle(): void {
		if (!this.opened) this.open();
		else if ((this.mode === 'pinned' || this.isSidebar) && !this.el.contains(document.activeElement)) this.focusZone('input');
		else this.close(true);
	}

	/**
	 * Open, with the cursor in the input (unless `focus` is false: a phone's Jetty button, so no keyboard rises
	 * and the planks can be scrolled; tapping the search field brings it). Returns how long it took (ms).
	 */
	open(opts: { plank?: string; query?: string; focus?: boolean } = {}): number {
		const t0 = performance.now();
		if (!this.app.config.jettyHintSeen) this.dismissHint();
		if (!this.opened) this.focusMemory.saveFocus();
		let plank = opts.plank;
		this.plankFocus = undefined;
		const visibleIds = new Set(this.app.jetty.orderedPlanks().map((p) => p.id));
		if (!plank && this.focusMemory.saved?.cm) {
			const cm = this.focusMemory.saved.cm;
			const head = cm.state.selection.main.head;
			const line = cm.state.doc.lineAt(head);
			const ctx = contextPlank(line.text, head - line.from);
			if (ctx?.plank === 'cite' && visibleIds.has('core:cite')) plank = 'core:cite';
			else if (ctx?.plank === 'authorities' && visibleIds.has('core:authorities')) { plank = 'core:authorities'; this.plankFocus = ctx.focus; }
		}
		if (plank && this.app.jetty.planks.has(plank)) this.plankId = plank;
		if (!this.app.jetty.planks.has(this.plankId) || (!plank && visibleIds.size > 0 && !visibleIds.has(this.plankId))) {
			this.plankId = this.app.jetty.orderedPlanks()[0]?.id ?? '';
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
			this.shownPlank?.hide?.();
			this.shownPlank = null;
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
		// Focus can drop to the page when the Jetty redraws the row that had it (clicking a plank tab or a
		// plank row redraws them). That is not leaving: keep the keyboard in the Jetty.
		if (!inside && this.opened && (!active || active === document.body) && !topModal() && !document.querySelector('.menu')) {
			this.focusZone('input');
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
		this.shownPlank?.hide?.();
		this.shownPlank = null;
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

	/** Restore expanded sidebar if saved on launch (called after planks are registered). */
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
	// Planks

	/** Show plank number `n` (1-based, in Mod+number order). */
	showPlankNumber(n: number): boolean {
		const p = this.app.jetty.orderedPlanks()[n - 1];
		if (!p) return false;
		this.showPlank(p.id);
		return true;
	}

	showPlank(id: string, focus?: string): void {
		if (!this.opened) { this.open({ plank: id }); return; }
		this.plankId = id;
		this.plankFocus = focus;
		void this.app.setConfig('jettyPlank', id);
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
	 * Show a list in place of the plank. `stay`: its items lead to another list or a plank (Arrange planks,
	 * Customise a plank), so choosing one keeps the Jetty open rather than closing it and dropping it down again.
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
		this.focusZone('input');
	}

	/** Show a list of actions (for a plank item); Esc or ← returns to the plank. */
	showActionList(title: string, actions: ActionItem[]): void {
		if (!actions.length) return;
		this.results.savedQuery = this.inputEl.value;
		this.inputEl.value = '';
		this.results.allActions = actions;
		this.results.actions = actions;
		this.results.actionsOf = { id: 'jetty:plank', type: '', title };
		this.results.renderActions();
		this.focusZone('input');
	}

	renderPlank(): Promise<void> {
		const plank = this.app.jetty.planks.get(this.plankId) ?? null;
		if (this.shownPlank && this.shownPlank !== plank) this.shownPlank.hide?.();
		this.shownPlank = plank;
		this.plankEl.empty();
		if (!plank) { this.plankEl.createDiv({ cls: 'jetty-empty', text: 'No planks.' }); return Promise.resolve(); }
		try {
			const ui: JettyPlankUI = {
				row: (parent, title, run, o) => row(parent, this, title, run, o),
				section, empty,
				refresh: () => this.refreshPlank(),
				showActions: (title, actions) => this.showActionList(title, actions),
				close: () => this.close(),
			};
			return Promise.resolve(plank.render(this.plankEl, { focus: this.plankFocus, ui }))
				.catch(() => console.error(`Jetty plank ${plank.id} failed`))
				.finally(() => syncScrollFades(this));
		} catch {
			console.error(`Jetty plank ${plank.id} failed`);
			syncScrollFades(this);
			return Promise.resolve();
		}
	}

	/** Draw again what is showing (results or the plank), keeping the keyboard where it was. */
	async refresh(): Promise<void> {
		if (!this.opened || this.results.actions) return;
		if (!this.plankEl.hasAttribute('hidden')) await this.refreshPlank();
		else { const sel = this.results.selected; await this.results.update(); this.results.select(sel, false); }
	}

	/** Draw the plank again (after a change it made), keeping the keyboard on the same row. */
	async refreshPlank(focusIndex?: number): Promise<void> {
		this.onPlankRefresh?.();
		if (!this.opened) return;
		const rows = () => Array.from(this.plankEl.querySelectorAll<HTMLElement>('[data-jetty-item]'));
		const now = rows().indexOf(document.activeElement as HTMLElement);
		// An item with a key (data-jetty-key) is found again by it, wherever it is drawn.
		const key = now >= 0 ? (document.activeElement as HTMLElement).dataset.jettyKey : undefined;
		// Focus may have dropped to the page (a confirmation closed, its row deleted): use the last row it was on.
		const dropped = !this.el.contains(document.activeElement) && (document.activeElement === document.body || !document.activeElement) && this.lastPlankRow >= 0;
		const at = focusIndex ?? (now >= 0 ? now : dropped ? this.lastPlankRow : -1);
		const wasPlank = this.plankEl.contains(document.activeElement) || dropped;
		// Shown as selected again only if it was before: a row clicked with the mouse stays unhighlighted when redrawn.
		const shown = (document.activeElement as HTMLElement | null)?.matches(':focus-visible') ?? true;
		// Drawn again in place: the list keeps its scroll, and the row its focus without the browser scrolling to it.
		const scroll = this.plankEl.scrollTop;
		await this.renderPlank();
		this.plankEl.scrollTop = scroll;
		const list = rows();
		if ((wasPlank || focusIndex !== undefined) && list.length) {
			const row = (focusIndex === undefined ? findPlankFocus(this.plankEl, { key, index: at }) : null) ?? list[Math.max(0, Math.min(list.length - 1, at))]!;
			row.focus({ preventScroll: true, focusVisible: now >= 0 ? shown : true } as FocusOptions);
			revealInList(this.plankEl, row);
		}
	}

	/** Show the plank (empty input) or search the providers for the prefix. */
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

	private zone(): Zone {
		const a = document.activeElement;
		if (a === this.inputEl) return 'input';
		if (a && this.tabsEl.contains(a)) return 'tabs';
		if (a && this.resultsEl.contains(a)) return 'results';
		return 'plank';
	}

	private zones(): Zone[] {
		const showingResults = !this.resultsEl.hasAttribute('hidden');
		return showingResults ? ['input', 'results', 'tabs'] : ['input', 'plank', 'tabs'];
	}

	focusZone(z: Zone): void {
		if (z === 'input') this.inputEl.focus();
		else if (z === 'results') this.resultsEl.focus();
		else if (z === 'tabs') this.tabsEl.querySelector<HTMLElement>('.jetty-tab.is-active')?.focus();
		else (this.plankEl.querySelector<HTMLElement>('[data-jetty-item]') ?? this.plankEl).focus();
	}

	private onKey(e: KeyboardEvent): void {
		if (e.isComposing) return;
		const mod = Platform.isMacOS ? e.metaKey : e.ctrlKey;
		const zone = this.zone();
		const listy = zone === 'input' || zone === 'results';
		const handled = () => { e.preventDefault(); e.stopPropagation(); };
		switch (e.key) {
			case 'Escape':
				handled();
				if (this.results.actions) this.results.leaveActions();
				else if (zone !== 'input') this.focusZone('input');
				else if (this.only) { this.only = null; void this.results.update(); }
				else if (this.custom && this.inputEl.value) { this.inputEl.value = ''; void this.results.update(); }
				else if (this.custom?.onBack) { const back = this.custom.onBack; this.custom = null; this.inputEl.value = ''; back(); }
				else if (this.custom) { this.custom = null; this.inputEl.value = ''; void this.results.update(); }
				else if (this.inputEl.value) { this.inputEl.value = ''; void this.results.update(); }
				else this.close();
				return;
			case 'Tab': {
				// In a plank form, Tab moves between its fields; only past the first or last does it leave.
				if (zone === 'plank') {
					const fields = Array.from(this.plankEl.querySelectorAll<HTMLElement>('input, select, textarea, button, [tabindex="0"]')).filter((x) => x.offsetParent !== null);
					const at = fields.indexOf(document.activeElement as HTMLElement);
					if (at >= 0 && fields.length > 1 && (e.shiftKey ? at > 0 : at < fields.length - 1) && document.activeElement?.closest('[data-jetty-form]')) return;
				}
				handled();
				const zs = this.zones();
				const i = zs.indexOf(zone === 'results' || zone === 'plank' ? zs[1]! : zone);
				this.focusZone(zs[(i + (e.shiftKey ? -1 : 1) + zs.length) % zs.length]!);
				return;
			}
			case 'ArrowDown':
			case 'ArrowUp': {
				const step = e.key === 'ArrowDown' ? 1 : -1;
				if (zone === 'plank' && /^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement as HTMLElement | null)?.tagName ?? '')) return;
				if (zone === 'plank' && e.altKey) return; // planks use Alt+arrows (moving sections)
				if (e.altKey && mod) return; // resize: a command
				if (zone === 'tabs') {
					handled();
					if (step === -1) {
						this.focusZone('input');
					} else if (!this.resultsEl.hasAttribute('hidden')) {
						this.focusZone('results');
						this.results.select(Math.max(0, this.results.selected));
					} else if (!this.plankEl.hasAttribute('hidden')) {
						const first = this.plankEl.querySelector<HTMLElement>('[data-jetty-item], [data-jetty-form] input, [data-jetty-form] select, [data-jetty-form] textarea, [data-jetty-form] button');
						if (first) {
							first.focus({ preventScroll: true });
							if (first.dataset.jettyItem !== undefined) revealInList(this.plankEl, first);
						} else {
							this.plankEl.focus();
						}
					}
					return;
				}
				if (listy && !this.resultsEl.hasAttribute('hidden')) {
					handled();
					// Up from the first result goes back to the search input (no wrapping round to the bottom).
					if (step === -1 && this.results.selected === 0) { if (zone === 'results') this.focusZone('input'); return; }
					this.results.select(Math.min(this.results.selected + step, (this.results.actions ? this.results.actions.length : this.results.items.length) - 1));
					return;
				}
				if (zone === 'plank' || (zone === 'input' && step === 1 && !this.plankEl.hasAttribute('hidden'))) {
					if (!plankItems(this.plankEl).length) return;
					handled();
					// The item below or above, by where items are drawn (plank-keys.ts); up from the top row, the search input.
					const next = plankStep(this.plankEl, zone === 'plank' ? document.activeElement as HTMLElement : null, e.key);
					if (!next) { if (step === -1) this.focusZone('input'); return; }
					next.focus({ preventScroll: true });
					revealInList(this.plankEl, next);
				}
				return;
			}
			case 'ArrowRight':
			case 'ArrowLeft':
				if (zone === 'plank') {
					const el = document.activeElement as HTMLElement | null;
					if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
					if (e.key === 'ArrowRight' && !e.altKey && el?.dataset.jettyActions !== undefined) { handled(); el.dispatchEvent(new CustomEvent('jetty-actions')); return; }
					if (e.key === 'ArrowLeft' && !e.altKey && el) {
						if (el.getAttribute('aria-expanded') === 'true') { handled(); el.click(); return; }
						const path = el.dataset.path;
						const slash = path ? path.lastIndexOf('/') : -1;
						if (slash > 0) {
							const parentPath = path!.slice(0, slash);
							const parentRow = Array.from(this.plankEl.querySelectorAll<HTMLElement>('[data-jetty-item][data-path]')).find((row) => row.dataset.path === parentPath);
							if (parentRow) { handled(); parentRow.focus({ preventScroll: true }); revealInList(this.plankEl, parentRow); return; }
						}
					}
					// Otherwise the item beside it: along a row of chips, across a calendar's days, or into the next column.
					if (!e.altKey && !e.shiftKey && !mod && el?.dataset.jettyItem !== undefined) {
						const beside = plankStep(this.plankEl, el, e.key);
						if (beside) { handled(); beside.focus({ preventScroll: true }); revealInList(this.plankEl, beside); }
					}
					return;
				}
				if (zone === 'tabs' && e.altKey && !mod && !e.shiftKey) {
					// ⌥← ⌥→: the plank one place along, as dragging its tab would.
					handled();
					const tabs = Array.from(this.tabsEl.querySelectorAll<HTMLElement>('.jetty-tab'));
					const at = tabs.indexOf(document.activeElement as HTMLElement);
					const beside = tabs[at + (e.key === 'ArrowRight' ? 1 : -1)];
					const id = tabs[at]?.dataset.plank;
					if (id && beside?.dataset.plank) {
						this.app.workspace.trigger('jetty-move-plank', id, beside.dataset.plank);
						window.setTimeout(() => this.tabsEl.querySelector<HTMLElement>(`.jetty-tab[data-plank="${CSS.escape(id)}"]`)?.focus(), 50);
					}
					return;
				}
				if (zone === 'tabs') {
					handled();
					const tabs = Array.from(this.tabsEl.querySelectorAll<HTMLElement>('.jetty-tab'));
					const at = tabs.indexOf(document.activeElement as HTMLElement);
					const next = tabs[(at + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
					if (next) { this.showPlank(next.dataset.plank!); this.focusZone('tabs'); }
					return;
				}
				if (e.key === 'ArrowLeft' && this.results.actions && (zone !== 'input' || this.inputEl.selectionStart === 0)) { handled(); this.results.leaveActions(); return; }
				// With nothing typed, ← and → move to the previous or next plank.
				if (zone === 'input' && !this.inputEl.value && !this.results.actions && !this.custom && !this.plankEl.hasAttribute('hidden') && !e.shiftKey && !mod && !e.altKey) {
					handled();
					const planks = this.app.jetty.orderedPlanks();
					const at = planks.findIndex((p) => p.id === this.plankId);
					const next = planks[(at + (e.key === 'ArrowRight' ? 1 : -1) + planks.length) % planks.length];
					if (next) this.showPlank(next.id);
					return;
				}
				if (e.key === 'ArrowRight' && listy && !this.results.actions && !this.resultsEl.hasAttribute('hidden')) {
					const atEnd = zone === 'results' || (this.inputEl.selectionStart === this.inputEl.value.length && this.inputEl.selectionEnd === this.inputEl.value.length);
					if (atEnd && this.results.showActions()) handled();
				}
				return;
			case '.':
				if (mod && listy) { handled(); this.results.showActions(); }
				else if (mod && zone === 'plank' && (document.activeElement as HTMLElement | null)?.dataset.jettyActions !== undefined) { handled(); document.activeElement!.dispatchEvent(new CustomEvent('jetty-actions')); }
				return;
			case 'Enter':
				if (listy && !this.resultsEl.hasAttribute('hidden')) { handled(); this.results.choose(this.results.whereFor(e)); return; }
				if (zone === 'plank' && document.activeElement instanceof HTMLElement && document.activeElement.dataset.jettyItem !== undefined) {
					handled();
					document.activeElement.dispatchEvent(new CustomEvent('jetty-choose', { detail: this.results.whereFor(e) }));
				}
				return;
		}
	}
}
