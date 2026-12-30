/**
 * Dragging a plank's tab, as a note's tab drags: a copy of it follows the pointer, and the tabs of the row it is over
 * (the Jetty's, or a pinned sidebar's) slide apart to make room for it. Dropping it on a window edge, to pin it, is the
 * sidebars' own (sidebars.ts).
 */
import { ghostBar, isColumn, landTab, slotAt, TabGhost, TabRoom } from '@ragstone/api';

/** A row of plank tabs that takes drops. */
export interface PlankRow {
	el: HTMLElement;
	/** Put plank `id` at `index` among the row's planks, itself not counted. The row is drawn again, at once or soon. */
	place(id: string, index: number): void;
}

interface Drag { id: string; tab: HTMLElement; ghost: TabGhost; row: PlankRow | null; index: number; rooms: Map<PlankRow, TabRoom> }

const rows = new Set<PlankRow>();
let drag: Drag | null = null;

const tabsOf = (row: PlankRow) => Array.from(row.el.querySelectorAll<HTMLElement>(':scope > [data-plank]'));
const tabIn = (row: PlankRow, id: string) => tabsOf(row).find((t) => t.dataset.plank === id) ?? null;

/** Let a row take plank tabs; call the result when the row is gone. */
export function addPlankRow(row: PlankRow): () => void {
	if (!rows.size) for (const [type, on] of LISTENERS) document.addEventListener(type, on, true);
	rows.add(row);
	return () => {
		rows.delete(row);
		if (!rows.size) for (const [type, on] of LISTENERS) document.removeEventListener(type, on, true);
	};
}

/** A plank's tab has been picked up (its dragstart). */
export function startPlankDrag(tab: HTMLElement, id: string, e: DragEvent): void {
	endPlankDrag();
	// The tab itself stays as it is until its copy shows (onDragOver), or it would blink.
	drag = { id, tab, ghost: new TabGhost(tab, e), row: null, index: -1, rooms: new Map() };
}

/** The drag is over with nothing moved in a row: given up, or dropped somewhere else. */
export function endPlankDrag(): void {
	const was = drag;
	if (!was) return;
	drag = null;
	const at = was.ghost.place;
	const home = was.row && tabIn(was.row, was.id);
	for (const room of was.rooms.values()) {
		room.close();
		window.setTimeout(() => { if (!drag) room.clear(); }, 200);
	}
	was.tab.removeClass('is-dragging', 'is-in-hand');
	home?.removeClass('is-dragging');
	if (home && at) landTab(home, at);
	was.ghost.remove(!!home && !!at);
}

/** The row under the pointer. A drag along a row may stray a little above or below it (either side of a column). */
function rowAt(e: DragEvent): PlankRow | null {
	for (const row of rows) {
		if (row.el.contains(e.target as Node | null)) return row;
		if (row !== drag?.row) continue;
		const r = row.el.getBoundingClientRect();
		if (isColumn(row.el)) { if (e.clientY >= r.top && e.clientY <= r.bottom && e.clientX >= r.left - 16 && e.clientX <= r.right + 16) return row; continue; }
		if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top - r.height / 2 && e.clientY <= r.bottom + r.height / 2) return row;
	}
	return null;
}

function onDragOver(e: DragEvent): void {
	if (!drag) return;
	const row = rowAt(e);
	drag.tab.addClass('is-dragging');
	drag.ghost.follow(e.clientX, e.clientY, row ? ghostBar(row.el) : null);
	const tabs = row ? tabsOf(row) : [];
	const index = row ? slotAt(row.el, tabs, { x: e.clientX, y: e.clientY }) : -1;
	if (row !== drag.row || index !== drag.index) {
		drag.row = row;
		drag.index = index;
		for (const [r, room] of drag.rooms) if (r !== row) room.close();
		if (row) {
			let room = drag.rooms.get(row);
			if (!room) drag.rooms.set(row, room = new TabRoom(row.el, tabIn(row, drag.id)));
			tabIn(row, drag.id)?.addClass('is-dragging');
			room.open(tabs, index, isColumn(row.el) ? tabs[0]?.offsetHeight ?? drag.ghost.height : drag.ghost.width);
		}
	}
	if (!row) return;
	e.preventDefault();
	e.stopPropagation();
	if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
	// The sidebar round a pinned row marks itself for a drop on it: here the row takes it.
	row.el.closest('.is-drag-over')?.removeClass('is-drag-over');
}

function onDrop(e: DragEvent): void {
	if (!drag) return;
	const row = rowAt(e);
	// Elsewhere: whatever is there takes it, and then the drag is over (its own tab may be gone, and so its dragend).
	if (!row) { window.setTimeout(endPlankDrag, 0); return; }
	e.preventDefault();
	e.stopPropagation();
	const tabs = tabsOf(row);
	const from = tabs.findIndex((t) => t.dataset.plank === drag!.id);
	const slot = slotAt(row.el, tabs, { x: e.clientX, y: e.clientY });
	const to = from >= 0 && slot > from ? slot - 1 : slot;
	if (to === from) { endPlankDrag(); return; }
	const { id, ghost, rooms, tab } = drag;
	drag = null;
	// The copy and the room stay as they are until the row is drawn in its new order, a moment later.
	const done = () => {
		redrawn.disconnect();
		window.clearTimeout(late);
		const at = ghost.place;
		for (const room of rooms.values()) room.clear();
		tab.removeClass('is-dragging', 'is-in-hand');
		const now = tabIn(row, id);
		ghost.remove(!!now);
		if (now && at) landTab(now, at);
	};
	const redrawn = new MutationObserver(done);
	const late = window.setTimeout(done, 500);
	redrawn.observe(row.el, { childList: true });
	row.place(id, to);
}

const LISTENERS: [string, EventListener][] = [
	['dragover', onDragOver as EventListener],
	['drop', onDrop as EventListener],
	['dragend', () => endPlankDrag()],
	['dragleave', ((e: DragEvent) => { if (!e.relatedTarget) drag?.ghost.hide(); }) as EventListener],
];
