/**
 * Task states: the character between a task's brackets. "[ ]" is to do and "[x]" done; other characters are states
 * people write too ("[/]" under way, "[-]" cancelled, "[>]" moved on…), drawn in live preview and reading view as a box
 * with a mark of their own. A character not listed here is drawn as itself in the box.
 */
import type { BlockContext, LeafBlock, LeafBlockParser, MarkdownConfig } from '@lezer/markdown';
import { setIcon } from './icons';

export interface TaskState {
	/** What it means, for the box's tooltip and screen readers. */
	name: string;
	/** A Lucide icon drawn in the box, or else `text`. */
	icon?: string;
	text?: string;
	/** Done or cancelled: its text is drawn struck through. */
	closed?: boolean;
	/** Drawn as cancelled (muted) rather than done. */
	cancelled?: boolean;
}

const STATES: Record<string, TaskState> = {
	' ': { name: 'To do' },
	x: { name: 'Done', icon: 'check', closed: true },
	X: { name: 'Done', icon: 'check', closed: true },
	'/': { name: 'Under way' },
	'-': { name: 'Cancelled', icon: 'minus', closed: true, cancelled: true },
	'>': { name: 'Moved on', icon: 'arrow-right' },
	'<': { name: 'Scheduled', icon: 'calendar' },
	'!': { name: 'Important', text: '!' },
	'?': { name: 'Question', text: '?' },
	'*': { name: 'Starred', icon: 'star' },
	i: { name: 'Information', text: 'i' },
};

/** The state for the character between a task's brackets. */
export function taskState(ch: string): TaskState {
	return STATES[ch] ?? { name: `Marked “${ch}”`, text: ch };
}

/** What a click on a task's box cycles through: to do, done (the likeliest), under way, cancelled, and to do again. */
export const TASK_CYCLE = [' ', 'x', '/', '-'] as const;

/** The state a click on the box sets: the next in `TASK_CYCLE`; from any other state, done. */
export function nextTaskState(ch: string): string {
	const at = TASK_CYCLE.indexOf((ch === 'X' ? 'x' : ch) as typeof TASK_CYCLE[number]);
	return at < 0 ? 'x' : TASK_CYCLE[(at + 1) % TASK_CYCLE.length]!;
}

/**
 * A task's box, the same element for every state, so it never moves when the state changes: a checkbox-sized square
 * (role checkbox, named for its state) with the state's mark. `cls` is the view's class for it.
 */
export function createTaskBox(ch: string, cls: string): HTMLElement {
	const state = taskState(ch);
	const box = document.createElement('span');
	box.className = cls;
	box.dataset.task = ch;
	box.setAttribute('role', 'checkbox');
	box.setAttribute('aria-checked', ch === ' ' ? 'false' : state.closed ? 'true' : 'mixed');
	box.setAttribute('aria-label', state.name);
	box.title = state.name;
	if (state.icon) setIcon(box, state.icon);
	else if (state.text) box.createSpan({ cls: 'task-mark', text: state.text });
	return box;
}

class AnyTask implements LeafBlockParser {
	nextLine(): boolean { return false; }
	finish(cx: BlockContext, leaf: LeafBlock): boolean {
		cx.addLeafElement(leaf, cx.elt('Task', leaf.start, leaf.start + leaf.content.length, [
			cx.elt('TaskMarker', leaf.start, leaf.start + 3),
			...cx.parser.parseInline(leaf.content.slice(3), leaf.start + 3),
		]));
		return true;
	}
}

/**
 * GFM's task lists know only "[ ]" and "[x]": this reads "[/]", "[-]" and the rest as tasks too, as the same Task and
 * TaskMarker nodes, so live preview and the task commands treat them alike.
 */
export const anyTaskState: MarkdownConfig = {
	parseBlock: [{
		name: 'TaskListAnyState',
		before: 'TaskList',
		leaf: (cx, leaf) => (/^\[[^\]\n]\][ \t]/.test(leaf.content) && cx.parentType().name === 'ListItem' ? new AnyTask() : null),
	}],
};
