import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const json = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));

describe('the Electron in the installers', () => {
	// electron-builder packages its own `electronVersion`, whatever is installed: left behind by an update, the
	// installers miss security fixes that every run from source has.
	it('is the one the lock file installs and the tests run on', () => {
		const packaged = json('../electron-builder.json').electronVersion;
		const locked = json('../../../package-lock.json').packages['node_modules/electron'].version;
		expect(packaged).toBe(locked);
	});
});
