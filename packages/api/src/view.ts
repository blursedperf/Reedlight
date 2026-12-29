import type { App } from './app';
import { moveByArrows } from './arrow-keys';
import { Component } from './component';
import { TFile } from './files';
import { setIcon } from './icons';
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
		this.registerDomEvent(this.containerEl, 'keydown', (e) => { moveByArrows(e, this.containerEl, { up: () => focusTab(this.leaf) }); });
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

	/** ← → between Back and Forward; ↑ to the tab; ↓ to the view (a note's title, else its text). */
	private navKeys(e: KeyboardEvent, b: HTMLButtonElement): void {
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
			e.preventDefault();
			(b === this._backEl ? this._forwardEl : this._backEl).focus();
		} else if (e.key === 'ArrowUp') {
			if (focusTab(this.leaf)) e.preventDefault();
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

/**
 * An empty pane (a new tab): what to do next is a row of buttons on the line under the tabs, and the keyboard is on
 * the first of them when the tab opens. ← → move between them, Enter or Space runs one, ↑ goes to the tab.
 */
export class EmptyView extends ItemView {
	getViewType(): string { return 'empty'; }
	getDisplayText(): string { return 'New tab'; }
	override getIcon(): string { return 'file'; }

	private buttons: HTMLButtonElement[] = [];

	override async onOpen(): Promise<void> {
		const bar = this.addToolbar('New tab');
		const action = (label: string, icon: string, command: string) => {
			// The command's own hotkey (as changed in Settings › Hotkeys, and named for this system), in the tooltip.
			const cmd = this.app.commands.findCommand(command);
			const hotkey = cmd ? this.app.commands.hotkeysFor(cmd)[0] ?? null : null;
			const b = bar.addButton({ label, icon, hotkey, cls: 'empty-state-action', onClick: () => this.app.commands.executeCommandById(command) });
			b.addEventListener('keydown', (e) => this.actionKeys(e, b));
			this.buttons.push(b);
		};
		// What a plugin adds is offered while it is on.
		const offered = (label: string, icon: string, command: string) => { if (this.app.commands.findCommand(command)) action(label, icon, command); };
		action('New note', 'file-plus', 'app:new-note');
		offered('New database', 'table-2', 'database:new');
		offered('Today', 'file-text', 'daily-planner:open-today');
		offered('Planner', 'calendar-days', 'daily-planner:open-planner');
		offered('Tasks', 'list-checks', 'tasks:open-tab');
		action('Go to file', 'search', 'app:quick-switcher');
		action('Open the Jetty', 'chevron-up', 'app:jetty');
		action('Close', 'x', 'app:close-tab');
		this.contentEl.addClass('empty-state');
		const box = this.contentEl.createDiv({ cls: 'empty-state-container' });
		box.createDiv({ cls: 'empty-state-title', text: 'No file is open' });
	}

	/** ← → between the buttons (round from the last to the first), ↑ to the tab. */
	private actionKeys(e: KeyboardEvent, b: HTMLButtonElement): void {
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		const i = this.buttons.indexOf(b), n = this.buttons.length;
		if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
			e.preventDefault();
			this.buttons[(i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n]!.focus();
		} else if (e.key === 'ArrowUp') {
			if (focusTab(this.leaf)) e.preventDefault();
		} else if (e.key === 'ArrowDown') {
			e.preventDefault();
		}
	}

	/**
	 * The keyboard to the first button (a new tab opens ready to choose), unless something outside the panes has it:
	 * the Jetty or a dialog open over a tab that has just emptied (its note deleted) keeps the keyboard.
	 */
	override focus(): void {
		const first = this.buttons[0];
		const now = document.activeElement;
		if (now && now !== document.body && !now.closest('.workspace-tabs')) return;
		if (first && shown(first)) first.focus();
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
