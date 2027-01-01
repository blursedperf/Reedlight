/** The planner's mini calendar in the Day view's sidebar, and the keys every planner calendar's days answer to. */
import { Platform, setIcon } from '@ragstone/api';
import { addDays, addMonths, formatLongDate, formatMonthYear, isoDate, monthGrid, parseIsoDate, weekdayHeaders } from './dates';
import type { PlannerContext } from './planner-context';

export function drawMiniCalendar(ctx: PlannerContext, parent: HTMLElement, today: string): void {
	const card = parent.createDiv({ cls: 'dp-card dp-cal-card' });
	const head = card.createDiv({ cls: 'dp-mini-cal-head' });

	const prev = head.createEl('button', { cls: 'dp-icon-btn', attr: { type: 'button', 'aria-label': 'Previous month' } });
	setIcon(prev, 'chevron-left');
	prev.addEventListener('click', () => {
		const next = addMonths(ctx.calYear, ctx.calMonth, -1);
		ctx.calYear = next.year;
		ctx.calMonth = next.month;
		ctx.render();
	});

	const monthBtn = head.createEl('button', {
		cls: 'dp-mini-cal-title',
		text: formatMonthYear(ctx.calYear, ctx.calMonth),
		attr: { type: 'button', title: 'Jump to today' },
	});
	monthBtn.addEventListener('click', () => ctx.setDate(today));

	const next = head.createEl('button', { cls: 'dp-icon-btn', attr: { type: 'button', 'aria-label': 'Next month' } });
	setIcon(next, 'chevron-right');
	next.addEventListener('click', () => {
		const nextM = addMonths(ctx.calYear, ctx.calMonth, 1);
		ctx.calYear = nextM.year;
		ctx.calMonth = nextM.month;
		ctx.render();
	});

	const grid = card.createDiv({ cls: 'dp-mini-cal-grid' });
	for (const d of weekdayHeaders(ctx.plugin.settings.weekStart)) {
		grid.createDiv({ cls: 'dp-mini-cal-dow', text: d.slice(0, 2) });
	}
	const notes = ctx.plugin.store.datesWithNotes();
	const openItems = ctx.plugin.store.datesWithOpenItems();

	const miniDays: { el: HTMLElement; iso: string }[] = [];
	for (const cell of monthGrid(ctx.calYear, ctx.calMonth, ctx.plugin.settings.weekStart)) {
		const btn = grid.createEl('button', {
			cls: 'dp-mini-cal-day',
			attr: { type: 'button', 'aria-label': formatLongDate(cell.iso), 'aria-pressed': String(cell.iso === ctx.selectedDate) },
		});
		if (!cell.inMonth) btn.addClass('is-outside');
		if (cell.iso === today) { btn.addClass('is-today'); btn.setAttribute('aria-current', 'date'); }
		if (cell.iso === ctx.selectedDate) btn.addClass('is-selected');
		btn.createSpan({ cls: 'dp-mini-cal-num', text: String(cell.day) });
		if (notes.has(cell.iso) || openItems.has(cell.iso)) {
			const dots = btn.createSpan({ cls: 'dp-mini-cal-dots' });
			if (notes.has(cell.iso)) dots.createSpan({ cls: 'dp-dot is-note' });
			if (openItems.has(cell.iso)) dots.createSpan({ cls: 'dp-dot is-task' });
		}
		btn.addEventListener('click', () => ctx.setDate(cell.iso));
		btn.addEventListener('dblclick', () => { void ctx.plugin.openDailyNote(cell.iso, 'tab'); });
		btn.title = `${formatLongDate(cell.iso)}: Enter to show it, ${Platform.isMacOS ? '⌘' : 'Ctrl+'}Enter or a double-click to open its note`;
		miniDays.push({ el: btn, iso: cell.iso });
	}
	// Moving past this month shows the next (or last) one, the day kept.
	calendarKeys(ctx, miniDays, 'mini', (iso) => { const p = parseIsoDate(iso)!; ctx.calYear = p.year; ctx.calMonth = p.month; ctx.render(); });
}

/**
 * A calendar's days as one Tab stop: ← → a day (on into the next or last month), ↑ ↓ a week (past the first or last
 * week shown, on to the controls above or below), Enter or Space
 * chooses, ⌘Enter (Ctrl+Enter) or Shift+Enter opens the day's note. `prefix` names its days' keys.
 */
export function calendarKeys(ctx: PlannerContext, days: { el: HTMLElement; iso: string }[], prefix: string, moveTo: (iso: string) => void): void {
	const stop = days.find((d) => d.iso === ctx.selectedDate) ?? days.find((d) => d.iso === isoDate()) ?? days[0];
	for (const d of days) {
		d.el.dataset.dpKey = `${prefix}:${d.iso}`;
		d.el.tabIndex = d === stop ? 0 : -1;
		d.el.addEventListener('focus', () => { for (const x of days) x.el.tabIndex = x === d ? 0 : -1; });
		d.el.addEventListener('keydown', (e) => {
			if (e.altKey) return;
			if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || e.shiftKey)) {
				e.preventDefault();
				void ctx.plugin.openDailyNote(d.iso, 'tab');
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
			ctx.focusNext = `${prefix}:${iso}`;
			moveTo(iso);
		});
	}
}
