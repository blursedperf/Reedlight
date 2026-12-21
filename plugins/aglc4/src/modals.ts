/** The plugin's dialogs: a choice of actions, a deleted note to restore, and the problems in a note. */
import { type App, type Editor, Modal, Setting, SuggestModal } from '@reedlight/api';
import type { Issue } from './aglc/types';
import type { Entry } from './history/store';
import { formatDay, formatTime } from './history/view';

/** Offers a choice of actions. */
export class ChoiceModal extends Modal {
	constructor(app: App, title: string, private message: string, private choices: { label: string; cta?: boolean; action: () => void }[]) {
		super(app);
		this.setTitle(title);
	}

	onOpen() {
		this.contentEl.createEl('p', { text: this.message });
		const row = new Setting(this.contentEl);
		row.addButton((b) => b.setButtonText('Cancel').onClick(() => this.close()));
		for (const c of this.choices) {
			row.addButton((b) => {
				b.setButtonText(c.label).onClick(() => { this.close(); c.action(); });
				if (c.cta) b.setCta();
			});
		}
	}

	onClose() {
		this.contentEl.empty();
	}
}

/** Picks a deleted note to restore from the history. */
export class DeletedModal extends SuggestModal<Entry> {
	constructor(app: App, private entries: Entry[], private onChoose: (e: Entry) => void) {
		super(app);
		this.setPlaceholder('Restore a deleted note');
	}

	getSuggestions(query: string): Entry[] {
		const q = query.toLowerCase();
		return this.entries.filter((e) => e.path.toLowerCase().includes(q));
	}

	renderSuggestion(e: Entry, el: HTMLElement): void {
		el.createDiv({ text: e.path });
		const last = e.versions[e.versions.length - 1]!;
		el.createDiv({ cls: 'aglc-suggestion-hint', text: `Deleted ${formatDay(e.deleted ?? 0)}, ${formatTime(e.deleted ?? 0)} · ${e.versions.length} ${e.versions.length === 1 ? 'version' : 'versions'} · last saved ${formatDay(last.time)}, ${formatTime(last.time)}` });
	}

	onChooseSuggestion(e: Entry): void {
		this.onChoose(e);
	}
}

export class IssueModal extends SuggestModal<Issue> {
	constructor(app: App, private editor: Editor, private issues: Issue[]) {
		super(app);
		this.setPlaceholder(`${issues.length} AGLC4 ${issues.length === 1 ? 'problem' : 'problems'} in this note`);
	}

	getSuggestions(query: string): Issue[] {
		const q = query.toLowerCase();
		return this.issues.filter((i) => `${i.message} ${i.rule} ${i.ref ?? ''}`.toLowerCase().includes(q));
	}

	renderSuggestion(i: Issue, el: HTMLElement): void {
		el.addClass('aglc-issue-row', `aglc-issue-row-${i.severity}`);
		const top = el.createDiv({ cls: 'aglc-suggestion-top' });
		const pos = this.editor.offsetToPos(i.from);
		top.createSpan({ cls: 'aglc-suggestion-label', text: i.message });
		el.createDiv({
			cls: 'aglc-suggestion-hint',
			text: `Line ${pos.line + 1} · ${this.editor.getValue().slice(i.from, Math.min(i.to, i.from + 60))}${i.ref ? ` · AGLC4 ${i.ref}` : ''}${i.fix ? ' · fixable' : ''}`,
		});
	}

	onChooseSuggestion(i: Issue): void {
		this.editor.setSelection(this.editor.offsetToPos(i.from), this.editor.offsetToPos(i.to));
		this.editor.scrollIntoView({ from: this.editor.offsetToPos(i.from), to: this.editor.offsetToPos(i.to) }, true);
		this.editor.focus();
	}
}
