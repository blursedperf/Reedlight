/**
 * Database views of things other than notes. The Database plugin draws tables and boards; another plugin (Tasks, for
 * one) gives it the rows, says what can be changed and makes the changes: `createDataView` with a `DataViewSource`.
 */
import type { App } from './app';
import type { Component } from './component';
import type { PropertyType } from './metadata';

/** One row (or card): what filters, sorts and formulas see of it. */
export interface DataRow {
	/** What tells it from the other rows; its path when there is none (a note). */
	id?: string;
	/** The note it is, or is in. */
	path: string;
	name: string;
	/** The folder's path, "" at the top of the trove. */
	folder: string;
	ext: string;
	mtime: number;
	ctime: number;
	size: number;
	/** Tags in the text and the properties, without "#". */
	tags: string[];
	/** Link targets as written. */
	links: string[];
	props: Record<string, unknown>;
	/** Classes for its row and its card. */
	cls?: string;
}

/** Takes a change back; null when nothing was changed. */
export type UndoChange = (() => Promise<unknown>) | null;

/** Where a view's rows come from, and what can be done to them. */
export interface DataViewSource {
	/** What a row is called: "note" and "notes". */
	readonly noun: { one: string; many: string };
	/** The properties of the note itself (`file.name`, `file.folder`…) that are offered. */
	readonly fileProperties: readonly string[];
	rows(): DataRow[];
	/** The rows' own properties, most used first. */
	properties(): { key: string; type: PropertyType; count: number }[];
	/** The kind a property is set to hold, or null to go by its value. */
	kind(key: string): PropertyType | null;
	/** Every value a property can have, in order, when it is one of a few: it is then chosen from a menu. */
	values?(key: string): readonly string[] | null;
	/** The value of a property not worth pointing out ("Normal"): faint in a table, left off cards. */
	usual?(key: string): unknown;
	/** A date in other words ("Tomorrow"), the date itself then being its tooltip; null for the date. */
	dateLabel?(key: string, date: string): string | null;
	/** Whether a property's cells can be edited. */
	editable(key: string): boolean;
	/** Whether a card can be moved between a board's columns for a property; as `editable` if not given. */
	movable?(key: string): boolean;
	/** Whether a card can be dropped in a movable property's column for `value` (null: none). Any, if not given. */
	accepts?(key: string, value: unknown): boolean;
	/** A row's value as it is now. */
	current(id: string, key: string): unknown;
	/** Change a row's value (undefined: take it out), saying so itself if it cannot. */
	write(id: string, key: string, value: unknown): Promise<UndoChange>;
	open(id: string, newTab: boolean): Promise<void>;
	/** Add a row; without it, New makes a note. */
	add?(): void;
	/** A box to draw before a row's name, and what Space on the name does. */
	box?(row: DataRow): HTMLElement;
	toggle?(id: string): Promise<UndoChange>;
	/** Call `changed` when the rows change; without it, the view follows the trove's notes. */
	onChange?(changed: () => void): () => void;
}

export interface DataViewOptions {
	/** What it is called, for screen readers. */
	name: string;
	rows: DataViewSource;
	/** Its views, filters, sorts and columns, as a `.base` file's YAML. */
	read(): Promise<string>;
	write(yaml: string): Promise<void>;
	/** Where to draw its toolbar (`ItemView.addToolbar`). */
	toolbar?: HTMLElement;
	/** The view to show first, by name, and what to do when another is chosen. */
	viewName?: string;
	onViewChange?(name: string): void;
}

/** A view drawn: a component to add to the one that shows it. */
export interface DataView extends Component {
	/** The keyboard to its rows, else its toolbar. */
	focus(): void;
}

export type DataViewCreator = (el: HTMLElement, options: DataViewOptions) => DataView;

let creator: DataViewCreator | null = null;

/** Offer to draw data views (the Database plugin); the returned function stops. The workspace says `data-views-change`. */
export function setDataViewCreator(app: App, create: DataViewCreator): () => void {
	creator = create;
	app.workspace.trigger('data-views-change');
	return () => {
		if (creator !== create) return;
		creator = null;
		app.workspace.trigger('data-views-change');
	};
}

/** Draw `options.rows` in `el`, or null when the Database plugin is off (`data-views-change` on the workspace says when that changes). */
export function createDataView(el: HTMLElement, options: DataViewOptions): DataView | null {
	return creator?.(el, options) ?? null;
}
