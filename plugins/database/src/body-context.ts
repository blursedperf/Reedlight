/**
 * What a database's parts (its toolbar, editors, table and board, in files of their own) use of the database they
 * are drawn in: its state and the things they ask it to do. DatabaseBody (view.ts) is the one that implements it.
 */
import type { App, PropertyType } from '@reedlight/api';
import type { Base, Group, ViewSpec } from './base';
import type { Row } from './expr';
import type { CellEditor } from './cell-editor';
import type { FilterEditor } from './filter-editor';
import type { BaseSource, BodyOptions } from './view';

export interface BodyContext {
	readonly app: App;
	/** Where its settings come from and go. */
	readonly source: BaseSource;
	readonly opts: BodyOptions;
	/** Its body. */
	readonly contentEl: HTMLElement;
	/** Its settings as read, or null when its file cannot be read. */
	readonly base: Base | null;
	/** The view shown. */
	readonly view: ViewSpec;
	readonly viewIndex: number;
	/** The Filter button's rows. */
	readonly filters: FilterEditor;
	/** Editing the cells, and undo. */
	readonly cells: CellEditor;
	/** The groups folded. */
	readonly collapsed: Set<string>;
	/** The filters' and sorts' rows shown. */
	filtersOpen: boolean;
	sortsOpen: boolean;
	/** The keys of the toolbar drawn last, on a pane's header line. */
	barKeys: ((e: KeyboardEvent) => void) | null;
	/** The cell Tab returns to, kept across redraws. */
	activeKey: string | null;
	/** The control to focus once the view is drawn again. */
	focusNext: string | null;
	/** A field open in a cell: redraws wait until it closes. */
	editing: boolean;
	render(): void;
	change(next: ViewSpec): Promise<void>;
	find(selector: string): HTMLElement | null;
	owns(node: Node | null): boolean;
	focusContent(): boolean;
	focusToolbar(): boolean;
	leave(down: boolean): boolean;
	newNote(columns: string[]): void;
	showView(i: number): void;
	groupLabel(v: unknown): string;
	kindOf(pid: string, v: unknown): PropertyType;
	openNote(path: string, newTab: boolean): Promise<void>;
	addFilter(f: string): Promise<void>;
	moveCard(path: string, key: string, from: Group, to: Group): Promise<void>;
	// Parts not in files of their own yet (SPLIT_PLAN.md steps 19 to 23).
	closePopovers(focus?: boolean): void;
	popover(el: HTMLElement, key: string, cls: string, label: string): HTMLElement;
	properties(): { key: string; type: PropertyType; count: number }[];
	cell(td: HTMLElement, r: Row, col: string): void;
	focusHeading(col: string): void;
	focusCell(td: HTMLElement | null | undefined): void;
	resizeBy(th: HTMLElement, col: string, by: number): void;
}
