/** The AGLC4 plugin's bottom bar: the problems count for the note (or AGLC4 off) and the Preview button. */
import { MarkdownView, formatHotkey, setIcon } from '@reedlight/api';
import type { EditorView } from '@codemirror/view';
import type { DocumentAnalysis } from './aglc/document';
import type { Issue } from './aglc/types';
import { PAGE_PREVIEW_VIEW, PagePreviewView } from './layout/view';
import { togglePreview } from './layout/preview-pane';
import type Aglc4Plugin from './main';
import { cmOf } from './notes';

/** The problems count and the Preview button in the bottom bar, added as the plugin loads. */
export function addStatusBar(plugin: Aglc4Plugin) {
	plugin.statusEl = plugin.addStatusBarItem();
	plugin.statusEl.addClass('aglc-status', 'mod-clickable');
	plugin.statusEl.setAttribute('role', 'button');
	plugin.statusEl.setAttribute('tabindex', '0');
	plugin.statusEl.setAttribute('aria-label', 'Show AGLC4 problems in this note');
	const statusClick = () => {
		const file = plugin.app.workspace.getActiveFile();
		if (plugin.statusOff && plugin.isMarkdown(file)) {
			void plugin.setNoteEnabled(file, true);
			return;
		}
		const editor = plugin.activeEditor();
		if (editor) plugin.showIssues(editor);
	};
	plugin.registerDomEvent(plugin.statusEl, 'click', statusClick);
	plugin.registerDomEvent(plugin.statusEl, 'keydown', (e: KeyboardEvent) => {
		if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); statusClick(); }
	});
	updateStatusVisibility(plugin);

	plugin.previewBtn = plugin.addStatusBarItem();
	plugin.previewBtn.addClass('mod-clickable', 'aglc-status-preview');
	plugin.previewBtn.setAttribute('role', 'button');
	plugin.previewBtn.setAttribute('tabindex', '0');
	setIcon(plugin.previewBtn.createSpan({ cls: 'status-bar-item-icon' }), 'files');
	plugin.previewBtn.createSpan({ text: 'Preview' });
	plugin.previewBtn.hide();
	plugin.registerDomEvent(plugin.previewBtn, 'click', () => { void togglePreview(plugin); });
	plugin.registerDomEvent(plugin.previewBtn, 'keydown', (e: KeyboardEvent) => {
		if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void togglePreview(plugin); }
	});
}

export function report(plugin: Aglc4Plugin, analysis: DocumentAnalysis | null, view: EditorView) {
	const editor = plugin.activeEditor();
	if (!editor || cmOf(editor) !== view) return;
	plugin.statusOff = analysis === null;
	if (!plugin.statusEl || !plugin.settings.statusBar) return;
	plugin.statusEl.toggleClass('aglc-status-off', analysis === null);
	if (analysis === null) {
		plugin.statusEl.setText('AGLC4 off');
		plugin.statusEl.setAttribute('aria-label', 'AGLC4 is off for this note. Click to turn it on.');
		plugin.statusEl.toggleClass('aglc-status-errors', false);
		return;
	}
	plugin.statusEl.setAttribute('aria-label', 'Show AGLC4 problems in this note');
	const count = (s: Issue['severity']) => analysis.issues.filter((i) => i.severity === s).length;
	const errors = count('error');
	const warnings = count('warning');
	// Each reading an icon and its figure, spaced apart, as the rest of the status bar has.
	const el = plugin.statusEl;
	el.empty();
	const part = (icon: string | null, text: string, cls = '') => {
		const p = el.createSpan({ cls: `status-bar-part ${cls}`.trim() });
		if (icon) setIcon(p.createSpan({ cls: 'status-bar-item-icon' }), icon);
		p.createSpan({ text });
	};
	// Always shown in a note AGLC4 works in, so it does not come and go: a tick when there is nothing to fix.
	part(null, 'AGLC4');
	if (errors + warnings === 0) part('check', '', 'aglc-status-clean');
	if (errors > 0) part('circle-x', String(errors), 'aglc-status-error-count');
	if (warnings > 0) part('triangle-alert', String(warnings), 'aglc-status-warning-count');
	if (errors + warnings > 0) el.setAttribute('aria-label', `Show AGLC4 problems in this note: ${errors} ${errors === 1 ? 'error' : 'errors'}, ${warnings} ${warnings === 1 ? 'warning' : 'warnings'}`);
	plugin.statusEl.toggleClass('aglc-status-errors', errors > 0);
}

/**
 * Show the Preview button while an AGLC4 note has the focus, or its page preview does (so the button can hide
 * it again); mark it pressed while the preview is open.
 */
export function updatePreviewButton(plugin: Aglc4Plugin) {
	const btn = plugin.previewBtn;
	if (!btn) return;
	const view = plugin.app.workspace.activeLeaf?.view;
	const open = plugin.app.workspace.getLeavesOfType(PAGE_PREVIEW_VIEW).length > 0;
	const show = (view instanceof MarkdownView && plugin.enabledFor(view.file)) || (open && view instanceof PagePreviewView);
	btn.toggle(show);
	btn.toggleClass('is-active', open);
	btn.setAttribute('aria-pressed', String(open));
	const cmd = plugin.app.commands.findCommand(`${plugin.manifest.id}:page-preview`);
	const key = cmd ? plugin.app.commands.hotkeysFor(cmd)[0] : undefined;
	const label = `${open ? 'Hide' : 'Show'} the page preview${key ? ` (${formatHotkey(key)})` : ''}`;
	btn.setAttribute('aria-label', label);
	btn.setAttribute('title', label);
}

/**
 * Shown only while a note, or the page preview, has the focus: in a planner, database or PDF the counts would
 * be another note's.
 */
export function updateStatusVisibility(plugin: Aglc4Plugin) {
	const view = plugin.app.workspace.activeLeaf?.view;
	plugin.statusEl?.toggle(plugin.settings.statusBar && (view instanceof MarkdownView || view instanceof PagePreviewView));
}
