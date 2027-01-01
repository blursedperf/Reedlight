/** The Day view's Schedule card: the quick-add form, the hours with their time blocks (drawn, dragged, resized, moved by keys) and the line at the time now. */
import { setIcon } from '@ragstone/api';
import { addDays, minutesToTime, nowTime, timeToMinutes } from './dates';
import { dragItem, dropTarget } from './drag';
import { type TimeBlock, plainTaskText } from './parser';
import type { PlannerContext } from './planner-context';
import type { PlannerItem } from './store';
import { draggable, itemKey, keyMoveTo, movable, moveTo, taskBox } from './task-row';
import { formatDuration, layoutBlocks } from './timeline';

/** How long a finger holds still on the hours before moving it draws a block (a calendar's long press). */
const HOLD_MS = 400;

export function drawScheduleCard(ctx: PlannerContext, parent: HTMLElement, blocks: TimeBlock[], locked: boolean, today: string): void {
	const card = parent.createDiv({ cls: 'dp-card dp-schedule-card' });
	const head = card.createDiv({ cls: 'dp-card-head' });
	const title = head.createDiv({ cls: 'dp-card-title' });
	setIcon(title.createSpan({ cls: 'dp-card-icon' }), 'clock');
	title.createSpan({ text: 'Schedule' });
	head.createSpan({ cls: 'dp-card-meta', text: blocks.length ? `${blocks.length} ${blocks.length === 1 ? 'block' : 'blocks'}` : document.body.classList.contains('is-touch') ? 'Tap an hour, or hold and drag, to block time' : 'Click an hour to block time' });

	// Quick-add time block form.
	let startInput!: HTMLInputElement;
	let endInput!: HTMLInputElement;
	let textInput!: HTMLInputElement;

	if (!locked) {
		const form = card.createEl('form', { cls: 'dp-block-form' });
		const range = form.createDiv({ cls: 'dp-time-range' });
		startInput = range.createEl('input', {
			cls: 'dp-input dp-input-time',
			attr: { type: 'time', value: ctx.draftStart, 'aria-label': 'Start time' },
		});
		range.createSpan({ cls: 'dp-time-sep', text: '–' });
		endInput = range.createEl('input', {
			cls: 'dp-input dp-input-time',
			attr: { type: 'time', value: ctx.draftEnd, 'aria-label': 'End time' },
		});
		textInput = form.createEl('input', {
			cls: 'dp-input dp-input-grow',
			attr: { type: 'text', placeholder: 'Add a time block…', 'aria-label': 'Time block description' },
		});
		const addBtn = form.createEl('button', { cls: 'dp-btn dp-btn-accent', text: 'Add', attr: { type: 'submit' } });
		addBtn.setAttribute('aria-label', 'Add time block');

		startInput.addEventListener('change', () => {
			ctx.draftStart = startInput.value || ctx.draftStart;
			const m = timeToMinutes(ctx.draftStart);
			if (m !== null) {
				const endM = timeToMinutes(endInput.value);
				if (endM === null || endM <= m) {
					ctx.draftEnd = minutesToTime(m + ctx.plugin.settings.defaultBlockMinutes);
					endInput.value = ctx.draftEnd;
				}
			}
		});
		endInput.addEventListener('change', () => {
			if (endInput.value) ctx.draftEnd = endInput.value;
		});

		form.addEventListener('submit', (e) => {
			e.preventDefault();
			const text = textInput.value.trim();
			if (!text) { textInput.focus(); return; }
			const start = startInput.value || ctx.draftStart;
			const end = endInput.value || ctx.draftEnd;
			ctx.draftStart = end;
			ctx.pickedHour = null;
			const nextM = timeToMinutes(end);
			if (nextM !== null) ctx.draftEnd = minutesToTime(nextM + ctx.plugin.settings.defaultBlockMinutes);
			textInput.dataset.sent = 'true';
			void ctx.plugin.store.addTimeBlock(ctx.selectedDate, { start, end, text, isTask: true }).then(() => {
				ctx.plugin.refreshAll();
			});
		});
	}

	// Timeline grid — positioned in % of total minutes so it scales natively with Density tokens.
	const startHour = Math.max(0, Math.min(22, ctx.plugin.settings.timelineStartHour));
	const endHour = Math.max(startHour + 1, Math.min(24, ctx.plugin.settings.timelineEndHour));
	const totalHours = endHour - startHour;
	const startMin = startHour * 60;
	const endMin = endHour * 60;
	const totalMinutes = endMin - startMin;

	// Blocks outside the configured timeline window appear cleanly above the grid.
	const outOfRange = blocks.filter((b) => b.endMin <= startMin || b.startMin >= endMin);
	if (outOfRange.length > 0) {
		const extra = card.createDiv({ cls: 'dp-out-of-range' });
		extra.createDiv({ cls: 'dp-out-of-range-label', text: 'Outside timeline hours' });
		for (const b of outOfRange) drawCompactBlockItem(ctx, extra, b);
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
	// How the last press on the hours was made: a finger's tap leaves the keyboard down.
	let lastPointer = '';
	/**
	 * The form has its times: the title field takes the keyboard, except after a finger, where an on-screen keyboard
	 * would rise over the hours just chosen and shift them; tap the title to type it.
	 */
	const ready = (finger: boolean) => { if (!finger) textInput?.focus(); };
	// The time blocks drawn over the hours, for → from an hour.
	const blockEls: { el: HTMLElement; startMin: number; endMin: number }[] = [];

	for (let h = startHour; h < endHour; h++) {
		const slot = timeline.createDiv({ cls: 'dp-hour-row' });
		slot.style.top = `${(h - startHour) * hourPct}%`;
		slot.style.height = `${hourPct}%`;
		slot.createSpan({ cls: 'dp-hour-label', text: `${String(h).padStart(2, '0')}:00` });
		const track = slot.createDiv({ cls: `dp-hour-track${ctx.pickedHour === h ? ' is-picked' : ''}` });
		trackEls.push(track);
		if (!locked) {
			const at = `${String(h).padStart(2, '0')}:00`;
			track.title = `Click, or Enter, to schedule at ${at}`;
			track.setAttribute('role', 'button');
			track.setAttribute('aria-label', `Schedule at ${at}`);
			track.dataset.dpKey = `hour-${h}`;
			// One Tab stop for the hours: ↑ ↓ between them (past the first or last, on to what is there), → to the hour's
			// first time block, Enter or Space schedules there.
			track.tabIndex = (ctx.pickedHour ?? startHour) === h ? 0 : -1;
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
			// A mouse draws by dragging. A finger holds still first (HOLD_MS), as in a calendar: a swipe scrolls the hours.
			track.addEventListener('pointerdown', (down) => {
				if (down.button !== 0) return;
				lastPointer = down.pointerType;
				const finger = down.pointerType === 'touch' || down.pointerType === 'pen';
				const anchor = down.clientY;
				let from = 0;
				let to = 0;
				let drawing = false;
				let hold: number | null = null;
				const draw = (y: number) => {
					const a = Math.min(anchor, y);
					const b = Math.max(anchor, y);
					from = minuteAtY(a, Math.floor);
					to = Math.max(from + 15, minuteAtY(b, Math.ceil));
					rangeBox('dp-new-range', from, to);
				};
				const begin = (pointerId: number, y: number) => {
					drawing = true;
					try { track.setPointerCapture(pointerId); } catch { /* not a live pointer */ }
					draw(y);
				};
				// While a finger draws, the page must not scroll under it (WebKit would take the touch and cancel the pointer).
				const stopScroll = (e: TouchEvent) => { if (drawing) e.preventDefault(); };
				const move = (e: PointerEvent) => {
					if (!drawing) {
						// A finger that moves before the hold is a swipe: leave it to the scrolling.
						if (finger) { if (Math.hypot(e.clientX - down.clientX, e.clientY - anchor) > 8) finish(true); return; }
						if (Math.abs(e.clientY - anchor) < 5) return;
						begin(e.pointerId, e.clientY);
						return;
					}
					draw(e.clientY);
				};
				const up = () => finish(false);
				// Interrupted (the system took the touch): nothing drawn, nothing chosen.
				const cancel = () => finish(true);
				const finish = (cancelled: boolean) => {
					if (hold !== null) { window.clearTimeout(hold); hold = null; }
					track.removeEventListener('pointermove', move);
					track.removeEventListener('pointerup', up);
					track.removeEventListener('pointercancel', cancel);
					document.removeEventListener('touchmove', stopScroll);
					if (!drawing) return;
					drawing = false;
					drew = true;
					window.setTimeout(() => { drew = false; }, 0);
					if (cancelled) { timeline.querySelector('.dp-new-range')?.remove(); return; }
					ctx.draftStart = minutesToTime(from);
					ctx.draftEnd = minutesToTime(Math.min(24 * 60 - 1, to));
					ctx.pickedHour = null;
					for (const el of trackEls) el.removeClass('is-picked');
					if (startInput) startInput.value = ctx.draftStart;
					if (endInput) endInput.value = ctx.draftEnd;
					ready(finger);
				};
				if (finger) {
					hold = window.setTimeout(() => { hold = null; begin(down.pointerId, anchor); }, HOLD_MS);
					document.addEventListener('touchmove', stopScroll, { passive: false });
				}
				track.addEventListener('pointermove', move);
				track.addEventListener('pointerup', up);
				track.addEventListener('pointercancel', cancel);
			});
			track.addEventListener('click', () => {
				if (drew) return;
				timeline.querySelector('.dp-new-range')?.remove();
				const st = `${String(h).padStart(2, '0')}:00`;
				const en = minutesToTime(h * 60 + ctx.plugin.settings.defaultBlockMinutes);
				ctx.draftStart = st;
				ctx.draftEnd = en;
				ctx.pickedHour = h;
				for (const el of trackEls) el.removeClass('is-picked');
				track.addClass('is-picked');
				if (startInput) startInput.value = st;
				if (endInput) endInput.value = en;
				ready(lastPointer === 'touch' || lastPointer === 'pen');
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
		const lengthOf = (item: PlannerItem) => (item.kind === 'block' ? item.block.endMin - item.block.startMin : ctx.plugin.settings.defaultBlockMinutes);
		dropTarget(timeline, {
			accepts: (item) => movable(ctx, item) && (item.kind === 'block' || item.task.fromDailyNote),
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
			drop: (e, item) => { moveTo(ctx, item, { date: ctx.selectedDate, start: minuteAt(e, lengthOf(item)) }); },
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
		if (!locked) dragItem(el, { kind: 'block', block, date: ctx.selectedDate }, plainTaskText(block.text));
		el.style.left = `${(col / cols) * 100}%`;
		el.style.width = `calc(${100 / cols}% - 4px)`;
		blockEls.push({ el, startMin: clampedStart, endMin: clampedEnd });

		if (block.isTask) {
			// Not a Tab stop of its own: the block is (Space on it moves it on a state).
			taskBox(ctx, el, block.mark, block.path, block.line, block.raw, false);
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
		const openBlock = () => { void ctx.plugin.openFileAtLine(block.path, block.line, 'notes'); };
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
						void ctx.plugin.store.retimeBlock(block, s, en).then((changed) => { if (changed) ctx.plugin.refreshAll(); });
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
		const blockItem: PlannerItem = { kind: 'block', block, date: ctx.selectedDate };
		const key = itemKey(blockItem, block.text);
		el.dataset.dpKey = key;
		el.addEventListener('keydown', (e) => {
			if (!e.altKey || e.ctrlKey || e.metaKey || locked) return;
			const step = e.key === 'ArrowUp' ? -15 : e.key === 'ArrowDown' ? 15 : 0;
			const days = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
			if (!step && !days) return;
			e.preventDefault();
			e.stopImmediatePropagation();
			if (days) { if (!e.shiftKey) keyMoveTo(ctx, blockItem, { date: addDays(ctx.selectedDate, days) }, key); return; }
			if (e.shiftKey) {
				const end = Math.max(block.startMin + 15, Math.min(24 * 60 - 1, block.endMin + step));
				ctx.focusNext = key;
				void ctx.plugin.store.retimeBlock(block, block.startMin, end).then((changed) => { if (changed) ctx.plugin.refreshAll(); });
			} else {
				keyMoveTo(ctx, blockItem, { date: ctx.selectedDate, start: block.startMin + step }, key);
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
				void ctx.plugin.store.cycleTask(block.path, block.line, block.raw).then(() => ctx.plugin.refreshAll());
			}
		});
	}

	// Current-time hairline + gutter time pill when viewing today.
	if (ctx.selectedDate === today) {
		const nowLine = timeline.createDiv({ cls: 'dp-now-line' });
		nowLine.createSpan({ cls: 'dp-now-label', text: nowTime() });
		nowLine.createSpan({ cls: 'dp-now-dot' });
		positionNowLine(ctx, nowLine, startHour, endHour);
	}
}

function positionNowLine(_ctx: PlannerContext, lineEl: HTMLElement, startHour: number, endHour: number): void {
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

export function updateNowLine(ctx: PlannerContext): void {
	const lineEl = ctx.contentEl.querySelector<HTMLElement>('.dp-now-line');
	if (!lineEl) return;
	const startHour = Math.max(0, Math.min(22, ctx.plugin.settings.timelineStartHour));
	const endHour = Math.max(startHour + 1, Math.min(24, ctx.plugin.settings.timelineEndHour));
	positionNowLine(ctx, lineEl, startHour, endHour);
}

function drawCompactBlockItem(ctx: PlannerContext, parent: HTMLElement, block: TimeBlock): void {
	const closed = block.status === 'done' || block.status === 'cancelled';
	const row = parent.createDiv({ cls: `dp-task-row${closed ? ' is-done' : ''}` });
	if (block.isTask) taskBox(ctx, row, block.mark, block.path, block.line, block.raw);
	row.createSpan({ cls: 'dp-time-badge', text: `${block.start}–${block.end}` });
	const btn = row.createEl('button', { cls: 'dp-task-link', text: plainTaskText(block.text), attr: { type: 'button' } });
	draggable(ctx, row, btn, { kind: 'block', block, date: ctx.selectedDate }, block.text);
	btn.addEventListener('click', () => { void ctx.plugin.openFileAtLine(block.path, block.line, 'notes'); });
}
