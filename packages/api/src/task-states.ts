/**
 * Task states: the character between a task's brackets. "[ ]" is to do and "[x]" done; other characters are states
 * people write too ("[/]" under way, "[-]" cancelled, "[>]" moved on…), drawn in live preview and reading view as a box
 * with a mark of their own. A character not listed here is drawn as itself in the box.
 */
import type { BlockContext, LeafBlock, LeafBlockParser, MarkdownConfig } from '@lezer/markdown';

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
	x: { name: 'Done', closed: true },
	X: { name: 'Done', closed: true },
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

/** "[ ]" and "[x]" are drawn as plain checkboxes; every other state as a box with its mark. */
export function isPlainTaskState(ch: string): boolean {
	return ch === ' ' || ch === 'x' || ch === 'X';
}

/** The character a click on the box sets: done for anything open or under way, to do again from done. */
export function toggledTaskState(ch: string): string {
	return ch === 'x' || ch === 'X' ? ' ' : 'x';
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
