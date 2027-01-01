import { type App, PluginSettingTab, Setting } from '@ragstone/api';
import type DatabasePlugin from './main';
import {
	DEFAULT_SETTINGS,
	type DatabaseSettings,
	EMBED_DEFAULT_OPTIONS,
	EMBED_STEP_OPTIONS,
	type EmbedPage,
	cleanCount,
	embedPage,
	nextEmbedShown,
	readSettings,
} from './embed-paging';

export {
	DEFAULT_SETTINGS,
	type DatabaseSettings,
	EMBED_DEFAULT_OPTIONS,
	EMBED_STEP_OPTIONS,
	type EmbedPage,
	embedPage,
	nextEmbedShown,
	readSettings,
};

export class DatabaseSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: DatabasePlugin) {
		super(app, plugin);
	}

	display(): void {
		const el = this.containerEl;
		el.empty();
		const s = this.plugin.settings;
		new Setting(el).setName('Embedded databases').setHeading();
		new Setting(el)
			.setName('Default rows shown')
			.setDesc('How many rows an embedded database shows at first, instead of scrolling inside a fixed box.')
			.addDropdown((d) => {
				for (const n of EMBED_DEFAULT_OPTIONS) d.addOption(String(n), n === 0 ? 'All rows' : `${n} rows`);
				if (!EMBED_DEFAULT_OPTIONS.includes(s.embedDefaultRows as (typeof EMBED_DEFAULT_OPTIONS)[number])) {
					d.addOption(String(s.embedDefaultRows), `${s.embedDefaultRows} rows`);
				}
				d.setValue(String(s.embedDefaultRows)).onChange((v) => {
					void this.plugin.updateSettings({ embedDefaultRows: cleanCount(v, DEFAULT_SETTINGS.embedDefaultRows) });
				});
			});
		new Setting(el)
			.setName('Show more adds')
			.setDesc('How many additional rows the Show more button reveals each time.')
			.addDropdown((d) => {
				for (const n of EMBED_STEP_OPTIONS) d.addOption(String(n), n === 0 ? 'All remaining' : `${n} more`);
				if (!EMBED_STEP_OPTIONS.includes(s.embedShowMoreStep as (typeof EMBED_STEP_OPTIONS)[number])) {
					d.addOption(String(s.embedShowMoreStep), `${s.embedShowMoreStep} more`);
				}
				d.setValue(String(s.embedShowMoreStep)).onChange((v) => {
					void this.plugin.updateSettings({ embedShowMoreStep: cleanCount(v, DEFAULT_SETTINGS.embedShowMoreStep) });
				});
			});
	}
}
