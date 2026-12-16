/**
 * Installing the example pond (built into dist/example-homebase) where the user can find it: a folder
 * "Fen example" in their Documents. A copy made earlier is opened again as it is, with the user's changes, unless the
 * app has a newer version of the example (`version` in its marker): then the old copy is left alone and the new one
 * copied beside it, under the next free name. A folder of that name that is not the example is left alone too. An
 * "Obiterism example", "Caselore example", "Docketeer example" or "Quire example" made before the app was renamed is
 * opened again on the same terms.
 *
 * Kept free of Electron so it can be tested with plain Node.
 */
import { existsSync } from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';

export const EXAMPLE_NAME = 'Reedlight example';
/** The example's folder under the app's earlier names, newest first. */
export const LEGACY_EXAMPLE_NAMES = ['Fen example', 'Obiterism example', 'Caselore example', 'Docketeer example', 'Quire example'];
/** The file that marks a folder as Fen's example homebase. */
export const EXAMPLE_MARKER = path.join('.fen', 'example.json');
/** Earlier marker paths, kept so existing example copies are recognised. */
export const LEGACY_EXAMPLE_MARKERS = [path.join('.obiterism', 'example.json'), path.join('.quire', 'example.json')];

const hasMarker = (dir: string) => [EXAMPLE_MARKER, ...LEGACY_EXAMPLE_MARKERS].some((m) => existsSync(path.join(dir, m)));

/** The version of the example in `dir`: its marker's `version`, 1 for a marker without one, 0 for no example. */
export async function exampleVersion(dir: string): Promise<number> {
	for (const m of [EXAMPLE_MARKER, ...LEGACY_EXAMPLE_MARKERS]) {
		const text = await fsp.readFile(path.join(dir, m), 'utf8').catch(() => null);
		if (text === null) continue;
		try {
			const v = (JSON.parse(text) as { version?: unknown }).version;
			return typeof v === 'number' && v >= 1 ? v : 1;
		} catch {
			return 1;
		}
	}
	return 0;
}

/** Copy the example from `source` into `parent` (unless a copy is there already); returns its folder. */
export async function installExample(source: string, parent: string): Promise<string> {
	if (!hasMarker(source)) throw new Error('The example pond is missing from this installation');
	const current = await exampleVersion(source);
	/** A copy to open again: one of this version or newer. */
	const reusable = async (dir: string) => hasMarker(dir) && (await exampleVersion(dir)) >= current;
	if (!hasMarker(path.join(parent, EXAMPLE_NAME))) {
		for (const n of LEGACY_EXAMPLE_NAMES) if (await reusable(path.join(parent, n))) return path.join(parent, n);
	}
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
