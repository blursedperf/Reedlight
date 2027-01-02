/** Live US Letter / A4 paginated Bluebook Page Preview pane (`ItemView`). */
import { ItemView, MarkdownView, type TFile, type WorkspaceLeaf, debounce } from '@ragstone/api';
import type { EffectiveExportStyle } from '../scope';
import { pageGeometry } from './metrics';
import { type PreviewLayout, layoutNote, renderPages } from './preview';

export const BLUEBOOK_PREVIEW_VIEW = 'bluebook-page-preview';

export class BluebookPreviewView extends ItemView {
	private activeFile: TFile | null = null;
	private toolbarEl!: HTMLElement;
	private metaEl!: HTMLElement;
	private stageEl!: HTMLElement;
	private pagesEl!: HTMLElement;
	private zoom = 1;
	private fitWidth = true;
	private lastLayout: PreviewLayout | null = null;
	private ro: ResizeObserver | null = null;
	private renderSeq = 0;

	constructor(
		leaf: WorkspaceLeaf,
		/** The note's text and style as its pages show it (embeds set inline, pictures loaded). */
		private forPages: (file: TFile, text: string) => Promise<{ markdown: string; style: EffectiveExportStyle }>,
	) {
		super(leaf);
	}

	override getViewType(): string { return BLUEBOOK_PREVIEW_VIEW; }
	override getDisplayText(): string { return this.activeFile ? `Pages: ${this.activeFile.basename}` : 'Page preview'; }
	override getIcon(): string { return 'book-open'; }

	override async onOpen(): Promise<void> {
		const root = this.containerEl.children[1] as HTMLElement | undefined ?? this.containerEl;
		root.empty();
		root.addClass('bb-pv-root');

		// The shared toolbar, on the line under the tab: what is shown, then zoom (as AGLC4's preview).
		const bar = this.addToolbar('Page preview');
		this.toolbarEl = bar.el;
		this.toolbarEl.addClass('bb-pv-toolbar');
		this.metaEl = bar.addText('Open a note to preview', 'bb-pv-meta');
		bar.addSpacer();
		const addBtn = (icon: string, label: string, onClick: () => void) => bar.addButton({ icon, label, iconOnly: true, onClick });
		addBtn('zoom-out', 'Zoom out', () => { this.fitWidth = false; this.zoom = Math.max(0.45, +(this.zoom - 0.1).toFixed(2)); this.redraw(); });
		addBtn('zoom-in', 'Zoom in', () => { this.fitWidth = false; this.zoom = Math.min(2.0, +(this.zoom + 0.1).toFixed(2)); this.redraw(); });
		addBtn('maximize', 'Fit the page width', () => { this.fitWidth = true; this.computeFitZoom(); this.redraw(); });
		addBtn('refresh-cw', 'Refresh', () => { void this.refresh(); });

		this.stageEl = root.createDiv({ cls: 'bb-pv-stage' });
		this.pagesEl = this.stageEl.createDiv({ cls: 'bb-pv-pages' });

		const schedule = debounce(() => { void this.refresh(); }, 400);
		this.registerEvent(this.app.workspace.on('active-leaf-change', () => { this.syncActiveFile(); void this.refresh(); }));
		this.registerEvent(this.app.workspace.on('editor-change', () => schedule()));
		this.registerEvent(this.app.vault.on('modify', (f) => { if (f === this.activeFile) schedule(); }));

		if (typeof ResizeObserver !== 'undefined') {
			this.ro = new ResizeObserver(() => {
				if (!this.lastLayout && this.stageEl.clientWidth > 0) { void this.refresh(); return; }
				if (this.fitWidth && this.lastLayout) { this.computeFitZoom(); this.redraw(); }
			});
			this.ro.observe(this.stageEl);
		}

		this.syncActiveFile();
		await this.refresh();
	}

	override async onClose(): Promise<void> {
		this.ro?.disconnect();
		this.ro = null;
	}

	private syncActiveFile(): void {
		const prev = this.activeFile;
		const md = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (md?.file) this.activeFile = md.file;
		else if (!this.activeFile) this.activeFile = this.app.workspace.getActiveFile();
		if (this.activeFile !== prev) (this.leaf as unknown as { updateHeader?: () => void }).updateHeader?.();
	}

	private computeFitZoom(): void {
		const widthPx = this.stageEl.clientWidth - 36;
		if (widthPx <= 0 || !this.lastLayout) return;
		const geom = pageGeometry(this.lastLayout.style.paperSize);
		const pagePx = geom.width * (96 / 72);
		this.zoom = Math.max(0.45, Math.min(1.4, widthPx / pagePx));
	}

	private redraw(): void {
		if (!this.lastLayout) return;
		const ratio = this.stageEl.scrollHeight > 0 ? this.stageEl.scrollTop / this.stageEl.scrollHeight : 0;
		renderPages(this.pagesEl, this.lastLayout, this.zoom);
		if (ratio > 0) this.stageEl.scrollTop = ratio * this.stageEl.scrollHeight;
	}

	async refresh(): Promise<void> {
		this.syncActiveFile();
		const file = this.activeFile;
		if (!file) {
			this.pagesEl.empty();
			this.metaEl.setText('Open a note to preview');
			return;
		}
		if (this.stageEl.clientWidth <= 0) return;
		const seq = ++this.renderSeq;
		const mdView = this.app.workspace.getLeavesOfType('markdown')
			.map((l) => l.view)
			.find((v): v is MarkdownView => v instanceof MarkdownView && v.file?.path === file.path);
		const text = mdView ? mdView.editor.getValue() : await this.app.vault.read(file);
		if (seq !== this.renderSeq) return;
		const { markdown, style } = await this.forPages(file, text);
		if (seq !== this.renderSeq) return;
		const layout = await layoutNote(this.stageEl, markdown, style);
		if (seq !== this.renderSeq) return;
		this.lastLayout = layout;
		if (this.fitWidth) this.computeFitZoom();
		this.redraw();
		const modeLabel = style.mode === 'whitepages' ? 'Whitepages' : 'Bluepages';
		const paperLabel = style.paperSize === 'a4' ? 'A4' : 'US Letter';
		const pages = layout.pages.length;
		const fns = layout.notes.size;
		this.metaEl.setText(`${modeLabel} · ${paperLabel} · ${pages} ${pages === 1 ? 'page' : 'pages'} · ${fns} ${fns === 1 ? 'footnote' : 'footnotes'}`);
	}
}
