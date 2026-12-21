/** Where the keyboard was before the Jetty took it: the editor with its cursor and selection, or the element. */
import { MarkdownView } from '@reedlight/api';
import type { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import type { Jetty } from './jetty';

/** The Jetty's record of the focus it took, and putting it back. */
export class FocusMemory {
	constructor(private readonly jetty: Jetty) {}

	/** Where the focus was when the Jetty opened (`quiet`: opened without it, so not given back). */
	saved: { cm: EditorView | null; selection: EditorSelection | null; el: Element | null; quiet?: boolean } | null = null;

	saveFocus(): void {
		const view = this.jetty.app.workspace.getActiveViewOfType(MarkdownView);
		const cm = view && view.getMode() === 'source' ? view.editor.cm : null;
		this.saved = { cm, selection: cm?.state.selection ?? null, el: document.activeElement };
	}
	/** Back to exactly where the user was: the editor with the same cursor and selection, or the element. */
	restoreFocus(): void {
		const s = this.saved;
		if (!s) return;
		// Opened without the cursor (a phone's Jetty button) while the note was only being read: focusing it would
		// bring up the keyboard.
		if (s.quiet) return;
		if (s.cm?.dom.isConnected) {
			const len = s.cm.state.doc.length;
			if (s.selection && s.selection.ranges.every((r) => r.to <= len)) s.cm.dispatch({ selection: s.selection });
			s.cm.focus();
		} else if (s.el instanceof HTMLElement && s.el.isConnected && !this.jetty.el.contains(s.el)) {
			s.el.focus();
		}
	}
}
