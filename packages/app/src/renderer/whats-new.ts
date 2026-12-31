/**
 * "What's new": the changelog bundled with the app, shown once after it has been upgraded by hand and from
 * Settings → About. Nothing is fetched: the text is part of the build (virtual:changelog).
 */
import { type App, Component, MarkdownRenderer, Modal, Notice, Platform } from '@ragstone/api';
import buildDate from 'virtual:build-date';
import changelogText from 'virtual:changelog';
import { oldVersionText } from './app-age';
import { changesSince, parseChangelog } from './changelog';

/** The modal: the changes since `from` (only this version's without it), newest first. */
export class WhatsNewModal extends Modal {
	private comp = new Component();

	constructor(app: App, private from?: string, private intro?: string) {
		super(app);
	}

	override onOpen(): void {
		const version = this.app.host.appVersion;
		this.setTitle(`What's new in Ragstone ${version}`);
		this.modalEl.addClass('mod-whats-new');
		const el = this.contentEl;
		if (this.intro) el.createEl('p', { cls: 'whats-new-intro', text: this.intro });
		const sections = changesSince(parseChangelog(changelogText), version, this.from);
		if (!sections.length) {
			el.createEl('p', { text: 'Nothing is listed for this version.' });
			return;
		}
		this.comp.load();
		for (const s of sections) {
			el.createEl('h3', { text: s.version === 'Unreleased' ? 'Not yet released' : `Version ${s.version}` });
			const body = el.createDiv({ cls: 'markdown-rendered' });
			void MarkdownRenderer.render(this.app, s.body, body, '', this.comp);
		}
	}

	override onClose(): void {
		this.comp.unload();
		this.contentEl.empty();
	}
}

/** What to say when this copy is old, or null. Not where a store brings new versions: iPhone, iPad, the Mac App Store and the Microsoft Store. */
export function oldVersionNote(app: App, now = new Date()): string | null {
	return Platform.isMobileApp || app.host.store ? null : oldVersionText(app.host.appVersion, buildDate, now);
}

/** At the start of an old copy: say that a newer version may have security fixes. */
export function showOldVersion(app: App, now = new Date()): void {
	const text = oldVersionNote(app, now);
	if (text) new Notice(text, 20_000);
}

/** After a version replaced by hand starts for the first time: what changed, or a word about an older copy. */
export function showLaunchNotes(app: App): void {
	const launch = app.host.app.launch;
	if (!launch) return;
	const version = app.host.appVersion;
	if (launch.kind === 'upgrade') {
		const from = launch.from ? ` from ${launch.from}` : '';
		const backup = launch.backup ? ' A copy of your settings from before is kept in the Backups folder beside them.' : '';
		new WhatsNewModal(app, launch.from, `Ragstone has been upgraded${from}. Your notes weren't touched, and your settings came across as they were.${backup}`).open();
		return;
	}
	const modal = new Modal(app);
	modal.setTitle('This copy of Ragstone is older');
	modal.contentEl.createEl('p', {
		text: `This is Ragstone ${version}, but ${launch.from ? `version ${launch.from}` : 'a newer version'} was used last. Your notes are fine. `
			+ 'Settings that only newer versions have are kept but not used here. To get them back, open the newer version again.',
	});
	modal.open();
}
