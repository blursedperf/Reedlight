/**
 * One way to ask before acting, so every question looks and answers the same:
 * Cancel first (on the left), then the choices; a choice that deletes, replaces or trusts is red (`danger`).
 * Enter answers with the safe choice: Cancel when any choice is red, otherwise the main (last) choice.
 */
import type { App } from './app';
import { Modal } from './ui';

export interface Choice {
	text: string;
	/** Deletes, replaces or trusts something: drawn red, and Enter cancels instead. */
	danger?: boolean;
	run(): unknown;
}

export interface AskOptions {
	title: string;
	/** The question, in a sentence or two; or draw it yourself. */
	message: string | ((el: HTMLElement) => void);
	/** One choice, or several (the last is the main one). */
	choices: Choice | Choice[];
	/** The button that does nothing ("Cancel" unless given). */
	cancel?: string;
	/** Run when the dialog closes without a choice (Cancel, Esc or ×). */
	onCancel?(): void;
}

/**
 * Add the button row: Cancel, then `choices`; each closes the dialog first. Returns the button Enter should
 * press (it is given the keyboard).
 */
export function addChoices(modal: Modal, choices: Choice[], cancel = 'Cancel', onChosen?: () => void): HTMLButtonElement {
	const row = modal.contentEl.createDiv({ cls: 'modal-button-container' });
	const no = row.createEl('button', { text: cancel, attr: { type: 'button' } });
	no.addEventListener('click', () => modal.close());
	let main: HTMLButtonElement = no;
	choices.forEach((c, i) => {
		const last = i === choices.length - 1;
		const b = row.createEl('button', { text: c.text, cls: c.danger ? 'mod-warning' : last ? 'mod-cta' : '', attr: { type: 'button' } });
		b.addEventListener('click', () => { onChosen?.(); modal.close(); void c.run(); });
		if (last) main = b;
	});
	return choices.some((c) => c.danger) ? no : main;
}

export class AskModal extends Modal {
	private chosen = false;
	constructor(app: App, private opts: AskOptions) {
		super(app);
		this.setTitle(opts.title);
	}

	override onOpen(): void {
		const { message } = this.opts;
		if (typeof message === 'string') this.contentEl.createEl('p', { text: message });
		else message(this.contentEl);
		const choices = Array.isArray(this.opts.choices) ? this.opts.choices : [this.opts.choices];
		this.chosen = false;
		addChoices(this, choices, this.opts.cancel, () => { this.chosen = true; }).focus();
	}

	override onClose(): void {
		this.contentEl.empty();
		if (!this.chosen) this.opts.onCancel?.();
	}
}

/** Ask `opts.title`, and run the choice picked (nothing on Cancel). */
export function ask(app: App, opts: AskOptions): AskModal {
	const m = new AskModal(app, opts);
	m.open();
	return m;
}
