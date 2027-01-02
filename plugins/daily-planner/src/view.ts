/**
 * Daily Planner workspace tab (ItemView): Day timeline + tasks + notes preview, Week planner grid,
 * and Month calendar overview. Every edit writes directly to plain Markdown daily notes (or source trove notes).
 */
import { ItemView, type ViewStateResult, WorkspaceLeaf, setTooltip } from '@ragstone/api';
import {
	addDays,
	addMonths,
	formatLongDate,
	formatMonthYear,
	formatShortDate,
	isoDate,
	minutesToTime,
	parseIsoDate,
	relativeDayLabel,
	weekDates,
} from './dates';
import type DailyPlannerPlugin from './main';
import { turnPageOnHold } from './drag';
import type { PlannerContext } from './planner-context';
import { drawNotesCard } from './notes-card';
import { drawMonth } from './month-view';
import { drawWeek } from './week-view';
import { drawMiniCalendar } from './mini-calendar';
import { drawTasksCard } from './tasks-card';
import { drawScheduleCard, updateNowLine } from './schedule';

export const VIEW_TYPE_DAILY_PLANNER = 'daily-planner-view';
export type PlannerViewMode = 'day' | 'week' | 'month';

export interface PlannerViewState {
	date?: string;
	mode?: PlannerViewMode;
}

export class DailyPlannerView extends ItemView implements PlannerContext {
	readonly plugin: DailyPlannerPlugin;
	selectedDate: string = isoDate();
	mode: PlannerViewMode = 'day';
	calYear: number;
	calMonth: number;
	private nowTimer: number | null = null;

	// Draft values for the Day schedule quick-add bar so clicking an hour pre-fills it cleanly.
	draftStart = '09:00';
	draftEnd = '10:00';
	pickedHour: number | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: DailyPlannerPlugin) {
		super(leaf);
		this.plugin = plugin;
		const p = parseIsoDate(this.selectedDate)!;
		this.calYear = p.year;
		this.calMonth = p.month;
		this.draftEnd = minutesToTime(9 * 60 + this.plugin.settings.defaultBlockMinutes);
	}

	getViewType(): string {
		return VIEW_TYPE_DAILY_PLANNER;
	}

	getDisplayText(): string {
		return 'Daily Planner';
	}

	override getIcon(): string {
		return 'calendar-days';
	}

	override getState(): Record<string, unknown> {
		return { date: this.selectedDate, mode: this.mode };
	}

	override async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const s = state as PlannerViewState | null;
		if (s?.date && parseIsoDate(s.date)) {
			this.setDate(s.date, false);
		}
		if (s?.mode === 'day' || s?.mode === 'week' || s?.mode === 'month') {
			this.mode = s.mode;
		}
		await super.setState(state, result);
		this.render();
	}

	override async onOpen(): Promise<void> {
		this.contentEl.addClass('dp-view');
		// The planner takes keys of its own (see keys()); shown, it has the keyboard even before anything in it does.
		this.contentEl.tabIndex = -1;
		this.registerDomEvent(this.contentEl, 'keydown', (e) => this.keys(e));
		// Its keys work from its toolbar too, on the line under the tab.
		this.registerDomEvent(this.addToolbar('Daily Planner').el, 'keydown', (e) => this.keys(e));
		// The arrows between its controls, the toolbar's too, by where they are; ↑ from the toolbar to the tab.
		this.useArrowKeys();
		// Beside the toolbar: the daily note in a pane beside, and quick add.
		const beside = this.addAction('separator-vertical', 'Open daily note beside', () => {
			void this.plugin.openDailyNote(this.selectedDate, 'right');
		});
		beside.addClass('dp-action-beside');
		this.addAction('plus', 'Quick add task or time block', () => {
			this.plugin.openQuickAdd({ date: this.selectedDate });
		});

		this.render();
		// Update the current-time indicator once a minute while the tab is open.
		this.nowTimer = window.setInterval(() => {
			if (this.mode === 'day' && this.selectedDate === isoDate()) {
				updateNowLine(this);
			}
		}, 60_000);
	}

	override async onClose(): Promise<void> {
		if (this.nowTimer !== null) {
			window.clearInterval(this.nowTimer);
			this.nowTimer = null;
		}
	}

	public setDate(iso: string, redraw = true): void {
		const p = parseIsoDate(iso);
		if (!p) return;
		this.selectedDate = iso;
		this.calYear = p.year;
		this.calMonth = p.month;
		this.pickedHour = null;
		if (redraw) this.render();
	}

	public setMode(mode: PlannerViewMode, redraw = true): void {
		this.mode = mode;
		if (redraw) this.render();
	}

	public refresh(): void {
		this.render();
	}

	private step(delta: number): void {
		if (this.mode === 'day') {
			this.setDate(addDays(this.selectedDate, delta));
		} else if (this.mode === 'week') {
			this.setDate(addDays(this.selectedDate, delta * 7));
		} else {
			const next = addMonths(this.calYear, this.calMonth, delta);
			this.calYear = next.year;
			this.calMonth = next.month;
			this.selectedDate = `${String(next.year).padStart(4, '0')}-${String(next.month).padStart(2, '0')}-01`;
			this.render();
		}
	}

	/** Shown or chosen: the keyboard to the planner, unless something in it has it already. */
	override focus(): void {
		if (!this.contentEl.contains(document.activeElement)) this.contentEl.focus({ preventScroll: true });
	}

	/**
	 * Keys anywhere in the planner (not while typing in a field): T today, D W M the view; and, while the planner
	 * itself has the keyboard (not one of its controls), ← → the previous or next day, week or month. On a control the
	 * arrows move between controls (`useArrowKeys`); the calendars and the hours take their own arrows first.
	 */
	private keys(e: KeyboardEvent): void {
		if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
		const t = e.target as HTMLElement;
		if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
		const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
		if (e.shiftKey && key !== 't') return;
		let run: (() => void) | null = null;
		const onPlanner = t === this.contentEl;
		if (key === 'ArrowLeft' && onPlanner) run = () => this.step(-1);
		else if (key === 'ArrowRight' && onPlanner) run = () => this.step(1);
		else if (key === 't') run = () => this.setDate(isoDate());
		else if (key === 'd') run = () => this.setMode('day');
		else if (key === 'w') run = () => this.setMode('week');
		else if (key === 'm') run = () => this.setMode('month');
		if (!run) return;
		e.preventDefault();
		run();
	}

	/** The element with this key in the planner, to give the keyboard to after drawing again. */
	focusNext: string | null = null;

	/** The day and view last drawn: what is half typed is kept only while they stay the same. */
	private drawnFor = '';

	/**
	 * What is typed in the planner's fields and not sent yet, and which has the keyboard, by their names: a redraw (a daily
	 * note changed, perhaps on another device) makes new fields. The function returned puts it all in them.
	 */
	private keepFields(): () => boolean {
		const root = this.contentEl;
		const fields = () => [...root.querySelectorAll<HTMLInputElement>('input.dp-input')];
		const name = (f: HTMLInputElement) => f.getAttribute('aria-label') ?? '';
		const place = `${this.mode} ${this.selectedDate}`;
		const same = this.drawnFor === place;
		this.drawnFor = place;
		const typed = new Map(same ? fields().filter((f) => f.type === 'text' && f.value && !f.dataset.sent).map((f) => [name(f), f.value]) : []);
		const active = fields().find((f) => f === document.activeElement);
		const at = active?.type === 'text' ? [active.selectionStart, active.selectionEnd] : null;
		return () => {
			for (const f of fields()) f.value = typed.get(name(f)) ?? f.value;
			const back = same && active ? fields().find((f) => name(f) === name(active)) : undefined;
			back?.focus({ preventScroll: true });
			if (back && at) back.setSelectionRange(at[0]!, at[1]!);
			return !!back;
		};
	}

	render(): void {
		const root = this.contentEl;
		const putBack = this.keepFields();
		const prevScroll = root.querySelector<HTMLElement>('.dp-body')?.scrollTop ?? 0;
		// Keep the keyboard where it was: the control with the same key in the new drawing, else the planner itself.
		const active = document.activeElement as HTMLElement | null;
		const bar = this.toolbar?.el;
		const had = !!active && (root.contains(active) || !!bar?.contains(active));
		const next = this.focusNext;
		const keep = next ?? (had ? active!.closest<HTMLElement>('[data-dp-key]')?.dataset.dpKey ?? null : null);
		this.focusNext = null;
		root.empty();

		const today = isoDate();
		this.renderToolbar(today);

		const body = root.createDiv({ cls: 'dp-body' });
		if (this.mode === 'day') this.renderDayView(body, today);
		else if (this.mode === 'week') drawWeek(this, body, today);
		else drawMonth(this, body, today);

		if (prevScroll > 0) body.scrollTop = prevScroll;
		const typing = putBack();
		if ((next || !typing) && (keep || had)) {
			const sel = `[data-dp-key="${CSS.escape(keep ?? '')}"]`;
			const back = keep ? root.querySelector<HTMLElement>(sel) ?? this.toolbar?.el.querySelector<HTMLElement>(sel) ?? null : null;
			(back ?? root).focus({ preventScroll: !back });
		}
	}

	/** The toolbar, on the line under the tab (drawn again with the planner): where you are, then the views. */
	private renderToolbar(today: string): void {
		const bar = this.addToolbar('Daily Planner');
		bar.el.empty();
		bar.el.addClass('dp-toolbar');
		const prev = bar.addButton({ icon: 'chevron-left', label: 'Previous', iconOnly: true, hotkey: '←', onClick: () => this.step(-1) });
		prev.dataset.dpKey = 'prev';
		const todayBtn = bar.addButton({ label: 'Today', hotkey: 'T', onClick: () => this.setDate(today) });
		todayBtn.dataset.dpKey = 'today';
		const next = bar.addButton({ icon: 'chevron-right', label: 'Next', iconOnly: true, hotkey: '→', onClick: () => this.step(1) });
		next.dataset.dpKey = 'next';
		// Holding a dragged task over Previous or Next turns the page: on to next week, or into another month.
		turnPageOnHold(prev, 'prev', () => this.step(-1));
		turnPageOnHold(next, 'next', () => this.step(1));

		let headingText = formatLongDate(this.selectedDate);
		if (this.mode === 'week') {
			const days = weekDates(this.selectedDate, this.plugin.settings.weekStart);
			headingText = `${formatShortDate(days[0])} – ${formatShortDate(days[6])}, ${parseIsoDate(days[6])!.year}`;
		} else if (this.mode === 'month') {
			headingText = formatMonthYear(this.calYear, this.calMonth);
		}
		bar.addText(headingText, 'dp-toolbar-title');
		if (this.mode === 'day') {
			const rel = relativeDayLabel(this.selectedDate, today);
			if (rel === 'Today' || rel === 'Yesterday' || rel === 'Tomorrow') {
				bar.el.createSpan({ cls: `dp-pill${rel === 'Today' ? ' is-today' : ''}`, text: rel });
			}
		}
		bar.addSpacer();

		const modes = bar.addSegments<PlannerViewMode>({
			label: 'Planner view', cls: 'dp-mode-tabs', value: this.mode,
			options: [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }],
			onChange: (m) => { this.focusNext = `mode-${m}`; this.setMode(m); },
		});
		for (const b of modes.el.querySelectorAll<HTMLElement>('.segment')) {
			b.addClass('dp-mode-tab');
			b.dataset.mode = b.dataset.value;
			b.dataset.dpKey = `mode-${b.dataset.value}`;
			setTooltip(b, b.textContent ?? '', { hotkey: (b.textContent ?? '').charAt(0) });
		}

		const existing = this.plugin.store.getDailyFile(this.selectedDate);
		const open = bar.addButton({
			icon: existing ? 'file-text' : 'file-plus', label: existing ? 'Open note' : 'Create note', cta: true,
			onClick: () => { void this.plugin.openDailyNote(this.selectedDate, 'tab'); },
		});
		open.dataset.dpKey = 'open-note';
	}

	/* ----------------------------------------------------------------------- Day view */

	private renderDayView(parent: HTMLElement, today: string): void {
		const summary = this.plugin.store.getDaySummary(this.selectedDate, today);
		const grid = parent.createDiv({ cls: 'dp-day-grid' });

		// Left column: Schedule & Timeline.
		const left = grid.createDiv({ cls: 'dp-col-main' });
		drawScheduleCard(this, left, summary.blocks, summary.locked, today);

		// Right column: Mini Calendar, Tasks, Daily Note Preview & Quick Capture.
		const right = grid.createDiv({ cls: 'dp-col-side' });
		drawMiniCalendar(this, right, today);
		drawTasksCard(this, right, summary, today);
		drawNotesCard(this, right, summary, this);
	}
}
