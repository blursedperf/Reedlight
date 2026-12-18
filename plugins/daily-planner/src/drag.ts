/**
 * Dragging tasks and time blocks in the planner: onto the schedule at a time, off it into the tasks, to another day in
 * Week and Month, and to another week or month by holding over Previous or Next. What is dragged is kept here, as the
 * planner draws itself again while the page turns (the element dragged from may be gone by the drop).
 */
import type { PlannerItem } from './store';

/** The type that marks a planner drag, so other drop targets (notes, the Jetty) leave it alone. */
export const ITEM_TYPE = 'text/x-reedlight-planner-item';

let dragging: PlannerItem | null = null;

/** What is being dragged, while a planner drag is under way. */
export function dragged(): PlannerItem | null { return dragging; }

const isPlannerDrag = (e: DragEvent): boolean => !!dragging && !!e.dataTransfer?.types.includes(ITEM_TYPE);

/** Let `el` be dragged, carrying `item`. Its text goes too, so dropping it on a note writes the task's words. */
export function dragItem(el: HTMLElement, item: PlannerItem, text: string): void {
	el.draggable = true;
	el.addClass('dp-draggable');
	el.addEventListener('dragstart', (e) => {
		e.stopPropagation();
		dragging = item;
		e.dataTransfer?.setData(ITEM_TYPE, '1');
		e.dataTransfer?.setData('text/plain', text);
		if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
		el.addClass('is-dragging');
	});
	el.addEventListener('dragend', () => {
		el.removeClass('is-dragging');
		endDrag();
	});
}

/** The drag is over (dropped, or let go elsewhere): clear what it marked. */
export function endDrag(): void {
	dragging = null;
	for (const el of Array.from(document.querySelectorAll('.dp-drop-target, .is-drop-before, .is-drop-after'))) {
		el.removeClass('dp-drop-target', 'is-drop-before', 'is-drop-after');
	}
	document.querySelector('.dp-drop-ghost')?.remove();
}
// A drag the planner drew again from under it never sees its own dragend: the document does.
document.addEventListener('dragend', () => { if (dragging) endDrag(); }, true);

export interface DropOptions {
	/** Whether this item can be dropped here. */
	accepts?: (item: PlannerItem) => boolean;
	/** While over it: show where it would go. */
	over?: (e: DragEvent, item: PlannerItem) => void;
	/** Left without dropping. */
	leave?: () => void;
	drop: (e: DragEvent, item: PlannerItem) => void;
}

/**
 * Let `el` take dropped items. Targets may sit inside one another (a task row inside its day): the innermost that
 * accepts the item takes it, and only it is marked.
 */
export function dropTarget(el: HTMLElement, o: DropOptions): void {
	el.addEventListener('dragover', (e) => {
		if (!isPlannerDrag(e) || (o.accepts && !o.accepts(dragging!))) return;
		e.preventDefault();
		e.stopPropagation();
		e.dataTransfer!.dropEffect = 'move';
		for (const other of Array.from(document.querySelectorAll('.dp-drop-target'))) if (other !== el) other.removeClass('dp-drop-target');
		el.addClass('dp-drop-target');
		o.over?.(e, dragging!);
	});
	el.addEventListener('dragleave', (e) => {
		if (el.contains(e.relatedTarget as Node | null)) return;
		el.removeClass('dp-drop-target');
		o.leave?.();
	});
	el.addEventListener('drop', (e) => {
		if (!isPlannerDrag(e) || (o.accepts && !o.accepts(dragging!))) return;
		e.preventDefault();
		e.stopPropagation();
		const item = dragging!;
		endDrag();
		o.drop(e, item);
	});
}

/** The page turning while a drag is held over Previous or Next: which, and its timer. */
let held: { key: string; timer: number } | null = null;

function stopTurning(): void {
	if (held) window.clearTimeout(held.timer);
	held = null;
}

// Leaving the button stops the turning: watched on the document, as the button is drawn again with each turn.
document.addEventListener('dragover', (e) => {
	if (held && !(e.target as HTMLElement | null)?.closest?.(`[data-dp-turn="${held.key}"]`)) stopTurning();
}, true);
document.addEventListener('drop', stopTurning, true);
document.addEventListener('dragend', stopTurning, true);

/**
 * Hold a drag over `el` (Previous or Next, named by `key`) to turn the page: after a moment, then again while it is
 * held, so a task can go weeks or months ahead.
 */
export function turnPageOnHold(el: HTMLElement, key: string, turn: () => void, wait = 600, every = 900): void {
	el.dataset.dpTurn = key;
	el.addEventListener('dragover', (e) => {
		if (!isPlannerDrag(e)) return;
		e.preventDefault();
		e.dataTransfer!.dropEffect = 'move';
		el.addClass('dp-drop-target');
		if (held?.key === key) return;
		stopTurning();
		const tick = (delay: number): number => window.setTimeout(() => {
			if (!dragging || !held) { stopTurning(); return; }
			turn();
			held.timer = tick(every);
		}, delay);
		held = { key, timer: 0 };
		held.timer = tick(wait);
	});
	el.addEventListener('dragleave', () => el.removeClass('dp-drop-target'));
	el.addEventListener('drop', (e) => { if (isPlannerDrag(e)) e.preventDefault(); });
}
