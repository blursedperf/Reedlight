import { describe, expect, it } from 'vitest';
import { GFM, parser } from '@lezer/markdown';
import { anyTaskState, isPlainTaskState, taskState, toggledTaskState } from '../src/task-states';

const lezer = parser.configure([GFM, anyTaskState]);
/** The task markers Lezer finds, as written. */
const markers = (src: string) => {
	const found: string[] = [];
	lezer.parse(src).iterate({ enter: (n) => { if (n.name === 'TaskMarker') found.push(src.slice(n.from, n.to)); } });
	return found;
};

describe('task states', () => {
	it('reads every one-character state as a task, as "[ ]" and "[x]" are', () => {
		expect(markers('- [ ] a\n- [x] b\n- [/] c\n- [-] d\n- [>] e\n- [!] f\n- [?] g\n- [*] h\n- [q] i')).toEqual(
			['[ ]', '[x]', '[/]', '[-]', '[>]', '[!]', '[?]', '[*]', '[q]']);
	});
	it('reads them in numbered lists and nested ones', () => {
		expect(markers('1. [/] a\n   - [-] b')).toEqual(['[/]', '[-]']);
	});
	it('leaves brackets that are not a state alone', () => {
		expect(markers('- [ab] not a task\n- [/]no space\n[/] not in a list\n- [[link]] text')).toEqual([]);
	});
	it('names them, draws "[ ]" and "[x]" as checkboxes, and marks done and cancelled as closed', () => {
		expect(taskState('/').name).toBe('Under way');
		expect(taskState('-')).toMatchObject({ closed: true, cancelled: true });
		expect(taskState('x').closed).toBe(true);
		expect(taskState('/').closed).toBeFalsy();
		expect(taskState('q')).toMatchObject({ text: 'q' });
		expect(isPlainTaskState(' ') && isPlainTaskState('X') && !isPlainTaskState('/')).toBe(true);
	});
	it('a click makes an open or under-way task done, and a done one to do', () => {
		expect(toggledTaskState(' ')).toBe('x');
		expect(toggledTaskState('/')).toBe('x');
		expect(toggledTaskState('x')).toBe(' ');
	});
});
