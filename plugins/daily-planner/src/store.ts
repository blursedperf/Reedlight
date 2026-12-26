/**
 * Reactive vault index and plain-Markdown mutations for Daily Planner.
 * Strictly respects locked notes: never reads or displays content from locked files.
 */
import { type App, TFile, nextTaskState, normalizePath } from '@reedlight/api';
import { dailyNotePath, dateFromDailyNotePath, isoDate, minutesToTime, nowTime } from './dates';
import {
	type DailyHeadings,
	type DailyNoteData,
	type PlannerTask,
	type TimeBlock,
	carryOverTasks,
	defaultDailyTemplate,
	extractUnfinishedTasks,
	formatTaskLine,
	formatTimeBlockLine,
	insertUnderHeading,
	moveLineDate,
	parseDailyNote,
	parseTroveTasks,
	renderTemplate,
	setLineState,
	setLineTime,
} from './parser';
import type { DailyPlannerSettings } from './settings';

export interface DaySummary {
	iso: string;
	file: TFile | null;
	locked: boolean;
	blocks: TimeBlock[];
	dailyTasks: PlannerTask[];
	troveTasks: PlannerTask[];
	overdueTasks: PlannerTask[];
	notesMarkdown: string;
	totalItems: number;
	doneItems: number;
}

/** What is dragged in the planner: a time block or a task, and the day it was shown on. */
export type PlannerItem = { kind: 'block'; block: TimeBlock; date: string } | { kind: 'task'; task: PlannerTask; date: string };

/** Where it is dropped: a day; a time on it (minutes), or null to take its time away; the task to put it before. */
export interface PlannerDrop {
	date: string;
	start?: number | null;
	before?: PlannerTask;
	/** After this task, in its note (the keyboard's ⌥↓ past the last but one). */
	after?: PlannerTask;
}

/** The index of `raw` in `lines`, looked for first at `line` (lines move as the note is edited). */
function findLine(lines: string[], line: number, raw: string): number {
	return lines[line] === raw ? line : lines.indexOf(raw);
}

export class DailyPlannerStore {
	private app: App;
	private getSettings: () => DailyPlannerSettings;

	/** Existing daily notes by ISO date. */
	private dailyFiles = new Map<string, TFile>();
	/** Parsed daily note data by ISO date (only unlocked notes). */
	private dailyData = new Map<string, DailyNoteData>();
	/** Dated tasks from non-daily notes, keyed by vault path. */
	private troveTasksByPath = new Map<string, PlannerTask[]>();
	/** Ready flag after initial vault scan completes. */
	public ready = false;

	constructor(app: App, getSettings: () => DailyPlannerSettings) {
		this.app = app;
		this.getSettings = getSettings;
	}

	private headings(): DailyHeadings {
		const s = this.getSettings();
		return { schedule: s.scheduleHeading, tasks: s.tasksHeading, notes: s.notesHeading };
	}

	/** Full rescan of the trove (on load, settings change, or lock change). */
	async rebuild(): Promise<void> {
		const nextFiles = new Map<string, TFile>();
		const nextData = new Map<string, DailyNoteData>();
		const nextTrove = new Map<string, PlannerTask[]>();
		const s = this.getSettings();
		const headings = this.headings();

		for (const file of this.app.vault.getMarkdownFiles()) {
			const dailyIso = dateFromDailyNotePath(file.path, s.folder, s.dateFormat);
			if (dailyIso) nextFiles.set(dailyIso, file);
			if (this.app.isLocked(file)) continue;
			let content = '';
			try {
				content = await this.app.vault.cachedRead(file);
			} catch {
				continue;
			}
			if (dailyIso) {
				nextData.set(dailyIso, parseDailyNote(content, file.path, s.defaultBlockMinutes, headings));
			} else {
				const tasks = parseTroveTasks(content, file.path);
				if (tasks.length) nextTrove.set(file.path, tasks);
			}
		}

		this.dailyFiles = nextFiles;
		this.dailyData = nextData;
		this.troveTasksByPath = nextTrove;
		this.ready = true;
	}

	/** Incrementally reindex a single file after create/modify. */
	async reindexFile(file: TFile): Promise<void> {
		const s = this.getSettings();
		const dailyIso = dateFromDailyNotePath(file.path, s.folder, s.dateFormat);
		if (dailyIso) {
			this.dailyFiles.set(dailyIso, file);
			if (this.app.isLocked(file)) {
				this.dailyData.delete(dailyIso);
				return;
			}
			try {
				const content = await this.app.vault.cachedRead(file);
				this.dailyData.set(dailyIso, parseDailyNote(content, file.path, s.defaultBlockMinutes, this.headings()));
			} catch {
				this.dailyData.delete(dailyIso);
			}
		} else {
			if (this.app.isLocked(file)) {
				this.troveTasksByPath.delete(file.path);
				return;
			}
			try {
				const content = await this.app.vault.cachedRead(file);
				const tasks = parseTroveTasks(content, file.path);
				if (tasks.length) this.troveTasksByPath.set(file.path, tasks);
				else this.troveTasksByPath.delete(file.path);
			} catch {
				this.troveTasksByPath.delete(file.path);
			}
		}
	}

	/** Remove a deleted or renamed-away path from the index. */
	removePath(path: string): void {
		const s = this.getSettings();
		const dailyIso = dateFromDailyNotePath(path, s.folder, s.dateFormat);
		if (dailyIso) {
			if (this.dailyFiles.get(dailyIso)?.path === path) {
				this.dailyFiles.delete(dailyIso);
				this.dailyData.delete(dailyIso);
			}
		}
		this.troveTasksByPath.delete(path);
	}

	getDailyFile(iso: string): TFile | null {
		const indexed = this.dailyFiles.get(iso);
		if (indexed) return indexed;
		const s = this.getSettings();
		const path = normalizePath(dailyNotePath(iso, s.folder, s.dateFormat));
		const f = this.app.vault.getAbstractFileByPath(path);
		if (f instanceof TFile) {
			this.dailyFiles.set(iso, f);
			return f;
		}
		return null;
	}

	/** Ensure nested folders exist for `filePath`, then create the daily note from template if absent. */
	async getOrCreateDailyFile(iso: string): Promise<{ file: TFile; created: boolean }> {
		const existing = this.getDailyFile(iso);
		if (existing) return { file: existing, created: false };

		const s = this.getSettings();
		const path = normalizePath(dailyNotePath(iso, s.folder, s.dateFormat));

		// Create parent folders step-by-step if missing.
		const parts = path.split('/');
		parts.pop();
		let acc = '';
		for (const seg of parts) {
			acc = acc ? `${acc}/${seg}` : seg;
			if (!this.app.vault.getAbstractFileByPath(acc)) {
				try {
					await this.app.vault.createFolder(acc);
				} catch {
					// Folder may already exist on disk.
				}
			}
		}

		let template = defaultDailyTemplate(this.headings());
		if (s.templatePath) {
			const tplPath = normalizePath(s.templatePath.endsWith('.md') ? s.templatePath : `${s.templatePath}.md`);
			const tplFile = this.app.vault.getAbstractFileByPath(tplPath);
			if (tplFile instanceof TFile && !this.app.isLocked(tplFile)) {
				try {
					template = await this.app.vault.cachedRead(tplFile);
				} catch {
					// Fall back to built-in template.
				}
			}
		}

		const content = renderTemplate(template, iso, s.dateFormat);
		const file = await this.app.vault.create(path, content);
		this.dailyFiles.set(iso, file);
		this.dailyData.set(iso, parseDailyNote(content, file.path, s.defaultBlockMinutes, this.headings()));
		return { file, created: true };
	}

	/** All ISO dates that currently have a daily note. */
	datesWithNotes(): Set<string> {
		return new Set(this.dailyFiles.keys());
	}

	/** All ISO dates that have at least one open task due/scheduled or in a daily note. */
	datesWithOpenItems(): Set<string> {
		const out = new Set<string>();
		for (const [iso, data] of this.dailyData) {
			const openBlocks = data.blocks.some((b) => b.isTask && b.status !== 'done' && b.status !== 'cancelled');
			const openTasks = data.tasks.some((t) => t.status !== 'done' && t.status !== 'cancelled');
			if (openBlocks || openTasks) out.add(iso);
		}
		if (this.getSettings().showTroveTasks) {
			for (const tasks of this.troveTasksByPath.values()) {
				for (const t of tasks) {
					if (t.status === 'done' || t.status === 'cancelled') continue;
					if (t.due) out.add(t.due);
					if (t.scheduled) out.add(t.scheduled);
				}
			}
		}
		return out;
	}

	/** Combined summary of schedule blocks, daily tasks, trove due tasks, overdue tasks, and notes for `iso`. */
	getDaySummary(iso: string, today: string = isoDate()): DaySummary {
		const file = this.getDailyFile(iso);
		const locked = Boolean(file && this.app.isLocked(file));
		const data = locked ? undefined : this.dailyData.get(iso);

		const troveTasks: PlannerTask[] = [];
		const overdueTasks: PlannerTask[] = [];

		if (this.getSettings().showTroveTasks) {
			for (const list of this.troveTasksByPath.values()) {
				for (const t of list) {
					if (t.due === iso || t.scheduled === iso) {
						troveTasks.push(t);
					} else if (iso === today && t.due && t.due < today && t.status !== 'done' && t.status !== 'cancelled') {
						overdueTasks.push(t);
					}
				}
			}
			troveTasks.sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || b.priority - a.priority || a.path.localeCompare(b.path));
			overdueTasks.sort((a, b) => (a.due ?? '').localeCompare(b.due ?? '') || b.priority - a.priority);
		}

		const blocks = data?.blocks ?? [];
		const dailyTasks = data?.tasks ?? [];
		const troveDone = troveTasks.filter((t) => t.status === 'done').length;

		return {
			iso,
			file,
			locked,
			blocks,
			dailyTasks,
			troveTasks,
			overdueTasks,
			notesMarkdown: data?.notesMarkdown ?? '',
			totalItems: (data?.totalItems ?? 0) + troveTasks.length,
			doneItems: (data?.doneItems ?? 0) + troveDone,
		};
	}

	/** Most recent existing daily note dates, newest first. */
	recentDailyDates(limit = 6): string[] {
		return [...this.dailyFiles.keys()].sort((a, b) => b.localeCompare(a)).slice(0, limit);
	}

	/** Nearest existing daily note strictly before (-1) or after (+1) `fromIso`. */
	adjacentDailyDate(fromIso: string, direction: -1 | 1): string | null {
		const sorted = [...this.dailyFiles.keys()].sort();
		if (direction < 0) {
			for (let i = sorted.length - 1; i >= 0; i--) {
				if (sorted[i] < fromIso) return sorted[i];
			}
			return null;
		}
		for (const d of sorted) {
			if (d > fromIso) return d;
		}
		return null;
	}

	/** Most recent unlocked earlier daily note that has unfinished tasks to carry over. */
	async findPreviousUnfinished(beforeIso: string): Promise<{ fromIso: string; count: number; content: string } | null> {
		const earlier = [...this.dailyFiles.keys()].filter((d) => d < beforeIso).sort((a, b) => b.localeCompare(a));
		for (const d of earlier) {
			const file = this.dailyFiles.get(d);
			if (!file || this.app.isLocked(file)) continue;
			try {
				const content = await this.app.vault.cachedRead(file);
				const unfinished = extractUnfinishedTasks(content);
				if (unfinished.length > 0) {
					return { fromIso: d, count: unfinished.length, content };
				}
			} catch {
				continue;
			}
		}
		return null;
	}

	/** Synchronous count of unfinished tasks on the nearest earlier indexed daily note (for badges). */
	previousUnfinishedInfo(beforeIso: string): { fromIso: string; count: number } | null {
		const earlier = [...this.dailyFiles.keys()].filter((d) => d < beforeIso).sort((a, b) => b.localeCompare(a));
		for (const d of earlier) {
			const file = this.dailyFiles.get(d);
			if (!file || this.app.isLocked(file)) continue;
			const data = this.dailyData.get(d);
			if (!data) continue;
			const open = data.tasks.filter((t) => t.status === 'open' || t.status === 'in-progress');
			if (open.length > 0) return { fromIso: d, count: open.length };
		}
		return null;
	}

	/** Append a new time block to `iso`'s daily note (creating it if needed). */
	async addTimeBlock(iso: string, opts: { start: string; end?: string; text: string; isTask?: boolean }): Promise<TFile | null> {
		const cleanText = opts.text.trim();
		if (!cleanText) return null;
		const { file } = await this.getOrCreateDailyFile(iso);
		if (this.app.isLocked(file)) return null;
		const line = formatTimeBlockLine({ ...opts, text: cleanText });
		const heading = this.getSettings().scheduleHeading;
		await this.app.vault.process(file, (data) => insertUnderHeading(data, heading, [line]));
		await this.reindexFile(file);
		return file;
	}

	/** Append a new task to `iso`'s daily note (creating it if needed). */
	async addTask(iso: string, text: string): Promise<TFile | null> {
		const clean = text.trim();
		if (!clean) return null;
		const { file } = await this.getOrCreateDailyFile(iso);
		if (this.app.isLocked(file)) return null;
		const heading = this.getSettings().tasksHeading;
		await this.app.vault.process(file, (data) => insertUnderHeading(data, heading, [formatTaskLine(clean)]));
		await this.reindexFile(file);
		return file;
	}

	/** Append a quick note line under `notesHeading` (timestamped when configured). */
	async appendQuickNote(iso: string, text: string): Promise<TFile | null> {
		const clean = text.trim();
		if (!clean) return null;
		const { file } = await this.getOrCreateDailyFile(iso);
		if (this.app.isLocked(file)) return null;
		const s = this.getSettings();
		const line = s.timestampNotes ? `- ${nowTime()} ${clean}` : `- ${clean}`;
		await this.app.vault.process(file, (data) => insertUnderHeading(data, s.notesHeading, [line]));
		await this.reindexFile(file);
		return file;
	}

	/**
	 * A click on a task's box, in any unlocked note: the next state as notes have it (to do, done, under way,
	 * cancelled, and round again; any other state goes to done).
	 */
	async cycleTask(path: string, line: number, expectedRaw: string): Promise<boolean> {
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile) || this.app.isLocked(file)) return false;
		const today = isoDate();
		const stamp = this.getSettings().stampDoneDate;
		let changed = false;
		await this.app.vault.process(file, (content) => {
			const eol = content.includes('\r\n') ? '\r\n' : '\n';
			const lines = content.split(/\r?\n/);
			let idx = line;
			if (lines[idx] !== expectedRaw) {
				idx = lines.indexOf(expectedRaw);
			}
			if (idx < 0 || idx >= lines.length) return content;
			const ch = /^\s*(?:[-*+]|\d+[.)])\s+\[(.)\]/.exec(lines[idx]!)?.[1];
			if (ch === undefined) return content;
			const updated = setLineState(lines[idx]!, nextTaskState(ch), today, stamp);
			if (updated === lines[idx]) return content;
			lines[idx] = updated;
			changed = true;
			return lines.join(eol);
		});
		if (changed) await this.reindexFile(file);
		return changed;
	}

	/** The move being written, if any: the next waits for it, so it sees the notes as that one left them. */
	private moving: Promise<unknown> = Promise.resolve();

	private inTurn(move: () => Promise<boolean>): Promise<boolean> {
		const done = this.moving.then(move);
		this.moving = done.catch(() => {});
		return done;
	}

	/**
	 * Whether `raw` is still in `file`. A move to another note writes there first (so nothing is lost if it fails), and
	 * asks this before: a second press or click on a row not yet drawn again would otherwise leave a copy.
	 */
	private async holds(file: TFile, line: number, raw: string): Promise<boolean> {
		return findLine((await this.app.vault.read(file)).split(/\r?\n/), line, raw) >= 0;
	}

	/** Move a daily-note task to `targetIso` (adds it to target daily note, removes it from source daily note). */
	moveDailyTaskToDate(task: PlannerTask, targetIso: string): Promise<boolean> {
		return this.inTurn(() => this.writeTaskToDate(task, targetIso));
	}

	private async writeTaskToDate(task: PlannerTask, targetIso: string): Promise<boolean> {
		const sourceFile = this.app.vault.getAbstractFileByPath(task.path);
		if (!(sourceFile instanceof TFile) || this.app.isLocked(sourceFile)) return false;
		if (!(await this.holds(sourceFile, task.line, task.raw))) return false;
		const added = await this.addTask(targetIso, task.text);
		if (!added) return false;

		let removed = false;
		await this.app.vault.process(sourceFile, (content) => {
			const eol = content.includes('\r\n') ? '\r\n' : '\n';
			const lines = content.split(/\r?\n/);
			let idx = task.line;
			if (lines[idx] !== task.raw) idx = lines.indexOf(task.raw);
			if (idx < 0 || idx >= lines.length) return content;
			lines.splice(idx, 1);
			removed = true;
			return lines.join(eol);
		});
		if (removed) await this.reindexFile(sourceFile);
		return true;
	}

	/** Whether `item` can be moved by dragging: its note is there and not locked. */
	canMove(item: PlannerItem): boolean {
		const path = item.kind === 'block' ? item.block.path : item.task.path;
		const file = this.app.vault.getAbstractFileByPath(path);
		return file instanceof TFile && !this.app.isLocked(file);
	}

	/**
	 * Move a dragged item: to another day, onto the schedule at a time (keeping a block's length), off the schedule
	 * (null), or before another task. A day's own items move between daily notes, under the schedule heading when
	 * timed and the tasks heading when not; a task kept in another note has its date changed in place. Returns whether
	 * anything changed.
	 */
	moveItem(item: PlannerItem, to: PlannerDrop): Promise<boolean> {
		return this.inTurn(() => this.writeMove(item, to));
	}

	private async writeMove(item: PlannerItem, to: PlannerDrop): Promise<boolean> {
		if (!this.canMove(item)) return false;
		const s = this.getSettings();
		const path = item.kind === 'block' ? item.block.path : item.task.path;
		const line = item.kind === 'block' ? item.block.line : item.task.line;
		const raw = item.kind === 'block' ? item.block.raw : item.task.raw;
		const source = this.app.vault.getAbstractFileByPath(path) as TFile;

		// A task kept in another note: only its date moves.
		if (item.kind === 'task' && !item.task.fromDailyNote) {
			// The date that put it on that day (an overdue task, shown on today, by its due date).
			const t = item.task;
			const from = t.scheduled === item.date ? t.scheduled : t.due === item.date ? t.due : (t.due ?? t.scheduled);
			if (!from || to.date === item.date) return false;
			let changed = false;
			await this.app.vault.process(source, (content) => {
				const eol = content.includes('\r\n') ? '\r\n' : '\n';
				const lines = content.split(/\r?\n/);
				const i = findLine(lines, line, raw);
				if (i < 0) return content;
				const moved = moveLineDate(lines[i]!, from, to.date);
				if (moved === lines[i]) return content;
				lines[i] = moved;
				changed = true;
				return lines.join(eol);
			});
			if (changed) await this.reindexFile(source);
			return changed;
		}

		// The line as it will be: timed, untimed, or as it was.
		let next = raw;
		let timed = item.kind === 'block';
		if (typeof to.start === 'number') {
			const length = item.kind === 'block' ? item.block.endMin - item.block.startMin : s.defaultBlockMinutes;
			const start = Math.max(0, Math.min(24 * 60 - 15, to.start));
			next = setLineTime(raw, minutesToTime(start), minutesToTime(Math.min(24 * 60 - 1, start + Math.max(15, length))));
			timed = true;
		} else if (to.start === null && item.kind === 'block') {
			next = setLineTime(raw, null);
			timed = false;
		}
		const sameDay = to.date === item.date;
		if (sameDay && next === raw && !to.before && !to.after) return false;
		const heading = timed ? s.scheduleHeading : s.tasksHeading;

		if (!sameDay && !(await this.holds(source, line, raw))) return false;
		const { file: target } = sameDay ? { file: source } : await this.getOrCreateDailyFile(to.date);
		if (this.app.isLocked(target)) return false;
		const place = (content: string): string => {
			if (to.before && to.before.path === target.path) {
				const eol = content.includes('\r\n') ? '\r\n' : '\n';
				const lines = content.split(/\r?\n/);
				const at = findLine(lines, to.before.line, to.before.raw);
				if (at >= 0) { lines.splice(at, 0, next); return lines.join(eol); }
			}
			if (to.after && to.after.path === target.path) {
				const eol = content.includes('\r\n') ? '\r\n' : '\n';
				const lines = content.split(/\r?\n/);
				const at = findLine(lines, to.after.line, to.after.raw);
				if (at >= 0) { lines.splice(at + 1, 0, next); return lines.join(eol); }
			}
			return insertUnderHeading(content, heading, [next]);
		};
		let removed = false;
		const remove = (content: string): string => {
			const eol = content.includes('\r\n') ? '\r\n' : '\n';
			const lines = content.split(/\r?\n/);
			const i = findLine(lines, line, raw);
			if (i < 0) return content;
			lines.splice(i, 1);
			removed = true;
			return lines.join(eol);
		};
		if (target === source) {
			await this.app.vault.process(source, (content) => { const out = remove(content); return removed ? place(out) : content; });
			if (removed) await this.reindexFile(source);
			return removed;
		}
		await this.app.vault.process(target, place);
		await this.app.vault.process(source, remove);
		await this.reindexFile(target);
		await this.reindexFile(source);
		return true;
	}

	/** Give a time block new start and end times (minutes since midnight), as resizing it on the schedule does. */
	async retimeBlock(block: TimeBlock, startMin: number, endMin: number): Promise<boolean> {
		const file = this.app.vault.getAbstractFileByPath(block.path);
		if (!(file instanceof TFile) || this.app.isLocked(file)) return false;
		if (startMin === block.startMin && endMin === block.endMin) return false;
		let changed = false;
		await this.app.vault.process(file, (content) => {
			const eol = content.includes('\r\n') ? '\r\n' : '\n';
			const lines = content.split(/\r?\n/);
			const i = findLine(lines, block.line, block.raw);
			if (i < 0) return content;
			const next = setLineTime(lines[i]!, minutesToTime(startMin), minutesToTime(Math.min(24 * 60 - 1, endMin)));
			if (next === lines[i]) return content;
			lines[i] = next;
			changed = true;
			return lines.join(eol);
		});
		if (changed) await this.reindexFile(file);
		return changed;
	}

	/** Carry over unfinished tasks from the most recent earlier daily note into `targetIso`. */
	async carryOverFromPrevious(targetIso: string): Promise<{ added: number; fromIso: string | null }> {
		const prev = await this.findPreviousUnfinished(targetIso);
		if (!prev) return { added: 0, fromIso: null };

		const { file } = await this.getOrCreateDailyFile(targetIso);
		if (this.app.isLocked(file)) return { added: 0, fromIso: prev.fromIso };

		let added = 0;
		const heading = this.getSettings().tasksHeading;
		await this.app.vault.process(file, (content) => {
			const res = carryOverTasks(content, prev.content, heading);
			added = res.added;
			return res.content;
		});
		if (added > 0) await this.reindexFile(file);
		return { added, fromIso: prev.fromIso };
	}
}
