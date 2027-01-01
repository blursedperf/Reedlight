/** The Day view's card for the daily note: open it beside, jot a quick note, and its Notes section shown. */
import { type Component, MarkdownRenderer, setIcon } from '@ragstone/api';
import type DailyPlannerPlugin from './main';
import type { PlannerContext } from './planner-context';

/** Draw the card in `parent`; `owner` keeps the rendered notes until it is unloaded (the planner tab). */
export function drawNotesCard(ctx: PlannerContext, parent: HTMLElement, summary: ReturnType<DailyPlannerPlugin['store']['getDaySummary']>, owner: Component): void {
	const card = parent.createDiv({ cls: 'dp-card dp-notes-card' });
	const head = card.createDiv({ cls: 'dp-card-head' });
	const title = head.createDiv({ cls: 'dp-card-title' });
	setIcon(title.createSpan({ cls: 'dp-card-icon' }), 'file-text');
	title.createSpan({ text: 'Daily note' });

	const actions = head.createDiv({ cls: 'dp-card-actions' });
	const besideBtn = actions.createEl('button', {
		cls: 'dp-btn',
		text: summary.file ? 'Open beside' : 'Create',
		attr: { type: 'button' },
	});
	besideBtn.addEventListener('click', () => {
		void ctx.plugin.openDailyNote(ctx.selectedDate, 'right');
	});

	if (!summary.locked) {
		const form = card.createEl('form', { cls: 'dp-inline-form' });
		const input = form.createEl('input', {
			cls: 'dp-input dp-input-grow',
			attr: { type: 'text', placeholder: 'Jot a quick note…', 'aria-label': 'Jot a quick note' },
		});
		form.createEl('button', { cls: 'dp-btn', text: 'Save', attr: { type: 'submit' } });
		form.addEventListener('submit', (e) => {
			e.preventDefault();
			const text = input.value.trim();
			if (!text) return;
			input.dataset.sent = 'true';
			void ctx.plugin.store.appendQuickNote(ctx.selectedDate, text).then(() => {
				ctx.plugin.refreshAll();
			});
		});
	}

	if (summary.locked) {
		card.createDiv({ cls: 'dp-empty empty-message', text: 'This daily note is locked.' });
	} else if (summary.notesMarkdown) {
		const preview = card.createDiv({ cls: 'dp-notes-preview markdown-rendered' });
		void MarkdownRenderer.render(
			ctx.app,
			summary.notesMarkdown,
			preview,
			summary.file?.path ?? '',
			owner,
		);
	} else {
		card.createDiv({
			cls: 'dp-empty empty-message',
			text: summary.file ? 'No notes written under Notes yet.' : 'Create today\'s note or jot a quick note above.',
		});
	}
}
