import type { App } from './app';
import { FOCUSABLE, moveByArrows, usable } from './arrow-keys';
import { Component } from './component';
import { TFile } from './files';
import { setIcon } from './icons';
import { keycap, keyText } from './keycap';
import { Toolbar } from './toolbar';
import type { Menu } from './ui';
import type { WorkspaceLeaf } from './workspace-leaf';

export interface ViewStateResult { history?: boolean; }

/** What a pane shows. Register a type with `Plugin.registerView()`. */
export abstract class View extends Component {
	app: App;
	leaf: WorkspaceLeaf;
	containerEl: HTMLElement;
	icon = 'file';
	navigation = false;

	constructor(leaf: WorkspaceLeaf) {
		super();
		this.leaf = leaf;
		this.app = leaf.app;
		this.containerEl = createDiv({ cls: 'workspace-leaf-content' });
	}

	abstract getViewType(): string;
	abstract getDisplayText(): string;
	getIcon(): string { return this.icon; }

	async onOpen(): Promise<void> {}
	async onClose(): Promise<void> {}
	onResize(): void {}
	onPaneMenu(_menu: Menu, _source: string): void {}

	getState(): Record<string, unknown> { return {}; }
	async setState(_state: unknown, _result: ViewStateResult): Promise<void> {}
	getEphemeralState(): Record<string, unknown> { return {}; }
	setEphemeralState(_state: unknown): void {}

	/** Called by the leaf when the view is shown or focused. */
	focus(): void {}
}

/** A view with a header bar and a `contentEl` to fill. */
export abstract class ItemView extends View {
	contentEl: HTMLElement;
	protected _headerEl: HTMLElement;
	protected _titleEl: HTMLElement;
	protected _actionsEl: HTMLElement;
	protected _navEl: HTMLElement;
	private _backEl: HTMLButtonElement;
	private _forwardEl: HTMLButtonElement;

	constructor(leaf: WorkspaceLeaf) {
		super(leaf);
		this._headerEl = this.containerEl.createDiv({ cls: 'view-header' });
		// Back and Forward through what this pane has shown (for views of files: see `navigation`).
		this._navEl = this._headerEl.createDiv({ cls: 'view-header-nav' });
		const nav = (icon: string, label: string, go: () => unknown) => {
			const b = this._navEl.createEl('button', { cls: 'clickable-icon view-action', attr: { 'aria-label': label, title: label, type: 'button' } });
			setIcon(b, icon);
			// Greyed out (aria-disabled), not disabled, when there is nowhere to go: the arrows still stop on it.
			b.addEventListener('click', () => { if (b.getAttribute('aria-disabled') !== 'true') void go(); });
			b.addEventListener('keydown', (e) => this.navKeys(e, b));
			return b;
		};
		this._backEl = nav('arrow-left', 'Back', () => this.leaf.goBack());
		this._forwardEl = nav('arrow-right', 'Forward', () => this.leaf.goForward());
		// ↑ from the top of the view (a note's title): its Back button, or the tab when it has none.
		this.containerEl.addEventListener('ragstone-header-up', (e) => { if (this.focusHeader()) e.preventDefault(); });
		this._titleEl = this._headerEl.createDiv({ cls: 'view-header-title' });
		this._actionsEl = this._headerEl.createDiv({ cls: 'view-actions' });
		this.contentEl = this.containerEl.createDiv({ cls: 'view-content' });
	}

	/** The view's toolbar, on the line under the tabs in place of a title (made the first time it is asked for). */
	toolbar: Toolbar | null = null;
	addToolbar(label = this.getDisplayText()): Toolbar {
		if (!this.toolbar) {
			this.toolbar = new Toolbar(null, label);
			this._headerEl.addClass('has-toolbar');
			this._headerEl.insertBefore(this.toolbar.el, this._actionsEl);
		}
		return this.toolbar;
	}

	/**
	 * The arrow keys between the view's controls, its toolbar's included, by where they are drawn (`moveByArrows`);
	 * ↑ from the top row goes to the view's tab. Controls that take arrows of their own handle them first.
	 */
	protected useArrowKeys(): void {
		this.registerDomEvent(this.containerEl, 'keydown', (e) => { moveByArrows(e, this.containerEl, { up: () => this.leaf.focusAbove() }); });
	}

	addAction(icon: string, title: string, callback: (evt: MouseEvent) => unknown): HTMLElement {
		const el = createEl('button', { cls: 'clickable-icon view-action', attr: { 'aria-label': title, title } });
		setIcon(el, icon);
		el.addEventListener('click', callback);
		this._actionsEl.insertBefore(el, this._actionsEl.firstChild);
		return el;
	}

	/** Refresh the header title (and the tab). */
	updateTitle(): void {
		this._titleEl.setText(this.getDisplayText());
		this.updateNav();
	}

	/** Show Back and Forward for views of files, greyed out when there is nowhere to go. */
	updateNav(): void {
		this._navEl.toggle(this.navigation);
		this._backEl.toggleClass('is-disabled', !this.leaf.canGoBack);
		this._backEl.setAttribute('aria-disabled', String(!this.leaf.canGoBack));
		this._forwardEl.toggleClass('is-disabled', !this.leaf.canGoForward);
		this._forwardEl.setAttribute('aria-disabled', String(!this.leaf.canGoForward));
	}

	/** The keyboard to the header's Back button (or the tab, for a view without one). False when neither shows. */
	focusHeader(): boolean {
		if (this.navigation && shown(this._backEl)) { this._backEl.focus(); return true; }
		return focusTab(this.leaf);
	}

	/** The keyboard to what comes after Forward (a note's search field). False when there is nothing. */
	protected focusPastNav(): boolean { return false; }

	/** ← → between Back and Forward; ↑ to the tab; ↓ to the view (a note's title, else its text). */
	private navKeys(e: KeyboardEvent, b: HTMLButtonElement): void {
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
			// Past either end, on to what is beside them (arrows-everywhere.ts).
			const right = e.key === 'ArrowRight';
			if (b === this._backEl ? right : !right) { e.preventDefault(); (right ? this._forwardEl : this._backEl).focus(); }
			else if (right && this.focusPastNav()) e.preventDefault();
		} else if (e.key === 'ArrowUp') {
			if (this.leaf.focusAbove(b)) e.preventDefault();
		} else if (e.key === 'ArrowDown') {
			e.preventDefault();
			this.focusBody();
		}
	}

	/** The keyboard into the view from above: a note's title when it shows one, else the view's own focus. */
	focusBody(): void {
		const title = this.contentEl.querySelector<HTMLTextAreaElement>('textarea.inline-title');
		if (title && shown(title)) { title.focus(); title.setSelectionRange(title.value.length, title.value.length); return; }
		this.app.workspace.setActiveLeaf(this.leaf, { focus: true });
		this.focus();
		// A view that takes no keyboard itself: its first control.
		if (!this.contentEl.contains(document.activeElement)) {
			const inside = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).find(usable);
			const from = document.activeElement, header = from && this._headerEl.contains(from) ? null : inside(this._headerEl);
			(header ?? inside(this.contentEl))?.focus();
		}
	}
}

/** A view of one file. */
export abstract class FileView extends ItemView {
	file: TFile | null = null;
	allowNoFile = false;
	override navigation = true;

	override getDisplayText(): string {
		return this.file ? this.file.basename : 'No file';
	}

	override getState(): Record<string, unknown> {
		return this.file ? { file: this.file.path } : {};
	}

	override async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const path = (state as { file?: string } | null)?.file;
		if (typeof path === 'string') {
			const f = this.app.vault.getAbstractFileByPath(path);
			if (f instanceof TFile && f !== this.file) await this.loadFile(f);
		}
		await super.setState(state, result);
	}

	/**
	 * Show `file`. Its content is read first (`readFileContent`), and only then does the view switch to
	 * it, so nothing that asks for the active note sees the new note before its content is there.
	 */
	async loadFile(file: TFile): Promise<void> {
		const content = await this.readFileContent(file);
		if (this.file) await this.onUnloadFile(this.file);
		this.file = file;
		await this.onLoadFile(file, content);
		this.leaf.updateHeader();
		this.app.workspace.onFileLoaded(this.leaf, file);
	}

	/** Read what the view shows of `file`, before switching to it (passed on to `onLoadFile`). */
	protected async readFileContent(_file: TFile): Promise<unknown> { return undefined; }
	async onLoadFile(_file: TFile, _content?: unknown): Promise<void> {}
	async onUnloadFile(_file: TFile): Promise<void> {}
	canAcceptExtension(_extension: string): boolean { return false; }
	onRename(_file: TFile): void { this.leaf.updateHeader(); }
}

/** What a new tab offers, in order. A plugin's are offered while it is on. */
const NEW_TAB_CHOICES: { label: string; icon: string; command: string }[] = [
	{ label: 'New note', icon: 'file-plus', command: 'app:new-note' },
	{ label: 'New database', icon: 'table-2', command: 'database:new' },
	{ label: 'Today’s note', icon: 'file-text', command: 'daily-planner:open-today' },
	{ label: 'Planner', icon: 'calendar-days', command: 'daily-planner:open-planner' },
	{ label: 'Tasks', icon: 'list-checks', command: 'tasks:open-tab' },
	{ label: 'Find a note', icon: 'search', command: 'app:quick-switcher' },
];

/**
 * An empty pane (a new tab): a list of things to open or make, each with its hotkey, and the keyboard is on the first
 * of them when the tab opens. ↑ ↓ move between them, Enter or Space runs one, ↑ from the first goes to the tab.
 */
export class EmptyView extends ItemView {
	getViewType(): string { return 'empty'; }
	getDisplayText(): string { return 'New tab'; }
	override getIcon(): string { return 'file'; }

	private listEl!: HTMLElement;
	private rows: HTMLButtonElement[] = [];
	/** What the list shows now, to draw it again only when that changes. */
	private drawn = '';

	override async onOpen(): Promise<void> {
		this.containerEl.addClass('new-tab');
		this.listEl = this.contentEl.createDiv({ cls: 'new-tab-list', attr: { role: 'group', 'aria-label': 'New tab' } });
		this.draw();
		this.registerEvent(this.app.on('hotkeys-changed', () => this.draw()));
		this.registerEvent(this.app.on('commands-changed', () => this.draw()));
	}

	/** Draw the choices there are now, keeping the keyboard on the row it is on. */
	private draw(): void {
		const { commands } = this.app;
		const choices = NEW_TAB_CHOICES.filter((c) => commands.findCommand(c.command))
			.map((c) => { const key = commands.hotkeyFor(c.command); return { ...c, keys: key ? keyText(key) : '' }; });
		const now = JSON.stringify(choices);
		if (now === this.drawn) return;
		this.drawn = now;
		const at = this.rows.find((b) => b === document.activeElement)?.dataset.command;
		this.listEl.empty();
		this.rows = choices.map((c) => {
			const b = this.listEl.createEl('button', { cls: 'new-tab-item', attr: { type: 'button', 'data-command': c.command } });
			setIcon(b.createSpan({ cls: 'new-tab-icon' }), c.icon);
			b.createSpan({ cls: 'new-tab-label', text: c.label });
			if (c.keys) keycap(b, c.keys);
			b.addEventListener('click', () => commands.executeCommandById(c.command));
			b.addEventListener('keydown', (e) => this.rowKeys(e, b));
			// One highlight: with the keyboard in the list, it follows the mouse (when that moves, not when a row appears under it).
			b.addEventListener('mousemove', (e) => {
				if ((e.movementX || e.movementY) && document.activeElement !== b && this.listEl.contains(document.activeElement)) b.focus();
			});
			return b;
		});
		if (at) (this.rows.find((b) => b.dataset.command === at) ?? this.rows[0])?.focus();
	}

	/** ↑ ↓ between the rows, stopping at the last; ↑ from the first to the tab. */
	private rowKeys(e: KeyboardEvent, b: HTMLButtonElement): void {
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		const i = this.rows.indexOf(b);
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			this.rows[i + 1]?.focus();
		} else if (e.key === 'ArrowUp') {
			if (i > 0) { e.preventDefault(); this.rows[i - 1]!.focus(); } else if (this.leaf.focusAbove(b)) e.preventDefault();
		}
	}

	/**
	 * The keyboard to the first row (a new tab opens ready to choose), unless something outside the panes has it:
	 * the Jetty or a dialog open over a tab that has just emptied (its note deleted) keeps the keyboard.
	 */
	override focus(): void {
		const first = this.rows[0];
		const now = document.activeElement;
		if (now && now !== document.body && !now.closest('.workspace-tabs')) return;
		// Without scrolling to it: that would stop a looseleaf tab part-way as it slides open (revealStacked).
		if (first && shown(first)) first.focus({ preventScroll: true });
	}
}

/** A file that is not Markdown: its details and a way to find it. */
export class FileInfoView extends FileView {
	getViewType(): string { return 'file-info'; }
	override getIcon(): string { return 'file-question'; }

	override async onLoadFile(file: TFile): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass('file-info-view');
		if (/^(png|jpe?g|gif|webp|svg|bmp|avif)$/.test(file.extension)) {
			this.contentEl.createEl('img', { cls: 'file-info-image', attr: { src: this.app.vault.getResourcePath(file), alt: file.name } });
			return;
		}
		const box = this.contentEl.createDiv({ cls: 'empty-state-container' });
		box.createDiv({ cls: 'empty-state-title', text: file.name });
		box.createDiv({ text: `${(file.stat.size / 1024).toFixed(1)} KB · changed ${new Date(file.stat.mtime).toLocaleString()}` });
		box.createDiv({ cls: 'u-muted', text: 'Ragstone cannot show this kind of file.' });
		const b = box.createEl('button', { text: 'Show in file manager' });
		b.addEventListener('click', () => { void this.app.host.app.showItemInFolder(file.path); });
	}
}

/** Whether `el` is laid out on screen (not hidden, nor in something hidden). */
function shown(el: HTMLElement | null | undefined): el is HTMLElement {
	return !!el && el.isConnected && el.getClientRects().length > 0;
}

/** The keyboard to a tab, when its pane shows tabs. */
/** The keyboard up to the leaf's tab, or to its tab bar's buttons where the tabs are hidden (looseleaf). */
function focusTab(leaf: WorkspaceLeaf): boolean {
	if (leaf.parent) return leaf.parent.focusStrip(leaf);
	if (!shown(leaf.tabHeaderEl)) return false;
	leaf.tabHeaderEl.focus();
	return true;
}
