/** Tidying the note being left, so its footnotes sit at the bottom (the Tidy on leave setting). */
import { type Editor, MarkdownView } from '@reedlight/api';
import { scanFootnotes, tidyFootnotes } from '../footnotes';
import { backup } from '../history/actions';
import type Aglc4Plugin from '../main';
import { replaceText } from '../notes';

/** Tidy the note we are leaving so its footnotes sit at the bottom. */
export async function onLeafChange(plugin: Aglc4Plugin) {
	const current = plugin.app.workspace.getActiveFile();
	const previous = plugin.lastFile;
	plugin.lastFile = current;
	if (previous && previous !== current) plugin.history.flush(previous);
	if (!plugin.settings.tidyOnLeave || !previous || previous === current || previous.extension !== 'md') return;
	// Notes the plugin does not work in are never changed automatically.
	if (!plugin.enabledFor(previous)) return;
	if (!plugin.app.vault.getAbstractFileByPath(previous.path)) return;
	const opts = { renumber: plugin.settings.renumber, convertInline: plugin.settings.convertInline };
	const tidy = (text: string): string => {
		// Leave notes with a footnote in mid-edit alone.
		if (scanFootnotes(text).notes.some((n) => n.label !== null && !n.def)) return text;
		return tidyFootnotes(text, opts).text;
	};
	// If the note is still open in another pane, edit it there so unsaved typing is not lost.
	let openEditor: Editor | null = null;
	plugin.app.workspace.iterateAllLeaves((leaf) => {
		if (!openEditor && leaf.view instanceof MarkdownView && leaf.view.file === previous) openEditor = leaf.view.editor;
	});
	if (openEditor) {
		const ed: Editor = openEditor;
		const before = ed.getValue();
		const after = tidy(before);
		if (after === before) return;
		backup(plugin, previous, before, 'Before tidying footnotes');
		replaceText(ed, after);
	} else {
		// Not open anywhere: the change cannot be undone in an editor, so it is only made once the
		// text before it is safely in the version history (or history is off).
		try {
			const before = await plugin.app.vault.read(previous);
			if (tidy(before) === before) return;
			if (plugin.history.enabled && !(await plugin.history.snapshot(previous.path, before, { label: 'Before tidying footnotes' }))) return;
			await plugin.app.vault.process(previous, tidy);
		} catch (e) {
			// Deleted as it was left (closed and deleted at once): nothing to tidy, and nothing went wrong.
			if (!plugin.app.vault.getAbstractFileByPath(previous.path) || !(await plugin.app.vault.adapter.exists(previous.path).catch(() => true))) return;
			throw e;
		}
	}
}
