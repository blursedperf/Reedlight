/** What the plugin does with version history: keep a note's text before a change, restore a note, an export or a deleted note, and show the history. */
import { type Editor, MarkdownView, Notice, TFile } from '@reedlight/api';
import { freePath, recordWritten } from '../export/export-file';
import type Aglc4Plugin from '../main';
import { DeletedModal } from '../modals';
import { replaceText } from '../notes';
import { HISTORY_VIEW, formatDay, formatTime } from './view';

/** Keep the text before a change the plugin makes in an editor (which Undo can also reverse). */
export function backup(plugin: Aglc4Plugin, file: TFile | null, text: string, label: string) {
	if (file && plugin.history.enabled) void plugin.history.snapshot(file.path, text, { label });
}

function editorFor(plugin: Aglc4Plugin, file: TFile): Editor | null {
	let found: Editor | null = null;
	plugin.app.workspace.iterateAllLeaves((leaf) => {
		if (!found && leaf.view instanceof MarkdownView && leaf.view.file === file) found = leaf.view.editor;
	});
	return found;
}

/** Restore a note's text, keeping the current text in the history first. */
export async function restoreNote(plugin: Aglc4Plugin, file: TFile, text: string, label: string) {
	const editor = editorFor(plugin, file);
	const current = editor ? editor.getValue() : await plugin.app.vault.read(file);
	if (current === text) return;
	if (plugin.history.enabled && !(await plugin.history.snapshot(file.path, current, { label }))) {
		new Notice('Not restored: the current text could not be kept in the version history first.');
		return;
	}
	if (editor) replaceText(editor, text);
	else await plugin.app.vault.modify(file, text);
}

/** Restore an earlier copy of an exported file, keeping the current one in the history first. */
export async function restoreExport(plugin: Aglc4Plugin, path: string, data: string | ArrayBuffer, label: string) {
	const existing = plugin.app.vault.getAbstractFileByPath(path);
	if (existing instanceof TFile) {
		const old = typeof data === 'string' ? await plugin.app.vault.read(existing) : await plugin.app.vault.readBinary(existing);
		if (!(await plugin.history.snapshot(path, old, { label }))) {
			new Notice('Not restored: the current file could not be kept in the version history first.');
			return;
		}
		if (typeof data === 'string') await plugin.app.vault.modify(existing, data);
		else await plugin.app.vault.modifyBinary(existing, data);
	} else if (typeof data === 'string') {
		await plugin.app.vault.create(path, data);
	} else {
		await plugin.app.vault.createBinary(path, data);
	}
	await recordWritten(plugin, path);
	new Notice(`Restored ${path}.`);
}

export async function openHistory(plugin: Aglc4Plugin, file?: TFile) {
	if (file && plugin.app.workspace.getActiveFile() !== file) await plugin.app.workspace.getLeaf(false).openFile(file);
	const existing = plugin.app.workspace.getLeavesOfType(HISTORY_VIEW)[0];
	if (existing) {
		await plugin.app.workspace.revealLeaf(existing);
		return;
	}
	const leaf = plugin.app.workspace.getRightLeaf(false) ?? plugin.app.workspace.getLeaf('split');
	await leaf.setViewState({ type: HISTORY_VIEW, active: false });
	await plugin.app.workspace.revealLeaf(leaf);
}

export async function restoreDeleted(plugin: Aglc4Plugin) {
	if (!plugin.history.enabled) {
		new Notice('Version history is turned off in settings.');
		return;
	}
	const entries = (await plugin.history.deleted()).filter((e) => e.path.endsWith('.md'));
	if (entries.length === 0) {
		new Notice('No deleted notes in the version history.');
		return;
	}
	new DeletedModal(plugin.app, entries, (e) => {
		void (async () => {
			const newest = e.versions[e.versions.length - 1]!;
			let text: string | ArrayBuffer;
			try {
				text = await plugin.history.readDeleted(e, newest);
			} catch (err) {
				new Notice(err instanceof Error ? err.message : String(err));
				return;
			}
			if (typeof text !== 'string') return;
			const path = plugin.app.vault.getAbstractFileByPath(e.path) ? freePath(plugin, e.path) : e.path;
			const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
			if (folder && !plugin.app.vault.getAbstractFileByPath(folder)) await plugin.app.vault.createFolder(folder);
			await plugin.history.undelete(e, path);
			const file = await plugin.app.vault.create(path, text);
			await plugin.app.workspace.getLeaf('tab').openFile(file);
			new Notice(`Restored ${path} as last saved ${formatDay(newest.time)}, ${formatTime(newest.time)}. Its earlier versions are in its version history.`);
		})();
	}).open();
}
