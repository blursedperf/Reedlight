import { type App, Modal, Notice, Setting, type TextComponent } from '@reedlight/api';
import { formatLongDate, isoDate, minutesToTime, timeToMinutes } from './dates';
import type DailyPlannerPlugin from './main';

export interface QuickAddOptions {
	date?: string;
	mode?: 'task' | 'block';
	startTime?: string;
}

/** Modal to add a task or scheduled time block to a daily note from anywhere. */
export class QuickAddModal extends Modal {
	private plugin: DailyPlannerPlugin;
	private date: string;
	private mode: 'task' | 'block';
	private text = '';
	private startTime: string;
	private endTime: string;

	constructor(app: App, plugin: DailyPlannerPlugin, opts: QuickAddOptions = {}) {
		super(app);
		this.plugin = plugin;
		this.date = opts.date ?? isoDate();
		this.mode = opts.mode ?? 'task';
		this.startTime = opts.startTime ?? '09:00';
		const startMin = timeToMinutes(this.startTime) ?? 9 * 60;
		this.endTime = minutesToTime(startMin + this.plugin.settings.defaultBlockMinutes);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('daily-planner-modal');

		let textInput: HTMLInputElement | null = null;
		let endTimeComp: TextComponent | null = null;
		let timeWrap: HTMLElement | null = null;

		const syncModeUI = () => {
			this.titleEl.setText(this.mode === 'block' ? 'Add time block' : 'Add task to daily planner');
			if (timeWrap) timeWrap.toggle(this.mode === 'block');
			if (textInput) {
				textInput.placeholder = this.mode === 'block' ? 'Torts tutorial' : 'Read Donoghue v Stevenson';
			}
		};

		new Setting(contentEl)
			.setName('Kind')
			.addDropdown((d) =>
				d
					.addOption('task', 'Task')
					.addOption('block', 'Time block')
					.setValue(this.mode)
					.onChange((v) => {
						this.mode = v === 'block' ? 'block' : 'task';
						syncModeUI();
					}),
			);

		const dateSetting = new Setting(contentEl)
			.setName('Date')
			.setDesc(formatLongDate(this.date))
			.addText((t) => {
				t.inputEl.type = 'date';
				t.setValue(this.date).onChange((v) => {
					if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
						this.date = v;
						dateSetting.setDesc(formatLongDate(this.date));
					}
				});
			});

		timeWrap = contentEl.createDiv({ cls: 'daily-planner-modal-times' });
		new Setting(timeWrap)
			.setName('Start time')
			.addText((t) => {
				t.inputEl.type = 'time';
				t.setValue(this.startTime).onChange((v) => {
					if (!v) return;
					this.startTime = v;
					const m = timeToMinutes(v);
					if (m !== null) {
						this.endTime = minutesToTime(m + this.plugin.settings.defaultBlockMinutes);
						endTimeComp?.setValue(this.endTime);
					}
				});
			});

		new Setting(timeWrap)
			.setName('End time')
			.addText((t) => {
				endTimeComp = t;
				t.inputEl.type = 'time';
				t.setValue(this.endTime).onChange((v) => {
					if (v) this.endTime = v;
				});
			});

		new Setting(contentEl)
			.setName('Description')
			.addText((t) => {
				textInput = t.inputEl;
				t.setValue(this.text).onChange((v) => { this.text = v; });
				t.inputEl.addEventListener('keydown', (e) => {
					if (e.key === 'Enter' && !e.shiftKey) {
						e.preventDefault();
						void this.submit();
					}
				});
			});

		syncModeUI();

		const actions = contentEl.createDiv({ cls: 'daily-planner-modal-actions' });
		const cancelBtn = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
		cancelBtn.addEventListener('click', () => this.close());
		const saveBtn = actions.createEl('button', { cls: 'mod-cta', text: 'Add', attr: { type: 'button' } });
		saveBtn.addEventListener('click', () => { void this.submit(); });

		window.setTimeout(() => textInput?.focus(), 0);
	}

	private async submit(): Promise<void> {
		const clean = this.text.trim();
		if (!clean) {
			new Notice('Enter a description first.');
			return;
		}
		if (this.mode === 'block') {
			await this.plugin.store.addTimeBlock(this.date, {
				start: this.startTime,
				end: this.endTime,
				text: clean,
				isTask: true,
			});
			new Notice(`Added time block to ${this.date}`);
		} else {
			await this.plugin.store.addTask(this.date, clean);
			new Notice(`Added task to ${this.date}`);
		}
		this.plugin.refreshAll();
		this.close();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
