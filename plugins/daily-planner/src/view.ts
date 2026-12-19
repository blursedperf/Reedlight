/**
 * Daily Planner workspace tab (ItemView): Day timeline + tasks + notes preview, Week planner grid,
 * and Month calendar overview. Every edit writes directly to plain Markdown daily notes (or source trove notes).
 */
import { ItemView, MarkdownRenderer, Notice, Platform, type ViewStateResult, WorkspaceLeaf, createTaskBox, setIcon, setTooltip, taskState } from '@reedlight/api';
import {
	addDays,
	addMonths,
	dayOfWeek,
	formatLongDate,
	formatMonthYear,
	formatShortDate,
	isoDate,
	minutesToTime,
	monthGrid,
	nowTime,
	parseIsoDate,
	relativeDayLabel,
	timeToMinutes,
	weekDates,
	weekdayHeaders,
} from './dates';
import { type PlannerTask, type TimeBlock, plainTaskText } from './parser';
import type DailyPlannerPlugin from './main';
import { dragItem, dropTarget, turnPageOnHold } from './drag';
import type { PlannerDrop, PlannerItem } from './store';

export const VIEW_TYPE_DAILY_PLANNER = 'daily-planner-view';
export type PlannerViewMode = 'day' | 'week' | 'month';

export interface PlannerViewState {
	date?: string;
	mode?: PlannerViewMode;
}

interface PositionedBlock {
	block: TimeBlock;
	col: number;
	cols: number;
}

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Format a block duration in minutes cleanly ("30m", "1h", "1h 30m"). */
function formatDuration(minutes: number): string {
	const m = Math.max(0, Math.round(minutes));
	const h = Math.floor(m / 60);
	const rem = m % 60;
	if (h === 0) return `${rem}m`;
	if (rem === 0) return `${h}h`;
	return `${h}h ${rem}m`;
}

/** Assign non-overlapping columns to concurrent time blocks for clean side-by-side timeline layout. */
function layoutBlocks(blocks: TimeBlock[]): PositionedBlock[] {
	const sorted = [...blocks].sort((a, b) => a.startMin - b.startMin || (b.endMin - b.startMin) - (a.endMin - a.startMin));
	const placed: PositionedBlock[] = [];
	let cluster: PositionedBlock[] = [];
	let clusterEnd = -1;
	const colEnds: number[] = [];

	const flush = () => {
		const totalCols = Math.max(1, colEnds.length);
		for (const item of cluster) item.cols = totalCols;
		cluster = [];
		colEnds.length = 0;
		clusterEnd = -1;
	};

	for (const block of sorted) {
		if (cluster.length > 0 && block.startMin >= clusterEnd) flush();
		let col = colEnds.findIndex((end) => end <= block.startMin);
		if (col === -1) {
			col = colEnds.length;
			colEnds.push(block.endMin);
		} else {
			colEnds[col] = block.endMin;
		}
		clusterEnd = Math.max(clusterEnd, block.endMin);
		const item: PositionedBlock = { block, col, cols: 1 };
		cluster.push(item);
		placed.push(item);
	}
	if (cluster.length > 0) flush();
	return placed;
}

export class DailyPlannerView extends ItemView {
	private plugin: DailyPlannerPlugin;
	private selectedDate: string = isoDate();
	private mode: PlannerViewMode = 'day';
	private calYear: number;
	private calMonth: number;
	private nowTimer: number | null = null;

	// Draft values for the Day schedule quick-add bar so clicking an hour pre-fills it cleanly.
	private draftStart = '09:00';
	private draftEnd = '10:00';
	private pickedHour: number | null = null;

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
		this.addAction('separator-vertical', 'Open daily note beside', () => {
			void this.plugin.openDailyNote(this.selectedDate, 'right');
		});
		this.addAction('plus', 'Quick add task or time block', () => {
			this.plugin.openQuickAdd({ date: this.selectedDate });
		});

		this.render();
		// Update the current-time indicator once a minute while the tab is open.
		this.nowTimer = window.setInterval(() => {
			if (this.mode === 'day' && this.selectedDate === isoDate()) {
				this.updateNowLine();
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
	private focusNext: string | null = null;

	private render(): void {
		const root = this.contentEl;
		const prevScroll = root.querySelector<HTMLElement>('.dp-body')?.scrollTop ?? 0;
		// Keep the keyboard where it was: the control with the same key in the new drawing, else the planner itself.
		const active = document.activeElement as HTMLElement | null;
		const bar = this.toolbar?.el;
		const had = !!active && (root.contains(active) || !!bar?.contains(active));
		const keep = this.focusNext ?? (had ? active!.closest<HTMLElement>('[data-dp-key]')?.dataset.dpKey ?? null : null);
		this.focusNext = null;
		root.empty();

		const today = isoDate();
		this.renderToolbar(today);

		const body = root.createDiv({ cls: 'dp-body' });
		if (this.mode === 'day') this.renderDayView(body, today);
		else if (this.mode === 'week') this.renderWeekView(body, today);
		else this.renderMonthView(body, today);

		if (prevScroll > 0) body.scrollTop = prevScroll;
		if (keep || had) {
			const sel = `[data-dp-key="${CSS.escape(keep ?? '')}"]`;
			const back = keep ? root.querySelector<HTMLElement>(sel) ?? this.toolbar?.el.querySelector<HTMLElement>(sel) ?? null : null;
			(back ?? root).focus({ preventScroll: !back });
		}
	}

	/**
	 * A calendar's days as one Tab stop: ← → a day (on into the next or last month), ↑ ↓ a week (past the first or last
	 * week shown, on to the controls above or below), Enter or Space
	 * chooses, ⌘Enter (Ctrl+Enter) or Shift+Enter opens the day's note. `prefix` names its days' keys.
	 */
	private calendarKeys(days: { el: HTMLElement; iso: string }[], prefix: string, moveTo: (iso: string) => void): void {
		const stop = days.find((d) => d.iso === this.selectedDate) ?? days.find((d) => d.iso === isoDate()) ?? days[0];
		for (const d of days) {
			d.el.dataset.dpKey = `${prefix}:${d.iso}`;
			d.el.tabIndex = d === stop ? 0 : -1;
			d.el.addEventListener('focus', () => { for (const x of days) x.el.tabIndex = x === d ? 0 : -1; });
			d.el.addEventListener('keydown', (e) => {
				if (e.altKey) return;
				if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || e.shiftKey)) {
					e.preventDefault();
					void this.plugin.openDailyNote(d.iso, 'tab');
					return;
				}
				if (e.metaKey || e.ctrlKey || e.shiftKey) return;
				const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
				if (step === undefined) return;
				const iso = addDays(d.iso, step);
				if ((step === 7 || step === -7) && !days.some((x) => x.iso === iso)) return;
				e.preventDefault();
				e.stopPropagation();
				const there = days.find((x) => x.iso === iso);
				if (there) { for (const x of days) x.el.tabIndex = x === there ? 0 : -1; there.el.focus(); return; }
				this.focusNext = `${prefix}:${iso}`;
				moveTo(iso);
			});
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

	/* ----------------------------------------------------------------------- Task boxes */

	/**
	 * A task's box, as notes draw it, for every state ([ ], [x], [/], [-], [>] and the rest); a click, or Space on it,
	 * moves it on to the next state as notes do. `focusable` false leaves the Tab stop to what holds it (a time block).
	 */
	private taskBox(parent: HTMLElement, mark: string, path: string, line: number, raw: string, focusable = true): HTMLElement {
		const box = parent.appendChild(createTaskBox(mark, 'task-list-item-checkbox dp-checkbox'));
		box.tabIndex = focusable ? 0 : -1;
		box.setAttribute('aria-roledescription', 'task');
		box.title = `${taskState(mark).name}: click for the next state`;
		const cycle = () => { void this.plugin.store.cycleTask(path, line, raw).then(() => this.plugin.refreshAll()); };
		box.addEventListener('mousedown', (e) => e.preventDefault());
		box.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); cycle(); });
		box.addEventListener('keydown', (e) => {
			if ((e.key !== ' ' && e.key !== 'Enter') || e.altKey || e.ctrlKey || e.metaKey) return;
			e.preventDefault();
			e.stopPropagation();
			if (!e.repeat) cycle();
		});
		return box;
	}

	/* ----------------------------------------------------------------------- Dragging */

	/** Whether `item` can be dragged anywhere: its note is there and not locked. */
	private movable(item: PlannerItem): boolean {
		return this.plugin.store.canMove(item);
	}

	/**
	 * Let a task's row (and its text, where a drag usually starts) be dragged, unless its note is locked; and moved by
	 * the keyboard from `text` (see keyMoves). `order` is the list it can be reordered in (Day's tasks).
	 */
	private draggable(row: HTMLElement, text: HTMLElement, item: PlannerItem, words: string, order?: PlannerTask[]): void {
		if (!this.movable(item)) return;
		dragItem(row, item, plainTaskText(words));
		text.draggable = true;
		this.keyMoves(row, text, item, words, order);
	}

	/**
	 * The keyboard's drag, on an item with the keyboard on `text`: ⌥← ⌥→ a day earlier or later; ⌥↑ ⌥↓ up or down
	 * its list (`order`, Day's tasks), else a week (Week). On the schedule a block has its own, for its times.
	 */
	private keyMoves(row: HTMLElement, text: HTMLElement, item: PlannerItem, words: string, order?: PlannerTask[]): void {
		const key = itemKey(item, words);
		text.dataset.dpKey = key;
		row.addEventListener('keydown', (e) => {
			if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
			const days = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
			const up = e.key === 'ArrowUp', down = e.key === 'ArrowDown';
			if (!days && !up && !down) return;
			e.preventDefault();
			e.stopPropagation();
			if (days) { this.keyMoveTo(item, { date: addDays(item.date, days) }, key); return; }
			if (order && item.kind === 'task') {
				const i = order.findIndex((t) => t.path === item.task.path && t.line === item.task.line);
				const near = order[i + (up ? -1 : 1)];
				if (i < 0 || !near) return;
				this.keyMoveTo(item, up ? { date: item.date, before: near } : { date: item.date, after: near }, key);
				return;
			}
			if (this.mode !== 'day') this.keyMoveTo(item, { date: addDays(item.date, up ? -7 : 7) }, key);
		});
	}

	/** Move an item from the keyboard, keeping the keyboard on it where it is still shown, and saying where it went. */
	private keyMoveTo(item: PlannerItem, to: PlannerDrop, key: string): void {
		void this.plugin.store.moveItem(item, to).then((moved) => {
			if (!moved) return;
			const away = this.mode === 'day' && to.date !== this.selectedDate;
			if (!away) this.focusNext = key;
			else new Notice(`Moved to ${relativeDayLabel(to.date, isoDate())}.`);
			this.plugin.refreshAll();
		});
	}

	/** Move a dropped item and draw the planner again. */
	private moveTo(item: PlannerItem, to: PlannerDrop): void {
		void this.plugin.store.moveItem(item, to).then((moved) => { if (moved) this.plugin.refreshAll(); });
	}

	/* ----------------------------------------------------------------------- Day view */

	private renderDayView(parent: HTMLElement, today: string): void {
		const summary = this.plugin.store.getDaySummary(this.selectedDate, today);
		const grid = parent.createDiv({ cls: 'dp-day-grid' });

		// Left column: Schedule & Timeline.
		const left = grid.createDiv({ cls: 'dp-col-main' });
		this.renderScheduleCard(left, summary.blocks, summary.locked, today);

		// Right column: Tasks, Daily Note Preview & Quick Capture, Mini Calendar.
		const right = grid.createDiv({ cls: 'dp-col-side' });
		this.renderTasksCard(right, summary, today);
		this.renderNotesCard(right, summary);
		this.renderSidebarCalendarCard(right, today);
	}

	private renderScheduleCard(parent: HTMLElement, blocks: TimeBlock[], locked: boolean, today: string): void {
		const card = parent.createDiv({ cls: 'dp-card dp-schedule-card' });
		const head = card.createDiv({ cls: 'dp-card-head' });
		const title = head.createDiv({ cls: 'dp-card-title' });
		setIcon(title.createSpan({ cls: 'dp-card-icon' }), 'clock');
		title.createSpan({ text: 'Schedule' });
		head.createSpan({ cls: 'dp-card-meta', text: blocks.length ? `${blocks.length} ${blocks.length === 1 ? 'block' : 'blocks'}` : 'Click an hour to block time' });

		// Quick-add time block form.
		let startInput!: HTMLInputElement;
		let endInput!: HTMLInputElement;
		let textInput!: HTMLInputElement;

		if (!locked) {
			const form = card.createEl('form', { cls: 'dp-block-form' });
			const range = form.createDiv({ cls: 'dp-time-range' });
			startInput = range.createEl('input', {
				cls: 'dp-input dp-input-time',
				attr: { type: 'time', value: this.draftStart, 'aria-label': 'Start time' },
			});
			range.createSpan({ cls: 'dp-time-sep', text: '–' });
			endInput = range.createEl('input', {
				cls: 'dp-input dp-input-time',
				attr: { type: 'time', value: this.draftEnd, 'aria-label': 'End time' },
			});
			textInput = form.createEl('input', {
				cls: 'dp-input dp-input-grow',
				attr: { type: 'text', placeholder: 'Add a time block…', 'aria-label': 'Time block description' },
			});
			const addBtn = form.createEl('button', { cls: 'dp-btn dp-btn-accent', text: 'Add', attr: { type: 'submit' } });
			addBtn.setAttribute('aria-label', 'Add time block');

			startInput.addEventListener('change', () => {
				this.draftStart = startInput.value || this.draftStart;
				const m = timeToMinutes(this.draftStart);
				if (m !== null) {
					const endM = timeToMinutes(endInput.value);
					if (endM === null || endM <= m) {
						this.draftEnd = minutesToTime(m + this.plugin.settings.defaultBlockMinutes);
						endInput.value = this.draftEnd;
					}
				}
			});
			endInput.addEventListener('change', () => {
				if (endInput.value) this.draftEnd = endInput.value;
			});

			form.addEventListener('submit', (e) => {
				e.preventDefault();
				const text = textInput.value.trim();
				if (!text) { textInput.focus(); return; }
				const start = startInput.value || this.draftStart;
				const end = endInput.value || this.draftEnd;
				this.draftStart = end;
				this.pickedHour = null;
				const nextM = timeToMinutes(end);
				if (nextM !== null) this.draftEnd = minutesToTime(nextM + this.plugin.settings.defaultBlockMinutes);
				void this.plugin.store.addTimeBlock(this.selectedDate, { start, end, text, isTask: true }).then(() => {
					this.plugin.refreshAll();
				});
			});
		}

		// Timeline grid — positioned in % of total minutes so it scales natively with Density tokens.
		const startHour = Math.max(0, Math.min(22, this.plugin.settings.timelineStartHour));
		const endHour = Math.max(startHour + 1, Math.min(24, this.plugin.settings.timelineEndHour));
		const totalHours = endHour - startHour;
		const startMin = startHour * 60;
		const endMin = endHour * 60;
		const totalMinutes = endMin - startMin;

		// Blocks outside the configured timeline window appear cleanly above the grid.
		const outOfRange = blocks.filter((b) => b.endMin <= startMin || b.startMin >= endMin);
		if (outOfRange.length > 0) {
			const extra = card.createDiv({ cls: 'dp-out-of-range' });
			extra.createDiv({ cls: 'dp-out-of-range-label', text: 'Outside timeline hours' });
			for (const b of outOfRange) this.renderCompactBlockItem(extra, b);
		}

		const timelineWrap = card.createDiv({ cls: 'dp-timeline-wrap' });
		const timeline = timelineWrap.createDiv({ cls: 'dp-timeline' });
		timeline.style.setProperty('--dp-hours', String(totalHours));

		const hourPct = 100 / totalHours;
		const trackEls: HTMLElement[] = [];
		/** The minute of the day at a height on the timeline, to the quarter hour (`round` up, down or nearest). */
		const minuteAtY = (y: number, round: (n: number) => number = Math.round): number => {
			const r = timeline.getBoundingClientRect();
			const at = startMin + ((y - r.top) / Math.max(1, r.height)) * totalMinutes;
			return Math.max(startMin, Math.min(endMin, round(at / 15) * 15));
		};
		/** Draw a box from one time to another on the timeline (a new block being drawn), with its times. */
		const rangeBox = (cls: string, from: number, to: number): HTMLElement => {
			const layerEl = timeline.querySelector<HTMLElement>('.dp-blocks-layer')!;
			const box = layerEl.querySelector<HTMLElement>(`.${cls}`) ?? layerEl.createDiv({ cls });
			box.style.top = `${((from - startMin) / totalMinutes) * 100}%`;
			box.style.height = `calc(${((to - from) / totalMinutes) * 100}% - 2px)`;
			box.setText(`${minutesToTime(from)}–${minutesToTime(Math.min(24 * 60 - 1, to))}`);
			return box;
		};
		// Dragging down the hours draws a new block's time: let go, and the form has those times, ready for its title.
		let drew = false;
		// The time blocks drawn over the hours, for → from an hour.
		const blockEls: { el: HTMLElement; startMin: number; endMin: number }[] = [];

		for (let h = startHour; h < endHour; h++) {
			const slot = timeline.createDiv({ cls: 'dp-hour-row' });
			slot.style.top = `${(h - startHour) * hourPct}%`;
			slot.style.height = `${hourPct}%`;
			slot.createSpan({ cls: 'dp-hour-label', text: `${String(h).padStart(2, '0')}:00` });
			const track = slot.createDiv({ cls: `dp-hour-track${this.pickedHour === h ? ' is-picked' : ''}` });
			trackEls.push(track);
			if (!locked) {
				const at = `${String(h).padStart(2, '0')}:00`;
				track.title = `Click, or Enter, to schedule at ${at}`;
				track.setAttribute('role', 'button');
				track.setAttribute('aria-label', `Schedule at ${at}`);
				track.dataset.dpKey = `hour-${h}`;
				// One Tab stop for the hours: ↑ ↓ between them (past the first or last, on to what is there), → to the hour's
				// first time block, Enter or Space schedules there.
				track.tabIndex = (this.pickedHour ?? startHour) === h ? 0 : -1;
				track.addEventListener('keydown', (e) => {
					if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
					if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); track.click(); return; }
					if (e.key === 'ArrowRight') {
						const first = blockEls.find((b) => b.startMin < (h + 1) * 60 && b.endMin > h * 60);
						if (first) { e.preventDefault(); e.stopPropagation(); first.el.focus(); }
						return;
					}
					if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
					const to = trackEls[trackEls.indexOf(track) + (e.key === 'ArrowUp' ? -1 : 1)];
					if (!to) return;
					e.preventDefault();
					e.stopPropagation();
					for (const x of trackEls) x.tabIndex = x === to ? 0 : -1;
					to.focus();
				});
				track.addEventListener('pointerdown', (down) => {
					if (down.button !== 0) return;
					const anchor = down.clientY;
					let from = 0;
					let to = 0;
					let drawing = false;
					const move = (e: PointerEvent) => {
						if (!drawing && Math.abs(e.clientY - anchor) < 5) return;
						if (!drawing) { drawing = true; try { track.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ } }
						const a = Math.min(anchor, e.clientY);
						const b = Math.max(anchor, e.clientY);
						from = minuteAtY(a, Math.floor);
						to = Math.max(from + 15, minuteAtY(b, Math.ceil));
						rangeBox('dp-new-range', from, to);
					};
					const up = () => {
						track.removeEventListener('pointermove', move);
						track.removeEventListener('pointerup', up);
						track.removeEventListener('pointercancel', up);
						if (!drawing) return;
						drew = true;
						window.setTimeout(() => { drew = false; }, 0);
						this.draftStart = minutesToTime(from);
						this.draftEnd = minutesToTime(Math.min(24 * 60 - 1, to));
						this.pickedHour = null;
						for (const el of trackEls) el.removeClass('is-picked');
						if (startInput) startInput.value = this.draftStart;
						if (endInput) endInput.value = this.draftEnd;
						textInput?.focus();
					};
					track.addEventListener('pointermove', move);
					track.addEventListener('pointerup', up);
					track.addEventListener('pointercancel', up);
				});
				track.addEventListener('click', () => {
					if (drew) return;
					timeline.querySelector('.dp-new-range')?.remove();
					const st = `${String(h).padStart(2, '0')}:00`;
					const en = minutesToTime(h * 60 + this.plugin.settings.defaultBlockMinutes);
					this.draftStart = st;
					this.draftEnd = en;
					this.pickedHour = h;
					for (const el of trackEls) el.removeClass('is-picked');
					track.addClass('is-picked');
					if (startInput) startInput.value = st;
					if (endInput) endInput.value = en;
					textInput?.focus();
				});
			}
		}

		// Positioned time blocks layer.
		const layer = timeline.createDiv({ cls: 'dp-blocks-layer' });

		// Dropping a task or block on the hours schedules it there, to the quarter hour, a block keeping its length; a
		// faint box shows where it will go.
		if (!locked) {
			const minuteAt = (e: DragEvent, length: number): number => {
				const r = timeline.getBoundingClientRect();
				const at = startMin + ((e.clientY - r.top) / Math.max(1, r.height)) * totalMinutes;
				return Math.max(startMin, Math.min(endMin - Math.min(length, totalMinutes), Math.round(at / 15) * 15));
			};
			const lengthOf = (item: PlannerItem) => (item.kind === 'block' ? item.block.endMin - item.block.startMin : this.plugin.settings.defaultBlockMinutes);
			dropTarget(timeline, {
				accepts: (item) => this.movable(item) && (item.kind === 'block' || item.task.fromDailyNote),
				over: (e, item) => {
					const length = lengthOf(item);
					const at = minuteAt(e, length);
					let ghost = layer.querySelector<HTMLElement>('.dp-drop-ghost');
					if (!ghost) ghost = layer.createDiv({ cls: 'dp-drop-ghost' });
					ghost.style.top = `${((at - startMin) / totalMinutes) * 100}%`;
					ghost.style.height = `calc(${(Math.min(length, endMin - at) / totalMinutes) * 100}% - 2px)`;
					ghost.setText(`${minutesToTime(at)}–${minutesToTime(Math.min(24 * 60 - 1, at + length))}`);
				},
				leave: () => layer.querySelector('.dp-drop-ghost')?.remove(),
				drop: (e, item) => { this.moveTo(item, { date: this.selectedDate, start: minuteAt(e, lengthOf(item)) }); },
			});
		}
		const visibleBlocks = blocks.filter((b) => b.endMin > startMin && b.startMin < endMin);
		const placed = layoutBlocks(visibleBlocks);

		for (const item of placed) {
			const { block, col, cols } = item;
			const clampedStart = Math.max(startMin, block.startMin);
			const clampedEnd = Math.min(endMin, Math.max(clampedStart + 20, block.endMin));
			const durationMin = Math.max(0, block.endMin - block.startMin);
			const isShort = (clampedEnd - clampedStart) <= 35;
			const topPct = ((clampedStart - startMin) / totalMinutes) * 100;
			const heightPct = ((clampedEnd - clampedStart) / totalMinutes) * 100;
			const closed = block.status === 'done' || block.status === 'cancelled';

			const el = layer.createDiv({
				cls: `dp-block${closed ? ' is-done' : ''}${isShort ? ' is-short' : ''}`,
				attr: {
					role: 'button',
					tabindex: '0',
					'aria-label': `${block.start}–${block.end} ${plainTaskText(block.text)}`,
				},
			});
			el.style.top = `${topPct}%`;
			el.style.height = `calc(${heightPct}% - 2px)`;
			if (!locked) dragItem(el, { kind: 'block', block, date: this.selectedDate }, plainTaskText(block.text));
			el.style.left = `${(col / cols) * 100}%`;
			el.style.width = `calc(${100 / cols}% - 4px)`;
			blockEls.push({ el, startMin: clampedStart, endMin: clampedEnd });

			if (block.isTask) {
				// Not a Tab stop of its own: the block is (Space on it moves it on a state).
				this.taskBox(el, block.mark, block.path, block.line, block.raw, false);
			}

			const info = el.createDiv({ cls: 'dp-block-info' });
			if (isShort) {
				info.createSpan({ cls: 'dp-block-time', text: block.start });
				info.createSpan({ cls: 'dp-block-title', text: plainTaskText(block.text) });
			} else {
				info.createSpan({ cls: 'dp-block-title', text: plainTaskText(block.text) });
				info.createSpan({ cls: 'dp-block-time', text: `${block.start}–${block.end} · ${formatDuration(durationMin)}` });
			}

			el.title = `${block.start}–${block.end} ${plainTaskText(block.text)} · Click to open in note`;
			const openBlock = () => { void this.plugin.openFileAtLine(block.path, block.line, 'notes'); };
			// Its top and bottom edges resize it, to the quarter hour; the times show as it goes.
			let resized = false;
			if (!locked) {
				for (const edge of ['top', 'bottom'] as const) {
					const handle = el.createDiv({ cls: `dp-block-resize is-${edge}`, attr: { 'aria-hidden': 'true' } });
					handle.addEventListener('pointerdown', (down) => {
						if (down.button !== 0) return;
						// Not a drag of the block, nor a click that opens it.
						down.preventDefault();
						down.stopPropagation();
						try { handle.setPointerCapture(down.pointerId); } catch { /* not a live pointer */ }
						el.addClass('is-resizing');
						let s = block.startMin;
						let en = block.endMin;
						const timeEl = el.querySelector<HTMLElement>('.dp-block-time');
						const move = (e: PointerEvent) => {
							if (edge === 'top') s = Math.min(en - 15, minuteAtY(e.clientY));
							else en = Math.max(s + 15, minuteAtY(e.clientY));
							const top = Math.max(startMin, s);
							const bottom = Math.min(endMin, en);
							el.style.top = `${((top - startMin) / totalMinutes) * 100}%`;
							el.style.height = `calc(${((bottom - top) / totalMinutes) * 100}% - 2px)`;
							timeEl?.setText(`${minutesToTime(s)}–${minutesToTime(en)} · ${formatDuration(en - s)}`);
						};
						const up = () => {
							handle.removeEventListener('pointermove', move);
							handle.removeEventListener('pointerup', up);
							handle.removeEventListener('pointercancel', up);
							el.removeClass('is-resizing');
							resized = true;
							window.setTimeout(() => { resized = false; }, 0);
							void this.plugin.store.retimeBlock(block, s, en).then((changed) => { if (changed) this.plugin.refreshAll(); });
						};
						handle.addEventListener('pointermove', move);
						handle.addEventListener('pointerup', up);
						handle.addEventListener('pointercancel', up);
					});
					handle.addEventListener('click', (e) => e.stopPropagation());
				}
			}
			el.addEventListener('click', () => { if (!resized) openBlock(); });
			// The keyboard's drag and resize: ⌥↑ ⌥↓ a quarter hour earlier or later, ⇧⌥↑ ⇧⌥↓ its end, ⌥← ⌥→ a day.
			const blockItem: PlannerItem = { kind: 'block', block, date: this.selectedDate };
			const key = itemKey(blockItem, block.text);
			el.dataset.dpKey = key;
			el.addEventListener('keydown', (e) => {
				if (!e.altKey || e.ctrlKey || e.metaKey || locked) return;
				const step = e.key === 'ArrowUp' ? -15 : e.key === 'ArrowDown' ? 15 : 0;
				const days = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
				if (!step && !days) return;
				e.preventDefault();
				e.stopImmediatePropagation();
				if (days) { if (!e.shiftKey) this.keyMoveTo(blockItem, { date: addDays(this.selectedDate, days) }, key); return; }
				if (e.shiftKey) {
					const end = Math.max(block.startMin + 15, Math.min(24 * 60 - 1, block.endMin + step));
					this.focusNext = key;
					void this.plugin.store.retimeBlock(block, block.startMin, end).then((changed) => { if (changed) this.plugin.refreshAll(); });
				} else {
					this.keyMoveTo(blockItem, { date: this.selectedDate, start: block.startMin + step }, key);
				}
			});
			el.addEventListener('keydown', (e) => {
				if (e.key === 'ArrowLeft' && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !locked) {
					// ← back to its hour, on the line beneath it.
					const hour = trackEls[Math.floor(clampedStart / 60) - startHour];
					if (hour) {
						e.preventDefault();
						for (const x of trackEls) x.tabIndex = x === hour ? 0 : -1;
						hour.focus();
					}
					return;
				}
				if (e.key === 'Enter') {
					e.preventDefault();
					openBlock();
				} else if (e.key === ' ' && block.isTask) {
					e.preventDefault();
					void this.plugin.store.cycleTask(block.path, block.line, block.raw).then(() => this.plugin.refreshAll());
				}
			});
		}

		// Current-time hairline + gutter time pill when viewing today.
		if (this.selectedDate === today) {
			const nowLine = timeline.createDiv({ cls: 'dp-now-line' });
			nowLine.createSpan({ cls: 'dp-now-label', text: nowTime() });
			nowLine.createSpan({ cls: 'dp-now-dot' });
			this.positionNowLine(nowLine, startHour, endHour);
		}
	}

	private positionNowLine(lineEl: HTMLElement, startHour: number, endHour: number): void {
		const now = new Date();
		const mins = now.getHours() * 60 + now.getMinutes();
		const startMin = startHour * 60;
		const endMin = endHour * 60;
		if (mins < startMin || mins > endMin) {
			lineEl.style.display = 'none';
			return;
		}
		lineEl.style.display = '';
		lineEl.style.top = `${((mins - startMin) / (endMin - startMin)) * 100}%`;
		// The hour label beside the time-now label gives way to it.
		lineEl.parentElement?.querySelectorAll<HTMLElement>('.dp-hour-label').forEach((el, i) => {
			el.toggleClass('is-near-now', Math.abs(mins - (startHour + i) * 60) < 15);
		});
		const label = lineEl.querySelector<HTMLElement>('.dp-now-label');
		if (label) label.setText(nowTime(now));
	}

	private updateNowLine(): void {
		const lineEl = this.contentEl.querySelector<HTMLElement>('.dp-now-line');
		if (!lineEl) return;
		const startHour = Math.max(0, Math.min(22, this.plugin.settings.timelineStartHour));
		const endHour = Math.max(startHour + 1, Math.min(24, this.plugin.settings.timelineEndHour));
		this.positionNowLine(lineEl, startHour, endHour);
	}

	private renderCompactBlockItem(parent: HTMLElement, block: TimeBlock): void {
		const closed = block.status === 'done' || block.status === 'cancelled';
		const row = parent.createDiv({ cls: `dp-task-row${closed ? ' is-done' : ''}` });
		if (block.isTask) this.taskBox(row, block.mark, block.path, block.line, block.raw);
		row.createSpan({ cls: 'dp-time-badge', text: `${block.start}–${block.end}` });
		const btn = row.createEl('button', { cls: 'dp-task-link', text: plainTaskText(block.text), attr: { type: 'button' } });
		this.draggable(row, btn, { kind: 'block', block, date: this.selectedDate }, block.text);
		btn.addEventListener('click', () => { void this.plugin.openFileAtLine(block.path, block.line, 'notes'); });
	}

	private renderTasksCard(parent: HTMLElement, summary: ReturnType<DailyPlannerPlugin['store']['getDaySummary']>, today: string): void {
		const card = parent.createDiv({ cls: 'dp-card dp-tasks-card' });
		const head = card.createDiv({ cls: 'dp-card-head' });
		const title = head.createDiv({ cls: 'dp-card-title' });
		setIcon(title.createSpan({ cls: 'dp-card-icon' }), 'list-checks');
		title.createSpan({ text: 'Tasks' });
		if (summary.totalItems > 0) {
			head.createSpan({ cls: 'dp-card-meta', text: `${summary.doneItems} / ${summary.totalItems} done` });
		}

		// Progress bar when there are checklist items.
		if (summary.totalItems > 0) {
			const pct = Math.round((summary.doneItems / summary.totalItems) * 100);
			const bar = card.createDiv({ cls: 'dp-progress' });
			const fill = bar.createDiv({ cls: `dp-progress-fill${pct === 100 ? ' is-complete' : ''}` });
			fill.style.width = `${pct}%`;
		}

		// Carry-over banner when viewing today and previous daily note has unfinished tasks.
		if (this.selectedDate === today && !summary.locked) {
			const prev = this.plugin.store.previousUnfinishedInfo(today);
			if (prev) {
				const banner = card.createDiv({ cls: 'dp-rollover-banner' });
				const lead = banner.createDiv({ cls: 'dp-rollover-lead' });
				setIcon(lead.createSpan({ cls: 'dp-rollover-icon' }), 'arrow-down');
				lead.createSpan({
					text: `${prev.count} unfinished ${prev.count === 1 ? 'task' : 'tasks'} from ${relativeDayLabel(prev.fromIso, today).toLowerCase()}`,
				});
				const carryBtn = banner.createEl('button', { cls: 'dp-btn', text: 'Carry over', attr: { type: 'button' } });
				carryBtn.addEventListener('click', () => {
					void this.plugin.store.carryOverFromPrevious(today).then((res) => {
						new Notice(res.added > 0 ? `Carried over ${res.added} ${res.added === 1 ? 'task' : 'tasks'}.` : 'Those tasks are already in today\'s note.');
						this.plugin.refreshAll();
					});
				});
			}
		}

		// Inline quick-add task input.
		if (!summary.locked) {
			const form = card.createEl('form', { cls: 'dp-inline-form' });
			const input = form.createEl('input', {
				cls: 'dp-input dp-input-grow',
				attr: { type: 'text', placeholder: 'Add a task for this day…', 'aria-label': 'Add a task' },
			});
			const btn = form.createEl('button', { cls: 'dp-btn', text: 'Add', attr: { type: 'submit' } });
			btn.setAttribute('aria-label', 'Add task');
			form.addEventListener('submit', (e) => {
				e.preventDefault();
				const text = input.value.trim();
				if (!text) return;
				void this.plugin.store.addTask(this.selectedDate, text).then(() => {
					this.plugin.refreshAll();
				});
			});
		}

		// Daily note tasks. Dropped on the card, a task or block goes to the end of this day's tasks (a block leaving the
		// schedule); dropped on the list, between the tasks where the line shows.
		const date = this.selectedDate;
		const takesTask = (item: PlannerItem) => this.movable(item) && (item.kind === 'block' || item.task.fromDailyNote || item.date !== date);
		if (!summary.locked) {
			dropTarget(card, {
				accepts: takesTask,
				drop: (_e, item) => this.moveTo(item, { date, start: item.kind === 'block' ? null : undefined }),
			});
		}
		if (summary.dailyTasks.length > 0) {
			const list = card.createDiv({ cls: 'dp-task-list' });
			const rows = summary.dailyTasks.map((task) => this.renderTaskRow(list, task, today, false, summary.dailyTasks));
			if (!summary.locked) {
				/** Where in the list the pointer is: before which row, or after the last. */
				const slot = (e: DragEvent): number => {
					const i = rows.findIndex((r) => { const b = r.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; });
					return i < 0 ? rows.length : i;
				};
				const clear = () => { for (const r of rows) r.removeClass('is-drop-before', 'is-drop-after'); };
				dropTarget(list, {
					accepts: (item) => takesTask(item) && (item.kind === 'block' || item.task.fromDailyNote),
					over: (e) => {
						clear();
						const i = slot(e);
						if (i < rows.length) rows[i]!.addClass('is-drop-before');
						else rows[rows.length - 1]!.addClass('is-drop-after');
					},
					leave: clear,
					drop: (e, item) => {
						const before = summary.dailyTasks[slot(e)];
						this.moveTo(item, { date, start: item.kind === 'block' ? null : undefined, before: before && before.raw !== (item.kind === 'task' ? item.task.raw : '') ? before : undefined });
					},
				});
			}
		} else if (!summary.troveTasks.length && !summary.overdueTasks.length) {
			card.createDiv({
				cls: 'dp-empty empty-message',
				text: summary.locked ? 'This daily note is locked.' : 'No tasks yet for this day.',
			});
		}

		// Trove tasks due/scheduled on this day.
		if (summary.troveTasks.length > 0) {
			const sub = card.createDiv({ cls: 'dp-subhead', text: `From trove (${summary.troveTasks.length})` });
			sub.setAttribute('role', 'heading');
			sub.setAttribute('aria-level', '3');
			const list = card.createDiv({ cls: 'dp-task-list' });
			for (const task of summary.troveTasks) {
				this.renderTaskRow(list, task, today, false);
			}
		}

		// Overdue tasks from trove (shown on today).
		if (summary.overdueTasks.length > 0) {
			const sub = card.createDiv({ cls: 'dp-subhead is-overdue', text: `Overdue (${summary.overdueTasks.length})` });
			sub.setAttribute('role', 'heading');
			sub.setAttribute('aria-level', '3');
			const list = card.createDiv({ cls: 'dp-task-list' });
			for (const task of summary.overdueTasks) {
				this.renderTaskRow(list, task, today, true);
			}
		}
	}

	private renderTaskRow(parent: HTMLElement, task: PlannerTask, today: string, isOverdue: boolean, order?: PlannerTask[]): HTMLElement {
		const closed = task.status === 'done' || task.status === 'cancelled';
		const row = parent.createDiv({ cls: `dp-task-row${closed ? ' is-done' : ''}${isOverdue ? ' is-overdue' : ''} is-p${task.priority}` });

		this.taskBox(row, task.mark, task.path, task.line, task.raw);

		const body = row.createDiv({ cls: 'dp-task-body' });
		const link = body.createEl('button', {
			cls: 'dp-task-link',
			text: plainTaskText(task.text),
			attr: { type: 'button', title: 'Open in note' },
		});
		link.addEventListener('click', () => {
			void this.plugin.openFileAtLine(task.path, task.line, 'notes');
		});
		// Shown on today when overdue, it moves from its due date; otherwise from the day shown.
		this.draggable(row, link, { kind: 'task', task, date: isOverdue && task.due ? task.due : this.selectedDate }, task.text, order);

		const metaParts: string[] = [];
		if (!task.fromDailyNote) metaParts.push(task.path.split('/').pop()!.replace(/\.md$/i, ''));
		if (isOverdue && task.due) metaParts.push(relativeDayLabel(task.due, today));
		for (const tag of task.tags) metaParts.push(`#${tag}`);
		if (metaParts.length > 0) {
			body.createSpan({ cls: 'dp-task-meta', text: metaParts.join(' · ') });
		}

		// Quick defer-to-tomorrow button for open daily note tasks.
		if (task.fromDailyNote && !closed) {
			const tomorrow = addDays(this.selectedDate, 1);
			const moveBtn = row.createEl('button', {
				cls: 'dp-icon-btn dp-task-defer',
				attr: { type: 'button', title: `Move to ${formatShortDate(tomorrow)}`, 'aria-label': `Move to ${formatShortDate(tomorrow)}` },
			});
			setIcon(moveBtn, 'arrow-right');
			moveBtn.addEventListener('click', () => {
				void this.plugin.store.moveDailyTaskToDate(task, tomorrow).then(() => {
					new Notice(`Moved task to ${tomorrow}.`);
					this.plugin.refreshAll();
				});
			});
		}

		return row;
	}

	private renderNotesCard(parent: HTMLElement, summary: ReturnType<DailyPlannerPlugin['store']['getDaySummary']>): void {
		const card = parent.createDiv({ cls: 'dp-card dp-notes-card' });
		const head = card.createDiv({ cls: 'dp-card-head' });
		const title = head.createDiv({ cls: 'dp-card-title' });
		setIcon(title.createSpan({ cls: 'dp-card-icon' }), 'file-text');
		title.createSpan({ text: 'Daily note' });

		const actions = head.createDiv({ cls: 'dp-card-actions' });
		const besideBtn = actions.createEl('button', {
			cls: 'dp-tool-btn',
			text: summary.file ? 'Open beside' : 'Create',
			attr: { type: 'button' },
		});
		besideBtn.addEventListener('click', () => {
			void this.plugin.openDailyNote(this.selectedDate, 'right');
		});

		if (!summary.locked) {
			const form = card.createEl('form', { cls: 'dp-inline-form' });
			const input = form.createEl('input', {
				cls: 'dp-input dp-input-grow',
				attr: { type: 'text', placeholder: 'Jot a quick note…', 'aria-label': 'Jot a quick note' },
			});
			form.createEl('button', { cls: 'dp-btn', text: 'Save', attr: { type: 'submit' } });
			form.addEventListener('submit', (e) => {
				e.preventDefault();
				const text = input.value.trim();
				if (!text) return;
				void this.plugin.store.appendQuickNote(this.selectedDate, text).then(() => {
					this.plugin.refreshAll();
				});
			});
		}

		if (summary.locked) {
			card.createDiv({ cls: 'dp-empty', text: 'This daily note is locked.' });
		} else if (summary.notesMarkdown) {
			const preview = card.createDiv({ cls: 'dp-notes-preview markdown-rendered' });
			void MarkdownRenderer.render(
				this.app,
				summary.notesMarkdown,
				preview,
				summary.file?.path ?? '',
				this,
			);
		} else {
			card.createDiv({
				cls: 'dp-empty empty-message',
				text: summary.file ? 'No notes written under Notes yet.' : 'Create today\'s note or jot a quick note above.',
			});
		}
	}

	private renderSidebarCalendarCard(parent: HTMLElement, today: string): void {
		const card = parent.createDiv({ cls: 'dp-card dp-cal-card' });
		const head = card.createDiv({ cls: 'dp-mini-cal-head' });

		const prev = head.createEl('button', { cls: 'dp-icon-btn', attr: { type: 'button', 'aria-label': 'Previous month' } });
		setIcon(prev, 'chevron-left');
		prev.addEventListener('click', () => {
			const next = addMonths(this.calYear, this.calMonth, -1);
			this.calYear = next.year;
			this.calMonth = next.month;
			this.render();
		});

		const monthBtn = head.createEl('button', {
			cls: 'dp-mini-cal-title',
			text: formatMonthYear(this.calYear, this.calMonth),
			attr: { type: 'button', title: 'Jump to today' },
		});
		monthBtn.addEventListener('click', () => this.setDate(today));

		const next = head.createEl('button', { cls: 'dp-icon-btn', attr: { type: 'button', 'aria-label': 'Next month' } });
		setIcon(next, 'chevron-right');
		next.addEventListener('click', () => {
			const nextM = addMonths(this.calYear, this.calMonth, 1);
			this.calYear = nextM.year;
			this.calMonth = nextM.month;
			this.render();
		});

		const grid = card.createDiv({ cls: 'dp-mini-cal-grid' });
		for (const d of weekdayHeaders(this.plugin.settings.weekStart)) {
			grid.createDiv({ cls: 'dp-mini-cal-dow', text: d.slice(0, 2) });
		}
		const notes = this.plugin.store.datesWithNotes();
		const openItems = this.plugin.store.datesWithOpenItems();

		const miniDays: { el: HTMLElement; iso: string }[] = [];
		for (const cell of monthGrid(this.calYear, this.calMonth, this.plugin.settings.weekStart)) {
			const btn = grid.createEl('button', {
				cls: 'dp-mini-cal-day',
				attr: { type: 'button', 'aria-label': formatLongDate(cell.iso), 'aria-pressed': String(cell.iso === this.selectedDate) },
			});
			if (!cell.inMonth) btn.addClass('is-outside');
			if (cell.iso === today) btn.addClass('is-today');
			if (cell.iso === this.selectedDate) btn.addClass('is-selected');
			btn.createSpan({ cls: 'dp-mini-cal-num', text: String(cell.day) });
			if (notes.has(cell.iso) || openItems.has(cell.iso)) {
				const dots = btn.createSpan({ cls: 'dp-mini-cal-dots' });
				if (notes.has(cell.iso)) dots.createSpan({ cls: 'dp-dot is-note' });
				if (openItems.has(cell.iso)) dots.createSpan({ cls: 'dp-dot is-task' });
			}
			btn.addEventListener('click', () => this.setDate(cell.iso));
			btn.addEventListener('dblclick', () => { void this.plugin.openDailyNote(cell.iso, 'tab'); });
			btn.title = `${formatLongDate(cell.iso)}: Enter to show it, ${Platform.isMacOS ? '⌘' : 'Ctrl+'}Enter or a double-click to open its note`;
			miniDays.push({ el: btn, iso: cell.iso });
		}
		// Moving past this month shows the next (or last) one, the day kept.
		this.calendarKeys(miniDays, 'mini', (iso) => { const p = parseIsoDate(iso)!; this.calYear = p.year; this.calMonth = p.month; this.render(); });
	}

	/* ----------------------------------------------------------------------- Week view */

	private renderWeekView(parent: HTMLElement, today: string): void {
		const days = weekDates(this.selectedDate, this.plugin.settings.weekStart);
		const grid = parent.createDiv({ cls: 'dp-week-grid' });

		for (const iso of days) {
			const summary = this.plugin.store.getDaySummary(iso, today);
			const dow = dayOfWeek(iso);
			const isWeekend = dow === 0 || dow === 6;
			const parsed = parseIsoDate(iso)!;

			const col = grid.createDiv({
				cls: `dp-week-col${iso === today ? ' is-today' : ''}${iso === this.selectedDate ? ' is-selected' : ''}${isWeekend ? ' is-weekend' : ''}`,
			});

			const head = col.createDiv({ cls: 'dp-week-head' });
			const dayBtn = head.createEl('button', { cls: 'dp-week-day-btn', attr: { type: 'button', title: formatLongDate(iso) } });
			dayBtn.createSpan({ cls: 'dp-week-dow', text: WEEKDAYS_SHORT[dow] });
			const numWrap = dayBtn.createSpan({ cls: 'dp-week-num-wrap' });
			numWrap.createSpan({ cls: 'dp-week-num', text: String(parsed.day) });
			if (summary.file) numWrap.createSpan({ cls: 'dp-dot is-note', attr: { title: 'Daily note exists' } });
			dayBtn.addEventListener('click', () => {
				this.selectedDate = iso;
				this.setMode('day');
			});

			const headRight = head.createDiv({ cls: 'dp-week-head-right' });
			if (summary.totalItems > 0) {
				headRight.createSpan({ cls: 'dp-week-count', text: `${summary.doneItems}/${summary.totalItems}` });
			}
			const noteBtn = headRight.createEl('button', {
				cls: 'dp-icon-btn dp-week-note-btn',
				attr: { type: 'button', title: summary.file ? 'Open daily note' : 'Create daily note', 'aria-label': `Open note for ${iso}` },
			});
			setIcon(noteBtn, summary.file ? 'file-text' : 'file-plus');
			noteBtn.addEventListener('click', () => { void this.plugin.openDailyNote(iso, 'tab'); });

			// A task or block dropped on a day moves to it, keeping its time.
			if (!summary.locked) dropTarget(col, { accepts: (item) => this.movable(item) && item.date !== iso, drop: (_e, item) => this.moveTo(item, { date: iso }) });

			const list = col.createDiv({ cls: 'dp-week-items' });
			for (const b of summary.blocks) {
				const closed = b.status === 'done' || b.status === 'cancelled';
				const item = list.createDiv({ cls: `dp-week-block${closed ? ' is-done' : ''}` });
				if (b.isTask) this.taskBox(item, b.mark, b.path, b.line, b.raw);
				const info = item.createDiv({ cls: 'dp-week-item-body' });
				info.createSpan({ cls: 'dp-week-time', text: b.start });
				const btn = info.createEl('button', { cls: 'dp-task-link', text: plainTaskText(b.text), attr: { type: 'button' } });
				btn.addEventListener('click', () => { void this.plugin.openFileAtLine(b.path, b.line, 'notes'); });
				this.draggable(item, btn, { kind: 'block', block: b, date: iso }, b.text);
			}

			for (const t of [...summary.dailyTasks, ...summary.troveTasks]) {
				const closed = t.status === 'done' || t.status === 'cancelled';
				const item = list.createDiv({ cls: `dp-week-task${closed ? ' is-done' : ''}` });
				this.taskBox(item, t.mark, t.path, t.line, t.raw);
				const btn = item.createEl('button', { cls: 'dp-task-link', text: plainTaskText(t.text), attr: { type: 'button' } });
				btn.addEventListener('click', () => { void this.plugin.openFileAtLine(t.path, t.line, 'notes'); });
				this.draggable(item, btn, { kind: 'task', task: t, date: iso }, t.text);
			}

			if (!summary.locked) {
				const addForm = col.createEl('form', { cls: 'dp-week-add' });
				const input = addForm.createEl('input', {
					cls: 'dp-input dp-week-input',
					attr: { type: 'text', placeholder: '+ Add task…', 'aria-label': `Add task for ${iso}` },
				});
				addForm.addEventListener('submit', (e) => {
					e.preventDefault();
					const text = input.value.trim();
					if (!text) return;
					void this.plugin.store.addTask(iso, text).then(() => this.plugin.refreshAll());
				});
			}
		}
	}

	/* ----------------------------------------------------------------------- Month view */

	private renderMonthView(parent: HTMLElement, today: string): void {
		const wrap = parent.createDiv({ cls: 'dp-month-wrap' });
		const header = wrap.createDiv({ cls: 'dp-month-header' });
		for (const d of weekdayHeaders(this.plugin.settings.weekStart)) {
			header.createDiv({ cls: 'dp-month-dow', text: d });
		}

		const grid = wrap.createDiv({ cls: 'dp-month-grid' });
		const cells = monthGrid(this.calYear, this.calMonth, this.plugin.settings.weekStart);
		const monthDays: { el: HTMLElement; iso: string }[] = [];

		for (const cell of cells) {
			const summary = this.plugin.store.getDaySummary(cell.iso, today);
			const dow = dayOfWeek(cell.iso);
			const isWeekend = dow === 0 || dow === 6;
			const box = grid.createDiv({
				cls: `dp-month-cell${cell.inMonth ? '' : ' is-outside'}${cell.iso === today ? ' is-today' : ''}${cell.iso === this.selectedDate ? ' is-selected' : ''}${isWeekend ? ' is-weekend' : ''}`,
			});

			const top = box.createDiv({ cls: 'dp-month-cell-head' });
			const numBtn = top.createEl('button', {
				cls: 'dp-month-day-num',
				text: String(cell.day),
				attr: { type: 'button', 'aria-label': formatLongDate(cell.iso) },
			});
			numBtn.addEventListener('click', () => {
				this.selectedDate = cell.iso;
				this.focusNext = `mini:${cell.iso}`;
				this.setMode('day');
			});
			monthDays.push({ el: numBtn, iso: cell.iso });

			const rightMeta = top.createDiv({ cls: 'dp-month-cell-meta' });
			if (summary.totalItems > 0) {
				rightMeta.createSpan({ cls: 'dp-month-count', text: `${summary.doneItems}/${summary.totalItems}` });
			}
			if (summary.file) {
				rightMeta.createSpan({ cls: 'dp-dot is-note dp-month-note-dot', attr: { title: 'Daily note exists' } });
				const noteIcon = rightMeta.createEl('button', {
					cls: 'dp-icon-btn dp-month-note-btn',
					attr: { type: 'button', title: 'Open daily note', 'aria-label': `Open daily note for ${cell.iso}` },
				});
				setIcon(noteIcon, 'file-text');
				noteIcon.addEventListener('click', (e) => {
					e.stopPropagation();
					void this.plugin.openDailyNote(cell.iso, 'tab');
				});
			}

			const previews: { label: string; done: boolean; time?: string; isBlock: boolean; item: PlannerItem }[] = [
				...summary.blocks.map((b) => ({ label: plainTaskText(b.text), done: b.status === 'done', time: b.start, isBlock: true, item: { kind: 'block' as const, block: b, date: cell.iso } })),
				...summary.dailyTasks.map((t) => ({ label: plainTaskText(t.text), done: t.status === 'done', isBlock: false, item: { kind: 'task' as const, task: t, date: cell.iso } })),
				...summary.troveTasks.map((t) => ({ label: plainTaskText(t.text), done: t.status === 'done', isBlock: false, item: { kind: 'task' as const, task: t, date: cell.iso } })),
			];
			// A task or block dropped on a day moves to it, keeping its time; the days of the months either side take
			// drops too, and holding over Previous or Next turns to another month.
			if (!summary.locked) dropTarget(box, { accepts: (item) => this.movable(item) && item.date !== cell.iso, drop: (_e, item) => this.moveTo(item, { date: cell.iso }) });

			// Compact dots shown on narrow panes (< 560px) where text previews cannot fit.
			if (summary.file || previews.length > 0) {
				const compactDots = box.createDiv({ cls: 'dp-month-compact-dots' });
				if (summary.file) compactDots.createSpan({ cls: 'dp-dot is-note' });
				if (previews.some((p) => !p.done)) compactDots.createSpan({ cls: 'dp-dot is-task' });
			}

			const itemsEl = box.createDiv({ cls: 'dp-month-items' });
			for (const p of previews.slice(0, 3)) {
				// A preview: the keyboard moves through the days (Enter opens one in Day, where its items move by the keys).
				const row = itemsEl.createDiv({ cls: `dp-month-item${p.done ? ' is-done' : ''}${p.isBlock ? ' is-block' : ''}` });
				if (p.time) row.createSpan({ cls: 'dp-month-item-time', text: p.time });
				row.createSpan({ cls: 'dp-month-item-text', text: p.label });
				if (!summary.locked) dragItem(row, p.item, p.label);
			}
			if (previews.length > 3) {
				itemsEl.createDiv({ cls: 'dp-month-more', text: `+${previews.length - 3} more` });
			}

			box.addEventListener('click', (e) => {
				if ((e.target as HTMLElement).closest('button')) return;
				this.selectedDate = cell.iso;
				this.setMode('day');
			});
		}
		this.calendarKeys(monthDays, 'month', (iso) => { const p = parseIsoDate(iso)!; this.calYear = p.year; this.calMonth = p.month; this.selectedDate = iso; this.render(); });
	}
}

/** The planner's key for an item, to keep the keyboard on it when it moves. */
function itemKey(item: PlannerItem, words: string): string {
	return `item:${item.kind}:${plainTaskText(words)}`;
}

