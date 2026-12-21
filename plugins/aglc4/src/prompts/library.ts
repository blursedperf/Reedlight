/** Paragraph prompt sets: the built-in ones and those defined in notes, choosing one for a note, and new notes from one. */
import { MarkdownView, Notice, type TFile, normalizePath } from '@reedlight/api';
import { PromptModal } from '../history/view';
import type Aglc4Plugin from '../main';
import { ON_PROPERTY } from '../scope';
import { CUSTOM_SET_PROPERTY, PROMPTS_PROPERTY, findSet, outline, parseCustomSet, setToNote } from './engine';
import { BUILT_IN_SETS, type PromptSet } from './sets';
import { PromptSetModal } from './ui';

export class PromptLibrary {
	/** The prompt sets defined in notes, by the note's path. */
	readonly customSets = new Map<string, PromptSet>();

	constructor(private plugin: Aglc4Plugin) {}

	/** Every prompt set: the built-in sets, then those defined in notes. */
	promptSets(): PromptSet[] {
		return [...BUILT_IN_SETS, ...[...this.customSets.values()].sort((a, b) => a.name.localeCompare(b.name))];
	}

	/** The prompt set a note's property chooses, if prompts are on. */
	promptSetFor(path: string | null): PromptSet | null {
		if (!this.plugin.settings.paragraphPrompts) return null;
		return findSet(this.plugin.frontmatterOf(path)?.[PROMPTS_PROPERTY], [...this.customSets.values()]);
	}

	readCustomSet(file: TFile, text: string, frontmatter: Record<string, unknown> | undefined) {
		const set = parseCustomSet(file.path, frontmatter, text);
		if (set) this.customSets.set(file.path, set);
		else this.customSets.delete(file.path);
		this.plugin.refreshEditors();
	}

	/** Find the notes that define prompt sets (by their property, from the metadata cache). */
	async loadCustomSets() {
		for (const file of this.plugin.app.vault.getMarkdownFiles()) {
			const fm = this.plugin.app.metadataCache.getFileCache(file)?.frontmatter;
			if (fm?.[CUSTOM_SET_PROPERTY] === undefined) continue;
			const set = parseCustomSet(file.path, fm, await this.plugin.app.vault.cachedRead(file));
			if (set) this.customSets.set(file.path, set);
		}
		if (this.customSets.size > 0) this.plugin.refreshEditors();
	}

	choosePrompts(file: TFile) {
		new PromptSetModal(this.plugin.app, this.promptSets(), 'Paragraph prompts for this note', true, (set) => {
			void this.plugin.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
				if (!set) { delete fm[PROMPTS_PROPERTY]; return; }
				fm[PROMPTS_PROPERTY] = set.custom ? set.name : set.id;
				if (!this.plugin.enabledFor(file)) fm[ON_PROPERTY] = true;
			}).then(() => {
				if (set && !this.plugin.settings.paragraphPrompts) new Notice('Paragraph prompts are turned off in settings: turn on “Show paragraph prompts” to see them.', 8000);
				else if (set) new Notice(`Paragraph prompts: ${set.name}. They show at an empty paragraph.`);
			});
		}).open();
	}

	newLegalEssay() {
		new PromptSetModal(this.plugin.app, this.promptSets(), 'What kind of essay or answer?', false, (set) => {
			if (!set) return;
			new PromptModal(this.plugin.app, 'New legal essay', 'Title', set.kind === 'problem' ? 'Problem answer' : 'Essay', (title) => {
				void this.createFromOutline(set, title.trim() || 'Essay');
			}).open();
		}).open();
	}

	/** A file name that is free in `folder`, from `name`. */
	private newNotePath(folder: string, name: string): string {
		const base = name.replace(/[\\/:*?"<>|#^[\]]/g, '').trim() || 'Untitled';
		const at = (n: number) => normalizePath(`${folder ? `${folder}/` : ''}${base}${n > 1 ? ` ${n}` : ''}.md`);
		let n = 1;
		while (this.plugin.app.vault.getAbstractFileByPath(at(n))) n++;
		return at(n);
	}

	private async createFromOutline(set: PromptSet, title: string) {
		const folder = this.plugin.app.fileManager.getNewFileParent(this.plugin.app.workspace.getActiveFile()?.path ?? '').path;
		const text = outline(set, title);
		const file = await this.plugin.app.vault.create(this.newNotePath(folder === '/' ? '' : folder, title), text);
		const leaf = this.plugin.app.workspace.getLeaf('tab');
		await leaf.openFile(file);
		// Start under the first section heading, where its first prompt shows.
		const view = leaf.view instanceof MarkdownView ? leaf.view : null;
		const first = /\n##+ [^\n]*\n/.exec(text);
		if (view && first) {
			const at = view.editor.offsetToPos(first.index + first[0].length);
			view.editor.setCursor(at);
			view.editor.focus();
		}
		if (!this.plugin.settings.paragraphPrompts) new Notice('Paragraph prompts are turned off in settings: turn on “Show paragraph prompts” to see them.', 8000);
	}

	copyPromptSet() {
		new PromptSetModal(this.plugin.app, this.promptSets(), 'Copy which prompt set?', false, (set) => {
			if (!set) return;
			new PromptModal(this.plugin.app, 'Copy prompt set', 'Name of your set', `My ${set.name.replace(/^(?:Problem question|Essay): /, '')}`, (name) => {
				const n = name.trim();
				if (!n) return;
				if (this.promptSets().some((s) => s.name.toLowerCase() === n.toLowerCase())) {
					new Notice(`There is already a prompt set called “${n}”.`);
					return;
				}
				void this.plugin.app.vault.create(this.newNotePath('', `Prompts - ${n}`), setToNote(set, n)).then((file) => this.plugin.app.workspace.getLeaf('tab').openFile(file));
			}).open();
		}).open();
	}
}
