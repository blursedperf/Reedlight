import * as assert from 'node:assert';
import {
	addDays,
	addMonths,
	dailyNotePath,
	dateFromDailyNotePath,
	daysBetween,
	formatDatePattern,
	formatLongDate,
	minutesToTime,
	monthGrid,
	parseDateFromPattern,
	parseIsoDate,
	relativeDayLabel,
	timeToMinutes,
	weekDates,
} from '../src/dates';
import {
	carryOverTasks,
	defaultDailyTemplate,
	extractUnfinishedTasks,
	formatTaskLine,
	formatTimeBlockLine,
	insertUnderHeading,
	moveLineDate,
	parseDailyNote,
	parseTroveTasks,
	parseTimeBlockLine,
	renderTemplate,
	setLineState,
	setLineTime,
} from '../src/parser';

let passed = 0;
function it(name: string, fn: () => void) {
	try {
		fn();
		passed++;
	} catch (e) {
		console.error(`✗ ${name}`);
		throw e;
	}
}

it('validates and shifts ISO dates accurately', () => {
	assert.deepStrictEqual(parseIsoDate('2026-12-10'), { year: 2026, month: 12, day: 10 });
	assert.strictEqual(parseIsoDate('2026-02-30'), null);
	assert.strictEqual(parseIsoDate('not-a-date'), null);
	assert.strictEqual(addDays('2026-12-31', 1), '2027-01-01');
	assert.strictEqual(addDays('2026-03-01', -1), '2026-02-28');
	assert.strictEqual(addDays('2024-03-01', -1), '2024-02-29');
	assert.deepStrictEqual(addMonths(2026, 12, 1), { year: 2027, month: 1 });
	assert.deepStrictEqual(addMonths(2026, 1, -1), { year: 2025, month: 12 });
	assert.strictEqual(daysBetween('2026-12-10', '2026-12-13'), 3);
	assert.strictEqual(daysBetween('2026-12-10', '2026-12-08'), -2);
});

it('formats and round-trips daily note paths with custom patterns', () => {
	assert.strictEqual(formatDatePattern('2026-12-10', 'YYYY-MM-DD'), '2026-12-10');
	assert.strictEqual(formatDatePattern('2026-12-10', 'YYYY/MM/YYYY-MM-DD'), '2026/12/2026-12-10');
	assert.strictEqual(parseDateFromPattern('2026/12/2026-12-10', 'YYYY/MM/YYYY-MM-DD'), '2026-12-10');
	assert.strictEqual(parseDateFromPattern('10 Dec 2026', 'DD MMM YYYY'), '2026-12-10');
	assert.strictEqual(parseDateFromPattern('2026-02-30', 'YYYY-MM-DD'), null);

	assert.strictEqual(dailyNotePath('2026-12-10', 'Daily', 'YYYY-MM-DD'), 'Daily/2026-12-10.md');
	assert.strictEqual(dateFromDailyNotePath('Daily/2026-12-10.md', 'Daily', 'YYYY-MM-DD'), '2026-12-10');
	assert.strictEqual(dateFromDailyNotePath('Other/2026-12-10.md', 'Daily', 'YYYY-MM-DD'), null);
	assert.strictEqual(dateFromDailyNotePath('Daily/Notes.md', 'Daily', 'YYYY-MM-DD'), null);
	assert.strictEqual(dailyNotePath('2026-12-10', '', 'YYYY/MM/YYYY-MM-DD'), '2026/12/2026-12-10.md');
	assert.strictEqual(dateFromDailyNotePath('2026/12/2026-12-10.md', '', 'YYYY/MM/YYYY-MM-DD'), '2026-12-10');
});

it('builds week lists and 42-cell month grids for Monday and Sunday starts', () => {
	const monWeek = weekDates('2026-12-10', 'monday'); // Thursday
	assert.strictEqual(monWeek.length, 7);
	assert.strictEqual(monWeek[0], '2026-12-07');
	assert.strictEqual(monWeek[6], '2026-12-13');

	const sunWeek = weekDates('2026-12-10', 'sunday');
	assert.strictEqual(sunWeek[0], '2026-12-06');
	assert.strictEqual(sunWeek[6], '2026-12-12');

	const grid = monthGrid(2026, 12, 'monday');
	assert.strictEqual(grid.length, 42);
	assert.strictEqual(grid.filter((c) => c.inMonth).length, 31);
	assert.strictEqual(formatLongDate('2026-12-10'), 'Thursday, 10 December 2026');
	assert.strictEqual(relativeDayLabel('2026-12-10', '2026-12-10'), 'Today');
	assert.strictEqual(relativeDayLabel('2026-12-09', '2026-12-10'), 'Yesterday');
	assert.strictEqual(relativeDayLabel('2026-12-11', '2026-12-10'), 'Tomorrow');
});

it('parses time strings and time blocks in multiple Markdown styles', () => {
	assert.strictEqual(timeToMinutes('09:30'), 570);
	assert.strictEqual(timeToMinutes('25:00'), null);
	assert.strictEqual(minutesToTime(570), '09:30');

	const b1 = parseTimeBlockLine('- [ ] 09:00–10:30 Read Donoghue v Stevenson #torts', 'Daily/2026-12-10.md', 4);
	assert.ok(b1);
	assert.strictEqual(b1.start, '09:00');
	assert.strictEqual(b1.end, '10:30');
	assert.strictEqual(b1.isTask, true);
	assert.strictEqual(b1.status, 'open');
	assert.deepStrictEqual(b1.tags, ['torts']);

	const b2 = parseTimeBlockLine('- 14:00 - 15:00 Torts lecture', 'Daily/2026-12-10.md', 5);
	assert.ok(b2);
	assert.strictEqual(b2.isTask, false);
	assert.strictEqual(b2.text, 'Torts lecture');

	const b3 = parseTimeBlockLine('- [x] 16:00 Review flashcards', 'Daily/2026-12-10.md', 6, 45);
	assert.ok(b3);
	assert.strictEqual(b3.start, '16:00');
	assert.strictEqual(b3.end, '16:45');
	assert.strictEqual(b3.status, 'done');

	const b4 = parseTimeBlockLine('- [ ] Submit brief ⏰ 17:30', 'Daily/2026-12-10.md', 7, 30);
	assert.ok(b4);
	assert.strictEqual(b4.start, '17:30');
	assert.strictEqual(b4.end, '18:00');
	assert.strictEqual(b4.text, 'Submit brief');
});

it('parses a full daily note, skipping frontmatter and code fences', () => {
	const md = [
		'---',
		'date: 2026-12-10',
		'---',
		'',
		'# Thursday, 10 December 2026',
		'',
		'## Schedule',
		'- [ ] 09:00–10:30 Torts tutorial',
		'- [x] 13:00–14:00 Library study',
		'',
		'## Tasks',
		'- [ ] Summarise *Wagon Mound*',
		'- [x] Print outline',
		'```markdown',
		'- [ ] Not a real task',
		'```',
		'',
		'## Notes',
		'- Met study group at 11:00',
		'Key takeaway on remoteness.',
	].join('\n');

	const parsed = parseDailyNote(md, 'Daily/2026-12-10.md', 60);
	assert.strictEqual(parsed.blocks.length, 2);
	assert.strictEqual(parsed.tasks.length, 2);
	assert.strictEqual(parsed.totalItems, 4);
	assert.strictEqual(parsed.doneItems, 2);
	assert.ok(parsed.notesMarkdown.includes('Key takeaway on remoteness.'));
});

it('parses trove-wide dated tasks in emoji and Dataview syntax', () => {
	const md = [
		'# Torts',
		'- [ ] Prepare case note 📅 2026-12-10 ⏫ #torts',
		'- [ ] Draft problem answer [scheduled:: 2026-12-11] [priority:: high]',
		'- [ ] Undated task should not be included',
	].join('\n');

	const tasks = parseTroveTasks(md, 'Torts/Reading.md');
	assert.strictEqual(tasks.length, 2);
	assert.strictEqual(tasks[0].due, '2026-12-10');
	assert.strictEqual(tasks[0].priority, 4);
	assert.strictEqual(tasks[1].scheduled, '2026-12-11');
	assert.strictEqual(tasks[1].priority, 4);
});

it('inserts under headings, replaces empty placeholders, toggles checkboxes, and carries over without duplicates', () => {
	const tpl = renderTemplate(defaultDailyTemplate({ schedule: '## Schedule', tasks: '## Tasks', notes: '## Notes' }), '2026-12-10');
	assert.ok(tpl.includes('date: 2026-12-10'));
	assert.ok(tpl.includes('# Thursday, 10 December 2026'));

	const withTask = insertUnderHeading(tpl, '## Tasks', [formatTaskLine('Read Caparo')]);
	assert.ok(withTask.includes('- [ ] Read Caparo'));
	assert.ok(!withTask.includes('- [ ] \n'), 'replaces lone empty checkbox placeholder');

	const withBlock = insertUnderHeading(withTask, '## Schedule', [formatTimeBlockLine({ start: '09:00', end: '10:00', text: 'Lecture' })]);
	assert.ok(withBlock.includes('- [ ] 09:00–10:00 Lecture'));

	const checked = setLineState('- [ ] Read Caparo', 'x', '2026-12-10', true);
	assert.strictEqual(checked, '- [x] Read Caparo ✅ 2026-12-10');
	assert.strictEqual(setLineState(checked, '/', '2026-12-10', true), '- [/] Read Caparo', 'leaving done takes its date away');
	assert.strictEqual(setLineState('- [/] Read Caparo', '-', '2026-12-10', true), '- [-] Read Caparo', 'cancelled is not stamped');
	assert.strictEqual(setLineState('- [>] Read Caparo', 'x', '2026-12-10', false), '- [x] Read Caparo');
	// A time block knows its state's character.
	assert.strictEqual(parseTimeBlockLine('- [/] 09:00–10:00 Lecture', 'x.md', 0)?.mark, '/');

	const yesterday = [
		'## Schedule',
		'- [ ] 09:00–10:00 Yesterday meeting',
		'## Tasks',
		'- [ ] Read Caparo',
		'- [ ] Revise negligence',
		'- [x] Completed task',
	].join('\n');
	assert.deepStrictEqual(extractUnfinishedTasks(yesterday), ['- [ ] Read Caparo', '- [ ] Revise negligence']);

	const carried = carryOverTasks(withBlock, yesterday, '## Tasks');
	assert.strictEqual(carried.added, 1, 'skips task already present in target note');
	assert.ok(carried.content.includes('- [ ] Revise negligence'));
});

it('sets and takes away a line\'s time, for dragging on and off the schedule', () => {
	assert.strictEqual(setLineTime('- [ ] Read Donoghue', '09:00', '10:30'), '- [ ] 09:00–10:30 Read Donoghue');
	assert.strictEqual(setLineTime('- [x] 09:00–10:00 Read Donoghue #law', '14:15', '15:15'), '- [x] 14:15–15:15 Read Donoghue #law');
	assert.strictEqual(setLineTime('- [ ] 09:00 Standup', '11:00', '11:30'), '- [ ] 11:00–11:30 Standup');
	assert.strictEqual(setLineTime('- [ ] Submit brief ⏰ 17:00', '16:00', '17:00'), '- [ ] 16:00–17:00 Submit brief');
	assert.strictEqual(setLineTime('  - [/] 09:00-10:00 Indented', null), '  - [/] Indented');
	assert.strictEqual(setLineTime('- 09:00–10:00 Lecture', null), '- [ ] Lecture');
	assert.strictEqual(setLineTime('- [ ] Call [time:: 13:00] mum', '08:00', '08:30'), '- [ ] 08:00–08:30 Call mum');
	assert.strictEqual(setLineTime('Not a list line', '08:00'), 'Not a list line');
	// What it writes reads back as a block at the new time.
	const b = parseTimeBlockLine(setLineTime('- [ ] Read Donoghue', '09:00', '10:30'), 'x.md', 0);
	assert.ok(b && b.start === '09:00' && b.end === '10:30' && b.text === 'Read Donoghue');
});

it('moves a dated task\'s date, whichever way it is written', () => {
	assert.strictEqual(moveLineDate('- [ ] File it 📅 2026-03-11', '2026-03-11', '2026-03-18'), '- [ ] File it 📅 2026-03-18');
	assert.strictEqual(moveLineDate('- [ ] File it 📅 2026-03-11 14:00', '2026-03-11', '2026-04-01'), '- [ ] File it 📅 2026-04-01 14:00');
	assert.strictEqual(moveLineDate('- [ ] Read ⏳ 2026-03-11 📅 2026-03-20', '2026-03-11', '2026-03-12'), '- [ ] Read ⏳ 2026-03-12 📅 2026-03-20');
	assert.strictEqual(moveLineDate('- [ ] Read [due:: 2026-03-11]', '2026-03-11', '2026-03-12'), '- [ ] Read [due:: 2026-03-12]');
	assert.strictEqual(moveLineDate('- [ ] Read (scheduled:: 2026-03-11)', '2026-03-11', '2026-03-12'), '- [ ] Read (scheduled:: 2026-03-12)');
	assert.strictEqual(moveLineDate('- [ ] Mentions 2026-03-11 only in text', '2026-03-11', '2026-03-12'), '- [ ] Mentions 2026-03-11 only in text');
});

console.log(`Daily Planner tests: ${passed} passed.`);
