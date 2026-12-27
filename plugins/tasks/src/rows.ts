/**
 * The trove's tasks as rows of a database view (the Tasks tab): their properties, what each can be changed to, and the
 * changes, written to the task's own line in its note.
 */
import { type DataRow, type DataViewSource, type PropertyType, type UndoChange, createTaskBox, nextTaskState } from "@reedlight/api";
import type TasksPlugin from "./main";
import { addDays, daysBetween, dueLabel, isoDate, urgency, whenBucket } from "./arrange";
import { matchIds, type Known } from "./row-ids";
import { PRIORITY_NAMES, type Priority, type Task } from "./task";
import { plainText } from "./plank";

/** Each state's name, and the character between the brackets. */
const STATES: [name: string, mark: string, status: Task["status"]][] = [
	["To do", " ", "open"], ["Under way", "/", "in-progress"], ["Done", "x", "done"], ["Cancelled", "-", "cancelled"],
];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const PRIORITIES = ([5, 4, 3, 2, 1, 0] as Priority[]).map((p) => cap(PRIORITY_NAMES[p]));
const WHEN: Record<string, string> = { overdue: "Overdue", today: "Today", tomorrow: "Tomorrow", week: "Next 7 days", later: "Later", none: "No date", done: "Finished" };

/** How long a finished task stays on the board, in days. */
export const RECENT_DAYS = 14;

const PROPERTIES: [key: string, type: PropertyType][] = [
	["Status", "text"], ["When", "text"], ["Due", "date"], ["Time", "text"], ["Priority", "text"], ["Tags", "list"], ["Note", "text"],
	["Done on", "date"], ["Open or recent", "checkbox"], ["Urgency", "number"],
];

/** The tab's views until they are changed: open tasks in a list by when they are due, and a board by state. */
export const DEFAULT_LAYOUT = `properties:
  file.name:
    displayName: Task
views:
  - type: table
    name: List
    filters:
      and:
        - note["Status"] != "Done"
        - note["Status"] != "Cancelled"
    order: [file.name, note.Due, note.Time, note.Priority, note.Tags, note.Note]
    groupBy: { property: note.When, direction: ASC }
    sort:
      - { property: note.Urgency, direction: DESC }
      - { property: note.Due, direction: ASC }
  - type: kanban
    name: Board
    filters:
      and:
        - note["Open or recent"] == true
    order: [file.name, note.Due, note.Time, note.Priority, note.Tags, note.Note]
    groupBy: { property: note.Status, direction: ASC }
    sort:
      - { property: note.Urgency, direction: DESC }
      - { property: note.Done on, direction: DESC }
      - { property: note.Due, direction: ASC }
`;

/** Open, or finished (with a date) in the last RECENT_DAYS days. */
export function isCurrent(t: Task, today: string): boolean {
	if (t.status === "open" || t.status === "in-progress") return true;
	return !!t.doneDate && daysBetween(t.doneDate, today) <= RECENT_DAYS;
}

/** What a view sees of a task. */
export function taskProps(t: Task, today: string, minutes: number): Record<string, unknown> {
	return {
		Status: STATES.find(([, , s]) => s === t.status)![0],
		When: WHEN[whenBucket(t, today)],
		Due: t.due ?? null,
		Time: t.time ?? null,
		Priority: cap(PRIORITY_NAMES[t.priority]),
		Tags: t.tags,
		Note: t.path.split("/").pop()!.replace(/\.md$/i, ""),
		"Done on": t.doneDate ?? null,
		"Open or recent": isCurrent(t, today),
		Urgency: urgency(t, today, minutes),
	};
}

export class TaskRows implements DataViewSource {
	readonly noun = { one: "task", many: "tasks" };
	readonly fileProperties = ["file.name", "file.folder"];
	private known: Known[] = [];
	private tasks = new Map<string, Task>();
	private nextId = 1;
	private listeners = new Set<() => void>();
	/** The change being written: the next waits for it, so it starts from the line as that left it. */
	private last: Promise<unknown> = Promise.resolve();

	constructor(private plugin: TasksPlugin) {}

	/** The tasks as they are now, each keeping the id it had. */
	private sync(): void {
		const all = this.plugin.index.all();
		const ids = matchIds(this.known, all, () => `task-${this.nextId++}`);
		this.known = all.map((t, i) => ({ id: ids[i], path: t.path, line: t.line, raw: t.raw }));
		this.tasks = new Map(all.map((t, i) => [ids[i], t]));
	}

	rows(): DataRow[] {
		this.sync();
		const now = new Date();
		const today = isoDate(now);
		const minutes = now.getHours() * 60 + now.getMinutes();
		return [...this.tasks].map(([id, t]) => {
			const props = taskProps(t, today, minutes);
			const stat = this.plugin.app.vault.getFileByPath(t.path)?.stat;
			return {
				id,
				path: t.path,
				name: plainText(t.text) || "(empty task)",
				folder: t.path.includes("/") ? t.path.slice(0, t.path.lastIndexOf("/")) : "",
				ext: "md",
				mtime: stat?.mtime ?? 0,
				ctime: stat?.ctime ?? 0,
				size: stat?.size ?? 0,
				tags: t.tags,
				links: [],
				props,
				cls: t.status === "done" || t.status === "cancelled" ? "is-closed" : props.When === WHEN.overdue ? "is-overdue" : undefined,
			};
		});
	}

	properties(): { key: string; type: PropertyType; count: number }[] {
		return PROPERTIES.map(([key, type]) => ({ key, type, count: this.tasks.size }));
	}

	kind(key: string): PropertyType | null { return PROPERTIES.find(([k]) => k === key)?.[1] ?? null; }

	values(key: string): readonly string[] | null {
		return key === "Status" ? STATES.map(([name]) => name) : key === "Priority" ? PRIORITIES : key === "When" ? Object.values(WHEN) : null;
	}

	usual(key: string): unknown { return key === "Priority" ? "Normal" : undefined; }

	/** A due date near today in the plank's words: "Yesterday", "Tomorrow", "Friday". */
	dateLabel(key: string, date: string): string | null {
		const label = key === "Due" ? dueLabel(date, isoDate(new Date())) : date;
		return label === date ? null : label;
	}

	editable(key: string): boolean { return key === "Status" || key === "Due" || key === "Priority"; }

	movable(key: string): boolean { return key === "When" || this.editable(key); }

	/** Only a column that says which day can be moved to: not "Overdue" or "Later". */
	accepts(key: string, value: unknown): boolean {
		return key === "When" ? value === WHEN.today || value === WHEN.tomorrow || value === WHEN.none : true;
	}

	current(id: string, key: string): unknown {
		const t = this.tasks.get(id);
		return t ? taskProps(t, isoDate(new Date()), 0)[key] ?? null : null;
	}

	write(id: string, key: string, value: unknown): Promise<UndoChange> {
		return this.change(id, (t) => {
			const today = isoDate(new Date());
			switch (key) {
				case "Status": {
					const mark = STATES.find(([name]) => name === value)?.[1];
					return mark === undefined ? null : this.plugin.setState(t, mark);
				}
				case "Priority": {
					const p = PRIORITIES.indexOf(String(value ?? "Normal"));
					return p === -1 ? null : this.plugin.setPriority(t, (5 - p) as Priority);
				}
				case "Due": return this.setDue(t, value ? String(value).slice(0, 10) : null);
				case "When":
					if (!this.accepts(key, value ?? WHEN.none)) return null;
					return this.setDue(t, value === WHEN.today ? today : value === WHEN.tomorrow ? addDays(today, 1) : null);
				default: return null;
			}
		});
	}

	private setDue(t: Task, date: string | null): Promise<UndoChange> {
		return this.plugin.setDue(t, date, date ? t.time ?? null : null);
	}

	/** The box, clicked: on to the next state, as a click on it in the note does. */
	toggle(id: string): Promise<UndoChange> {
		return this.change(id, (t) => this.plugin.setState(t, nextTaskState(t.mark)));
	}

	/** Change a task once any change before is written, and draw the views again. */
	private change(id: string, make: (t: Task) => Promise<UndoChange> | null): Promise<UndoChange> {
		const run = this.last.then(async (): Promise<UndoChange> => {
			this.sync();
			const t = this.tasks.get(id);
			const undo = t ? await make(t) : null;
			this.changed();
			if (!undo) return null;
			return () => {
				const back = this.last.then(undo).then(() => this.changed());
				this.last = back.catch(() => undefined);
				return back;
			};
		});
		this.last = run.catch(() => undefined);
		return run;
	}

	async open(id: string, newTab: boolean): Promise<void> {
		const t = this.tasks.get(id);
		if (t) await this.plugin.openTask(t, newTab ? "tab" : false);
	}

	add(): void { this.plugin.openAddTask(); }

	box(row: DataRow): HTMLElement { return createTaskBox(this.tasks.get(row.id!)?.mark ?? " ", "tasks-tab-box task-list-item-checkbox"); }

	onChange(changed: () => void): () => void {
		this.listeners.add(changed);
		return () => this.listeners.delete(changed);
	}

	/** Say that the tasks changed (or the day did). */
	changed(): void { for (const fn of [...this.listeners]) fn(); }
}
