import { describe, expect, it } from 'vitest';
import { type MovedNote, type Trove, companions } from '../src/lock/companions';

const trove = (links: Record<string, string[]>, locked: string[] = ['Matters'], sealed: string[] = []): Trove => {
	const lockedFolder = (p: string) => locked.find((f) => p.startsWith(`${f}/`)) ?? null;
	return {
		links: Object.fromEntries(Object.entries(links).map(([n, to]) => [n, Object.fromEntries(to.map((t) => [t, 1]))])),
		isAttachment: (p) => !p.endsWith('.md'),
		lockedFolder,
		isEncrypted: (p) => lockedFolder(p) !== null || sealed.includes(p),
	};
};
const into: MovedNote = { from: 'A.md', to: 'Matters/A.md', was: null, now: 'Matters' };
const out: MovedNote = { from: 'Matters/A.md', to: 'A.md', was: 'Matters', now: null };
const paths = (r: ReturnType<typeof companions>) => ({ move: r.move.map((m) => m.path), shared: r.shared });

describe('attachments that go with a note', () => {
	it('into a locked folder: those only notes there use; notes it links to stay', () => {
		expect(paths(companions([into], trove({ 'A.md': ['a.png', 'B.md'] })))).toEqual({ move: ['a.png'], shared: [] });
		expect(paths(companions([into], trove({ 'A.md': ['a.png'], 'Matters/C.md': ['a.png'] })))).toEqual({ move: ['a.png'], shared: [] });
	});
	it('one a note elsewhere uses stays: named when that note is readable', () => {
		expect(paths(companions([into], trove({ 'A.md': ['a.png'], 'B.md': ['a.png'] })))).toEqual({ move: [], shared: ['a.png'] });
		expect(paths(companions([into], trove({ 'A.md': ['a.png'], 'B.md': ['a.png'] }, ['Matters'], ['B.md'])))).toEqual({ move: [], shared: [] });
	});
	it('notes that move together share theirs', () => {
		const b = { from: 'B.md', to: 'Matters/B.md', was: null, now: 'Matters' };
		expect(paths(companions([into, b], trove({ 'A.md': ['a.png'], 'B.md': ['a.png'] })))).toEqual({ move: ['a.png'], shared: [] });
	});
	it('out again: unless a note left there uses it, or it was never in there', () => {
		expect(paths(companions([out], trove({ 'Matters/A.md': ['Matters/a.png', 'b.png'] })))).toEqual({ move: ['Matters/a.png'], shared: [] });
		expect(paths(companions([out], trove({ 'Matters/A.md': ['Matters/a.png'], 'Matters/B.md': ['Matters/a.png'] })))).toEqual({ move: [], shared: [] });
	});
	it('from one locked folder to another, and not from a third', () => {
		const across = { from: 'Matters/A.md', to: 'Private/A.md', was: 'Matters', now: 'Private' };
		const t = trove({ 'Matters/A.md': ['Matters/a.png', 'Other/b.png', 'Private/c.png'] }, ['Matters', 'Private', 'Other']);
		expect(paths(companions([across], t))).toEqual({ move: ['Matters/a.png'], shared: [] });
	});
	it('a move within the same place takes nothing', () => {
		expect(paths(companions([{ ...into, now: null }], trove({ 'A.md': ['a.png'] })))).toEqual({ move: [], shared: [] });
	});
});
