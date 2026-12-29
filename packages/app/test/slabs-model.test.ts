import { describe, expect, it } from 'vitest';
import { describeElement, elementHeading, moveItem, newSlabId, parseSlabsConfig } from '../src/renderer/jetty/slabs-model';

describe('slabs.json', () => {
	it('reads slabs, elements, order and hidden', () => {
		const c = parseSlabsConfig(JSON.stringify({
			slabs: [{ id: 'my-week', title: ' My week ', icon: 'calendar', elements: [
				{ type: 'notes', rule: { kind: 'tag', tag: '#week' }, limit: 5 },
				{ type: 'commands', commands: ['app:new-note', 3, 'media:insert-timestamp'] },
				{ type: 'files', folder: '/Torts/' },
				{ type: 'section', slab: 'core:outline' },
			] }],
			order: ['core:trove', 'custom:my-week', 'core:trove'],
			hidden: ['core:cite'],
		}));
		expect(c.slabs).toEqual([{ id: 'my-week', title: 'My week', icon: 'calendar', elements: [
			{ type: 'notes', rule: { kind: 'tag', tag: 'week' }, limit: 5 },
			{ type: 'commands', commands: ['app:new-note', 'media:insert-timestamp'] },
			{ type: 'files', folder: 'Torts' },
			{ type: 'section', slab: 'core:outline' },
		] }]);
		expect(c.order).toEqual(['core:trove', 'custom:my-week']);
		expect(c.hidden).toEqual(['core:cite']);
	});
	it('leaves out what it does not understand, and survives a broken file', () => {
		const c = parseSlabsConfig(JSON.stringify({ slabs: [
			{ id: 'Bad Id', title: 'x' }, { id: 'ok', title: '' }, { id: 'dup', title: 'A' }, { id: 'dup', title: 'B' },
			{ id: 'el', title: 'Elements', elements: [{ type: 'chart' }, { type: 'section', slab: 'custom:loop' }, { type: 'notes', rule: { kind: 'search', query: '  ' } }, { type: 'notes', rule: { kind: 'recent' } }] },
		] }));
		expect(c.slabs.map((p) => p.id)).toEqual(['dup', 'el']);
		expect(c.slabs[1]!.elements).toEqual([{ type: 'notes', rule: { kind: 'recent' } }]);
		expect(parseSlabsConfig('{nope')).toEqual({ slabs: [], order: [], hidden: [] });
	});
});

describe('slab helpers', () => {
	it('makes ids from titles, not taken', () => {
		expect(newSlabId('My week', [])).toBe('my-week');
		expect(newSlabId('My week', ['my-week', 'my-week-2'])).toBe('my-week-3');
		expect(newSlabId('Café ☕', [])).toBe('cafe');
		expect(newSlabId('!!!', [])).toBe('slab');
	});
	it('describes elements in words', () => {
		const title = (id: string) => (id === 'core:outline' ? 'Outline' : null);
		expect(describeElement({ type: 'commands', commands: ['a'] }, title)).toBe('Commands: 1 command');
		expect(describeElement({ type: 'files', folder: 'Torts/Negligence' }, title)).toBe('File tree: Torts › Negligence');
		expect(describeElement({ type: 'notes', rule: { kind: 'tag', tag: 'week' }, limit: 5 }, title)).toBe('Note list: Notes tagged #week (up to 5)');
		expect(elementHeading({ type: 'section', slab: 'core:outline' }, title)).toBe('Outline');
		expect(elementHeading({ type: 'files', folder: 'Torts/Negligence', title: 'Cases' }, title)).toBe('Cases');
	});
	it('moves items within bounds', () => {
		expect(moveItem(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
		expect(moveItem(['a', 'b', 'c'], 2, 5)).toEqual(['a', 'b', 'c']);
		expect(moveItem(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
	});
});
