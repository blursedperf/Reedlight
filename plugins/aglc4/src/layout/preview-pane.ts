/** Showing and hiding the page preview, in a pane of its own beside the note. */
import { MarkdownView } from '@reedlight/api';
import type Aglc4Plugin from '../main';
import { cmOf } from '../notes';
import { PAGE_PREVIEW_VIEW } from './view';

/** Close the page preview if it is open; otherwise open it beside the note. */
export async function togglePreview(plugin: Aglc4Plugin) {
	const existing = plugin.app.workspace.getLeavesOfType(PAGE_PREVIEW_VIEW);
	if (existing.length > 0) {
		for (const leaf of existing) leaf.detach();
		return;
	}
	await openPreview(plugin);
}

/**
 * Open the page preview in a pane of its own to the right of the note, never as a tab over another note.
 * From the footnote pane it goes beside the note's main pane, not beside the footnote strip.
 */
async function openPreview(plugin: Aglc4Plugin) {
	const active = plugin.app.workspace.getActiveViewOfType(MarkdownView)?.leaf ?? null;
	const note = active === plugin.pane.footnotePane && plugin.pane.isOpen(plugin.pane.footnoteMain) ? plugin.pane.footnoteMain : active;
	const leaf = note ? plugin.app.workspace.createLeafBySplit(note, 'vertical') : plugin.app.workspace.getRightLeaf(false);
	await leaf.setViewState({ type: PAGE_PREVIEW_VIEW, active: false });
	await plugin.app.workspace.revealLeaf(leaf);
	// Show the cursor's place in the pages as soon as they are drawn.
	if (note) {
		const cm = note.view instanceof MarkdownView ? cmOf(note.view.editor) : null;
		if (cm) plugin.pane.cursorMoved(cm);
	}
}
