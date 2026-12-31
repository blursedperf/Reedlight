/** One line of a note picked out in colour, to find it by (a task opened from a list), until the cursor leaves it. */
import { type EditorState, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';

/** Pick out the line at a position. */
export const markLine = StateEffect.define<number>();

const mark = Decoration.line({ class: 'is-marked-line' });

/** The position of the line picked out, or null. */
function markedAt(marks: DecorationSet): number | null {
	const at = marks.iter();
	return at.value ? at.from : null;
}

export const markedLine = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(marks, tr) {
		for (const e of tr.effects) if (e.is(markLine)) return Decoration.set(mark.range(lineStart(tr.state, e.value)));
		const was = markedAt(marks);
		if (was === null || (!tr.docChanged && !tr.selection)) return marks;
		const start = lineStart(tr.state, tr.changes.mapPos(was, -1));
		return lineStart(tr.state, tr.state.selection.main.head) === start ? Decoration.set(mark.range(start)) : Decoration.none;
	},
	provide: (f) => EditorView.decorations.from(f),
});

function lineStart(state: EditorState, pos: number): number {
	return state.doc.lineAt(Math.min(pos, state.doc.length)).from;
}
