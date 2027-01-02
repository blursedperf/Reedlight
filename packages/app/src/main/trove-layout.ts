/**
 * The layout a trove starts with. Generic (the default): all planks in `.ragstone/planks.json` and non-citation
 * built-in plugins in `.ragstone/plugins.json`. Legal (AGLC4) and Legal (Bluebook): all planks (no planks file
 * needed), all built-in plugins plus their citation plugin, and a jurisdiction contract law assignment open beside
 * its live Word preview. A template: its planks there, and the folders its planks show.
 * A folder that already has a planks file keeps it, and then nothing is written or made.
 *
 * Kept free of Electron so it can be tested with plain Node.
 */
import { existsSync } from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { type TroveLayout, genericPlanks, layoutPluginsFile, parsePlanksConfig, safeFolders } from '../renderer/jetty/planks-model';
import { layoutWorkspaceFile, starterNotesForLayout } from '../renderer/starter-notes';
import { WELCOME_NOTE_NAME, todayIso, wantsWelcome, welcomeLayoutFile, welcomeNote } from '../renderer/welcome-note';

/** A saved template, as the page sends it: its planks file's text, and folders to make. */
export interface TemplateLayout { planks: unknown; folders?: unknown }

/** Whether a folder already has a config directory (`.ragstone`). */
export function hasTroveConfigDir(dir: string): boolean {
	return existsSync(path.join(dir, '.ragstone'));
}

export async function applyTroveLayout(dir: string, layout: TroveLayout | TemplateLayout): Promise<boolean> {
	if (layout !== 'generic' && (!layout || typeof layout !== 'object')) return false;
	const file = path.join(dir, '.ragstone', 'planks.json');
	if (existsSync(file)) return false;
	const template = typeof layout === 'object' ? layout : null;
	// The page's planks are read again here, so only what Ragstone understands is written.
	const planks = template ? parsePlanksConfig(typeof template.planks === 'string' ? template.planks : '') : genericPlanks();
	await fsp.mkdir(path.dirname(file), { recursive: true });
	await fsp.writeFile(file, JSON.stringify(planks, null, '\t'));
	for (const f of template ? safeFolders(template.folders) : []) {
		const abs = path.resolve(dir, f);
		if (abs.startsWith(path.resolve(dir) + path.sep)) await fsp.mkdir(abs, { recursive: true });
	}
	return true;
}

/** Write `name` into the trove's `.ragstone` folder unless it is already there. */
async function writeConfigOnce(dir: string, name: string, text: string): Promise<boolean> {
	if (existsSync(path.join(dir, '.ragstone', name))) return false;
	await fsp.mkdir(path.join(dir, '.ragstone'), { recursive: true });
	await fsp.writeFile(path.join(dir, '.ragstone', name), text);
	return true;
}

/** Write the starting plugins for `layout` into `.ragstone/plugins.json` when it has any; never over a plugins file. */
export function writeLayoutPlugins(dir: string, layout: TroveLayout): Promise<boolean> {
	const text = layoutPluginsFile(layout);
	return text ? writeConfigOnce(dir, 'plugins.json', text) : Promise.resolve(false);
}

/** A new Generic trove starts with its plugins turned on (GENERIC_PLUGINS); never over a plugins file. */
export function writeGenericPlugins(dir: string): Promise<boolean> {
	return writeLayoutPlugins(dir, 'generic');
}

/** A new trove opens at its starting workspace (welcome note, or contract assignment + Word preview); never over a saved layout. */
export function openStarterAtStart(dir: string, layout: TroveLayout): Promise<boolean> {
	return writeConfigOnce(dir, 'workspace.json', layoutWorkspaceFile(layout));
}

/** A new trove opens at its welcome note; never over a saved layout. */
export function openWelcomeAtStart(dir: string): Promise<boolean> {
	return writeConfigOnce(dir, 'workspace.json', welcomeLayoutFile());
}

/** Write the starter notes for `layout` when the folder has no notes at the top; never over existing files. */
export async function writeStarterNotes(dir: string, layout: TroveLayout, today = todayIso()): Promise<boolean> {
	const entries = await fsp.readdir(dir, { withFileTypes: true });
	if (!wantsWelcome(entries.filter((e) => e.isFile()).map((e) => e.name))) return false;
	let wrote = false;
	for (const note of starterNotesForLayout(layout, today)) {
		try {
			await fsp.writeFile(path.join(dir, note.name), note.content, { flag: 'wx' });
			wrote = true;
		} catch {
			// Never overwrite an existing file.
		}
	}
	return wrote;
}

/** A new trove's welcome note (welcome-note.ts), when its folder has no notes at the top; never over a file. */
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
