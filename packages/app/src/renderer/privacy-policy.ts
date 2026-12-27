/**
 * The privacy policy, from Settings → About: the website's privacy page, bundled with the app (virtual:privacy), as
 * nothing is fetched and web links do not open.
 */
import { type App, Component, MarkdownRenderer, Modal } from '@reedlight/api';
import privacyText from 'virtual:privacy';

export class PrivacyPolicyModal extends Modal {
	private comp = new Component();

	constructor(app: App) {
		super(app);
	}

	override onOpen(): void {
		this.setTitle('Privacy policy');
		this.modalEl.addClass('mod-privacy');
		this.comp.load();
		const body = this.contentEl.createDiv({ cls: 'markdown-rendered' });
		// Without the page's own heading, and with links as their words: they lead to the website's other pages.
		const text = privacyText.replace(/^# .*\n+/, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
		void MarkdownRenderer.render(this.app, text, body, '', this.comp);
	}

	override onClose(): void {
		this.comp.unload();
		this.contentEl.empty();
	}
}
