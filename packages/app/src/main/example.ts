/**
 * Installing the example trove (built into dist/example-trove) where the user can find it: a folder
 * "Reedlight example" in their Documents. A copy made earlier is opened again as it is, with the user's changes, unless the
 * app has a newer version of the example (`version` in its marker): then the old copy is left alone and the new one
 * copied beside it, under the next free name. A folder of that name that is not the example is left alone too.
 *
 * Kept free of Electron so it can be tested with plain Node.
 */
import { existsSync } from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';

export const EXAMPLE_NAME = 'Reedlight example';
/** The file that marks a folder as Reedlight's example trove. */
export const EXAMPLE_MARKER = path.join('.reedlight', 'example.json');

const hasMarker = (dir: string) => existsSync(path.join(dir, EXAMPLE_MARKER));

/** The version of the example in `dir`: its marker's `version`, 1 for a marker without one, 0 for no example. */
export async function exampleVersion(dir: string): Promise<number> {
	const text = await fsp.readFile(path.join(dir, EXAMPLE_MARKER), 'utf8').catch(() => null);
	if (text === null) return 0;
	try {
		const v = (JSON.parse(text) as { version?: unknown }).version;
		return typeof v === 'number' && v >= 1 ? v : 1;
	} catch {
		return 1;
	}
}

/** Copy the example from `source` into `parent` (unless a copy is there already); returns its folder. */
export async function installExample(source: string, parent: string): Promise<string> {
	if (!hasMarker(source)) throw new Error('The example trove is missing from this installation');
	const current = await exampleVersion(source);
	/** A copy to open again: one of this version or newer. */
	const reusable = async (dir: string) => hasMarker(dir) && (await exampleVersion(dir)) >= current;
	for (let n = 1; n <= 99; n++) {
		const dest = path.join(parent, n === 1 ? EXAMPLE_NAME : `${EXAMPLE_NAME} ${n}`);
		if (existsSync(dest)) {
			if (await reusable(dest)) return dest;
			continue;
		}
		await fsp.mkdir(parent, { recursive: true });
		await fsp.cp(source, dest, { recursive: true, errorOnExist: true, force: false });
		return dest;
	}
	throw new Error(`Too many folders called "${EXAMPLE_NAME}"`);
}
