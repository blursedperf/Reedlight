import { type Editor, MarkdownView, ask, type Menu, Notice, Platform, Plugin, type TAbstractFile, TFile, type WorkspaceLeaf } from '@reedlight/api';
import type { EditorView } from '@codemirror/view';
import { analyseDocument } from './aglc/document';
import { footnoteKeys, remapCrossReferences, scanFootnotes, tidyFootnotes, withoutFootnotes } from './footnotes';
import { footnoteAt, referenceFor } from './editor/context';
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

/** The footnote pane's share of the height it splits with its note: a strip, as in Word. */
const FOOTNOTE_PANE_SHARE = 0.28;

/** Give `below` (a pane just split off under `above`) `share` of their height. */
function shrinkBelow(above: WorkspaceLeaf, below: WorkspaceLeaf, share: number): void {
	type Weighted = { weight: number; parent?: { render?: () => void } | null };
	const a = above.parent as unknown as Weighted | null;
	const b = below.parent as unknown as Weighted | null;
	if (!a || !b || a === b) return;
	const total = a.weight + b.weight;
	a.weight = total * (1 - share);
	b.weight = total * share;
	b.parent?.render?.();
}


export default class Aglc4Plugin extends Plugin {
	settings: Aglc4Settings = DEFAULT_SETTINGS;
	/** The problems count in the bottom bar (status-bar.ts). */
	statusEl: HTMLElement | null = null;
	/** The note last active, tidied when left (editor/tidy-on-leave.ts). */
	lastFile: TFile | null = null;
	/** Prompt sets defined in notes, by path. */
	readonly prompts = new PromptLibrary(this);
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
			returnFromFootnote: (view, finished) => this.returnFromFootnote(view, finished),
			vimMode: () => this.vimMode(),
			promptSet: (path) => this.prompts.promptSetFor(path),
			cursorMoved: (view) => this.cursorMoved(view),
			editFootnote: (view, offset) => this.editFootnote(view, offset),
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
			open: (file, offset, inNote) => { void this.openAt(file, offset, inNote); },
		}));
		this.addRibbonIcon('files', 'Show or hide AGLC4 page preview', () => { void togglePreview(this); });

		addCommands(this);
		// A template with every property the plugin reads (New note from template…, Insert template…, the / menu).
		this.registerTemplate?.({ id: 'assignment', name: 'AGLC4 assignment', description: 'every AGLC4 property, AGLC4 headings', content: assignmentTemplate() });

		this.registerEvent(this.app.workspace.on('active-leaf-change', () => { void onLeafChange(this); updatePreviewButton(this); updateStatusVisibility(this); }));
		// Turning AGLC4 on or off for a note (its "aglc" property) shows or hides the Preview button.
		this.registerEvent(this.app.metadataCache.on('changed', (file: TFile) => { if (file === this.app.workspace.getActiveFile()) updatePreviewButton(this); }));
		// The footnote pane serves one note: it closes when that note is closed or another opens in its place.
		this.registerEvent(this.app.workspace.on('layout-change', () => { this.checkFootnotePane(); updatePreviewButton(this); }));
		this.registerEvent(this.app.workspace.on('file-open', () => this.checkFootnotePane()));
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
		if (this.settings.footnoteEditing === 'pane' && !Platform.isPhone && main?.file && main.editor === editor && main.leaf !== this.footnotePane) {
			// Stay put in the text, just after the new footnote number, and write the footnote in the pane.
			const ref = scanFootnotes(next).notes.find((n) => n.label === label)?.refs[0];
			if (ref) editor.setCursor(editor.offsetToPos(ref.to));
			return await this.showInFootnotePane(main, def.contentFrom);
		}
		const pos = editor.offsetToPos(def.contentFrom);
		editor.setCursor(pos);
		editor.scrollIntoView({ from: pos, to: pos }, true);
		return editor;
	}

	// -----------------------------------------------------------------------------------------------------
	// Footnote pane

	/** The pane below a note where footnotes are written, and the pane of the note it serves. */
	footnotePane: WorkspaceLeaf | null = null;
	footnoteMain: WorkspaceLeaf | null = null;

	isOpen(leaf: WorkspaceLeaf | null): leaf is WorkspaceLeaf {
		return !!leaf && this.app.workspace.getLeavesOfType('markdown').includes(leaf);
	}

	/** Show the note in the footnote pane at `offset` and put the cursor there. */
	private async showInFootnotePane(main: MarkdownView, offset: number): Promise<Editor | null> {
		const file = main.file;
		if (!file) return null;
		// The pane loads the note from disk: save the reference just inserted first.
		await main.save();
		this.openingPane = true;
		let pane = this.footnotePane;
		try {
			if (!this.isOpen(pane) || pane === main.leaf) {
				pane = this.app.workspace.createLeafBySplit(main.leaf, 'horizontal');
				this.footnotePane = pane;
				shrinkBelow(main.leaf, pane, FOOTNOTE_PANE_SHARE);
			}
			if (!(pane.view instanceof MarkdownView) || pane.view.file !== file) {
				await pane.openFile(file, { active: false });
			}
			this.footnoteMain = main.leaf;
			this.footnoteFile = file;
		} finally {
			this.openingPane = false;
		}
		const view = pane.view;
		if (!(view instanceof MarkdownView)) return null;
		this.app.workspace.setActiveLeaf(pane, { focus: true });
		const pos = view.editor.offsetToPos(offset);
		view.editor.setCursor(pos);
		view.editor.scrollIntoView({ from: pos, to: pos }, true);
		view.editor.focus();
		return view.editor;
	}

	/**
	 * Go back from the footnote at the cursor to just after its reference: in the note's main pane when
	 * writing in the footnote pane, otherwise in the same editor. When the footnote was finished with Enter
	 * in the footnote pane, the pane closes if the setting says so.
	 */
	returnFromFootnote(cm: EditorView, finished: boolean): boolean {
		const view = this.viewOf(cm);
		if (!view) return false;
		const text = view.editor.getValue();
		const ref = referenceFor(text, view.editor.posToOffset(view.editor.getCursor()));
		if (ref === null) return false;

		let target: MarkdownView = view;
		const main = this.footnoteMain;
		let fromPane = false;
		if (view.leaf === this.footnotePane && this.isOpen(main) && main.view instanceof MarkdownView && main.view.file === view.file) {
			target = main.view;
			fromPane = true;
		}
		const pos = target.editor.offsetToPos(ref);
		this.app.workspace.setActiveLeaf(target.leaf, { focus: true });
		target.editor.setCursor(pos);
		target.editor.scrollIntoView({ from: pos, to: pos }, true);
		target.editor.focus();
		if (fromPane && finished && this.settings.closeFootnotePane) this.closeFootnotePane(false);
		return true;
	}

	/** True while the footnote pane is being opened, when its note is not in it yet. */
	private openingPane = false;

	/**
	 * Close the footnote pane. Closing waits until the key that asked for it has been handled, so the keystroke
	 * does not reach the closed pane; `focusMain` puts the keyboard back in the note's main pane.
	 */
	closeFootnotePane(focusMain: boolean) {
		const pane = this.footnotePane;
		const main = this.footnoteMain;
		this.footnotePane = null;
		this.footnoteMain = null;
		this.footnoteFile = null;
		if (focusMain && this.isOpen(main)) this.app.workspace.setActiveLeaf(main, { focus: true });
		window.setTimeout(() => pane?.detach(), 0);
	}

	/** The note the footnote pane was opened for. */
	private footnoteFile: TFile | null = null;

	/**
	 * Close the footnote pane once the note it serves has closed, or another note has opened in its place. A pane
	 * where you opened another note yourself (by a link, say) is left open as an ordinary pane: it is just no longer
	 * the footnote pane.
	 */
	private checkFootnotePane() {
		const pane = this.footnotePane;
		if (this.openingPane || !pane) return;
		const forget = () => { this.footnotePane = null; this.footnoteMain = null; this.footnoteFile = null; };
		if (!this.isOpen(pane)) { forget(); return; }
		const main = this.footnoteMain;
		const paneFile = pane.view instanceof MarkdownView ? pane.view.file : null;
		const mainFile = this.isOpen(main) && main.view instanceof MarkdownView ? main.view.file : null;
		if (paneFile !== this.footnoteFile) { forget(); return; }
		if (!mainFile || mainFile !== paneFile) this.closeFootnotePane(false);
	}

	/** The markdown view whose editor is `cm`. */
	private viewOf(cm: EditorView): MarkdownView | null {
		let found: MarkdownView | null = null;
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (!found && leaf.view instanceof MarkdownView && cmOf(leaf.view.editor) === cm) found = leaf.view;
		});
		return found;
	}

	private cursorTimer: number | null = null;

	/**
	 * The cursor moved in an editor the user is working in: show the place in the page preview, and when it is
	 * on a footnote number in the note's main pane, show that footnote in the footnote pane.
	 */
	cursorMoved(cm: EditorView) {
		if (this.cursorTimer !== null) window.clearTimeout(this.cursorTimer);
		this.cursorTimer = window.setTimeout(() => {
			this.cursorTimer = null;
			const view = this.viewOf(cm);
			const file = view?.file;
			if (!view || !file || !this.enabledFor(file)) return;
			const text = view.editor.getValue();
			const offset = view.editor.posToOffset(view.editor.getCursor());
			for (const leaf of this.app.workspace.getLeavesOfType(PAGE_PREVIEW_VIEW)) {
				if (leaf.view instanceof PagePreviewView) leaf.view.follow(file, text, offset);
			}
			const pane = this.footnotePane;
			if (view.leaf !== this.footnoteMain || !this.isOpen(pane) || !(pane.view instanceof MarkdownView) || pane.view.file !== file) return;
			const scan = scanFootnotes(text);
			const ref = scan.refs.find((r) => offset >= r.from && offset <= r.to);
			const def = ref ? scan.notes.find((n) => n.label === ref.label)?.def : null;
			if (!def) return;
			// Scroll the pane to the footnote without taking the keyboard from the text.
			const ed = pane.view.editor;
			ed.scrollIntoView({ from: ed.offsetToPos(def.from), to: ed.offsetToPos(def.to) }, true);
		}, 120);
	}

	/** Edit the footnote whose text starts at `offset`, from a footnote number's hover box in `cm`. */
	private editFootnote(cm: EditorView, offset: number) {
		const view = this.viewOf(cm);
		if (!view?.file) return;
		void this.openAt(view.file, offset, true, view);
	}

	/**
	 * Go to `offset` in `file`: in the footnote pane when it is a footnote's text and footnotes are written
	 * there, otherwise in the note's main pane (opening the note if it is not open).
	 */
	private async openAt(file: TFile, offset: number, inNote: boolean, from?: MarkdownView) {
		let main: MarkdownView | null = from && from.leaf !== this.footnotePane ? from : null;
		if (!main && this.isOpen(this.footnoteMain) && this.footnoteMain.view instanceof MarkdownView && this.footnoteMain.view.file === file) main = this.footnoteMain.view;
		if (!main) {
			this.app.workspace.iterateAllLeaves((leaf) => {
				if (!main && leaf !== this.footnotePane && leaf.view instanceof MarkdownView && leaf.view.file === file) main = leaf.view;
			});
		}
		if (!main) {
			const leaf = this.app.workspace.getLeaf(false);
			await leaf.openFile(file);
			main = leaf.view instanceof MarkdownView ? leaf.view : null;
		}
		const view: MarkdownView | null = main;
		if (!view) return;
		if (inNote && this.settings.footnoteEditing === 'pane' && !Platform.isPhone) {
			await this.showInFootnotePane(view, offset);
			return;
		}
		const pos = view.editor.offsetToPos(offset);
		this.app.workspace.setActiveLeaf(view.leaf, { focus: true });
		view.editor.setCursor(pos);
		view.editor.scrollIntoView({ from: pos, to: pos }, true);
		view.editor.focus();
	}

	private vimMode(): boolean {
		const vault = this.app.vault as unknown as { getConfig?: (key: string) => unknown };
		return vault.getConfig?.('vimMode') === true;
	}

	/**
	 * From a footnote to its reference, or from the text to the footnote of the reference at or before the
	 * cursor. With the footnote pane in use, the footnote is shown there and the reference in the main pane.
	 */
	async jumpFootnote(editor: Editor) {
		const text = editor.getValue();
		const offset = editor.posToOffset(editor.getCursor());
		const scan = scanFootnotes(text);
		const ctx = footnoteAt(text, offset, scan);
		const cm = cmOf(editor);
		const view = cm ? this.viewOf(cm) : null;
		let target: number | null = null;
		if (ctx && !ctx.inline) {
			if (cm && view?.leaf === this.footnotePane && this.returnFromFootnote(cm, false)) return;
			const note = scan.notes.find((n) => n.def && n.def.contentFrom === ctx.contentFrom);
			if (note?.refs[0]) target = note.refs[0].to;
		} else {
			const ref = scan.refs.find((r) => offset >= r.from && offset <= r.to)
				?? [...scan.refs].reverse().find((r) => r.to <= offset);
			const note = ref ? scan.notes.find((n) => n.label === ref.label) : null;
			if (note?.def) target = note.def.to;
			if (note?.def && view?.file && view.leaf !== this.footnotePane && this.settings.footnoteEditing === 'pane' && !Platform.isPhone && this.enabledFor(view.file)) {
				await this.showInFootnotePane(view, note.def.to);
				return;
			}
		}
		if (target === null) {
			new Notice('No footnote here.');
			return;
		}
		const pos = editor.offsetToPos(target);
		editor.setCursor(pos);
		editor.scrollIntoView({ from: pos, to: pos }, true);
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
