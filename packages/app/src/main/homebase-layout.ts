/**
 * The layout a homebase starts with. Generic (the default): its panels (see genericPanels) in `.fen/panels.json`.
 * Legal: nothing to write (all built-in panels shown). A template: its panels there, and the folders its panels show.
 * A folder that already has a panels file keeps it, and then nothing is written or made.
 *
 * Kept free of Electron so it can be tested with plain Node.
 */
import { existsSync } from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { type HomebaseLayout, genericPanels, genericPluginsFile, parsePanelsConfig, safeFolders } from '../renderer/docket/panels-model';
import { WELCOME_NOTE_NAME, todayIso, wantsWelcome, welcomeLayoutFile, welcomeNote } from '../renderer/welcome-note';

/** A saved template, as the page sends it: its panels file's text, and folders to make. */
export interface TemplateLayout { panels: unknown; folders?: unknown }

/** Whether a folder already has a config directory (`.fen`). */
export function hasHomebaseConfigDir(dir: string): boolean {
	return existsSync(path.join(dir, '.fen'));
}

export async function applyHomebaseLayout(dir: string, layout: HomebaseLayout | TemplateLayout): Promise<boolean> {
	if (layout !== 'generic' && (!layout || typeof layout !== 'object')) return false;
	const file = path.join(dir, '.fen', 'panels.json');
	if (existsSync(file)) return false;
	const template = typeof layout === 'object' ? layout : null;
	// The page's panels are read again here, so only what Fen understands is written.
	const panels = template ? parsePanelsConfig(typeof template.panels === 'string' ? template.panels : '') : genericPanels();
	await fsp.mkdir(path.dirname(file), { recursive: true });
	await fsp.writeFile(file, JSON.stringify(panels, null, '\t'));
	for (const f of template ? safeFolders(template.folders) : []) {
		const abs = path.resolve(dir, f);
		if (abs.startsWith(path.resolve(dir) + path.sep)) await fsp.mkdir(abs, { recursive: true });
	}
	return true;
}

/** Write `name` into the pond's `.fen` folder unless it is already there. */
async function writeConfigOnce(dir: string, name: string, text: string): Promise<boolean> {
	if (existsSync(path.join(dir, '.fen', name))) return false;
	await fsp.mkdir(path.join(dir, '.fen'), { recursive: true });
	await fsp.writeFile(path.join(dir, '.fen', name), text);
	return true;
}

/** A new Generic pond starts with Tasks and Daily Planner turned on (GENERIC_PLUGINS); never over a plugins file. */
export function writeGenericPlugins(dir: string): Promise<boolean> {
	return writeConfigOnce(dir, 'plugins.json', genericPluginsFile());
}

/** A new pond opens at its welcome note; never over a saved layout. */
export function openWelcomeAtStart(dir: string): Promise<boolean> {
	return writeConfigOnce(dir, 'workspace.json', welcomeLayoutFile());
}

/** A new pond's welcome note (welcome-note.ts), when its folder has no notes at the top; never over a file. */
export async function writeWelcomeNote(dir: string, today = todayIso()): Promise<boolean> {
	const entries = await fsp.readdir(dir, { withFileTypes: true });
	if (!wantsWelcome(entries.filter((e) => e.isFile()).map((e) => e.name))) return false;
	try {
		await fsp.writeFile(path.join(dir, WELCOME_NOTE_NAME), welcomeNote(today), { flag: 'wx' });
		return true;
	} catch {
		return false;
	}
}
