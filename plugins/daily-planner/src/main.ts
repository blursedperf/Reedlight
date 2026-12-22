import {
	Notice,
	type OpenWhere,
	Plugin,
	TAbstractFile,
	TFile,
	type WorkspaceLeaf,
	type WorkspaceTabs,
	debounce,
} from '@reedlight/api';
import { addDays, dateFromDailyNotePath, isoDate } from './dates';
import { QuickAddModal, type QuickAddOptions } from './modals';
import { DAILY_PLANK, createDailyPlankState, dailyPlank } from './plank';
import { DEFAULT_SETTINGS, DailyPlannerSettingTab, type DailyPlannerSettings } from './settings';
import { DailyPlannerStore } from './store';
import { DailyPlannerView, type PlannerViewState, VIEW_TYPE_DAILY_PLANNER } from './view';

export default class DailyPlannerPlugin extends Plugin {
	public settings: DailyPlannerSettings = { ...DEFAULT_SETTINGS };
	public store!: DailyPlannerStore;
	private plankState = createDailyPlankState();
	private pendingPaths = new Set<string>();

	override async onload(): Promise<void> {
		await this.loadSettings();
		this.store = new DailyPlannerStore(this.app, () => this.settings);

		// Register the Daily plank in the Jetty.
		this.registerJettyPlank(dailyPlank(this, this.plankState));

		// Register the Daily Planner workspace tab view.
		this.registerView(VIEW_TYPE_DAILY_PLANNER, (leaf) => new DailyPlannerView(leaf, this));

		// Ribbon icon to open the Daily Planner tab.
		this.addRibbonIcon('calendar-days', 'Open daily planner', () => {
			void this.activatePlannerView();
		});

		// Commands.
		this.addCommand({
			id: 'open-planner',
			name: 'Open daily planner',
			icon: 'calendar-days',
			callback: () => { void this.activatePlannerView(); },
		});

		this.addCommand({
			id: 'open-plank',
			name: 'Open Daily plank',
			icon: 'calendar-days',
			callback: () => { this.app.jetty.showPlank(`${this.manifest.id}:${DAILY_PLANK}`); },
		});

		this.addCommand({
			id: 'open-today',
			name: "Open today's daily note",
			icon: 'calendar',
			callback: () => { void this.openDailyNote(isoDate(), 'current'); },
		});

		this.addCommand({
			id: 'open-yesterday',
			name: "Open yesterday's daily note",
			icon: 'arrow-left',
			callback: () => { void this.openDailyNote(addDays(isoDate(), -1), 'current'); },
		});

		this.addCommand({
			id: 'open-tomorrow',
			name: "Open tomorrow's daily note",
			icon: 'arrow-right',
			callback: () => { void this.openDailyNote(addDays(isoDate(), 1), 'current'); },
		});

		this.addCommand({
			id: 'open-previous-daily',
			name: 'Open previous daily note',
			icon: 'chevron-left',
			callback: () => { void this.openAdjacentDaily(-1); },
		});

		this.addCommand({
			id: 'open-next-daily',
			name: 'Open next daily note',
			icon: 'chevron-right',
			callback: () => { void this.openAdjacentDaily(1); },
		});

		this.addCommand({
			id: 'quick-add',
			name: 'Add task or time block',
			icon: 'plus',
			callback: () => { this.openQuickAdd({ date: isoDate() }); },
		});

		this.addCommand({
			id: 'carry-over',
			name: 'Carry over unfinished tasks to today',
			icon: 'arrow-down',
			callback: async () => {
				const res = await this.carryOver(isoDate());
				if (res.added > 0) {
					new Notice(`Carried over ${res.added} ${res.added === 1 ? 'task' : 'tasks'} from ${res.fromIso}.`);
					this.refreshAll();
				} else {
					new Notice('No unfinished tasks to carry over.');
				}
			},
		});

		this.addSettingTab(new DailyPlannerSettingTab(this.app, this));

		// Initial vault index once the layout is ready, then what the settings open at the start.
		this.app.workspace.onLayoutReady(async () => {
			await this.store.rebuild();
			this.refreshAll();
			await this.openAtStart();
		});

		// Respect note locking / unlocking immediately.
		this.registerEvent(this.app.on('lock-change', () => {
			void this.store.rebuild().then(() => this.refreshAll());
		}));

		// Keep index in sync with Markdown edits.
		const queue = (path: string) => {
			this.pendingPaths.add(path);
			this.flushPending();
		};

		this.registerEvent(this.app.vault.on('create', (file) => {
			if (file instanceof TFile && file.extension === 'md') queue(file.path);
		}));
		this.registerEvent(this.app.vault.on('modify', (file) => {
			if (file instanceof TFile && file.extension === 'md') queue(file.path);
		}));
		this.registerEvent(this.app.vault.on('delete', (file) => {
			if (file instanceof TFile && file.extension === 'md') {
				this.pendingPaths.delete(file.path);
				this.store.removePath(file.path);
				this.refreshAll();
			}
		}));
		this.registerEvent(this.app.vault.on('rename', (file: TAbstractFile, oldPath: string) => {
			this.store.removePath(oldPath);
			if (file instanceof TFile && file.extension === 'md') {
				queue(file.path);
			} else {
				void this.store.rebuild().then(() => this.refreshAll());
			}
		}));
	}

	override onunload(): void {
		this.flushPending.cancel();
		this.debouncedRebuild.cancel();
	}

	/**
	 * Carry the nearest earlier day's unfinished tasks over to `iso`. Notes changed a moment ago are indexed first: their
	 * indexing waits for a pause in changes, which, while notes keep changing (iCloud bringing several), may not have come.
	 */
	public async carryOver(iso: string): Promise<{ added: number; fromIso: string | null }> {
		await this.flushPending.run();
		return this.store.carryOverFromPrevious(iso);
	}

	private flushPending = debounce(async () => {
		const paths = [...this.pendingPaths];
		this.pendingPaths.clear();
		for (const path of paths) {
			const f = this.app.vault.getAbstractFileByPath(path);
			if (f instanceof TFile) await this.store.reindexFile(f);
			else this.store.removePath(path);
		}
		this.refreshAll();
	}, 400, true);

	private debouncedRebuild = debounce(async () => {
		await this.store.rebuild();
		this.refreshAll();
	}, 400, true);

	public refreshAll(): void {
		this.app.jetty.refreshPlank(`${this.manifest.id}:${DAILY_PLANK}`);
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_DAILY_PLANNER)) {
			if (leaf.view instanceof DailyPlannerView) {
				leaf.view.refresh();
			}
		}
	}

	/** Open or reveal the Daily Planner workspace tab, optionally jumping to a specific date or view mode. */
	public async activatePlannerView(state: PlannerViewState = {}): Promise<DailyPlannerView | null> {
		const { workspace } = this.app;
		const leaves = workspace.getLeavesOfType(VIEW_TYPE_DAILY_PLANNER);
		let leaf: WorkspaceLeaf;

		if (leaves.length > 0) {
			leaf = leaves[0];
		} else {
			leaf = workspace.getLeaf('tab');
			await leaf.setViewState({
				type: VIEW_TYPE_DAILY_PLANNER,
				active: true,
				state: { date: state.date ?? isoDate(), mode: state.mode ?? 'day' },
			});
		}

		workspace.setActiveLeaf(leaf, { focus: true });
		await workspace.revealLeaf(leaf);

		const view = leaf.view instanceof DailyPlannerView ? leaf.view : null;
		if (view) {
			if (state.date) view.setDate(state.date, false);
			if (state.mode) view.setMode(state.mode, false);
			view.refresh();
		}
		return view;
	}

	/**
	 * What *Open when the trove opens* asks for: the planner's tab, today's note, or both (the note last, so it has
	 * the keyboard). Each is the tab already showing it when there is one; else the note takes an empty tab, or a new
	 * one beside what was open.
	 */
	public async openAtStart(): Promise<void> {
		const what = this.settings.openAtStart;
		if (what === 'planner' || what === 'both') await this.activatePlannerView();
		if (what !== 'note' && what !== 'both') return;
		const { workspace } = this.app;
		const { file, created } = await this.store.getOrCreateDailyFile(isoDate());
		if (created) this.refreshAll();
		const showing = workspace.getLeavesOfType('markdown').find((l) => (l.view as { file?: TFile | null }).file === file);
		const active = workspace.getLeaf(false);
		const leaf = showing ?? (active.view.getViewType() === 'empty' ? active : workspace.getLeaf('tab'));
		if (!showing) await leaf.openFile(file);
		workspace.setActiveLeaf(leaf, { focus: true });
	}

	/** Open (creating from template if needed) the daily note for `iso`. */
	public async openDailyNote(iso: string, where: OpenWhere | 'insert' | 'tab' = 'current'): Promise<TFile> {
		const { file, created } = await this.store.getOrCreateDailyFile(iso);
		if (created) this.refreshAll();
		const leaf = this.leafFor(where);
		await leaf.openFile(file);
		this.app.workspace.setActiveLeaf(leaf, { focus: true });
		return file;
	}

	/** The looseleaf pane the planner opens notes in, beside it (see `notesLeaf`). */
	private notesPane: WorkspaceTabs | null = null;

	/**
	 * Open any note at a 0-based line number, with the cursor at the end of its text. `'notes'` (the planner's own
	 * clicks) opens it in the planner's looseleaf pane: the first time a new pane to the right, then a tab in it.
	 */
	public async openFileAtLine(path: string, line: number, where: OpenWhere | 'insert' | 'tab' | 'notes' = 'current'): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) return;
		const leaf = where === 'notes' ? this.notesLeaf(file) : this.leafFor(where);
		// At the end of the line's text, ready to add to it (a column past the end is the end), as Tasks does.
		await leaf.openFile(file, { eState: { line, ch: Number.MAX_SAFE_INTEGER } });
		this.app.workspace.setActiveLeaf(leaf, { focus: true });
	}

	/**
	 * Where the planner opens `file`: its tab in the planner's looseleaf pane if it is open there already (two tasks in
	 * one daily note share a tab), else a new tab at the end of that pane. With no such pane (never made, or closed),
	 * a new pane to the right, made looseleaf.
	 */
	private notesLeaf(file: TFile): WorkspaceLeaf {
		const { workspace } = this.app;
		const pane = this.notesPane;
		if (pane && pane.children.length && workspace.rootTabs().includes(pane)) {
			const open = pane.children.find((l) => (l.view as { file?: TFile | null } | undefined)?.file?.path === file.path);
			return open ?? workspace.createLeafInTabs(pane, pane.children.length);
		}
		const leaf = workspace.getLeaf('split', 'vertical');
		this.notesPane = leaf.parent;
		this.notesPane?.setStacked(true);
		return leaf;
	}

	private leafFor(where: OpenWhere | 'insert' | 'tab'): WorkspaceLeaf {
		const { workspace } = this.app;
		if (where === 'tab') return workspace.getLeaf('tab');
		if (where === 'right') return workspace.getLeaf('split', 'vertical');
		if (where === 'below') return workspace.getLeaf('split', 'horizontal');
		return workspace.getLeaf(false);
	}

	private async openAdjacentDaily(direction: -1 | 1): Promise<void> {
		const activeFile = this.app.workspace.getActiveFile();
		const activeIso = activeFile
			? dateFromDailyNotePath(activeFile.path, this.settings.folder, this.settings.dateFormat)
			: null;
		const anchor = activeIso ?? isoDate();
		const target = this.store.adjacentDailyDate(anchor, direction);
		if (!target) {
			new Notice(direction < 0 ? 'No earlier daily note.' : 'No later daily note.');
			return;
		}
		await this.openDailyNote(target, 'current');
	}

	public openQuickAdd(opts: QuickAddOptions = {}): void {
		new QuickAddModal(this.app, this, opts).open();
	}

	private async loadSettings(): Promise<void> {
		const raw = (await this.loadData()) as Partial<DailyPlannerSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, raw);
	}

	public async saveSettings(reindex: boolean): Promise<void> {
		await this.saveData(this.settings);
		if (reindex) this.debouncedRebuild();
		else this.refreshAll();
	}
}
