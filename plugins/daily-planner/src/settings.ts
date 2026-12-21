import { App, PluginSettingTab, Setting } from '@reedlight/api';
import { dailyNotePath, isoDate, type WeekStart } from './dates';
import type DailyPlannerPlugin from './main';

/** What opens when the trove opens: nothing more than was open, today's note, the planner, or both. */
export type OpenAtStart = 'none' | 'note' | 'planner' | 'both';

export interface DailyPlannerSettings {
	openAtStart: OpenAtStart;
	folder: string;
	dateFormat: string;
	templatePath: string;
	scheduleHeading: string;
	tasksHeading: string;
	notesHeading: string;
	weekStart: WeekStart;
	timelineStartHour: number;
	timelineEndHour: number;
	defaultBlockMinutes: number;
	showTroveTasks: boolean;
	stampDoneDate: boolean;
	timestampNotes: boolean;
}

export const DEFAULT_SETTINGS: DailyPlannerSettings = {
	openAtStart: 'none',
	folder: 'Daily',
	dateFormat: 'YYYY-MM-DD',
	templatePath: '',
	scheduleHeading: '## Schedule',
	tasksHeading: '## Tasks',
	notesHeading: '## Notes',
	weekStart: 'monday',
	timelineStartHour: 6,
	timelineEndHour: 22,
	defaultBlockMinutes: 60,
	showTroveTasks: true,
	stampDoneDate: false,
	timestampNotes: true,
};

export class DailyPlannerSettingTab extends PluginSettingTab {
	private plugin: DailyPlannerPlugin;

	constructor(app: App, plugin: DailyPlannerPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		const s = this.plugin.settings;
		const previewText = () => `Today's note path: ${dailyNotePath(isoDate(), s.folder, s.dateFormat)}`;
		let pathPreviewEl: HTMLElement | null = null;
		const updatePreview = () => {
			if (pathPreviewEl) pathPreviewEl.setText(previewText());
		};

		new Setting(containerEl).setName('Daily notes').setHeading();

		new Setting(containerEl)
			.setName('Open when the trove opens')
			.setDesc("Today's daily note, the planner, or both, beside the tabs that were open. With both, the note has the keyboard.")
			.addDropdown((d) =>
				d
					.addOption('none', 'Only what was open')
					.addOption('note', "Today's daily note")
					.addOption('planner', 'The planner')
					.addOption('both', "Today's daily note and the planner")
					.setValue(s.openAtStart)
					.onChange(async (value) => {
						s.openAtStart = value === 'note' || value === 'planner' || value === 'both' ? value : 'none';
						await this.plugin.saveSettings(false);
					}),
			);

		new Setting(containerEl)
			.setName('Daily notes folder')
			.setDesc('Folder inside the trove for daily notes. Leave empty to store them at the top level.')
			.addText((t) =>
				t
					.setPlaceholder('Daily')
					.setValue(s.folder)
					.onChange(async (value) => {
						s.folder = value.trim();
						updatePreview();
						await this.plugin.saveSettings(true);
					}),
			);

		const fmtSetting = new Setting(containerEl)
			.setName('Date format')
			.setDesc('Tokens: YYYY, MM, DD, MMM, MMMM, ddd, dddd. Subfolders such as YYYY/MM/YYYY-MM-DD are supported.')
			.addText((t) =>
				t
					.setPlaceholder('YYYY-MM-DD')
					.setValue(s.dateFormat)
					.onChange(async (value) => {
						s.dateFormat = value.trim() || 'YYYY-MM-DD';
						updatePreview();
						await this.plugin.saveSettings(true);
					}),
			);
		pathPreviewEl = fmtSetting.descEl.createDiv({ cls: 'daily-planner-setting-preview', text: previewText() });

		new Setting(containerEl)
			.setName('Template note')
			.setDesc('Optional path to a note in this trove (e.g. Templates/Daily.md). Supports {{date}}, {{day}}, {{yesterday}}, {{tomorrow}}, and {{date:FORMAT}}.')
			.addText((t) =>
				t
					.setPlaceholder('Templates/Daily.md')
					.setValue(s.templatePath)
					.onChange(async (value) => {
						s.templatePath = value.trim();
						await this.plugin.saveSettings(false);
					}),
			);

		new Setting(containerEl).setName('Sections').setHeading();

		new Setting(containerEl)
			.setName('Schedule heading')
			.setDesc('Heading under which new time blocks are appended.')
			.addText((t) =>
				t
					.setPlaceholder('## Schedule')
					.setValue(s.scheduleHeading)
					.onChange(async (value) => {
						s.scheduleHeading = value.trim() || '## Schedule';
						await this.plugin.saveSettings(true);
					}),
			);

		new Setting(containerEl)
			.setName('Tasks heading')
			.setDesc('Heading under which new tasks and carried-over tasks are appended.')
			.addText((t) =>
				t
					.setPlaceholder('## Tasks')
					.setValue(s.tasksHeading)
					.onChange(async (value) => {
						s.tasksHeading = value.trim() || '## Tasks';
						await this.plugin.saveSettings(true);
					}),
			);

		new Setting(containerEl)
			.setName('Notes heading')
			.setDesc('Heading used for quick notes and the daily note preview.')
			.addText((t) =>
				t
					.setPlaceholder('## Notes')
					.setValue(s.notesHeading)
					.onChange(async (value) => {
						s.notesHeading = value.trim() || '## Notes';
						await this.plugin.saveSettings(true);
					}),
			);

		new Setting(containerEl).setName('Planner').setHeading();

		new Setting(containerEl)
			.setName('Week starts on')
			.setDesc('First column of the calendar and week planner.')
			.addDropdown((d) =>
				d
					.addOption('monday', 'Monday')
					.addOption('sunday', 'Sunday')
					.setValue(s.weekStart)
					.onChange(async (value) => {
						s.weekStart = value === 'sunday' ? 'sunday' : 'monday';
						await this.plugin.saveSettings(false);
					}),
			);

		new Setting(containerEl)
			.setName('Timeline start hour')
			.setDesc('First hour shown on the day schedule timeline (0–22).')
			.addSlider((sl) =>
				sl
					.setLimits(0, 22, 1)
					.setValue(s.timelineStartHour)
					.setDynamicTooltip()
					.onChange(async (value) => {
						s.timelineStartHour = value;
						if (s.timelineEndHour <= value) s.timelineEndHour = Math.min(24, value + 1);
						await this.plugin.saveSettings(false);
					}),
			);

		new Setting(containerEl)
			.setName('Timeline end hour')
			.setDesc('Last hour shown on the day schedule timeline (1–24).')
			.addSlider((sl) =>
				sl
					.setLimits(1, 24, 1)
					.setValue(s.timelineEndHour)
					.setDynamicTooltip()
					.onChange(async (value) => {
						s.timelineEndHour = Math.max(s.timelineStartHour + 1, value);
						await this.plugin.saveSettings(false);
					}),
			);

		new Setting(containerEl)
			.setName('Default time block length (minutes)')
			.setDesc('Duration used for time blocks written with a single start time.')
			.addSlider((sl) =>
				sl
					.setLimits(15, 180, 15)
					.setValue(s.defaultBlockMinutes)
					.setDynamicTooltip()
					.onChange(async (value) => {
						s.defaultBlockMinutes = value;
						await this.plugin.saveSettings(true);
					}),
			);

		new Setting(containerEl)
			.setName('Show due tasks from across the trove')
			.setDesc('Include tasks with 📅 / ⏳ or [due::] / [scheduled::] dates from other notes in the day and week planner.')
			.addToggle((t) =>
				t.setValue(s.showTroveTasks).onChange(async (value) => {
					s.showTroveTasks = value;
					await this.plugin.saveSettings(false);
				}),
			);

		new Setting(containerEl)
			.setName('Stamp completion date on checked tasks')
			.setDesc('Append ✅ YYYY-MM-DD when checking off a task from the planner or plank.')
			.addToggle((t) =>
				t.setValue(s.stampDoneDate).onChange(async (value) => {
					s.stampDoneDate = value;
					await this.plugin.saveSettings(false);
				}),
			);

		new Setting(containerEl)
			.setName('Timestamp quick notes')
			.setDesc('Prefix quick notes captured in the planner with the current time (e.g. - 14:30 ...).')
			.addToggle((t) =>
				t.setValue(s.timestampNotes).onChange(async (value) => {
					s.timestampNotes = value;
					await this.plugin.saveSettings(false);
				}),
			);
	}
}
