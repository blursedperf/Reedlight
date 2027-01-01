/**
 * The app's own features, built on the same API plugins use: core commands, settings pages, the mode
 * badge and word count. Search, navigation and planks are the Jetty's (./jetty).
 */
import { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { Vim } from '@replit/codemirror-vim';
import {
	type App, type AppConfig, type Command, type CommandContext, fontStack, TAbstractFile, WorkspaceLeaf, FuzzySuggestModal, type FuzzyMatch, MarkdownView, Notice, type Palette, plankSetting, Setting, SettingTab,
	TFile, TFolder, canShare, shareFile, formatHotkey, installTooltips, themedSelects, getIconPacks, defaultHeadingKey, defaultJettyKey, physicalKey, setIcon, type Hotkey, type Modifier, Platform, Modal, SPELL_LANGUAGES, type Menu, type TableOp, tableHere, tableOp, wrapActiveTableCell, addProperty, HoverPreview, HOVER_DELAY, HOVER_DELAY_RANGE,
	commandLabel, isRecordableHotkey, countWords, countableText, paletteAbout, effectivePaletteVars,
} from '@ragstone/api';
import { registerJetty } from './jetty';
import { PrivacyPolicyModal } from './privacy-policy';
import { WhatsNewModal, oldVersionNote } from './whats-new';
import { isCompact, registerCompact } from './compact';
import { registerKeyboardToolbar } from './keyboard-toolbar';
import { registerContextKey } from './context-key';
import { registerLongPress } from './long-press';
import { registerTiling } from './tiling';
import { registerMedia } from './media';
import { registerPdfEmbeds } from './pdf/embed';
import { registerPdf } from './pdf/view';
import { registerTroves } from './troves';
import { SLASH_ITEMS, SlashSuggest } from './slash';
import { registerTemplates, templateSlashItems } from './templates';
import { registerExportPdf } from './export-pdf';
import { registerExportNote } from './export-note';
import { registerLocking } from './locking';
import { followLead } from './keyboard-lead';
import { NameModal, NewNoteModal, type NewNoteOptions, createNote, freePath, notePlaces, promptRename } from './dialogs';
import { LinkSuggest } from './link-suggest';
import { caretAfterEdit, cycleHeading, toggleTask } from './line-edits';
import { indentLess, indentMore, redo, undo } from '@codemirror/commands';

/** Pick a folder (for "Move file"). */
class FolderPicker extends FuzzySuggestModal<TFolder> {
	constructor(app: App, private onChoose: (f: TFolder) => void) {
		super(app);
		this.setPlaceholder('Move to folder…');
	}
	getItems(): TFolder[] { return this.app.vault.getAllFolders(true); }
	getItemText(f: TFolder): string { return f.isRoot() ? '/' : f.path; }
	onChooseItem(f: TFolder): void { this.onChoose(f); }
	override renderSuggestion(m: FuzzyMatch<TFolder>, el: HTMLElement): void { el.setText(this.getItemText(m.item)); }
}

// -------------------------------------------------------------------------------------------------
// Settings pages

class EditorTab extends SettingTab {
	override id = 'editor';
	override name = 'Editor';
	display(): void {
		const el = this.containerEl;
		el.empty();
		const c = this.app.config;
		new Setting(el).setName('Editor').setHeading();
		new Setting(el).setName('Readable line length').setDesc('Limit the width of the text so lines are easy to read.')
			.addToggle((t) => t.setValue(c.readableLineLength).onChange((v) => { void this.app.setConfig('readableLineLength', v); }));
		new Setting(el).setName('Live preview').setDesc('Show Markdown formatted as you write: headings without #, bold without **, links as their text, bullets and task boxes. What the cursor is in (a bold word, a link, a list marker) shows its Markdown as written. Off: the Markdown is always shown as written (source mode).')
			.addToggle((t) => t.setValue(c.livePreview).onChange((v) => { void this.app.setConfig('livePreview', v); }));
		if (!(isCompact() && document.body.classList.contains('is-touch'))) {
			// The key that shows a popup at once: ⌘ on a Mac, Super on Linux, Ctrl on Windows (either works on each).
			const key = Platform.isMacOS ? '⌘' : Platform.isLinux ? 'Super' : 'Ctrl';
			const mode = c.hoverPreview ?? 'mod';
			new Setting(el).setName('Hover preview').setDesc(`Show a linked note (or the section a link points to) in a popup when the mouse is on its link: only while ${key} is held, or also when the mouse rests there a moment. With ${key} held it shows at once.`)
				.addDropdown((d) => d.addOptions({ mod: `Only with ${key} held`, hover: 'When the mouse rests on a link', off: 'Off' }).setValue(mode)
					.onChange((v) => { void this.app.setConfig('hoverPreview', v as 'hover' | 'mod' | 'off').then(() => this.display()); }));
			if (mode === 'hover') new Setting(el).setName('Hover preview delay').setDesc(`How long the mouse rests on a link before its popup shows, in milliseconds (1000 is a second). With ${key} held it shows at once.`)
				.addSlider((s) => s.setLimits(HOVER_DELAY_RANGE[0], HOVER_DELAY_RANGE[1], 50).setValue(Number(c.hoverDelay ?? HOVER_DELAY)).onChange((v) => { void this.app.setConfig('hoverDelay', v); }));
		}
		new Setting(el).setName('Templates folder').setDesc('Notes in this folder are templates: offered in the / menu, by “Insert template…” and by “New note from template…”. In a template, {{title}}, {{date}}, {{time}} (or {{date:D MMMM YYYY}}) are filled in, and {{cursor}} is where the cursor goes.')
			.addText((t) => t.setPlaceholder('Templates').setValue(String(c.templatesFolder ?? '')).onChange((v) => { void this.app.setConfig('templatesFolder', v.trim()); }));
		new Setting(el).setName('Note name as title').setDesc('Show each note\'s name as a title above its text. Editing it (then Enter, or moving away) renames the note; links to it follow. It is not part of the note\'s text.')
			.addToggle((t) => t.setValue(c.inlineTitle !== false).onChange((v) => { void this.app.setConfig('inlineTitle', v); }));
		const numbers = (word: (n: number) => string) => Object.fromEntries(Array.from({ length: 10 }, (_, i) => [String(i + 1), word(i + 1)]));
		new Setting(el).setName('Fold properties').setDesc('A note with this many properties or more opens with them folded. Never: they are always all shown.')
			.addDropdown((d) => d.addOption('never', 'Never').addOptions(numbers((n) => (n === 1 ? '1 or more (always)' : `${n} or more`))).setValue(c.foldPropertiesFrom > 0 ? String(c.foldPropertiesFrom) : 'never')
				.onChange((v) => { void this.app.setConfig('foldPropertiesFrom', v === 'never' ? 0 : Number(v)).then(() => this.display()); }));
		if (c.foldPropertiesFrom > 0) new Setting(el).setName('When folded, show').setDesc('The first few properties, with a “Show more” row under them for the rest, or only their heading. One property is never left out by itself, as the row would take its place.')
			.addDropdown((d) => d.addOption('heading', 'Heading only').addOptions(numbers((n) => (n === 1 ? 'First property' : `First ${n}`))).setValue(c.foldedPropertiesShown > 0 ? String(c.foldedPropertiesShown) : 'heading')
				.onChange((v) => { void this.app.setConfig('foldedPropertiesShown', v === 'heading' ? 0 : Number(v)); }));
		new Setting(el).setName('Remember folded properties').setDesc('Once you fold or show a note\'s properties, that note opens the same way next time, whatever Fold properties says.')
			.addToggle((t) => t.setValue(c.rememberPropertiesFold).onChange((v) => { void this.app.setConfig('rememberPropertiesFold', v); }));
		if (!isCompact()) new Setting(el).setName('Vim key bindings').setDesc('Edit with Vim keys: normal, insert and visual modes, motions, operators, :w to save and :q to close the tab. The modeline shows the mode.')
			.addToggle((t) => t.setValue(c.vimMode).onChange((v) => { void this.app.setConfig('vimMode', v); }));
		new Setting(el).setName('Auto-pair brackets').setDesc('Type the closing bracket or quote with the opening one.')
			.addToggle((t) => t.setValue(c.autoPairBrackets).onChange((v) => { void this.app.setConfig('autoPairBrackets', v); }));
		new Setting(el).setName('Spelling').setHeading();
		new Setting(el).setName('Check spelling').setDesc('Mark misspelled words as you write; right-click one for suggestions, to add it to your dictionary, or to ignore it. The dictionaries ship with Ragstone and checking happens on this computer.')
			.addToggle((t) => t.setValue(c.spellcheck).onChange((v) => { void this.app.setConfig('spellcheck', v); }));
		new Setting(el).setName('Language')
			.addDropdown((d) => d.addOptions(SPELL_LANGUAGES).setValue(c.spellcheckLanguage).onChange((v) => { void this.app.setConfig('spellcheckLanguage', v); }));
		new Setting(el).setName('Legal terms').setDesc('Accept Latin legal terms (obiter, ratio decidendi, certiorari …), AGLC abbreviations (eg, ie, cf, ibid, sch, reg) and legal words general dictionaries lack (extinguishment, justiciable, estoppel …).')
			.addToggle((t) => t.setValue(c.spellcheckLegal).onChange((v) => { void this.app.setConfig('spellcheckLegal', v); }));
		new Setting(el).setName('Skip names').setDesc('Do not mark capitalised words in the middle of a sentence (parties, judges, places). Words that start a sentence are still checked, and names in your notes\' titles and in the authorities you cite are always accepted.')
			.addToggle((t) => t.setValue(c.spellcheckNames).onChange((v) => { void this.app.setConfig('spellcheckNames', v); }));
		new Setting(el).setName('Check footnotes').setDesc('Also check footnotes. Off by default: citations (case names, report series, abbreviations) would be marked throughout.')
			.addToggle((t) => t.setValue(c.spellcheckFootnotes).onChange((v) => { void this.app.setConfig('spellcheckFootnotes', v); }));
		const words = this.app.spellchecker.personalWords();
		new Setting(el).setName('Your dictionary').setDesc(`Words you added, one per line (${words.length}). Saved in this trove (.ragstone/dictionary.txt).`)
			.addTextArea((t) => {
				t.setValue(words.join('\n'));
				t.inputEl.rows = 5;
				t.inputEl.addEventListener('change', () => { void this.app.spellchecker.setPersonalWords(t.getValue().split(/\r?\n/)); });
			});
	}
}

class FilesTab extends SettingTab {
	override id = 'files';
	override name = 'Files and links';
	display(): void {
		const el = this.containerEl;
		el.empty();
		const c = this.app.config;
		new Setting(el).setName('Files and links').setHeading();
		new Setting(el).setName('Open notes from the Jetty in a new tab').setDesc('A note chosen in the Jetty opens in a new tab (or the tab already showing it), so the note you were in stays where it is. Off: it replaces the note in the tab in use. Back (Alt+←, ⌘[ on a Mac) returns to what a tab showed before either way.')
			.addToggle((t) => t.setValue(c.jettyNewTab !== false).onChange((v) => { void this.app.setConfig('jettyNewTab', v); }));
		new Setting(el).setName('Open links in a new tab').setDesc('A note opened from a link opens in a new tab (or the tab already showing it), so the note you were reading stays where it is. Off: it replaces the note with the link. On a phone, links always open in the same tab, and Back returns.')
			.addToggle((t) => t.setValue(c.linksNewTab !== false).onChange((v) => { void this.app.setConfig('linksNewTab', v); }));
		new Setting(el).setName('Tab strip in looseleaf tabs').setDesc('With a pane\'s tabs side by side (Toggle looseleaf tabs), keep the tab strip above the pages, a tab for each: click one to slide its page into view. Off: the pages\' spines are their tabs.')
			.addToggle((t) => t.setValue(c.looseleafTabStrip === true).onChange((v) => { void this.app.setConfig('looseleafTabStrip', v); }));
		new Setting(el).setName('Vertical tabs').setDesc('Each pane\'s tabs in a column down its left side, rather than along its top. A narrow pane shows their icons alone. Looseleaf tabs stay as they are.')
			.addToggle((t) => t.setValue(c.verticalTabs === true).onChange((v) => { void this.app.setConfig('verticalTabs', v); }));
		new Setting(el).setName('Default location for new notes')
			.addDropdown((d) => d.addOptions({ root: 'Top of the trove', current: 'Folder of the open note', folder: 'A folder I choose' })
				.setValue(c.newFileLocation).onChange((v) => { void this.app.setConfig('newFileLocation', v as typeof c.newFileLocation); this.display(); }));
		if (c.newFileLocation === 'folder') {
			new Setting(el).setName('Folder for new notes')
				.addText((t) => t.setPlaceholder('Notes').setValue(c.newFileFolderPath).onChange((v) => { void this.app.setConfig('newFileFolderPath', v.trim().replace(/^\/+|\/+$/g, '')); }));
		}
		new Setting(el).setName('Folder for attachments').setDesc('Where pasted and dropped files go. A folder from the trove root (eg attachments), ./ for the same folder as the note, or ./name for a folder beside the note.')
			.addText((t) => t.setPlaceholder('attachments').setValue(c.attachmentFolder).onChange((v) => { void this.app.setConfig('attachmentFolder', v.trim() || 'attachments'); }));
		new Setting(el).setName('Update links when renaming').setDesc('When a note is renamed, change [[links]] to it in other notes.')
			.addToggle((t) => t.setValue(c.alwaysUpdateLinks).onChange((v) => { void this.app.setConfig('alwaysUpdateLinks', v); }));
	}
	override hide(): void { this.containerEl.empty(); }
}

function paletteColor(palette: Palette | null, token: string, accentColor?: string): string | undefined {
	if (!palette) return undefined;
	return effectivePaletteVars(palette, accentColor)[token];
}

const SWATCH_TOKENS = ['rs-bg', 'rs-chrome', 'rs-base2', 'rs-fg', 'rs-accent', 'rs-magenta', 'rs-violet', 'rs-orange', 'rs-green', 'rs-teal', 'rs-red', 'rs-yellow'] as const;

/** A row of colour chips showing a palette; returns a repaint function for live accent-tint updates. */
function swatch(parent: HTMLElement, palette: Palette | null, accentColor?: string): (accent?: string) => void {
	const row = parent.createDiv({ cls: 'palette-swatch' });
	if (!palette) return () => {};
	const chips = SWATCH_TOKENS.map((k) => [k, row.createSpan({ cls: 'palette-chip', attr: { title: `--${k}` } })] as const);
	const paint = (accent?: string) => {
		const vars = effectivePaletteVars(palette, accent);
		for (const [k, chip] of chips) chip.setCssStyles({ background: vars[k] ?? vars['rs-base1'] ?? 'transparent' });
	};
	paint(accentColor);
	return paint;
}

const ICON_PREVIEW = ['file-text', 'folder-open', 'search', 'history', 'book-open', 'settings', 'square-pen', 'trash-2', 'terminal', 'zoom-in'];

/** A command's first hotkey as shown to people ("Super+Shift+J"), or '' if it has none. */
function keyText(app: App, id: string): string {
	const cmd = app.commands.findCommand(id);
	const k = cmd ? app.commands.hotkeysFor(cmd)[0] : undefined;
	return k ? formatHotkey(k) : '';
}

class AppearanceTab extends SettingTab {
	override id = 'appearance';
	override name = 'Appearance';
	/** Fonts being typed (Other…) rather than chosen from the list. */
	private typingFonts = new Set<string>();
	display(): void {
		const el = this.containerEl;
		el.empty();
		const app = this.app;
		const c = app.config;
		const css = app.customCss;
		const set = <K extends keyof AppConfig>(k: K, v: AppConfig[K], redraw = false) => { void app.setConfig(k, v).then(() => { if (redraw) this.display(); }); };

		new Setting(el).setName('Colours').setHeading();
		new Setting(el).setName('Mode').setDesc('Light or dark, or follow the system setting.')
			.addDropdown((d) => d.addOptions({ system: 'Follow the system', light: 'Light', dark: 'Dark' }).setValue(c.theme)
				.onChange((v) => set('theme', v as AppConfig['theme'])));
		const style = c.style === 'air' ? 'air' : 'focus';
		const own = { darkPalette: `${style}-dark`, lightPalette: `${style}-light` };
		new Setting(el).setName('Style')
			.setDesc('The shape of tabs, buttons and fields. Focus: joined tabs and outlined controls. Air: floating tabs and soft controls. Each has colours of its own, and works with any palette below.')
			.addDropdown((d) => d.addOption('focus', 'Focus').addOption('air', 'Air').setValue(style).onChange((v) => {
				const next = v === 'air' ? 'air' : 'focus';
				// A style's own colours change with it; a palette you chose stays.
				void (async () => {
					await app.setConfig('style', next);
					if (c.darkPalette === own.darkPalette) await app.setConfig('darkPalette', `${next}-dark`);
					if (c.lightPalette === own.lightPalette) await app.setConfig('lightPalette', `${next}-light`);
					this.display();
				})();
			}));
		if (c.darkPalette !== own.darkPalette || c.lightPalette !== own.lightPalette) {
			new Setting(el).setName(`${style === 'air' ? 'Air' : 'Focus'}’s own colours`)
				.setDesc('The two palettes made for this style, light and dark, in place of the ones below.')
				.addButton((b) => b.setButtonText('Use them').onClick(() => {
					void app.setConfig('darkPalette', own.darkPalette).then(() => app.setConfig('lightPalette', own.lightPalette)).then(() => this.display());
				}));
		}
		const repainters: ((accent?: string) => void)[] = [];
		let usesAccentTint = false;
		for (const mode of ['dark', 'light'] as const) {
			const key = mode === 'dark' ? 'darkPalette' : 'lightPalette';
			const palettes = css.getPalettes(mode);
			// One that is gone (a plugin's, switched off) shows as the default, which the app is using.
			const shown = css.getPalette(String(c[key])) ?? css.getPalette(`focus-${mode}`)!;
			if (shown.tintFromAccent) usesAccentTint = true;
			const s = new Setting(el).setName(mode === 'dark' ? 'Dark palette' : 'Light palette')
				.setDesc(`Colours in ${mode} mode. ${paletteAbout(shown)}`.trim())
				.addDropdown((d) => {
					for (const p of palettes) d.addOption(p.id, p.name);
					d.setValue(shown.id).onChange((v) => set(key, v, true));
				});
			repainters.push(swatch(s.descEl, shown, c.accentColor));
		}
		const accentDesc = (val: string) => val
			? `Custom: ${val}. ${usesAccentTint ? 'Shades Accent Tint\'s chrome and surfaces, and colours links, active tabs, selections and buttons.' : 'Links, the active tab, selections and buttons use it.'}`
			: usesAccentTint
				? 'The palette\'s own. Pick a colour to shade Accent Tint\'s chrome and surfaces, and use it everywhere the accent shows.'
				: 'The palette\'s own. Pick a colour to use your own everywhere the accent shows.';
		const accent = new Setting(el).setName('Accent colour')
			.setDesc(accentDesc(c.accentColor))
			.addColorPicker((p) => p.setValue(c.accentColor || (paletteColor(css.getPalette(String(css.isDark() ? c.darkPalette : c.lightPalette)), 'rs-accent') ?? '#0097a0'))
				.onChange((v) => {
					set('accentColor', v);
					accent.setDesc(accentDesc(v));
					for (const repaint of repainters) repaint(v);
				}));
		if (c.accentColor) accent.addExtraButton((b) => b.setIcon('rotate-ccw').setTooltip('Use the palette\'s accent').onClick(() => set('accentColor', '', true)));
		new Setting(el).setName('Coloured headings')
			.setDesc('Each heading level in its own colour, the first in the accent. Turn off for headings in the colour of the text.')
			.addToggle((t) => t.setValue(c.colouredHeadings !== false).onChange((v) => set('colouredHeadings', v)));
		new Setting(el).setName('Underline headings')
			.setDesc('A line under first- and second-level headings, in the editor and reading view.')
			.addToggle((t) => t.setValue(c.headingRules === true).onChange((v) => set('headingRules', v)));
		new Setting(el).setName('Jetty and popups in dark mode')
			.setDesc('The Jetty, dialogs, menus and everything else over a note, in dark mode: dark, in the theme’s colours, or light, in the light palette’s.')
			.addDropdown((d) => d.addOption('theme', 'Dark, as the theme').addOption('light', 'Light').setValue(c.chromeColoursDark === 'light' ? 'light' : 'theme')
				.onChange((v) => set('chromeColoursDark', v === 'light' ? 'light' : 'theme')));
		new Setting(el).setName('Depth')
			.setDesc('Flat: buttons and text fields are drawn with lines alone. Raised: buttons stand up a little and text fields are set in. Boxes and popups have a soft shadow in both.')
			.addDropdown((d) => d.addOption('flat', 'Flat').addOption('raised', 'Raised').setValue(c.depth === 'raised' ? 'raised' : 'flat')
				.onChange((v) => set('depth', v === 'raised' ? 'raised' : 'flat')));

		new Setting(el).setName('Type and spacing').setHeading();
		/**
		 * A font: one that ships with Ragstone (Inter, JetBrains Mono, Source Serif 4: the same on every computer), the
		 * system's, one installed on this computer (monospaced ones first for the monospace font), or typed (Other…).
		 * A line of sample text shows it.
		 */
		const OTHER = '\u0000other';
		const SHIPPED = ['Inter', 'JetBrains Mono', 'Source Serif 4'];
		const font = (name: string, desc: string, key: 'interfaceFont' | 'textFont' | 'monospaceFont', empty: string, mono: boolean, builtIn: [value: string, label: string][]) => {
			const row = new Setting(el).setName(name).setDesc(desc).setClass('mod-font');
			const sample = row.descEl.createDiv({ cls: 'setting-font-sample', text: mono ? 'const notes = 42; // 0123456789' : 'Quiet notes, clear headings, and crisp punctuation — 0123456789.' });
			const show = (v: string) => { sample.style.fontFamily = fontStack(v, mono) || (mono ? 'var(--font-monospace)' : ''); };
			const typing = this.typingFonts.has(key);
			row.addDropdown((d) => {
				const sel = d.selectEl;
				const fill = (fonts: { family: string; mono: boolean }[]) => {
					const current = String(c[key] ?? '');
					sel.empty();
					sel.createEl('option', { value: '', text: empty });
					const shipped = sel.createEl('optgroup', { attr: { label: 'Built into Ragstone' } });
					for (const [value, label] of builtIn) shipped.createEl('option', { value, text: label });
					const group = (label: string, list: { family: string }[]) => {
						if (!list.length) return;
						const g = sel.createEl('optgroup', { attr: { label } });
						for (const f of list) g.createEl('option', { value: f.family, text: f.family });
					};
					fonts = fonts.filter((f) => !SHIPPED.includes(f.family));
					if (mono) { group('Installed: monospaced', fonts.filter((f) => f.mono)); group('Installed: other fonts', fonts.filter((f) => !f.mono)); } else group('Installed on this computer', fonts);
					if (current && !fonts.some((f) => f.family === current) && !builtIn.some(([v]) => v === current)) sel.createEl('option', { value: current, text: fonts.length ? `${current} (typed; not found)` : current });
					sel.createEl('option', { value: OTHER, text: 'Other… (type a name)' });
					sel.value = current;
					show(current);
				};
				fill([]);
				void this.app.host.app.fonts?.().then(fill).catch(() => undefined);
				d.onChange((v) => {
					if (v === OTHER) { this.typingFonts.add(key); this.display(); return; }
					show(v);
					void set(key, v);
				});
				if (typing) sel.hide();
			});
			if (typing) {
				row.addText((t) => {
					t.setPlaceholder('Font name, as installed').setValue(String(c[key] ?? '')).onChange((v) => { show(v.trim()); void set(key, v.trim()); });
					this.app.setting.focusField(t.inputEl);
				});
				row.addExtraButton((b) => b.setIcon('list').setTooltip('Choose from the installed fonts').onClick(() => { this.typingFonts.delete(key); this.display(); }));
			}
		};
		const systemFont: [string, string] = ['system-ui', 'The system\'s font'];
		font('Interface font', 'Menus, tabs, settings.', 'interfaceFont', 'Inter (default)', false, [['Source Serif 4', 'Source Serif 4 (serif)'], systemFont]);
		font('Text font', 'The text of notes.', 'textFont', Platform.isWin ? 'Segoe UI (default on Windows)' : 'Same as the interface', false, [['Inter', 'Inter'], ['Source Serif 4', 'Source Serif 4 (serif)'], systemFont]);
		font('Monospace font', 'Code, the file tree, tabs and the status bar.', 'monospaceFont', 'JetBrains Mono (default)', true, [['ui-monospace', 'The system\'s monospace font']]);
		new Setting(el).setName('Text size').setDesc('Size of the text in notes, in pixels.')
			.addSlider((s) => s.setLimits(10, 30, 1).setValue(c.fontSize).onChange((v) => set('fontSize', v)));
		new Setting(el).setName('Caret').setDesc('Shape of the text cursor in notes: a wide vertical bar (default), or a retro rectangle covering the character.')
			.addDropdown((d) => d.addOptions({ bar: 'Bar', block: 'Block (retro)' }).setValue(c.caretStyle === 'block' ? 'block' : 'bar')
				.onChange((v) => set('caretStyle', v === 'block' ? 'block' : 'bar')));
		const touch = app.densityKey() === 'touchDensity';
		new Setting(el).setName('Density').setDesc(touch
			? 'How much space the interface leaves around rows, tabs and controls, on touch screens (a computer keeps its own).'
			: 'How much space the interface leaves around rows, tabs and controls.')
			.addDropdown((d) => d.addOptions({ compact: 'Compact', comfortable: 'Comfortable', spacious: 'Spacious' }).setValue(app.density())
				.onChange((v) => set(app.densityKey(), v as AppConfig['density'])));
		new Setting(el).setName('Table density')
			.setDesc('How tightly rows and cells are spaced in tables, in both live preview and reading view.')
			.addDropdown((d) => d.addOptions({ compact: 'Compact', comfortable: 'Comfortable', spacious: 'Spacious' }).setValue(c.tableDensity ?? 'compact')
				.onChange((v) => set('tableDensity', v as AppConfig['tableDensity'])));

		// The window's title bar: a computer's (iPhone and iPad have none).
		if (!Platform.isMobileApp) this.windowSettings(el);
		if (!isCompact()) this.jettySettings(el);
		new Setting(el).setName('Icons').setHeading();
		const packs = getIconPacks();
		const pack = packs.find((p) => p.id === c.iconSet) ?? packs[0]!;
		const iconRow = new Setting(el).setName('Icon set')
			.setDesc('Phosphor is the default. Plugins name icons the Lucide way; an icon the set does not have is drawn from Lucide.')
			.addDropdown((d) => {
				for (const p of packs) d.addOption(p.id, p.name);
				d.setValue(pack.id).onChange((v) => set('iconSet', v, true));
			});
		if (pack.weights.length > 1) {
			iconRow.addDropdown((d) => {
				for (const w of pack.weights) d.addOption(w, w[0]!.toUpperCase() + w.slice(1));
				d.setValue(pack.weights.includes(c.iconWeight) ? c.iconWeight : pack.weights[0]!).onChange((v) => set('iconWeight', v));
			});
		}
		const preview = iconRow.descEl.createDiv({ cls: 'icon-preview' });
		for (const n of ICON_PREVIEW) setIcon(preview.createSpan({ cls: 'icon-preview-item', attr: { title: n } }), n);

		new Setting(el).setName('Themes').setHeading();
		const themeRow = new Setting(el).setName('CSS theme')
			.setDesc(`A theme is a folder in ${css.themesFolder}/ with a theme.css, loaded over the palettes above. Themes cannot load anything from outside the app.`)
			.addDropdown((d) => {
				d.addOption('', css.themes.length ? 'None' : 'None installed');
				for (const t of css.themes) d.addOption(t, t);
				d.setValue(css.themes.includes(c.cssTheme) ? c.cssTheme : '').onChange((v) => { void css.setTheme(v).then(() => this.display()); });
			});
		const refusedTheme = c.cssTheme ? css.refusal('theme', c.cssTheme) : null;
		if (refusedTheme) themeRow.descEl.createDiv({ cls: 'mod-warning', text: `Not loaded: it uses ${refusedTheme.join(', ')}.` });
		new Setting(el).setName('Make your own theme').setDesc('Creates a starter theme.css, with the colour tokens explained, and selects it.')
			.addButton((b) => b.setButtonText('Create theme').onClick(async () => {
				const name = await css.createThemeTemplate();
				await css.setTheme(name);
				new Notice(`Created ${css.themesFolder}/${name}/theme.css. Edit it, then press Reload.`);
				this.display();
			}))
			.addButton((b) => b.setButtonText('Show folder').onClick(async () => {
				await app.vault.adapter.mkdir(css.themesFolder);
				await app.host.app.showItemInFolder(css.themesFolder);
			}));

		new Setting(el).setName('CSS snippets').setDesc(`Small stylesheets in ${css.snippetsFolder}/, each turned on or off here.`)
			.setHeading();
		if (css.snippets.length === 0) el.createDiv({ cls: 'setting-item-description setting-note', text: 'No snippets yet. Add a .css file to the folder, then press Reload.' });
		for (const name of css.snippets) {
			const row = new Setting(el).setName(name)
				.addToggle((t) => t.setValue(css.enabledSnippets().includes(name)).onChange((v) => { void css.setSnippetEnabled(name, v).then(() => this.display()); }));
			const refused = css.refusal('snippet', name);
			if (refused) row.setDesc(`Not loaded: it uses ${refused.join(', ')}.`).descEl.addClass('mod-warning');
		}
		new Setting(el).setName('Snippets folder').setDesc(css.snippetsFolder)
			.addButton((b) => b.setButtonText('Show folder').onClick(async () => {
				await app.vault.adapter.mkdir(css.snippetsFolder);
				await app.host.app.showItemInFolder(css.snippetsFolder);
			}))
			.addButton((b) => b.setButtonText('Reload').setTooltip('Read the themes and snippets again').onClick(async () => {
				await css.load();
				this.display();
				new Notice('Themes and snippets reloaded.');
			}));
	}

	/** The title bar: a setting of this computer, kept in the app's own settings (the window is made before any trove opens). */
	private windowSettings(el: HTMLElement): void {
		const { app } = this;
		new Setting(el).setName('Window').setHeading();
		const frame = new Setting(el).setName('Title bar')
			.setDesc('Hidden: the window buttons sit in Ragstone\'s top bar, which moves the window. System: the title bar your system draws. For every trove on this computer; applies when Ragstone restarts.');
		frame.settingEl.addClass('mod-title-bar');
		void app.host.app.getConfig().then((saved) => {
			const chosen = saved.windowFrame === 'native' ? 'native' : 'hidden';
			frame.addDropdown((d) => d.addOptions({ hidden: 'Hidden', native: 'System' }).setValue(chosen)
				.onChange((v) => { void app.host.app.setConfig({ windowFrame: v }).catch(notChanged).then(() => this.display()); }));
			// What the window has now differs from what is chosen: it applies on restart.
			if ((chosen !== 'native') !== !!app.host.app.frameless && !app.host.app.isSmoke && app.host.app.relaunch) {
				frame.addButton((b) => b.setButtonText('Restart').setTooltip('Restart Ragstone to apply').onClick(() => { void app.host.app.relaunch?.(); }));
			}
		});
	}

	/** Top tray or collapsible sidebar, plus peek/pinned (a phone's Jetty is always a sheet from the bottom). */
	private jettySettings(el: HTMLElement): void {
		const c = this.app.config;
		new Setting(el).setName('Jetty').setHeading();
		new Setting(el).setName('Position')
			.setDesc('Top tray (default) or a collapsible sidebar on the left or right. Drag any Jetty plank tab to a window edge to pin that plank as its own sidebar.')
			.addDropdown((d) => d.addOption('top', 'Top tray').addOption('left', 'Left sidebar').addOption('right', 'Right sidebar')
				.setValue(c.jettyDock === 'left' || c.jettyDock === 'right' ? c.jettyDock : 'top')
				.onChange((v) => { void this.app.setConfig('jettyDock', v as 'top' | 'left' | 'right'); }));
		new Setting(el).setName('Width')
			.setDesc('When docked at the top — Readable: as wide as a line of a note, centred. Window: edge to edge.')
			.addDropdown((d) => d.addOption('readable', 'Readable').addOption('window', 'Window').setValue(c.jettyWidth === 'window' ? 'window' : 'readable').onChange((v) => { void this.app.setConfig('jettyWidth', v as 'readable' | 'window'); }));
		new Setting(el).setName('Vertical plank tabs')
			.setDesc('The plank tabs down the Jetty\'s left side, laid side by side like the planks of a jetty. Off: along its top. In a sidebar they show their icons alone.')
			.addToggle((t) => t.setValue(c.jettyVerticalTabs !== false).onChange((v) => { void this.app.setConfig('jettyVerticalTabs', v); }));
		plankSetting(this.app, el, 'core:outline', 'Outline plank',
			'A plank with the headings of the note you are in, to go to one or move its section. For this trove. Arrange planks shows, hides and reorders the others.');
		new Setting(el).setName('Change settings from search')
			.setDesc('A setting found in the Jetty\'s search shows what it is set to. Enter switches it or shows its choices, and ← and → move a slider. Off: Enter opens its page here.')
			.addToggle((t) => t.setValue(c.jettyChangesSettings !== false).onChange((v) => { void this.app.setConfig('jettyChangesSettings', v); }));
		new Setting(el).setName('Mode')
			.setDesc(`When docked at the top — Peek: over the note, closing when you are done. Pinned: docked above the note. ${keyText(this.app, 'app:jetty-toggle-mode') || 'A hotkey'} switches.`)
			.addDropdown((d) => d.addOption('peek', 'Peek').addOption('pinned', 'Pinned').setValue(c.jettyMode === 'pinned' ? 'pinned' : 'peek').onChange((v) => { void this.app.setConfig('jettyMode', v as 'peek' | 'pinned'); }));
	}
}

/** A hotkey from a key press: Mod is Ctrl (Cmd on macOS). */
function hotkeyFromEvent(e: KeyboardEvent): Hotkey | null {
	if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock'].includes(e.key)) return null;
	const modifiers: Modifier[] = [];
	if (Platform.isMacOS ? e.metaKey : e.ctrlKey) modifiers.push('Mod');
	if (Platform.isMacOS ? e.ctrlKey : e.metaKey) modifiers.push(Platform.isMacOS ? 'Ctrl' : 'Meta');
	if (e.altKey) modifiers.push('Alt');
	if (e.shiftKey) modifiers.push('Shift');
	const pressed = physicalKey(e);
	const key = pressed.length === 1 ? pressed.toLowerCase() : pressed;
	// Plain typing keys need a modifier; function keys and the like may stand alone (the rule hotkeys are read back by).
	const h = { modifiers, key };
	return isRecordableHotkey(h) ? h : null;
}

/** Turn `btn` into "Press keys…" until a hotkey is pressed (`done` gets it) or Esc or a click away cancels. */
function recordHotkey(btn: HTMLElement, done: (h: Hotkey) => unknown, cancelled: () => void): void {
	btn.addClass('is-recording-hotkey');
	btn.empty();
	btn.setText('Press keys…');
	btn.setAttr('tabindex', '0');
	btn.focus();
	const stop = () => { btn.removeEventListener('keydown', onKey, true); btn.removeEventListener('blur', cancel); };
	const cancel = () => { stop(); cancelled(); };
	const onKey = (e: KeyboardEvent) => {
		e.preventDefault();
		e.stopPropagation();
		if (e.key === 'Escape') { cancel(); return; }
		const h = hotkeyFromEvent(e);
		if (!h) return;
		stop();
		void done(h);
	};
	btn.addEventListener('keydown', onKey, true);
	btn.addEventListener('blur', cancel);
}

/**
 * Why `h` cannot be the Jetty key, or null. It is the way into everything, so it must not type text
 * (it needs Ctrl, ⌘ or Alt, or a function key) and must not be one the system keeps for itself.
 */
export function jettyKeyProblem(app: App, h: Hotkey): string | null {
	const typing = !h.modifiers.some((m) => m === 'Mod' || m === 'Ctrl' || m === 'Meta' || m === 'Alt') && !/^F\d{1,2}$/.test(h.key);
	if (typing) return `${formatHotkey(h)} types text: hold ${Platform.isMacOS ? '⌘, ⌃ or ⌥' : 'Ctrl or Alt'} with it, or use a function key.`;
	const sys = app.commands.reservedFor(h);
	if (sys) return `${formatHotkey(h)} is the system's “${sys}”.`;
	return null;
}

/** A setting for every trove was refused: the person said no when asked (a trove that may run its own plugins). */
function notChanged(e: unknown): void {
	console.error('A setting for every trove was not changed', e);
	new Notice('Not changed. This setting is shared by all your troves.');
}

/** Change the Jetty key for every trove. A trove's own choice for it (in the list below) is dropped. */
export async function setJettyKey(app: App, h: Hotkey | null): Promise<void> {
	if (app.commands.isCustomised('app:jetty')) await app.commands.setHotkeys('app:jetty', null);
	await app.commands.setAppHotkeys('app:jetty', h ? [h] : null);
}

class HotkeysTab extends SettingTab {
	override id = 'hotkeys';
	override name = 'Hotkeys';
	private filter = '';
	/** Not on a phone: hotkeys are for a keyboard (an iPad's has the page). */
	override shown(): boolean { return !isCompact(); }

	display(): void {
		const el = this.containerEl;
		el.empty();
		new Setting(el).setName('Hotkeys').setHeading();
		this.renderJettyKey(el.createDiv());
		new Setting(el).setName('Find a command').setDesc('Click + and press the keys to add a hotkey; × removes one; the arrow goes back to the default. Saved in this trove (.ragstone/hotkeys.json).')
			.addSearch((s) => {
				s.setPlaceholder('Filter commands…').setValue(this.filter).onChange((v) => { this.filter = v; this.renderList(list); });
				this.app.setting.focusField(s.inputEl);
			});
		const list = el.createDiv({ cls: 'hotkey-list' });
		this.renderList(list);
	}

	/** The Jetty key, first: it is the way into everything, and it is the same in every trove. */
	private renderJettyKey(box: HTMLElement): void {
		box.empty();
		const cmds = this.app.commands;
		const cmd = cmds.findCommand('app:jetty');
		if (!cmd) return;
		const keys = cmds.hotkeysFor(cmd);
		const row = new Setting(box).setName('Jetty key').setClass('mod-hotkeys').setClass('mod-jetty-key');
		const clashes = keys.flatMap((k) => cmds.conflicts(k, cmd.id).map((c) => `${formatHotkey(k)} also runs “${c.name}”`));
		row.setDesc(clashes.length ? clashes.join('; ') : 'Opens and closes the Jetty, in every trove.');
		if (clashes.length) row.descEl.addClass('mod-warning');
		for (const k of keys) row.controlEl.createSpan({ cls: 'hotkey-pill keycap', text: formatHotkey(k) });
		if (keys.length === 0) row.controlEl.createSpan({ cls: 'hotkey-none', text: 'No key' });
		if (cmds.isAppCustomised(cmd.id) || cmds.isCustomised(cmd.id)) {
			row.addExtraButton((b) => b.setIcon('rotate-ccw').setTooltip(`Back to ${formatHotkey(defaultJettyKey(Platform))}`).onClick(async () => {
				await setJettyKey(this.app, null).catch(notChanged);
				this.display();
			}));
		}
		row.addButton((b) => {
			b.setButtonText('Change…');
			b.onClick(() => recordHotkey(b.buttonEl, async (h) => {
				const problem = jettyKeyProblem(this.app, h);
				if (problem) new Notice(problem);
				else await setJettyKey(this.app, h).catch(notChanged);
				this.display();
			}, () => this.display()));
		});
	}

	private renderList(list: HTMLElement): void {
		list.empty();
		const cmds = this.app.commands;
		const words = this.filter.toLowerCase().split(/\s+/).filter(Boolean);
		const all = cmds.listCommands().filter((c) => {
			if (c.id === 'app:jetty') return false;
			const hay = [c.name, c.section ?? '', ...(c.aliases ?? []), ...(c.keywords ?? [])].join(' ').toLowerCase();
			return words.every((w) => hay.includes(w));
		}).sort((a, b) => a.name.localeCompare(b.name));
		if (all.length === 0) list.createDiv({ cls: 'setting-note', text: 'No commands match.' });
		for (const cmd of all) {
			const row = new Setting(list).setName(commandLabel(cmd)).setClass('mod-hotkeys');
			if (cmd.section) row.nameEl.createSpan({ cls: 'hotkey-section', text: cmd.section });
			const keys = cmds.hotkeysFor(cmd);
			const clashes = keys.flatMap((k) => {
				const sys = cmds.reservedFor(k);
				return [...cmds.conflicts(k, cmd.id).map((c) => `${formatHotkey(k)} also runs “${c.name}”`), ...(sys ? [`${formatHotkey(k)} is the system's “${sys}”`] : [])];
			});
			if (clashes.length) row.setDesc(clashes.join('; ')).descEl.addClass('mod-warning');
			for (const [i, k] of keys.entries()) {
				const pill = row.controlEl.createSpan({ cls: 'hotkey-pill keycap', text: formatHotkey(k) });
				const x = pill.createSpan({ cls: 'hotkey-pill-remove', attr: { 'aria-label': 'Remove', role: 'button', tabindex: '0' } });
				setIcon(x, 'x');
				const remove = async () => { await cmds.setHotkeys(cmd.id, keys.filter((_, j) => j !== i)); this.renderList(list); };
				x.addEventListener('click', () => { void remove(); });
				x.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void remove(); } });
			}
			if (cmds.isCustomised(cmd.id)) {
				row.addExtraButton((b) => b.setIcon('rotate-ccw').setTooltip('Back to the default').onClick(async () => { await cmds.setHotkeys(cmd.id, null); this.renderList(list); }));
			}
			row.addExtraButton((b) => {
				b.setIcon('plus').setTooltip('Add a hotkey');
				const btn = b.extraSettingsEl;
				b.onClick(() => recordHotkey(btn, async (h) => {
					const label = formatHotkey(h);
					if (!keys.some((k) => formatHotkey(k) === label)) await cmds.setHotkeys(cmd.id, [...keys, h]);
					this.renderList(list);
				}, () => this.renderList(list)));
			});
		}
	}
}

class PluginsTab extends SettingTab {
	override id = 'plugins';
	override name = 'Plugins';
	display(): void {
		const el = this.containerEl;
		el.empty();
		new Setting(el).setName('Plugins').setHeading();
		el.createEl('p', {
			cls: 'setting-item-description',
			text: 'A new Generic trove starts with every built-in plugin on but the citation ones, AGLC4 and Bluebook; other troves with Database alone. Turn on what you use. They run inside Ragstone with the same offline protections as the app.',
		});
		const pm = this.app.plugins;
		const mode = new Setting(el).setName('Restricted mode');
		if (this.app.host.plugins.setRestricted) {
			mode.setDesc(`Only Ragstone's built-in plugins run. Turn this off to add others, kept in this trove's ${this.app.vault.configDir}/plugins/ folder: Ragstone asks before it runs each one, and again if one changes. This is for this trove, on this device; turning it back on reloads the window and forgets what you approved here.`)
				.addToggle((t) => t.setValue(pm.restricted).onChange(async (on) => {
					await pm.setRestricted(on);
					this.display();
				}));
		} else {
			mode.setDesc('On iPhone and iPad, only Ragstone\'s built-in plugins run.');
		}
		const ids = Object.keys(pm.manifests).sort((a, b) => pm.manifests[a]!.name.localeCompare(pm.manifests[b]!.name));
		if (ids.length === 0) el.createEl('p', { text: 'No plugins found.' });
		for (const id of ids) {
			const m = pm.manifests[id]!;
			const s = new Setting(el).setName(`${m.name}`)
				.setDesc(`${m.version}${m.author ? ` · by ${m.author}` : ''} · ${pm.source(id) === 'builtin' ? 'built in' : 'in this trove'}${m.description ? `\n${m.description}` : ''}`);
			s.descEl.addClass('mod-pre-wrap');
			const approval = pm.approval(id);
			if (approval === 'changed') s.descEl.createDiv({ cls: 'mod-warning', text: pm.enabledPlugins.has(id) ? 'Its files have changed since you approved it: Ragstone asks again the next time the trove opens.' : 'Its files have changed since you approved it: turn it on to approve it again.' });
			else if (approval === 'new' && pm.waiting.includes(id)) s.descEl.createDiv({ cls: 'mod-warning', text: 'Set to run in this trove, but not approved on this device: turn it on to approve it.' });
			const err = pm.loadError(id);
			if (err) s.descEl.createDiv({ cls: 'mod-warning', text: `Failed to load: ${err}` });
			if (pm.enabledPlugins.has(id) && this.app.setting.pluginTabs.some((t) => t.id === id)) {
				s.addExtraButton((b) => b.setIcon('settings').setTooltip('Options').onClick(() => this.app.setting.openTabById(id)));
			}
			s.addToggle((t) => t.setValue(pm.enabledPlugins.has(id)).onChange(async (on) => {
				if (on) await pm.enablePluginAndSave(id);
				else await pm.disablePluginAndSave(id);
				this.display();
			}));
		}
		if (!pm.restricted) new Setting(el).setName('Plugins folder').setDesc(`To add a plugin, put its folder (manifest.json, main.js, styles.css) in ${this.app.vault.configDir}/plugins/ in this trove, then reload the list.`)
			.addButton((b) => b.setButtonText('Reload list').onClick(async () => { await pm.loadManifests(); this.display(); }));
	}
}

class AboutTab extends SettingTab {
	override id = 'about';
	override name = 'About';
	display(): void {
		const el = this.containerEl;
		new Setting(el).setName('Ragstone').setHeading();
		// Test runs show the version alone, so their screens don't depend on the date.
		const { isSmoke, isShots } = this.app.host.app;
		const old = isSmoke || isShots ? null : oldVersionNote(this.app);
		new Setting(el).setName('Version').setDesc(old ?? this.app.host.appVersion)
			.addButton((b) => b.setButtonText("What's new").onClick(() => new WhatsNewModal(this.app).open()));
		new Setting(el).setName('Trove').setDesc(this.app.host.vault?.path ?? '');
		new Setting(el).setName('Offline').setDesc('Ragstone makes no network requests. Every request from the app or a plugin is blocked by the app itself, and there are no updates, accounts, telemetry or crash reports.');
		new Setting(el).setName('Privacy policy').setDesc('Ragstone collects no data.')
			.addButton((b) => b.setButtonText('Read it').onClick(() => new PrivacyPolicyModal(this.app).open()));
		if (this.app.host.store) new Setting(el).setName('Upgrading').setDesc(`The ${this.app.host.store} brings new versions. Your notes stay in your troves and your settings are kept.`);
		else if (!Platform.isMobileApp) new Setting(el).setName('Upgrading').setDesc('To upgrade, download the new version and replace this one (on a Mac, drag it into Applications and choose Replace). Your notes stay in your troves and your settings are kept. The first time the new version opens, it keeps a copy of your settings from before and shows what changed.');
		if (!Platform.isMobileApp) new Setting(el).setName('Developer tools').setDesc('F12 or Ctrl+Shift+I opens the developer tools, for plugin authors.');
		new Setting(el).setName('Licences').setDesc('Ragstone is MIT-licensed. It includes libraries, icons and spelling dictionaries under their own licences.')
			.addButton((b) => b.setButtonText('Show licences').onClick(() => { void showNotices(this.app); }));
	}
}

/** The third-party licence notices shipped with the app. */
async function showNotices(app: App): Promise<void> {
	const text = await app.host.app.notices();
	const modal = new Modal(app);
	modal.setTitle('Licences');
	modal.modalEl.addClass('mod-notices');
	modal.contentEl.createEl('pre', { cls: 'notices-text', text: text || 'The licence notices were not found in this build.' });
	modal.open();
}

// -------------------------------------------------------------------------------------------------
// Word count in the status bar

/** The modeline badge: the active pane's mode, as Doom's modeline shows the major mode. */
function modeBadge(app: App) {
	const el = createDiv({ cls: 'status-bar-badge' });
	app.statusBarEl.prepend(el);
	const update = () => {
		const view = app.workspace.activeLeaf?.view;
		let mode = 'ragstone';
		if (view instanceof MarkdownView) mode = view.getMode() === 'preview' ? 'read' : view.vimMode ?? 'edit';
		else if (view && view.getViewType() !== 'empty') mode = view.getViewType().replace(/-view$/, '').split('-').pop() ?? 'ragstone';
		el.setText(mode);
		el.setAttribute('aria-label', `Mode: ${mode}`);
	};
	app.workspace.on('active-leaf-change', update);
	app.workspace.on('layout-change', update);
	app.workspace.on('vim-mode-change', update);
	update();
}

function wordCount(app: App) {
	const el = app.statusBarEl.createDiv({ cls: 'status-bar-item mod-word-count' });
	const update = () => {
		const view = app.workspace.getActiveViewOfType(MarkdownView);
		if (!view) { el.setText(''); el.removeClass('is-warn', 'is-over'); return; }
		const sel = view.editor.getSelection();
		// What plugins leave out (registerWordCountFilter: AGLC4's footnotes, if that setting is off) counts in neither.
		const text = countableText(sel || view.editor.getValue().replace(/^---\n[\s\S]*?\n---\n/, ''), view.file);
		const words = countWords(text);
		const fm = !sel && view.file ? app.metadataCache.getFileCache(view.file)?.frontmatter as Record<string, unknown> | undefined : undefined;
		const rawTarget = fm?.words ?? fm?.['word-limit'] ?? fm?.wordLimit;
		const target = typeof rawTarget === 'number' && Number.isFinite(rawTarget) && rawTarget > 0 ? Math.round(rawTarget) : null;
		el.toggleClass('is-warn', target !== null && words >= target * 0.9 && words <= target);
		el.toggleClass('is-over', target !== null && words > target);
		if (target !== null) {
			el.setText(`${words.toLocaleString()} / ${target.toLocaleString()} words · ${text.length.toLocaleString()} characters`);
		} else {
			el.setText(`${sel ? 'Selected: ' : ''}${words.toLocaleString()} ${words === 1 ? 'word' : 'words'} · ${text.length.toLocaleString()} characters`);
		}
	};
	let timer = 0;
	const soon = () => { window.clearTimeout(timer); timer = window.setTimeout(update, 200); };
	app.workspace.on('active-leaf-change', soon);
	app.workspace.on('editor-change', soon);
	app.workspace.on('word-count-change', soon);
	document.addEventListener('selectionchange', soon);
}

// -------------------------------------------------------------------------------------------------

function wrapSelection(app: App, before: string, after = before) {
	if (wrapActiveTableCell(before, after)) return;
	const view = app.workspace.getActiveViewOfType(MarkdownView);
	if (!view) return;
	const cm = view.editor.cm;
	cm.dispatch(cm.state.changeByRange((range) => {
		const text = cm.state.sliceDoc(range.from, range.to);
		const wrapped = text.startsWith(before) && text.endsWith(after) && text.length >= before.length + after.length;
		if (wrapped) {
			const inner = text.slice(before.length, text.length - after.length);
			return { changes: { from: range.from, to: range.to, insert: inner }, range: EditorSelection.range(range.from, range.from + inner.length) };
		}
		return {
			changes: [{ from: range.from, insert: before }, { from: range.to, insert: after }],
			range: EditorSelection.range(range.from + before.length, range.to + before.length),
		};
	}));
	cm.focus();
}

export function registerCore(app: App): { reveal(): void } {
	const { workspace, vault } = app;
	app.editorSuggests.push(new LinkSuggest(app), new SlashSuggest(app, () => [...SLASH_ITEMS, ...templateSlashItems(app)]));
	for (const tab of [new EditorTab(app), new FilesTab(app), new AppearanceTab(app), new HotkeysTab(app), new PluginsTab(app), new AboutTab(app)]) app.setting.addCoreTab(tab);
	// Vim's ex commands act on the app: save, close the tab.
	const vimView = () => workspace.getActiveViewOfType(MarkdownView);
	Vim.defineEx('write', 'w', () => { void vimView()?.save(); });
	Vim.defineEx('quit', 'q', () => { workspace.activeLeaf?.detach(); });
	Vim.defineEx('wq', 'wq', () => { const v = vimView(); void v?.save().then(() => v.leaf.detach()); });
	Vim.defineEx('xit', 'x', () => { const v = vimView(); void v?.save().then(() => v.leaf.detach()); });
	modeBadge(app);
	wordCount(app);
	// Ragstone's own tooltips, in place of the system's, for icon buttons and anything with a title.
	installTooltips();
	// And its own drop-down lists, in place of the system's (macOS's grey one).
	themedSelects();

	const add = (c: Command) => app.commands.addCommand(c);
	const activeMarkdown = () => workspace.getActiveViewOfType(MarkdownView);

	add({ id: 'app:open-settings', name: 'Open settings', icon: 'settings', section: 'App', aliases: ['Preferences', 'Options'], hotkeys: [{ modifiers: ['Mod'], key: ',' }], callback: () => app.setting.open() });
	add({ id: 'app:open-trove', name: 'Open folder as trove…', icon: 'folder-open', section: 'Trove', aliases: ['Open another trove', 'Open vault'], callback: () => { void app.host.app.chooseVault(false); } });
	add({ id: 'app:change-jetty-key', name: 'Change Jetty key', icon: 'keyboard', section: 'Jetty', aliases: ['Jetty hotkey', 'Jetty shortcut'], callback: () => app.setting.openTabById('hotkeys') });
	/** Every note in a folder and the folders inside it. */
	const notesIn = (folder: TFolder): TFile[] => {
		const out: TFile[] = [];
		const visit = (x: TFolder) => { for (const c of x.children) { if (c instanceof TFolder) visit(c); else if (c instanceof TFile && c.extension === 'md') out.push(c); } };
		visit(folder);
		return out;
	};
	/** The file a command acts on: the one a menu passed, or the open note. */
	const fileArg = (ctx: CommandContext): TAbstractFile | null => (ctx.args.file instanceof TAbstractFile ? ctx.args.file : ctx.file);
	const leafArg = (ctx: CommandContext): WorkspaceLeaf | null => (ctx.args.leaf instanceof WorkspaceLeaf ? ctx.args.leaf : workspace.activeLeaf);
	const report = (e: unknown) => new Notice(e instanceof Error ? e.message : String(e));
	add({
		id: 'app:new-note', name: 'New note', icon: 'square-pen', section: 'Notes', aliases: ['New note', 'New file'],
		hotkeys: [{ modifiers: ['Mod'], key: 'n' }],
		// The name first, and where (the open note's folder unless a folder was given): no "Untitled" to rename.
		run: (ctx) => {
			const folder = ctx.args.folder instanceof TFolder ? ctx.args.folder : app.fileManager.getNewFileParent(workspace.getActiveFile()?.path ?? '');
			if (typeof ctx.args.name === 'string') return createNote(app, folder, ctx.args.name);
			// Plain ⌘N: what has the keyboard may make the note its own way (a database adds one to itself), by
			// cancelling a "ragstone-new-note" event sent from it.
			const at = document.activeElement;
			if (!(ctx.args.folder instanceof TFolder) && !ctx.args.note && at && at !== document.body
				&& !at.dispatchEvent(new CustomEvent('ragstone-new-note', { bubbles: true, cancelable: true }))) return undefined;
			// For a plugin's "new note" (a database's New): properties to start with, a title, and whether to open it.
			const opts = (ctx.args.note && typeof ctx.args.note === 'object' ? ctx.args.note : undefined) as NewNoteOptions | undefined;
			new NewNoteModal(app, folder, notePlaces(app, String(app.config.archiveFolder || 'Archive')), opts).open();
			return undefined;
		},
	});
	add({
		id: 'app:new-folder', name: 'New folder', icon: 'folder-plus', section: 'Notes', aliases: ['New folder'],
		run: (ctx) => {
			const parent = ctx.args.folder instanceof TFolder ? ctx.args.folder : vault.getRoot();
			new NameModal(app, 'New folder', 'New folder', 'Create', (name) => {
				if (!name) return;
				const path = parent.isRoot() ? name : `${parent.path}/${name}`;
				vault.createFolder(path).catch(report);
			}).open();
		},
	});
	add({
		id: 'app:new-tab', name: 'New tab', section: 'Layout', hotkeys: [{ modifiers: ['Mod'], key: 't' }],
		callback: () => { const leaf = workspace.getLeaf('tab'); workspace.setActiveLeaf(leaf, { focus: true }); },
	});
	add({
		id: 'app:close-tab', name: 'Close tab', section: 'Layout', aliases: ['Close pane'], hotkeys: [{ modifiers: ['Mod'], key: 'w' }],
		when: (ctx) => !!leafArg(ctx),
		run: (ctx) => leafArg(ctx)?.detach(),
	});
	const cycleTab = (step: number) => (checking: boolean) => {
		const tabs = workspace.activeLeaf?.parent;
		if (!tabs || tabs.children.length < 2) return false;
		if (!checking) {
			const next = tabs.children[(tabs.currentTab + step + tabs.children.length) % tabs.children.length]!;
			workspace.setActiveLeaf(next, { focus: true });
		}
		return true;
	};
	add({ id: 'app:next-tab', name: 'Next tab', section: 'Layout', hotkeys: [{ modifiers: ['Ctrl'], key: 'Tab' }], checkCallback: cycleTab(1) });
	add({ id: 'app:previous-tab', name: 'Previous tab', section: 'Layout', hotkeys: [{ modifiers: ['Ctrl', 'Shift'], key: 'Tab' }], checkCallback: cycleTab(-1) });
	const split = (direction: 'vertical' | 'horizontal', before = false) => ({
		when: (ctx: CommandContext) => !!leafArg(ctx),
		run: (ctx: CommandContext) => { void workspace.duplicateLeaf(leafArg(ctx)!, direction, before); },
	});
	add({ id: 'app:split-right', name: 'Split right', icon: 'separator-vertical', section: 'Layout', ...split('vertical') });
	add({ id: 'app:split-down', name: 'Split down', icon: 'separator-horizontal', section: 'Layout', ...split('horizontal') });
	add({ id: 'app:split-left', name: 'Split left', icon: 'separator-vertical', section: 'Layout', ...split('vertical', true) });
	add({ id: 'app:split-up', name: 'Split up', icon: 'separator-horizontal', section: 'Layout', aliases: ['Split above'], ...split('horizontal', true) });
	add({
		id: 'app:find-in-note', name: 'Find in note', icon: 'search', section: 'Search', aliases: ['Search this note', 'Find in page'], hotkeys: [{ modifiers: ['Mod'], key: 'f' }],
		// With Vim keys on, Ctrl+F is a page down (⌘F on a Mac is free).
		when: () => !app.jettyOpen && !!app.workspace.getActiveViewOfType(MarkdownView) && (Platform.isMacOS || app.config.vimMode !== true),
		// Pressed again in the field: the bar that replaces as well.
		run: () => { const v = app.workspace.getActiveViewOfType(MarkdownView); if (!v) return; if (v.find.focused && v.getMode() === 'source') v.find.replace(); else v.find.focus(); },
	});
	add({
		id: 'app:replace-in-note', name: 'Find and replace in note', icon: 'replace', section: 'Search', aliases: ['Replace'],
		when: () => app.workspace.getActiveViewOfType(MarkdownView)?.getMode() === 'source',
		run: () => app.workspace.getActiveViewOfType(MarkdownView)?.find.replace(),
	});
	add({
		id: 'app:toggle-reading', name: 'Toggle reading view', icon: 'book-open', section: 'View', hotkeys: [{ modifiers: ['Mod'], key: 'e' }],
		checkCallback: (checking) => { const v = activeMarkdown(); if (!v) return false; if (!checking) void v.toggleMode(); return true; },
	});
	add({
		id: 'app:toggle-live-preview', name: 'Toggle source mode', icon: 'eye', section: 'View',
		callback: () => {
			const on = !app.config.livePreview;
			void app.setConfig('livePreview', on);
			new Notice(on ? 'Live preview: Markdown is shown formatted.' : 'Source mode: Markdown is shown as written.');
		},
	});
	add({
		id: 'app:save', name: 'Save', section: 'Notes', hotkeys: [{ modifiers: ['Mod'], key: 's' }],
		checkCallback: (checking) => { const v = activeMarkdown(); if (!v) return false; if (!checking) void v.save(); return true; },
	});
	add({
		id: 'app:rename-file', name: 'Rename file', icon: 'pencil', section: 'Notes', hotkeys: [{ modifiers: [], key: 'F2' }],
		when: (ctx) => { const f = fileArg(ctx); return !!f && !(f instanceof TFolder && f.isRoot()); },
		run: (ctx) => promptRename(app, fileArg(ctx)!),
	});
	add({
		id: 'app:delete-file', name: 'Delete file', icon: 'trash-2', section: 'Notes', aliases: ['Remove', 'Trash'], confirmAction: 'Move to trash', danger: true,
		when: (ctx) => { const f = fileArg(ctx); return !!f && !(f instanceof TFolder && f.isRoot()); },
		confirm: (ctx) => {
			const f = fileArg(ctx);
			if (f instanceof TFolder) {
				const n = notesIn(f).length;
				return `Move the folder “${f.name}”${n ? ` and the ${n} note${n === 1 ? '' : 's'} in it` : ''} to the system trash?`;
			}
			return `Move “${f instanceof TFile && f.extension === 'md' ? f.basename : f?.name}” to the system trash?`;
		},
		run: async (ctx) => {
			const f = fileArg(ctx)!;
			// Locked notes are only deleted with the trove unlocked.
			if ((f instanceof TFile ? [f] : f instanceof TFolder ? notesIn(f) : []).some((x) => app.isLocked(x)) && !(await app.lock.requestUnlock())) return;
			await vault.trash(f, true).catch(report);
		},
	});
	add({
		id: 'app:move-file', name: 'Move to folder…', icon: 'folder-input', section: 'Notes',
		when: (ctx) => { const f = fileArg(ctx); return !!f && !(f instanceof TFolder && f.isRoot()); },
		run: (ctx) => {
			const f = fileArg(ctx)!;
			new FolderPicker(app, (folder) => {
				const to = folder.isRoot() ? f.name : `${folder.path}/${f.name}`;
				app.fileManager.renameFile(f, to).catch(report);
			}).open();
		},
	});
	add({
		id: 'app:copy-file', name: 'Make a copy', icon: 'copy', section: 'Notes', aliases: ['Duplicate'],
		when: (ctx) => fileArg(ctx) instanceof TFile,
		run: (ctx) => {
			const f = fileArg(ctx) as TFile;
			void vault.copy(f, freePath(app, f.parent ?? vault.getRoot(), f.basename, f.extension ? `.${f.extension}` : '')).catch(report);
		},
	});
	add({
		id: 'app:open-in-new-tab', name: 'Open in new tab', icon: 'file-plus', section: 'Layout',
		when: (ctx) => ctx.args.file instanceof TFile,
		run: (ctx) => workspace.getLeaf('tab').openFile(ctx.args.file as TFile),
	});
	add({
		id: 'app:open-to-right', name: 'Open to the right', icon: 'separator-vertical', section: 'Layout',
		when: (ctx) => ctx.args.file instanceof TFile,
		run: (ctx) => workspace.getLeaf('split').openFile(ctx.args.file as TFile),
	});
	add({
		id: 'app:show-in-folder', name: 'Show in file manager', icon: 'folder-open', section: 'Notes',
		when: (ctx) => !!fileArg(ctx),
		run: (ctx) => { const f = fileArg(ctx)!; void app.host.app.showItemInFolder(f instanceof TFolder && f.isRoot() ? '' : f.path); },
	});
	add({
		id: 'app:share-file', name: 'Share…', icon: 'share', section: 'Notes',
		when: (ctx) => canShare(app) && ctx.args.file instanceof TFile,
		run: (ctx) => { void shareFile(app, (ctx.args.file as TFile).path); },
	});
	// Share… in every file menu (tabs, the Jetty's rows, a view's More options), where the system can share.
	workspace.on('file-menu', (menu: Menu, file: TAbstractFile) => {
		if (!canShare(app) || !(file instanceof TFile)) return;
		menu.addItem((i) => i.setTitle('Share…').setIcon('share').setStay().onClick(() => { void shareFile(app, file.path); }));
	});
	const editorCmd = (id: string, name: string, key: string, before: string, after = before) => add({
		id, name, section: 'Edit', context: 'editor', hotkeys: [{ modifiers: ['Mod'], key }], editorCallback: () => wrapSelection(app, before, after),
	});
	editorCmd('editor:toggle-bold', 'Bold', 'b', '**');
	editorCmd('editor:toggle-italics', 'Italics', 'i', '*');
	editorCmd('editor:insert-wikilink', 'Insert link', 'k', '[[', ']]');
	// The keyboard toolbar's buttons (keyboard-toolbar.ts), and the Jetty's commands anywhere: no keys of their own.
	const eachLine = (cm: EditorView, change: (line: string) => string) => {
		const lines = new Set<number>();
		for (const r of cm.state.selection.ranges) {
			for (let n = cm.state.doc.lineAt(r.from).number; n <= cm.state.doc.lineAt(r.to).number; n++) lines.add(n);
		}
		const edits = new Map([...lines].map((n) => { const l = cm.state.doc.line(n); return [n, { line: l, text: change(l.text) }] as const; }));
		const changes = cm.state.changes([...edits.values()].map(({ line, text }) => ({ from: line.from, to: line.to, insert: text })));
		// Each cursor keeps its place in its line's text, after the new marker (caretAfterEdit), not before it.
		const place = (pos: number) => {
			const e = edits.get(cm.state.doc.lineAt(pos).number);
			if (!e) return changes.mapPos(pos);
			return changes.mapPos(e.line.from, -1) + caretAfterEdit(e.line.text, e.text, pos - e.line.from);
		};
		const selection = EditorSelection.create(cm.state.selection.ranges.map((r) => EditorSelection.range(place(r.anchor), place(r.head))), cm.state.selection.mainIndex);
		cm.dispatch({ changes, selection, userEvent: 'input' });
	};
	const onLines = (id: string, name: string, icon: string, change: (line: string) => string, aliases: string[] = [], hotkeys?: Hotkey[]) => add({
		id, name, icon, section: 'Edit', context: hotkeys ? 'editor' : undefined, hotkeys, aliases, editorCallback: (editor: { cm: EditorView }) => eachLine(editor.cm, change),
	});
	onLines('editor:toggle-task', 'Make or tick task', 'check-square', toggleTask, ['Toggle checkbox', 'Checklist', 'To do'], [{ modifiers: ['Mod'], key: 'Enter' }]);
	onLines('editor:cycle-heading', 'Cycle heading level', 'heading', cycleHeading, ['Toggle heading', 'Title']);
	for (let level = 1; level <= 6; level++) {
		const hashes = '#'.repeat(level);
		onLines(`editor:heading-${level}`, `Heading ${level}`, 'heading', (line) => {
			const stripped = line.replace(/^#{1,6}\s+/, '');
			return line.startsWith(`${hashes} `) ? stripped : `${hashes} ${stripped}`;
		}, [`H${level}`], [defaultHeadingKey(Platform, level)]);
	}
	add({ id: 'editor:indent', name: 'Indent', icon: 'list-indent-increase', section: 'Edit', aliases: ['Indent list', 'Nest'], editorCallback: (editor: { cm: EditorView }) => { indentMore(editor.cm); } });
	add({ id: 'editor:outdent', name: 'Outdent', icon: 'list-indent-decrease', section: 'Edit', aliases: ['Unindent', 'Unindent list'], editorCallback: (editor: { cm: EditorView }) => { indentLess(editor.cm); } });
	add({ id: 'editor:undo', name: 'Undo', icon: 'undo-2', section: 'Edit', editorCallback: (editor: { cm: EditorView }) => { undo(editor.cm); } });
	add({ id: 'editor:redo', name: 'Redo', icon: 'redo-2', section: 'Edit', editorCallback: (editor: { cm: EditorView }) => { redo(editor.cm); } });
	add({
		id: 'editor:slash-menu', name: 'Open slash menu', icon: 'list', section: 'Edit', aliases: ['Insert', '/'],
		// A "/" where the cursor is (after a space if a word comes before it): the slash menu opens on it.
		editorCallback: (editor: { cm: EditorView }) => {
			const cm = editor.cm;
			const { from, to } = cm.state.selection.main;
			const before = from > 0 ? cm.state.sliceDoc(from - 1, from) : '';
			const insert = before && !/\s/.test(before) ? ' /' : '/';
			cm.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent: 'input.type' });
		},
	});
	registerTemplates(app, add);
	registerExportPdf(app, add);
	registerExportNote(app, add);
	add({
		id: 'editor:add-property', name: 'Add property', icon: 'list-plus', section: 'Edit', context: 'editor', aliases: ['Add file property', 'Properties'],
		hotkeys: [{ modifiers: ['Mod'], key: ';' }],
		editorCallback: (editor: { cm: EditorView }) => addProperty(editor.cm),
	});
	// Tables: rows and columns from the keyboard, in a table being edited (Tab and Shift+Tab move between cells).
	const tableCmd = (id: string, name: string, op: TableOp, hotkeys?: Hotkey[]) => add({
		id, name, section: 'Tables', icon: 'table', context: 'editor', hotkeys,
		when: () => { const v = activeMarkdown(); return !!v && v.getMode() === 'source' && !!tableHere(v.editor.cm.state); },
		run: () => { const v = activeMarkdown(); if (v) tableOp(v.editor.cm, op); },
	});
	tableCmd('editor:table-row-below', 'Add row below', 'row-below', [{ modifiers: ['Alt'], key: 'Enter' }]);
	tableCmd('editor:table-row-above', 'Add row above', 'row-above');
	tableCmd('editor:table-duplicate-row', 'Duplicate row', 'duplicate-row');
	tableCmd('editor:table-column-right', 'Add column right', 'column-right', [{ modifiers: ['Alt', 'Shift'], key: 'Enter' }]);
	tableCmd('editor:table-column-left', 'Add column left', 'column-left');
	tableCmd('editor:table-move-row-up', 'Move row up', 'move-row-up');
	tableCmd('editor:table-move-row-down', 'Move row down', 'move-row-down');
	tableCmd('editor:table-move-column-left', 'Move column left', 'move-column-left');
	tableCmd('editor:table-move-column-right', 'Move column right', 'move-column-right');
	tableCmd('editor:table-sort-asc', 'Sort column A→Z', 'sort-asc');
	tableCmd('editor:table-sort-desc', 'Sort column Z→A', 'sort-desc');
	tableCmd('editor:table-delete-row', 'Delete row', 'delete-row');
	tableCmd('editor:table-delete-column', 'Delete column', 'delete-column');
	tableCmd('editor:table-delete', 'Delete table', 'delete-table');
	tableCmd('editor:table-format', 'Align columns', 'format');
	// …and from the right-click menu, in a table.
	workspace.on('editor-menu', (menu: Menu, editor: { cm: EditorView }) => {
		if (!tableHere(editor.cm.state)) return;
		menu.addSeparator();
		for (const [title, op, icon] of [
			['Add a row below', 'row-below', 'arrow-down'], ['Add a row above', 'row-above', 'arrow-up'],
			['Add a column to the right', 'column-right', 'arrow-right'], ['Add a column to the left', 'column-left', 'arrow-left'],
			['Delete this row', 'delete-row', 'trash-2'], ['Delete this column', 'delete-column', 'trash-2'],
			['Delete table', 'delete-table', 'trash-2'],
		] as const) menu.addItem((i) => i.setTitle(title).setIcon(icon).onClick(() => { tableOp(editor.cm, op); }));
	});
	add({ id: 'editor:toggle-highlight', name: 'Highlight', section: 'Edit', context: 'editor', hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'h' }], editorCallback: () => wrapSelection(app, '==') });
	add({ id: 'editor:toggle-code', name: 'Inline code', section: 'Edit', context: 'editor', editorCallback: () => wrapSelection(app, '`') });
	add({ id: 'editor:toggle-strikethrough', name: 'Strikethrough', section: 'Edit', context: 'editor', editorCallback: () => wrapSelection(app, '~~') });

	// The status bar's Jetty button (where the sidebar toggle was).
	const jettyBtn = app.statusBarEl.createDiv({ cls: 'status-bar-item mod-clickable', attr: { 'aria-label': 'Open the Jetty' } });
	setIcon(jettyBtn, 'panel-top');
	jettyBtn.addEventListener('click', () => app.commands.executeCommandById('app:jetty'));

	registerLocking(app);
	followLead(app);
	const hover = new HoverPreview(app, () => app.config.hoverPreview ?? 'mod', () => app.config.hoverDelay ?? HOVER_DELAY);
	hover.install();
	// The keyboard's hover: the link at the cursor, previewed beside it (Escape closes it).
	app.commands.addCommand({
		id: 'editor:preview-link', name: 'Preview the link at the cursor', icon: 'eye', section: 'Edit', context: 'editor', aliases: ['Hover preview', 'Peek at link'],
		editorCheckCallback: (checking: boolean, editor: { cm: EditorView }) => {
			if (checking) return /\[\[|\]\(/.test(editor.cm.state.doc.lineAt(editor.cm.state.selection.main.head).text);
			if (!hover.previewAtCursor(editor.cm)) new Notice('The cursor is not in a link.');
			return true;
		},
	});
	const tiling = registerTiling(app);
	registerMedia(app);
	registerPdf(app);
	registerPdfEmbeds(app);
	registerTroves(app);
	(app as unknown as { tiling: typeof tiling }).tiling = tiling;
	const jetty = registerJetty(app);
	// Last: it narrows the tiling commands registered above while the window is compact.
	registerCompact(app);
	registerKeyboardToolbar(app);
	registerLongPress();
	registerContextKey();
	return {
		reveal: () => { jetty.start(); },
	};
}
