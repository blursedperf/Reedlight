/** The planner's Month view: a calendar of the month, each day with its first items, a day opening in Day. */
import { setIcon } from '@ragstone/api';
import { dayOfWeek, formatLongDate, monthGrid, parseIsoDate, weekdayHeaders } from './dates';
import { dragItem, dropTarget } from './drag';
import { plainTaskText } from './parser';
import { calendarKeys } from './mini-calendar';
import type { PlannerContext } from './planner-context';
import { movable, moveTo } from './task-row';
import type { PlannerItem } from './store';

export function drawMonth(ctx: PlannerContext, parent: HTMLElement, today: string): void {
	const wrap = parent.createDiv({ cls: 'dp-month-wrap' });
	const header = wrap.createDiv({ cls: 'dp-month-header' });
	for (const d of weekdayHeaders(ctx.plugin.settings.weekStart)) {
		header.createDiv({ cls: 'dp-month-dow', text: d });
	}

	const grid = wrap.createDiv({ cls: 'dp-month-grid' });
	const cells = monthGrid(ctx.calYear, ctx.calMonth, ctx.plugin.settings.weekStart);
	const monthDays: { el: HTMLElement; iso: string }[] = [];

	for (const cell of cells) {
		const summary = ctx.plugin.store.getDaySummary(cell.iso, today);
		const dow = dayOfWeek(cell.iso);
		const isWeekend = dow === 0 || dow === 6;
		const box = grid.createDiv({
			cls: `dp-month-cell${cell.inMonth ? '' : ' is-outside'}${cell.iso === today ? ' is-today' : ''}${cell.iso === ctx.selectedDate ? ' is-selected' : ''}${isWeekend ? ' is-weekend' : ''}`,
		});

		const top = box.createDiv({ cls: 'dp-month-cell-head' });
		const numBtn = top.createEl('button', {
			cls: 'dp-month-day-num',
			text: String(cell.day),
			attr: { type: 'button', 'aria-label': formatLongDate(cell.iso), 'aria-pressed': String(cell.iso === ctx.selectedDate), ...(cell.iso === today ? { 'aria-current': 'date' } : {}) },
		});
		numBtn.addEventListener('click', () => {
			ctx.selectedDate = cell.iso;
			ctx.focusNext = `mini:${cell.iso}`;
			ctx.setMode('day');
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
				void ctx.plugin.openDailyNote(cell.iso, 'tab');
			});
		}

		const previews: { label: string; done: boolean; time?: string; isBlock: boolean; item: PlannerItem }[] = [
			...summary.blocks.map((b) => ({ label: plainTaskText(b.text), done: b.status === 'done', time: b.start, isBlock: true, item: { kind: 'block' as const, block: b, date: cell.iso } })),
			...summary.dailyTasks.map((t) => ({ label: plainTaskText(t.text), done: t.status === 'done', isBlock: false, item: { kind: 'task' as const, task: t, date: cell.iso } })),
			...summary.troveTasks.map((t) => ({ label: plainTaskText(t.text), done: t.status === 'done', isBlock: false, item: { kind: 'task' as const, task: t, date: cell.iso } })),
		];
		// A task or block dropped on a day moves to it, keeping its time; the days of the months either side take
		// drops too, and holding over Previous or Next turns to another month.
		if (!summary.locked) dropTarget(box, { accepts: (item) => movable(ctx, item) && item.date !== cell.iso, drop: (_e, item) => moveTo(ctx, item, { date: cell.iso }) });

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
			ctx.selectedDate = cell.iso;
			ctx.setMode('day');
		});
	}
	calendarKeys(ctx, monthDays, 'month', (iso) => { const p = parseIsoDate(iso)!; ctx.calYear = p.year; ctx.calMonth = p.month; ctx.selectedDate = iso; ctx.render(); });
}
