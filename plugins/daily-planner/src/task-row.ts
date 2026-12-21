/** A task's row in the planner. */
import { plainTaskText } from './parser';
import type { PlannerItem } from './store';

/** The planner's key for an item, to keep the keyboard on it when it moves. */
export function itemKey(item: PlannerItem, words: string): string {
	return `item:${item.kind}:${plainTaskText(words)}`;
}

