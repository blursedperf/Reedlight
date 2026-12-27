/** The Tasks tab: every task in the trove as a list or a board, drawn by the Database plugin from the tasks (rows.ts). */
import { type DataView, ItemView, type ViewStateResult, type WorkspaceLeaf, createDataView } from "@reedlight/api";
import type TasksPlugin from "./main";
import { DEFAULT_LAYOUT } from "./rows";

export const TASKS_VIEW = "tasks-view";

export class TasksView extends ItemView {
	private data: DataView | null = null;
	/** The view shown, by name. */
	private shown: string | undefined;

	constructor(leaf: WorkspaceLeaf, private plugin: TasksPlugin) { super(leaf); }

	getViewType(): string { return TASKS_VIEW; }
	getDisplayText(): string { return "Tasks"; }
	override getIcon(): string { return "list-checks"; }

	override getState(): Record<string, unknown> { return this.shown ? { view: this.shown } : {}; }

	override async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const view = (state as { view?: unknown } | null)?.view;
		if (typeof view === "string" && view !== this.shown) { this.shown = view; if (this.data) this.draw(); }
		await super.setState(state, result);
	}

	override async onOpen(): Promise<void> {
		this.registerEvent(this.app.workspace.on("data-views-change", () => this.draw()));
		this.draw();
	}

	override focus(): void {
		if (this.data) this.data.focus();
		else this.contentEl.querySelector<HTMLElement>("button")?.focus();
	}

	/** Draw it afresh (its layout was reset, or the Database plugin was turned on or off). */
	draw(): void {
		if (this.data) this.removeChild(this.data);
		this.data = null;
		this.contentEl.empty();
		const toolbar = this.addToolbar("Tasks").el;
		toolbar.empty();
		toolbar.addClass("tasks-toolbar");
		const { plugin } = this;
		this.data = createDataView(this.contentEl, {
			name: "Tasks",
			rows: plugin.rows,
			read: async () => plugin.settings.tabLayout || DEFAULT_LAYOUT,
			write: async (yaml) => { plugin.settings.tabLayout = yaml; plugin.redrawTabs(this); await plugin.saveSettings(); },
			toolbar,
			viewName: this.shown,
			onViewChange: (name) => { this.shown = name; this.app.workspace.requestSaveLayout(); },
		});
		if (this.data) { this.contentEl.addClass("tasks-tab"); this.addChild(this.data); return; }
		// On, but not loaded yet: it says so itself in a moment (data-views-change).
		if (this.app.plugins.enabledPlugins.has("database")) return;
		const box = this.contentEl.createDiv({ cls: "empty-state-container tasks-tab-off" });
		box.createDiv({ cls: "empty-state-text", text: "The Tasks tab is drawn by the Database plugin, which is turned off." });
		const on = box.createEl("button", { cls: "mod-cta", text: "Turn on Database", attr: { type: "button" } });
		on.addEventListener("click", () => void this.app.plugins.enablePluginAndSave("database").then(() => this.focus()));
	}
}
