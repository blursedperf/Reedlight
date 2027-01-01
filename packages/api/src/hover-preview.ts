/**
 * Hover preview: resting the mouse on a link to a note (in the editor or in reading view) shows the note, or the
 * section or block the link points to, in a popup beside it. By default only with ⌘ held (Super on Linux, Ctrl on
 * Windows; either key works on all three), when it shows at once; or also without, after a pause you choose (the
 * "Hover preview" and "Hover preview delay" settings); or never. The popup stays while the
 * mouse is over it, so it can be scrolled and its links followed; it goes when the mouse leaves both, on Escape,
 * or on a click elsewhere.
 *
 * A note's popup can be edited: Edit (or a click in its text) puts the note itself in the popup, in a pane outside
 * the layout (Workspace.createFloatingLeaf), with everything a note's pane has. It then stays until Escape, a click
 * elsewhere or a link followed, and saves as it goes; the pane used before becomes the active one again. Its header
 * moves it, and Open opens the note in a pane.
 *
 * Plugins hear about it through the workspace's "hover-link" event, as in Obsidian.
 */
import type { App } from './app';
import { Component } from './component';
import { setIcon } from './icons';
import { MarkdownRenderer } from './markdown-render';
import { MarkdownView } from './markdown-view';
import type { TFile } from './files';
import type { WorkspaceLeaf } from './workspace-leaf';

/** Links that can be previewed: live preview's links, source mode's [[links]], reading view's internal links. */
const LINKS = '.cm-lp-wikilink, .cm-lp-link[data-kind="wiki"], .cm-wikilink, .markdown-rendered a.internal-link, [data-hover-link]';
/** The pause before a popup shows without a key held, unless the setting says otherwise (milliseconds). */
export const HOVER_DELAY = 450;
/** The shortest and longest pauses the setting allows. */
export const HOVER_DELAY_RANGE = [100, 2000] as const;
const GRACE = 300;
/** Popups and dialogs a note's pane opens outside itself (menus, suggestions, the passphrase): a click there is not elsewhere. */
const OWN_LAYERS = '.menu, .suggestion-container, .modal-container, .modal-bg, .notice-container, .jetty-hint';

export type HoverMode = 'hover' | 'mod' | 'off';

/** The note path a link element points to: its data-href, or the [[text]] it shows (source mode). */
export function linktextOf(el: HTMLElement): string | null {
	const href = el.dataset.hoverLink ?? el.dataset.href;
	if (href) return href.trim();
	const m = /^!?\[\[([^\]|]+)/.exec(el.textContent ?? '');
	return m ? m[1]!.trim() : null;
}

export class HoverPreview {
	private popover: HTMLElement | null = null;
	private component: Component | null = null;
	private showTimer = 0;
	private hideTimer = 0;
	private over: { el: HTMLElement; linktext: string } | null = null;
	private shownFor: HTMLElement | null = null;
	/** The note's pane while the popup is being edited. */
	private editing: WorkspaceLeaf | null = null;
	private stopWatching: (() => void) | null = null;

	constructor(private app: App, private mode: () => HoverMode, private delay: () => number = () => HOVER_DELAY) {}

	/** The pause before a popup shows without a key held: the setting, kept within its range. */
	private pause(): number {
		const d = Number(this.delay());
		return Number.isFinite(d) ? Math.min(HOVER_DELAY_RANGE[1], Math.max(HOVER_DELAY_RANGE[0], d)) : HOVER_DELAY;
	}

	/** Listen on the whole window; returns the function that stops. */
	install(): () => void {
		const over = (e: MouseEvent) => this.onOver(e);
		const out = (e: MouseEvent) => this.onOut(e);
		const key = (e: KeyboardEvent) => this.onKey(e);
		const down = (e: MouseEvent) => {
			const target = e.target as HTMLElement;
			// A press (following a link, say) cancels a popup still waiting to show: the link may be gone by then.
			if (!this.popover?.contains(target)) { window.clearTimeout(this.showTimer); this.over = null; }
			if (!this.popover || this.popover.contains(target)) return;
			if (this.editing && target.closest?.(OWN_LAYERS)) return;
			this.hide();
		};
		document.addEventListener('mouseover', over);
		document.addEventListener('mouseout', out);
		window.addEventListener('keydown', key, true);
		document.addEventListener('mousedown', down, true);
		return () => {
			document.removeEventListener('mouseover', over);
			document.removeEventListener('mouseout', out);
			window.removeEventListener('keydown', key, true);
			document.removeEventListener('mousedown', down, true);
			this.over = null;
			this.hide();
		};
	}

	get isShown(): boolean { return !!this.popover; }
	get isEditing(): boolean { return !!this.editing; }

	private onOver(e: MouseEvent) {
		const target = e.target as HTMLElement | null;
		if (!target?.closest) return;
		if (this.popover?.contains(target)) { window.clearTimeout(this.hideTimer); return; }
		// While a popup is being edited, no other opens over it.
		if (this.editing) return;
		const el = target.closest<HTMLElement>(LINKS);
		if (!el) return;
		if (el === this.shownFor) { window.clearTimeout(this.hideTimer); return; }
		const linktext = linktextOf(el);
		if (!linktext) return;
		this.over = { el, linktext };
		const mode = this.mode();
		if (mode === 'off') return;
		window.clearTimeout(this.showTimer);
		if (e.ctrlKey || e.metaKey) void this.show(el, linktext, e);
		else if (mode === 'hover') this.showTimer = window.setTimeout(() => { if (this.over?.el === el) void this.show(el, linktext, e); }, this.pause());
	}

	private onOut(e: MouseEvent) {
		if (this.editing) return;
		const to = e.relatedTarget as Node | null;
		const from = e.target as HTMLElement;
		const leftLink = this.over && from.closest?.(LINKS) === this.over.el && !(to && this.over.el.contains(to));
		if (leftLink) { window.clearTimeout(this.showTimer); this.over = null; }
		if (!this.popover) return;
		const intoPopover = to && this.popover.contains(to);
		const intoLink = to && this.shownFor?.contains(to);
		if (!intoPopover && !intoLink) {
			window.clearTimeout(this.hideTimer);
			this.hideTimer = window.setTimeout(() => this.hide(), GRACE);
		}
	}

	/**
	 * The keyboard's way to a link's preview: the link at the cursor in `cm` (a [[wikilink]] or [text](note)), shown
	 * beside it as hovering shows it; Escape closes it. False when the cursor is not in a link.
	 */
	previewAtCursor(cm: { state: { selection: { main: { head: number } }; doc: { lineAt(pos: number): { from: number; text: string } } }; domAtPos(pos: number): { node: Node } }): boolean {
		const head = cm.state.selection.main.head;
		const line = cm.state.doc.lineAt(head);
		const at = head - line.from;
		let linktext: string | null = null;
		for (const m of line.text.matchAll(/!?\[\[([^\]|#^]+)[^\]]*\]\]|\[[^\]]*\]\(([^)\s]+)\)/g)) {
			if (at < m.index! || at > m.index! + m[0].length) continue;
			linktext = (m[1] ?? decodeURI(m[2] ?? '')).trim();
		}
		if (!linktext) return false;
		const { node } = cm.domAtPos(head);
		const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : node as HTMLElement;
		if (!el) return false;
		void this.show(el, linktext, null);
		return true;
	}

	private onKey(e: KeyboardEvent) {
		// While editing, Escape is the note's first (a suggestion or Vim may want it): see edit().
		if (this.editing) return;
		if (e.key === 'Escape' && this.popover) { this.hide(); return; }
		// Ctrl/Cmd pressed while resting on a link: show it now.
		if ((e.key === 'Control' || e.key === 'Meta') && this.over && this.mode() !== 'off' && this.shownFor !== this.over.el) {
			if (!this.over.el.isConnected) { this.over = null; return; }
			void this.show(this.over.el, this.over.linktext, null);
		}
	}

	/** The note the hovered link is in, for resolving it (the pane it is in, or the active note). */
	private sourcePathOf(el: HTMLElement): string {
		let path = this.app.workspace.getActiveFile()?.path ?? '';
		this.app.workspace.iterateAllLeaves((leaf) => {
			const view = leaf.view as { containerEl?: HTMLElement; file?: { path: string } | null };
			if (view.containerEl?.contains(el) && view.file) path = view.file.path;
		});
		return path;
	}

	async show(el: HTMLElement, linktext: string, event: MouseEvent | null): Promise<void> {
		this.hide();
		// A link no longer on the page (its note was redrawn, or a click opened another) has no note to resolve it
		// from and no place to show beside: the active note would stand in, and could be the very note it links to.
		if (!el.isConnected) return;
		const sourcePath = this.sourcePathOf(el);
		const bare = linktext.replace(/[#^].*$/, '');
		const dest = bare
			? (el.dataset.hoverLink ? this.app.vault.getFileByPath(bare) : null) ?? this.app.metadataCache.getFirstLinkpathDest(bare, sourcePath)
			: this.app.vault.getFileByPath(sourcePath);
		this.app.workspace.trigger('hover-link', { event, source: 'editor', hoverParent: this, targetEl: el, linktext, sourcePath });
		document.querySelectorAll('.tooltip').forEach((t) => t.remove());
		const pop = document.body.createDiv({ cls: 'hover-popover popover', attr: { role: 'tooltip' } });
		const editable = dest?.extension === 'md' ? dest : null;
		if (editable) this.header(pop, editable, linktext, sourcePath);
		const inner = pop.createDiv({ cls: 'markdown-preview-view markdown-rendered' });
		this.popover = pop;
		this.shownFor = el;
		this.component = new Component();
		this.component.load();
		if (!dest) {
			inner.createDiv({ cls: 'hover-popover-empty', text: `No note called “${bare}” yet. Click the link to make it.` });
		} else {
			// A note (or one of its sections or blocks), a picture or a recording: drawn as its embed would be.
			const subpath = linktext.slice(bare.length);
			// A [data-hover-link] entry inside an embedded database can point to its own host note: preview it cleanly.
			const renderFrom = el.dataset.hoverLink && dest.path === sourcePath && !subpath ? '' : sourcePath;
			const target = `${this.app.metadataCache.fileToLinktext(dest, renderFrom, true)}${subpath}`;
			await MarkdownRenderer.render(this.app, `![[${target}]]`, inner, renderFrom, this.component);
			if (this.popover !== pop) return;
			if (!el.isConnected) { this.hide(); return; }
		}
		this.position(pop, el);
		pop.addEventListener('mouseleave', (e) => {
			if (this.editing) return;
			if (e.relatedTarget && this.shownFor?.contains(e.relatedTarget as Node)) return;
			window.clearTimeout(this.hideTimer);
			this.hideTimer = window.setTimeout(() => this.hide(), GRACE);
		});
		pop.addEventListener('mouseenter', () => window.clearTimeout(this.hideTimer));
		// A link in the popup opens its note, like one in the text; a click elsewhere in a note's text edits it there.
		inner.addEventListener('click', (e) => {
			const target = e.target as HTMLElement;
			const a = target.closest<HTMLElement>('a.internal-link');
			if (!a) {
				const interactive = target.closest('a, button, input, select, textarea, audio, video, [contenteditable], .database-view, .cm-embed-edit');
				if (editable && !interactive && (window.getSelection()?.isCollapsed ?? true)) void this.edit(editable, linktext.slice(linktext.replace(/[#^].*$/, '').length));
				return;
			}
			e.preventDefault();
			void this.app.workspace.openLinkText(a.dataset.href ?? '', dest?.path ?? sourcePath, e.ctrlKey || e.metaKey ? 'tab' : false);
			this.hide();
		});
	}

	/** Below the link, or above it when there is no room; inside the window. */
	private position(pop: HTMLElement, el: HTMLElement) {
		const r = el.getBoundingClientRect();
		const p = pop.getBoundingClientRect();
		const gap = 6;
		let top = r.bottom + gap;
		if (top + p.height > window.innerHeight - 8 && r.top - gap - p.height > 8) top = r.top - gap - p.height;
		const left = Math.max(8, Math.min(r.left, window.innerWidth - p.width - 8));
		pop.setCssStyles({ top: `${Math.max(8, top)}px`, left: `${left}px` });
	}

	/** A note's popup header: its name (drag to move the popup), Edit, and Open in a pane. */
	private header(pop: HTMLElement, file: TFile, linktext: string, sourcePath: string): void {
		const bar = pop.createDiv({ cls: 'hover-popover-header' });
		// The note, and the section or block the link points to.
		const part = linktext.slice(linktext.replace(/[#^].*$/, '').length).replace(/^#\^?|^\^/, '').split('#').filter(Boolean).join(' › ');
		bar.createDiv({ cls: 'hover-popover-title', text: part ? `${file.basename} › ${part}` : file.basename });
		const button = (icon: string, label: string, cls: string, run: () => void) => {
			const b = bar.createEl('button', { cls: `clickable-icon ${cls}`, attr: { 'aria-label': label, type: 'button' } });
			setIcon(b, icon);
			b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); run(); });
		};
		button('pencil', 'Edit here', 'hover-popover-edit', () => { void this.edit(file, linktext.slice(linktext.replace(/[#^].*$/, '').length)); });
		button('maximize-2', 'Open in a pane', 'hover-popover-open', () => {
			this.hide();
			void this.app.workspace.openLinkText(linktext, sourcePath, false);
		});
		button('x', 'Close (Esc)', 'hover-popover-close', () => this.hide());
		// Drag the header to move the popup.
		bar.addEventListener('pointerdown', (e) => {
			if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
			e.preventDefault();
			const r = pop.getBoundingClientRect();
			const dx = e.clientX - r.left;
			const dy = e.clientY - r.top;
			const move = (m: PointerEvent) => {
				const left = Math.max(8 - r.width + 80, Math.min(window.innerWidth - 80, m.clientX - dx));
				const top = Math.max(8, Math.min(window.innerHeight - 40, m.clientY - dy));
				pop.setCssStyles({ left: `${left}px`, top: `${top}px` });
			};
			const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); bar.removeClass('is-dragging'); };
			bar.addClass('is-dragging');
			window.addEventListener('pointermove', move);
			window.addEventListener('pointerup', up);
		});
	}

	/**
	 * Edit the note in the popup: its own pane, outside the layout, opened at the section the link points to. The
	 * popup stays until Escape, a click elsewhere, or a link followed from it.
	 */
	async edit(file: TFile, subpath = ''): Promise<void> {
		const pop = this.popover;
		if (!pop || this.editing) return;
		window.clearTimeout(this.hideTimer);
		const ws = this.app.workspace;
		const leaf = ws.createFloatingLeaf();
		this.editing = leaf;
		pop.addClass('is-editing');
		pop.setAttribute('role', 'dialog');
		pop.setAttribute('aria-label', `Editing ${file.basename}`);
		pop.querySelector('.hover-popover-edit')?.remove();
		const body = pop.createDiv({ cls: 'hover-popover-body' });
		body.appendChild(leaf.containerEl);
		await leaf.openFile(file, { active: false });
		// A locked note whose passphrase was not given opens nothing.
		if (this.editing !== leaf || !(leaf.view instanceof MarkdownView) || leaf.view.file !== file) {
			if (this.editing === leaf) this.hide();
			return;
		}
		pop.querySelector(':scope > .markdown-preview-view')?.remove();
		this.component?.unload();
		this.component = null;
		this.keepInWindow(pop);
		const view = leaf.view;
		if (subpath) view.scrollToSubpath(subpath);
		ws.setActiveLeaf(leaf, { focus: true });
		// Escape closes it, once the note has had its chance (a suggestion, Vim's insert mode).
		pop.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); this.hide(); } });
		// Another pane made active (a link followed, a note opened from the Jetty) or the pane closed: the popup goes.
		const changed = ws.on('active-leaf-change', (l) => { if (this.editing === leaf && l && l !== leaf) this.hide(); });
		const closed = () => { if (this.editing === leaf) { this.editing = null; this.hide(); } };
		leaf.on('detach', closed);
		this.stopWatching = () => { ws.offref(changed); leaf.off('detach', closed); };
	}

	/** Inside the window, as it grows for editing. */
	private keepInWindow(pop: HTMLElement) {
		const p = pop.getBoundingClientRect();
		const left = Math.max(8, Math.min(p.left, window.innerWidth - p.width - 8));
		const top = Math.max(8, Math.min(p.top, window.innerHeight - p.height - 8));
		pop.setCssStyles({ top: `${top}px`, left: `${left}px` });
	}

	hide(): void {
		window.clearTimeout(this.hideTimer);
		window.clearTimeout(this.showTimer);
		this.stopWatching?.();
		this.stopWatching = null;
		// The edited note's pane saves as it closes, and the pane used before becomes the active one again.
		const leaf = this.editing;
		this.editing = null;
		leaf?.detach();
		this.popover?.remove();
		this.popover = null;
		this.shownFor = null;
		this.component?.unload();
		this.component = null;
	}
}
