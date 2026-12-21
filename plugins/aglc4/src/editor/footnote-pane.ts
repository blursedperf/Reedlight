/** The footnote pane: a strip below a note where its footnotes are written, following the cursor in the note. */
import { type Editor, MarkdownView, Notice, Platform, type TFile, type WorkspaceLeaf } from '@reedlight/api';
import type { EditorView } from '@codemirror/view';
import { scanFootnotes } from '../footnotes';
import { PAGE_PREVIEW_VIEW, PagePreviewView } from '../layout/view';
import type Aglc4Plugin from '../main';
import { cmOf } from '../notes';
import { footnoteAt, referenceFor } from './context';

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

/** The AGLC4 plugin's footnote pane, and going between footnotes and their references. */
export class FootnotePane {
	constructor(private readonly plugin: Aglc4Plugin) {}

	/** The pane below a note where footnotes are written, and the pane of the note it serves. */
	footnotePane: WorkspaceLeaf | null = null;
	footnoteMain: WorkspaceLeaf | null = null;

	isOpen(leaf: WorkspaceLeaf | null): leaf is WorkspaceLeaf {
		return !!leaf && this.plugin.app.workspace.getLeavesOfType('markdown').includes(leaf);
	}

	/** Show the note in the footnote pane at `offset` and put the cursor there. */
	async showInFootnotePane(main: MarkdownView, offset: number): Promise<Editor | null> {
		const file = main.file;
		if (!file) return null;
		// The pane loads the note from disk: save the reference just inserted first.
		await main.save();
		this.openingPane = true;
		let pane = this.footnotePane;
		try {
			if (!this.isOpen(pane) || pane === main.leaf) {
				pane = this.plugin.app.workspace.createLeafBySplit(main.leaf, 'horizontal');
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
		this.plugin.app.workspace.setActiveLeaf(pane, { focus: true });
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
		this.plugin.app.workspace.setActiveLeaf(target.leaf, { focus: true });
		target.editor.setCursor(pos);
		target.editor.scrollIntoView({ from: pos, to: pos }, true);
		target.editor.focus();
		if (fromPane && finished && this.plugin.settings.closeFootnotePane) this.closeFootnotePane(false);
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
		if (focusMain && this.isOpen(main)) this.plugin.app.workspace.setActiveLeaf(main, { focus: true });
		window.setTimeout(() => pane?.detach(), 0);
	}

	/** The note the footnote pane was opened for. */
	private footnoteFile: TFile | null = null;

	/**
	 * Close the footnote pane once the note it serves has closed, or another note has opened in its place. A pane
	 * where you opened another note yourself (by a link, say) is left open as an ordinary pane: it is just no longer
	 * the footnote pane.
	 */
	checkFootnotePane() {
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
		this.plugin.app.workspace.iterateAllLeaves((leaf) => {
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
			if (!view || !file || !this.plugin.enabledFor(file)) return;
			const text = view.editor.getValue();
			const offset = view.editor.posToOffset(view.editor.getCursor());
			for (const leaf of this.plugin.app.workspace.getLeavesOfType(PAGE_PREVIEW_VIEW)) {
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
	editFootnote(cm: EditorView, offset: number) {
		const view = this.viewOf(cm);
		if (!view?.file) return;
		void this.openAt(view.file, offset, true, view);
	}

	/**
	 * Go to `offset` in `file`: in the footnote pane when it is a footnote's text and footnotes are written
	 * there, otherwise in the note's main pane (opening the note if it is not open).
	 */
	async openAt(file: TFile, offset: number, inNote: boolean, from?: MarkdownView) {
		let main: MarkdownView | null = from && from.leaf !== this.footnotePane ? from : null;
		if (!main && this.isOpen(this.footnoteMain) && this.footnoteMain.view instanceof MarkdownView && this.footnoteMain.view.file === file) main = this.footnoteMain.view;
		if (!main) {
			this.plugin.app.workspace.iterateAllLeaves((leaf) => {
				if (!main && leaf !== this.footnotePane && leaf.view instanceof MarkdownView && leaf.view.file === file) main = leaf.view;
			});
		}
		if (!main) {
			const leaf = this.plugin.app.workspace.getLeaf(false);
			await leaf.openFile(file);
			main = leaf.view instanceof MarkdownView ? leaf.view : null;
		}
		const view: MarkdownView | null = main;
		if (!view) return;
		if (inNote && this.plugin.settings.footnoteEditing === 'pane' && !Platform.isPhone) {
			await this.showInFootnotePane(view, offset);
			return;
		}
		const pos = view.editor.offsetToPos(offset);
		this.plugin.app.workspace.setActiveLeaf(view.leaf, { focus: true });
		view.editor.setCursor(pos);
		view.editor.scrollIntoView({ from: pos, to: pos }, true);
		view.editor.focus();
	}

	vimMode(): boolean {
		const vault = this.plugin.app.vault as unknown as { getConfig?: (key: string) => unknown };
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
			if (note?.def && view?.file && view.leaf !== this.footnotePane && this.plugin.settings.footnoteEditing === 'pane' && !Platform.isPhone && this.plugin.enabledFor(view.file)) {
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
}
