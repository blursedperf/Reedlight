import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { neededAccess, savedAccess, startAccess, withAccess } from '../src/main/folder-access';

const at = (...p: string[]) => path.resolve(path.sep, ...p);

describe('folder access in the Mac App Store copy', () => {
	it('takes only usable bookmarks from the settings', () => {
		expect(savedAccess(undefined)).toEqual({});
		expect(savedAccess(['x'])).toEqual({});
		expect(savedAccess({ [at('a')]: 'one', [at('b')]: 3, [at('c')]: '', relative: 'two' })).toEqual({ [at('a')]: 'one' });
	});
	it('adds a folder just picked, in place of its old bookmark', () => {
		expect(withAccess({ [at('a')]: 'old', [at('b')]: 'b' }, at('a'), 'new')).toEqual({ [at('a')]: 'new', [at('b')]: 'b' });
	});
	it('keeps a folder while a recent trove is it or is in it', () => {
		const saved = { [at('Docs')]: 'd', [at('Law')]: 'l', [at('Law 2')]: 'x' };
		expect(neededAccess(saved, [at('Docs', 'Ragstone example'), at('Law')])).toEqual({ [at('Docs')]: 'd', [at('Law')]: 'l' });
		expect(neededAccess(saved, [])).toEqual({});
	});
	it('opens each folder, and carries on past one macOS refuses', () => {
		const opened: string[] = [];
		const refused = startAccess({ [at('a')]: 'one', [at('b')]: 'bad', [at('c')]: 'three' }, (b) => { if (b === 'bad') throw new Error('stale'); opened.push(b); });
		expect(opened).toEqual(['one', 'three']);
		expect(refused).toEqual([at('b')]);
	});
});
