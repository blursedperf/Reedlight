import { forgetPictures } from './expand-embeds';
import { pathOfSource } from './lock/picture';
import type { Extension } from '@codemirror/state';
import type { KeyBinding } from '@codemirror/view';
import { Events } from './events';
import type { EditorSuggest } from './editor-suggest';
import type { HostBridge, HostPluginInfo } from './host';
import { MarkdownView } from './markdown-view';
import { FileManager, MetadataCache } from './metadata';
import type { Command, CommandContext, Hotkey, Plugin, PluginManifest } from './plugin';
import { type KeyContext, eventString, formatHotkey as formatHotkeyFor, hotkeyString, isRecordableHotkey, reservedFor } from './keymap';
import { JettyRegistry } from './jetty-registry';
import { SearchService } from './search-service';
import { LockService } from './lock/service';
import { MediaPlayers } from './media';
import { Positions } from './positions';
import type { TFile } from './files';
import { SettingsModal } from './settings-modal';
import { arrowsEverywhere } from './arrows-everywhere';
import { Notice, topModal } from './ui';
import { ask } from './confirm';
import { Platform } from './util';
import { Vault } from './vault';
import { EXAMPLE_MARKER_FILE, fillExampleDates, fillExamplePath, hasExampleDates, hasExamplePathDates } from './example-dates';
import { Workspace, layoutFiles } from './workspace';
import type { WorkspaceLeaf } from './workspace-leaf';
import { CustomCss } from './themes/manager';
import { Spellchecker } from './spellcheck';

// -------------------------------------------------------------------------------------------------
// Commands and hotkeys

const platform = () => Platform;

export function formatHotkey(h: Hotkey): string {
	return formatHotkeyFor(h, platform());
}

/** The command registry: every action in the app, its shortcuts, and running it. */
export class Commands {
	commands: Record<string, Command> = {};
	/** User overrides in this trove: command id to hotkeys (empty array removes the default). */
	customKeys: Record<string, Hotkey[]> = {};
	/** User overrides for every trove, kept in the app's own settings (the Jetty key). Under `customKeys`. */
	appKeys: Record<string, Hotkey[]> = {};
	/** Cached lookup from normalised key string to matching commands (scoped contexts before global). */
	private hotkeyIndex: Map<string, Command[]> | null = null;

	constructor(private app: App) {
		if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => this.onKeyDown(e), true);
	}

	addCommand(cmd: Command): void {
		if (!cmd.source) cmd.source = 'core';
		this.commands[cmd.id] = cmd;
		this.hotkeyIndex = null;
		this.app.trigger('commands-changed', cmd.id);
	}
	removeCommand(id: string): void {
		delete this.commands[id];
		this.hotkeyIndex = null;
		this.app.trigger('commands-changed', id);
	}
	findCommand(id: string): Command | undefined { return this.commands[id]; }
	listCommands(): Command[] { return Object.values(this.commands); }

	hotkeysFor(cmd: Command): Hotkey[] {
		return this.customKeys[cmd.id] ?? this.appKeys[cmd.id] ?? cmd.hotkeys ?? [];
	}

	/** A command's first hotkey, for showing beside it (a menu item, a tooltip), or null when it has none. */
	hotkeyFor(id: string): Hotkey | null {
		const cmd = this.commands[id];
		return cmd ? this.hotkeysFor(cmd)[0] ?? null : null;
	}

	/** Whether the hotkeys were changed for every trove. */
	isAppCustomised(id: string): boolean {
		return id in this.appKeys;
	}

	/** Whether the user changed this command's hotkeys. */
	isCustomised(id: string): boolean {
		return id in this.customKeys;
	}

	private get hotkeysPath(): string { return `${this.app.vault.configDir}/hotkeys.json`; }

	async loadHotkeys(): Promise<void> {
		try {
			if (await this.app.vault.adapter.exists(this.hotkeysPath)) {
				const data = JSON.parse(await this.app.vault.adapter.read(this.hotkeysPath)) as Record<string, unknown>;
				this.customKeys = recordableKeys(data);
			}
		} catch {
			console.error('Could not read the hotkeys file');
		}
		await this.loadAppHotkeys();
	}

	/** Read the hotkeys for every trove again: another trove's window may have changed them. */
	async loadAppHotkeys(): Promise<void> {
		try {
			const getConfig = this.app.host?.app?.getConfig;
			const app = getConfig ? (await getConfig()).hotkeys : null;
			this.appKeys = app && typeof app === 'object' ? recordableKeys(app as Record<string, unknown>) : {};
		} catch {
			console.error('Could not read the app hotkeys');
		}
		this.hotkeyIndex = null;
	}

	/** Set a command's hotkeys (an empty list removes them all); null goes back to the default. */
	async setHotkeys(id: string, keys: Hotkey[] | null): Promise<void> {
		if (keys === null) delete this.customKeys[id];
		else this.customKeys[id] = keys;
		this.hotkeyIndex = null;
		await this.app.vault.adapter.write(this.hotkeysPath, JSON.stringify(this.customKeys, null, '\t'));
		this.app.trigger('hotkeys-changed', id);
	}

	/** Set a command's hotkeys for every trove (in the app's settings); null goes back to the default. */
	async setAppHotkeys(id: string, keys: Hotkey[] | null): Promise<void> {
		if (keys === null) delete this.appKeys[id];
		else this.appKeys[id] = keys;
		this.hotkeyIndex = null;
		try {
			await this.app.host.app.setConfig({ hotkeys: this.appKeys });
		} catch (e) {
			await this.loadAppHotkeys(); // refused: as they were
			throw e;
		} finally {
			this.app.trigger('hotkeys-changed', id);
		}
	}

	/**
	 * Commands (other than `except`) that a hotkey would also run. Two commands clash when they work in
	 * the same place. A command for one place (the Jetty, the editor) is not a clash with a global one:
	 * there it wins on purpose (Mod+Alt+↑ resizes the Jetty while it has the keyboard, moves between
	 * panes elsewhere).
	 */
	conflicts(h: Hotkey, except?: string): Command[] {
		const key = hotkeyString(h, platform());
		const ctx = except ? this.commands[except]?.context ?? 'global' : 'global';
		return this.listCommands().filter((c) => {
			if (c.id === except || !this.hotkeysFor(c).some((k) => hotkeyString(k, platform()) === key)) return false;
			return (c.context ?? 'global') === ctx;
		});
	}

	/** What the system already does with this hotkey ("Copy", "Quit" …), if anything. */
	reservedFor(h: Hotkey): string | null {
		return reservedFor(h, platform());
	}

	/** The context a command runs in: the active editor, view and note, and its arguments. */
	context(args: Record<string, unknown> = {}): CommandContext {
		const view = this.app.workspace?.getActiveViewOfType(MarkdownView) ?? null;
		const source = view && view.getMode() === 'source' ? view : null;
		return { app: this.app, editor: source?.editor ?? null, view, file: this.app.workspace?.getActiveFile() ?? null, args };
	}

	/** Whether the command can run now: its `when`, or its callbacks' own checks. */
	/** Commands the layout leaves out (the compact layout: tiling, editing planks …): never available. */
	hidden: ((cmd: Command) => boolean) | null = null;

	isAvailable(cmd: Command, args: Record<string, unknown> = {}): boolean {
		if (this.hidden?.(cmd)) return false;
		const ctx = this.context(args);
		try {
			if (cmd.when) return cmd.when(ctx);
			if (cmd.run) return true;
			const view = ctx.editor ? ctx.view : null;
			if (cmd.editorCheckCallback) return !!view && cmd.editorCheckCallback(true, view.editor, view) === true;
			if (cmd.editorCallback) return !!view;
			if (cmd.checkCallback) return cmd.checkCallback(true) === true;
			return !!cmd.callback;
		} catch {
			console.error(`Command ${cmd.id}: its availability check failed`);
			return false;
		}
	}

	/**
	 * Run a command, with arguments (menus pass the file or pane they were opened on). Returns false when
	 * it is not available. Commands with `confirm` ask first; `requiresUnlocked` ones refuse while locked.
	 */
	executeCommand(cmd: Command, args: Record<string, unknown> = {}): boolean {
		if (!this.isAvailable(cmd, args)) return false;
		const ctx = this.context(args);
		if (cmd.requiresUnlocked && this.app.isLocked(ctx.file)) {
			new Notice(`${cmd.name}: unlock Ragstone first.`);
			return false;
		}
		const go = () => this.runNow(cmd, ctx);
		if (cmd.confirm) {
			const question = typeof cmd.confirm === 'function' ? cmd.confirm(ctx) : typeof cmd.confirm === 'string' ? cmd.confirm : `${cmd.name}?`;
			ask(this.app, { title: cmd.name, message: question, choices: { text: cmd.confirmAction ?? 'Continue', danger: cmd.danger === true, run: go } });
			return true;
		}
		go();
		return true;
	}

	private runNow(cmd: Command, ctx: CommandContext): void {
		try {
			const view = ctx.editor ? ctx.view : null;
			let r: unknown;
			if (cmd.run) r = cmd.run(ctx, ctx.args);
			else if (cmd.editorCheckCallback) r = cmd.editorCheckCallback(false, view!.editor, view!);
			else if (cmd.editorCallback) r = cmd.editorCallback(view!.editor, view!);
			else if (cmd.checkCallback) r = cmd.checkCallback(false);
			else r = cmd.callback?.();
			if (r instanceof Promise) r.catch((e: unknown) => this.failed(cmd, e));
		} catch (e) {
			this.failed(cmd, e);
		}
		this.app.lastCommand = cmd.id;
		this.app.trigger('command-run', cmd.id);
	}

	private failed(cmd: Command, e: unknown) {
		// The message may name a file: shown to the user, never written to the log.
		console.error(`Command ${cmd.id} failed`);
		new Notice(`${cmd.name} failed: ${e instanceof Error ? e.message : String(e)}`);
	}

	executeCommandById(id: string, args: Record<string, unknown> = {}): boolean {
		const cmd = this.commands[id];
		return cmd ? this.executeCommand(cmd, args) : false;
	}

	/** Where the keyboard is: the Jetty, an editor, or elsewhere. */
	private keyContexts(): Set<KeyContext> {
		const set = new Set<KeyContext>(['global']);
		if (this.app.jettyOpen) set.add('jetty');
		const active = typeof document !== 'undefined' ? document.activeElement : null;
		if (active?.closest?.('.cm-editor') && !active.closest('.cm-code-block-widget, .cm-media-embed')) set.add('editor');
		return set;
	}

	private getHotkeyIndex(): Map<string, Command[]> {
		if (this.hotkeyIndex) return this.hotkeyIndex;
		const index = new Map<string, Command[]>();
		const plat = platform();
		// Commands for where the keyboard is (the Jetty, the editor) before global ones with the same keys.
		const ordered = Object.values(this.commands).sort((a, b) => ((a.context ?? 'global') === 'global' ? 1 : 0) - ((b.context ?? 'global') === 'global' ? 1 : 0));
		for (const cmd of ordered) {
			for (const h of this.hotkeysFor(cmd)) {
				const key = hotkeyString(h, plat);
				let list = index.get(key);
				if (!list) { list = []; index.set(key, list); }
				if (!list.includes(cmd)) list.push(cmd);
			}
		}
		this.hotkeyIndex = index;
		return index;
	}

	private onKeyDown(e: KeyboardEvent) {
		if (e.isComposing || topModal()) return;
		if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
		// A control that moves or resizes itself with Alt and an arrow (a card, a column, a tab) keeps those keys
		// from the app's own (Go back and forward, on Windows and Linux).
		if (e.altKey && !e.ctrlKey && !e.metaKey && /^Arrow/.test(e.key) && (e.target as Element | null)?.closest?.('[data-alt-arrows]')) return;
		const matches = this.getHotkeyIndex().get(eventString(e));
		if (!matches) return;
		const where = this.keyContexts();
		let claimedByJetty = false;
		for (const cmd of matches) {
			const ctx = cmd.context ?? 'global';
			if (!where.has(ctx)) continue;
			if (ctx === 'global' && claimedByJetty) continue;
			if (ctx === 'jetty') claimedByJetty = true;
			if (this.executeCommand(cmd)) {
				e.preventDefault();
				e.stopPropagation();
				return;
			}
		}
	}
}

/**
 * Saved hotkeys, keeping only what the Hotkeys settings could have recorded (isRecordableHotkey). A list chosen
 * empty stays empty (no keys); a list whose keys are all refused is dropped, so the command keeps its default.
 */
function recordableKeys(data: Record<string, unknown>): Record<string, Hotkey[]> {
	const out: Record<string, Hotkey[]> = {};
	for (const [id, list] of Object.entries(data)) {
		if (!Array.isArray(list)) continue;
		const keys = list.filter(isRecordableHotkey).map((h) => ({ modifiers: [...h.modifiers], key: h.key }));
		if (keys.length || list.length === 0) out[id] = keys;
	}
	return out;
}

// -------------------------------------------------------------------------------------------------
// Plugins

/** Why a plugin cannot run here, or null if it can: one marked isDesktopOnly is not loaded on iPhone or iPad. */
export function cannotRunHere(manifest: { isDesktopOnly?: boolean }, platform: { isMobileApp: boolean } = Platform): string | null {
	return manifest.isDesktopOnly && platform.isMobileApp ? 'Only for the desktop app' : null;
}

export class PluginManager {
	manifests: Record<string, PluginManifest> = {};
	plugins: Record<string, Plugin> = {};
	enabledPlugins = new Set<string>();
	/** Only built-in plugins run in this trove, on this device: the default, and always so on iPhone and iPad (HostBridge.plugins). */
	restricted = true;
	/**
	 * Plugins kept in this trove (not built in) that its plugins file turns on, held back until they are approved on this
	 * device as they are now: a trove from someone else, or changed by them, must not run its code just by being opened.
	 */
	waiting: string[] = [];
	/** Ids the plugins file turns on that are not listed here (kept back by restricted mode, say): saved as they were. */
	private unlisted: string[] = [];
	private info: Record<string, HostPluginInfo> = {};
	private styleEls = new Map<string, HTMLLinkElement>();
	private errors: Record<string, string> = {};

	constructor(private app: App) {}

	private configPath(): string { return `${this.app.vault.configDir}/plugins.json`; }

	async loadManifests(): Promise<void> {
		this.manifests = {};
		this.info = {};
		for (const p of await this.app.host.plugins.list()) {
			this.manifests[p.manifest.id] = p.manifest;
			this.info[p.manifest.id] = p;
		}
		this.restricted = await this.app.host.plugins.restricted?.() ?? true;
		// Listed now (restricted mode was turned off, or its folder added): one that is on waits to be approved.
		const found = this.unlisted.filter((id) => this.manifests[id]);
		this.unlisted = this.unlisted.filter((id) => !this.manifests[id]);
		this.waiting = [...new Set([...this.waiting, ...found])];
	}

	source(id: string): 'builtin' | 'vault' | null { return this.info[id]?.source ?? null; }
	/** Whether a plugin kept in the trove is approved on this device; null for a built-in one, which needs no approval. */
	approval(id: string): 'approved' | 'new' | 'changed' | null {
		const info = this.info[id];
		return info?.source === 'vault' ? info.approval ?? 'new' : null;
	}
	loadError(id: string): string | null { return this.errors[id] ?? null; }

	/** Load the plugins enabled in this vault. New vaults start with built-in plugins off (opt-in) unless a manifest sets defaultEnabled: true. */
	async initialize(): Promise<void> {
		await this.loadManifests();
		const { adapter } = this.app.vault;
		let enabled: string[];
		const defaultBuiltins = Object.values(this.info)
			.filter((p) => p.source === 'builtin' && p.manifest.defaultEnabled === true)
			.map((p) => p.manifest.id);
		if (await adapter.exists(this.configPath())) {
			try {
				enabled = JSON.parse(await adapter.read(this.configPath())) as string[];
			} catch {
				enabled = [];
			}
		} else {
			enabled = [...defaultBuiltins];
			await adapter.write(this.configPath(), JSON.stringify(enabled, null, '\t'));
		}
		this.waiting = [];
		this.unlisted = [];
		for (const id of enabled) {
			if (!this.manifests[id]) { this.unlisted.push(id); continue; }
			if (this.source(id) === 'vault' && this.approval(id) !== 'approved') { this.waiting.push(id); continue; }
			await this.enablePlugin(id);
		}
	}

	/** Ask whether these plugins kept in the trove may run on this device (the host asks); those that may. */
	private async approve(ids: string[]): Promise<string[]> {
		let approved: string[] = [];
		try {
			approved = await this.app.host.plugins.approve?.(ids) ?? [];
		} catch (e) {
			new Notice(`Could not turn on ${ids.map((id) => this.manifests[id]?.name ?? id).join(', ')}: ${e instanceof Error ? e.message : String(e)}`);
		}
		await this.loadManifests();
		return approved;
	}

	/** Ask about the plugins that are waiting, and turn on those approved. A no keeps them off, to ask the next time. */
	async approveWaiting(): Promise<void> {
		const ids = this.waiting.filter((id) => this.source(id) === 'vault');
		if (!ids.length) return;
		const approved = await this.approve(ids);
		if (!approved.length) return;
		this.waiting = this.waiting.filter((id) => !approved.includes(id));
		for (const id of approved) await this.enablePlugin(id);
		await this.save();
		this.app.workspace.updateOptions();
	}

	/** Turn restricted mode in this trove on (the window reloads) or off (the host asks first); whether it was done. */
	async setRestricted(on: boolean): Promise<boolean> {
		const done = await this.app.host.plugins.setRestricted?.(on) ?? false;
		if (done) await this.loadManifests();
		return done;
	}

	getPlugin(id: string): Plugin | null { return this.plugins[id] ?? null; }

	async enablePlugin(id: string): Promise<boolean> {
		const manifest = this.manifests[id];
		if (!manifest || this.plugins[id]) return !!this.plugins[id];
		delete this.errors[id];
		// Not here: said in its settings, without a notice each time the app starts.
		const notHere = cannotRunHere(manifest);
		if (notHere) { this.errors[id] = notHere; return false; }
		try {
			const url = `ragstone://app/plugins/${encodeURIComponent(id)}/main.js`;
			const mod = (await import(/* webpackIgnore: true */ url)) as { default?: new (app: App, m: PluginManifest) => Plugin };
			if (typeof mod.default !== 'function') throw new Error('main.js has no default export');
			if (this.info[id]?.hasStyles) {
				const link = document.head.createEl('link', { attr: { rel: 'stylesheet', href: `ragstone://app/plugins/${encodeURIComponent(id)}/styles.css` } });
				this.styleEls.set(id, link);
			}
			const plugin = new mod.default(this.app, manifest);
			this.plugins[id] = plugin;
			this.enabledPlugins.add(id);
			plugin.load();
			// onload may be async; wait for it so its settings are in place before the layout opens.
			await plugin._onloadPromise;
			this.dropDuplicateRibbonCommands(id, manifest.name);
			return true;
		} catch (e) {
			console.error(`Plugin ${id} failed to load`, e);
			this.errors[id] = e instanceof Error ? e.message : String(e);
			new Notice(`Plugin “${manifest.name}” failed to load: ${this.errors[id]}`);
			await this.disablePlugin(id);
			return false;
		}
	}

	/**
	 * Ribbon buttons become commands (there is no ribbon), but most plugins also have a command for the same
	 * thing, often added later in onload or named a little differently ("Open AGLC4 page preview" and "Open
	 * page preview"). Keep the plugin's own command.
	 */
	private dropDuplicateRibbonCommands(id: string, pluginName: string): void {
		const nameWords = new Set(pluginName.toLowerCase().split(/\s+/));
		const norm = (s: string) => s.toLowerCase().replace(/^[^:]*:\s*/, '').split(/\s+/).filter((w) => w && !nameWords.has(w)).join(' ');
		const own = this.app.commands.listCommands().filter((c) => c.source === `plugin:${id}`);
		const real = new Set(own.filter((c) => !c.id.startsWith(`${id}:ribbon-`)).map((c) => norm(c.name)));
		for (const c of own) if (c.id.startsWith(`${id}:ribbon-`) && real.has(norm(c.name))) this.app.commands.removeCommand(c.id);
	}

	async disablePlugin(id: string): Promise<void> {
		const plugin = this.plugins[id];
		delete this.plugins[id];
		this.enabledPlugins.delete(id);
		if (plugin) {
			try { plugin.unload(); } catch (e) { console.error(`Plugin ${id} failed to unload`, e); }
		}
		this.styleEls.get(id)?.detach();
		this.styleEls.delete(id);
		this.app.workspace.updateOptions();
	}

	/** The plugins file: those on, those waiting to be approved and those not listed here (kept on, not dropped). */
	private async save(): Promise<void> {
		await this.app.vault.adapter.write(this.configPath(), JSON.stringify([...new Set([...this.enabledPlugins, ...this.waiting, ...this.unlisted])], null, '\t'));
	}

	/** Turn a plugin on (from its switch in Settings): one kept in the trove only once it is approved, which asks. */
	async enablePluginAndSave(id: string): Promise<boolean> {
		if (this.info[id]?.source === 'vault') {
			if (!(await this.approve([id])).includes(id)) return false;
			this.waiting = this.waiting.filter((w) => w !== id);
		}
		const wasOn = !!this.plugins[id];
		const ok = await this.enablePlugin(id);
		await this.save();
		if (ok && !wasOn) try { this.plugins[id]?.onUserEnable(); } catch (e) { console.error(`Plugin ${id} failed as it was turned on`, e); }
		this.app.workspace.updateOptions();
		return ok;
	}

	/** Turn a plugin off. One kept in the trove loses its approval too, so turning it on again asks. */
	async disablePluginAndSave(id: string): Promise<void> {
		this.waiting = this.waiting.filter((w) => w !== id);
		await this.disablePlugin(id);
		await this.save();
		if (this.source(id) !== 'vault') return;
		await this.app.host.plugins.forget?.(id);
		await this.loadManifests();
	}
}

// -------------------------------------------------------------------------------------------------
// App

export interface AppConfig {
	theme: 'system' | 'light' | 'dark';
	fontSize: number;
	readableLineLength: boolean;
	/** Headings in the palette's colours (H1 the accent); off, in the note's text colour. */
	colouredHeadings: boolean;
	/** A rule under first- and second-level headings. */
	headingRules: boolean;
	/** In dark mode, the Jetty, its sidebars and dialogs: 'theme' (dark, the default) or 'light' (the light palette's colours). */
	chromeColoursDark: 'theme' | 'light';
	/** 'flat' (the default): buttons and fields are drawn with lines alone. 'raised': buttons stand up, fields are set in. */
	depth: 'flat' | 'raised';
	spellcheck: boolean;
	/** Dictionary: en-AU, en-GB or en-US. */
	spellcheckLanguage: string;
	/** Also check footnotes (off: citations would be flagged throughout). */
	spellcheckFootnotes: boolean;
	/** Skip capitalised words in mid-sentence: names. */
	spellcheckNames: boolean;
	/** Accept legal terms: Latin, AGLC abbreviations, legal vocabulary. */
	spellcheckLegal: boolean;
	autoPairBrackets: boolean;
	newFileLocation: 'root' | 'current' | 'folder';
	newFileFolderPath: string;
	/** Where pasted and dropped files go: a folder from the root, "./" (the note's folder) or "./name". */
	attachmentFolder: string;
	alwaysUpdateLinks: boolean;
	/** Notes opened from the Jetty go in a new tab (or the tab already showing them), not over the note in use. */
	jettyNewTab: boolean;
	/** A note opened from a link goes in a new tab (or the tab already showing it), not over the note with the link. */
	linksNewTab: boolean;
	/** Looseleaf tabs keep the tab strip above the pages, a tab for each; off, the spines are the only tabs. */
	looseleafTabStrip: boolean;
	/** Each pane's tabs down its left side rather than along its top. */
	verticalTabs: boolean;
	vimMode: boolean;
	/** Show Markdown formatted while writing (as written only where the cursor is). */
	livePreview: boolean;
	/** Editor caret shape: 'bar' (wide vertical bar, default) or 'block' (retro rectangle covering the character). */
	caretStyle: 'bar' | 'block';
	/** The note's name as an editable title above its text (editing it renames the file). */
	inlineTitle: boolean;
	/** A note with this many properties or more opens with them folded; 0 for never. */
	foldPropertiesFrom: number;
	/** What is shown of them folded: the first so many, with the rest under "Show 5 more"; 0 for the heading alone. */
	foldedPropertiesShown: number;
	/** A note's properties open as they were left, folded or not, whatever their number. */
	rememberPropertiesFold: boolean;
	/** Preview a linked note in a popup: only with ⌘ (Super, Ctrl) held (the default), on resting the mouse on its link, or never. */
	hoverPreview: 'hover' | 'mod' | 'off';
	/** With hoverPreview 'hover': how long the mouse rests on a link before its popup shows, in milliseconds. */
	hoverDelay: number;
	/** The folder whose notes are templates. */
	templatesFolder: string;
	textFont: string;
	interfaceFont: string;
	monospaceFont: string;
	/** The shape of tabs, controls and highlights, apart from their colours: Focus (outlined, firm) or Air (floating, soft). */
	style: 'focus' | 'air';
	/** Palette ids for dark and light mode. */
	darkPalette: string;
	lightPalette: string;
	/** Accent colour (#rrggbb), or empty for the palette's own. */
	accentColor: string;
	iconSet: string;
	iconWeight: string;
	density: 'compact' | 'comfortable' | 'spacious';
	/** A touch screen's density (iPhone, iPad), kept apart from a computer's: spacious until one is chosen. */
	touchDensity?: 'compact' | 'comfortable' | 'spacious';
	/** How tightly rows and cells are spaced in Markdown tables (live preview and reading view). */
	tableDensity: 'compact' | 'comfortable' | 'spacious';
	/** Installed CSS theme (folder name in .ragstone/themes), or empty. */
	cssTheme: string;
	enabledSnippets: string[];
	/** The Jetty (always on; false only while tests take it down and build it again). */
	jetty: boolean;
	/** Peek overlays the editor; pinned docks above it. */
	jettyMode: 'peek' | 'pinned';
	/** Where the Jetty docks: top tray (default) or collapsible left/right sidebar. */
	jettyDock: 'top' | 'left' | 'right';
	/** Width of the Jetty when docked as a left or right sidebar (px). */
	jettySidebarWidth: number;
	/** Whether the Jetty sidebar is expanded (only used when jettyDock is left or right). */
	jettySidebarOpen: boolean;
	/** Planks dragged out and pinned as collapsible left/right sidebars. */
	jettySidebars: {
		left: { planks: string[]; active: string | null; collapsed: boolean; width: number };
		right: { planks: string[]; active: string | null; collapsed: boolean; width: number };
	};
	/** Height as a fraction of the window (0.2–0.8). */
	jettyHeight: number;
	/** The top tray's width: 'readable' (the editor's readable line length, centred) or 'window' (edge to edge). */
	jettyWidth: 'readable' | 'window';
	/** The Jetty's plank tabs down its left side, laid like the planks of a jetty (the default), rather than along its top. */
	jettyVerticalTabs: boolean;
	/** Settings the Jetty's search finds can be changed there, not only opened. */
	jettyChangesSettings: boolean;
	/** The last plank shown. */
	jettyPlank: string;
	/** The first-run hint ("Press the Jetty key for everything") was seen. */
	jettyHintSeen: boolean;
	/** Notes pinned at the top of the Trove plank (paths). */
	pinnedNotes: string[];
	/** Lock the trove after this many idle minutes (0: never). */
	lockIdleMinutes: number;
	/** Lock when the computer sleeps or its screen locks. */
	lockOnSleep: boolean;
	/** Where archived notes go (keeping their folders). */
	archiveFolder: string;
	/** Citation style for the Cite plank. */
	citationStyle: string;
	/** Layouts saved by name (the main area's panes and tabs). */
	savedLayouts: Record<string, unknown>;
	[key: string]: unknown;
}

/**
 * Defaults since changed, by setting. Settings files used to hold every setting, chosen or not, so a trove would keep
 * an old default for ever; one still holding a value listed here has it dropped once (the new default applies).
 */
const RETIRED_DEFAULTS: Partial<Record<keyof AppConfig, unknown[]>> = {
	fontSize: [16],
	jettyHeight: [0.35, 0.5],
};
/** Settings files written since only chosen settings are saved: retired defaults in them were chosen. */
const SETTINGS_FORMAT = 2;

/** The settings worth saving: those not at their default. */
export function chosenSettings(config: AppConfig): Partial<AppConfig> & { settingsFormat: number } {
	const out: Record<string, unknown> = { settingsFormat: SETTINGS_FORMAT };
	for (const [k, v] of Object.entries(config)) {
		if (JSON.stringify(v) !== JSON.stringify((DEFAULT_CONFIG as unknown as Record<string, unknown>)[k])) out[k] = v;
	}
	return out as Partial<AppConfig> & { settingsFormat: number };
}

/**
 * Settings that once were saved in each trove but belong to the device: the title bar is the window's, made before any
 * trove opens, so it is kept in the app's own settings (host.app.setConfig). A trove's old value is not read as a trove
 * setting (moveDeviceSettings carries it across once).
 */
const DEVICE_SETTINGS = ['windowFrame'] as const;

/** Read a settings file's values over the defaults, dropping retired defaults from files of the old format. */
export function readSettings(saved: Partial<AppConfig> & { settingsFormat?: number }): AppConfig {
	const { settingsFormat, ...values } = saved;
	for (const k of DEVICE_SETTINGS) delete (values as Record<string, unknown>)[k];
	if ((settingsFormat ?? 1) < SETTINGS_FORMAT) {
		for (const [k, old] of Object.entries(RETIRED_DEFAULTS)) {
			const v = (values as Record<string, unknown>)[k];
			if (old?.some((o) => JSON.stringify(o) === JSON.stringify(v))) delete (values as Record<string, unknown>)[k];
		}
	}
	return { ...DEFAULT_CONFIG, ...values };
}

export const DEFAULT_CONFIG: AppConfig = {
	theme: 'system',
	fontSize: 15,
	readableLineLength: true,
	colouredHeadings: true,
	headingRules: false,
	chromeColoursDark: 'theme',
	depth: 'flat',
	spellcheck: true,
	spellcheckLanguage: 'en-AU',
	spellcheckFootnotes: false,
	spellcheckNames: true,
	spellcheckLegal: true,
	autoPairBrackets: false,
	newFileLocation: 'current',
	newFileFolderPath: '',
	attachmentFolder: 'attachments',
	alwaysUpdateLinks: true,
	jettyNewTab: true,
	linksNewTab: true,
	looseleafTabStrip: false,
	verticalTabs: false,
	vimMode: false,
	livePreview: true,
	caretStyle: 'bar',
	inlineTitle: true,
	foldPropertiesFrom: 3,
	foldedPropertiesShown: 3,
	rememberPropertiesFold: true,
	hoverPreview: 'mod',
	hoverDelay: 450,
	templatesFolder: 'Templates',
	textFont: '',
	interfaceFont: '',
	monospaceFont: '',
	style: 'focus',
	darkPalette: 'focus-dark',
	lightPalette: 'focus-light',
	accentColor: '',
	iconSet: 'phosphor',
	iconWeight: 'regular',
	density: 'comfortable',
	tableDensity: 'compact',
	cssTheme: '',
	enabledSnippets: [],
	jetty: true,
	jettyMode: 'peek',
	jettyDock: 'top',
	jettySidebarWidth: 240,
	jettySidebarOpen: true,
	jettySidebars: {
		left: { planks: [], active: null, collapsed: false, width: 280 },
		right: { planks: [], active: null, collapsed: false, width: 280 },
	},
	jettyHeight: 0.7,
	jettyWidth: 'readable',
	jettyVerticalTabs: true,
	jettyChangesSettings: true,
	jettyPlank: 'core:outline',
	jettyHintSeen: false,
	pinnedNotes: [],
	archiveFolder: 'Archive',
	lockIdleMinutes: 15,
	lockOnSleep: true,
	citationStyle: 'aglc4',
	savedLayouts: {},
};

/** The running app: everything a plugin reaches through `this.app`. */
export class App extends Events {
	host: HostBridge;
	vault: Vault;
	metadataCache: MetadataCache;
	fileManager: FileManager;
	workspace: Workspace;
	commands: Commands;
	plugins: PluginManager;
	setting: SettingsModal;
	/** Appearance: palettes, accent, fonts, icons, CSS themes and snippets. */
	customCss: CustomCss;
	/** Offline spellcheck (dictionaries ship with the app). */
	spellchecker: Spellchecker;
	/** Jetty planks, search providers and result actions (core and plugins). */
	jetty: JettyRegistry;
	/** Audio and video players on screen, and the one in use. */
	readonly media = new MediaPlayers();
	/** Where you were in each recording and PDF (.ragstone/positions.json). */
	readonly positions = new Positions(this);
	/** The in-memory search index and the record of what is used (for ranking). */
	search: SearchService;
	/** True while the Jetty is open (for shortcuts that only work there). */
	jettyOpen = false;
	statusBarEl: HTMLElement;
	config: AppConfig = { ...DEFAULT_CONFIG };
	editorSuggests: EditorSuggest<any>[] = [];
	lastCommand: string | null = null;
	private editorExtensions: Extension[] = [];
	private activeSuggest: EditorSuggest<any> | null = null;

	constructor(host: HostBridge, containerEl: HTMLElement) {
		super();
		this.host = host;
		this.vault = new Vault(host);
		this.metadataCache = new MetadataCache(this);
		this.fileManager = new FileManager(this);
		const main = containerEl.createDiv({ cls: 'app-container' });
		this.workspace = new Workspace(this, main.createDiv());
		this.statusBarEl = main.createDiv({ cls: 'status-bar' });
		statusBarKeys(this.statusBarEl, () => {
			const leaf = this.workspace.getMostRecentLeaf?.() ?? this.workspace.activeLeaf;
			if (leaf) this.workspace.setActiveLeaf(leaf, { focus: true });
			return !!leaf;
		});
		arrowsEverywhere(this);
		this.commands = new Commands(this);
		this.plugins = new PluginManager(this);
		this.setting = new SettingsModal(this);
		this.customCss = new CustomCss(this);
		this.spellchecker = new Spellchecker(this);
		this.jetty = new JettyRegistry();
		this.search = new SearchService(this);
		this.lock = new LockService(this);
		this.lock.on('before-lock', (wait: (p: Promise<unknown>) => void) => wait(this.closeLockedViews()));
		this.lock.on('locked', () => this.forgetLocked());
		this.lock.on('unlocked', () => { this.learnt = this.learnUnlocked(); });
	}

	/** Before locking: save, then close, every tab showing a locked note or attachment. */
	private async closeLockedViews(): Promise<void> {
		const leaves: WorkspaceLeaf[] = [];
		this.workspace.iterateAllLeaves((l) => {
			const f = (l.view as { file?: TFile | null }).file;
			if (f && this.isEncrypted(f)) leaves.push(l);
		});
		for (const l of leaves) {
			const v = l.view;
			if (v instanceof MarkdownView) await v.save();
			l.detach();
		}
		await new Promise((r) => setTimeout(r, 0));
	}

	/** After locking: nothing of locked files stays in memory (text cache, links, search, usage, pictures on screen). */
	private forgetLocked(): void {
		for (const f of this.vault.getFiles()) {
			if (!this.isEncrypted(f)) continue;
			this.vault.forget(f);
			if (f.extension === 'md') void this.metadataCache.update(f);
			else forgetPictures([f.path]);
			this.search.index.remove(f.path);
			this.search.usage.forget('note', f.path);
		}
		this.redrawLocked();
		this.trigger('lock-change', true);
	}

	/** When what was locked has been read again after the last unlock, so its links are known. */
	learnt: Promise<void> = Promise.resolve();

	/** After unlocking: locked notes are read again, so links, search and outline see them. */
	private async learnUnlocked(): Promise<void> {
		this.redrawLocked();
		for (const f of this.vault.getFiles()) {
			if (!this.isEncrypted(f)) continue;
			// Locked again meanwhile.
			if (!this.lock.isUnlocked) return;
			try {
				if (f.extension === 'md') await this.metadataCache.update(f);
				await this.search.reindex(f);
			} catch {
				console.error('Could not read a locked note after unlocking');
			}
		}
		if (!this.lock.isUnlocked) return;
		this.trigger('lock-change', false);
		await this.lock.lockStrays(true);
	}

	/** Pictures and players of locked attachments, in notes that are not locked: hidden once locked, back once unlocked. */
	private redrawLocked(): void {
		for (const el of Array.from(document.querySelectorAll<HTMLImageElement | HTMLMediaElement | HTMLTrackElement>('img[src], audio[src], video[src], track[src]'))) {
			const path = pathOfSource(el.getAttribute('src') ?? '');
			const file = path === null ? null : this.vault.getFileByPath(path);
			if (!file || !this.isEncrypted(file)) continue;
			if (el instanceof HTMLMediaElement) el.pause();
			el.src = this.vault.getResourcePath(file);
			el.closest('.ragstone-player')?.toggleClass('is-locked', this.isLocked(file));
		}
	}

	/**
	 * Whether the trove, or `file`, is locked. Nothing can be locked until the locking phase; commands
	 * and search already ask, so they need no change then.
	 */
	isLocked(file?: TFile | null): boolean {
		return !!file && this.lock.isLocked(file.path);
	}

	/** Whether a note is locked on disk (encrypted), whether or not the trove is unlocked now. */
	isEncrypted(file?: TFile | null): boolean {
		return !!file && this.lock.isEncrypted(file.path);
	}

	/** Locking: setting up, unlocking, locking notes and folders (lock/service.ts). */
	lock: LockService;

	/** The trove: the folder of notes Ragstone has open. (The API calls it `vault`, as plugins expect.) */
	get trove(): Vault { return this.vault; }

	// ---------------------------------------------------------------------------------------------
	// Config

	/**
	 * The title bar chosen in this trove before it was a setting of the device (DEVICE_SETTINGS): taken across to the
	 * app's settings once, when the app has none of its own yet. The trove's file loses it at its next save.
	 */
	private async moveDeviceSettings(saved: Record<string, unknown>): Promise<void> {
		const getConfig = this.host?.app?.getConfig;
		if (!getConfig || saved.windowFrame !== 'native') return;
		try {
			if ((await getConfig()).windowFrame === undefined) await this.host.app.setConfig({ windowFrame: 'native' });
		} catch (e) {
			console.error('Could not move the title bar setting', e);
		}
	}

	async loadConfig(): Promise<void> {
		const path = `${this.vault.configDir}/app.json`;
		try {
			if (await this.vault.adapter.exists(path)) {
				const saved = JSON.parse(await this.vault.adapter.read(path)) as Partial<AppConfig>;
				this.config = readSettings(saved);
				await this.moveDeviceSettings(saved);
			}
		} catch (e) {
			console.error('Could not read app settings', e);
		}
		this.vault.setConfigValues(this.config);
		this.applyConfig();
	}

	async setConfig<K extends keyof AppConfig>(key: K, value: AppConfig[K]): Promise<void> {
		this.config[key] = value;
		this.vault.setConfigValues(this.config);
		this.applyConfig();
		if (key === 'vimMode' || key === 'autoPairBrackets' || key === 'livePreview' || key === 'caretStyle' || key === 'spellcheck' || key === 'inlineTitle') this.workspace.updateOptions();
		if ((key === 'spellcheck' || key === 'spellcheckLanguage') && this.config.spellcheck) void this.spellchecker.load(this.config.spellcheckLanguage).catch((e: unknown) => console.error(e));
		if (key === 'spellcheckFootnotes' || key === 'spellcheckNames') this.spellchecker.refreshEditors();
		if (key === 'spellcheckLegal' && this.config.spellcheck) void this.spellchecker.load(this.config.spellcheckLanguage, true).catch((e: unknown) => console.error(e));
		this.trigger('config-changed', key);
		await this.vault.adapter.write(`${this.vault.configDir}/app.json`, JSON.stringify(chosenSettings(this.config), null, '\t'));
	}

	applyConfig(): void {
		this.customCss.apply();
	}

	/** The density this screen uses: a touch screen has its own (touchDensity), spacious unless chosen. */
	densityKey(): 'density' | 'touchDensity' {
		return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches ? 'touchDensity' : 'density';
	}

	density(): AppConfig['density'] {
		return this.densityKey() === 'touchDensity' ? this.config.touchDensity ?? 'spacious' : this.config.density;
	}

	isDarkMode(): boolean { return document.body.hasClass('theme-dark'); }

	// ---------------------------------------------------------------------------------------------
	// Editor extensions and suggestions

	getEditorExtensions(): Extension[] { return [...this.editorExtensions]; }

	addEditorExtension(ext: Extension): void {
		this.editorExtensions.push(ext);
		this.workspace.updateOptions();
	}

	removeEditorExtension(ext: Extension): void {
		this.editorExtensions = this.editorExtensions.filter((e) => e !== ext);
		this.workspace.updateOptions();
	}

	setActiveSuggest(s: EditorSuggest<any> | null): void {
		if (s && this.activeSuggest && this.activeSuggest !== s) this.activeSuggest.close();
		this.activeSuggest = s;
	}

	/** Keys for an open suggestion popup, at the highest precedence in every editor. */
	suggestKeymap(): KeyBinding[] {
		const key = (k: string): KeyBinding => ({
			key: k,
			run: () => {
				const s = this.activeSuggest;
				if (!s?.isOpen) return false;
				return s.handleKey(k, new KeyboardEvent('keydown', { key: k }));
			},
		});
		return ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].map(key);
	}

	/** After each edit or cursor move: open, update or close suggestion popups. */
	onEditorUpdate(view: MarkdownView, typed: boolean): void {
		const editor = view.editor;
		this.workspace.trigger('editor-cursor', editor, view);
		const open = this.activeSuggest;
		if (open) {
			const info = this.safeTrigger(open, view);
			if (!info) { open.close(); return; }
			void open.update({ ...info, editor, file: view.file });
			return;
		}
		if (!typed) return;
		for (const s of this.editorSuggests) {
			const info = this.safeTrigger(s, view);
			if (info) {
				void s.update({ ...info, editor, file: view.file });
				return;
			}
		}
	}

	private safeTrigger(s: EditorSuggest<any>, view: MarkdownView) {
		try {
			return s.onTrigger(view.editor.getCursor(), view.editor, view.file);
		} catch (e) {
			console.error('Editor suggestion failed', e);
			return null;
		}
	}

	// ---------------------------------------------------------------------------------------------
	// Start-up

	/** In the example trove, its dates still to fill (example-dates.ts), counted from today, in notes and their names. Nowhere else. */
	private async fillExampleDates(): Promise<void> {
		if (!(await this.vault.adapter.exists(`${this.vault.configDir}/${EXAMPLE_MARKER_FILE}`))) return;
		const today = new Date();
		for (const f of this.vault.getFiles()) {
			if (!hasExamplePathDates(f.path)) continue;
			const to = fillExamplePath(f.path, today);
			try {
				if (!this.vault.getAbstractFileByPath(to)) await this.vault.rename(f, to);
			} catch (e) {
				console.error(`Could not name ${f.path} for its date`, e);
			}
		}
		for (const f of this.vault.getFiles()) {
			if (f.extension !== 'md' && f.extension !== 'base') continue;
			try {
				const text = await this.vault.read(f);
				if (hasExampleDates(text)) await this.vault.modify(f, fillExampleDates(text, today));
			} catch (e) {
				console.error(`Could not fill the dates in ${f.path}`, e);
			}
		}
	}

	/** Load the vault, index it, load plugins, then restore the layout. */
	async start(): Promise<void> {
		// Each step's end, as a performance mark (ragstone:<step>), so test runs can report where start-up goes.
		const done = (step: string) => performance.mark(`ragstone:${step}`);
		await this.loadConfig();
		await this.commands.loadHotkeys();
		this.host.app.onConfigChanged?.(() => { void this.commands.loadAppHotkeys().then(() => this.trigger('hotkeys-changed', 'app:jetty')); });
		done('settings');
		window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.applyConfig());
		await this.vault.load();
		await this.fillExampleDates();
		await this.positions.load();
		this.vault.on('rename', (f, old) => this.positions.rename(old, f.path));
		this.vault.on('delete', (f) => this.positions.remove(f.path));
		done('trove listed');
		await this.customCss.load();
		await this.lock.load();
		done('themes and locking');
		await this.metadataCache.indexAll();
		await this.metadataCache.loadPropertyKinds();
		done('notes indexed');
		await this.search.usage.load();
		await this.plugins.initialize();
		done('plugins');
		let layout: unknown = null;
		try {
			// This kind of device's layout, or the desktop's the first time (layoutFiles).
			for (const path of layoutFiles(this.vault.configDir, this.host.formFactor).read) {
				if (await this.vault.adapter.exists(path)) { layout = JSON.parse(await this.vault.adapter.read(path)); break; }
			}
		} catch (e) {
			console.error('Could not read the saved layout', e);
		}
		await this.workspace.loadLayout(layout);
		this.workspace.setLayoutReady();
		// Plugins kept in the trove that are not approved here wait for a yes (PluginManager.waiting).
		void this.plugins.approveWaiting();
		done('layout');
		// The search index builds in the background (the notes' text is already in memory).
		void this.search.build();
		// The dictionary loads in the background; editors are marked when it is ready.
		if (this.config.spellcheck) void this.spellchecker.load(this.config.spellcheckLanguage).catch((e: unknown) => console.error('Spellcheck', e));
		// Leaving the screen (iOS): save everything, keep everything running for when the app comes back.
		this.host.app.onBackground?.(async () => { await this.workspace.saveAll(); await this.positions.save(); });
		this.host.app.onBeforeQuit(async () => {
			this.workspace.trigger('quit');
			await this.workspace.saveAll();
			await this.positions.save();
			for (const p of Object.values(this.plugins.plugins)) { try { p.unload(); } catch { /* closing */ } }
			await this.workspace.saveAll();
		});
	}
}

/**
 * The keyboard in the status bar: every clickable item (`mod-clickable`, the app's or a plugin's) is a Tab stop and a
 * button, Enter or Space clicks it (unless it answers them itself), ← → go from one to the next, and ↑ goes to the notes.
 */
function statusBarKeys(bar: HTMLElement, toNotes: () => boolean): void {
	const mark = () => {
		for (const item of bar.querySelectorAll<HTMLElement>('.status-bar-item.mod-clickable')) {
			if (!item.hasAttribute('tabindex')) item.tabIndex = 0;
			if (!item.hasAttribute('role')) item.setAttribute('role', 'button');
		}
	};
	new MutationObserver(mark).observe(bar, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
	mark();
	bar.addEventListener('keydown', (e) => {
		if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		const item = (e.target as HTMLElement).closest<HTMLElement>('.status-bar-item.mod-clickable');
		if (!item || e.target !== item) return;
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			if (!e.repeat) item.click();
		} else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
			const items = [...bar.querySelectorAll<HTMLElement>('.status-bar-item.mod-clickable')].filter((el) => el.getClientRects().length);
			const at = items.indexOf(item);
			const next = items[at + (e.key === 'ArrowRight' ? 1 : -1)];
			if (next) { e.preventDefault(); next.focus(); }
		} else if (e.key === 'ArrowUp' && toNotes()) e.preventDefault();
	});
}

