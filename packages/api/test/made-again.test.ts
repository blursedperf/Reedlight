import { describe, expect, it } from 'vitest';
import type { HostBridge, HostEntry, HostFsEvent } from '../src/host';
import { Vault } from '../src/vault';

/** A trove on a pretend disk, with the reports a host sends of it. */
async function trove() {
	const disk = new Map<string, HostEntry>();
	let send: (events: HostFsEvent[]) => void = () => undefined;
	let clock = 100;
	/** What the next look at the whole disk finds, when it was taken earlier. */
	let earlier: HostEntry[] | null = null;
	const host = {
		vault: { path: '/v', name: 'Vault' },
		fs: {
			tree: async () => earlier ?? [...disk.values()],
			stat: async (path: string) => disk.get(path) ?? null,
			write: async (path: string, data: string) => {
				const e: HostEntry = { path, type: 'file', size: data.length, mtime: ++clock, ctime: clock };
				disk.set(path, e);
				return e;
			},
			remove: async (path: string) => { disk.delete(path); },
		},
		onFsEvents: (cb: (events: HostFsEvent[]) => void) => { send = cb; },
	} as unknown as HostBridge;
	const vault = new Vault(host);
	await vault.load();
	const gone = async (path: string) => { send([{ path, stat: null }]); await new Promise((r) => setTimeout(r, 0)); };
	const there = async (path: string) => { send([{ path, stat: { type: 'file', size: 4, mtime: 1, ctime: 1 } }]); await new Promise((r) => setTimeout(r, 0)); };
	return { vault, disk, gone, there, lookEarlier: (e: HostEntry[]) => { earlier = e; } };
}

describe('a note deleted and made again as the disk is looked at', () => {
	it('is kept when the report that it went comes after it is back', async () => {
		const { vault, gone } = await trove();
		await vault.delete(await vault.create('Today.md', 'first'));
		const again = await vault.create('Today.md', 'second');
		await gone('Today.md');
		expect(vault.getFileByPath('Today.md')).toBe(again);
	});

	it('is kept by a look at the whole trove taken before it was back', async () => {
		const { vault, lookEarlier } = await trove();
		const note = await vault.create('Today.md', 'text');
		lookEarlier([]);
		expect((await vault.rescan()).removed).toBe(0);
		expect(vault.getFileByPath('Today.md')).toBe(note);
	});

	it('goes when it really has gone', async () => {
		const { vault, disk, gone } = await trove();
		await vault.create('Today.md', 'text');
		disk.delete('Today.md');
		await gone('Today.md');
		expect(vault.getFileByPath('Today.md')).toBeNull();
	});

	it('does not come back when a report that it was there comes after it went, but does when it is there', async () => {
		const { vault, disk, there } = await trove();
		await vault.delete(await vault.create('Old.md', 'text'));
		await there('Old.md');
		expect(vault.getFileByPath('Old.md')).toBeNull();
		disk.set('Old.md', { path: 'Old.md', type: 'file', size: 4, mtime: 1, ctime: 1 });
		await there('Old.md');
		expect(vault.getFileByPath('Old.md')).not.toBeNull();
	});
});
