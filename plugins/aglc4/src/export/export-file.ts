/** Exporting a note to Word, HTML or PDF: where it goes, asking before replacing a changed file, and writing it. */
import { Notice, TFile, expandEmbeds, exportedNotice, normalizePath, pagePicture } from '@ragstone/api';
import { analyseDocument } from '../aglc/document';
import type Aglc4Plugin from '../main';
import { ChoiceModal } from '../modals';
import { type ExportOptions, exportDocx } from './docx';
import { exportHtml } from './html';
import { type Pictures, pictureLine } from './pictures';

export type ExportFormat = 'docx' | 'html' | 'pdf';
const FORMAT_NAMES: Record<ExportFormat, string> = { docx: 'Word', html: 'HTML', pdf: 'PDF' };

export function exportOptions(plugin: Aglc4Plugin, file: TFile): ExportOptions {
	const s = plugin.forPath(file.path).settings;
	return {
		font: s.font,
		fontSize: s.fontSize,
		footnoteSize: s.footnoteSize,
		lineSpacing: s.lineSpacing,
		smartQuotes: s.smartQuotes,
		pageNumbers: s.pageNumbers,
		title: s.useTitle ? file.basename : undefined,
		headingScheme: s.headingScheme,
		aglcTopLevel: s.aglcTopLevel,
		keepFootnotesTogether: s.keepFootnotesTogether,
		bibliography: s.bibliography,
	};
}

/**
 * A note's text and options as the pages show it (the preview and every export): its embedded notes set inline,
 * and the pictures it shows on lines of their own loaded.
 */
export async function forPages(plugin: Aglc4Plugin, file: TFile, markdown: string): Promise<{ markdown: string; options: ExportOptions }> {
	const expanded = await expandEmbeds(plugin.app, markdown, file.path);
	const pictures: Pictures = {};
	for (const line of expanded.split('\n')) {
		const path = pictureLine(line);
		if (path && !(path in pictures)) {
			const pic = await pagePicture(plugin.app, path);
			if (pic) pictures[path] = pic;
		}
	}
	return { markdown: expanded, options: { ...exportOptions(plugin, file), pictures } };
}

/** The folder a note's exports go in: never a locked one, where everything is encrypted and Word could not open them. */
function exportFolder(plugin: Aglc4Plugin, file: TFile): string {
	const folder = plugin.settings.exportFolder || file.parent?.path || '';
	const lock = (plugin.app as unknown as { lock?: { readableFolder(f: string): string } }).lock;
	return lock ? lock.readableFolder(folder) : folder;
}

/** Where a note's export is written. */
export function exportPath(plugin: Aglc4Plugin, file: TFile, format: ExportFormat): string {
	const folder = exportFolder(plugin, file);
	return normalizePath(`${folder}/${file.basename}.${format}`);
}

/** The first free path like `path` ("Essay 2.docx", "Essay 3.docx" …). */
export function freePath(plugin: Aglc4Plugin, path: string): string {
	const dot = path.lastIndexOf('.');
	const base = path.slice(0, dot);
	const ext = path.slice(dot);
	let n = 2;
	while (plugin.app.vault.getAbstractFileByPath(`${base} ${n}${ext}`)) n++;
	return `${base} ${n}${ext}`;
}

/** True when an exported file was changed (eg edited in Word) since the plugin last wrote it. */
async function changedSinceExport(plugin: Aglc4Plugin, path: string): Promise<boolean> {
	const stat = await plugin.app.vault.adapter.stat(path);
	if (!stat) return false;
	const written = plugin.history.enabled ? await plugin.history.getWritten(path).catch(() => null) : null;
	return !written || written.mtime !== stat.mtime || written.size !== stat.size;
}

export async function exportFile(plugin: Aglc4Plugin, file: TFile, format: ExportFormat, lockedOk = false) {
	// A locked (encrypted) note: the export is readable by anyone, so ask first.
	if (!lockedOk && (plugin.app as unknown as { isEncrypted?: (f: TFile) => boolean }).isEncrypted?.(file)) {
		new ChoiceModal(plugin.app, `${file.basename} is encrypted`, `The ${FORMAT_NAMES[format]} file will not be encrypted: anyone who can open it can read it.`, [
			{ label: 'Export anyway', cta: true, action: () => { void exportFile(plugin, file, format, true); } },
		]).open();
		return;
	}
	const folder = exportFolder(plugin, file);
	if (plugin.settings.exportFolder && folder && !plugin.app.vault.getAbstractFileByPath(folder)) {
		await plugin.app.vault.createFolder(folder);
	}
	const path = exportPath(plugin, file, format);
	if (plugin.app.vault.getAbstractFileByPath(path) instanceof TFile && (await changedSinceExport(plugin, path))) {
		const kept = plugin.history.enabled ? ' If you replace it, the current file is kept in the note\'s version history and can be restored.' : '';
		new ChoiceModal(
			plugin.app,
			`${file.basename}.${format} already exists`,
			`${path} has changed since it was last exported from this note (it may have been edited in Word), or it was not exported by this plugin.${kept}`,
			[
				{ label: 'Save as a new file', action: () => { void writeExport(plugin, file, format, freePath(plugin, path)); } },
				{ label: 'Replace it', cta: true, action: () => { void writeExport(plugin, file, format, path); } },
			],
		).open();
		return;
	}
	await writeExport(plugin, file, format, path);
}

export async function writeExport(plugin: Aglc4Plugin, file: TFile, format: ExportFormat, path: string) {
	const openEditor = (plugin.app.workspace as unknown as { editorForFile?: (f: TFile) => { getValue(): string } | null }).editorForFile?.(file);
	const markdown = openEditor ? openEditor.getValue() : await plugin.app.vault.cachedRead(file);
	const analysis = analyseDocument(markdown, { disabled: new Set(plugin.settings.disabledRules), showInfo: false });
	const errors = analysis.issues.filter((i) => i.severity === 'error').length;
	try {
		let footnotes: number;
		let warnings: string[] = [];
		let data: string | ArrayBuffer;
		if (format === 'docx') {
			const pages = await forPages(plugin, file, markdown);
			const r = await exportDocx(pages.markdown, pages.options);
			footnotes = r.footnotes;
			warnings = r.warnings;
			data = r.data;
		} else {
			const pages = await forPages(plugin, file, markdown);
			const r = exportHtml(pages.markdown, { ...pages.options, title: pages.options.title ?? file.basename });
			footnotes = r.footnotes;
			data = r.html;
			// A PDF: the same page, printed by Ragstone (on white A4 pages; nothing is fetched).
			if (format === 'pdf') {
				const print = (plugin.app as unknown as { host?: { app?: { printToPdf?: (html: string) => Promise<ArrayBuffer> } } }).host?.app?.printToPdf;
				if (!print) throw new Error('this version of Ragstone cannot print to PDF');
				data = await print(r.html);
			}
		}
		const existing = plugin.app.vault.getAbstractFileByPath(path);
		let kept = false;
		if (existing instanceof TFile) {
			// Keep the file being replaced (never snapshot exports of locked notes into unencrypted history).
			if (plugin.history.enabled && !plugin.app.isEncrypted?.(file)) {
				const old = format === 'html' ? await plugin.app.vault.read(existing) : await plugin.app.vault.readBinary(existing);
				if (!(await plugin.history.snapshot(path, old, { label: 'Before exporting again' }))) {
					new Notice(`Export cancelled: a copy of the existing ${path} could not be kept, so it was not replaced.`);
					return;
				}
				kept = true;
			}
			if (typeof data === 'string') await plugin.app.vault.modify(existing, data);
			else await plugin.app.vault.modifyBinary(existing, data);
		} else if (typeof data === 'string') {
			await plugin.app.vault.create(path, data);
		} else {
			await plugin.app.vault.createBinary(path, data);
		}
		await recordWritten(plugin, path);
		const notes = [`Exported ${path} with ${footnotes} ${footnotes === 1 ? 'footnote' : 'footnotes'}.`];
		if (kept) notes.push('The file it replaced is kept in the note\'s version history.');
		if (errors > 0) notes.push(`${errors} AGLC4 ${errors === 1 ? 'error was' : 'errors were'} exported as written.`);
		notes.push(...warnings);
		exportedNotice(plugin.app, path, notes.join('\n'), 8000);
	} catch (e) {
		console.error('AGLC4 export failed', e);
		new Notice(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
	}
}

/** Remember an exported file's state, to notice if it is later changed elsewhere. */
export async function recordWritten(plugin: Aglc4Plugin, path: string) {
	if (!plugin.history.enabled) return;
	const stat = await plugin.app.vault.adapter.stat(path);
	if (stat) await plugin.history.setWritten(path, { mtime: stat.mtime, size: stat.size }).catch(() => undefined);
}
