/**
 * Locked attachments on disk (docs/jetty/locking.md): pictures, PDFs, recordings and other files that are not notes,
 * encrypted in pieces, so one of any size is locked, unlocked and played from any point without being held in memory
 * whole. The iPhone app reads and writes the same format (Trove/LockedFile.swift).
 *
 * A locked file is: `RAGSTONE-LOCKED-1\n`, 32 random bytes (the salt), then each 64 KiB of the file sealed with
 * AES-256-GCM (its 16-byte tag after it). The file's key is HKDF-SHA-256 of the trove's attachments key with the salt.
 * A piece's nonce is its number, and whether it is the last: pieces cannot be reordered, dropped or cut off unnoticed.
 *
 * Kept free of Electron so it can be tested with plain Node.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { withRetry } from './retry';

const MAGIC = Buffer.from('RAGSTONE-LOCKED-1\n', 'latin1');
const SALT = 32;
const HEADER = MAGIC.length + SALT;
const PIECE = 64 * 1024;
const TAG = 16;
const SEALED_PIECE = PIECE + TAG;
/** How long a file must have been left alone before `lockFile` with `settled` touches it: it may still be being copied in. */
export const SETTLE_MS = 30_000;

/** The page looks for "locked: " (isLockedFile in packages/api/src/host.ts). */
const lockedError = () => new Error('locked: This file is encrypted. Unlock Ragstone to open it.');
const damagedError = () => new Error('This encrypted file cannot be opened with this trove\'s key, or it was changed outside Ragstone.');

const keyFor = (key: Uint8Array, salt: Uint8Array): Buffer => Buffer.from(hkdfSync('sha256', key, salt, 'ragstone-attachment-v1', 32));

function nonce(piece: number, last: boolean): Buffer {
	const n = Buffer.alloc(12);
	n.writeUInt32BE(piece, 7);
	n[11] = last ? 1 : 0;
	return n;
}

function sealPiece(key: Uint8Array, piece: number, last: boolean, plain: Uint8Array): Buffer {
	const c = createCipheriv('aes-256-gcm', key, nonce(piece, last));
	return Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
}

function openPiece(key: Uint8Array, piece: number, last: boolean, sealed: Buffer): Buffer {
	const d = createDecipheriv('aes-256-gcm', key, nonce(piece, last), { authTagLength: TAG });
	d.setAuthTag(sealed.subarray(sealed.length - TAG));
	try {
		return Buffer.concat([d.update(sealed.subarray(0, sealed.length - TAG)), d.final()]);
	} catch {
		throw damagedError();
	}
}

/** How many pieces a locked file of `size` bytes has, and the size of the file inside it. */
function measure(size: number): { pieces: number; plain: number } {
	const body = size - HEADER;
	const pieces = Math.ceil(body / SEALED_PIECE);
	const last = body - (pieces - 1) * SEALED_PIECE;
	if (body < TAG || last < TAG || (last === TAG && pieces > 1)) throw damagedError();
	return { pieces, plain: body - pieces * TAG };
}

/** `length` bytes at `position`, or fewer at the end of the file. */
async function readAt(file: fsp.FileHandle, position: number, length: number): Promise<Buffer> {
	const out = Buffer.allocUnsafe(length);
	let got = 0;
	while (got < length) {
		const { bytesRead } = await file.read(out, got, length - got, position + got);
		if (!bytesRead) break;
		got += bytesRead;
	}
	return out.subarray(0, got);
}

async function startsLocked(file: fsp.FileHandle): Promise<boolean> {
	return (await readAt(file, 0, MAGIC.length)).equals(MAGIC);
}

/** Whether the file at `abs` is a locked one. */
export async function isLockedFile(abs: string): Promise<boolean> {
	const file = await fsp.open(abs, 'r').catch(() => null);
	if (!file) return false;
	try { return await startsLocked(file); } catch { return false; } finally { await file.close(); }
}

/** `data` as a locked file. */
export function lockBytes(key: Uint8Array, data: Uint8Array, salt: Uint8Array = randomBytes(SALT)): Buffer {
	const own = keyFor(key, salt);
	const out: Uint8Array[] = [MAGIC, salt];
	const pieces = Math.max(1, Math.ceil(data.length / PIECE));
	for (let i = 0; i < pieces; i++) out.push(sealPiece(own, i, i === pieces - 1, data.subarray(i * PIECE, (i + 1) * PIECE)));
	return Buffer.concat(out);
}

/** The bytes `start` to `end` (inclusive) of the file inside an open locked one, a piece at a time. */
async function* piecesOf(file: fsp.FileHandle, size: number, key: Uint8Array, start: number, end: number): AsyncGenerator<Buffer> {
	const { pieces, plain } = measure(size);
	const own = keyFor(key, await readAt(file, MAGIC.length, SALT));
	const to = Math.min(end, plain - 1);
	// An empty file still has its one piece checked.
	for (let i = Math.floor(start / PIECE); i < pieces && (i * PIECE <= to || plain === 0); i++) {
		const at = i * PIECE;
		const piece = openPiece(own, i, i === pieces - 1, await readAt(file, HEADER + i * SEALED_PIECE, Math.min(SEALED_PIECE, size - HEADER - i * SEALED_PIECE)));
		yield piece.subarray(Math.max(0, start - at), Math.min(piece.length, to - at + 1));
	}
}

/** A locked file being read: the size of the file inside it, and its bytes. */
export interface LockedRead { size: number; bytes(start: number, end: number): AsyncGenerator<Buffer>; }

/** The locked file at `abs`, to read with `key`; null if it is not locked. Refused without the key. */
export async function openLocked(abs: string, key: Uint8Array | null): Promise<LockedRead | null> {
	if (!(await isLockedFile(abs))) return null;
	if (!key) throw lockedError();
	const { size } = await fsp.stat(abs);
	return {
		size: measure(size).plain,
		async *bytes(start, end) {
			const file = await fsp.open(abs, 'r');
			try { yield* piecesOf(file, size, key, start, end); } finally { await file.close(); }
		},
	};
}

/** A trove file's contents, a locked one opened with `key`. */
export async function readTroveFile(abs: string, key: Uint8Array | null): Promise<Buffer> {
	const locked = await openLocked(abs, key);
	if (!locked) return fsp.readFile(abs);
	const out: Buffer[] = [];
	for await (const b of locked.bytes(0, locked.size)) out.push(b);
	return Buffer.concat(out);
}

let rewrites = 0;

/**
 * Put what `write` writes in the place of the file at `abs`, whole or not at all. Refused if the file changed
 * meanwhile, so nothing saved to it by another app is lost.
 */
async function rewrite(abs: string, write: (from: fsp.FileHandle, size: number, to: fsp.FileHandle) => Promise<void>): Promise<void> {
	const tmp = path.join(path.dirname(abs), `.${path.basename(abs)}.${process.pid}.lock${++rewrites}.ragstone-tmp`);
	const from = await fsp.open(abs, 'r');
	try {
		const before = await from.stat();
		const to = await fsp.open(tmp, 'wx', before.mode);
		try {
			await write(from, before.size, to);
			await to.sync();
		} finally { await to.close(); }
		const now = await fsp.stat(abs);
		if (now.size !== before.size || now.mtimeMs !== before.mtimeMs || now.ino !== before.ino) throw new Error(`“${path.basename(abs)}” was changed by another app. Try again in a moment.`);
	} catch (e) {
		await from.close();
		await fsp.rm(tmp, { force: true }).catch(() => undefined);
		throw e;
	}
	// Closed first: Windows does not replace an open file.
	await from.close();
	try {
		await withRetry(() => fsp.rename(tmp, abs));
	} catch (e) {
		await fsp.rm(tmp, { force: true }).catch(() => undefined);
		throw e;
	}
}

/**
 * Lock the file at `abs` on disk (one already locked stays as it is). With `settled`, a file changed in the last
 * SETTLE_MS is left alone, and the answer is false.
 */
export async function lockFile(abs: string, key: Uint8Array, settled = false): Promise<boolean> {
	if (await isLockedFile(abs)) return true;
	if (settled) {
		const st = await fsp.stat(abs);
		if (Math.abs(Date.now() - Math.max(st.ctimeMs, st.mtimeMs)) < SETTLE_MS) return false;
	}
	await rewrite(abs, async (from, size, to) => {
		const salt = randomBytes(SALT);
		const own = keyFor(key, salt);
		await to.writeFile(Buffer.concat([MAGIC, salt]));
		const pieces = Math.max(1, Math.ceil(size / PIECE));
		for (let i = 0; i < pieces; i++) {
			const want = Math.min(PIECE, size - i * PIECE);
			const plain = await readAt(from, i * PIECE, want);
			if (plain.length !== want) throw new Error(`“${path.basename(abs)}” was changed by another app. Try again in a moment.`);
			await to.writeFile(sealPiece(own, i, i === pieces - 1, plain));
		}
	});
	return true;
}

/** Take the lock off the file at `abs` on disk: every piece is checked before the locked file is replaced. */
export async function unlockFile(abs: string, key: Uint8Array): Promise<void> {
	if (!(await isLockedFile(abs))) return;
	await rewrite(abs, async (from, size, to) => {
		for await (const b of piecesOf(from, size, key, 0, size)) await to.writeFile(b);
	});
}
