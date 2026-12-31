/**
 * A pane holding a view: what it shows, its history, and opening files in it (workspace.ts).
 */
import type { App } from './app';
import { Events } from './events';
import { TFile } from './files';
import { setIcon } from './icons';
import { addTabFrame } from './tab-frame';
import { Menu } from './ui';
import { EmptyView, FileView, ItemView, View } from './view';
import type { LeafHistoryEntry, OpenViewState, ViewState, Workspace } from './workspace';
import type { WorkspaceItem } from './workspace-item';
import type { WorkspaceTabs } from './workspace-tabs';

/** A pane holding a view. */
export class WorkspaceLeaf extends Events {
	app: App;
	view: View;
	parent: WorkspaceTabs | null = null;
	containerEl: HTMLElement;
	tabHeaderEl: HTMLElement;
	private tabIconEl: HTMLElement;
	private tabTitleEl: HTMLElement;
	pinned = false;
	/**
	 * Where this pane has been, for Back and Forward (newest last): a note replaced by another is one Back away,
	 * at the place the cursor was.
	 */
	history: { back: LeafHistoryEntry[]; forward: LeafHistoryEntry[] } = { back: [], forward: [] };
	private navigating = false;
	/** The keyboard into the view, past its header. False when nothing in it takes it. */
	focusBody(): boolean {
		const view = this.view as ItemView | undefined, was = document.activeElement;
		if (view && 'focusBody' in view) view.focusBody();
		return document.activeElement !== was;
	}

	/** The keyboard up out of the page: to its tab, or, with the tabs down the side, to what is above them (the Jetty). */
	focusAbove(from: HTMLElement = this.containerEl): boolean {
		return !!this.parent && (this.parent.leaveTop(from) || this.parent.focusStrip(this));
	}

	/** The keyboard left out of the page: to its tab, when the tabs run down that side. */
	focusBeside(): boolean { return !!this.parent?.tabsBeside && this.parent.focusStrip(this); }

	/** The keyboard into this tab from the tab bar above: its header's Back button, else into the view. */
	focusFromStrip(): void {
		if (this.workspace.activeLeaf !== this) this.workspace.setActiveLeaf(this, { focus: false });
		const view = this.view as ItemView | undefined;
		const back = view?.containerEl.querySelector<HTMLElement>('.view-header-nav button');
		if (view?.navigation && back && back.getClientRects().length) back.focus();
		else if (view && 'focusBody' in view) view.focusBody();
		else this.workspace.setActiveLeaf(this, { focus: true });
	}

	/** The spine a stacked tab shows its title on (see WorkspaceTabs.stacked). */
	private spineEl: HTMLElement | null = null;

	/** Its spine in looseleaf tabs (null otherwise): looseleaf's tab, for the keyboard. */
	get spine(): HTMLElement | null { return this.spineEl; }

	setSpine(on: boolean): void {
		if (!on) { this.spineEl?.remove(); this.spineEl = null; return; }
		if (!this.spineEl) {
			this.spineEl = createDiv({ cls: 'workspace-leaf-spine', attr: { role: 'button', tabindex: '0' } });
			// Its own close button, since the tab strip (and its close buttons) is hidden while stacked.
			const close = this.spineEl.createDiv({ cls: 'workspace-leaf-spine-close clickable-icon', attr: { role: 'button', tabindex: '0', 'aria-label': 'Close' } });
			setIcon(close, 'x');
			close.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
			close.addEventListener('click', (e) => { e.stopPropagation(); this.detach(); });
			close.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); this.detach(); } });
			this.spineEl.createDiv({ cls: 'workspace-leaf-spine-title' });
			// Drag a spine as you would a tab: along the spines, onto another pane (its edges split it), or to the
			// window's edges. So a press must not be prevented (that stops a drag starting); a click brings it forward.
			this.spineEl.setAttribute('draggable', 'true');
			this.spineEl.addEventListener('dragstart', (e) => {
				if (!e.dataTransfer) return;
				e.dataTransfer.effectAllowed = 'move';
				e.dataTransfer.setData('application/x-ragstone-tab', this.getDisplayText());
				this.workspace.startTabDrag(this, e);
			});
			this.spineEl.addEventListener('dragend', () => this.workspace.endTabDrag());
			this.spineEl.addEventListener('mousedown', (e) => {
				if (e.button === 1) { e.preventDefault(); this.detach(); }
			});
			this.spineEl.addEventListener('click', (e) => {
				if (e.button !== 0 || (e.target as Element).closest('.workspace-leaf-spine-close')) return;
				this.workspace.setActiveLeaf(this, { focus: true });
			});
			this.spineEl.addEventListener('keydown', (e) => {
				if (e.target !== this.spineEl) return;
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					this.workspace.setActiveLeaf(this, { focus: true });
					return;
				}
				if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && this.parent) {
					// ⌥← ⌥→: the page one place along, as dragging its spine would.
					e.preventDefault();
					this.parent.moveTab(this, e.key === 'ArrowLeft' ? -1 : 1);
					window.setTimeout(() => this.spineEl?.focus(), 0);
					return;
				}
				if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !this.parent) return;
				// The spines are looseleaf's tabs: ← → along them and on to New tab, ↓ into this page, ↑ to New tab above.
				if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
					if (this.parent.stepStrip(this.spineEl!, e.key === 'ArrowRight' ? 1 : -1)) e.preventDefault();
				} else if (e.key === 'ArrowDown') {
					e.preventDefault();
					this.focusFromStrip();
				} else if (e.key === 'ArrowUp') {
					if (this.parent.focusNewTab() || this.parent.leaveStrip(this.spineEl!)) e.preventDefault();
				}
			});
			// A folded spine the keyboard comes to slides into view, as a click would bring it.
			this.spineEl.addEventListener('focus', () => { if (this.parent?.stacked) this.parent.revealStacked(this); });
			this.containerEl.prepend(this.spineEl);
		}
		this.spineEl.querySelector('.workspace-leaf-spine-title')!.setText(this.view.getDisplayText());
		this.spineEl.setAttribute('aria-label', `Show ${this.view.getDisplayText()}`);
	}
	/** When it was last active, for getMostRecentLeaf. */
	activeTime = 0;
	private working: Promise<void> = Promise.resolve();
	/** Closed: a file still opening in it is let go, and it is never the active pane again. */
	closed = false;

	constructor(public workspace: Workspace) {
		super();
		this.app = workspace.app;
		this.containerEl = createDiv({ cls: 'workspace-leaf' });
		this.tabHeaderEl = createDiv({ cls: 'workspace-tab-header', attr: { draggable: 'true', role: 'tab', tabindex: '0', 'aria-selected': 'false', 'data-alt-arrows': '' } });
		// Drag a tab: along a tab bar, onto another pane (its edges split it), or to the window's edges.
		this.tabHeaderEl.addEventListener('dragstart', (e) => {
			if (!e.dataTransfer) return;
			e.dataTransfer.effectAllowed = 'move';
			e.dataTransfer.setData('application/x-ragstone-tab', this.getDisplayText());
			this.workspace.startTabDrag(this, e);
		});
		this.tabHeaderEl.addEventListener('dragend', () => this.workspace.endTabDrag());
		addTabFrame(this.tabHeaderEl);
		this.tabIconEl = this.tabHeaderEl.createDiv({ cls: 'workspace-tab-header-inner-icon' });
		this.tabTitleEl = this.tabHeaderEl.createDiv({ cls: 'workspace-tab-header-inner-title tab-title' });
		const close = this.tabHeaderEl.createDiv({ cls: 'workspace-tab-header-inner-close-button clickable-icon', attr: { role: 'button', tabindex: '0', 'aria-label': 'Close' } });
		setIcon(close, 'x');
		const closeOrUnpin = (e: Event) => {
			e.stopPropagation();
			if (this.pinned) { this.setPinned(false); this.updateHeader(); this.workspace.requestSaveLayout(); }
			else this.detach();
		};
		close.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
		close.addEventListener('click', closeOrUnpin);
		close.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); closeOrUnpin(e); } });
		this.tabHeaderEl.addEventListener('mousedown', (e) => {
			if (e.button === 1) { e.preventDefault(); this.detach(); return; }
			if (e.button !== 0) return;
			if (this.isSidebar()) this.parent?.selectTab(this);
			else this.workspace.setActiveLeaf(this, { focus: true });
		});
		this.tabHeaderEl.addEventListener('keydown', (e) => {
			if (e.target !== this.tabHeaderEl) return;
			// ← → along a bar, ↑ ↓ along a column (WorkspaceTabs.stripKey).
			const to = this.parent?.stripKey(e.key) ?? null;
			const plain = !e.ctrlKey && !e.metaKey && !e.shiftKey;
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				// Shown, with the keyboard kept on the tab bar: ← → go on along it, ↓ into the note.
				if (this.isSidebar()) this.parent?.selectTab(this);
				else this.workspace.setActiveLeaf(this, { focus: false });
				this.tabHeaderEl.focus();
			} else if (to && typeof to === 'object' && this.parent && e.altKey && plain) {
				// ⌥← ⌥→ (Alt; ⌥↑ ⌥↓ in a column): the tab one place along, as dragging it would.
				e.preventDefault();
				this.parent.moveTab(this, to.by);
			} else if ((to === 'in' || to === 'out') && !e.altKey && plain && !this.isSidebar()) {
				// ↓ (→ from a column) to the note's header (Back), or into the view; ↑ to what is above the tabs (the Jetty, which the app
				// answers for by cancelling this event).
				if (to === 'in') {
					e.preventDefault();
					this.focusFromStrip();
				} else if (this.parent?.leaveStrip(this.tabHeaderEl)) {
					e.preventDefault();
				}
			} else if (to && typeof to === 'object' && this.parent) {
				// Along the tab bar: the tabs, then its buttons (New tab, the tab list), then what is beside the bar.
				if (this.parent.stepStrip(this.tabHeaderEl, to.by)) e.preventDefault();
			}
		});
		this.tabHeaderEl.addEventListener('contextmenu', (e) => {
			const menu = new Menu();
			// Each item runs a command for this pane (falling back to the action if the command is absent).
			const run = (id: string, fallback: () => unknown) => () => { if (!this.app.commands.executeCommandById(id, { leaf: this })) fallback(); };
			e.preventDefault();
			e.stopPropagation();
			const ws = this.workspace;
			const tabs = this.parent;
			const count = tabs?.children.length ?? 1;
			const after = tabs ? tabs.children.length - 1 - tabs.children.indexOf(this) : 0;
			menu.addItem((i) => i.setTitle('Close').setIcon('x').onClick(run('app:close-tab', () => this.detach())));
			if (count > 1) menu.addItem((i) => i.setTitle('Close the other tabs').setIcon('x').onClick(() => { ws.closeOtherTabs(this); }));
			if (after > 0) menu.addItem((i) => i.setTitle('Close tabs to the right').setIcon('arrow-right').onClick(() => { ws.closeTabsToRight(this); }));
			menu.addItem((i) => i.setTitle(this.pinned ? 'Unpin' : 'Pin').setIcon('pin').onClick(() => { this.setPinned(!this.pinned); this.updateHeader(); ws.requestSaveLayout(); }));
			menu.addItem((i) => i.setTitle('Duplicate tab').setIcon('copy').onClick(() => {
				if (!tabs) return;
				const copy = ws.createLeafInTabs(tabs, tabs.children.indexOf(this) + 1);
				void copy.setViewState({ ...this.getViewState(), active: true }).then(() => ws.setActiveLeaf(copy, { focus: true }));
			}));
			// Panes and tab stacks: not where one pane shows at a time (a phone), as the commands are not offered there.
			if (!this.workspace.singlePane) {
				menu.addSeparator();
				menu.addItem((i) => i.setTitle('Split right').setIcon('separator-vertical').onClick(run('app:split-right', () => ws.duplicateLeaf(this, 'vertical'))));
				menu.addItem((i) => i.setTitle('Split down').setIcon('separator-horizontal').onClick(run('app:split-down', () => ws.duplicateLeaf(this, 'horizontal'))));
				menu.addItem((i) => i.setTitle('Split left').setIcon('separator-vertical').onClick(run('app:split-left', () => ws.duplicateLeaf(this, 'vertical', true))));
				menu.addItem((i) => i.setTitle('Split up').setIcon('separator-horizontal').onClick(run('app:split-up', () => ws.duplicateLeaf(this, 'horizontal', true))));
				if (count > 1 || ws.rootTabs().length > 1) {
					for (const [dir, name] of [['right', 'right'], ['down', 'below'], ['left', 'left'], ['up', 'above']] as const) {
						menu.addItem((i) => i.setTitle(`Move to the pane ${name}`).setIcon('move').onClick(() => { ws.moveLeafToPane(this, dir); }));
					}
				}
				menu.addItem((i) => i.setTitle(tabs?.stacked ? 'Turn off looseleaf tabs' : 'Looseleaf tabs').setIcon('layers').onClick(() => tabs?.setStacked(!tabs.stacked)));
			}
			menu.addSeparator();
			this.view.onPaneMenu(menu, 'tab-header');
			menu.showAtMouseEvent(e);
		});
		this.containerEl.addEventListener('mousedown', (e) => {
			// Not on a looseleaf spine: a press there may start a drag, and its click brings the tab forward.
			if ((e.target as Element | null)?.closest?.('.workspace-leaf-spine')) return;
			if (!this.isSidebar() && this.workspace.activeLeaf !== this) this.workspace.setActiveLeaf(this, { focus: false });
		}, true);
		this.containerEl.addEventListener('focusin', () => { if (!this.isSidebar() && this.workspace.activeLeaf !== this) this.workspace.setActiveLeaf(this, { focus: false }); });
		this.view = new EmptyView(this);
		this.containerEl.appendChild(this.view.containerEl);
		this.view.load();
		void this.view.onOpen();
		this.updateHeader();
	}

	/** Always false: there are no sidebars (kept for plugins that check). */
	isSidebar(): boolean { return false; }

	getRoot(): WorkspaceItem | null { return this.parent?.getRoot() ?? null; }

	getViewState(): ViewState {
		return { type: this.view.getViewType(), state: this.view.getState(), pinned: this.pinned };
	}

	/** Show a view of `state.type` with `state.state`. Calls are queued, so they never overlap. */
	setViewState(state: ViewState, eState?: Record<string, unknown>): Promise<void> {
		const run = async () => {
			if (this.closed) return;
			// Leaving a note or file for another: remember it for Back (not while going Back or Forward).
			if (!this.navigating && this.view instanceof FileView && this.view.file) {
				const next = (state.state as { file?: unknown } | undefined)?.file;
				if (state.type !== this.view.getViewType() || next !== this.view.file.path) {
					this.history.back.push({ state: this.getViewState(), eState: this.view.getEphemeralState() });
					if (this.history.back.length > 50) this.history.back.shift();
					this.history.forward = [];
				}
			}
			if (this.view.getViewType() !== state.type) {
				const creator = this.workspace.getViewCreator(state.type);
				if (!creator) throw new Error(`No view of type “${state.type}” is registered`);
				const old = this.view;
				await old.onClose();
				if (this.closed) return;
				old.unload();
				old.containerEl.detach();
				const view = creator(this);
				this.view = view;
				view.containerEl.dataset.type = state.type;
				this.containerEl.appendChild(view.containerEl);
				view.load();
				await view.onOpen();
				if (this.closed) { await view.onClose(); view.unload(); return; }
				// The active pane now shows something else: tell listeners, as a change of pane would.
				if (this.workspace.activeLeaf === this) {
					this.workspace.trigger('active-leaf-change', this);
					this.workspace.trigger('layout-change');
				}
			}
			await this.view.setState(state.state ?? {}, { history: false });
			if (this.closed) return;
			if (eState) this.view.setEphemeralState(eState);
			if (state.pinned !== undefined) this.pinned = state.pinned;
			this.updateHeader();
			this.workspace.requestSaveLayout();
			if (state.active) this.workspace.setActiveLeaf(this, { focus: true });
		};
		this.working = this.working.then(run, run);
		return this.working;
	}

	async openFile(file: TFile, openState: OpenViewState = {}): Promise<void> {
		// A locked note asks for the passphrase first; without it, nothing opens.
		if (this.workspace.app.isLocked(file) && !(await this.workspace.app.lock.requestUnlock())) return;
		const type = this.workspace.viewTypeForFile(file);
		if (this.view instanceof FileView && this.view.getViewType() === type) {
			await this.setViewState({ type, state: { ...this.view.getState(), ...(openState.state ?? {}), file: file.path } }, openState.eState);
		} else {
			await this.setViewState({ type, state: { ...(openState.state ?? {}), file: file.path } }, openState.eState);
		}
		if (openState.active !== false && !this.isSidebar()) this.workspace.setActiveLeaf(this, { focus: true });
	}

	get canGoBack(): boolean { return this.history.back.some((e) => this.stillThere(e)); }
	get canGoForward(): boolean { return this.history.forward.some((e) => this.stillThere(e)); }

	private stillThere(e: LeafHistoryEntry): boolean {
		const file = (e.state.state as { file?: unknown } | undefined)?.file;
		return typeof file !== 'string' || !!this.workspace.app.vault.getAbstractFileByPath(file);
	}

	/** Back to what this pane showed before (true if it went). Files since deleted are skipped. */
	goBack(): Promise<boolean> { return this.travel(this.history.back, this.history.forward); }
	/** Forward again after going Back. */
	goForward(): Promise<boolean> { return this.travel(this.history.forward, this.history.back); }

	private async travel(from: LeafHistoryEntry[], to: LeafHistoryEntry[]): Promise<boolean> {
		let e = from.pop();
		while (e && !this.stillThere(e)) e = from.pop();
		if (!e) { this.updateHeader(); return false; }
		if (this.view instanceof FileView && this.view.file) to.push({ state: this.getViewState(), eState: this.view.getEphemeralState() });
		this.navigating = true;
		try {
			await this.setViewState(e.state, e.eState);
		} finally {
			this.navigating = false;
		}
		this.workspace.setActiveLeaf(this, { focus: true });
		return true;
	}

	getDisplayText(): string { return this.view.getDisplayText(); }
	getIcon(): string { return this.view.getIcon(); }

	updateHeader(): void {
		setIcon(this.tabIconEl, this.view.getIcon());
		this.tabTitleEl.setText(this.view.getDisplayText());
		this.tabHeaderEl.setAttribute('aria-label', this.pinned ? `${this.view.getDisplayText()} (pinned)` : this.view.getDisplayText());
		this.tabHeaderEl.toggleClass('is-pinned', this.pinned);
		const close = this.tabHeaderEl.querySelector<HTMLElement>('.workspace-tab-header-inner-close-button');
		if (close) {
			setIcon(close, this.pinned ? 'pin' : 'x');
			close.setAttribute('aria-label', this.pinned ? 'Unpin' : 'Close');
		}
		this.parent?.updateOverflow();
		if (this.spineEl) this.setSpine(true);
		if (this.view instanceof ItemView) this.view.updateTitle();
	}

	setPinned(pinned: boolean): void { this.pinned = pinned; }

	/** Close the pane. */
	detach(): void {
		this.closed = true;
		void (async () => {
			await this.view.onClose();
			this.view.unload();
			this.workspace.removeLeaf(this);
			this.trigger('detach');
		})();
	}

	onResize(): void { this.view.onResize(); }
}
