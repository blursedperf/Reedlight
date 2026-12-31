import { type Editor, Menu, Notice, Plugin, TFile, type UndoChange, debounce, normalizePath, setIcon } from "@ragstone/api";
import { TaskIndex } from "./index";
import { type PlankState, tasksPlank } from "./plank";
import { DEFAULT_SETTINGS, TasksSettingTab, TasksSettings } from "./settings";
import { AddTaskModal, DueDateModal, NewTask, PriorityModal } from "./modals";
import { TaskPropertySuggest, inCodeOrFrontmatter, rewriteTaskLine, taskOnLine } from "./suggest";
import { Priority, Task, buildTaskLine, setDueLine, setPriorityLine, setStateLine, toggleTaskLine } from "./task";
import { addDays, isoDate, whenBucket } from "./arrange";
import { TaskRows } from "./rows";
import { TASKS_VIEW, TasksView } from "./view";

export default class TasksPlugin extends Plugin {
	settings: TasksSettings = { ...DEFAULT_SETTINGS };
	index!: TaskIndex;
	/** The tasks as the Tasks tab's rows. */
	rows!: TaskRows;
	private statusEl: HTMLElement | null = null;
	/** What the Tasks plank shows (kept while Ragstone runs; it starts from the settings' defaults). */
	plankState!: PlankState;

	requestRebuild = debounce(() => void this.index.rebuild(), 600, true);

	async onload(): Promise<void> {
		await this.loadSettings();

		this.index = this.addChild(new TaskIndex(this.app, () => this.excludedFolders()));
		this.plankState = { status: "open", sort: this.settings.defaultSort, group: this.settings.defaultGroup, expanded: new Set() };
		this.registerJettyPlank(tasksPlank(this, this.plankState));
		// The plank follows the trove's tasks while it is shown.
		this.register(this.index.onChange(() => this.app.jetty.refreshPlank(`${this.manifest.id}:tasks`)));

		// The Tasks tab: the same tasks as a list or a board.
		this.rows = new TaskRows(this);
		this.registerView(TASKS_VIEW, (leaf) => new TasksView(leaf, this));
		this.register(this.index.onChange(() => this.rows.changed()));
		this.addCommand({
			id: "open-tab", name: "Open tasks in a tab", icon: "list-checks", hotkeys: [{ modifiers: ["Mod", "Alt"], key: "k" }],
			callback: () => void this.openTab(),
		});

		this.addRibbonIcon("list-checks", "Show tasks", (evt) => this.openRibbonMenu(evt));
		this.addCommand({ id: "open", name: "Show tasks", icon: "list-checks", callback: () => void this.activateView() });
		this.addCommand({ id: "add-task", name: "Add task", callback: () => this.openAddTask() });
		this.addCommand({ id: "rebuild", name: "Rescan tasks", callback: () => void this.index.rebuild() });

		this.registerEditorSuggest(new TaskPropertySuggest(this));
		this.addCommand({
			id: "set-due-at-cursor",
			name: "Set task due date",
			icon: "calendar-clock",
			editorCheckCallback: (checking, editor) => this.withCursorTask(editor, checking, (line) => this.pickDue(editor, line)),
		});
		this.addCommand({
			id: "set-priority-at-cursor",
			name: "Set task priority",
			icon: "flag",
			editorCheckCallback: (checking, editor) => this.withCursorTask(editor, checking, (line) => this.pickPriority(editor, line)),
		});
		this.addCommand({
			id: "clear-due-at-cursor",
			name: "Clear task due date",
			icon: "calendar-x",
			editorCheckCallback: (checking, editor) =>
				this.withCursorTask(editor, checking, (line) => this.setLineDue(editor, line, null), (t) => !!t.due),
		});
		this.registerEvent(
			this.app.workspace.on("editor-menu", (menu, editor, info) => {
				if (!this.settings.editorMenu) return;
				const line = editor.getCursor().line;
				const task = taskOnLine(editor, line);
				if (!task || inCodeOrFrontmatter(this.app, info.file, line)) return;
				const today = isoDate(new Date());
				const item = (title: string, icon: string, run: () => void) =>
					menu.addItem((i) => i.setTitle(title).setIcon(icon).setSection("tasks").onClick(run));
				item("Task due today", "calendar-check", () => this.setLineDue(editor, line, today));
				item("Task due tomorrow", "calendar-plus", () => this.setLineDue(editor, line, addDays(today, 1)));
				item("Set task due date…", "calendar-clock", () => this.pickDue(editor, line));
				if (task.due) item("Clear task due date", "calendar-x", () => this.setLineDue(editor, line, null));
				item("Set task priority…", "flag", () => this.pickPriority(editor, line));
			})
		);

		this.addSettingTab(new TasksSettingTab(this.app, this));

		this.register(this.index.onChange(() => this.refreshStatusBar()));
		this.refreshStatusBar();
		// The status bar counts depend on the date: refresh when it rolls over.
		let lastDay = isoDate(new Date());
		this.registerInterval(
			window.setInterval(() => {
				const day = isoDate(new Date());
				if (day !== lastDay) {
					lastDay = day;
					this.refreshStatusBar();
					this.rows.changed();
				}
			}, 60_000)
		);
	}

	onunload(): void {
		this.requestRebuild.cancel();
	}

	async loadSettings(): Promise<void> {
		const data: unknown = await this.loadData();
		const saved = data !== null && typeof data === "object" ? (data as Partial<TasksSettings>) : {};
		this.settings = { ...DEFAULT_SETTINGS, ...saved };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	excludedFolders(): string[] {
		return this.settings.excludedFolders.split("\n").map((f) => f.trim()).filter(Boolean);
	}

	/* ---------- view ---------- */

	/** Open the Jetty on the Tasks plank. */
	async activateView(): Promise<void> {
		this.app.jetty.showPlank(`${this.manifest.id}:tasks`);
	}

	/** Show the Tasks tab: the one already open, else a new one. */
	async openTab(): Promise<void> {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(TASKS_VIEW)[0];
		if (!leaf) {
			leaf = workspace.getLeaf("tab");
			await leaf.setViewState({ type: TASKS_VIEW, active: true });
		}
		workspace.setActiveLeaf(leaf, { focus: true });
		await workspace.revealLeaf(leaf);
	}

	/** Draw the Tasks tabs again (their layout changed), but for the one that changed it. */
	redrawTabs(but?: TasksView): void {
		for (const { view } of this.app.workspace.getLeavesOfType(TASKS_VIEW)) if (view instanceof TasksView && view !== but) view.draw();
	}

	refreshStatusBar(): void {
		if (!this.settings.showStatusBar) {
			this.statusEl?.remove();
			this.statusEl = null;
			return;
		}
		if (!this.statusEl) {
			this.statusEl = this.addStatusBarItem();
			this.statusEl.addClass("tasks-status", "mod-clickable");
			this.statusEl.setAttr("role", "button");
			this.statusEl.setAttr("tabindex", "0");
			this.statusEl.setAttr("aria-label", "Show tasks");
			this.registerDomEvent(this.statusEl, "click", () => void this.activateView());
			this.registerDomEvent(this.statusEl, "keydown", (e) => {
				if (e.key === "Enter" || e.key === " ") {
					e.preventDefault();
					void this.activateView();
				}
			});
		}
		const { overdue, dueToday } = this.dueCounts();
		this.statusEl.empty();
		this.statusEl.toggleClass("has-overdue", overdue > 0);
		// An icon, as the flashcards' count beside it has, so the two counts read as tasks and cards.
		setIcon(this.statusEl.createSpan({ cls: "status-bar-item-icon" }), "list-checks");
		this.statusEl.createSpan({
			text: overdue || dueToday ? [overdue ? `${overdue} overdue` : "", dueToday ? `${dueToday} due today` : ""].filter(Boolean).join(" · ") : "No tasks due",
		});
	}

	/** Open tasks that are overdue or due today. */
	dueCounts(): { overdue: number; dueToday: number } {
		const today = isoDate(new Date());
		let overdue = 0;
		let dueToday = 0;
		for (const t of this.index.all()) {
			if (t.status !== "open" && t.status !== "in-progress") continue;
			const b = whenBucket(t, today);
			if (b === "overdue") overdue++;
			else if (b === "today") dueToday++;
		}
		return { overdue, dueToday };
	}

	/** The ribbon button: today's counts at a glance, then the jetty's actions. */
	private openRibbonMenu(evt: MouseEvent): void {
		const { overdue, dueToday } = this.dueCounts();
		const summary = [overdue ? `${overdue} overdue` : "", dueToday ? `${dueToday} due today` : ""].filter(Boolean).join(" · ") || "No tasks due today";
		const menu = new Menu();
		menu.addItem((i) => i.setTitle(summary).setIcon(overdue ? "alert-circle" : "calendar-check").setSection("summary").setDisabled(true));
		menu.addItem((i) => i.setTitle("Show tasks").setIcon("list-checks").setSection("actions").onClick(() => void this.activateView()));
		menu.addItem((i) => i.setTitle("Open tasks in a tab").setIcon("square-kanban").setSection("actions").onClick(() => void this.openTab()));
		menu.addItem((i) => i.setTitle("Add task…").setIcon("plus").setSection("actions").onClick(() => this.openAddTask()));
		menu.addItem((i) => i.setTitle("Rescan tasks").setIcon("refresh-cw").setSection("actions").onClick(() => void this.index.rebuild()));
		menu.showAtMouseEvent(evt);
	}

	/* ---------- editing ---------- */

	/**
	 * Rewrite a task's line in its note. The line must still be exactly what the jetty showed; if it
	 * moved, it is found by its text, and if it changed the edit is skipped instead of guessed.
	 * Gives what puts the line back, or null when nothing was changed.
	 */
	private async editTask(task: Task, transform: (line: string) => string): Promise<UndoChange> {
		const file = this.app.vault.getFileByPath(task.path);
		if (!file) {
			new Notice("Tasks: the note for this task no longer exists.");
			return null;
		}
		const next = transform(task.raw);
		let written: string | null = null;
		let at = -1;
		await this.app.vault.process(file, (data) => {
			const lines = data.split("\n");
			const eol = (i: number) => (lines[i].endsWith("\r") ? "\r" : "");
			const same = (i: number) => lines[i]?.replace(/\r$/, "") === task.raw;
			at = same(task.line) ? task.line : -1;
			if (at < 0) {
				const matches = lines.map((_, i) => i).filter(same);
				if (matches.length === 1) at = matches[0];
			}
			if (at < 0) return data;
			lines[at] = next + eol(at);
			written = lines.join("\n");
			return written;
		});
		if (written === null) {
			new Notice("Tasks: this task changed in its note. The list has been refreshed; try again.");
			return null;
		}
		this.index.written(file.path, written);
		if (next === task.raw) return null;
		return () => this.editTask({ ...task, path: file.path, line: at, raw: next }, () => task.raw);
	}

	toggleTask(task: Task): Promise<UndoChange> {
		const { stampDoneDate, metadataFormat } = this.settings;
		return this.editTask(task, (line) => toggleTaskLine(line, isoDate(new Date()), stampDoneDate, metadataFormat));
	}

	/** Set the character between the task's brackets. */
	setState(task: Task, mark: string): Promise<UndoChange> {
		const { stampDoneDate, metadataFormat } = this.settings;
		return this.editTask(task, (line) => setStateLine(line, mark, isoDate(new Date()), stampDoneDate, metadataFormat));
	}

	setDue(task: Task, due: string | null, time: string | null): Promise<UndoChange> {
		return this.editTask(task, (line) => setDueLine(line, due, time, this.settings.metadataFormat));
	}

	setPriority(task: Task, priority: Priority): Promise<UndoChange> {
		return this.editTask(task, (line) => setPriorityLine(line, priority, this.settings.metadataFormat));
	}

	async openTask(task: Task, where: false | "tab" | "split"): Promise<void> {
		const file = this.app.vault.getFileByPath(task.path);
		if (!(file instanceof TFile)) return;
		const leaf = this.app.workspace.getLeaf(where);
		// The caret at the end of the task's line, ready to add to it, and the line picked out.
		await leaf.openFile(file, { eState: { line: task.line, ch: task.raw.length, mark: true } });
	}

	/* ---------- editing in the note ---------- */

	/** Run an action for the task under the cursor; commands are only offered on task lines. */
	private withCursorTask(editor: Editor, checking: boolean, run: (line: number) => void, when: (t: Task) => boolean = () => true): boolean {
		const line = editor.getCursor().line;
		const task = taskOnLine(editor, line);
		if (!task || !when(task)) return false;
		if (!checking) run(line);
		return true;
	}

	private setLineDue(editor: Editor, line: number, date: string | null, time: string | null = null): void {
		rewriteTaskLine(editor, line, (raw) => setDueLine(raw, date, time, this.settings.metadataFormat));
	}

	private pickDue(editor: Editor, line: number): void {
		const task = taskOnLine(editor, line);
		new DueDateModal(this.app, task ?? {}, (date, time) => this.setLineDue(editor, line, date, time)).open();
	}

	private pickPriority(editor: Editor, line: number): void {
		const task = taskOnLine(editor, line);
		new PriorityModal(this.app, task?.priority ?? 2, (p) =>
			rewriteTaskLine(editor, line, (raw) => setPriorityLine(raw, p, this.settings.metadataFormat))
		).open();
	}

	/* ---------- adding ---------- */

	openAddTask(): void {
		const path = this.inboxPath();
		const active = this.app.workspace.getActiveFile();
		const activePath = active && active.extension === "md" && !this.app.isLocked?.(active) ? active.path : null;
		new AddTaskModal(this.app, path, (t) => void this.addTask(t), activePath).open();
	}

	private inboxPath(): string {
		const raw = this.settings.inboxPath.trim() || DEFAULT_SETTINGS.inboxPath;
		return normalizePath(/\.md$/i.test(raw) ? raw : `${raw}.md`);
	}

	async addTask(t: NewTask): Promise<void> {
		const line = buildTaskLine(t.text, { due: t.due, time: t.time, priority: t.priority }, this.settings.metadataFormat);
		const path = t.targetPath || this.inboxPath();
		let file = this.app.vault.getFileByPath(path);
		if (!file) {
			const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
			if (folder && !this.app.vault.getFolderByPath(folder)) await this.app.vault.createFolder(folder);
			file = await this.app.vault.create(path, `${line}\n`);
		} else {
			await this.app.vault.process(file, (data) => `${data.replace(/\s*$/, "")}${data.trim() ? "\n" : ""}${line}\n`);
		}
		new Notice(`Task added to ${file.basename}`);
	}
}
