/**
 * Export one note as Markdown or HTML into Exports/, with comments and properties left out and words blacked out as
 * chosen, after showing exactly what will happen. With its attachments, it is a folder: the note, readable copies of
 * them, and links that work outside Ragstone. A command, and an item in the file menu beside Export to PDF.
 */
import {
	type App, type Menu, Component, MarkdownRenderer, Modal, Notice, Setting, TAbstractFile, TFile, expandEmbeds, exportedNotice, isAttachment, isImage, mediaKind,
} from '@ragstone/api';
import { type ExportLink, type RedactOptions, type Target, exportLinks, exportNames, exportText, strip } from './export-text';

const FOLDER = 'Exports';
const NOT_INCLUDED = '(attachment not included)';

/** Where a link leads from the exported note; the place in a PDF or recording is kept. */
function hrefTo(name: string, subpath: string): string {
	const file = encodeURIComponent(name).replace(/[()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
	return `attachments/${file}${/^#(page|t)=[\w:.,]+$/.test(subpath) ? subpath : ''}`;
}

function captionsOf(app: App, f: TFile): TFile | null {
	return mediaKind(f.name) ? app.vault.getFileByPath(f.path.replace(/[^.]+$/, 'vtt')) : null;
}

/** An attachment as the exported page shows it: a picture, a player, or a link. */
function pageElement(app: App, l: ExportLink, shown: string, names: Map<string, string>): HTMLElement {
	const name = names.get(l.path);
	if (name === undefined) return createSpan({ text: NOT_INCLUDED });
	const href = hrefTo(name, l.subpath);
	const kind = l.embed ? mediaKind(name) : null;
	if (l.embed && isImage(name)) {
		const img = createEl('img', { attr: { src: href, alt: shown || name } });
		const width = /^(\d+)(?:x\d+)?$/.exec((l.link.displayText ?? '').trim());
		img.style.maxWidth = '100%';
		if (width) img.style.width = `${width[1]}px`;
		return img;
	}
	if (kind) {
		const player = createEl(kind, { attr: { controls: '', preload: 'metadata', src: href } });
		const file = app.vault.getFileByPath(l.path);
		const captions = file && names.get(captionsOf(app, file)?.path ?? '');
		if (captions) player.createEl('track', { attr: { kind: 'captions', src: hrefTo(captions, ''), default: '' } });
		return player;
	}
	return createEl('a', { text: shown || name, attr: { href } });
}

/** The note as Ragstone draws it, as a page of its own. */
async function toHtml(app: App, file: TFile, text: string, links: ExportLink[], names: Map<string, string>, words: string[]): Promise<string> {
	// Attachments are drawn here, not by reading view, whose pictures and players work only in Ragstone.
	const put: HTMLElement[] = [];
	const slot = 'ragstone-export-';
	const marked = exportText(text, links, words, (l, shown) => (l.path ? `[[${slot}${put.push(pageElement(app, l, shown, names)) - 1}]]` : shown));
	const el = createDiv();
	const c = new Component();
	c.load();
	try {
		await MarkdownRenderer.render(app, marked, el, file.path, c);
		for (const a of Array.from(el.querySelectorAll<HTMLElement>('a.internal-link'))) {
			const n = a.dataset.href?.startsWith(slot) ? put[Number(a.dataset.href.slice(slot.length))] : undefined;
			// Other notes are not there to go to: their names stay.
			a.replaceWith(n ?? document.createTextNode(a.textContent ?? ''));
		}
		for (const x of Array.from(el.querySelectorAll('[src^="ragstone:"]'))) x.replaceWith(document.createTextNode(x.getAttribute('alt') ?? ''));
	} finally {
		c.unload();
	}
	const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
	return `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${esc(file.basename)}</title></head><body>\n${el.innerHTML}\n</body></html>\n`;
}

function toMarkdown(text: string, links: ExportLink[], names: Map<string, string>, words: string[]): string {
	return exportText(text, links, words, (l, shown) => {
		if (!l.path) return shown;
		const name = names.get(l.path);
		if (name === undefined) return NOT_INCLUDED;
		return `${l.embed && isImage(name) ? '!' : ''}[${(shown || name).replace(/[[\]]/g, '')}](${hrefTo(name, l.subpath)})`;
	});
}

/** Export one note as Markdown or HTML into Exports/, after showing exactly what will happen. */
class ExportModal extends Modal {
	private format: 'md' | 'html' = 'md';
	private opts: RedactOptions = { comments: true, frontmatter: false, words: [] };
	/** The attachments the note, and the notes embedded in it, use; and those not wanted. */
	private files: TFile[] = [];
	private left = new Set<TFile>();
	private looked = 0;
	private listEl!: HTMLElement;
	private say: () => void = () => undefined;

	constructor(app: App, private file: TFile) {
		super(app);
		this.setTitle(`Export “${file.basename}”`);
	}

	private get chosen(): TFile[] { return this.files.filter((f) => !this.left.has(f)); }
	/** The export's name: the note's, unless the note is itself an export, which must not be replaced. */
	private get name(): string { return this.file.path.startsWith(`${FOLDER}/`) ? `${this.file.basename} (export)` : this.file.basename; }
	/** The folder it is, with attachments; without, it is one file. */
	private get folder(): string | null { return this.chosen.length ? `${FOLDER}/${this.name}` : null; }
	private get target(): string { return `${this.folder ?? FOLDER}/${this.name}.${this.format}`; }

	override onOpen(): void {
		const { contentEl, app } = this;
		if (app.lock.readableFolder(FOLDER) !== FOLDER) {
			contentEl.createEl('p', { text: `The ${FOLDER} folder is encrypted, so other apps could not open an export saved there. Decrypt the folder first.` });
			return;
		}
		const where = contentEl.createEl('p', { cls: 'setting-item-description' });
		const warn = contentEl.createEl('p', { cls: 'lock-error' });
		this.say = () => {
			const { folder, target } = this;
			const n = this.chosen.length;
			const there = folder ? app.vault.getAbstractFileByPath(folder) : app.vault.getFileByPath(target);
			const earlier = !there ? '' : folder ? `. The “${folder}” folder there now goes to the Trash` : ', replacing the earlier export';
			where.setText(`Writes ${target}${n ? ` with ${n} ${n === 1 ? 'attachment' : 'attachments'} beside it` : ''} in this trove${earlier}. Nothing leaves this computer.`);
			const locked = app.isEncrypted(this.file) ? 'This note is encrypted.' : this.chosen.some((f) => app.isEncrypted(f)) ? 'Some of these attachments are encrypted.' : '';
			warn.setText(locked ? `${locked} The export${n ? ', attachments included,' : ''} will not be encrypted: anyone who can open it can read it.` : '');
			warn.toggle(!!locked);
		};
		this.say();
		new Setting(contentEl).setName('Format').addDropdown((d) => d.addOption('md', 'Markdown').addOption('html', 'HTML').setValue(this.format).onChange((v) => { this.format = v as 'md' | 'html'; this.say(); }));
		new Setting(contentEl).setName('Remove comments').setDesc('%% comments %% and HTML comments.').addToggle((t) => t.setValue(this.opts.comments).onChange((v) => { this.opts.comments = v; void this.look(); }));
		new Setting(contentEl).setName('Remove properties').setDesc('The frontmatter at the top.').addToggle((t) => t.setValue(this.opts.frontmatter).onChange((v) => { this.opts.frontmatter = v; }));
		new Setting(contentEl).setName('Redact').setDesc('Names or phrases to black out, one per line (not case-sensitive).')
			.addTextArea((t) => t.setPlaceholder('Client name\nAddress').onChange((v) => { this.opts.words = v.split('\n'); }));
		this.listEl = contentEl.createDiv({ cls: 'export-attachments' });
		const buttons = contentEl.createDiv({ cls: 'modal-button-container' });
		buttons.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
		const go = buttons.createEl('button', { cls: 'mod-cta', text: 'Export' });
		go.addEventListener('click', () => {
			go.disabled = true;
			go.setText('Exporting…');
			this.run().catch((e: unknown) => {
				new Notice(`Could not export: ${e instanceof Error ? e.message : String(e)}`);
				go.disabled = false;
				go.setText('Export');
			});
		});
		void this.look();
	}

	/** The note's text with embedded notes set in it (so what is left out of one is left out of the other), and its links. */
	private async read(): Promise<{ text: string; links: ExportLink[] }> {
		const { app, file } = this;
		const own = strip(await app.vault.read(file), this.opts);
		// Again, for the comments of the notes embedded; the properties left are this note's.
		const text = strip(await expandEmbeds(app, own, file.path, { keepPictures: true }), { ...this.opts, frontmatter: false });
		const find = (path: string): Target => {
			const f = app.metadataCache.getFirstLinkpathDest(path, file.path);
			return !f ? null : isAttachment(f.name) ? { attachment: f.path } : 'other';
		};
		return { text, links: exportLinks(text, find) };
	}

	private filesOf(links: ExportLink[]): TFile[] {
		return [...new Set(links.map((l) => l.path))].map((p) => (p ? this.app.vault.getFileByPath(p) : null)).filter((f) => f !== null);
	}

	/** List the attachments, each with a switch to leave it out. */
	private async look(): Promise<void> {
		const turn = ++this.looked;
		let files: TFile[] = [];
		try { files = this.filesOf((await this.read()).links); } catch { /* locked since: exporting says so */ }
		if (turn !== this.looked) return;
		this.files = files;
		this.listEl.empty();
		if (files.length) {
			new Setting(this.listEl).setName('Attachments').setHeading().setDesc('Redact does not change what is inside these. Turn off any you do not want to include.');
			for (const f of files) {
				new Setting(this.listEl).setName(f.name).addToggle((t) => t.setValue(!this.left.has(f)).onChange((v) => { if (v) this.left.delete(f); else this.left.add(f); this.say(); }));
			}
		}
		this.say();
	}

	private async run(): Promise<void> {
		const { app, file, format } = this;
		const { vault } = app;
		const { words } = this.opts;
		const { text, links } = await this.read();
		this.files = this.filesOf(links);
		const { chosen, folder, target } = this;
		const names = exportNames(chosen.map((f) => f.path), words);
		// Captions go with their recording, under its name, which players find them by.
		const copies = new Map<TFile, string>(chosen.map((f) => [f, names.get(f.path)!]));
		for (const f of chosen) {
			const captions = captionsOf(app, f);
			if (!captions || copies.has(captions)) continue;
			const name = names.get(f.path)!.replace(/[^.]+$/, 'vtt');
			copies.set(captions, name);
			names.set(captions.path, name);
		}
		const data = format === 'html' ? await toHtml(app, file, text, links, names, words) : toMarkdown(text, links, names, words);
		if (folder) {
			const earlier = vault.getAbstractFileByPath(folder);
			if (earlier) await vault.trash(earlier, true);
			await vault.createFolder(`${folder}/attachments`);
			for (const [f, name] of copies) await app.lock.copyReadable(f, `${folder}/attachments/${name}`);
		} else if (!vault.getFolderByPath(FOLDER)) await vault.createFolder(FOLDER);
		const existing = vault.getFileByPath(target);
		if (existing) await vault.modify(existing, data);
		else await vault.create(target, data);
		this.close();
		exportedNotice(app, folder ?? target, `Exported to ${folder ?? target}${chosen.length ? `, with ${chosen.length} ${chosen.length === 1 ? 'attachment' : 'attachments'}` : ''}.`);
	}
}

/** The command and its place in the file menu. */
export function registerExportNote(app: App, add: (c: Parameters<App['commands']['addCommand']>[0]) => unknown): void {
	const isNote = (f: unknown): f is TFile => f instanceof TFile && f.extension === 'md';
	const fileOf = (args: Record<string, unknown>, file: TFile | null) => (args.file instanceof TAbstractFile ? args.file : file);
	add({
		id: 'app:export-note', name: 'Export as Markdown or HTML…', icon: 'file-output', section: 'Notes', aliases: ['Redact', 'Export note'],
		when: (ctx) => { const f = fileOf(ctx.args, ctx.file); return isNote(f) && !app.isLocked(f); },
		run: (ctx) => { const f = fileOf(ctx.args, ctx.file); if (isNote(f)) new ExportModal(app, f).open(); },
	});
	app.workspace.on('file-menu', (menu: Menu, file: TAbstractFile) => {
		if (!isNote(file) || app.isLocked(file)) return;
		menu.addItem((i) => i.setTitle('Export as Markdown or HTML…').setIcon('file-output').setStay().onClick(() => new ExportModal(app, file).open()));
	});
}
