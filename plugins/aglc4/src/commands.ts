/** The AGLC4 plugin's commands: checking, footnotes, tidying, the page preview, export, import, history and prompts. */
import { Notice, ask } from '@reedlight/api';
import { analyseDocument, applyFixes } from './aglc/document';
import { withBibliography } from './aglc/bibliography';
import { tidyFootnotes } from './footnotes';
import { referenceFor } from './editor/context';
import { type GuideAction, changeGuide, guideShown } from './editor/guide';
import { exportFile } from './export/export-file';
import { pickWordFile } from './import/word';
import { togglePreview } from './layout/preview-pane';
import { PromptModal } from './history/view';
import { backup, openHistory, restoreDeleted } from './history/actions';
import type Aglc4Plugin from './main';
import { cmOf, replaceText } from './notes';

export function addCommands(plugin: Aglc4Plugin) {
	// Footnotes are added from the Cite plank (Insert footnote, ⌥⌘F); this one is empty, numbered in order and written
	// in the footnote pane, for a footnote you write yourself (the plank's "Write it yourself").
	plugin.addCommand({
		id: 'insert-blank-footnote',
		name: 'Insert blank footnote',
		editorCallback: (editor) => { void plugin.insertFootnote(editor); },
	});
	plugin.addCommand({
		id: 'tidy-footnotes',
		name: 'Tidy and renumber footnotes',
		editorCallback: (editor, ctx) => {
			const r = tidyFootnotes(editor.getValue(), { renumber: plugin.settings.renumber, convertInline: plugin.settings.convertInline });
			if (r.unsafe) {
				new Notice('The footnotes were not moved: the result failed a safety check, so the note was left as it is.');
				return;
			}
			if (!r.changed) {
				new Notice('Footnotes are already tidy.');
				return;
			}
			backup(plugin, ctx.file, editor.getValue(), 'Before tidying footnotes');
			replaceText(editor, r.text);
			new Notice('Footnotes moved to the bottom of the note.');
		},
	});
	plugin.addCommand({
		id: 'show-issues',
		name: 'List AGLC4 problems',
		editorCallback: (editor) => plugin.showIssues(editor),
	});
	plugin.addCommand({
		id: 'fix-all',
		name: 'Fix all fixable AGLC4 problems',
		editorCallback: (editor, ctx) => {
			const text = editor.getValue();
			let current = text;
			let total = 0;
			// Fixes can reveal or resolve others, so repeat a few times.
			for (let pass = 0; pass < 4; pass++) {
				const a = analyseDocument(current, { disabled: new Set(plugin.settings.disabledRules), showInfo: false });
				const r = applyFixes(current, a.issues);
				if (r.applied === 0) break;
				current = r.text;
				total += r.applied;
			}
			if (total === 0) {
				new Notice('Nothing to fix automatically.');
				return;
			}
			backup(plugin, ctx.file, text, 'Before fixing all problems');
			replaceText(editor, current);
			const left = analyseDocument(current, { disabled: new Set(plugin.settings.disabledRules), showInfo: false }).issues.length;
			new Notice(`Applied ${total} ${total === 1 ? 'fix' : 'fixes'}.${left > 0 ? ` ${left} ${left === 1 ? 'problem needs' : 'problems need'} your attention.` : ''}`);
		},
	});
	plugin.addCommand({
		id: 'choose-paragraph-prompts',
		name: 'Choose paragraph prompts',
		checkCallback: (checking) => {
			const file = plugin.app.workspace.getActiveFile();
			if (!plugin.isMarkdown(file)) return false;
			if (!checking) plugin.prompts.choosePrompts(file);
			return true;
		},
	});
	const guideCommand = (id: string, name: string, action: GuideAction) => plugin.addCommand({
		id,
		name,
		editorCheckCallback: (checking, editor) => {
			const cm = cmOf(editor);
			if (!cm || !guideShown(cm)) return false;
			if (!checking) changeGuide(cm, action);
			return true;
		},
	});
	guideCommand('guide-next-sentence', 'Paragraph guide: next sentence', { type: 'sentence', step: 1 });
	guideCommand('guide-previous-sentence', 'Paragraph guide: previous sentence', { type: 'sentence', step: -1 });
	guideCommand('guide-other-sentence', 'Paragraph guide: another kind of sentence', { type: 'alternative', step: 1 });
	guideCommand('guide-next-paragraph', 'Paragraph guide: next paragraph', { type: 'guide', step: 1 });
	guideCommand('guide-previous-paragraph', 'Paragraph guide: previous paragraph', { type: 'guide', step: -1 });
	plugin.addCommand({
		id: 'new-legal-essay',
		name: 'New essay or problem answer',
		callback: () => plugin.prompts.newLegalEssay(),
	});
	plugin.addCommand({
		id: 'copy-prompt-set',
		name: 'Copy a prompt set to edit',
		callback: () => plugin.prompts.copyPromptSet(),
	});
	plugin.addCommand({
		id: 'create-example-essay',
		name: 'Create AGLC4 example essay',
		callback: () => { void plugin.createExampleEssay(); },
	});
	plugin.addCommand({
		id: 'turn-on-for-note',
		name: 'Turn AGLC4 on for this note',
		checkCallback: (checking) => {
			const file = plugin.app.workspace.getActiveFile();
			if (!plugin.isMarkdown(file) || plugin.enabledFor(file)) return false;
			if (!checking) void plugin.setNoteEnabled(file, true);
			return true;
		},
	});
	plugin.addCommand({
		id: 'turn-off-for-note',
		name: 'Turn AGLC4 off for this note',
		checkCallback: (checking) => {
			const file = plugin.app.workspace.getActiveFile();
			if (!plugin.isMarkdown(file) || !plugin.enabledFor(file)) return false;
			if (!checking) void plugin.setNoteEnabled(file, false);
			return true;
		},
	});
	plugin.addCommand({
		id: 'show-version-history',
		name: 'Show version history',
		callback: () => { void openHistory(plugin); },
	});
	plugin.addCommand({
		id: 'save-named-version',
		name: 'Save a named version',
		editorCallback: (editor, ctx) => {
			const file = ctx.file;
			if (!file) return;
			const text = editor.getValue();
			new PromptModal(plugin.app, 'Name this version', 'Name', '', (name) => {
				if (!name.trim()) return;
				void plugin.history.snapshot(file.path, text, { name: name.trim() }).then((ok) => {
					new Notice(ok ? `Version “${name.trim()}” saved.` : 'Version history is turned off in settings.');
				});
			}).open();
		},
	});
	plugin.addCommand({
		id: 'restore-deleted-note',
		name: 'Restore a deleted note',
		callback: () => { void restoreDeleted(plugin); },
	});
	plugin.addCommand({
		id: 'insert-bibliography',
		name: 'Insert bibliography',
		editorCallback: (editor, ctx) => {
			const r = withBibliography(editor.getValue(), plugin.settings.aglcTopLevel);
			if (!r) {
				new Notice('No source is cited in full in the footnotes, so there is nothing to list in a bibliography.');
				return;
			}
			const apply = () => {
				backup(plugin, ctx.file, editor.getValue(), r.replaced ? 'Before replacing the bibliography' : 'Before inserting a bibliography');
				replaceText(editor, r.text);
				new Notice(`Bibliography ${r.replaced ? 'replaced' : 'added'}: ${r.sources} ${r.sources === 1 ? 'source' : 'sources'}. Add any sources you relied on but did not cite.`);
			};
			if (!r.replaced) {
				apply();
				return;
			}
			ask(plugin.app, {
				title: 'Replace the bibliography?',
				message: 'This note already has a bibliography. Replace it with one listing the sources cited in the footnotes? Entries you added or edited by hand will be lost (Undo restores them).',
				choices: { text: 'Replace', danger: true, run: apply },
			});
		},
	});
	plugin.addCommand({
		id: 'return-from-footnote',
		name: 'Return to footnote reference',
		editorCheckCallback: (checking, editor) => {
			const cm = cmOf(editor);
			if (!cm || referenceFor(editor.getValue(), editor.posToOffset(editor.getCursor())) === null) return false;
			if (!checking) plugin.pane.returnFromFootnote(cm, false);
			return true;
		},
	});
	plugin.addCommand({
		id: 'jump-footnote',
		name: 'Jump between footnote and reference',
		editorCallback: (editor) => { void plugin.pane.jumpFootnote(editor); },
	});
	plugin.addCommand({
		id: 'import-docx',
		name: 'Import Word document',
		callback: () => pickWordFile(plugin),
	});
	plugin.addCommand({
		id: 'page-preview',
		name: 'Show or hide AGLC4 page preview',
		aliases: ['Open AGLC4 page preview', 'Close AGLC4 page preview'],
		// Super+Alt+P (⌥⌘P on macOS), beside Insert footnote's Super+Alt+F.
		hotkeys: [{ modifiers: ['Meta', 'Alt'], key: 'p' }],
		callback: () => { void togglePreview(plugin); },
	});
	plugin.addCommand({
		id: 'close-footnote-pane',
		name: 'Close footnote pane',
		checkCallback: (checking) => {
			if (!plugin.pane.isOpen(plugin.pane.footnotePane)) return false;
			if (!checking) plugin.pane.closeFootnotePane(true);
			return true;
		},
	});
	plugin.addCommand({
		id: 'export-docx',
		name: 'Export to Word with AGLC4 footnotes',
		checkCallback: (checking) => {
			const file = plugin.app.workspace.getActiveFile();
			if (!plugin.isMarkdown(file)) return false;
			if (!checking) void exportFile(plugin, file, 'docx');
			return true;
		},
	});
	plugin.addCommand({
		id: 'export-pdf',
		name: 'Export to PDF with AGLC4 footnotes',
		checkCallback: (checking) => {
			const file = plugin.app.workspace.getActiveFile();
			if (!plugin.isMarkdown(file)) return false;
			if (!checking) void exportFile(plugin, file, 'pdf');
			return true;
		},
	});
	plugin.addCommand({
		id: 'export-html',
		name: 'Export to HTML with AGLC4 footnotes',
		checkCallback: (checking) => {
			const file = plugin.app.workspace.getActiveFile();
			if (!plugin.isMarkdown(file)) return false;
			if (!checking) void exportFile(plugin, file, 'html');
			return true;
		},
	});
}
