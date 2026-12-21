/**
 * What the planner's parts (its cards, calendars and views, in files of their own) use of the planner tab: its state
 * and the few things they ask it to do. The tab (DailyPlannerView in view.ts) is the one that implements it.
 */
import type { App } from '@reedlight/api';
import type DailyPlannerPlugin from './main';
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
	/** The tab's body. */
	readonly contentEl: HTMLElement;
	/** The Schedule's quick-add times, kept across redraws (clicking an hour fills them), and the hour picked. */
	draftStart: string;
	draftEnd: string;
	pickedHour: number | null;
	render(): void;
	setDate(iso: string, redraw?: boolean): void;
	setMode(mode: PlannerViewMode, redraw?: boolean): void;
}
