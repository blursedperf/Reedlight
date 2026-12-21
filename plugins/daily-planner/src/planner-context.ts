/**
 * What the planner's parts (its cards, calendars and views, in files of their own) use of the planner tab: its state
 * and the few things they ask it to do. The tab (DailyPlannerView in view.ts) is the one that implements it.
 */
import type { App } from '@reedlight/api';
import type DailyPlannerPlugin from './main';
import type { PlannerTask } from './parser';
import type { PlannerDrop, PlannerItem } from './store';
import type { PlannerViewMode } from './view';

export interface PlannerContext {
	readonly app: App;
	readonly plugin: DailyPlannerPlugin;
	/** The day shown (Day), or within the week or month shown. */
	selectedDate: string;
	readonly mode: PlannerViewMode;
	/** The month the calendars show, which can be away from the selected day. */
	calYear: number;
	calMonth: number;
	/** The `data-dp-key` to give the keyboard to once the planner is drawn again. */
	focusNext: string | null;
	render(): void;
	setDate(iso: string, redraw?: boolean): void;
	setMode(mode: PlannerViewMode, redraw?: boolean): void;
	calendarKeys(days: { el: HTMLElement; iso: string }[], prefix: string, moveTo: (iso: string) => void): void;
	// Tasks and blocks drawn as rows (these leave the tab for task-row.ts later, SPLIT_PLAN.md step 10).
	taskBox(parent: HTMLElement, mark: string, path: string, line: number, raw: string, focusable?: boolean): HTMLElement;
	movable(item: PlannerItem): boolean;
	draggable(row: HTMLElement, text: HTMLElement, item: PlannerItem, words: string, order?: PlannerTask[]): void;
	moveTo(item: PlannerItem, to: PlannerDrop): void;
}
