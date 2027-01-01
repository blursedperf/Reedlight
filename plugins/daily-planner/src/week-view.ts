/** The planner's Week view: a column for each day of the week, with its blocks and tasks, a day opening in Day. */
import { setIcon } from '@ragstone/api';
import { dayOfWeek, formatLongDate, parseIsoDate, weekDates } from './dates';
import { dropTarget } from './drag';
import { plainTaskText } from './parser';
import type { PlannerContext } from './planner-context';
import { draggable, movable, moveTo, taskBox } from './task-row';

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function drawWeek(ctx: PlannerContext, parent: HTMLElement, today: string): void {
	const days = weekDates(ctx.selectedDate, ctx.plugin.settings.weekStart);
	const grid = parent.createDiv({ cls: 'dp-week-grid' });

	for (const iso of days) {
		const summary = ctx.plugin.store.getDaySummary(iso, today);
		const dow = dayOfWeek(iso);
		const isWeekend = dow === 0 || dow === 6;
		const parsed = parseIsoDate(iso)!;

		const col = grid.createDiv({
			cls: `dp-week-col${iso === today ? ' is-today' : ''}${iso === ctx.selectedDate ? ' is-selected' : ''}${isWeekend ? ' is-weekend' : ''}`,
		});

		const head = col.createDiv({ cls: 'dp-week-head' });
		const dayBtn = head.createEl('button', { cls: 'dp-week-day-btn', attr: { type: 'button', title: formatLongDate(iso) } });
		dayBtn.createSpan({ cls: 'dp-week-dow', text: WEEKDAYS_SHORT[dow] });
		const numWrap = dayBtn.createSpan({ cls: 'dp-week-num-wrap' });
		numWrap.createSpan({ cls: 'dp-week-num', text: String(parsed.day) });
		if (summary.file) numWrap.createSpan({ cls: 'dp-dot is-note', attr: { title: 'Daily note exists' } });
		dayBtn.addEventListener('click', () => {
			ctx.selectedDate = iso;
			ctx.setMode('day');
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
		noteBtn.addEventListener('click', () => { void ctx.plugin.openDailyNote(iso, 'tab'); });

		// A task or block dropped on a day moves to it, keeping its time.
		if (!summary.locked) dropTarget(col, { accepts: (item) => movable(ctx, item) && item.date !== iso, drop: (_e, item) => moveTo(ctx, item, { date: iso }) });

		const list = col.createDiv({ cls: 'dp-week-items' });
		for (const b of summary.blocks) {
			const closed = b.status === 'done' || b.status === 'cancelled';
			const item = list.createDiv({ cls: `dp-week-block${closed ? ' is-done' : ''}` });
			if (b.isTask) taskBox(ctx, item, b.mark, b.path, b.line, b.raw);
			const info = item.createDiv({ cls: 'dp-week-item-body' });
			info.createSpan({ cls: 'dp-week-time', text: b.start });
			const btn = info.createEl('button', { cls: 'dp-task-link', text: plainTaskText(b.text), attr: { type: 'button' } });
			btn.addEventListener('click', () => { void ctx.plugin.openFileAtLine(b.path, b.line, 'notes'); });
			draggable(ctx, item, btn, { kind: 'block', block: b, date: iso }, b.text);
		}

		for (const t of [...summary.dailyTasks, ...summary.troveTasks]) {
			const closed = t.status === 'done' || t.status === 'cancelled';
			const item = list.createDiv({ cls: `dp-week-task${closed ? ' is-done' : ''}` });
			taskBox(ctx, item, t.mark, t.path, t.line, t.raw);
			const btn = item.createEl('button', { cls: 'dp-task-link', text: plainTaskText(t.text), attr: { type: 'button' } });
			btn.addEventListener('click', () => { void ctx.plugin.openFileAtLine(t.path, t.line, 'notes'); });
			draggable(ctx, item, btn, { kind: 'task', task: t, date: iso }, t.text);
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
				input.dataset.sent = 'true';
				void ctx.plugin.store.addTask(iso, text).then(() => ctx.plugin.refreshAll());
			});
		}
	}
}
