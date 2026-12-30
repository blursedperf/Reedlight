/**
 * A .base file opened in a tab: the DatabaseBody (view.ts) over the file, saved back to it.
 */
import { type App, FileView, type TFile } from '@ragstone/api';
import { type BaseSource, DatabaseBody } from './view';

export const DATABASE_VIEW = 'database';

/** A `.base` file open in a pane. */
export class DatabaseView extends FileView {
	private body: DatabaseBody | null = null;

	getViewType(): string { return DATABASE_VIEW; }
	override getIcon(): string { return 'table'; }
	override canAcceptExtension(ext: string): boolean { return ext === 'base'; }

	override async onLoadFile(file: TFile): Promise<void> {
		this.contentEl.empty();
		const toolbar = this.addToolbar('Database');
		this.body = this.addChild(new DatabaseBody(this.app, this.contentEl, fileSource(this.app, file), { toolbar: toolbar.el }));
		await this.body.drawn;
	}

	/** The keyboard to the notes, else the toolbar, else (a file that cannot be read) the header; left alone if it is here. */
	override focus(): void {
		if (this.containerEl.contains(document.activeElement)) return;
		this.body?.focus();
		if (!this.containerEl.contains(document.activeElement)) this.focusHeader();
	}

	override async onUnloadFile(): Promise<void> {
		if (this.body) this.removeChild(this.body);
		this.body = null;
	}

	/** Add a filter to the database shown (for checks). */
	async addFilter(f: string): Promise<void> { await this.body?.addFilter(f); }
}

/** A `.base` file as a database's source. */
export function fileSource(app: App, file: TFile): BaseSource {
	return {
		get name() { return file.basename; },
		read: () => app.vault.read(file),
		write: (yaml) => app.vault.modify(file, yaml),
		watches: (f) => f === file,
		folder: () => file.parent?.path ?? '',
	};
}
