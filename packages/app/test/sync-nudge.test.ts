import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WINDOWS_NUDGE_FILE, nudgeTrove } from '../src/main/sync-nudge';

describe('soft nudge for a trove', () => {
	const dirs: string[] = [];
	afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
	const makeVault = () => {
		const d = mkdtempSync(path.join(os.tmpdir(), 'reedlight-nudge-'));
		dirs.push(d);
		mkdirSync(path.join(d, 'Torts'), { recursive: true });
		mkdirSync(path.join(d, '.reedlight'), { recursive: true });
		mkdirSync(path.join(d, '.hidden'), { recursive: true });
		writeFileSync(path.join(d, 'Welcome.md'), '# Welcome\n');
		writeFileSync(path.join(d, 'Torts', 'Duty.md'), 'Duty of care.\n');
		writeFileSync(path.join(d, 'Empty.md'), '');
		writeFileSync(path.join(d, '.reedlight', 'stashes.json'), '{}');
		writeFileSync(path.join(d, '.hidden', 'ignored.md'), 'skip');
		writeFileSync(path.join(d, 'Lecture.mp4'), Buffer.from([0, 1, 2, 3]));
		return d;
	};

	it('writes the Windows sync-nudge marker only on win32 and touch-reads notes and config', async () => {
		const dir = makeVault();
		const stamp = new Date('2026-12-06T09:00:00.000Z');
		const win = await nudgeTrove(dir, { platform: 'win32', now: stamp });
		expect(win.ok).toBe(true);
		expect(win.nudged).toBe(true);
		// Welcome.md, Torts/Duty.md, Empty.md, .reedlight/stashes.json (not Lecture.mp4, .hidden/ignored.md, or the marker itself)
		expect(win.filesChecked).toBe(4);
		expect(win.failed).toBe(0);
		const marker = path.join(dir, WINDOWS_NUDGE_FILE);
		expect(existsSync(marker)).toBe(true);
		expect(readFileSync(marker, 'utf8')).toBe('2026-12-06T09:00:00.000Z\n');
	});

	it('does not write the Windows marker on macOS or Linux, while still checking text and config files', async () => {
		const dir = makeVault();
		const res = await nudgeTrove(dir, { platform: 'darwin' });
		expect(res).toEqual({ ok: true, nudged: false, filesChecked: 4, failed: 0 });
		expect(existsSync(path.join(dir, WINDOWS_NUDGE_FILE))).toBe(false);
	});

	it('returns ok: false when the folder does not exist', async () => {
		const missing = path.join(os.tmpdir(), `reedlight-missing-${Date.now()}`);
		expect(await nudgeTrove(missing, { platform: 'win32' })).toEqual({ ok: false, nudged: false, filesChecked: 0, failed: 0 });
	});
});
