/**
 * Export one note as Markdown or HTML into Exports/, with comments and properties left out and words blacked out as
 * chosen, after showing exactly what will happen. A command, and an item in the file menu beside Export to PDF.
 */
import { type App, type Menu, Component, MarkdownRenderer, Modal, Setting, TAbstractFile, TFile, exportedNotice } from '@ragstone/api';

export interface RedactOptions { comments: boolean; frontmatter: boolean; words: string[] }

/** Apply the export's redaction: drop comments and frontmatter, black out listed words or phrases. */
export function redact(text: string, o: RedactOptions): string {
	let out = text;
	if (o.frontmatter) out = out.replace(/^---\n[\s\S]*?\n---\n?/, '');
	if (o.comments) out = out.replace(/%%[\s\S]*?(?:%%|$)/g, '').replace(/<!--[\s\S]*?-->/g, '');
	for (const w of o.words.map((x) => x.trim()).filter(Boolean)) {
		const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
		out = out.replace(re, (m) => '█'.repeat(Math.max(3, m.length)));
	}
	return out;
}

/** Export one note as Markdown or HTML into Exports/, after showing exactly what will happen. */
class ExportModal extends Modal {
	private format: 'md' | 'html' = 'md';
	private opts: RedactOptions = { comments: true, frontmatter: false, words: [] };

	constructor(app: App, private file: TFile) {
		super(app);
		this.setTitle(`Export “${file.basename}”`);
	}

	private get target(): string { return `Exports/${this.file.basename}.${this.format}`; }

	override onOpen(): void {
		const { contentEl } = this;
		const where = contentEl.createEl('p', { cls: 'setting-item-description' });
		const say = () => where.setText(`Writes ${this.target} in this trove${this.app.vault.getFileByPath(this.target) ? ', replacing the earlier export' : ''}. Nothing leaves this computer.`);
		say();
		if (this.app.isEncrypted(this.file)) contentEl.createEl('p', { cls: 'lock-error', text: 'This note is locked. The export will not be encrypted: anyone who can open it can read it.' });
		new Setting(contentEl).setName('Format').addDropdown((d) => d.addOption('md', 'Markdown').addOption('html', 'HTML').setValue(this.format).onChange((v) => { this.format = v as 'md' | 'html'; say(); }));
		new Setting(contentEl).setName('Remove comments').setDesc('%% comments %% and HTML comments.').addToggle((t) => t.setValue(this.opts.comments).onChange((v) => { this.opts.comments = v; }));
		new Setting(contentEl).setName('Remove properties').setDesc('The frontmatter at the top.').addToggle((t) => t.setValue(this.opts.frontmatter).onChange((v) => { this.opts.frontmatter = v; }));
		new Setting(contentEl).setName('Redact').setDesc('Names or phrases to black out, one per line (not case-sensitive).')
			.addTextArea((t) => t.setPlaceholder('Client name\nAddress').onChange((v) => { this.opts.words = v.split('\n'); }));
		const buttons = contentEl.createDiv({ cls: 'modal-button-container' });
		buttons.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
		const go = buttons.createEl('button', { cls: 'mod-cta', text: 'Export' });
		go.addEventListener('click', () => { void this.run(); });
	}

	private async run(): Promise<void> {
		const text = redact(await this.app.vault.read(this.file), this.opts);
		let data = text;
		if (this.format === 'html') {
			const el = createDiv();
			const c = new Component();
			c.load();
			await MarkdownRenderer.render(this.app, text, el, this.file.path, c);
			c.unload();
			const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
			data = `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${esc(this.file.basename)}</title></head><body>\n${el.innerHTML}\n</body></html>\n`;
		}
		if (!this.app.vault.getFolderByPath('Exports')) await this.app.vault.createFolder('Exports');
		const existing = this.app.vault.getFileByPath(this.target);
		if (existing) await this.app.vault.modify(existing, data);
		else await this.app.vault.create(this.target, data);
		this.close();
		exportedNotice(this.app, this.target, `Exported to ${this.target}.`);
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
