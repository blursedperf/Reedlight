import { readFileSync, readdirSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = path.join(__dirname, '..', 'packaging');
const files = readdirSync(DIR).filter((f) => f.startsWith('entitlements.'));

describe('what macOS lets Ragstone do', () => {
	it('never includes the network, in any copy', () => {
		expect(files.length).toBeGreaterThanOrEqual(3);
		for (const f of files) expect(readFileSync(path.join(DIR, f), 'utf8'), f).not.toMatch(/com\.apple\.security\.network/);
	});
	it('puts the Mac App Store copy in the sandbox', () => {
		for (const f of files.filter((n) => n.includes('.mas.'))) expect(readFileSync(path.join(DIR, f), 'utf8'), f).toMatch(/<key>com\.apple\.security\.app-sandbox<\/key>\s*<true\/>/);
	});
});
