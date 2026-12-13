/**
 * Windows refuses to rename over, or delete, a file another program holds open for a moment (an antivirus scan,
 * the search indexer, OneDrive, Reedlight's own file watcher) with EPERM, EACCES or EBUSY. Those clear in a moment,
 * so a save or delete that meets one waits and tries again rather than failing. Elsewhere, and for any other error,
 * the first failure stands.
 */

const PASSING = new Set(['EPERM', 'EACCES', 'EBUSY']);

/** Waits between tries, in milliseconds: about a second in all. */
export const RETRY_WAITS = [20, 40, 80, 160, 300, 400];

export async function withRetry<T>(
	op: () => Promise<T>,
	opts: { windows?: boolean; waits?: readonly number[]; sleep?: (ms: number) => Promise<unknown> } = {},
): Promise<T> {
	const windows = opts.windows ?? process.platform === 'win32';
	const waits = opts.waits ?? RETRY_WAITS;
	const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
	for (let i = 0; ; i++) {
		try {
			return await op();
		} catch (e) {
			const code = (e as NodeJS.ErrnoException | null)?.code;
			if (!windows || !code || !PASSING.has(code) || i >= waits.length) throw e;
			await sleep(waits[i]!);
		}
	}
}
