import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resolveInside } from '../src/main/trove-files';
import { approvalOf, dialogLine, dialogName, hashPlugin, isPluginId, outsideAllowed, readTrovePlugin, withApproval, withOutside, withoutApprovals, type TrovePlugin } from '../src/main/trove-plugins';

// The system's own full path, as the app has it: on Windows the temp folder may be given by its short name (RUNNER~1).
const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'reedlight-plugins-')));
afterAll(() => rmSync(base, { recursive: true, force: true }));
const trove = join(base, 'trove');
const dir = join(trove, '.reedlight/plugins/theirs');
const resolve = (rel: string) => resolveInside(trove, trove, rel);
const read = async () => (await readTrovePlugin('theirs', resolve))!;

beforeEach(() => {
	rmSync(trove, { recursive: true, force: true });
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ id: 'theirs', name: 'Theirs', version: '1.0.0' }));
	writeFileSync(join(dir, 'main.js'), 'export default class {}');
});

describe('restricted mode', () => {
	it('is off only in the troves where it was turned off', () => {
		const one = withOutside(undefined, '/one', true);
		expect(outsideAllowed(one, '/one')).toBe(true);
		expect(outsideAllowed(one, '/two')).toBe(false);
		const both = withOutside(one, '/two', true);
		expect(withOutside(both, '/one', false)).toEqual({ '/two': true });
		expect(one, 'the old value is left alone').toEqual({ '/one': true });
	});

	it('stays on when the settings file is not as expected', () => {
		for (const odd of [undefined, null, true, 'x', [], {}, { '/one': 'true' }, { '/one': 1 }]) {
			expect(outsideAllowed(odd, '/one')).toBe(false);
			expect(withOutside(odd, '/two', true)).toEqual({ '/two': true });
		}
		expect(outsideAllowed({}, 'constructor')).toBe(false);
	});

	it('takes back only its own trove\'s approvals when it is turned on again', () => {
		const approvals = withApproval(withApproval({}, '/one', 'a', 'x'), '/two', 'a', 'y');
		expect(withoutApprovals(approvals, '/one')).toEqual({ '/two': { a: 'y' } });
		expect(withoutApprovals(undefined, '/one')).toEqual({});
	});

	it('is asked about with the trove\'s name on one line', () => {
		expect(dialogLine('Law\n\nClick Turn Off')).toBe('Law Click Turn Off');
	});
});

describe('approving a plugin', () => {
	it('holds for its files as they were, and not once any of them changes, appears or goes', async () => {
		const approvals = withApproval(undefined, trove, 'theirs', (await read()).hash);
		expect(approvalOf(approvals, trove, await read())).toBe('approved');
		writeFileSync(join(dir, 'data.json'), '{"setting":1}');
		expect(approvalOf(approvals, trove, await read()), 'its own settings are not its code').toBe('approved');
		writeFileSync(join(dir, 'styles.css'), '');
		expect(approvalOf(approvals, trove, await read()), 'an empty styles.css is not the same as none').toBe('changed');
		rmSync(join(dir, 'styles.css'));
		expect(approvalOf(approvals, trove, await read())).toBe('approved');
		writeFileSync(join(dir, 'main.js'), 'export default class { }');
		expect(approvalOf(approvals, trove, await read())).toBe('changed');
	});

	it('is for one plugin in one trove', async () => {
		const plugin = await read();
		const approvals = withApproval(withApproval({}, trove, 'theirs', plugin.hash), '/other', 'theirs', 'x');
		expect(approvalOf(approvals, '/elsewhere', plugin)).toBe('new');
		expect(approvalOf(approvals, '/other', plugin)).toBe('changed');
		expect(withApproval(approvals, trove, 'theirs', null)).toEqual({ '/other': { theirs: 'x' } });
	});

	it('is not given by a settings file that is not as expected', async () => {
		const plugin = await read();
		for (const odd of [undefined, null, true, 'x', [], { [trove]: null }, { [trove]: { theirs: true } }]) {
			expect(approvalOf(odd, trove, plugin)).toBe('new');
		}
		expect(approvalOf({ [trove]: {} }, trove, { ...plugin, manifest: { id: 'constructor' } })).toBe('new');
	});

	it('moving text from one file to the next changes the hash', () => {
		const files = (js: string, css: string) => ({ 'manifest.json': Buffer.from('{}'), 'main.js': Buffer.from(js), 'styles.css': Buffer.from(css) });
		expect(hashPlugin(files('ab', 'c'))).not.toBe(hashPlugin(files('a', 'bc')));
	});
});

describe('readTrovePlugin', () => {
	it('refuses a folder without a manifest id or main.js, and files that lead out of the trove', async () => {
		writeFileSync(join(dir, 'manifest.json'), '{"name":"No id"}');
		expect(await readTrovePlugin('theirs', resolve)).toBeNull();
		writeFileSync(join(dir, 'manifest.json'), '{"id":"theirs"}');
		rmSync(join(dir, 'main.js'));
		expect(await readTrovePlugin('theirs', resolve)).toBeNull();
		expect(await readTrovePlugin('missing', resolve)).toBeNull();
		if (process.platform === 'win32') return;
		writeFileSync(join(base, 'outside.js'), 'export default class {}');
		symlinkSync(join(base, 'outside.js'), join(dir, 'main.js'));
		expect(await readTrovePlugin('theirs', resolve)).toBeNull();
	});
});

describe('in the dialog', () => {
	const named = (name: unknown, id = 'theirs') => dialogName({ manifest: { id, name }, files: {}, hash: '' } as TrovePlugin);
	it('a name is one short line with its id, whatever the manifest says', () => {
		expect(named('Their Plugin')).toBe('Their Plugin (theirs)');
		expect(named('Safe\n\nApproved by Reedlight\u202e')).toBe('Safe Approved by Reedlight (theirs)');
		expect(named('x'.repeat(500)).length).toBeLessThan(80);
		expect(named(7)).toBe('theirs');
		expect(named('')).toBe('theirs');
	});
	it('ids are plain names', () => {
		expect(isPluginId('daily-planner')).toBe(true);
		for (const id of ['../x', '.hidden', 'a/b', '__proto__', '', 7]) expect(isPluginId(id)).toBe(false);
	});
});
