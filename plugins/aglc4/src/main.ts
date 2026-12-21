import { type Editor, MarkdownView, ask, type Menu, Notice, Platform, Plugin, type TAbstractFile, TFile } from '@reedlight/api';
import { analyseDocument } from './aglc/document';
import { footnoteKeys, remapCrossReferences, scanFootnotes, tidyFootnotes, withoutFootnotes } from './footnotes';
import { type AglcHost, buildExtension, refreshEffect } from './editor/extension';
import { guideExtension } from './editor/guide';
import type { ExportOptions } from './export/docx';
import { type ExportFormat, exportFile, exportOptions, exportPath, forPages, writeExport } from './export/export-file';
import { PAGE_PREVIEW_VIEW, PagePreviewView } from './layout/view';
import { importWord } from './import/word';
import { togglePreview } from './layout/preview-pane';
import { assignmentTemplate } from './template';
import { HistoryManager } from './history/manager';
import { ON_PROPERTY, headingsNumbered, noteEnabled, noteSettings } from './scope';
import { EXAMPLE_ESSAY, EXAMPLE_NAME } from './example';
import { CUSTOM_SET_PROPERTY } from './prompts/engine';
import { PromptLibrary } from './prompts/library';
import { HISTORY_VIEW, HistoryView } from './history/view';
import { type Aglc4Settings, Aglc4SettingTab, DEFAULT_SETTINGS } from './settings';
import { IssueModal } from './modals';
import { openHistory, restoreExport, restoreNote } from './history/actions';
import { cmOf, replaceText } from './notes';
import { addStatusBar, report, updatePreviewButton, updateStatusVisibility } from './status-bar';
import { onLeafChange } from './editor/tidy-on-leave';
import { addCommands } from './commands';
import { FootnotePane } from './editor/footnote-pane';

export default class Aglc4Plugin extends Plugin {
	settings: Aglc4Settings = DEFAULT_SETTINGS;
	/** The problems count in the bottom bar (status-bar.ts). */
	statusEl: HTMLElement | null = null;
	/** The note last active, tidied when left (editor/tidy-on-leave.ts). */
	lastFile: TFile | null = null;
	/** Prompt sets defined in notes, by path. */
	readonly prompts = new PromptLibrary(this);
	/** The footnote pane below a note, where its footnotes are written (editor/footnote-pane.ts). */
	readonly pane = new FootnotePane(this);
	readonly history = new HistoryManager(this.app, () => this.settings, (file) => this.settings.historyScope === 'all' || this.enabledFor(file));
	/** True while the status bar shows that the active note is off. */
	statusOff = false;
	/** The bottom bar's Preview button, shown while an AGLC4 note (or its page preview) has the focus. */
	previewBtn: HTMLElement | null = null;

	async onload() {
		await this.loadSettings();
		// Footnotes left out of the status bar's word count, when that setting is off (in notes AGLC4 works in).
		this.registerWordCountFilter((text, file) => this.settings.countFootnotes || !this.enabledFor(file) ? text : withoutFootnotes(text));
		this.history.register(this);
		this.registerView(HISTORY_VIEW, (leaf) => new HistoryView(leaf, {
			history: this.history,
			restore: (file, text, label) => restoreNote(this, file, text, label),
			restoreExport: (path, data, label) => restoreExport(this, path, data, label),
			exportPaths: (file) => (['docx', 'html', 'pdf'] as const).map((f) => this.exportPath(file, f)),
		}));
		this.addRibbonIcon('history', 'Show version history', () => { void openHistory(this); });
		this.addSettingTab(new Aglc4SettingTab(this.app, this));

		const getSettings = () => this.settings;
		const host: AglcHost = {
			get settings() { return getSettings(); },
			forPath: (path) => this.forPath(path),
			report: (analysis, view) => report(this, analysis, view),
			disableRule: (rule) => { void this.disableRule(rule); },
			returnFromFootnote: (view, finished) => this.pane.returnFromFootnote(view, finished),
			vimMode: () => this.pane.vimMode(),
			promptSet: (path) => this.prompts.promptSetFor(path),
			cursorMoved: (view) => this.pane.cursorMoved(view),
			editFootnote: (view, offset) => this.pane.editFootnote(view, offset),
		};
		this.registerEditorExtension([buildExtension(host), guideExtension(host)]);
		// A note's properties decide whether the plugin works in it, and its style.
		this.registerEvent(this.app.metadataCache.on('changed', (file, data, cache) => {
			if (cache.frontmatter?.[CUSTOM_SET_PROPERTY] !== undefined || this.prompts.customSets.has(file.path)) this.prompts.readCustomSet(file, data, cache.frontmatter);
			// Any note open in an editor, not only the active one: a new note's properties can arrive just before it
			// becomes active, and its headings would stay unnumbered until the next edit.
			const open = this.app.workspace.getLeavesOfType('markdown').some((l) => l.view instanceof MarkdownView && l.view.file === file);
			if (!open && file !== this.app.workspace.getActiveFile()) return;
			this.refreshEditors();
			for (const leaf of this.app.workspace.getLeavesOfType(PAGE_PREVIEW_VIEW)) {
				if (leaf.view instanceof PagePreviewView) leaf.view.rerender();
			}
		}));

		addStatusBar(this);

		this.registerView(PAGE_PREVIEW_VIEW, (leaf) => new PagePreviewView(leaf, {
			forPages: (file, markdown) => this.forPages(file, markdown),
			enabled: (file) => this.enabledFor(file),
			open: (file, offset, inNote) => { void this.pane.openAt(file, offset, inNote); },
		}));
		this.addRibbonIcon('files', 'Show or hide AGLC4 page preview', () => { void togglePreview(this); });

		addCommands(this);
		// A template with every property the plugin reads (New note from template…, Insert template…, the / menu).
		this.registerTemplate?.({ id: 'assignment', name: 'AGLC4 assignment', description: 'every AGLC4 property, AGLC4 headings', content: assignmentTemplate() });

		this.registerEvent(this.app.workspace.on('active-leaf-change', () => { void onLeafChange(this); updatePreviewButton(this); updateStatusVisibility(this); }));
		// Turning AGLC4 on or off for a note (its "aglc" property) shows or hides the Preview button.
		this.registerEvent(this.app.metadataCache.on('changed', (file: TFile) => { if (file === this.app.workspace.getActiveFile()) updatePreviewButton(this); }));
		// The footnote pane serves one note: it closes when that note is closed or another opens in its place.
		this.registerEvent(this.app.workspace.on('layout-change', () => { this.pane.checkFootnotePane(); updatePreviewButton(this); }));
		this.registerEvent(this.app.workspace.on('file-open', () => this.pane.checkFootnotePane()));
		this.registerPdfExport((file) => this.enabledFor(file));
		this.registerEvent(this.app.workspace.on('editor-menu', (menu: Menu, _editor: unknown, view: { file?: TFile | null }) => {
			const file = view?.file ?? null;
			if (!this.isMarkdown(file) || !this.enabledFor(file)) return;
			menu.addItem((item) => item.setTitle('Export to PDF with AGLC4 footnotes').setIcon('file-down').onClick(() => { void exportFile(this, file, 'pdf'); }));
		}));
		this.registerEvent(this.app.workspace.on('file-menu', (menu: Menu, file: TAbstractFile) => {
			if (file instanceof TFile && file.extension === 'docx') {
				menu.addItem((item) => item.setTitle('Import as note with AGLC4 footnotes').setIcon('file-input').onClick(() => {
					void this.app.vault.readBinary(file).then((data) => this.importWord(new Uint8Array(data), file.basename, file.parent?.path ?? ''));
				}));
				return;
			}
			if (!this.isMarkdown(file)) return;
			menu.addItem((item) => item.setTitle('Version history').setIcon('history').onClick(() => { void openHistory(this, file); }));
			// The exports are for notes AGLC4 is on for; there its PDF export stands in for Reedlight's own.
			if (!this.enabledFor(file)) return;
			menu.addItem((item) => item.setTitle('Export to Word with AGLC4 footnotes').setIcon('file-output').onClick(() => { void exportFile(this, file, 'docx'); }));
			menu.addItem((item) => item.setTitle('Export to HTML with AGLC4 footnotes').setIcon('file-code').onClick(() => { void exportFile(this, file, 'html'); }));
			menu.addItem((item) => item.setTitle('Export to PDF with AGLC4 footnotes').setIcon('file-down').onClick(() => { void exportFile(this, file, 'pdf'); }));
		}));
		this.registerEvent(this.app.vault.on('delete', (file) => { if (this.prompts.customSets.delete(file.path)) this.refreshEditors(); }));
		this.registerEvent(this.app.vault.on('rename', (file, old) => {
			const set = this.prompts.customSets.get(old);
			if (!set || !(file instanceof TFile)) return;
			this.prompts.customSets.delete(old);
			this.prompts.customSets.set(file.path, { ...set, path: file.path, sources: [file.path], description: `Custom prompt set (${file.path})` });
		}));
		this.app.workspace.onLayoutReady(() => {
			updatePreviewButton(this);
			updateStatusVisibility(this);
			this.lastFile = this.app.workspace.getActiveFile();
			void this.prompts.loadCustomSets();
		});
	}

	isMarkdown(file: TAbstractFile | null): file is TFile {
		return file instanceof TFile && file.extension === 'md';
	}

	activeEditor(): Editor | null {
		return this.app.workspace.getActiveViewOfType(MarkdownView)?.editor ?? null;
	}

	// -----------------------------------------------------------------------------------------------------

	showIssues(editor: Editor) {
		const a = analyseDocument(editor.getValue(), { disabled: new Set(this.settings.disabledRules), showInfo: this.settings.showInfo });
		if (a.issues.length === 0) {
			new Notice(a.notes.length === 0 ? 'This note has no footnotes.' : 'No AGLC4 problems found.');
			return;
		}
		new IssueModal(this.app, editor, a.issues).open();
	}

	/** Insert a footnote at the cursor and go to it; returns the editor it is written in. */
	async insertFootnote(editor: Editor): Promise<Editor | null> {
		const text = editor.getValue();
		let at = editor.posToOffset(editor.getCursor());
		// AGLC4 r 1.1.2: the footnote number follows punctuation.
		while (at > 0 && /[ \t]/.test(text[at - 1]!)) at--;
		while (at < text.length && /[.,;:!?’”'"]/.test(text[at]!)) at++;

		const scan = scanFootnotes(text);
		const used = new Set([...scan.defs.map((d) => d.label), ...scan.refs.map((r) => r.label)]);
		let temp: string;
		if (this.settings.renumber) {
			temp = 'aglc-new';
			while (used.has(temp)) temp += '-';
		} else {
			let n = 1;
			while (used.has(String(n))) n++;
			temp = String(n);
		}
		let next = `${text.slice(0, at)}[^${temp}]${text.slice(at)}`;
		next = `${next.replace(/\s+$/, '')}\n\n[^${temp}]: \n`;
		if (this.settings.syncCrossRefs) {
			next = remapCrossReferences(next, footnoteKeys(scan), footnoteKeys(scanFootnotes(next))).text;
		}
		const tidy = tidyFootnotes(next, { renumber: this.settings.renumber, convertInline: this.settings.convertInline });
		next = tidy.text;
		const label = tidy.relabelled.get(temp) ?? temp;

		replaceText(editor, next);
		const def = scanFootnotes(next).defs.find((d) => d.label === label);
		if (!def) return null;

		const main = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (this.settings.footnoteEditing === 'pane' && !Platform.isPhone && main?.file && main.editor === editor && main.leaf !== this.pane.footnotePane) {
			// Stay put in the text, just after the new footnote number, and write the footnote in the pane.
			const ref = scanFootnotes(next).notes.find((n) => n.label === label)?.refs[0];
			if (ref) editor.setCursor(editor.offsetToPos(ref.to));
			return await this.pane.showInFootnotePane(main, def.contentFrom);
		}
		const pos = editor.offsetToPos(def.contentFrom);
		editor.setCursor(pos);
		editor.scrollIntoView({ from: pos, to: pos }, true);
		return editor;
	}

	// -----------------------------------------------------------------------------------------------------
	// Import

	/** Import a Word document as a note (import/word.ts); the smoke checks call it here. */
	private importWord(data: Uint8Array, name: string, folder: string) {
		importWord(this, data, name, folder);
	}

	// -----------------------------------------------------------------------------------------------------
	// Export

	/** A note's export settings (export/export-file.ts). */
	exportOptions(file: TFile): ExportOptions {
		return exportOptions(this, file);
	}

	/** A note's text and options as the pages show them (export/export-file.ts); the page preview uses it. */
	async forPages(file: TFile, markdown: string): Promise<{ markdown: string; options: ExportOptions }> {
		return forPages(this, file, markdown);
	}

	/** Where a note's export is written (export/export-file.ts). */
	exportPath(file: TFile, format: ExportFormat): string {
		return exportPath(this, file, format);
	}

	/** Write a note's export to `path` (export/export-file.ts); the smoke checks call it here. */
	async writeExport(file: TFile, format: ExportFormat, path: string) {
		await writeExport(this, file, format, path);
	}

	// -----------------------------------------------------------------------------------------------------
	// Which notes

	frontmatterOf(path: string | null): Record<string, unknown> | null {
		if (!path) return null;
		const f = this.app.vault.getAbstractFileByPath(path);
		return f instanceof TFile ? (this.app.metadataCache.getFileCache(f)?.frontmatter ?? null) : null;
	}

	/** Whether the plugin works in the note at `path`, and its settings with the note's own properties. */
	forPath(path: string | null): { enabled: boolean; settings: Aglc4Settings; numbered: boolean } {
		const fm = this.frontmatterOf(path);
		return { enabled: noteEnabled(this.settings, path, fm), settings: noteSettings(this.settings, fm), numbered: headingsNumbered(fm) };
	}

	enabledFor(file: TFile | null): boolean {
		return this.forPath(file?.path ?? null).enabled;
	}

	/** Turn the plugin on or off for a note, with its "aglc" property. */
	async setNoteEnabled(file: TFile, on: boolean) {
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => { fm[ON_PROPERTY] = on; });
		new Notice(on ? `AGLC4 is on for ${file.basename}.` : `AGLC4 is off for ${file.basename}: it is not checked or changed automatically.`);
	}

	/**
	 * When the plugin is limited to assignment notes, offer to mark the notes that have footnotes, so that
	 * the notes it already worked in stay on.
	 */
	offerToMarkNotes() {
		const notes = this.app.vault.getMarkdownFiles().filter((f) => {
			const cache = this.app.metadataCache.getFileCache(f);
			return (cache?.footnotes?.length ?? 0) > 0 && cache?.frontmatter?.[ON_PROPERTY] === undefined && !this.enabledFor(f);
		});
		if (notes.length === 0) return;
		ask(this.app, {
			title: 'Mark your existing assignments?',
			message: `${notes.length} ${notes.length === 1 ? 'note has' : 'notes have'} footnotes and would now be off. Mark ${notes.length === 1 ? 'it' : 'them'} as assignment notes (property “aglc” ticked) so AGLC4 stays on? You can turn any note off later with “Turn AGLC4 off for this note”.`,
			choices: {
				text: 'Mark them',
				run: async () => {
					for (const f of notes) await this.app.fileManager.processFrontMatter(f, (fm: Record<string, unknown>) => { fm[ON_PROPERTY] = true; });
					new Notice(`Marked ${notes.length} ${notes.length === 1 ? 'note' : 'notes'} as assignment notes.`);
				},
			},
		});
	}

	/** Create the example essay (never replacing a note) and open it. */
	async createExampleEssay() {
		let path = `${EXAMPLE_NAME}.md`;
		for (let n = 2; this.app.vault.getAbstractFileByPath(path); n++) path = `${EXAMPLE_NAME} ${n}.md`;
		const file = await this.app.vault.create(path, EXAMPLE_ESSAY);
		await this.app.workspace.getLeaf('tab').openFile(file);
		new Notice(`Created ${file.basename}. The comment at the top is a short tour of what to try.`, 8000);
	}

	// -----------------------------------------------------------------------------------------------------
	// Settings

	onunload() {
		this.history.flushAll();
	}

	async loadSettings() {
		const data = (await this.loadData()) as Partial<Aglc4Settings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, data ?? {});
	}

	async saveSettings() {
		await this.saveData(this.settings);
		this.app.workspace.trigger('word-count-change');
		updateStatusVisibility(this);
		updatePreviewButton(this);
		this.refreshEditors();
		for (const leaf of this.app.workspace.getLeavesOfType(PAGE_PREVIEW_VIEW)) {
			if (leaf.view instanceof PagePreviewView) leaf.view.rerender();
		}
	}

	private async disableRule(rule: string) {
		if (!this.settings.disabledRules.includes(rule)) this.settings.disabledRules.push(rule);
		await this.saveSettings();
		new Notice(`AGLC4 rule “${rule}” disabled. Re-enable it in the plugin settings.`);
	}

	refreshEditors() {
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (leaf.view instanceof MarkdownView) {
				const cm = cmOf(leaf.view.editor);
				cm?.dispatch({ effects: refreshEffect.of(null) });
			}
		});
	}
}
