import { describe, expect, it } from 'vitest';
import { GFM, parser } from '@lezer/markdown';
import { anyTaskState, nextTaskState, taskState } from '../src/task-states';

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
	it('names them, and marks done and cancelled as closed', () => {
		expect(taskState('/').name).toBe('Under way');
		expect(taskState('-')).toMatchObject({ closed: true, cancelled: true });
		expect(taskState('x').closed).toBe(true);
		expect(taskState('/').closed).toBeFalsy();
		expect(taskState('q')).toMatchObject({ text: 'q' });
	});
	it('a click cycles: to do, done, under way, cancelled, to do; any other state goes to done', () => {
		expect([' ', 'x', 'X', '/', '-'].map(nextTaskState)).toEqual(['x', '/', '/', '-', ' ']);
		expect(['>', '!', 'q'].map(nextTaskState)).toEqual(['x', 'x', 'x']);
	});
});
