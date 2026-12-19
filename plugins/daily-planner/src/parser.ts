/**
 * Plain Markdown parsing and editing for daily notes, time blocks and trove-wide tasks.
 * Pure functions with no Obsidian/DOM dependencies.
 */
import { addDays, formatDatePattern, formatLongDate, minutesToTime, timeToMinutes } from './dates';

export type TaskStatus = 'open' | 'done' | 'cancelled' | 'in-progress';
export type Priority = 0 | 1 | 2 | 3 | 4 | 5;

export interface TimeBlock {
	path: string;
	/** 0-based line number in the note. */
	line: number;
	raw: string;
	/** Start time in minutes since midnight. */
	startMin: number;
	/** End time in minutes since midnight (always > startMin). */
	endMin: number;
	/** Formatted HH:MM start time. */
	start: string;
	/** Formatted HH:MM end time. */
	end: string;
	/** Clean title with leading time range and metadata removed. */
	text: string;
	status: TaskStatus;
	/** The character between its brackets (" " for a plain bullet). */
	mark: string;
	/** True when written as a checklist item (`- [ ] 09:00 ...`). */
	isTask: boolean;
	tags: string[];
}

export interface PlannerTask {
	path: string;
	line: number;
	raw: string;
	mark: string;
	status: TaskStatus;
	text: string;
	/** YYYY-MM-DD */
	due?: string;
	/** YYYY-MM-DD */
	scheduled?: string;
	/** HH:MM */
	time?: string;
	priority: Priority;
	tags: string[];
	/** True when the task comes directly from the day's own daily note. */
	fromDailyNote: boolean;
}

export interface DailyHeadings {
	schedule: string;
	tasks: string;
	notes: string;
}

export interface DailyNoteData {
	blocks: TimeBlock[];
	tasks: PlannerTask[];
	/** Markdown body of the notes section (or freeform prose outside Schedule/Tasks). */
	notesMarkdown: string;
	totalItems: number;
	doneItems: number;
}

const TASK_LINE = /^(\s*)((?:[-*+])|(?:\d+[.)]))\s+\[(.)\]\s?(.*)$/;
const BULLET_LINE = /^(\s*)((?:[-*+])|(?:\d+[.)]))\s+(.*)$/;
const TIME_RANGE_LEAD = /^(\d{1,2}:\d{2})\s*(?:[-–—]|to)\s*(\d{1,2}:\d{2})(?:\s+(.*))?$/i;
const TIME_SINGLE_LEAD = /^(\d{1,2}:\d{2})\s+(.+)$/;
const HEADING_LINE = /^(#{1,6})\s+(.*)$/;
const TAG_RE = /(^|\s)#([\p{L}\p{N}_/-]+)/gu;
const FIELD_RE = /[[(]\s*([A-Za-z][\w-]*)\s*::\s*([^\])]*?)\s*[\])]/g;
const DATE_PAT = '(\\d{4}-\\d{2}-\\d{2})';
const TIME_PAT = '(\\d{1,2}:\\d{2})';

const EMOJI_PRIORITY: Record<string, Priority> = { '🔺': 5, '⏫': 4, '🔼': 3, '🔽': 1, '⏬': 0 };
const FIELD_PRIORITY: Record<string, Priority> = {
	highest: 5, urgent: 5, high: 4, medium: 3, normal: 2, none: 2, low: 1, lowest: 0,
};

export function statusFor(mark: string): TaskStatus {
	if (mark === 'x' || mark === 'X') return 'done';
	if (mark === '-') return 'cancelled';
	if (mark === '/') return 'in-progress';
	return 'open';
}

function normaliseHeading(h: string): string {
	return h.trim().replace(/^#+\s*/, '').trim().toLowerCase();
}

function headingLevel(h: string): number {
	const m = /^(#{1,6})\s/.exec(h.trim());
	return m ? m[1].length : 2;
}

function headingTitle(h: string): string {
	return h.trim().replace(/^#+\s*/, '').trim();
}

/** Strip Markdown marks and wiki-link brackets for readable single-line display. */
export function plainTaskText(text: string): string {
	return text
		.replace(/!?\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_m, target: string, alias?: string) => alias ?? target)
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/(\*\*|__|==|~~|`)/g, '')
		.replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=$|[\s).,;:!?])/g, '$1$2')
		.replace(/(^|\s)#[\p{L}\p{N}_/-]+/gu, '')
		.replace(/\s{2,}/g, ' ')
		.trim();
}

/** Extract metadata (due, scheduled, time, priority, tags) from a task body, returning clean text. */
function stripTaskMetadata(body: string): {
	text: string;
	due?: string;
	scheduled?: string;
	time?: string;
	priority: Priority;
	tags: string[];
} {
	let due: string | undefined;
	let scheduled: string | undefined;
	let time: string | undefined;
	let priority: Priority = 2;
	let text = body;

	// Dataview fields: [due:: 2026-12-10], [scheduled:: 2026-12-10], [time:: 14:30], [priority:: high]
	text = text.replace(FIELD_RE, (whole, key: string, value: string) => {
		const k = key.toLowerCase();
		const v = value.trim();
		if (k === 'due' || k === 'scheduled' || k === 'start' || k === 'completion' || k === 'done') {
			const dm = new RegExp(`^${DATE_PAT}(?:[T ]${TIME_PAT})?$`).exec(v);
			if (!dm) return whole;
			if (k === 'due') {
				due = dm[1];
				if (dm[2]) {
					const mins = timeToMinutes(dm[2]);
					if (mins !== null) time = minutesToTime(mins);
				}
			} else if (k === 'scheduled') {
				scheduled = dm[1];
			}
			return ' ';
		}
		if (k === 'time') {
			const mins = timeToMinutes(v);
			if (mins === null) return whole;
			time = minutesToTime(mins);
			return ' ';
		}
		if (k === 'priority') {
			const p = FIELD_PRIORITY[v.toLowerCase()];
			if (p === undefined) return whole;
			priority = p;
			return ' ';
		}
		return whole;
	});

	// Emoji dates (compatible with the Tasks plugin and Obsidian Tasks)
	const emojiDateRules: [string, 'due' | 'scheduled' | 'other'][] = [
		['📅', 'due'], ['🗓️', 'due'], ['🗓', 'due'],
		['⏳', 'scheduled'],
		['🛫', 'other'], ['✅', 'other'], ['❌', 'other'], ['➕', 'other'],
	];
	for (const [emoji, kind] of emojiDateRules) {
		const re = new RegExp(`${emoji}\\uFE0F?\\s*${DATE_PAT}${kind === 'due' ? `(?:[ T]${TIME_PAT})?` : ''}`, 'u');
		text = text.replace(re, (_w, d: string, t?: string) => {
			if (kind === 'due') {
				due = d;
				if (t) {
					const mins = timeToMinutes(t);
					if (mins !== null) time = minutesToTime(mins);
				}
			} else if (kind === 'scheduled') {
				scheduled = d;
			}
			return ' ';
		});
	}

	text = text.replace(new RegExp(`⏰\\uFE0F?\\s*${TIME_PAT}`, 'u'), (_w, t: string) => {
		const mins = timeToMinutes(t);
		if (mins !== null) time = minutesToTime(mins);
		return ' ';
	});

	for (const [emoji, p] of Object.entries(EMOJI_PRIORITY)) {
		if (text.includes(emoji)) {
			priority = p;
			text = text.split(emoji).join(' ');
		}
	}

	const tags: string[] = [];
	for (const m of text.matchAll(TAG_RE)) tags.push(m[2]);

	return {
		text: text.replace(/\s+/g, ' ').trim(),
		due,
		scheduled,
		time,
		priority,
		tags,
	};
}

/** Iterate over content lines outside YAML frontmatter and fenced code blocks. */
function eachContentLine(content: string, visit: (line: string, index: number) => void): void {
	const lines = content.split(/\r?\n/);
	let i = 0;
	if (lines[0]?.trim() === '---') {
		for (i = 1; i < lines.length; i++) {
			const trimmed = lines[i].trim();
			if (trimmed === '---' || trimmed === '...') {
				i++;
				break;
			}
		}
		if (i >= lines.length) i = 0;
	}
	let fence: string | null = null;
	for (; i < lines.length; i++) {
		const line = lines[i];
		const fm = /^\s*(`{3,}|~{3,})/.exec(line);
		if (fm) {
			if (fence === null) fence = fm[1];
			else if (fm[1][0] === fence[0] && fm[1].length >= fence.length) fence = null;
			continue;
		}
		if (fence !== null) continue;
		visit(line, i);
	}
}

/** Parse one line into a TimeBlock if it carries a start time or range. */
export function parseTimeBlockLine(
	raw: string,
	path: string,
	line: number,
	defaultDurationMin = 60,
): TimeBlock | null {
	const taskMatch = TASK_LINE.exec(raw);
	const bulletMatch = taskMatch ? null : BULLET_LINE.exec(raw);
	if (!taskMatch && !bulletMatch) return null;

	const isTask = Boolean(taskMatch);
	const mark = taskMatch ? taskMatch[3] : ' ';
	const body = taskMatch ? taskMatch[4] : bulletMatch![3];
	const trimmedBody = body.trim();
	if (!trimmedBody) return null;

	// Case 1: leading time range ("09:00 - 10:30 Title" or "09:00–10:30 Title")
	const rangeMatch = TIME_RANGE_LEAD.exec(trimmedBody);
	if (rangeMatch) {
		const startMin = timeToMinutes(rangeMatch[1]);
		let endMin = timeToMinutes(rangeMatch[2]);
		if (startMin === null || endMin === null) return null;
		if (endMin <= startMin) endMin = Math.min(24 * 60, startMin + Math.max(15, defaultDurationMin));
		const meta = stripTaskMetadata(rangeMatch[3] ?? '');
		if (!meta.text) return null;
		return {
			path,
			line,
			raw,
			startMin,
			endMin,
			start: minutesToTime(startMin),
			end: minutesToTime(endMin),
			text: meta.text,
			status: isTask ? statusFor(mark) : 'open',
			mark,
			isTask,
			tags: meta.tags,
		};
	}

	// Case 2: leading single time ("09:00 Morning standup")
	const singleMatch = TIME_SINGLE_LEAD.exec(trimmedBody);
	if (singleMatch) {
		const startMin = timeToMinutes(singleMatch[1]);
		if (startMin === null) return null;
		const endMin = Math.min(24 * 60, startMin + Math.max(15, defaultDurationMin));
		const meta = stripTaskMetadata(singleMatch[2]);
		if (!meta.text) return null;
		return {
			path,
			line,
			raw,
			startMin,
			endMin,
			start: minutesToTime(startMin),
			end: minutesToTime(endMin),
			text: meta.text,
			status: isTask ? statusFor(mark) : 'open',
			mark,
			isTask,
			tags: meta.tags,
		};
	}

	// Case 3: inline clock marker ("Submit brief ⏰ 17:00" or "[time:: 17:00]")
	const meta = stripTaskMetadata(trimmedBody);
	if (meta.time && meta.text) {
		const startMin = timeToMinutes(meta.time);
		if (startMin !== null) {
			const endMin = Math.min(24 * 60, startMin + Math.max(15, defaultDurationMin));
			return {
				path,
				line,
				raw,
				startMin,
				endMin,
				start: minutesToTime(startMin),
				end: minutesToTime(endMin),
				text: meta.text,
				status: isTask ? statusFor(mark) : 'open',
				mark,
				isTask,
				tags: meta.tags,
			};
		}
	}

	return null;
}

/** Parse one line into a PlannerTask if it is a Markdown checkbox line with non-empty text. */
export function parseTaskLine(raw: string, path: string, line: number, fromDailyNote: boolean): PlannerTask | null {
	const m = TASK_LINE.exec(raw);
	if (!m) return null;
	const mark = m[3];
	const meta = stripTaskMetadata(m[4]);
	if (!meta.text) return null;
	return {
		path,
		line,
		raw,
		mark,
		status: statusFor(mark),
		text: meta.text,
		due: meta.due,
		scheduled: meta.scheduled,
		time: meta.time,
		priority: meta.priority,
		tags: meta.tags,
		fromDailyNote,
	};
}

/** Parse all checklist tasks in a trove note (outside frontmatter and fenced code blocks). */
export function parseTroveTasks(content: string, path: string): PlannerTask[] {
	const tasks: PlannerTask[] = [];
	eachContentLine(content, (line, idx) => {
		const task = parseTaskLine(line, path, idx, false);
		if (task && (task.due || task.scheduled)) tasks.push(task);
	});
	return tasks;
}

/** Parse a daily note into its time blocks, untimed tasks, notes preview and progress counts. */
export function parseDailyNote(
	content: string,
	path: string,
	defaultDurationMin = 60,
	headings: DailyHeadings = { schedule: '## Schedule', tasks: '## Tasks', notes: '## Notes' },
): DailyNoteData {
	const blocks: TimeBlock[] = [];
	const tasks: PlannerTask[] = [];
	const notesLines: string[] = [];

	const scheduleKey = normaliseHeading(headings.schedule);
	const tasksKey = normaliseHeading(headings.tasks);
	const notesKey = normaliseHeading(headings.notes);

	let currentSection: 'none' | 'schedule' | 'tasks' | 'notes' | 'other' = 'none';
	let sawNotesHeading = false;
	let inNotesSection = false;
	let notesLevel = 0;

	eachContentLine(content, (line, idx) => {
		const hm = HEADING_LINE.exec(line);
		if (hm) {
			const level = hm[1].length;
			const key = hm[2].trim().toLowerCase();
			if (key === scheduleKey) {
				currentSection = 'schedule';
				inNotesSection = false;
			} else if (key === tasksKey) {
				currentSection = 'tasks';
				inNotesSection = false;
			} else if (key === notesKey) {
				currentSection = 'notes';
				sawNotesHeading = true;
				inNotesSection = true;
				notesLevel = level;
			} else if (inNotesSection && level > notesLevel) {
				notesLines.push(line);
			} else {
				currentSection = level === 1 ? 'none' : 'other';
				inNotesSection = false;
			}
			return;
		}

		const block = parseTimeBlockLine(line, path, idx, defaultDurationMin);
		if (block) {
			blocks.push(block);
			return;
		}

		const task = parseTaskLine(line, path, idx, true);
		if (task) {
			tasks.push(task);
			return;
		}

		if (inNotesSection || currentSection === 'notes') {
			notesLines.push(line);
		}
	});

	// If the note has no explicit Notes heading, collect non-task prose outside Schedule/Tasks.
	if (!sawNotesHeading) {
		const fallback: string[] = [];
		let sec: 'none' | 'skip' | 'keep' = 'none';
		eachContentLine(content, (line, idx) => {
			const hm = HEADING_LINE.exec(line);
			if (hm) {
				const level = hm[1].length;
				const key = hm[2].trim().toLowerCase();
				if (key === scheduleKey || key === tasksKey) {
					sec = 'skip';
				} else if (level === 1) {
					sec = 'none';
				} else {
					sec = 'keep';
					fallback.push(line);
				}
				return;
			}
			if (sec === 'skip') return;
			if (parseTimeBlockLine(line, path, idx, defaultDurationMin)) return;
			if (parseTaskLine(line, path, idx, true)) return;
			if (TASK_LINE.test(line)) return; // empty placeholder checkbox
			fallback.push(line);
		});
		notesLines.push(...fallback);
	}

	blocks.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin || a.line - b.line);

	const taskBlocks = blocks.filter((b) => b.isTask);
	const totalItems = taskBlocks.length + tasks.length;
	const doneItems = taskBlocks.filter((b) => b.status === 'done').length
		+ tasks.filter((t) => t.status === 'done').length;

	return {
		blocks,
		tasks,
		notesMarkdown: notesLines.join('\n').trim(),
		totalItems,
		doneItems,
	};
}

/* ---------- line & note editing ---------- */

const TASK_PREFIX = /^(\s*(?:[-*+]|\d+[.)])\s+\[)(.)(\]\s?)/;

/**
 * The line with its task state set to `ch` (the character between the brackets): done gets the date it was done when
 * `stampDone` is on, and loses it when it is no longer done.
 */
export function setLineState(raw: string, ch: string, today: string, stampDone: boolean): string {
	const m = TASK_PREFIX.exec(raw);
	if (!m || m[2] === ch) return raw;
	const wasDone = statusFor(m[2]!) === 'done';
	const isDone = statusFor(ch) === 'done';
	let out = raw.replace(TASK_PREFIX, (_w, a: string, _mark: string, b: string) => `${a}${ch}${b}`);
	if (wasDone && !isDone) {
		out = out
			.replace(/\s*✅\uFE0F?\s*\d{4}-\d{2}-\d{2}/u, '')
			.replace(/\s*[[(]\s*completion\s*::[^\])]*[\])]/i, '');
	} else if (isDone && !wasDone && stampDone) {
		out = `${out.replace(/\s+$/, '')} ✅ ${today}`;
	}
	return out;
}

/** Build a clean Markdown line for a time block. */
export function formatTimeBlockLine(opts: { start: string; end?: string; text: string; isTask?: boolean }): string {
	const prefix = opts.isTask === false ? '-' : '- [ ]';
	const range = opts.end && opts.end !== opts.start ? `${opts.start}–${opts.end}` : opts.start;
	return `${prefix} ${range} ${opts.text.trim()}`;
}

/** A list line's marker (with its checkbox, if any) and its text. */
const LINE_PARTS = /^(\s*(?:[-*+]|\d+[.)])\s+(?:\[.\]\s?)?)(.*)$/;

/** The text of a line without its time: a leading range or time, a ⏰ marker or a [time:: …] field. */
function withoutTimes(body: string): string {
	let text = body.trim();
	const range = TIME_RANGE_LEAD.exec(text);
	if (range) text = range[3] ?? '';
	else {
		const single = TIME_SINGLE_LEAD.exec(text);
		if (single) text = single[2];
	}
	text = text.replace(new RegExp(`\\s*⏰\\uFE0F?\\s*${TIME_PAT}`, 'u'), '');
	text = text.replace(/\s*[[(]\s*time\s*::\s*[^\])]*[\])]/i, '');
	return text.trim();
}

/**
 * The line with its time set (for dragging onto the schedule): `start` to `end` at the front, any other time removed.
 * With `start` null, the time is taken away (dragged off the schedule), and a plain bullet becomes a task.
 */
export function setLineTime(raw: string, start: string | null, end?: string): string {
	const m = LINE_PARTS.exec(raw);
	if (!m) return raw;
	let prefix = m[1]!;
	const text = withoutTimes(m[2]!);
	if (start === null) {
		if (!/\[.\]/.test(prefix)) prefix = `${prefix.trimEnd()} [ ] `;
		return `${prefix}${text}`;
	}
	const range = end && end !== start ? `${start}–${end}` : start;
	if (!prefix.endsWith(' ')) prefix += ' ';
	return `${prefix}${range} ${text}`;
}

/**
 * The line with its date moved from `fromIso` to `toIso`: the due date (📅, 🗓️ or [due:: …]) or scheduled date (⏳ or
 * [scheduled:: …]) that put it on `fromIso`. A time written with the date stays.
 */
export function moveLineDate(raw: string, fromIso: string, toIso: string): string {
	const re = new RegExp(`((?:📅|🗓️|🗓|⏳)\\uFE0F?\\s*|[[(]\\s*(?:due|scheduled)\\s*::\\s*)${fromIso}`, 'u');
	return raw.replace(re, (_w, lead: string) => `${lead}${toIso}`);
}

/** Build a clean Markdown line for a task. */
export function formatTaskLine(text: string): string {
	return `- [ ] ${text.trim()}`;
}

/**
 * Insert lines under `heading` (e.g. `## Tasks`). If the section only contains an empty checkbox
 * placeholder (`- [ ]` or `- [ ] 09:00`), replaces it cleanly. If the heading is missing, appends it.
 */
export function insertUnderHeading(content: string, heading: string, linesToInsert: string[]): string {
	const cleanInsert = linesToInsert.map((l) => l.trimEnd()).filter((l) => l.length > 0);
	if (!cleanInsert.length) return content;

	const targetKey = normaliseHeading(heading);
	const targetLevel = headingLevel(heading);
	const headingText = `${'#'.repeat(targetLevel)} ${headingTitle(heading)}`;

	const eol = content.includes('\r\n') ? '\r\n' : '\n';
	const lines = content.split(/\r?\n/);

	// Skip frontmatter when scanning for headings.
	let start = 0;
	if (lines[0]?.trim() === '---') {
		for (let i = 1; i < lines.length; i++) {
			if (lines[i].trim() === '---' || lines[i].trim() === '...') {
				start = i + 1;
				break;
			}
		}
	}

	let headingIdx = -1;
	let sectionLevel = targetLevel;
	let fence: string | null = null;
	for (let i = start; i < lines.length; i++) {
		const fm = /^\s*(`{3,}|~{3,})/.exec(lines[i]);
		if (fm) {
			if (fence === null) fence = fm[1];
			else if (fm[1][0] === fence[0] && fm[1].length >= fence.length) fence = null;
			continue;
		}
		if (fence !== null) continue;
		const hm = HEADING_LINE.exec(lines[i]);
		if (hm && hm[2].trim().toLowerCase() === targetKey) {
			headingIdx = i;
			sectionLevel = hm[1].length;
			break;
		}
	}

	if (headingIdx === -1) {
		const trimmed = content.replace(/\s+$/, '');
		const block = `${headingText}${eol}${cleanInsert.join(eol)}${eol}`;
		return trimmed ? `${trimmed}${eol}${eol}${block}` : block;
	}

	// Find end of this section (next heading of same or higher level, or EOF).
	let sectionEnd = lines.length;
	fence = null;
	for (let i = headingIdx + 1; i < lines.length; i++) {
		const fm = /^\s*(`{3,}|~{3,})/.exec(lines[i]);
		if (fm) {
			if (fence === null) fence = fm[1];
			else if (fm[1][0] === fence[0] && fm[1].length >= fence.length) fence = null;
			continue;
		}
		if (fence !== null) continue;
		const hm = HEADING_LINE.exec(lines[i]);
		if (hm && hm[1].length <= sectionLevel) {
			sectionEnd = i;
			break;
		}
	}

	// Trim blank lines at the end of the section to find where content stops.
	let insertAt = sectionEnd;
	while (insertAt > headingIdx + 1 && lines[insertAt - 1].trim() === '') insertAt--;

	// If the only non-empty line in the section is an empty placeholder (`- [ ]`), replace it.
	const nonEmptyInSection: number[] = [];
	for (let i = headingIdx + 1; i < insertAt; i++) {
		if (lines[i].trim() !== '') nonEmptyInSection.push(i);
	}
	if (nonEmptyInSection.length === 1) {
		const only = lines[nonEmptyInSection[0]].trim();
		if (/^[-*+]\s+\[\s\]\s*$/.test(only)) {
			lines.splice(nonEmptyInSection[0], 1, ...cleanInsert);
			return lines.join(eol);
		}
	}

	lines.splice(insertAt, 0, ...cleanInsert);
	return lines.join(eol);
}

/** Extract unfinished open task lines (`- [ ] ...` or `- [/] ...`, excluding timed schedule blocks) for rollover. */
export function extractUnfinishedTasks(content: string): string[] {
	const result: string[] = [];
	eachContentLine(content, (line, idx) => {
		// Skip timed blocks so yesterday's appointments don't roll over as untimed tasks.
		if (parseTimeBlockLine(line, '', idx)) return;
		const task = parseTaskLine(line, '', idx, true);
		if (!task) return;
		if (task.status === 'open' || task.status === 'in-progress') {
			result.push(`- [ ] ${task.text}`);
		}
	});
	return result;
}

/** Carry over unfinished tasks from `sourceContent` into `targetContent`, skipping duplicates. */
export function carryOverTasks(
	targetContent: string,
	sourceContent: string,
	tasksHeading: string,
): { content: string; added: number } {
	const candidates = extractUnfinishedTasks(sourceContent);
	if (!candidates.length) return { content: targetContent, added: 0 };

	const existing = new Set<string>();
	eachContentLine(targetContent, (line, idx) => {
		const task = parseTaskLine(line, '', idx, true);
		if (task) existing.add(plainTaskText(task.text).toLowerCase());
	});

	const toAdd: string[] = [];
	for (const raw of candidates) {
		const parsed = parseTaskLine(raw, '', 0, true);
		if (!parsed) continue;
		const key = plainTaskText(parsed.text).toLowerCase();
		if (!key || existing.has(key)) continue;
		existing.add(key);
		toAdd.push(raw);
	}

	if (!toAdd.length) return { content: targetContent, added: 0 };
	return {
		content: insertUnderHeading(targetContent, tasksHeading, toAdd),
		added: toAdd.length,
	};
}

/** Expand template variables (`{{date}}`, `{{title}}`, `{{day}}`, `{{yesterday}}`, `{{tomorrow}}`, `{{date:FMT}}`). */
export function renderTemplate(template: string, iso: string, dateFormat = 'YYYY-MM-DD'): string {
	const yesterday = addDays(iso, -1);
	const tomorrow = addDays(iso, 1);
	return template
		.replace(/\{\{\s*date:([^}]+)\}\}/g, (_m, fmt: string) => formatDatePattern(iso, fmt.trim()))
		.replace(/\{\{\s*date\s*\}\}/g, iso)
		.replace(/\{\{\s*title\s*\}\}/g, formatDatePattern(iso, dateFormat))
		.replace(/\{\{\s*day\s*\}\}/g, formatLongDate(iso))
		.replace(/\{\{\s*yesterday\s*\}\}/g, formatDatePattern(yesterday, dateFormat))
		.replace(/\{\{\s*tomorrow\s*\}\}/g, formatDatePattern(tomorrow, dateFormat));
}

/** Built-in clean daily planner template. */
export function defaultDailyTemplate(headings: DailyHeadings): string {
	return [
		'---',
		'date: {{date}}',
		'---',
		'',
		'# {{day}}',
		'',
		headings.schedule,
		'',
		headings.tasks,
		'- [ ] ',
		'',
		headings.notes,
		'',
	].join('\n');
}
