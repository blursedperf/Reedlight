import { describe, expect, it } from 'vitest';
import type { App } from '../src/app';
import type { HostBridge, HostFsEvent } from '../src/host';
import { MetadataCache } from '../src/metadata';
import { Vault } from '../src/vault';

/** A trove whose one note is deleted while its read is still on the way (a note made and removed at once). */
async function troveLosingANote() {
	let send: (events: HostFsEvent[]) => void = () => undefined;
	let fail: (e: Error) => void = () => undefined;
	const host = {
		vault: { path: '/Law', name: 'Law' },
		fs: {
			tree: async () => [{ path: 'Gone.md', type: 'file' as const, size: 4, mtime: 1, ctime: 1 }],
			read: () => new Promise<string>((_, reject) => { fail = reject; }),
		},
		onFsEvents: (cb: (events: HostFsEvent[]) => void) => { send = cb; },
	} as unknown as HostBridge;
	const vault = new Vault(host);
	await vault.load();
	return { vault, file: vault.getFileByPath('Gone.md')!, remove: () => send([{ path: 'Gone.md', stat: null }]), fail: (e: Error) => fail(e) };
}

describe('a note deleted while it waits to be read', () => {
	it('is dropped by the metadata cache, not reported as a failure', async () => {
		const { vault, file, remove, fail } = await troveLosingANote();
		const cache = new MetadataCache({ vault } as unknown as App);
		const update = cache.update(file);
		remove();
		await new Promise((r) => setTimeout(r, 0));
		fail(new Error('The file “Gone.md” couldn’t be opened because there is no such file.'));
		await expect(update).resolves.toBeUndefined();
		expect(cache.getFileCache(file)).toBeNull();
	});

	it('still fails when the note is there and cannot be read', async () => {
		const { file, fail, vault } = await troveLosingANote();
		const cache = new MetadataCache({ vault } as unknown as App);
		const update = cache.update(file);
		fail(new Error('Permission denied'));
		await expect(update).rejects.toThrow('Permission denied');
	});

	/** The app's own delete or rename, still on its way back from the disk when a read of the note fails. */
	async function troveWaitingOnTheDisk() {
		let finish: () => void = () => undefined;
		const waiting = () => new Promise<void>((r) => { finish = r; });
		const host = {
			vault: { path: '/Law', name: 'Law' },
			fs: {
				tree: async () => [{ path: 'Gone.md', type: 'file' as const, size: 4, mtime: 1, ctime: 1 }],
				read: async (path: string) => { if (path === 'Gone.md') throw new Error('no such file'); return 'Torts'; },
				remove: waiting,
				rename: waiting,
			},
			onFsEvents: () => undefined,
		} as unknown as HostBridge;
		const vault = new Vault(host);
		await vault.load();
		return { vault, file: vault.getFileByPath('Gone.md')!, finish: () => finish() };
	}

	it('is dropped when the read fails before the delete has come back', async () => {
		const { vault, file, finish } = await troveWaitingOnTheDisk();
		const cache = new MetadataCache({ vault } as unknown as App);
		const deleted = vault.delete(file);
		const update = cache.update(file);
		await new Promise((r) => setTimeout(r, 0));
		finish();
		await deleted;
		await expect(update).resolves.toBeUndefined();
	});

	it('is read under its new name when it was being renamed', async () => {
		const { vault, file, finish } = await troveWaitingOnTheDisk();
		const renamed = vault.rename(file, 'Kept.md');
		const read = vault.read(file);
		await new Promise((r) => setTimeout(r, 0));
		finish();
		await renamed;
		await expect(read).resolves.toBe('Torts');
	});
});
