/** A task's row in the planner, and what every planner item has: its task box, its drag and its keyboard moves. */
import { Notice, createTaskBox, setIcon, taskState } from '@reedlight/api';
import { addDays, formatShortDate, isoDate, relativeDayLabel } from './dates';
import { dragItem } from './drag';
import { type PlannerTask, plainTaskText } from './parser';
import type { PlannerContext } from './planner-context';
import type { PlannerDrop, PlannerItem } from './store';

/** The planner's key for an item, to keep the keyboard on it when it moves. */
export function itemKey(item: PlannerItem, words: string): string {
	return `item:${item.kind}:${plainTaskText(words)}`;
}

/**
 * A task's box, as notes draw it, for every state ([ ], [x], [/], [-], [>] and the rest); a click, or Space on it,
 * moves it on to the next state as notes do. `focusable` false leaves the Tab stop to what holds it (a time block).
 */
export function taskBox(ctx: PlannerContext, parent: HTMLElement, mark: string, path: string, line: number, raw: string, focusable = true): HTMLElement {
	const box = parent.appendChild(createTaskBox(mark, 'task-list-item-checkbox dp-checkbox'));
	box.tabIndex = focusable ? 0 : -1;
	box.setAttribute('aria-roledescription', 'task');
	box.title = `${taskState(mark).name}: click for the next state`;
	const cycle = () => { void ctx.plugin.store.cycleTask(path, line, raw).then(() => ctx.plugin.refreshAll()); };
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

/** Whether `item` can be dragged anywhere: its note is there and not locked. */
export function movable(ctx: PlannerContext, item: PlannerItem): boolean {
	return ctx.plugin.store.canMove(item);
}

/**
 * Let a task's row (and its text, where a drag usually starts) be dragged, unless its note is locked; and moved by
 * the keyboard from `text` (see keyMoves). `order` is the list it can be reordered in (Day's tasks).
 */
export function draggable(ctx: PlannerContext, row: HTMLElement, text: HTMLElement, item: PlannerItem, words: string, order?: PlannerTask[]): void {
	if (!movable(ctx, item)) return;
	dragItem(row, item, plainTaskText(words));
	text.draggable = true;
	keyMoves(ctx, row, text, item, words, order);
}

/**
 * The keyboard's drag, on an item with the keyboard on `text`: ⌥← ⌥→ a day earlier or later; ⌥↑ ⌥↓ up or down
 * its list (`order`, Day's tasks), else a week (Week). On the schedule a block has its own, for its times.
 */
function keyMoves(ctx: PlannerContext, row: HTMLElement, text: HTMLElement, item: PlannerItem, words: string, order?: PlannerTask[]): void {
	const key = itemKey(item, words);
	text.dataset.dpKey = key;
	row.addEventListener('keydown', (e) => {
		if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		const days = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
		const up = e.key === 'ArrowUp', down = e.key === 'ArrowDown';
		if (!days && !up && !down) return;
		e.preventDefault();
		e.stopPropagation();
		if (days) { keyMoveTo(ctx, item, { date: addDays(item.date, days) }, key); return; }
		if (order && item.kind === 'task') {
			const i = order.findIndex((t) => t.path === item.task.path && t.line === item.task.line);
			const near = order[i + (up ? -1 : 1)];
			if (i < 0 || !near) return;
			keyMoveTo(ctx, item, up ? { date: item.date, before: near } : { date: item.date, after: near }, key);
			return;
		}
		if (ctx.mode !== 'day') keyMoveTo(ctx, item, { date: addDays(item.date, up ? -7 : 7) }, key);
	});
}

/** Planners with a move from the keyboard under way: until it is drawn, the row pressed on is the old one. */
const keyMoving = new WeakSet<PlannerContext>();

/**
 * Move an item from the keyboard, keeping the keyboard on it where it is still shown, and saying where it went. Presses
 * before the planner is drawn again (a held key repeats) are let go: they would be from where the item was.
 */
export function keyMoveTo(ctx: PlannerContext, item: PlannerItem, to: PlannerDrop, key: string): void {
	if (keyMoving.has(ctx)) return;
	keyMoving.add(ctx);
	void ctx.plugin.store.moveItem(item, to).then((moved) => {
		if (!moved) return;
		const away = ctx.mode === 'day' && to.date !== ctx.selectedDate;
		if (!away) ctx.focusNext = key;
		else new Notice(`Moved to ${relativeDayLabel(to.date, isoDate())}.`);
		ctx.plugin.refreshAll();
	}).finally(() => keyMoving.delete(ctx));
}

/** Move a dropped item and draw the planner again. */
export function moveTo(ctx: PlannerContext, item: PlannerItem, to: PlannerDrop): void {
	void ctx.plugin.store.moveItem(item, to).then((moved) => { if (moved) ctx.plugin.refreshAll(); });
}

export function drawTaskRow(ctx: PlannerContext, parent: HTMLElement, task: PlannerTask, today: string, isOverdue: boolean, order?: PlannerTask[]): HTMLElement {
	const closed = task.status === 'done' || task.status === 'cancelled';
	const row = parent.createDiv({ cls: `dp-task-row${closed ? ' is-done' : ''}${isOverdue ? ' is-overdue' : ''} is-p${task.priority}` });

	taskBox(ctx, row, task.mark, task.path, task.line, task.raw);

	const body = row.createDiv({ cls: 'dp-task-body' });
	const link = body.createEl('button', {
		cls: 'dp-task-link',
		text: plainTaskText(task.text),
		attr: { type: 'button', title: 'Open in note' },
	});
	link.addEventListener('click', () => {
		void ctx.plugin.openFileAtLine(task.path, task.line, 'notes');
	});
	// Shown on today when overdue, it moves from its due date; otherwise from the day shown.
	draggable(ctx, row, link, { kind: 'task', task, date: isOverdue && task.due ? task.due : ctx.selectedDate }, task.text, order);

	const metaParts: string[] = [];
	if (!task.fromDailyNote) metaParts.push(task.path.split('/').pop()!.replace(/\.md$/i, ''));
	if (isOverdue && task.due) metaParts.push(relativeDayLabel(task.due, today));
	for (const tag of task.tags) metaParts.push(`#${tag}`);
	if (metaParts.length > 0) {
		body.createSpan({ cls: 'dp-task-meta', text: metaParts.join(' · ') });
	}

	// Quick defer-to-tomorrow button for open daily note tasks.
	if (task.fromDailyNote && !closed) {
		const tomorrow = addDays(ctx.selectedDate, 1);
		const moveBtn = row.createEl('button', {
			cls: 'dp-icon-btn dp-task-defer',
			attr: { type: 'button', title: `Move to ${formatShortDate(tomorrow)}`, 'aria-label': `Move to ${formatShortDate(tomorrow)}` },
		});
		setIcon(moveBtn, 'arrow-right');
		moveBtn.addEventListener('click', () => {
			void ctx.plugin.store.moveDailyTaskToDate(task, tomorrow).then(() => {
				new Notice(`Moved task to ${tomorrow}.`);
				ctx.plugin.refreshAll();
			});
		});
	}

	return row;
}
