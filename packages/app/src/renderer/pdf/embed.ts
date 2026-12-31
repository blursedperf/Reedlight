/**
 * A PDF inside a note: `![[Smith v Jones.pdf]]` shows its pages in a box you can scroll and select text in, and
 * `![[Smith v Jones.pdf#page=12]]` starts at that page. A click on a page (or on the box's title) opens the PDF
 * beside the note at that page; ⌘-click opens it in a new tab. `![[Smith v Jones.pdf|400]]` sets the box's width.
 *
 * The pages are drawn by the same engine as the PDF tab, loaded the first time a PDF is shown.
 */
import { type App, type TFile, addEmbedCreator, setIcon } from '@ragstone/api';
import type { PdfHandle } from './engine';
import { pageFromSubpath } from './text';
import { loadEngine } from './view';

/** How far the pointer may move between press and release for it to count as a click, not a text selection. */
const CLICK_SLOP = 4;

/** The box for `file` in a note: its pages, and a title that opens it. */
export function pdfEmbed(app: App, file: TFile, subpath: string, width: number | null): { el: HTMLElement; dispose(): void } {
	const el = createDiv({ cls: 'pdf-embed' });
	if (width) el.style.width = `${width}px`;
	const start = pageFromSubpath(subpath) ?? 1;
	let handle: PdfHandle | null = null;
	let gone = false;

	const open = (page: number, e?: MouseEvent) => {
		void app.workspace.openBeside(file, `#page=${page}`, e && (e.metaKey || e.ctrlKey) ? 'tab' : undefined);
	};

	const head = el.createEl('button', { cls: 'pdf-embed-title', attr: { type: 'button', title: 'Open the PDF beside this note' } });
	setIcon(head.createSpan({ cls: 'pdf-embed-icon' }), 'file-text');
	head.createSpan({ cls: 'pdf-embed-name', text: file.basename });
	const count = head.createSpan({ cls: 'pdf-embed-page' });
	setIcon(head.createSpan({ cls: 'pdf-embed-open' }), 'panel-right-open');
	head.addEventListener('click', (e) => open(handle?.page ?? start, e));

	const body = el.createDiv({ cls: 'pdf-body pdf-embed-body', attr: { title: 'Click a page to open the PDF there' } });
	const showPage = () => { if (handle) count.setText(`p. ${handle.label(handle.page)} of ${handle.pageCount}`); };

	// A click opens the page clicked; a drag (selecting text) or a click that ends a selection does not.
	let down: { x: number; y: number } | null = null;
	body.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
	body.addEventListener('click', (e) => {
		const moved = !down || Math.abs(e.clientX - down.x) > CLICK_SLOP || Math.abs(e.clientY - down.y) > CLICK_SLOP;
		down = null;
		const sel = window.getSelection();
		if (moved || (sel && !sel.isCollapsed && body.contains(sel.anchorNode))) return;
		open(handle?.pageOf(e.target as Node) ?? handle?.page ?? start, e);
	});

	// Drawn to the box's width, and again when it changes (it has none until the note puts it on screen).
	const resize = new ResizeObserver(() => handle?.resized());
	resize.observe(body);

	let loads = 0;
	const load = async () => {
		const token = ++loads;
		const stale = () => gone || token !== loads;
		handle?.destroy();
		handle = null;
		count.setText('');
		body.replaceChildren();
		if (app.isLocked(file)) {
			body.createDiv({ cls: 'pdf-message', text: 'This PDF is locked. Click to unlock it.' });
			return;
		}
		body.createDiv({ cls: 'pdf-message', text: 'Opening…' });
		try {
			const readAsset = app.host.app.pdfAsset;
			if (!readAsset) throw new Error('No PDF assets');
			const [mod, bytes] = await Promise.all([loadEngine(), app.vault.readBinary(file)]);
			if (stale()) return;
			body.replaceChildren();
			const h = await mod.openPdf(body, new Uint8Array(bytes), { readAsset: (kind, name) => readAsset(kind, name), page: start, scale: 'fit', onPageChange: showPage });
			if (stale()) { h.destroy(); return; }
			handle = h;
			showPage();
		} catch (e) {
			if (stale()) return;
			body.replaceChildren();
			const password = (e as { name?: unknown } | null)?.name === 'PdfPasswordError';
			body.createDiv({ cls: 'pdf-message', text: password ? 'This PDF is protected by a password. Click to open it.' : 'Ragstone could not show this PDF here. Click to open it.' });
		}
	};
	void load();
	// A locked PDF in a note that is not: hidden when the trove locks, drawn again when it unlocks.
	const onLock = app.on('lock-change', () => { if (app.isEncrypted(file)) void load(); });

	return {
		el,
		dispose() {
			gone = true;
			app.offref(onLock);
			resize.disconnect();
			handle?.destroy();
			handle = null;
		},
	};
}

/** PDFs embedded in notes, in reading view and live preview, are drawn by `pdfEmbed`. */
export function registerPdfEmbeds(app: App): () => void {
	return addEmbedCreator(['pdf'], ({ file, subpath, width }) => pdfEmbed(app, file, subpath, width));
}
