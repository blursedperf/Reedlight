/** The Day view's tasks card: progress, carrying over yesterday's, adding a task, the day's tasks, and the trove's due or overdue. */
import { Notice, setIcon } from '@ragstone/api';
import { relativeDayLabel } from './dates';
import { dropTarget } from './drag';
import type DailyPlannerPlugin from './main';
import type { PlannerContext } from './planner-context';
import type { PlannerItem } from './store';
import { drawTaskRow, movable, moveTo } from './task-row';

export function drawTasksCard(ctx: PlannerContext, parent: HTMLElement, summary: ReturnType<DailyPlannerPlugin['store']['getDaySummary']>, today: string): void {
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
	if (ctx.selectedDate === today && !summary.locked) {
		const prev = ctx.plugin.store.previousUnfinishedInfo(today);
		if (prev) {
			const banner = card.createDiv({ cls: 'dp-rollover-banner' });
			const lead = banner.createDiv({ cls: 'dp-rollover-lead' });
			setIcon(lead.createSpan({ cls: 'dp-rollover-icon' }), 'arrow-down');
			lead.createSpan({
				text: `${prev.count} unfinished ${prev.count === 1 ? 'task' : 'tasks'} from ${relativeDayLabel(prev.fromIso, today).toLowerCase()}`,
			});
			const carryBtn = banner.createEl('button', { cls: 'dp-btn', text: 'Carry over', attr: { type: 'button' } });
			carryBtn.addEventListener('click', () => {
				void ctx.plugin.carryOver(today).then((res) => {
					new Notice(res.added > 0 ? `Carried over ${res.added} ${res.added === 1 ? 'task' : 'tasks'}.` : 'Those tasks are already in today\'s note.');
					ctx.plugin.refreshAll();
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
			input.dataset.sent = 'true';
			void ctx.plugin.store.addTask(ctx.selectedDate, text).then(() => {
				ctx.plugin.refreshAll();
			});
		});
	}

	// Daily note tasks. Dropped on the card, a task or block goes to the end of this day's tasks (a block leaving the
	// schedule); dropped on the list, between the tasks where the line shows.
	const date = ctx.selectedDate;
	const takesTask = (item: PlannerItem) => movable(ctx, item) && (item.kind === 'block' || item.task.fromDailyNote || item.date !== date);
	if (!summary.locked) {
		dropTarget(card, {
			accepts: takesTask,
			drop: (_e, item) => moveTo(ctx, item, { date, start: item.kind === 'block' ? null : undefined }),
		});
	}
	if (summary.dailyTasks.length > 0) {
		const list = card.createDiv({ cls: 'dp-task-list' });
		const rows = summary.dailyTasks.map((task) => drawTaskRow(ctx, list, task, today, false, summary.dailyTasks));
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
					moveTo(ctx, item, { date, start: item.kind === 'block' ? null : undefined, before: before && before.raw !== (item.kind === 'task' ? item.task.raw : '') ? before : undefined });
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
			drawTaskRow(ctx, list, task, today, false);
		}
	}

	// Overdue tasks from trove (shown on today).
	if (summary.overdueTasks.length > 0) {
		const sub = card.createDiv({ cls: 'dp-subhead is-overdue', text: `Overdue (${summary.overdueTasks.length})` });
		sub.setAttribute('role', 'heading');
		sub.setAttribute('aria-level', '3');
		const list = card.createDiv({ cls: 'dp-task-list' });
		for (const task of summary.overdueTasks) {
			drawTaskRow(ctx, list, task, today, true);
		}
	}
}
