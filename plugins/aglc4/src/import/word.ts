/** Importing a Word document as a note: choose the file, then say whether it is an AGLC4 assignment. */
import { Notice, normalizePath } from '@reedlight/api';
import { analyseDocument } from '../aglc/document';
import type Aglc4Plugin from '../main';
import { ChoiceModal } from '../modals';
import { withAssignmentProperties } from '../template';
import { importDocx } from './docx';

export function pickWordFile(plugin: Aglc4Plugin) {
	const input = createEl('input', { attr: { type: 'file', accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document' } });
	input.addEventListener('change', () => {
		const f = input.files?.[0];
		if (!f) return;
		const folder = plugin.app.workspace.getActiveFile()?.parent?.path ?? '';
		void f.arrayBuffer().then((data) => importWord(plugin, new Uint8Array(data), f.name.replace(/\.docx$/i, ''), folder));
	});
	input.click();
}

/**
 * Import a Word document as a note. It is read first (so a file that cannot be read is said so at once), then
 * the question: is it an AGLC4 assignment? If so the note gets every AGLC4 property, as the AGLC4 assignment
 * template has them; if not, none, and it follows "Use AGLC4 in" as any note does. Cancel imports nothing.
 */
export function importWord(plugin: Aglc4Plugin, data: Uint8Array, name: string, folder: string) {
	let result: ReturnType<typeof importDocx>;
	try {
		result = importDocx(data);
	} catch (e) {
		new Notice(`Import failed: ${e instanceof Error ? e.message : String(e)}`);
		return;
	}
	new ChoiceModal(
		plugin.app,
		'Is this an AGLC4 assignment?',
		`An assignment gets every AGLC4 property (headings, bibliography, font, line spacing, page numbers and the rest), set to the defaults with AGLC4 headings, ready to change for this assignment, and AGLC4 checks it whatever “Use AGLC4 in” says. ${result.footnotes} ${result.footnotes === 1 ? 'footnote' : 'footnotes'} found.`,
		[
			{ label: 'Not an assignment', action: () => { void writeImport(plugin, result, name, folder, false); } },
			{ label: 'AGLC4 assignment', cta: true, action: () => { void writeImport(plugin, result, name, folder, true); } },
		],
	).open();
}

async function writeImport(plugin: Aglc4Plugin, result: ReturnType<typeof importDocx>, name: string, folder: string, assignment: boolean) {
	const base = normalizePath(`${folder}/${name.replace(/[\\/:*?"<>|#^[\]]/g, ' ').trim() || 'Imported document'}`);
	let path = `${base}.md`;
	for (let n = 2; plugin.app.vault.getAbstractFileByPath(path); n++) path = `${base} ${n}.md`;
	const markdown = assignment ? withAssignmentProperties(result.markdown) : result.markdown;
	const file = await plugin.app.vault.create(path, markdown);
	await plugin.app.workspace.getLeaf('tab').openFile(file);

	const problems = analyseDocument(result.markdown, { disabled: new Set(plugin.settings.disabledRules), showInfo: false }).issues.length;
	const lines = [`Imported ${file.basename} with ${result.footnotes} ${result.footnotes === 1 ? 'footnote' : 'footnotes'}.`];
	if (problems > 0) lines.push(`${problems} AGLC4 ${problems === 1 ? 'problem' : 'problems'} found: run “List AGLC4 problems”.`);
	if (result.numberedHeadings > 0) {
		lines.push(assignment || plugin.settings.headingScheme === 'aglc'
			? 'Heading numbers were removed: AGLC4 headings number them automatically.'
			: 'Heading numbers were removed. To number headings I, A, 1, (a), (i), choose AGLC4 headings in settings.');
	}
	lines.push(...result.warnings);
	new Notice(lines.join('\n'), 10000);
}
