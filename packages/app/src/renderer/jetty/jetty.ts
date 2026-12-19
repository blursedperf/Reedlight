/**
 * The Jetty: a tray that drops from the top of the window with search, commands and planks, all from
 * the keyboard. Peek overlays the editor and keeps focus until dismissed; pinned docks above the editor.
 * It replaced the sidebars in Phase 6 (docs/jetty/PLAN.md).
 */
import type { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import {
	type App, type JettyPlank, type JettyPlankUI, type OpenWhere, type SearchResult,
	DEFAULT_CONFIG, MarkdownView, Menu, Notice, Platform, TFile, clampHeight, contextPlank, formatHotkey, groupResults, isPluginPrefix, mergeResults, parsePrefix, pointerMoved, setIcon, setTooltip, topModal,
} from '@reedlight/api';

import { noteActions } from './actions';
import { empty, row, section } from './planks/common';
import { DEFAULT_JETTY_SIDEBAR_WIDTH, type JettyDock, clampSidebarWidth, parseJettyDock } from './sidebars-model';
import { appendMarked, renderTree, revealInList } from './render';
import { findPlankFocus, plankItems, plankStep } from './plank-keys';

type Zone = 'input' | 'results' | 'plank' | 'tabs';
type Where = OpenWhere | 'insert';

/** What to say when a prefix has nothing yet. */
const EMPTY: Record<string, string> = {
	'': 'No matches.',
	'>': 'No commands match.',
	'@': 'No authorities in this note match.',
	'#': 'No folders or tags match.',
	'/': 'No headings in this note match.',
	'?': 'No shortcuts match.',
	'+': 'Type the new note\'s name, then Enter (→ to choose where it goes).',
};

const PREFIX_LABEL: Record<string, string> = { '': 'All', '>': 'Commands', '@': 'Authorities', '#': 'Folders & tags', '/': 'Headings', '?': 'Shortcuts', '+': 'New note' };

export interface ActionItem { title: string; icon?: string; run: () => unknown }

export class Jetty {
	readonly el: HTMLElement;
	private containerEl: HTMLElement;
	private handleEl: HTMLElement;
	private handleIconEl: HTMLElement;
	private railEl: HTMLElement;
	private railBtn: HTMLElement;
	private railTabsEl: HTMLElement;
	private inputEl: HTMLInputElement;
	private prefixEl: HTMLElement;
	private dockBtn: HTMLElement;
	private modeBtn: HTMLElement;
	private closeBtn: HTMLElement;
	private tabsEl: HTMLElement;
	private resultsEl: HTMLElement;
	private plankEl: HTMLElement;
	private liveEl: HTMLElement;
	private resizeEl: HTMLElement;

	/** Optional callbacks used by the pinned-plank sidebars manager (sidebars.ts). */
	onPlankRefresh: (() => void) | null = null;
	onPlankDragStart: ((plankId: string) => void) | null = null;
	onPlankDragEnd: (() => void) | null = null;
	onTabContextMenu: ((e: MouseEvent, plankId: string) => void) | null = null;
	onDockChange: ((dock: JettyDock) => void) | null = null;

	private draggingPlankId: string | null = null;

	private opened = false;
	/** Results in display order, or the actions of one result. */
	private items: SearchResult[] = [];
	private actions: ActionItem[] | null = null;
	private allActions: ActionItem[] | null = null;
	private savedQuery: string | null = null;
	private actionsOf: SearchResult | null = null;
	private selected = 0;
	private plankId: string;
	/** The plank on screen (not hidden behind search results), if any. */
	get shownPlankId(): string | null { return this.plankEl.hasAttribute('hidden') ? null : this.shownPlank?.id ?? null; }
	private plankFocus: string | undefined;
	private shownPlank: JettyPlank | null = null;
	private saved: { cm: EditorView | null; selection: EditorSelection | null; el: Element | null; quiet?: boolean } | null = null;
	private seq = 0;
	/** "Show all" of one group. */
	private only: string | null = null;
	/** The index of the plank row that last had the keyboard (to return to it after a dialog). */
	private lastPlankRow = -1;
	/** A list a plank or action asked to show ("Notes citing Mabo"); Esc returns. */
	private custom: { title: string; items: SearchResult[]; onBack?: () => void; stay?: boolean } | null = null;
	private detach: (() => void)[] = [];

	constructor(readonly app: App) {
		const container = document.querySelector<HTMLElement>('.app-container')!;
		this.containerEl = container;
		this.handleEl = createDiv({ cls: 'jetty-handle' });
		const handleBtn = this.handleEl.createEl('button', { cls: 'jetty-handle-button', attr: { type: 'button', 'data-jetty-key': 'handle' } });
		this.handleIconEl = handleBtn.createSpan({ cls: 'jetty-handle-icon' });
		setIcon(this.handleIconEl, 'chevron-down');
		handleBtn.createSpan({ text: 'Jetty' });
		// Its key beside the word, so it is learnt by looking (the label already says it to a screen reader).
		const handleKeyEl = handleBtn.createEl('kbd', { cls: 'jetty-handle-key keycap', attr: { 'aria-hidden': 'true' } });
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
		document.addEventListener('reedlight-tabs-up', (e) => {
			// Docked as a sidebar: ↑ goes to its strip when folded, to its search field when open.
			if (this.isSidebar) {
				if (!this.opened && !this.railEl.hasAttribute('hidden')) { e.preventDefault(); this.focusRail(); }
				else if (this.opened) { e.preventDefault(); this.focusZone('input'); }
				return;
			}
			if (this.opened) { e.preventDefault(); this.focusZone('input'); return; }
			if (handleBtn.getClientRects().length) { e.preventDefault(); handleBtn.focus(); }
		});

		this.railEl = createDiv({ cls: 'jetty-sidebar-rail', attr: { hidden: '' } });
		const railTop = this.railEl.createDiv({ cls: 'jetty-sidebar-rail-top' });
		this.railBtn = railTop.createEl('button', { cls: 'clickable-icon jetty-sidebar-rail-btn', attr: { type: 'button', 'aria-label': 'Expand Jetty sidebar', title: 'Expand Jetty sidebar' } });
		setIcon(this.railBtn, 'panel-left');
		this.railBtn.addEventListener('click', () => this.open());
		this.railEl.addEventListener('keydown', (e) => this.railKeys(e));
		// ← (→ on the right) past the end of the tab bar beside the folded sidebar: to the strip's plank.
		document.addEventListener('reedlight-tabs-edge', (e) => {
			if (e.defaultPrevented || !this.isSidebar || this.opened || this.railEl.hasAttribute('hidden')) return;
			const dir = (e as CustomEvent<number>).detail;
			if ((this.dock === 'left') !== (dir < 0)) return;
			// Only from a pane on the strip's side of the window (the nearest edge of every pane's tab bar).
			// The pane, not its tab bar: a looseleaf spine is in its page, outside the bar.
			const bar = (e.target as HTMLElement).closest<HTMLElement>('.workspace-tabs');
			if (!bar) return;
			const edge = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return this.dock === 'left' ? r.left : -r.right; };
			const bars = [...document.querySelectorAll<HTMLElement>('.workspace-tabs')].filter((el) => el.getClientRects().length);
			const nearest = Math.min(...bars.map(edge));
			if (edge(bar) > nearest + 8) return;
			e.preventDefault();
			this.focusRail();
		});
		// Below it, a button for each plank: one opens the sidebar at its plank.
		this.railTabsEl = this.railEl.createDiv({ cls: 'jetty-sidebar-rail-tabs', attr: { role: 'toolbar', 'aria-label': 'Planks', 'aria-orientation': 'vertical' } });

		this.el = createDiv({ cls: 'jetty', attr: { role: 'dialog', 'aria-label': 'Jetty', hidden: '' } });
		const head = this.el.createDiv({ cls: 'jetty-head' });
		this.prefixEl = head.createEl('button', { cls: 'jetty-prefix', attr: { type: 'button', 'aria-label': 'Choose search mode', 'aria-haspopup': 'menu' } });
		this.prefixEl.addEventListener('click', () => this.showPrefixMenu());
		this.inputEl = head.createEl('input', {
			cls: 'jetty-input',
			attr: {
				type: 'text', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'jetty-results', 'aria-autocomplete': 'list',
				spellcheck: 'false', autocomplete: 'off',
			},
		});
		const headControls = head.createDiv({ cls: 'jetty-head-controls' });
		this.dockBtn = headControls.createEl('button', { cls: 'clickable-icon jetty-dock', attr: { type: 'button', 'aria-haspopup': 'menu' } });
		this.dockBtn.addEventListener('click', () => this.showDockMenu());
		this.modeBtn = headControls.createEl('button', { cls: 'clickable-icon jetty-mode', attr: { type: 'button' } });
		this.modeBtn.addEventListener('click', () => this.toggleMode());
		this.closeBtn = headControls.createEl('button', { cls: 'clickable-icon jetty-close', attr: { type: 'button', 'aria-label': 'Close the Jetty (Esc)' } });
		setIcon(this.closeBtn, 'x');
		this.closeBtn.addEventListener('click', () => this.close(true));

		this.tabsEl = this.el.createDiv({ cls: 'jetty-tabs', attr: { role: 'tablist', 'aria-label': 'Planks' } });
		this.tabsEl.addEventListener('scroll', () => this.updateTabsOverflow(), { passive: true });
		const onResize = () => this.updateTabsOverflow();
		window.addEventListener('resize', onResize);
		this.detach.push(() => window.removeEventListener('resize', onResize));
		const body = this.el.createDiv({ cls: 'jetty-body' });
		this.resultsEl = body.createDiv({ cls: 'jetty-results', attr: { id: 'jetty-results', role: 'listbox', 'aria-label': 'Results', tabindex: '-1', hidden: '' } });
		this.plankEl = body.createDiv({ cls: 'jetty-plank', attr: { role: 'tabpanel', tabindex: '-1' } });
		this.resultsEl.addEventListener('scroll', () => this.updateScrollFade(this.resultsEl), { passive: true });
		this.plankEl.addEventListener('scroll', () => this.updateScrollFade(this.plankEl), { passive: true });
		this.resizeEl = this.el.createDiv({ cls: 'jetty-resize', attr: { role: 'separator', tabindex: '0', 'aria-orientation': 'horizontal', 'aria-label': 'Jetty height', 'aria-valuemin': '20', 'aria-valuemax': '80' } });
		this.liveEl = this.el.createDiv({ cls: 'sr-only', attr: { 'aria-live': 'polite', role: 'status' } });

		container.prepend(this.handleEl, this.el);
		container.addClass('has-jetty');
		this.plankId = String(app.config.jettyPlank || 'core:outline');
		this.applyMode();
		this.applyDock();
		this.applyHeight();
		this.applyWidth();
		this.applySidebarWidth();

		this.inputEl.addEventListener('input', () => {
			if (this.allActions) {
				const q = this.inputEl.value.trim().toLowerCase();
				this.actions = q ? this.allActions.filter((a) => a.title.toLowerCase().includes(q)) : this.allActions;
				this.renderActions();
				return;
			}
			this.actions = null;
			this.actionsOf = null;
			if (!this.inputEl.value) this.only = null;
			void this.update();
		});
		this.el.addEventListener('keydown', (e) => this.onKey(e));
		this.el.addEventListener('focusin', (e) => {
			app.jettyOpen = true;
			const rows = Array.from(this.plankEl.querySelectorAll('[data-jetty-item]'));
			const i = rows.indexOf(e.target as Element);
			if (i >= 0) this.lastPlankRow = i;
		});
		this.el.addEventListener('focusout', () => window.setTimeout(() => this.onFocusOut(), 0));
		this.resizeEl.addEventListener('pointerdown', (e) => this.startResize(e));
		this.resizeEl.addEventListener('keydown', (e) => this.resizeKeys(e));
		document.addEventListener('mousedown', this.onOutsideMouseDown, true);
		this.detach.push(() => document.removeEventListener('mousedown', this.onOutsideMouseDown, true));
		this.describePrefixes();
		const ref = app.jetty.on('changed', () => {
			this.describePrefixes();
			if (this.opened) {
				const visible = app.jetty.orderedPlanks();
				if (visible.length && !visible.some((p) => p.id === this.plankId) && !this.inputEl.value.trim() && !this.custom && !this.actions) {
					this.plankId = visible[0]!.id;
					void this.update();
				}
				this.renderTabs();
			} else {
				this.syncSidebarRail();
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
		this.saved = null;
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
		if (!this.opened) this.saveFocus();
		let plank = opts.plank;
		this.plankFocus = undefined;
		const visibleIds = new Set(this.app.jetty.orderedPlanks().map((p) => p.id));
		if (!plank && this.saved?.cm) {
			const cm = this.saved.cm;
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
		this.syncSidebarRail();
		if (this.isSidebar && this.app.config.jettySidebarOpen !== true) void this.app.setConfig('jettySidebarOpen', true);
		this.inputEl.value = opts.query ?? '';
		this.only = null;
		this.custom = null;
		this.actions = null;
		this.allActions = null;
		this.savedQuery = null;
		this.actionsOf = null;
		this.renderTabs();
		void this.update();
		if (opts.focus !== false) this.inputEl.focus();
		else if (this.saved) {
			// The keyboard goes; the note gets it back on closing only if it was being written in.
			if (!this.saved.cm?.hasFocus) this.saved.quiet = true;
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
			this.syncSidebarRail();
			if (this.isSidebar && this.app.config.jettySidebarOpen !== false) void this.app.setConfig('jettySidebarOpen', false);
		}
		this.restoreFocus();
		if (hide) this.saved = null;
		this.app.jettyOpen = false;
	}

	private saveFocus(): void {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		const cm = view && view.getMode() === 'source' ? view.editor.cm : null;
		this.saved = { cm, selection: cm?.state.selection ?? null, el: document.activeElement };
	}

	/** Back to exactly where the user was: the editor with the same cursor and selection, or the element. */
	private restoreFocus(): void {
		const s = this.saved;
		if (!s) return;
		// Opened without the cursor (a phone's Jetty button) while the note was only being read: focusing it would
		// bring up the keyboard.
		if (s.quiet) return;
		if (s.cm?.dom.isConnected) {
			const len = s.cm.state.doc.length;
			if (s.selection && s.selection.ranges.every((r) => r.to <= len)) s.cm.dispatch({ selection: s.selection });
			s.cm.focus();
		} else if (s.el instanceof HTMLElement && s.el.isConnected && !this.el.contains(s.el)) {
			s.el.focus();
		}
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
		this.saved = null;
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
	setDock(dock: JettyDock, opts: { announce?: boolean; open?: boolean } = {}): void {
		const prev = this.dock;
		void this.app.setConfig('jettyDock', dock);
		if (dock !== 'top') void this.app.setConfig('jettySidebarOpen', true);
		this.applyDock(dock);
		if (opts.open !== false && dock !== 'top' && !this.opened) this.open({ focus: false });
		if (opts.announce !== false && prev !== dock) {
			const msg = dock === 'top' ? 'Jetty docked at the top.' : `Jetty docked as a collapsible ${dock} sidebar.`;
			new Notice(msg);
		}
	}

	/** Show the dock position the settings now say. */
	applyDockFromConfig(): void {
		this.applyDock();
		if (this.isSidebar && this.app.config.jettySidebarOpen !== false && !this.opened) this.open({ focus: false });
	}

	/** Restore expanded sidebar if saved on launch (called after planks are registered). */
	restoreSidebarIfOpen(): void {
		if (this.isSidebar && this.app.config.jettySidebarOpen !== false && !this.opened) this.open({ focus: false });
	}

	private applyDock(dock = this.dock): void {
		const sidebar = dock !== 'top';
		const ws = this.app.workspace.containerEl;
		this.el.toggleClass('is-sidebar', sidebar);
		this.el.toggleClass('is-sidebar-left', dock === 'left');
		this.el.toggleClass('is-sidebar-right', dock === 'right');
		this.railEl.toggleClass('mod-left', dock === 'left');
		this.railEl.toggleClass('mod-right', dock === 'right');
		this.handleEl.toggleClass('is-sidebar-docked', sidebar);
		if (dock === 'left') {
			ws.prepend(this.railEl, this.el);
		} else if (dock === 'right') {
			ws.append(this.el, this.railEl);
		} else {
			this.railEl.remove();
			this.handleEl.after(this.el);
		}
		this.applyMode();
		setIcon(this.handleIconEl, dock === 'left' ? 'panel-left' : dock === 'right' ? 'panel-right' : 'chevron-down');
		this.dockBtn.empty();
		setIcon(this.dockBtn, 'picture-in-picture');
		const dockLabel = dock === 'top' ? 'Jetty position (Top tray)…' : `Jetty position (${dock === 'left' ? 'Left' : 'Right'} sidebar)…`;
		this.dockBtn.setAttribute('aria-label', dockLabel);
		this.dockBtn.title = dockLabel;
		this.closeBtn.empty();
		if (sidebar) {
			setIcon(this.closeBtn, dock === 'left' ? 'panel-left-close' : 'panel-right-close');
			this.closeBtn.setAttribute('aria-label', 'Collapse Jetty sidebar');
			this.closeBtn.title = 'Collapse Jetty sidebar';
			this.railBtn.empty();
			setIcon(this.railBtn, dock === 'left' ? 'panel-left' : 'panel-right');
			this.resizeEl.setAttribute('aria-orientation', 'vertical');
			this.resizeEl.setAttribute('aria-label', 'Jetty sidebar width');
			this.resizeEl.setAttribute('aria-valuemin', '200');
			this.resizeEl.setAttribute('aria-valuemax', '560');
		} else {
			setIcon(this.closeBtn, 'x');
			this.closeBtn.setAttribute('aria-label', 'Close the Jetty (Esc)');
			this.closeBtn.title = 'Close the Jetty (Esc)';
			this.resizeEl.setAttribute('aria-orientation', 'horizontal');
			this.resizeEl.setAttribute('aria-label', 'Jetty height');
			this.resizeEl.setAttribute('aria-valuemin', '20');
			this.resizeEl.setAttribute('aria-valuemax', '80');
		}
		this.syncSidebarRail();
		this.applySidebarWidth();
		this.syncScrollFades();
		this.onDockChange?.(dock);
	}

	/** The keyboard to the folded sidebar's strip: its open plank's button. */
	private focusRail(): void {
		(this.railEl.querySelector<HTMLElement>('.jetty-sidebar-rail-tabs .is-active') ?? this.railBtn).focus();
	}

	/** ↑ ↓ along the strip (Home, End), Enter opens; → (← on the right) back to the notes beside it. */
	private railKeys(e: KeyboardEvent): void {
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		const btns = [...this.railEl.querySelectorAll<HTMLElement>('.jetty-sidebar-rail-btn')];
		const at = btns.indexOf(e.target as HTMLElement);
		if (at < 0) return;
		const to = (i: number) => { e.preventDefault(); btns[(i + btns.length) % btns.length]!.focus(); };
		if (e.key === 'ArrowDown') to(at + 1);
		else if (e.key === 'ArrowUp') to(at - 1);
		else if (e.key === 'Home') to(0);
		else if (e.key === 'End') to(btns.length - 1);
		else if (e.key === (this.dock === 'left' ? 'ArrowRight' : 'ArrowLeft')) {
			const leaf = this.app.workspace.getMostRecentLeaf?.() ?? this.app.workspace.activeLeaf;
			if (!leaf) return;
			e.preventDefault();
			if (!leaf.parent?.focusStrip(leaf)) this.app.workspace.setActiveLeaf(leaf, { focus: true });
		}
	}

	private syncSidebarRail(): void {
		const showRail = this.isSidebar && !this.opened;
		if (showRail) this.railEl.removeAttribute('hidden');
		else this.railEl.setAttribute('hidden', '');
		this.railTabsEl.empty();
		if (!showRail) return;
		for (const p of this.app.jetty.orderedPlanks()) {
			const b = this.railTabsEl.createEl('button', {
				cls: `clickable-icon jetty-sidebar-rail-btn${p.id === this.plankId ? ' is-active' : ''}`,
				attr: { type: 'button', 'aria-label': p.title, 'data-plank': p.id },
			});
			setTooltip(b, p.title);
			setIcon(b, p.icon ?? 'layout-panel-left');
			b.addEventListener('click', () => this.open({ plank: p.id }));
		}
	}

	private showDockMenu(): void {
		const menu = new Menu();
		const cur = this.dock;
		const addOpt = (dock: JettyDock, title: string, icon: string) => {
			menu.addItem((i) => i.setTitle(cur === dock ? `${title} ✓` : title).setIcon(icon).onClick(() => this.setDock(dock)));
		};
		addOpt('top', 'Top tray', 'panel-top');
		addOpt('left', 'Left sidebar', 'panel-left');
		addOpt('right', 'Right sidebar', 'panel-right');
		if (cur === 'top') {
			menu.addSeparator();
			const w = this.width;
			menu.addItem((i) => i.setTitle(w === 'readable' ? 'Readable width ✓' : 'Readable width').setIcon('fold-horizontal').onClick(() => this.setWidth('readable')));
			menu.addItem((i) => i.setTitle(w === 'window' ? 'Window width ✓' : 'Window width').setIcon('unfold-horizontal').onClick(() => this.setWidth('window')));
		}
		const r = this.dockBtn.getBoundingClientRect();
		menu.showAtPosition({ x: r.left, y: r.bottom + 2 });
	}

	private applyMode(mode = this.mode): void {
		const sidebar = this.isSidebar;
		this.el.toggleClass('is-pinned', !sidebar && mode === 'pinned');
		this.el.toggleClass('is-peek', !sidebar && mode === 'peek');
		this.el.setAttribute('aria-modal', String(!sidebar && mode === 'peek'));
		this.modeBtn.empty();
		setIcon(this.modeBtn, mode === 'peek' ? 'pin' : 'pin-off');
		this.modeBtn.setAttribute('aria-label', mode === 'peek' ? 'Pin the Jetty above the editor' : 'Unpin (peek mode)');
	}

	/** Change the height by `delta` (top tray) or width by `delta * 600` px (sidebar). */
	resize(delta: number): void {
		if (this.isSidebar) {
			const w = clampSidebarWidth(Number(this.app.config.jettySidebarWidth || DEFAULT_JETTY_SIDEBAR_WIDTH) + delta * 600, DEFAULT_JETTY_SIDEBAR_WIDTH);
			void this.app.setConfig('jettySidebarWidth', w);
			this.applySidebarWidth(w);
			return;
		}
		const h = clampHeight(Number(this.app.config.jettyHeight || DEFAULT_CONFIG.jettyHeight) + delta);
		void this.app.setConfig('jettyHeight', h);
		this.applyHeight(h);
	}

	private applyHeight(h = clampHeight(Number(this.app.config.jettyHeight || DEFAULT_CONFIG.jettyHeight))): void {
		this.el.style.setProperty('--jetty-height', `${Math.round(h * 100)}vh`);
		if (!this.isSidebar) this.resizeEl.setAttribute('aria-valuenow', String(Math.round(h * 100)));
		this.syncScrollFades();
	}

	private applySidebarWidth(w = clampSidebarWidth(this.app.config.jettySidebarWidth, DEFAULT_JETTY_SIDEBAR_WIDTH)): void {
		this.el.style.setProperty('--jetty-sidebar-width', `${w}px`);
		if (this.isSidebar) this.resizeEl.setAttribute('aria-valuenow', String(w));
		this.syncScrollFades();
	}

	private updateScrollFade(el: HTMLElement): void {
		const more = !el.hasAttribute('hidden') && el.scrollHeight - el.scrollTop - el.clientHeight > 4;
		el.toggleClass('has-more-below', more);
	}

	private syncScrollFades(): void {
		requestAnimationFrame(() => {
			this.updateScrollFade(this.resultsEl);
			this.updateScrollFade(this.plankEl);
		});
	}

	/** Open a menu of search prefixes at the prefix pill, for mouse discoverability. */
	private showPrefixMenu(): void {
		const menu = new Menu();
		const pick = (prefix: string) => () => {
			this.only = null;
			this.custom = null;
			this.actions = null;
			this.allActions = null;
			this.savedQuery = null;
			this.actionsOf = null;
			this.inputEl.value = prefix;
			void this.update();
			this.inputEl.focus();
		};
		const entries: [string, string][] = [
			['', 'All'],
			['>', '>  Commands'],
			['#', '#  Folders & tags'],
			['/', '/  Headings'],
			['@', '@  Authorities'],
			['+', '+  New note'],
		];
		for (const pre of [...new Set(this.pluginPrefixes())]) {
			const title = this.providerFor(pre)?.title ?? 'Plugin';
			entries.push([pre, `${pre}  ${title}`]);
		}
		entries.push(['?', '?  Shortcuts']);
		for (const [pre, label] of entries) {
			menu.addItem((i) => i.setTitle(label).onClick(pick(pre)));
		}
		const r = this.prefixEl.getBoundingClientRect();
		menu.onHide(() => { if (this.opened && !this.el.contains(document.activeElement)) this.focusZone('input'); });
		menu.showAtPosition({ x: r.left, y: r.bottom + 2 });
	}

	/**
	 * The keyboard on the resize edge: the arrows across it make the Jetty bigger or smaller (Shift, in bigger steps);
	 * the height at the top, the width as a sidebar.
	 */
	private resizeKeys(e: KeyboardEvent): void {
		if (e.altKey || e.ctrlKey || e.metaKey) return;
		if (this.isSidebar) {
			const grow = this.dock === 'left' ? 'ArrowRight' : 'ArrowLeft', shrink = this.dock === 'left' ? 'ArrowLeft' : 'ArrowRight';
			if (e.key !== grow && e.key !== shrink) return;
			e.preventDefault();
			const step = (e.shiftKey ? 64 : 16) * (e.key === grow ? 1 : -1);
			const w = clampSidebarWidth((this.el.getBoundingClientRect().width || this.app.config.jettySidebarWidth) + step, DEFAULT_JETTY_SIDEBAR_WIDTH);
			this.applySidebarWidth(w);
			void this.app.setConfig('jettySidebarWidth', w);
			this.app.workspace.trigger('resize');
			return;
		}
		if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
		e.preventDefault();
		const h = clampHeight(Number(this.app.config.jettyHeight || DEFAULT_CONFIG.jettyHeight) + (e.shiftKey ? 0.1 : 0.03) * (e.key === 'ArrowDown' ? 1 : -1));
		this.applyHeight(h);
		void this.app.setConfig('jettyHeight', h);
	}

	private startResize(e: PointerEvent): void {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		try { this.resizeEl.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
		const rect = this.el.getBoundingClientRect();
		if (this.isSidebar) {
			const dock = this.dock;
			let w = clampSidebarWidth(rect.width || this.app.config.jettySidebarWidth, DEFAULT_JETTY_SIDEBAR_WIDTH);
			const move = (ev: PointerEvent) => {
				w = clampSidebarWidth(dock === 'left' ? ev.clientX - rect.left : rect.right - ev.clientX, DEFAULT_JETTY_SIDEBAR_WIDTH);
				this.applySidebarWidth(w);
				this.app.workspace.trigger('resize');
			};
			const up = () => {
				try { this.resizeEl.releasePointerCapture(e.pointerId); } catch { /* synthetic event */ }
				window.removeEventListener('pointermove', move);
				window.removeEventListener('pointerup', up);
				window.removeEventListener('pointercancel', up);
				this.resizeEl.removeClass('is-dragging');
				document.body.removeClass('is-resizing');
				void this.app.setConfig('jettySidebarWidth', w);
				this.app.workspace.trigger('resize');
			};
			this.resizeEl.addClass('is-dragging');
			document.body.addClass('is-resizing');
			window.addEventListener('pointermove', move);
			window.addEventListener('pointerup', up);
			window.addEventListener('pointercancel', up);
			return;
		}
		const top = rect.top;
		let h = Number(this.app.config.jettyHeight || DEFAULT_CONFIG.jettyHeight);
		const move = (ev: PointerEvent) => { h = clampHeight((ev.clientY - top) / window.innerHeight); this.applyHeight(h); };
		const up = () => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('pointercancel', up);
			document.body.removeClass('is-resizing-jetty');
			void this.app.setConfig('jettyHeight', h);
		};
		document.body.addClass('is-resizing-jetty');
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('pointercancel', up);
	}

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
		this.actions = null;
		this.allActions = null;
		this.savedQuery = null;
		this.actionsOf = null;
		this.custom = null;
		this.renderTabs();
		void this.update();
	}

	/** The editor the Jetty was opened from (or the active note's editor for pinned sidebars), if connected. */
	get targetEditor(): EditorView | null {
		const cm = this.saved?.cm;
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
		const prevSelected = keep ? this.selected : 0;
		const prevScroll = keep ? this.resultsEl.scrollTop : 0;
		if (!this.opened) this.open();
		this.custom = { title, items, onBack: opts.onBack, stay: opts.stay };
		this.actions = null;
		this.allActions = null;
		this.savedQuery = null;
		this.actionsOf = null;
		this.inputEl.value = prevQuery;
		void this.update().then(() => {
			if (!keep) return;
			this.resultsEl.scrollTop = prevScroll;
			this.select(Math.min(prevSelected, Math.max(0, this.items.length - 1)), false);
		});
		this.focusZone('input');
	}

	/** Show a list of actions (for a plank item); Esc or ← returns to the plank. */
	showActionList(title: string, actions: ActionItem[]): void {
		if (!actions.length) return;
		this.savedQuery = this.inputEl.value;
		this.inputEl.value = '';
		this.allActions = actions;
		this.actions = actions;
		this.actionsOf = { id: 'jetty:plank', type: '', title };
		this.renderActions();
		this.focusZone('input');
	}

	/** The row being dragged to reorder a list, while it is. */
	private dragged: SearchResult | null = null;

	/** Let `el` (result `r`) be dragged onto rows of the same group to put the list in another order. */
	private reorderable(el: HTMLElement, r: SearchResult): void {
		const ro = r.reorder!;
		el.draggable = true;
		el.addClass('is-reorderable');
		el.addEventListener('dragstart', (e) => {
			this.dragged = r;
			e.dataTransfer?.setData('text/x-reedlight-reorder', `${ro.group}:${ro.index}`);
			if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
			el.addClass('is-dragging');
		});
		el.addEventListener('dragend', () => { this.dragged = null; el.removeClass('is-dragging'); });
		el.addEventListener('dragover', (e) => {
			if (!this.dragged?.reorder || this.dragged.reorder.group !== ro.group || this.dragged === r) return;
			e.preventDefault();
			if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
			el.addClass('is-drop-target');
		});
		el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget as Node | null)) el.removeClass('is-drop-target'); });
		el.addEventListener('drop', (e) => {
			el.removeClass('is-drop-target');
			const from = this.dragged;
			this.dragged = null;
			if (!from?.reorder || from.reorder.group !== ro.group || from === r) return;
			e.preventDefault();
			void Promise.resolve(from.reorder.move(ro.index)).catch((err: unknown) => new Notice(err instanceof Error ? err.message : String(err)));
		});
	}

	private renderTabs(): void {
		this.tabsEl.empty();
		this.app.jetty.orderedPlanks().forEach((p, i) => {
			const active = p.id === this.plankId;
			const tab = this.tabsEl.createEl('button', {
				cls: 'jetty-tab',
				attr: { type: 'button', role: 'tab', id: `jetty-tab-${i}`, 'aria-selected': String(active), tabindex: active ? '0' : '-1', 'data-plank': p.id, title: p.title },
			});
			if (p.icon) setIcon(tab.createSpan({ cls: 'jetty-tab-icon' }), p.icon);
			tab.createSpan({ cls: 'jetty-tab-title', text: p.title });
			tab.toggleClass('is-active', active);
			tab.addEventListener('click', () => { this.showPlank(p.id); this.focusZone('tabs'); });
			// Drag a tab onto another to reorder, or (when docked at top) onto a window edge to pin it as a sidebar.
			tab.draggable = true;
			tab.addEventListener('dragstart', (e) => {
				this.draggingPlankId = p.id;
				e.dataTransfer?.setData('text/x-reedlight-plank', p.id);
				if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
				tab.addClass('is-dragging');
				if (!this.isSidebar) this.onPlankDragStart?.(p.id);
			});
			tab.addEventListener('dragend', () => {
				this.draggingPlankId = null;
				tab.removeClass('is-dragging');
				this.onPlankDragEnd?.();
			});
			tab.addEventListener('contextmenu', (e) => { if (!this.isSidebar) this.onTabContextMenu?.(e, p.id); });
			const isPlankDrag = (e: DragEvent) => !!this.draggingPlankId || !!e.dataTransfer?.types.includes('text/x-reedlight-plank');
			tab.addEventListener('dragenter', (e) => {
				if (!isPlankDrag(e)) return;
				e.preventDefault();
				if (this.draggingPlankId !== p.id) tab.addClass('is-drop-target');
			});
			tab.addEventListener('dragover', (e) => {
				if (!isPlankDrag(e)) return;
				e.preventDefault();
				if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
				if (this.draggingPlankId !== p.id) tab.addClass('is-drop-target');
			});
			tab.addEventListener('dragleave', (e) => { if (!tab.contains(e.relatedTarget as Node | null)) tab.removeClass('is-drop-target'); });
			tab.addEventListener('drop', (e) => {
				tab.removeClass('is-drop-target');
				const id = e.dataTransfer?.getData('text/x-reedlight-plank') || this.draggingPlankId;
				this.draggingPlankId = null;
				if (!id || id === p.id) return;
				e.preventDefault();
				e.stopPropagation();
				this.onPlankDragEnd?.();
				this.app.workspace.trigger('jetty-move-plank', id, p.id);
			});
			if (active) this.plankEl.setAttribute('aria-labelledby', tab.id);
		});
		// Docked at a side or on a phone the row scrolls: keep the chosen plank in view.
		if (this.isSidebar || document.body.hasClass('is-compact')) this.tabsEl.querySelector<HTMLElement>('.jetty-tab.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		this.updateTabsOverflow();
	}

	/** Mark which ends of the plank row hide tabs, so only those ends fade (compact.css). */
	private updateTabsOverflow(): void {
		const s = this.tabsEl;
		const over = s.scrollWidth - s.clientWidth > 1;
		s.toggleClass('mod-overflowing', over);
		s.toggleClass('mod-hidden-start', over && s.scrollLeft > 1);
		s.toggleClass('mod-hidden-end', over && s.scrollLeft < s.scrollWidth - s.clientWidth - 1);
	}

	private renderPlank(): Promise<void> {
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
				.finally(() => this.syncScrollFades());
		} catch {
			console.error(`Jetty plank ${plank.id} failed`);
			this.syncScrollFades();
			return Promise.resolve();
		}
	}

	/** Draw again what is showing (results or the plank), keeping the keyboard where it was. */
	async refresh(): Promise<void> {
		if (!this.opened || this.actions) return;
		if (!this.plankEl.hasAttribute('hidden')) await this.refreshPlank();
		else { const sel = this.selected; await this.update(); this.select(sel, false); }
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

	// -----------------------------------------------------------------------------------------------
	// Search and results

	/** Show the plank (empty input) or search the providers for the prefix. */
	async update(): Promise<void> {
		const q = parsePrefix(this.inputEl.value, this.pluginPrefixes());
		this.prefixEl.setText(this.only ?? PREFIX_LABEL[q.prefix] ?? this.providerFor(q.prefix)?.title ?? '');
		this.prefixEl.toggleClass('is-filtered', q.prefix !== '' || !!this.only);
		// The list shows results, not the plank: its tab then marks only where clearing the search goes back to.
		this.tabsEl.toggleClass('is-searching', !!(this.actions || this.custom || q.prefix || q.text));
		if (this.actions) { this.renderActions(); return; }
		if (this.custom) {
			const words = this.inputEl.value.toLowerCase().split(/\s+/).filter(Boolean);
			this.items = this.custom.items.filter((r) => words.every((w) => `${r.title} ${r.detail ?? ''}`.toLowerCase().includes(w)));
			this.prefixEl.setText(this.custom.title);
			this.prefixEl.addClass('is-filtered');
			this.selected = 0;
			this.renderResults([{ type: this.custom.title, items: this.items, total: this.items.length }], '');
			return;
		}
		if (!q.prefix && !q.text) {
			this.resultsEl.setAttribute('hidden', '');
			this.plankEl.removeAttribute('hidden');
			this.inputEl.setAttribute('aria-expanded', 'false');
			this.inputEl.removeAttribute('aria-activedescendant');
			this.items = [];
			// Entering a plank (opening the Jetty, choosing a plank, clearing the search) starts at its top, not where
			// this or another plank was left.
			this.plankEl.scrollTop = 0;
			await this.renderPlank();
			return;
		}
		const seq = ++this.seq;
		const providers = [...this.app.jetty.providers.values()].filter((p) => p.prefixes.includes(q.prefix));
		const only = this.only ?? undefined;
		const lists = await Promise.all(providers.map(async (p) => {
			try { return await p.search({ ...q, only }); } catch { console.error(`Jetty search provider ${p.id} failed`); return []; }
		}));
		if (seq !== this.seq || !this.opened) return;
		const merged = mergeResults(lists);
		// Locked notes never reach the results, whichever provider found them.
		let all = merged.results.filter((r) => !(r.file && this.app.isLocked(r.file)));
		if (only) all = all.filter((r) => r.type === only);
		const groups = groupResults(all, only || q.prefix ? 200 : 5, merged.totals);
		// A "show all" row closes each group that has more.
		this.items = [];
		for (const g of groups) {
			this.items.push(...g.items);
			if (!only && g.total > g.items.length) {
				const more: SearchResult = { id: `jetty:more:${g.type}`, type: g.type, title: `Show all ${g.total}`, icon: 'chevrons-down', open: () => this.showAll(g.type) };
				g.items = [...g.items, more];
				this.items.push(more);
			}
		}
		this.selected = 0;
		this.renderResults(groups, q.prefix);
	}

	/** The search's placeholder and label: the Jetty's prefixes, then those plugins add ("~"). */
	private describePrefixes(): void {
		const extra = [...new Set(this.pluginPrefixes())];
		this.inputEl.placeholder = `Search, or type ${['>', '#', '/', '@', '+', ...extra, '?'].join(' ')}`;
		const theirs = extra.map((p) => `, ${p} for ${(this.providerFor(p)?.title ?? 'a plugin').toLowerCase()}`).join('');
		this.inputEl.setAttribute('aria-label', `Search notes, commands and more. Type > for commands, # for folders and tags, / for headings${theirs}, ? for shortcuts.`);
	}

	/** Prefixes plugins' search providers answer ("~"), besides the Jetty's own. */
	private pluginPrefixes(): string[] {
		return [...this.app.jetty.providers.values()].flatMap((p) => p.prefixes.filter(isPluginPrefix));
	}

	/** The plugin provider answering a prefix of its own, for its label and what to say with nothing found. */
	private providerFor(prefix: string) {
		return isPluginPrefix(prefix) ? [...this.app.jetty.providers.values()].find((p) => p.prefixes.includes(prefix)) : undefined;
	}

	private emptyText(prefix: string): string {
		return EMPTY[prefix] ?? this.providerFor(prefix)?.empty ?? 'No matches.';
	}

	private renderResults(groups: ReturnType<typeof groupResults>, prefix: string): void {
		this.plankEl.setAttribute('hidden', '');
		this.resultsEl.removeAttribute('hidden');
		this.resultsEl.empty();
		this.resultsEl.setAttribute('aria-label', 'Results');
		this.inputEl.setAttribute('aria-expanded', 'true');
		let i = 0;
		for (const g of groups) {
			// Full-text matches keep the matching line under the note's name: two lines for every row of that group.
			const group = this.resultsEl.createDiv({ cls: `jetty-group${g.type === 'In notes' ? ' mod-two-line' : ''}`, attr: { role: 'group', 'aria-label': g.type } });
			const head = group.createDiv({ cls: 'jetty-group-title', attr: { 'aria-hidden': 'true' } });
			head.createSpan({ text: g.type });
			const shown = g.items.filter((r) => !r.id.startsWith('jetty:more:')).length;
			if (g.total > shown) head.createSpan({ cls: 'jetty-group-more', text: `${shown} of ${g.total}` });
			for (const r of g.items) {
				const el = this.renderOption(group, i++, r.title, r.tree ? undefined : r.detail, r.icon, r.hint, r.detailRanges);
				if (r.tip) { el.title = r.tip; el.setAttribute('aria-description', r.tip); }
				if (r.detailRanges?.length && !r.tree) el.addClass('mod-two-line');
				if (r.tree) renderTree(el, r.tree);
				if (r.id.startsWith('jetty:more:')) el.addClass('is-more');
				if (r.reorder) this.reorderable(el, r);
			}
		}
		if (!this.items.length) this.resultsEl.createDiv({ cls: 'jetty-empty', text: this.emptyText(prefix) });
		this.resultsEl.scrollTop = 0;
		this.select(0, false); // the first row is in view: no need to make the browser lay out to scroll
		this.syncScrollFades();
		const n = this.items.length;
		this.liveEl.setText(n ? `${n} result${n === 1 ? '' : 's'}` : this.emptyText(prefix));
	}


	private renderOption(parent: HTMLElement, i: number, title: string, detail?: string, icon?: string, hint?: string, ranges?: [number, number][]): HTMLElement {
		const opt = parent.createDiv({ cls: 'jetty-option', attr: { role: 'option', id: `jetty-opt-${i}`, 'aria-selected': 'false' } });
		if (icon) setIcon(opt.createSpan({ cls: 'jetty-option-icon' }), icon);
		const text = opt.createDiv({ cls: 'jetty-option-text' });
		text.createDiv({ cls: 'jetty-option-title', text: title });
		if (detail) appendMarked(text.createDiv({ cls: 'jetty-option-detail' }), detail, ranges ?? []);
		if (hint) opt.createEl('kbd', { cls: 'jetty-option-hint keycap', text: hint });
		opt.addEventListener('mousemove', (e) => { if (pointerMoved(e) && this.selected !== i) this.select(i, false); });
		opt.addEventListener('click', (e) => { this.select(i); this.choose(this.whereFor(e)); });
		// Right-click: a result's actions as a menu (not in a list of actions, which is already one).
		opt.addEventListener('contextmenu', (e) => {
			const r = this.actions ? null : this.items[i];
			if (!r || r.id.startsWith('jetty:more:')) { e.preventDefault(); return; }
			this.select(i, false);
			this.showMenu(e, this.resultActions(r));
		});
		return opt;
	}

	private select(i: number, scroll = true): void {
		const count = this.actions ? this.actions.length : this.items.length;
		if (!count) { this.inputEl.removeAttribute('aria-activedescendant'); return; }
		const prev = this.resultsEl.querySelector<HTMLElement>('.jetty-option.is-selected');
		this.selected = Math.max(0, Math.min(count - 1, i));
		const next = document.getElementById(`jetty-opt-${this.selected}`);
		if (prev && prev !== next) {
			prev.removeClass('is-selected');
			prev.setAttribute('aria-selected', 'false');
		}
		if (next && this.resultsEl.contains(next)) {
			next.addClass('is-selected');
			next.setAttribute('aria-selected', 'true');
			if (scroll) revealInList(this.resultsEl, next);
		}
		this.inputEl.setAttribute('aria-activedescendant', `jetty-opt-${this.selected}`);
		this.resultsEl.setAttribute('aria-activedescendant', `jetty-opt-${this.selected}`);
	}

	private whereFor(e: KeyboardEvent | MouseEvent): Where {
		if (e.shiftKey) return 'insert';
		if (Platform.isMacOS ? e.metaKey : e.ctrlKey) return 'right';
		if (e.altKey) return 'below';
		return 'current';
	}

	/** Enter (and variants) on the selected result or action. */
	private choose(where: Where): void {
		if (this.actions) {
			const a = this.actions[this.selected];
			if (!a) return;
			this.close();
			void Promise.resolve(a.run()).catch((e: unknown) => new Notice(e instanceof Error ? e.message : String(e)));
			return;
		}
		const r = this.items[this.selected];
		if (!r) return;
		if (r.id.startsWith('jetty:more:')) { this.showAll(r.type); return; }
		if (where === 'insert') {
			const text = r.insert?.() ?? null;
			if (!text) { new Notice(`“${r.title}” cannot be inserted as a link.`); return; }
			this.insertText(text);
			return;
		}
		if (!r.open) return;
		if (!this.custom?.stay) this.close();
		void Promise.resolve(r.open(where)).catch((e: unknown) => new Notice(e instanceof Error ? e.message : String(e)));
	}

	/** Every result of one group. Esc returns to all groups. */
	showAll(type: string): void {
		this.only = type;
		void this.update();
		this.liveEl.setText(`All ${type}`);
	}

	/** → or Mod+.: the actions for the selected result. */
	private showActions(): boolean {
		const r = this.items[this.selected];
		if (!r || this.actions || r.id.startsWith('jetty:more:')) return false;
		const list = this.resultActions(r);
		if (!list.length) return false;
		this.savedQuery = this.inputEl.value;
		this.inputEl.value = '';
		this.allActions = list;
		this.actions = list;
		this.actionsOf = r;
		this.renderActions();
		this.focusZone('input');
		return true;
	}

	/**
	 * A right-click menu of `items` at the mouse: the same actions → offers. The keyboard comes back to the Jetty
	 * when it closes.
	 */
	showMenu(e: MouseEvent, items: ActionItem[]): void {
		e.preventDefault();
		e.stopPropagation();
		if (!items.length) return;
		const menu = new Menu();
		for (const a of items) menu.addItem((i) => i.setTitle(a.title).setIcon(a.icon ?? null).onClick(() => { void a.run(); }));
		menu.onHide(() => { if (this.opened && !this.el.contains(document.activeElement)) this.focusZone(this.plankEl.hasAttribute('hidden') ? 'input' : 'plank'); });
		menu.showAtMouseEvent(e);
	}

	/** What can be done with a result: open it here, to the right or below; a note's actions; plugins' actions. */
	private resultActions(r: SearchResult): ActionItem[] {
		const list: ActionItem[] = [];
		if (r.open) {
			list.push({ title: 'Open', icon: 'arrow-right', run: () => r.open!('current') });
			list.push({ title: 'Open to the right', icon: 'separator-vertical', run: () => r.open!('right') });
			list.push({ title: 'Open below', icon: 'separator-horizontal', run: () => r.open!('below') });
		}
		// A note: everything that can be done to it (file commands, links, plugins' file actions).
		if (r.file instanceof TFile) list.push(...noteActions(this.app, this, r.file).filter((a) => !/^Open( to the right| below)?$/.test(a.title)));
		const targetCm = this.targetEditor;
		if (r.insert?.()) list.push({ title: 'Insert as a link', icon: 'link', run: () => { const cm = targetCm?.dom.isConnected ? targetCm : this.targetEditor; const t = r.insert!(); if (cm && t) { cm.dispatch(cm.state.replaceSelection(t)); cm.focus(); } } });
		for (const a of this.app.jetty.actionsFor(r)) list.push({ title: a.title, icon: a.icon, run: () => a.run(r) });
		return list;
	}

	private renderActions(): void {
		const list = this.actions ?? [];
		this.plankEl.setAttribute('hidden', '');
		this.resultsEl.removeAttribute('hidden');
		this.resultsEl.empty();
		const title = `Actions for ${this.actionsOf?.title ?? ''}`;
		this.resultsEl.setAttribute('aria-label', title);
		const group = this.resultsEl.createDiv({ cls: 'jetty-group', attr: { role: 'group', 'aria-label': title } });
		const head = group.createDiv({ cls: 'jetty-group-title', attr: { 'aria-hidden': 'true' } });
		head.createSpan({ text: title });
		head.createSpan({ cls: 'jetty-group-more', text: '← back' });
		list.forEach((a, i) => this.renderOption(group, i, a.title, undefined, a.icon));
		this.select(0);
		this.syncScrollFades();
		this.liveEl.setText(`${title}: ${list.length} actions`);
	}

	private leaveActions(): void {
		const of = this.actionsOf;
		const prevQuery = this.savedQuery;
		this.actions = null;
		this.allActions = null;
		this.savedQuery = null;
		this.actionsOf = null;
		if (prevQuery !== null) this.inputEl.value = prevQuery;
		if (of?.id === 'jetty:plank') {
			void this.update().then(() => this.focusZone('plank'));
			return;
		}
		void this.update().then(() => this.select(Math.max(0, this.items.findIndex((r) => r.id === of?.id && r.type === of?.type))));
	}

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

	private focusZone(z: Zone): void {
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
				if (this.actions) this.leaveActions();
				else if (zone !== 'input') this.focusZone('input');
				else if (this.only) { this.only = null; void this.update(); }
				else if (this.custom && this.inputEl.value) { this.inputEl.value = ''; void this.update(); }
				else if (this.custom?.onBack) { const back = this.custom.onBack; this.custom = null; this.inputEl.value = ''; back(); }
				else if (this.custom) { this.custom = null; this.inputEl.value = ''; void this.update(); }
				else if (this.inputEl.value) { this.inputEl.value = ''; void this.update(); }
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
						this.select(Math.max(0, this.selected));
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
					if (step === -1 && this.selected === 0) { if (zone === 'results') this.focusZone('input'); return; }
					this.select(Math.min(this.selected + step, (this.actions ? this.actions.length : this.items.length) - 1));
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
				if (e.key === 'ArrowLeft' && this.actions && (zone !== 'input' || this.inputEl.selectionStart === 0)) { handled(); this.leaveActions(); return; }
				// With nothing typed, ← and → move to the previous or next plank.
				if (zone === 'input' && !this.inputEl.value && !this.actions && !this.custom && !this.plankEl.hasAttribute('hidden') && !e.shiftKey && !mod && !e.altKey) {
					handled();
					const planks = this.app.jetty.orderedPlanks();
					const at = planks.findIndex((p) => p.id === this.plankId);
					const next = planks[(at + (e.key === 'ArrowRight' ? 1 : -1) + planks.length) % planks.length];
					if (next) this.showPlank(next.id);
					return;
				}
				if (e.key === 'ArrowRight' && listy && !this.actions && !this.resultsEl.hasAttribute('hidden')) {
					const atEnd = zone === 'results' || (this.inputEl.selectionStart === this.inputEl.value.length && this.inputEl.selectionEnd === this.inputEl.value.length);
					if (atEnd && this.showActions()) handled();
				}
				return;
			case '.':
				if (mod && listy) { handled(); this.showActions(); }
				else if (mod && zone === 'plank' && (document.activeElement as HTMLElement | null)?.dataset.jettyActions !== undefined) { handled(); document.activeElement!.dispatchEvent(new CustomEvent('jetty-actions')); }
				return;
			case 'Enter':
				if (listy && !this.resultsEl.hasAttribute('hidden')) { handled(); this.choose(this.whereFor(e)); return; }
				if (zone === 'plank' && document.activeElement instanceof HTMLElement && document.activeElement.dataset.jettyItem !== undefined) {
					handled();
					document.activeElement.dispatchEvent(new CustomEvent('jetty-choose', { detail: this.whereFor(e) }));
				}
				return;
		}
	}
}
