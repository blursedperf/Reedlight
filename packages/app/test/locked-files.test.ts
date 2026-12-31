import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, truncateSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { isLockedFile, lockBytes, lockFile, openLocked, readTroveFile, unlockFile } from '../src/main/locked-files';
import { serveVaultFile } from '../src/main/trove-files';

const dir = mkdtempSync(join(tmpdir(), 'ragstone-locked-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const key = Buffer.alloc(32, 7);
const PIECE = 64 * 1024;
const put = (name: string, data: Uint8Array) => { const p = join(dir, name); writeFileSync(p, data); return p; };
const req = (range?: string) => ({ headers: { get: (n: string) => (n === 'range' ? range ?? null : null) } });

describe('locked attachments', () => {
	it('come back the same at every size around a piece, and leave nothing behind', async () => {
		for (const size of [0, 1, PIECE - 1, PIECE, PIECE + 1, 3 * PIECE, 3 * PIECE + 500]) {
			const data = randomBytes(size);
			const p = put('a.pdf', data);
			expect(await isLockedFile(p)).toBe(false);
			expect(await lockFile(p, key)).toBe(true);
			expect(await isLockedFile(p)).toBe(true);
			if (size > 32) expect(readFileSync(p).includes(data.subarray(0, 32))).toBe(false);
			expect((await readTroveFile(p, key)).equals(data)).toBe(true);
			expect((await openLocked(p, key))!.size).toBe(size);
			// Locked again: left as it is.
			const once = readFileSync(p);
			await lockFile(p, key);
			expect(readFileSync(p).equals(once)).toBe(true);
			await unlockFile(p, key);
			expect(readFileSync(p).equals(data)).toBe(true);
		}
		expect(readdirSync(dir)).toEqual(['a.pdf']);
	});

	it('are the same whether locked on disk or written locked', async () => {
		const data = randomBytes(PIECE * 2 + 9);
		const p = put('b.png', lockBytes(key, data));
		expect((await readTroveFile(p, key)).equals(data)).toBe(true);
	});

	it('match the format the iPhone app reads (LockedFileTests.swift)', () => {
		expect(lockBytes(key, Buffer.from('The duty of care'), Buffer.alloc(32, 1)).toString('base64')).toMatchInlineSnapshot(`"UkFHU1RPTkUtTE9DS0VELTEKAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQHl7ZRqwf2R6Rjm2kKs2iRCwm3LA4n0SbB5ik7SbhxlkQ=="`);
	});

	it('are refused without the key, with another one, and when changed, reordered or cut short', async () => {
		const p = put('c.pdf', randomBytes(PIECE * 3));
		await lockFile(p, key);
		const good = readFileSync(p);
		await expect(readTroveFile(p, null)).rejects.toThrow(/^locked: /);
		await expect(readTroveFile(p, Buffer.alloc(32, 8))).rejects.toThrow(/cannot be opened/);
		const flipped = Buffer.from(good); flipped[PIECE + 200]! ^= 1;
		writeFileSync(p, flipped);
		await expect(readTroveFile(p, key)).rejects.toThrow(/cannot be opened/);
		// Taking the lock off a damaged file fails, and leaves the file.
		await expect(unlockFile(p, key)).rejects.toThrow(/cannot be opened/);
		expect(readFileSync(p).equals(flipped)).toBe(true);
		const S = PIECE + 16;
		writeFileSync(p, Buffer.concat([good.subarray(0, 50), good.subarray(50 + S, 50 + 2 * S), good.subarray(50, 50 + S), good.subarray(50 + 2 * S)]));
		await expect(readTroveFile(p, key)).rejects.toThrow(/cannot be opened/);
		writeFileSync(p, good);
		truncateSync(p, 50 + 2 * S);
		await expect(readTroveFile(p, key)).rejects.toThrow(/cannot be opened/);
		truncateSync(p, 40);
		await expect(readTroveFile(p, key)).rejects.toThrow(/cannot be opened/);
	});

	it('wait until a file being copied in is finished', async () => {
		const p = put('d.mp4', Buffer.from('half of a recording'));
		expect(await lockFile(p, key, true)).toBe(false);
		expect(await isLockedFile(p)).toBe(false);
		// An old date does not hide that it has only just arrived.
		utimesSync(p, new Date(0), new Date(0));
		expect(await lockFile(p, key, true)).toBe(false);
		expect(statSync(p).size).toBe(19);
	});

	it('are served with byte ranges while unlocked, and refused while locked', async () => {
		const data = randomBytes(PIECE * 2 + 100);
		const p = put('e.mp4', data);
		await lockFile(p, key);
		expect((await serveVaultFile(p, req(), null)).status).toBe(403);
		const whole = await serveVaultFile(p, req(), key);
		expect([whole.status, whole.headers.get('content-length')]).toEqual([200, String(data.length)]);
		expect(Buffer.from(await whole.arrayBuffer()).equals(data)).toBe(true);
		for (const [a, b] of [[0, 0], [10, PIECE + 10], [PIECE, PIECE], [PIECE - 1, PIECE * 2], [PIECE * 2 + 5, PIECE * 2 + 99]] as const) {
			const part = await serveVaultFile(p, req(`bytes=${a}-${b}`), key);
			expect(part.status).toBe(206);
			expect(part.headers.get('content-range')).toBe(`bytes ${a}-${b}/${data.length}`);
			expect(Buffer.from(await part.arrayBuffer()).equals(data.subarray(a, b + 1))).toBe(true);
		}
	});
});
