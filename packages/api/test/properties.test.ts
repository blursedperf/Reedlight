import { describe, expect, it } from 'vitest';
import { guessKind } from '../src/properties-editor';
import { EditorState } from '@codemirror/state';
import { bodyStart, convertValue, editFrontmatter } from '../src/properties-editor';
import { propertyType } from '../src/metadata';

describe('editing properties keeps the YAML as written', () => {
	const yaml = '# where it came from\ntitle: Duty of care\ntags:\n  - torts\n  - negligence\ndue: 2026-11-30\n';
	it('sets a value in its place, keeping comments and order', () => {
		expect(editFrontmatter(yaml, { op: 'set', key: 'title', value: 'Breach' })).toBe('# where it came from\ntitle: Breach\ntags:\n  - torts\n  - negligence\ndue: 2026-11-30\n');
	});
	it('adds a property at the end; an empty value is written as nothing', () => {
		expect(editFrontmatter(yaml, { op: 'set', key: 'status', value: null })).toBe(`${yaml}status:\n`);
		expect(editFrontmatter('', { op: 'set', key: 'tags', value: ['a'] })).toBe('tags:\n  - a\n');
	});
	it('renames in place, and refuses a name already used', () => {
		expect(editFrontmatter(yaml, { op: 'rename', from: 'due', to: 'deadline' })).toBe(yaml.replace('due:', 'deadline:'));
		expect(() => editFrontmatter(yaml, { op: 'rename', from: 'due', to: 'title' })).toThrow();
	});
	it('removes a property; removing the last leaves nothing', () => {
		expect(editFrontmatter(yaml, { op: 'delete', key: 'tags' })).toBe('# where it came from\ntitle: Duty of care\ndue: 2026-11-30\n');
		expect(editFrontmatter('a: 1\n', { op: 'delete', key: 'a' })).toBe('');
	});
	it('refuses YAML that does not parse', () => {
		expect(() => editFrontmatter('a: [1, 2\n', { op: 'set', key: 'b', value: 1 })).toThrow();
	});
	it('knows a value by its kind', () => {
		expect([propertyType(['x']), propertyType(true), propertyType(3), propertyType('2026-01-02'), propertyType('text'), propertyType(null)])
			.toEqual(['list', 'checkbox', 'number', 'date', 'text', 'text']);
	});
});

describe('changing a property\'s kind keeps what it can', () => {
	it('text to list splits at commas, list to text joins them', () => {
		expect(convertValue('duty, breach', 'list')).toEqual(['duty', 'breach']);
		expect(convertValue(['duty', 'breach'], 'text')).toBe('duty, breach');
		expect(convertValue(null, 'list')).toEqual([]);
		expect(convertValue([], 'text')).toBeNull();
	});
	it('to checkbox, number and date', () => {
		expect(convertValue('yes', 'checkbox')).toBe(true);
		expect(convertValue('maybe', 'checkbox')).toBe(false);
		expect(convertValue('42', 'number')).toBe(42);
		expect(convertValue('forty', 'number')).toBeNull();
		expect(convertValue('2026-12-01', 'date')).toBe('2026-12-01');
		expect(convertValue(new Date('2026-12-01T00:00:00Z'), 'text')).toBe('2026-12-01');
		expect(convertValue('soon', 'date')).toBeNull();
	});
	it('a value that already fits is unchanged', () => {
		expect(convertValue('2026-12-01', 'text')).toBe('2026-12-01');
		expect(convertValue(['a'], 'list')).toEqual(['a']);
	});
});

describe('a note opens with the cursor after its properties', () => {
	const at = (doc: string) => bodyStart(EditorState.create({ doc }));
	it('the line after the closing fence', () => {
		expect(at('---\ntype: brief\n---\nFacts')).toBe('---\ntype: brief\n---\n'.length);
		expect(at('---\ntype: brief\n---\n')).toBe('---\ntype: brief\n---\n'.length);
	});
	it('under a heading that comes next', () => {
		expect(at('---\na: 1\n---\n# Title\nText')).toBe('---\na: 1\n---\n# Title\n'.length);
		expect(at('---\na: 1\n---\n\n## Title\n\nText')).toBe('---\na: 1\n---\n\n## Title\n\n'.length);
		expect(at('---\na: 1\n---\n# Title\n\n')).toBe('---\na: 1\n---\n# Title\n'.length);
		expect(at('---\na: 1\n---\n# Title')).toBe('---\na: 1\n---\n# Title'.length);
		expect(at('---\na: 1\n---\nText\n# Later')).toBe('---\na: 1\n---\n'.length);
	});
	it('after the bullet, number, task box or quote mark of the line it lands on', () => {
		expect(at('---\na: 1\n---\n# Title\n- [ ] Brief it')).toBe('---\na: 1\n---\n# Title\n- [ ] '.length);
		expect(at('---\na: 1\n---\n# Title\n\t- Facts')).toBe('---\na: 1\n---\n# Title\n\t- '.length);
		expect(at('---\na: 1\n---\n# Title\n1. Facts')).toBe('---\na: 1\n---\n# Title\n1. '.length);
		expect(at('---\na: 1\n---\n> Quote')).toBe('---\na: 1\n---\n> '.length);
		expect(at('---\na: 1\n---\n# Title\n-not a list')).toBe('---\na: 1\n---\n# Title\n'.length);
	});
	it('without properties, the same from the first line: under a title heading, out of the hidden title', () => {
		expect(at('# Welcome\n\nA note.')).toBe('# Welcome\n\n'.length);
		expect(at('\n# Welcome\nText')).toBe('\n# Welcome\n'.length);
		expect(at('# Title')).toBe('# Title'.length);
		expect(at('Text\n# Later')).toBe(0);
		expect(at('- [ ] Brief it')).toBe('- [ ] '.length);
	});
	it('the start of an empty note, or of properties with nothing after them', () => {
		expect(at('')).toBe(0);
		expect(at('---\ntype: brief\n---')).toBe(0);
	});
});

describe('a new property\'s kind, guessed from its name', () => {
	it('suggests dates, lists, numbers and checkboxes by name, and text otherwise', () => {
		expect(guessKind('due')).toBe('date');
		expect(guessKind('Hearing date')).toBe('date');
		expect(guessKind('tags')).toBe('list');
		expect(guessKind('related_cases')).toBe('list');
		expect(guessKind('word count')).toBe('number');
		expect(guessKind('done')).toBe('checkbox');
		expect(guessKind('court')).toBe('text');
	});
});
