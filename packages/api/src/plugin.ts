import { errorSummary } from './util';
import type { Extension } from '@codemirror/state';
import type { App } from './app';
import { Component } from './component';
import type { Editor, MarkdownFileInfo } from './editor';
import type { EditorSuggest } from './editor-suggest';
import type { PluginManifestData } from './host';
import { registerPostProcessor, type MarkdownPostProcessor } from './markdown-render';
import { type CodeBlockProcessor, type EmbedCreator, addCodeBlockProcessor, addEmbedCreator, codeBlockWidgets } from './code-blocks';
import { type WordCountFilter, addWordCountFilter } from './word-count';
import { type DataViewCreator, setDataViewCreator } from './data-view';
import { type PdfExportClaim, addPdfExportClaim } from './pdf-export';
import { type BuiltinTemplate, addBuiltinTemplate } from './builtin-templates';
import type { MarkdownView } from './markdown-view';
import type { PluginSettingTab } from './ui';
import type { ViewCreator } from './workspace';
import type { Palette } from './themes/palettes';
import type { KeyContext } from './keymap';
import type { TFile } from './files';
import type { JettyPlank, ResultAction, SearchProvider } from './jetty-registry';

export type PluginManifest = PluginManifestData;
export type Modifier = 'Mod' | 'Ctrl' | 'Meta' | 'Shift' | 'Alt';

export interface Hotkey {
	modifiers: Modifier[];
	key: string;
}

/** What a command sees when it runs: the active editor, view and note, and any arguments. */
export interface CommandContext {
	app: App;
	editor: Editor | null;
	view: MarkdownView | null;
	file: TFile | null;
	args: Record<string, unknown>;
}

/**
 * An action. The Obsidian-shaped callbacks (`callback`, `checkCallback`, `editorCallback`,
 * `editorCheckCallback`) still work; new code can use `when` and `run`, which also take arguments, so menus
 * and buttons can run the same command for a particular file or pane.
 */
export interface Command {
	/** Namespaced: "app:new-note", "<pluginId>:<name>". */
	id: string;
	/** Shown in the Jetty and command palette. */
	name: string;
	icon?: string;
	/** Default shortcuts (the user can change them). */
	hotkeys?: Hotkey[];
	/** Other names and words to match when searching for the command. */
	aliases?: string[];
	keywords?: string[];
	/** Group in the Jetty: Notes, Files, Layout, Edit, View, Search, Cite, Trove, App … */
	section?: string;
	/** Where its shortcuts work. Global (default), only in the editor, or only with the Jetty open. */
	context?: KeyContext;
	/** Available now? Without it, the callbacks' own checks decide. */
	when?: (ctx: CommandContext) => boolean;
	/** The action. Without it, the callbacks run. */
	run?: (ctx: CommandContext, args: Record<string, unknown>) => unknown;
	/** Blocked while the trove or the note is locked (from the locking phase). */
	requiresUnlocked?: boolean;
	/** Ask first: true, a question, or a question made from the context (deletes, exports). */
	confirm?: boolean | string | ((ctx: CommandContext) => string);
	/** The confirming button's label ("Move to trash"); "Continue" if not given. */
	confirmAction?: string;
	/** The confirmation is for something hard to undo: its button is red. */
	danger?: boolean;
	/** "core" or "plugin:<id>". Set by the app. */
	source?: string;
	repeatable?: boolean;
	mobileOnly?: boolean;
	callback?: () => unknown;
	checkCallback?: (checking: boolean) => boolean | void;
	// Method syntax, as Obsidian declares them, so a plugin may take `view: MarkdownView` (the context is one here).
	editorCallback?(editor: Editor, ctx: MarkdownView | MarkdownFileInfo): unknown;
	editorCheckCallback?(checking: boolean, editor: Editor, ctx: MarkdownView | MarkdownFileInfo): boolean | void;
}

/** Base class of a plugin. `main.js` exports a subclass as its default export. */
/**
 * A command's name where its section is shown beside it (the Jetty, Hotkeys): without a "Section: " the name starts
 * with, so a plugin's commands read "Insert footnote", not "AGLC4 Citations: Insert footnote", next to "AGLC4 Citations".
 */
export function commandLabel(c: Pick<Command, 'name' | 'section'>): string {
	const p = c.section ? `${c.section}: ` : '';
	return p && c.name.startsWith(p) && c.name.length > p.length ? c.name.slice(p.length) : c.name;
}

export abstract class Plugin extends Component {
	app: App;
	manifest: PluginManifest;

	constructor(app: App, manifest: PluginManifest) {
		super();
		this.app = app;
		this.manifest = manifest;
	}

	override onload(): void | Promise<void> {}

	/** Called after `onload` when the user turns the plugin on, not each time the app starts: for what it sets up once. */
	onUserEnable(): void {}

	addCommand(command: Command): Command {
		const full: Command = {
			section: this.manifest.name,
			...command,
			id: `${this.manifest.id}:${command.id}`,
			name: `${this.manifest.name}: ${command.name}`,
			source: `plugin:${this.manifest.id}`,
		};
		this.app.commands.addCommand(full);
		this.register(() => this.app.commands.removeCommand(full.id));
		return full;
	}

	/** The same as `addCommand`, by the Jetty plan's name. */
	registerCommand(command: Command): Command {
		return this.addCommand(command);
	}

	/** A plank in the Jetty (Mod+number). Removed when the plugin is unloaded. */
	registerJettyPlank(plank: JettyPlank): JettyPlank {
		const full: JettyPlank = { ...plank, id: `${this.manifest.id}:${plank.id}`, source: `plugin:${this.manifest.id}` };
		this.register(this.app.jetty.addPlank(full));
		return full;
	}

	/** Results for the Jetty's search (all of it, or one prefix). Removed when the plugin is unloaded. */
	registerSearchProvider(provider: SearchProvider): SearchProvider {
		const full: SearchProvider = { ...provider, id: `${this.manifest.id}:${provider.id}`, source: `plugin:${this.manifest.id}` };
		this.register(this.app.jetty.addSearchProvider(full));
		return full;
	}

	/** An action offered on search results it applies to (→ or Mod+. in the Jetty). */
	registerResultAction(action: ResultAction): ResultAction {
		const full: ResultAction = { ...action, id: `${this.manifest.id}:${action.id}`, source: `plugin:${this.manifest.id}` };
		this.register(this.app.jetty.addResultAction(full));
		return full;
	}

	removeCommand(id: string): void {
		this.app.commands.removeCommand(`${this.manifest.id}:${id}`);
	}

	addRibbonIcon(icon: string, title: string, callback: (evt: MouseEvent) => unknown): HTMLElement {
		// With no ribbon (the Jetty), the button is a command, unless the plugin has one of that name.
		const exists = this.app.commands.listCommands().some((c) => c.source === `plugin:${this.manifest.id}` && c.name.toLowerCase().endsWith(`: ${title.toLowerCase()}`));
		if (!exists) this.addCommand({ id: `ribbon-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name: title, icon, callback: () => callback(new MouseEvent('click')) });
		const el = this.app.workspace.leftRibbon.addRibbonItemButton(`${this.manifest.id}:${title}`, icon, title, callback);
		this.register(() => el.detach());
		return el;
	}

	addStatusBarItem(): HTMLElement {
		const el = this.app.statusBarEl.createDiv({ cls: 'status-bar-item', attr: { 'data-plugin': this.manifest.id } });
		this.register(() => el.detach());
		return el;
	}

	addSettingTab(tab: PluginSettingTab): void {
		this.app.setting.addSettingTab(tab);
		this.register(() => this.app.setting.removeSettingTab(tab));
	}

	registerView(type: string, creator: ViewCreator): void {
		this.app.workspace.registerViewType(type, creator);
		this.register(() => this.app.workspace.unregisterViewType(type));
	}

	registerExtensions(extensions: string[], viewType: string): void {
		this.app.workspace.registerExtensions(extensions, viewType);
	}

	/** Add CodeMirror extensions to every editor. Change the array and call `workspace.updateOptions()` to update. */
	registerEditorExtension(extension: Extension): void {
		this.app.addEditorExtension(extension);
		this.register(() => this.app.removeEditorExtension(extension));
	}

	registerEditorSuggest(suggest: EditorSuggest<any>): void {
		this.app.editorSuggests.push(suggest);
		this.register(() => {
			suggest.close();
			this.app.editorSuggests = this.app.editorSuggests.filter((s) => s !== suggest);
		});
	}

	/** Add a colour palette to Appearance while the plugin is on. */
	registerPalette(palette: Palette): void {
		this.register(this.app.customCss.registerPalette(palette));
	}

	registerMarkdownPostProcessor(p: MarkdownPostProcessor): MarkdownPostProcessor {
		this.register(registerPostProcessor(p));
		return p;
	}

	/**
	 * Draw fenced code blocks in `language` (```language) yourself: in the reading view, and in live preview while
	 * the cursor is not in the block (its text shows as written when it is). `el` takes the block's place.
	 */
	registerMarkdownCodeBlockProcessor(language: string, handler: CodeBlockProcessor): void {
		this.register(addCodeBlockProcessor(language, handler));
		this.registerEditorExtension(codeBlockWidgets(language));
	}

	/**
	 * Draw `![[file]]` embeds of these file types yourself, in the reading view and in live preview (below the
	 * embed's line). `create` gets the file, what followed `#` in the link, and the note it is in.
	 */
	registerEmbed(extensions: string[], create: EmbedCreator): void {
		this.register(addEmbedCreator(extensions, create));
		this.app.workspace.updateOptions();
	}

	/**
	 * Leave something out of the status bar's word count: `filter` gets the note's text (or the selected text) and
	 * the note, and returns the text to count. Call `this.app.workspace.trigger('word-count-change')` when what it
	 * leaves out changes (a setting), so the count is redone.
	 */
	registerWordCountFilter(filter: WordCountFilter): void {
		const remove = addWordCountFilter(filter);
		this.register(() => { remove(); this.app.workspace.trigger('word-count-change'); });
		this.app.workspace.trigger('word-count-change');
	}

	/** Draw tables and boards of other plugins' rows (`createDataView`): the Database plugin does. */
	registerDataViews(create: DataViewCreator): void {
		this.register(setDataViewCreator(this.app, create));
	}

	/**
	 * Say which notes this plugin exports to PDF itself: for them the file menu and the editor's menu show only
	 * the plugin's PDF export, not Ragstone's own "Export to PDF" as well.
	 */
	registerPdfExport(claim: PdfExportClaim): void {
		this.register(addPdfExportClaim(claim));
	}

	/**
	 * Provide a template, offered beside the notes in the templates folder (New note from template…, Insert
	 * template…, the New note dialog and the "/" menu). Its text uses {{title}}, {{date}}, {{time}} and {{cursor}}
	 * as a template note does; its properties go into the note.
	 */
	registerTemplate(template: BuiltinTemplate): void {
		this.register(addBuiltinTemplate({ ...template, id: `${this.manifest.id}:${template.id}` }));
	}

	private _dataPath(): string {
		return `${this.app.vault.configDir}/plugins/${this.manifest.id}/data.json`;
	}

	async loadData(): Promise<any> {
		const path = this._dataPath();
		if (!(await this.app.vault.adapter.exists(path))) return null;
		try {
			return JSON.parse(await this.app.vault.adapter.read(path));
		} catch (e) {
			console.error(`Could not read settings of ${this.manifest.id}:`, errorSummary(e));
			return null;
		}
	}

	async saveData(data: unknown): Promise<void> {
		await this.app.vault.adapter.write(this._dataPath(), JSON.stringify(data, null, '\t'));
	}

	onExternalSettingsChange?(): void | Promise<void>;
}
