import { describe, expect, it } from 'vitest';
import { withRetry } from '../src/main/retry';

const failing = (codes: (string | null)[]) => {
	let n = 0;
	const op = async () => {
		const code = codes[n++];
		if (code === undefined || code === null) return 'done';
		throw Object.assign(new Error(code), { code });
	};
	return { op, tries: () => n };
};
const sleep = async () => undefined;

describe('withRetry', () => {
	it('tries again on Windows while the file is held', async () => {
		const f = failing(['EPERM', 'EBUSY', 'EACCES', null]);
		await expect(withRetry(f.op, { windows: true, sleep })).resolves.toBe('done');
		expect(f.tries()).toBe(4);
	});
	it('gives up after its waits, with the last error', async () => {
		const f = failing(['EPERM', 'EPERM', 'EPERM', 'EPERM']);
		await expect(withRetry(f.op, { windows: true, waits: [1, 1], sleep })).rejects.toMatchObject({ code: 'EPERM' });
		expect(f.tries()).toBe(3);
	});
	it('does not retry other errors, or anywhere but Windows', async () => {
		const missing = failing(['ENOENT', null]);
		await expect(withRetry(missing.op, { windows: true, sleep })).rejects.toMatchObject({ code: 'ENOENT' });
		expect(missing.tries()).toBe(1);
		const mac = failing(['EPERM', null]);
		await expect(withRetry(mac.op, { windows: false, sleep })).rejects.toMatchObject({ code: 'EPERM' });
		expect(mac.tries()).toBe(1);
	});
});
