import { describe, expect, it } from 'vitest';
import { caretAfterEdit, cycleHeading, toggleTask } from '../src/renderer/line-edits';

describe('caretAfterEdit', () => {
	it('puts a cursor at or before the marker just after the new one', () => {
		expect(caretAfterEdit('Brief it', '- [ ] Brief it', 0)).toBe(6);
		expect(caretAfterEdit('', '- [ ] ', 0)).toBe(6);
		expect(caretAfterEdit('\tBrief it', '\t- [ ] Brief it', 1)).toBe(7);
		expect(caretAfterEdit('- Brief it', '- [ ] Brief it', 1)).toBe(6);
		expect(caretAfterEdit('Negligence', '# Negligence', 0)).toBe(2);
	});
	it('keeps its place in the text after the marker', () => {
		expect(caretAfterEdit('Brief it', '- [ ] Brief it', 5)).toBe(11);
		expect(caretAfterEdit('- [ ] Brief it', '- [x] Brief it', 8)).toBe(8);
		expect(caretAfterEdit('### Negligence', 'Negligence', 6)).toBe(2);
		expect(caretAfterEdit('### Negligence', 'Negligence', 2)).toBe(0);
	});
});

describe('toggleTask', () => {
	it('makes a line a task, then done, then open again', () => {
		expect(toggleTask('Read Donoghue')).toBe('- [ ] Read Donoghue');
		expect(toggleTask('- [ ] Read Donoghue')).toBe('- [x] Read Donoghue');
		expect(toggleTask('- [x] Read Donoghue')).toBe('- [ ] Read Donoghue');
		expect(toggleTask('- [X] Read Donoghue')).toBe('- [ ] Read Donoghue');
	});
	it('keeps indents and bullets, and turns a list item into a task', () => {
		expect(toggleTask('\t* Brief it')).toBe('\t* [ ] Brief it');
		expect(toggleTask('  - [ ] Brief it')).toBe('  - [x] Brief it');
		expect(toggleTask('  Brief it')).toBe('  - [ ] Brief it');
		expect(toggleTask('')).toBe('- [ ] ');
	});
});

describe('cycleHeading', () => {
	it('goes one level deeper each time, then back to text', () => {
		expect(cycleHeading('Duty of care')).toBe('# Duty of care');
		expect(cycleHeading('# Duty of care')).toBe('## Duty of care');
		expect(cycleHeading('## Duty of care')).toBe('### Duty of care');
		expect(cycleHeading('### Duty of care')).toBe('Duty of care');
		expect(cycleHeading('###### Deep')).toBe('Deep');
		expect(cycleHeading('#hashtag')).toBe('# #hashtag');
	});
});
