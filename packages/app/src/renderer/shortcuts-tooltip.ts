/**
 * Context-aware shortcuts tooltip: a command (`app:context-shortcuts`, default Mod+Shift+/)
 * that inspects what is open plus where the mouse pointer or editor caret sits, and shows a
 * compact floating tooltip of the shortcuts available right there.
 */
import { type App, MarkdownView, Platform, contextPlank, formatHotkey, setIcon } from '@ragstone/api';
import type { Jetty } from './jetty/jetty';
import { keyboardRegion } from './keyboard-lead';
import { type ShortcutContextSnapshot, type ShortcutRegion, buildContextShortcuts } from './shortcuts-context';

interface AnchorPoint {
	x: number;
	y: number;
}

export class ShortcutsTooltip {
	private el: HTMLElement | null = null;
	private lastPointer: { x: number; y: number; target: Element | null } | null = null;
	private detach: (() => void)[] = [];

	constructor(private app: App, private jetty: Jetty) {
		const onMove = (e: PointerEvent) => {
			const el = e.target instanceof Element ? e.target : null;
			this.lastPointer = { x: e.clientX, y: e.clientY, target: el };
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape' && this.el) {
				e.preventDefault();
				e.stopPropagation();
				this.hide();
			}
		};
		const onDown = (e: MouseEvent) => {
			if (!this.el) return;
			const t = e.target as Node | null;
			if (t && this.el.contains(t)) return;
			this.hide();
		};
		window.addEventListener('pointermove', onMove, { passive: true });
		window.addEventListener('keydown', onKey, true);
		document.addEventListener('mousedown', onDown, true);
		const leafRef = app.workspace.on('active-leaf-change', () => this.hide());
		this.detach.push(
			() => window.removeEventListener('pointermove', onMove),
			() => window.removeEventListener('keydown', onKey, true),
			() => document.removeEventListener('mousedown', onDown, true),
			() => app.workspace.offref(leafRef),
		);
	}

	get isOpen(): boolean { return !!this.el; }

	toggle(): void {
		if (this.el) this.hide();
		else this.show();
	}

	hide(): void {
		this.el?.remove();
		this.el = null;
	}

	/** Inspect what is open, focused, and hovered; build and display the tooltip near the caret or pointer. */
	show(): void {
		this.hide();
		const { snapshot, anchor } = this.detectContext();
		const built = buildContextShortcuts(snapshot);

		const pop = document.body.createDiv({
			cls: 'shortcuts-tooltip',
			attr: { role: 'tooltip', 'aria-label': `Available shortcuts: ${built.heading}`, 'data-region': snapshot.region },
		});
		const head = pop.createDiv({ cls: 'shortcuts-tooltip-head' });
		const titleWrap = head.createDiv({ cls: 'shortcuts-tooltip-title' });
		setIcon(titleWrap.createSpan({ cls: 'shortcuts-tooltip-icon' }), 'keyboard');
		titleWrap.createSpan({ text: built.heading });
		const closeBtn = head.createEl('button', { cls: 'clickable-icon shortcuts-tooltip-close', attr: { type: 'button', 'aria-label': 'Close shortcuts tooltip' } });
		setIcon(closeBtn, 'x');
		closeBtn.addEventListener('click', () => this.hide());

		const body = pop.createDiv({ cls: 'shortcuts-tooltip-body' });
		for (const g of built.groups) {
			const sec = body.createDiv({ cls: 'shortcuts-tooltip-group' });
			sec.createDiv({ cls: 'shortcuts-tooltip-group-title', text: g.title });
			for (const item of g.items) {
				const row = sec.createDiv({ cls: 'shortcuts-tooltip-row' });
				row.createSpan({ cls: 'shortcuts-tooltip-label', text: item.label });
				row.createEl('kbd', { cls: 'shortcuts-tooltip-key keycap', text: item.keys });
			}
		}

		const foot = pop.createDiv({ cls: 'shortcuts-tooltip-foot' });
		const allBtn = foot.createEl('button', { cls: 'shortcuts-tooltip-all', text: 'All shortcuts…', attr: { type: 'button' } });
		allBtn.addEventListener('click', () => {
			this.hide();
			this.jetty.open({ query: '?' });
		});

		this.el = pop;
		this.place(pop, anchor);
	}

	private place(pop: HTMLElement, anchor: AnchorPoint): void {
		const margin = 12;
		const r = pop.getBoundingClientRect();
		let left = anchor.x + 12;
		let top = anchor.y + 12;
		if (left + r.width > window.innerWidth - margin) left = anchor.x - r.width - 12;
		if (top + r.height > window.innerHeight - margin) top = anchor.y - r.height - 12;
		left = Math.max(margin, Math.min(window.innerWidth - r.width - margin, left));
		top = Math.max(margin, Math.min(window.innerHeight - r.height - margin, top));
		pop.style.left = `${Math.round(left)}px`;
		pop.style.top = `${Math.round(top)}px`;
	}

	private keyOf(id: string): string | null {
		const cmd = this.app.commands.findCommand(id);
		if (!cmd) return null;
		const hk = this.app.commands.hotkeysFor(cmd)[0];
		return hk ? formatHotkey(hk) : null;
	}

	private detectContext(): { snapshot: ShortcutContextSnapshot; anchor: AnchorPoint } {
		const activeEl = document.activeElement instanceof Element ? document.activeElement : null;
		const hoverEl = this.lastPointer?.target?.isConnected ? this.lastPointer.target : null;
		const fallbackAnchor: AnchorPoint = this.lastPointer
			? { x: this.lastPointer.x, y: this.lastPointer.y }
			: { x: Math.round(window.innerWidth / 2 - 150), y: 80 };
		const rectAnchor = (el: Element | null): AnchorPoint => {
			if (!el) return fallbackAnchor;
			const r = el.getBoundingClientRect();
			return r.width || r.height ? { x: r.left + Math.min(r.width, 160), y: r.bottom } : fallbackAnchor;
		};

		const hasMultiplePanes = this.app.workspace.rootTabs().length > 1;
		const make = (region: ShortcutRegion, anchor: AnchorPoint, extra: Partial<ShortcutContextSnapshot> = {}) => ({
			snapshot: {
				region,
				isMac: Platform.isMacOS,
				jettyIsSidebar: this.jetty.isSidebar,
				hasMultiplePanes,
				keyOf: (id: string) => this.keyOf(id),
				...extra,
			},
			anchor,
		});

		// 1. Hovered tab bar (explicit pointer context).
		const hoveredTabBar = hoverEl?.closest('.workspace-tab-header-container');
		if (hoveredTabBar) return make('tab-bar', fallbackAnchor);

		// 2. Focused or hovered pinned plank sidebar.
		const region = keyboardRegion(activeEl);
		const pinnedEl = (region?.matches('.jetty-pinned-sidebar') ? region : null) ?? hoverEl?.closest<HTMLElement>('.jetty-pinned-sidebar');
		if (pinnedEl && !pinnedEl.hasAttribute('hidden') && !pinnedEl.hasClass('is-collapsed')) {
			const activeTab = pinnedEl.querySelector<HTMLElement>('.jetty-pinned-tab.is-active');
			const plankId = activeTab?.dataset.plank ?? null;
			const plank = plankId ? this.app.jetty.planks.get(plankId) : null;
			const anchor = activeEl && pinnedEl.contains(activeEl) ? rectAnchor(activeEl) : fallbackAnchor;
			return make('pinned-plank', anchor, { plankId, plankTitle: plank?.title ?? null });
		}

		// 3. Focused or hovered Jetty (or open peek Jetty).
		const inJetty = region === this.jetty.el;
		const hoverJetty = !!(hoverEl && this.jetty.el.contains(hoverEl));
		if (this.jetty.isOpen && (inJetty || hoverJetty || (this.jetty.mode === 'peek' && !this.jetty.isSidebar))) {
			const resultsEl = this.jetty.el.querySelector<HTMLElement>('.jetty-results');
			const searching = !!resultsEl && !resultsEl.hasAttribute('hidden');
			const anchor = inJetty ? rectAnchor(activeEl) : fallbackAnchor;
			if (searching) return make('jetty-search', anchor);
			const plankId = this.jetty.shownPlankId ?? this.jetty.activePlankId;
			const plank = plankId ? this.app.jetty.planks.get(plankId) : null;
			return make('jetty-plank', anchor, { plankId, plankTitle: plank?.title ?? null });
		}

		// 4. Active view context (caret-aware for Markdown editor).
		const leaf = this.app.workspace.activeLeaf;
		const view = leaf?.view;
		if (view instanceof MarkdownView) {
			if (view.getMode() === 'preview') {
				return make('reading', this.lastPointer ? fallbackAnchor : rectAnchor(view.containerEl.querySelector('.view-header')));
			}
			const cm = view.editor.cm;
			const sel = cm.state.selection.main;
			const coords = cm.coordsAtPos(sel.head);
			const caretAnchor: AnchorPoint = coords ? { x: coords.left, y: coords.bottom } : fallbackAnchor;

			// Table widget focused/hovered, or caret on a Markdown table line.
			const tableEl = activeEl?.closest('.cm-table-widget') ?? hoverEl?.closest('.cm-table-widget');
			const line = cm.state.doc.lineAt(sel.head);
			if (tableEl || /^\s*\|.*\|/.test(line.text)) {
				return make('editor-table', tableEl ? rectAnchor(activeEl?.closest('td, th') ?? tableEl) : caretAnchor);
			}

			// Citation / footnote context at caret.
			const ctx = contextPlank(line.text, sel.head - line.from);
			if (ctx?.plank === 'cite' || ctx?.plank === 'authorities') {
				return make('editor-citation', caretAnchor);
			}

			// Non-empty text selection.
			if (!sel.empty) return make('editor-selection', caretAnchor);

			return make('editor', caretAnchor);
		}

		const type = view?.getViewType();
		if (type === 'pdf') return make('pdf', fallbackAnchor);
		if (type === 'media' || type === 'audio' || type === 'video') return make('media', fallbackAnchor);
		return make('workspace', fallbackAnchor);
	}

	destroy(): void {
		this.hide();
		for (const d of this.detach) d();
		this.detach = [];
	}
}
