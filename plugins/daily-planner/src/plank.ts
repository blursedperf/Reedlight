/**
 * The Daily plank in the Jetty: quick actions, a responsive mini calendar (2-column beside today's
 * agenda in the wide Jetty, compact week strip with month toggle in narrow sidebars), the selected
 * day's note, schedule blocks, tasks (from the daily note and due across the trove), and recent notes.
 * Rows use JettyPlankUI so ↑↓, Enter, Mod+Enter, Space (check off) and → (actions) work natively.
 */
import { type JettyAction, type JettyPlank, type JettyPlankUI, Notice, type OpenWhere, createTaskBox, nextTaskState, setIcon, taskState } from '@ragstone/api';
import {
	addDays,
	addMonths,
	formatLongDate,
	formatMonthYear,
	formatWeekdayShort,
	isoDate,
	monthGrid,
	parseIsoDate,
	relativeDayLabel,
	weekDates,
	weekdayHeaders,
} from './dates';
import { type PlannerTask, type TimeBlock, plainTaskText } from './parser';
import type DailyPlannerPlugin from './main';

export const DAILY_PLANK = 'daily';

export interface DailyPlankState {
	selectedDate: string;
	viewYear: number;
	viewMonth: number;
	/** A day of the week the compact strip shows: the chosen day's, until ← → go past it. */
	stripDate: string;
	/** In narrow pinned sidebars, whether the full 6-week month grid is expanded (default compact week strip). */
	expandNarrowCalendar: boolean;
}

export function createDailyPlankState(): DailyPlankState {
	const today = isoDate();
	const p = parseIsoDate(today)!;
	return { selectedDate: today, viewYear: p.year, viewMonth: p.month, stripDate: today, expandNarrowCalendar: false };
}

export function dailyPlank(plugin: DailyPlannerPlugin, state: DailyPlankState): JettyPlank {
	return {
		id: DAILY_PLANK,
		title: 'Daily',
		icon: 'calendar-days',
		render: (el, { ui }) => {
			if (!ui) return;
			renderDailyPlank(plugin, state, el, ui);
		},
	};
}

function selectDate(state: DailyPlankState, iso: string): void {
	state.selectedDate = iso;
	state.stripDate = iso;
	const p = parseIsoDate(iso);
	if (p) {
		state.viewYear = p.year;
		state.viewMonth = p.month;
	}
}

function renderDailyPlank(
	plugin: DailyPlannerPlugin,
	state: DailyPlankState,
	el: HTMLElement,
	ui: JettyPlankUI,
): void {
	el.addClass('daily-planner-plank');
	const root = el.createDiv({ cls: 'daily-planner-plank' });
	const today = isoDate();
	const selected = state.selectedDate || today;
	const summary = plugin.store.getDaySummary(selected, today);
	const todayFile = plugin.store.getDailyFile(today);
	const rollover = selected === today ? plugin.store.previousUnfinishedInfo(today) : null;

	// Quick action chips along the top.
	const bar = root.createDiv({ cls: 'jetty-filter', attr: { role: 'group', 'aria-label': 'Daily actions' } });
	ui.row(bar, 'Open planner', () => {
		ui.close();
		void plugin.activatePlannerView({ date: selected });
	}, { cls: 'jetty-chip mod-cta', icon: 'calendar-days', label: 'Open Daily Planner in a tab' });

	ui.row(bar, todayFile ? "Today's note" : 'Create today', (where) => {
		ui.close();
		void plugin.openDailyNote(today, where);
	}, { cls: 'jetty-chip', icon: todayFile ? 'file-text' : 'file-plus' });

	ui.row(bar, 'Add', () => {
		plugin.openQuickAdd({ date: selected });
	}, { cls: 'jetty-chip', icon: 'plus', label: `Add task or time block to ${selected}` });

	if (rollover) {
		ui.row(bar, `Carry over (${rollover.count})`, async () => {
			const res = await plugin.carryOver(today);
			if (res.added > 0) new Notice(`Carried over ${res.added} ${res.added === 1 ? 'task' : 'tasks'} from ${res.fromIso}.`);
			else new Notice('All unfinished tasks are already in today\'s note.');
			plugin.refreshAll();
			await ui.refresh();
		}, { cls: 'jetty-chip dp-chip-warn', icon: 'arrow-down', label: `Carry over unfinished tasks from ${rollover.fromIso}` });
	}

	// Responsive 2-column split: calendar beside agenda in wide Jetty, stacked in narrow sidebars.
	const split = root.createDiv({ cls: 'dp-plank-split' });
	const calCol = split.createDiv({ cls: 'dp-plank-cal-col' });
	const agendaCol = split.createDiv({ cls: 'dp-plank-agenda-col' });

	renderMiniCalendar(calCol, plugin, state, today, () => void ui.refresh(), (iso) => {
		ui.close();
		void plugin.openDailyNote(iso, 'current');
	});

	if (!plugin.store.ready) {
		ui.empty(agendaCol, 'Loading daily notes…');
		return;
	}

	// Selected day section.
	const rel = relativeDayLabel(selected, today);
	const dayHeading = rel === formatWeekdayShort(selected) || (rel.includes(' ') && /^\d/.test(rel))
		? formatWeekdayShort(selected)
		: `${rel} · ${formatWeekdayShort(selected)}`;
	const daySec = ui.section(agendaCol, dayHeading);
	if (selected === today) daySec.parentElement?.addClass('is-today');

	const progressText = summary.locked
		? 'Locked note'
		: summary.totalItems > 0
			? `${summary.doneItems}/${summary.totalItems} done`
			: summary.file ? 'Daily note' : 'Not created yet';

	const noteActions = (): JettyAction[] => [
		{ title: summary.file ? 'Open daily note' : 'Create daily note', icon: 'file-text', run: () => { ui.close(); void plugin.openDailyNote(selected, 'current'); } },
		{ title: 'Open to the right', icon: 'separator-vertical', stay: !document.body.hasClass('is-compact'), run: () => { ui.close(); void plugin.openDailyNote(selected, 'right'); } },
		{ title: 'Open in Daily Planner tab', icon: 'calendar-days', run: () => { ui.close(); void plugin.activatePlannerView({ date: selected }); } },
		{ title: 'Add time block…', icon: 'clock', stay: true, run: () => { plugin.openQuickAdd({ date: selected, mode: 'block' }); } },
		{ title: 'Add task…', icon: 'plus', stay: true, run: () => { plugin.openQuickAdd({ date: selected, mode: 'task' }); } },
		{
			title: 'Carry over unfinished tasks',
			icon: 'arrow-down',
			stay: true,
			run: async () => {
				const res = await plugin.carryOver(selected);
				new Notice(res.added > 0 ? `Carried over ${res.added} ${res.added === 1 ? 'task' : 'tasks'}.` : 'No unfinished tasks to carry over.');
				plugin.refreshAll();
			},
		},
	];

	const noteRow = ui.row(
		daySec,
		summary.file ? formatLongDate(selected) : `Create ${formatLongDate(selected)}`,
		(where) => {
			ui.close();
			void plugin.openDailyNote(selected, where);
		},
		{
			icon: summary.locked ? 'lock' : summary.file ? 'file-text' : 'file-plus',
			detail: progressText,
			badge: summary.totalItems > 0 ? `${summary.doneItems}/${summary.totalItems}` : undefined,
			actions: noteActions,
		},
	);
	if (summary.file) noteRow.dataset.path = summary.file.path;

	// Schedule blocks for the selected day.
	if (summary.blocks.length > 0) {
		const schedSec = ui.section(agendaCol, 'Schedule', summary.blocks.length);
		for (const block of summary.blocks) {
			renderBlockRow(plugin, ui, schedSec, block);
		}
	}

	// Tasks for the selected day (daily note tasks + trove tasks due/scheduled today).
	const dayTasks = [...summary.dailyTasks, ...summary.troveTasks];
	if (dayTasks.length > 0) {
		const tasksSec = ui.section(agendaCol, 'Tasks', dayTasks.length);
		for (const task of dayTasks) {
			renderTaskRow(plugin, ui, tasksSec, task, selected, today);
		}
	}

	// Overdue trove tasks (shown when viewing today).
	if (summary.overdueTasks.length > 0) {
		const overSec = ui.section(agendaCol, 'Overdue', summary.overdueTasks.length);
		overSec.parentElement?.addClass('is-overdue');
		for (const task of summary.overdueTasks.slice(0, 10)) {
			renderTaskRow(plugin, ui, overSec, task, selected, today, true);
		}
	}

	if (!summary.blocks.length && !dayTasks.length && !summary.overdueTasks.length) {
		ui.empty(agendaCol, summary.locked
			? 'This daily note is locked.'
			: 'Nothing scheduled yet. Press “Add” or open the Daily Planner tab to plan this day.');
	}

	// Recent daily notes for quick switching.
	const recent = plugin.store.recentDailyDates(5).filter((d) => d !== selected);
	if (recent.length > 0) {
		const recSec = ui.section(agendaCol, 'Recent daily notes', recent.length);
		for (const d of recent) {
			const recSummary = plugin.store.getDaySummary(d, today);
			const row = ui.row(
				recSec,
				formatWeekdayShort(d),
				(where) => {
					ui.close();
					void plugin.openDailyNote(d, where);
				},
				{
					icon: recSummary.locked ? 'lock' : 'calendar',
					detail: relativeDayLabel(d, today),
					badge: recSummary.totalItems > 0 ? `${recSummary.doneItems}/${recSummary.totalItems}` : undefined,
					actions: () => [
						{ title: 'Open daily note', icon: 'file-text', run: () => { ui.close(); void plugin.openDailyNote(d, 'current'); } },
						{ title: 'Open in Daily Planner tab', icon: 'calendar-days', run: () => { ui.close(); void plugin.activatePlannerView({ date: d }); } },
						{ title: 'Show in plank', icon: 'calendar', stay: true, run: () => { selectDate(state, d); void ui.refresh(); } },
					],
				},
			);
			if (recSummary.file) row.dataset.path = recSummary.file.path;
		}
	}
}

/**
 * A calendar control as one of the plank's items, so the arrows reach it (by where it is drawn: along the month's
 * buttons, across and down the days) and Enter presses it; `key` finds it again when the plank is drawn again.
 */
function calendarItem(btn: HTMLElement, key: string): void {
	btn.dataset.jettyItem = '';
	btn.dataset.jettyKey = key;
	btn.addEventListener('jetty-choose', () => btn.click());
}

function renderMiniCalendar(
	parent: HTMLElement,
	plugin: DailyPlannerPlugin,
	state: DailyPlankState,
	today: string,
	onRefresh: () => void,
	onOpenNote: (iso: string) => void,
): void {
	const cal = parent.createDiv({ cls: `dp-mini-cal${state.expandNarrowCalendar ? ' is-expanded' : ''}` });
	const head = cal.createDiv({ cls: 'dp-mini-cal-head' });

	const prevBtn = head.createEl('button', { cls: 'dp-icon-btn', attr: { type: 'button', 'aria-label': 'Previous month', title: 'Previous month' } });
	setIcon(prevBtn, 'chevron-left');
	calendarItem(prevBtn, 'cal:prev');
	prevBtn.addEventListener('click', () => {
		const next = addMonths(state.viewYear, state.viewMonth, -1);
		state.viewYear = next.year;
		state.viewMonth = next.month;
		onRefresh();
	});

	// Away from today, a Today button joins the row: the month's short name leaves it room in a narrow calendar.
	const todayP = parseIsoDate(today)!;
	const awayFromToday = state.selectedDate !== today || state.viewYear !== todayP.year || state.viewMonth !== todayP.month;
	const monthBtn = head.createEl('button', {
		cls: 'dp-mini-cal-title',
		text: formatMonthYear(state.viewYear, state.viewMonth, awayFromToday),
		attr: { type: 'button', title: 'Jump to today', 'aria-label': `${formatMonthYear(state.viewYear, state.viewMonth)}: jump to today` },
	});
	calendarItem(monthBtn, 'cal:month');
	monthBtn.addEventListener('click', () => {
		selectDate(state, today);
		onRefresh();
	});

	const nextBtn = head.createEl('button', { cls: 'dp-icon-btn', attr: { type: 'button', 'aria-label': 'Next month', title: 'Next month' } });
	setIcon(nextBtn, 'chevron-right');
	calendarItem(nextBtn, 'cal:next');
	nextBtn.addEventListener('click', () => {
		const next = addMonths(state.viewYear, state.viewMonth, 1);
		state.viewYear = next.year;
		state.viewMonth = next.month;
		onRefresh();
	});

	if (awayFromToday) {
		const todayBtn = head.createEl('button', { cls: 'dp-mini-cal-today', text: 'Today', attr: { type: 'button' } });
		calendarItem(todayBtn, 'cal:today');
		todayBtn.addEventListener('click', () => {
			selectDate(state, today);
			onRefresh();
		});
	}

	// In narrow pinned sidebars, allow toggling between the compact 1-week strip and full month grid.
	const expandBtn = head.createEl('button', {
		cls: 'dp-icon-btn dp-mini-cal-expand',
		attr: {
			type: 'button',
			'aria-expanded': String(state.expandNarrowCalendar),
			'aria-label': state.expandNarrowCalendar ? 'Show week strip' : 'Show full month',
			title: state.expandNarrowCalendar ? 'Show week strip' : 'Show full month',
		},
	});
	setIcon(expandBtn, state.expandNarrowCalendar ? 'chevron-up' : 'chevron-down');
	calendarItem(expandBtn, 'cal:expand');
	expandBtn.addEventListener('click', () => {
		state.expandNarrowCalendar = !state.expandNarrowCalendar;
		onRefresh();
	});

	const grid = cal.createDiv({ cls: 'dp-mini-cal-grid' });
	for (const dayName of weekdayHeaders(plugin.settings.weekStart)) {
		grid.createDiv({ cls: 'dp-mini-cal-dow', text: dayName.slice(0, 2) });
	}

	const notes = plugin.store.datesWithNotes();
	const openItems = plugin.store.datesWithOpenItems();
	const cells = monthGrid(state.viewYear, state.viewMonth, plugin.settings.weekStart);
	// The strip's week; in a month without it (after ‹ or ›), that month's first, so the strip is never empty.
	const stripDate = cells.some((c) => c.iso === state.stripDate) ? state.stripDate : cells.find((c) => c.inMonth)!.iso;
	const activeWeek = new Set(weekDates(stripDate, plugin.settings.weekStart));

	// ← → on a day go to the day before or after, on into the next or last week, as in the planner's own calendar.
	const stepDay = (btn: HTMLElement, iso: string, step: 1 | -1): void => {
		const to = addDays(iso, step);
		const there = grid.querySelector<HTMLElement>(`[data-date="${to}"]`);
		if (there?.getClientRects().length) {
			there.focus({ preventScroll: true });
			there.scrollIntoView({ block: 'nearest' });
			return;
		}
		// Not shown: past the strip's week (its other weeks are drawn but hidden), or past the month's six weeks.
		if (there) state.stripDate = to;
		else {
			const p = parseIsoDate(to)!;
			state.viewYear = p.year;
			state.viewMonth = p.month;
			if (Array.from(grid.children).some((el) => !el.getClientRects().length)) state.stripDate = to;
		}
		// Drawing the plank again puts the keyboard back on the item with this key: the day gone to.
		btn.dataset.jettyKey = `cal:${to}`;
		onRefresh();
	};

	for (const cell of cells) {
		const btn = grid.createEl('button', {
			cls: 'dp-mini-cal-day',
			attr: {
				type: 'button',
				'aria-label': formatLongDate(cell.iso),
				'aria-pressed': String(cell.iso === state.selectedDate),
				'data-date': cell.iso,
			},
		});
		if (!cell.inMonth) btn.addClass('is-outside');
		if (cell.iso === today) { btn.addClass('is-today'); btn.setAttribute('aria-current', 'date'); }
		if (cell.iso === state.selectedDate) btn.addClass('is-selected');
		if (activeWeek.has(cell.iso)) btn.addClass('is-active-week');
		if (notes.has(cell.iso)) btn.addClass('has-note');
		if (openItems.has(cell.iso)) btn.addClass('has-tasks');

		btn.createSpan({ cls: 'dp-mini-cal-num', text: String(cell.day) });
		calendarItem(btn, `cal:${cell.iso}`);
		if (notes.has(cell.iso) || openItems.has(cell.iso)) {
			const dots = btn.createSpan({ cls: 'dp-mini-cal-dots' });
			if (notes.has(cell.iso)) dots.createSpan({ cls: 'dp-dot is-note' });
			if (openItems.has(cell.iso)) dots.createSpan({ cls: 'dp-dot is-task' });
		}

		btn.addEventListener('click', () => {
			selectDate(state, cell.iso);
			onRefresh();
		});
		btn.addEventListener('dblclick', () => {
			onOpenNote(cell.iso);
		});
		btn.addEventListener('keydown', (e) => {
			if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
			e.preventDefault();
			e.stopPropagation();
			stepDay(btn, cell.iso, e.key === 'ArrowRight' ? 1 : -1);
		});
	}
}

/**
 * The row's icon becomes the task's box, drawn as notes draw it for every state; a click on it, or Space on the row,
 * moves the task on to the next state as notes do.
 */
function attachCheckboxBehaviour(
	row: HTMLElement,
	mark: string,
	onToggle: () => Promise<void>,
): void {
	const box = row.querySelector<HTMLElement>('.jetty-option-icon');
	if (box) {
		box.addClass('dp-plank-box');
		box.empty();
		const mk = box.appendChild(createTaskBox(mark, 'task-list-item-checkbox'));
		const next = taskState(nextTaskState(mark)).name.toLowerCase();
		box.title = `${mk.title}: click for ${next}`;
		box.addEventListener('mousedown', (e) => e.preventDefault());
		box.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			void onToggle();
		});
	}
	row.addEventListener('keydown', (e) => {
		if (e.key !== ' ' || e.ctrlKey || e.metaKey || e.altKey) return;
		e.preventDefault();
		e.stopPropagation();
		if (!e.repeat) void onToggle();
	});
	row.addEventListener('keyup', (e) => { if (e.key === ' ') e.preventDefault(); });
	row.setAttribute('aria-keyshortcuts', 'Space');
}

function renderBlockRow(
	plugin: DailyPlannerPlugin,
	ui: JettyPlankUI,
	parent: HTMLElement,
	block: TimeBlock,
): void {
	const closed = block.status === 'done' || block.status === 'cancelled';
	const open = (where: OpenWhere | 'insert') => {
		ui.close();
		void plugin.openFileAtLine(block.path, block.line, where);
	};
	const toggle = async () => {
		await plugin.store.cycleTask(block.path, block.line, block.raw);
		plugin.refreshAll();
		await ui.refresh();
	};

	const row = ui.row(parent, plainTaskText(block.text), open, {
		icon: block.isTask ? (closed ? 'check-square' : 'square') : 'clock',
		detail: `${block.start}–${block.end}`,
		cls: `dp-plank-row${closed ? ' is-done' : ''}`,
		actions: () => [
			...(block.isTask ? [{ title: `Mark ${taskState(nextTaskState(block.mark)).name.toLowerCase()}`, icon: 'check-square', stay: true, run: toggle }] : []),
			{ title: 'Open in daily note', icon: 'file-text', run: () => open('current') },
			{ title: 'Open to the right', icon: 'separator-vertical', stay: !document.body.hasClass('is-compact'), run: () => open('right') },
		],
	});

	if (block.isTask) attachCheckboxBehaviour(row, block.mark, toggle);
}

function renderTaskRow(
	plugin: DailyPlannerPlugin,
	ui: JettyPlankUI,
	parent: HTMLElement,
	task: PlannerTask,
	selectedIso: string,
	today: string,
	isOverdue = false,
): void {
	const closed = task.status === 'done' || task.status === 'cancelled';
	const noteName = task.path.split('/').pop()!.replace(/\.md$/i, '');
	const detailParts = [
		!task.fromDailyNote ? noteName : null,
		isOverdue && task.due ? relativeDayLabel(task.due, today) : null,
		...task.tags.map((t) => `#${t}`),
	].filter(Boolean);

	const open = (where: OpenWhere | 'insert') => {
		ui.close();
		void plugin.openFileAtLine(task.path, task.line, where);
	};
	const toggle = async () => {
		await plugin.store.cycleTask(task.path, task.line, task.raw);
		plugin.refreshAll();
		await ui.refresh();
	};

	const tomorrow = addDays(selectedIso, 1);
	const row = ui.row(parent, plainTaskText(task.text), open, {
		icon: closed ? 'check-square' : task.status === 'in-progress' ? 'circle-dot' : 'square',
		detail: detailParts.join(' · ') || undefined,
		badge: isOverdue ? 'overdue' : undefined,
		cls: `dp-plank-row${closed ? ' is-done' : ''}${isOverdue ? ' is-overdue' : ''} is-p${task.priority}`,
		actions: () => [
			{ title: `Mark ${taskState(nextTaskState(task.mark)).name.toLowerCase()}`, icon: 'check-square', stay: true, run: toggle },
			{ title: 'Open in note', icon: 'file-text', run: () => open('current') },
			{ title: 'Open to the right', icon: 'separator-vertical', stay: !document.body.hasClass('is-compact'), run: () => open('right') },
			...(task.fromDailyNote && !closed ? [{
				title: `Move to ${relativeDayLabel(tomorrow, today).toLowerCase()}`,
				icon: 'arrow-right',
				stay: true,
				run: async () => {
					await plugin.store.moveDailyTaskToDate(task, tomorrow);
					new Notice(`Moved task to ${tomorrow}.`);
					plugin.refreshAll();
					await ui.refresh();
				},
			}] : []),
		],
	});

	attachCheckboxBehaviour(row, task.mark, toggle);
}
