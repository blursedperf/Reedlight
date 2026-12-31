import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { markLine, markedLine } from '../src/marked-line';

const at = (s: EditorState) => { const i = s.field(markedLine).iter(); return i.value ? s.doc.lineAt(i.from).number : null; };
const start = () => EditorState.create({ doc: 'one\n- [ ] two\nthree', extensions: markedLine }).update({ selection: { anchor: 13 }, effects: markLine.of(13) }).state;

describe('the line picked out', () => {
	it('is the one asked for', () => { expect(at(start())).toBe(2); });
	it('stays while the cursor is in it, typing included', () => {
		let s = start().update({ selection: { anchor: 6 } }).state;
		s = s.update({ changes: { from: 6, insert: 'x' } }).state;
		expect(at(s)).toBe(2);
	});
	it('follows its line when lines come above it', () => { expect(at(start().update({ changes: { from: 0, insert: 'zero\n' } }).state)).toBe(3); });
	it('goes once the cursor leaves the line', () => { expect(at(start().update({ selection: { anchor: 0 } }).state)).toBe(null); });
});
