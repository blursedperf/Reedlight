/**
 * What the Jetty shows: planks (Mod+number), search providers and result actions. Core and plugins add
 * to it; each `add…` returns a function that removes the entry again (plugins call it on unload).
 */
import { Events } from './events';
import type { TFile } from './files';

/** How to open a result: in this pane, a new pane to the right, or below. */
export type OpenWhere = 'current' | 'right' | 'below';

export interface SearchResult {
	/** Unique within its provider. */
	id: string;
	/** Group heading: Notes, Headings, Commands, Authorities, Tags, Settings … */
	type: string;
	title: string;
	detail?: string;
	/** What choosing it does, shown as its tooltip (and read out) rather than beside its title. */
	tip?: string;
	/** Parts of `detail` to highlight (the matched words in a line of text). */
	detailRanges?: [number, number][];
	/**
	 * Lines shown under the title in place of `detail`, each indented by its `depth`: a match with the outline
	 * around it. The row grows to fit them. `match` marks the line found; `ranges` highlight within a line.
	 */
	tree?: SearchResultLine[];
	icon?: string;
	/** Higher is better; providers score their own results. */
	score?: number;
	/** The note it belongs to, if any (for locked-note filtering and note actions). */
	file?: TFile;
	/** Shortcut text to show (commands). */
	hint?: string;
	open?(where: OpenWhere): unknown;
	/** Opening it leaves the Jetty open, back at this row afterwards (a dialog). */
	stay?: boolean;
	/** Its actions, in place of Open, Open to the right and Open below. */
	actions?(): JettyAction[];
	/** What it is set to, and how to change it from its row (a setting). */
	edit?: ResultEdit;
	/** Markdown to insert at the cursor (Shift+Enter): a link or a citation. */
	insert?(): string | null;
	/**
	 * Rows that can be put in another order by dragging: dropping one on another of the same `group` calls the
	 * dragged row's `move` with the index of the row it was dropped on.
	 */
	reorder?: { group: string; index: number; move(to: number): unknown };
}

/**
 * A result with a value, shown at the end of its row and changed there with the Jetty staying open: Enter switches it or
 * shows its choices; ← and → step it. Each change answers the new value in words.
 */
export interface ResultEdit {
	value: string;
	/** Read it again, for a change that takes a moment. */
	read(): string | null;
	toggle?(): string | null;
	choices?(): { title: string; current: boolean; choose(): string | null }[];
	step?(by: 1 | -1): string | null;
}

export interface SearchResultLine { text: string; depth: number; match?: boolean; ranges?: [number, number][] }

export interface SearchQuery {
	/** The text after any prefix. */
	text: string;
	/** Only this group is wanted ("show all"): providers may return more of it. */
	only?: string;
	/** "", ">", "@", "#", "/", "?", "+", ",", or a plugin's own prefix. */
	prefix: string;
}

export type SearchResults = SearchResult[] | { results: SearchResult[]; totals?: Record<string, number> };

export interface SearchProvider {
	id: string;
	title: string;
	/**
	 * Prefixes it answers ("" is the unprefixed search). A plugin may add its own: one character that is not a
	 * letter, digit or one of the Jetty's ("~"); it is then listed in the cheat sheet (`?`) under its title.
	 */
	prefixes: string[];
	/** What the Jetty says when this provider's prefix has nothing yet, or no matches ("Type words to …"). */
	empty?: string;
	/**
	 * Results for the query. A provider may return only its best results with `totals` saying how many
	 * there are in each group, so "show all" can say "12 of 340" without building them all.
	 */
	search(q: SearchQuery): SearchResults | Promise<SearchResults>;
	source?: string;
}

export interface ResultAction {
	id: string;
	title: string;
	icon?: string;
	appliesTo(result: SearchResult): boolean;
	/** Leaves the Jetty open, back at the result (see JettyAction). */
	stay?: boolean;
	run(result: SearchResult): unknown;
	source?: string;
}

/**
 * An action offered for a row (→ or Mod+.), or in a list of actions. It closes the Jetty, unless it `stay`s: then the
 * keyboard goes back to the row it was for, ready for the next (a rename, a due date).
 */
export interface JettyAction { title: string; icon?: string; stay?: boolean; run(): unknown }

export interface JettyRowOptions {
	/** A second line of smaller text, or text after the title. */
	detail?: string | null;
	icon?: string | null;
	/** Shown at the row's end: "overdue", "3×". */
	badge?: string;
	italic?: boolean;
	/** Indent, in levels. */
	level?: number;
	/** The row's actions, offered by → (or Mod+.). */
	actions?: () => JettyAction[];
	/** Extra classes for the row. */
	cls?: string;
	/** A fuller name for screen readers and the tooltip. */
	label?: string;
}

/**
 * What a plank draws with, so its rows look and move like the Jetty's own: ↑↓ between rows, Enter or a click
 * runs one (Mod+Enter: to the right; Shift+Enter: insert), → offers its actions.
 */
export interface JettyPlankUI {
	row(parent: HTMLElement, title: string, run: (where: OpenWhere | 'insert') => unknown, options?: JettyRowOptions): HTMLElement;
	/** A titled section; rows go in the element it returns. */
	section(parent: HTMLElement, title: string, count?: number): HTMLElement;
	/** A line saying there is nothing to show. */
	empty(parent: HTMLElement, text: string): void;
	/** Draw the plank again (keeping the selected row). */
	refresh(): Promise<void>;
	/** A list of actions in place of the plank (Escape goes back). */
	showActions(title: string, actions: JettyAction[]): void;
	/** Close the Jetty (as Escape does). */
	close(): void;
}

export interface JettyPlank {
	id: string;
	title: string;
	icon?: string;
	/** Position for Mod+1 … Mod+9; plugins without one take the next free number, or none. */
	order?: number;
	/**
	 * Fill `el` (called each time the plank is shown). `focus` is what the Jetty opened on, such as the
	 * case name under the cursor for the Authorities plank. Items marked `data-jetty-item` can be reached
	 * with the arrow keys, by where they are drawn (Enter sends one `jetty-choose`); one marked `data-jetty-key` is
	 * found again by that key when the plank is drawn again.
	 *
	 * A plank that waits for something before drawing asks `isCurrent` afterwards, and stops if it is false: the plank
	 * was drawn again, or another shown, in the meantime.
	 */
	render(el: HTMLElement, opts: { focus?: string; ui?: JettyPlankUI; isCurrent?: () => boolean }): void | Promise<void>;
	/** Called when the plank is hidden. */
	hide?(): void;
	source?: string;
}

/** How the user arranged the Jetty's tabs (saved by the app in .ragstone/planks.json). */
export interface PlankArrangement { order: string[]; hidden: string[] }

/** `planks` (in their default order) with those named in `order` first, in that order; the rest keep theirs. */
export function arrangePlanks<T extends { id: string }>(planks: T[], order: string[]): T[] {
	const at = new Map(order.map((id, i) => [id, i]));
	return planks.map((p, i) => ({ p, key: at.has(p.id) ? at.get(p.id)! : order.length + i })).sort((a, b) => a.key - b.key).map((x) => x.p);
}

export class JettyRegistry extends Events {
	planks = new Map<string, JettyPlank>();
	providers = new Map<string, SearchProvider>();
	actions = new Map<string, ResultAction>();

	/** Inside `batch`: 'changed' waits, and fires once at the end if anything changed. */
	private batching = 0;
	private pending = false;

	private changed(): void {
		if (this.batching) this.pending = true;
		else this.trigger('changed');
	}

	/** Make several changes (remove and add planks, rearrange them) that the Jetty redraws for once. */
	batch(f: () => void): void {
		this.batching++;
		try { f(); } finally {
			if (--this.batching === 0 && this.pending) { this.pending = false; this.trigger('changed'); }
		}
	}

	private add<T extends { id: string }>(map: Map<string, T>, item: T): () => void {
		if (map.has(item.id)) throw new Error(`Already registered: ${item.id}`);
		map.set(item.id, item);
		this.changed();
		return () => {
			if (map.get(item.id) === item) map.delete(item.id);
			this.changed();
		};
	}

	addPlank(p: JettyPlank): () => void { return this.add(this.planks, p); }

	/** Open the Jetty on the plank `id` (a plugin's full id: "plugin-id:plank"). */
	showPlank(id: string): void { this.trigger('show-plank', id); }

	/** Open the Jetty with `text` in its search ("~" for a plugin's own prefix, ready to type after). */
	search(text: string): void { this.trigger('search', text); }

	/** Draw the plank `id` again if it is the one shown (its data changed). */
	refreshPlank(id: string): void { this.trigger('refresh-plank', id); }
	addSearchProvider(p: SearchProvider): () => void { return this.add(this.providers, p); }
	addResultAction(a: ResultAction): () => void { return this.add(this.actions, a); }

	/** Planks in Mod+number order: those with an order first, then the rest by when they were added. */
	/** The user's arrangement of the tabs: plank ids in the order chosen, and the ids not shown as tabs. */
	arrangement: PlankArrangement = { order: [], hidden: [] };

	setArrangement(a: PlankArrangement): void {
		this.arrangement = {
			order: [...new Set(a.order)],
			hidden: [...new Set(a.hidden)],
		};
		this.changed();
	}

	/** Show the plank `id` as a tab, or hide it (saved with the trove's arrangement, as from Arrange planks). */
	setPlankShown(id: string, shown: boolean): void { this.trigger('set-plank-shown', id, shown); }

	/** Every plank, shown or not: in the order chosen, then the rest in their default order. */
	allPlanks(): JettyPlank[] {
		const all = [...this.planks.values()];
		const byDefault = [...all.filter((p) => p.order !== undefined).sort((a, b) => a.order! - b.order!), ...all.filter((p) => p.order === undefined)];
		return arrangePlanks(byDefault, this.arrangement.order);
	}

	/** The planks shown as tabs (Mod+1 … Mod+9), in order. A hidden plank can still be opened by its id. */
	orderedPlanks(): JettyPlank[] {
		const hidden = new Set(this.arrangement.hidden);
		return this.allPlanks().filter((p) => !hidden.has(p.id));
	}

	actionsFor(r: SearchResult): ResultAction[] {
		return [...this.actions.values()].filter((a) => { try { return a.appliesTo(r); } catch { return false; } });
	}
}
