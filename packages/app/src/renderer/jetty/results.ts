/** The Jetty's search: its results and a result's actions, the search prefixes, and choosing a result. */
import {
	type OpenWhere, type SearchResult,
	Menu, Notice, Platform, TFile, groupResults, isPluginPrefix, mergeResults, parsePrefix, pointerMoved, setIcon,
} from '@ragstone/api';
import { noteActions } from './actions';
import { actionsHint, opensBeside } from './planks/common';
import type { ActionItem, Jetty } from './jetty';
import { appendMarked, renderTree, revealInList } from './render';
import { syncScrollFades } from './sizing';

type Where = OpenWhere | 'insert';

/** What to say when a prefix has nothing yet. */
const EMPTY: Record<string, string> = {
	'': 'No matches.',
	'>': 'No commands match.',
	'@': 'No authorities in this note match.',
	'#': 'No folders or tags match.',
	'/': 'No headings in this note match.',
	'?': 'No shortcuts match.',
	'+': 'Type the new note\'s name, then Enter (→ to choose where it goes).',
	',': 'No settings match.',
};

const PREFIX_LABEL: Record<string, string> = { '': 'All', '>': 'Commands', '@': 'Authorities', '#': 'Folders & tags', '/': 'Headings', '?': 'Shortcuts', '+': 'New note', ',': 'Settings' };

/** The Jetty's result list: what is shown, which row is chosen, and a result's actions in place of the list. */
export class JettyResults {
	constructor(private readonly jetty: Jetty) {}

	/** Results in display order, or the actions of one result. */
	items: SearchResult[] = [];
	actions: ActionItem[] | null = null;
	allActions: ActionItem[] | null = null;
	savedQuery: string | null = null;
	actionsOf: SearchResult | null = null;
	selected = 0;
	/** The chosen row was gone to with the arrows or changed, not only offered first as the search was typed. */
	onRow = false;
	/** The heading of a list of a setting's choices, in place of "Actions for …". */
	private choosing: string | null = null;
	/** The row being dragged to reorder a list, while it is. */
	dragged: SearchResult | null = null;

	/** Open a menu of search prefixes at the prefix pill, for mouse discoverability. */
	showPrefixMenu(): void {
		const menu = new Menu();
		const pick = (prefix: string) => () => {
			this.jetty.only = null;
			this.jetty.custom = null;
			this.actions = null;
			this.allActions = null;
			this.savedQuery = null;
			this.actionsOf = null;
			this.jetty.inputEl.value = prefix;
			void this.update();
			this.jetty.inputEl.focus();
		};
		const entries: [string, string][] = [
			['', 'All'],
			['>', '>  Commands'],
			['#', '#  Folders & tags'],
			['/', '/  Headings'],
			['@', '@  Authorities'],
			['+', '+  New note'],
			[',', ',  Settings'],
		];
		for (const pre of [...new Set(this.pluginPrefixes())]) {
			const title = this.providerFor(pre)?.title ?? 'Plugin';
			entries.push([pre, `${pre}  ${title}`]);
		}
		entries.push(['?', '?  Shortcuts']);
		for (const [pre, label] of entries) {
			menu.addItem((i) => i.setTitle(label).onClick(pick(pre)));
		}
		const r = this.jetty.prefixEl.getBoundingClientRect();
		menu.onHide(() => { if (this.jetty.opened && !this.jetty.el.contains(document.activeElement)) this.jetty.focusZone('input'); });
		menu.showAtPosition({ x: r.left, y: r.bottom + 2 });
		// The keyboard goes to the mode in use, so Enter chooses.
		const now = Math.max(0, entries.findIndex(([pre]) => pre === this.jetty.inputEl.value.slice(0, 1)));
		menu.dom.querySelectorAll<HTMLElement>('.menu-item')[now]?.focus();
	}

	/** Let `el` (result `r`) be dragged onto rows of the same group to put the list in another order. */
	reorderable(el: HTMLElement, r: SearchResult): void {
		const ro = r.reorder!;
		el.draggable = true;
		el.addClass('is-reorderable');
		el.addEventListener('dragstart', (e) => {
			this.dragged = r;
			e.dataTransfer?.setData('text/x-ragstone-reorder', `${ro.group}:${ro.index}`);
			if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
			el.addClass('is-dragging');
		});
		el.addEventListener('dragend', () => { this.dragged = null; el.removeClass('is-dragging'); });
		el.addEventListener('dragover', (e) => {
			if (!this.dragged?.reorder || this.dragged.reorder.group !== ro.group || this.dragged === r) return;
			e.preventDefault();
			if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
			el.addClass('is-drop-target');
		});
		el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget as Node | null)) el.removeClass('is-drop-target'); });
		el.addEventListener('drop', (e) => {
			el.removeClass('is-drop-target');
			const from = this.dragged;
			this.dragged = null;
			if (!from?.reorder || from.reorder.group !== ro.group || from === r) return;
			e.preventDefault();
			void Promise.resolve(from.reorder.move(ro.index)).catch((err: unknown) => new Notice(err instanceof Error ? err.message : String(err)));
		});
	}

	/** Show the plank (empty input) or search the providers for the prefix. */
	async update(): Promise<void> {
		const q = parsePrefix(this.jetty.inputEl.value, this.pluginPrefixes());
		this.jetty.prefixEl.setText(this.jetty.only ?? PREFIX_LABEL[q.prefix] ?? this.providerFor(q.prefix)?.title ?? '');
		this.jetty.prefixEl.toggleClass('is-filtered', q.prefix !== '' || !!this.jetty.only);
		// The list shows results, not the plank: its tab then marks only where clearing the search goes back to.
		this.jetty.tabsEl.toggleClass('is-searching', !!(this.actions || this.jetty.custom || q.prefix || q.text));
		if (this.actions) { this.renderActions(); return; }
		if (this.jetty.custom) {
			const words = this.jetty.inputEl.value.toLowerCase().split(/\s+/).filter(Boolean);
			this.items = this.jetty.custom.items.filter((r) => words.every((w) => `${r.title} ${r.detail ?? ''}`.toLowerCase().includes(w)));
			this.jetty.prefixEl.setText(this.jetty.custom.title);
			this.jetty.prefixEl.addClass('is-filtered');
			this.selected = 0;
			this.renderResults([{ type: this.jetty.custom.title, items: this.items, total: this.items.length }], '');
			return;
		}
		if (!q.prefix && !q.text) {
			this.jetty.resultsEl.setAttribute('hidden', '');
			this.jetty.plankEl.removeAttribute('hidden');
			this.jetty.inputEl.setAttribute('aria-expanded', 'false');
			this.jetty.inputEl.removeAttribute('aria-activedescendant');
			this.items = [];
			// Entering a plank (opening the Jetty, choosing a plank, clearing the search) starts at its top, not where
			// this or another plank was left.
			this.jetty.plankEl.scrollTop = 0;
			await this.jetty.renderPlank();
			return;
		}
		const seq = ++this.jetty.seq;
		const providers = [...this.jetty.app.jetty.providers.values()].filter((p) => p.prefixes.includes(q.prefix));
		const only = this.jetty.only ?? undefined;
		const lists = await Promise.all(providers.map(async (p) => {
			try { return await p.search({ ...q, only }); } catch { console.error(`Jetty search provider ${p.id} failed`); return []; }
		}));
		if (seq !== this.jetty.seq || !this.jetty.opened) return;
		const merged = mergeResults(lists);
		// Locked notes never reach the results, whichever provider found them.
		let all = merged.results.filter((r) => !(r.file && this.jetty.app.isLocked(r.file)));
		if (only) all = all.filter((r) => r.type === only);
		const groups = groupResults(all, only || q.prefix ? 200 : 5, merged.totals);
		// A "show all" row closes each group that has more.
		this.items = [];
		for (const g of groups) {
			this.items.push(...g.items);
			if (!only && g.total > g.items.length) {
				const more: SearchResult = { id: `jetty:more:${g.type}`, type: g.type, title: `Show all ${g.total}`, icon: 'chevrons-down', open: () => this.showAll(g.type) };
				g.items = [...g.items, more];
				this.items.push(more);
			}
		}
		this.selected = 0;
		this.renderResults(groups, q.prefix);
	}

	/** The search's placeholder and label: the Jetty's prefixes, then those plugins add ("~"). */
	describePrefixes(): void {
		const extra = [...new Set(this.pluginPrefixes())];
		this.jetty.inputEl.placeholder = `Search, or type ${['>', '#', '/', '@', '+', ',', ...extra, '?'].join(' ')}`;
		const theirs = extra.map((p) => `, ${p} for ${(this.providerFor(p)?.title ?? 'a plugin').toLowerCase()}`).join('');
		this.jetty.inputEl.setAttribute('aria-label', `Search notes, commands and more. Type > for commands, # for folders and tags, / for headings, a comma for settings${theirs}, ? for shortcuts.`);
	}

	/** Prefixes plugins' search providers answer ("~"), besides the Jetty's own. */
	pluginPrefixes(): string[] {
		return [...this.jetty.app.jetty.providers.values()].flatMap((p) => p.prefixes.filter(isPluginPrefix));
	}

	/** The plugin provider answering a prefix of its own, for its label and what to say with nothing found. */
	providerFor(prefix: string) {
		return isPluginPrefix(prefix) ? [...this.jetty.app.jetty.providers.values()].find((p) => p.prefixes.includes(prefix)) : undefined;
	}

	emptyText(prefix: string): string {
		return EMPTY[prefix] ?? this.providerFor(prefix)?.empty ?? 'No matches.';
	}

	renderResults(groups: ReturnType<typeof groupResults>, prefix: string): void {
		this.jetty.plankEl.setAttribute('hidden', '');
		this.jetty.resultsEl.removeAttribute('hidden');
		this.jetty.resultsEl.empty();
		this.jetty.resultsEl.setAttribute('aria-label', 'Results');
		this.jetty.inputEl.setAttribute('aria-expanded', 'true');
		let i = 0;
		for (const g of groups) {
			// Full-text matches keep the matching line under the note's name: two lines for every row of that group.
			const group = this.jetty.resultsEl.createDiv({ cls: `jetty-group${g.type === 'In notes' ? ' mod-two-line' : ''}`, attr: { role: 'group', 'aria-label': g.type } });
			const head = group.createDiv({ cls: 'jetty-group-title', attr: { 'aria-hidden': 'true' } });
			head.createSpan({ text: g.type });
			const shown = g.items.filter((r) => !r.id.startsWith('jetty:more:')).length;
			if (g.total > shown) head.createSpan({ cls: 'jetty-group-more', text: `${shown} of ${g.total}` });
			for (const r of g.items) {
				const el = this.renderOption(group, i++, r.title, r.tree ? undefined : r.detail, r.icon, r.hint, r.detailRanges);
				if (r.edit) el.createSpan({ cls: `jetty-badge jetty-option-value${r.edit.step ? ' mod-step' : ''}`, text: r.edit.value });
				if (r.tip) { el.title = r.tip; el.setAttribute('aria-description', r.tip); }
				if (r.detailRanges?.length && !r.tree) el.addClass('mod-two-line');
				if (r.tree) renderTree(el, r.tree);
				if (r.id.startsWith('jetty:more:')) el.addClass('is-more');
				if (r.reorder) this.reorderable(el, r);
			}
		}
		if (!this.items.length) this.jetty.resultsEl.createDiv({ cls: 'jetty-empty', text: this.emptyText(prefix) });
		this.jetty.resultsEl.scrollTop = 0;
		this.select(0, false); // the first row is in view: no need to make the browser lay out to scroll
		syncScrollFades(this.jetty);
		const n = this.items.length;
		this.jetty.liveEl.setText(n ? `${n} result${n === 1 ? '' : 's'}` : this.emptyText(prefix));
	}

	renderOption(parent: HTMLElement, i: number, title: string, detail?: string, icon?: string, hint?: string, ranges?: [number, number][]): HTMLElement {
		const opt = parent.createDiv({ cls: 'jetty-option', attr: { role: 'option', id: `jetty-opt-${i}`, 'aria-selected': 'false' } });
		if (icon) setIcon(opt.createSpan({ cls: 'jetty-option-icon' }), icon);
		else if (icon === '') opt.createSpan({ cls: 'jetty-option-icon mod-none' });
		const text = opt.createDiv({ cls: 'jetty-option-text' });
		text.createDiv({ cls: 'jetty-option-title', text: title });
		if (detail) appendMarked(text.createDiv({ cls: 'jetty-option-detail' }), detail, ranges ?? []);
		if (hint) opt.createEl('kbd', { cls: 'jetty-option-hint keycap', text: hint });
		opt.addEventListener('mousemove', (e) => { if (pointerMoved(e) && this.selected !== i) this.select(i, false); });
		opt.addEventListener('click', (e) => { this.select(i); this.choose(this.whereFor(e)); });
		// Right-click: a result's actions as a menu (not in a list of actions, which is already one).
		opt.addEventListener('contextmenu', (e) => {
			const r = this.actions ? null : this.items[i];
			if (!r || r.id.startsWith('jetty:more:')) { e.preventDefault(); return; }
			this.select(i, false);
			this.showMenu(e, this.resultActions(r));
		});
		return opt;
	}

	select(i: number, scroll = true): void {
		const count = this.actions ? this.actions.length : this.items.length;
		if (!count) { this.jetty.inputEl.removeAttribute('aria-activedescendant'); return; }
		const prev = this.jetty.resultsEl.querySelector<HTMLElement>('.jetty-option.is-selected');
		this.selected = Math.max(0, Math.min(count - 1, i));
		const next = document.getElementById(`jetty-opt-${this.selected}`);
		if (prev && prev !== next) {
			prev.removeClass('is-selected');
			prev.setAttribute('aria-selected', 'false');
			prev.querySelector('.jetty-more-hint')?.remove();
		}
		if (next && this.jetty.resultsEl.contains(next)) {
			next.addClass('is-selected');
			next.setAttribute('aria-selected', 'true');
			if (!next.querySelector('.jetty-more-hint') && this.offersActions(this.items[this.selected])) actionsHint(next, () => { this.showActions(); });
			if (scroll) revealInList(this.jetty.resultsEl, next);
		}
		this.jetty.inputEl.setAttribute('aria-activedescendant', `jetty-opt-${this.selected}`);
		this.jetty.resultsEl.setAttribute('aria-activedescendant', `jetty-opt-${this.selected}`);
	}

	/** Whether a result says it has actions. A command's are only ways to run it, so it doesn't. */
	private offersActions(r: SearchResult | undefined): boolean {
		if (!r || this.actions || r.type === 'Commands' || r.edit?.step || r.id.startsWith('jetty:more:')) return false;
		return !!(r.open || r.file || r.insert) || this.jetty.app.jetty.actionsFor(r).length > 0;
	}

	whereFor(e: KeyboardEvent | MouseEvent): Where {
		if (e.shiftKey) return 'insert';
		if (Platform.isMacOS ? e.metaKey : e.ctrlKey) return 'right';
		if (e.altKey) return 'below';
		return 'current';
	}

	/** Enter (and variants) on the selected result or action. */
	choose(where: Where): void {
		if (this.actions) {
			const a = this.actions[this.selected];
			if (!a) return;
			if (a.stay) { void this.stayAnd(a); return; }
			this.jetty.close();
			void Promise.resolve(a.run()).catch((e: unknown) => new Notice(e instanceof Error ? e.message : String(e)));
			return;
		}
		const r = this.items[this.selected];
		if (!r) return;
		if (r.id.startsWith('jetty:more:')) { this.showAll(r.type); return; }
		if (where === 'insert') {
			const text = r.insert?.() ?? null;
			if (!text) { new Notice(`“${r.title}” cannot be inserted as a link.`); return; }
			this.jetty.insertText(text);
			return;
		}
		if (r.edit && where === 'current') {
			if (r.edit.toggle) { void this.jetty.keepingRow(() => this.changed(r, r.edit!.toggle!())); return; }
			if (r.edit.choices) { this.showChoices(r); return; }
		}
		if (!r.open) return;
		if (r.stay) { void this.jetty.keepingRow(() => r.open!(where)); return; }
		// Beside this note, or below: the list stays for the next.
		if (r.file && opensBeside(where)) { void this.jetty.keepingRow(() => r.open!(where)).catch((e: unknown) => new Notice(e instanceof Error ? e.message : String(e))); return; }
		if (!this.jetty.custom?.stay) this.jetty.close();
		void Promise.resolve(r.open(where)).catch((e: unknown) => new Notice(e instanceof Error ? e.message : String(e)));
	}

	/** A result was changed from its row: show what it is now, and again in a moment for a change that takes one (a theme). */
	private changed(r: SearchResult, value: string | null): void {
		const show = (v: string | null) => {
			if (v === null || !r.edit) return;
			r.edit.value = v;
			const i = this.actions ? -1 : this.items.findIndex((x) => x.id === r.id && x.type === r.type);
			if (i < 0) return;
			this.items[i]!.edit!.value = v;
			document.getElementById(`jetty-opt-${i}`)?.querySelector('.jetty-option-value')?.setText(v);
		};
		show(value);
		if (value !== null) this.jetty.liveEl.setText(`${r.title}: ${value}`);
		window.clearTimeout(this.settling);
		this.settling = window.setTimeout(() => { if (this.jetty.opened) show(r.edit?.read() ?? null); }, 400);
	}
	private settling = 0;

	/** Move the chosen row's slider one step. False if it has none, or the key still belongs to the search field. */
	steps(by: 1 | -1): boolean {
		const r = this.actions || this.jetty.resultsEl.hasAttribute('hidden') ? undefined : this.items[this.selected];
		if (!r?.edit?.step) return false;
		const { inputEl } = this.jetty;
		const atEnd = inputEl.selectionStart === inputEl.value.length && inputEl.selectionEnd === inputEl.value.length;
		if (!this.onRow && document.activeElement === inputEl && !(by === 1 && atEnd)) return false;
		this.onRow = true;
		this.changed(r, r.edit.step(by));
		return true;
	}

	/** A setting's choices in place of the results, the one it is set to chosen; Esc or ← goes back to its row. */
	private showChoices(r: SearchResult): void {
		const choices = r.edit!.choices!();
		if (!choices.length) return;
		this.choosing = r.title;
		this.showList(r, choices.map((c) => ({ title: c.title, icon: c.current ? 'check' : '', stay: true, run: () => this.changed(r, c.choose()) })));
		this.select(Math.max(0, choices.findIndex((c) => c.current)));
	}

	/** Every result of one group. Esc returns to all groups. */
	showAll(type: string): void {
		this.jetty.only = type;
		void this.update();
		this.jetty.liveEl.setText(`All ${type}`);
	}

	/** → or Mod+.: the actions for the selected result. */
	showActions(): boolean {
		const r = this.items[this.selected];
		if (!r || this.actions || r.id.startsWith('jetty:more:')) return false;
		const list = this.resultActions(r);
		if (!list.length) return false;
		this.choosing = null;
		this.showList(r, list);
		return true;
	}

	/** Show a list to choose from in place of the results; what is typed narrows it. */
	private showList(of: SearchResult, list: ActionItem[]): void {
		this.savedQuery = this.jetty.inputEl.value;
		this.jetty.inputEl.value = '';
		this.allActions = list;
		this.actions = list;
		this.actionsOf = of;
		this.renderActions();
		this.jetty.focusZone('input');
	}

	/**
	 * A right-click menu of `items` at the mouse: the same actions → offers. The keyboard comes back to the Jetty
	 * when it closes.
	 */
	showMenu(e: MouseEvent, items: ActionItem[]): void {
		e.preventDefault();
		e.stopPropagation();
		if (!items.length) return;
		const menu = new Menu();
		for (const a of items) menu.addItem((i) => i.setTitle(a.title).setIcon(a.icon ?? null).onClick(() => { void a.run(); }));
		menu.onHide(() => { if (this.jetty.opened && !this.jetty.el.contains(document.activeElement)) this.jetty.focusZone(this.jetty.plankEl.hasAttribute('hidden') ? 'input' : 'plank'); });
		menu.showAtMouseEvent(e);
	}

	/** What can be done with a result: open it here, to the right or below; a note's actions; plugins' actions. */
	resultActions(r: SearchResult): ActionItem[] {
		if (r.actions) return [...r.actions(), ...this.jetty.app.jetty.actionsFor(r).map((a) => ({ title: a.title, icon: a.icon, stay: a.stay, run: () => a.run(r) }))];
		const list: ActionItem[] = [];
		if (r.open) {
			list.push({ title: 'Open', icon: 'arrow-right', run: () => r.open!('current') });
			list.push({ title: 'Open to the right', icon: 'separator-vertical', stay: !!r.file && opensBeside('right'), run: () => r.open!('right') });
			list.push({ title: 'Open below', icon: 'separator-horizontal', stay: !!r.file && opensBeside('below'), run: () => r.open!('below') });
		}
		// A note: everything that can be done to it (file commands, links, plugins' file actions).
		if (r.file instanceof TFile) list.push(...noteActions(this.jetty.app, this.jetty, r.file).filter((a) => !/^Open( to the right| below)?$/.test(a.title)));
		const targetCm = this.jetty.targetEditor;
		if (r.insert?.()) list.push({ title: 'Insert as a link', icon: 'link', run: () => { const cm = targetCm?.dom.isConnected ? targetCm : this.jetty.targetEditor; const t = r.insert!(); if (cm && t) { cm.dispatch(cm.state.replaceSelection(t)); cm.focus(); } } });
		for (const a of this.jetty.app.jetty.actionsFor(r)) list.push({ title: a.title, icon: a.icon, stay: a.stay, run: () => a.run(r) });
		return list;
	}

	renderActions(): void {
		const list = this.actions ?? [];
		this.jetty.plankEl.setAttribute('hidden', '');
		this.jetty.resultsEl.removeAttribute('hidden');
		this.jetty.resultsEl.empty();
		const title = this.actionsOf?.edit && this.choosing ? this.choosing : `Actions for ${this.actionsOf?.title ?? ''}`;
		this.jetty.resultsEl.setAttribute('aria-label', title);
		const group = this.jetty.resultsEl.createDiv({ cls: 'jetty-group', attr: { role: 'group', 'aria-label': title } });
		const head = group.createDiv({ cls: 'jetty-group-title', attr: { 'aria-hidden': 'true' } });
		head.createSpan({ text: title });
		head.createSpan({ cls: 'jetty-group-more', text: '← back' });
		list.forEach((a, i) => this.renderOption(group, i, a.title, undefined, a.icon));
		if (!list.length) group.createDiv({ cls: 'jetty-empty', text: 'Nothing matches.' });
		this.select(0);
		syncScrollFades(this.jetty);
		this.jetty.liveEl.setText(`${title}: ${list.length} ${this.choosing ? 'choices' : 'actions'}`);
	}

	/** Run an action that stays: back to its row first, so a dialog it opens gives the keyboard back to that row. */
	private async stayAnd(a: ActionItem): Promise<void> {
		await this.leaveActions();
		try { await this.jetty.keepingRow(() => a.run()); } catch (e) { new Notice(e instanceof Error ? e.message : String(e)); }
	}

	async leaveActions(): Promise<void> {
		const of = this.actionsOf;
		const prevQuery = this.savedQuery;
		this.actions = null;
		this.allActions = null;
		this.savedQuery = null;
		this.actionsOf = null;
		this.choosing = null;
		this.onRow = true;
		if (prevQuery !== null) this.jetty.inputEl.value = prevQuery;
		if (of?.id === 'jetty:plank') {
			await this.jetty.leaveActionList();
			return;
		}
		await this.update();
		this.select(Math.max(0, this.items.findIndex((r) => r.id === of?.id && r.type === of?.type)));
	}
}
