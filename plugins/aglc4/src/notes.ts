/** Helpers for a note open in an editor. */
import type { Editor } from '@reedlight/api';
import type { EditorView } from '@codemirror/view';
import { minimalChange } from './editor/context';

/** Obsidian's editor exposes its CodeMirror view as `cm`. */
export function cmOf(editor: Editor): EditorView | null {
	const cm = (editor as unknown as { cm?: EditorView }).cm;
	return cm ?? null;
}

/** Replace the whole editor text with `next`, touching only the part that changed. */
export function replaceText(editor: Editor, next: string): void {
	const current = editor.getValue();
	const change = minimalChange(current, next);
	if (!change) return;
	editor.replaceRange(change.insert, editor.offsetToPos(change.from), editor.offsetToPos(change.to));
}
