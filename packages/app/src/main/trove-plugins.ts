/**
 * Plugins kept in a trove (`.reedlight/plugins/<id>/`), which are programs from whoever wrote them. Each runs only once
 * the person approved it on this device, and the approval is for its files exactly as they were: it is kept as a hash of
 * them, so a plugin that is changed (by an update, or by someone else through sync) has to be approved again.
 *
 * Kept free of Electron so it can be tested with plain Node.
 */
import { createHash } from 'node:crypto';
import * as fsp from 'node:fs/promises';

/** The files of a plugin that Reedlight reads; nothing else in its folder is ever loaded. */
export const PLUGIN_FILES = ['manifest.json', 'main.js', 'styles.css'] as const;
export type PluginFile = (typeof PLUGIN_FILES)[number];

export interface TrovePlugin {
	manifest: { id: string; name?: unknown; [key: string]: unknown };
	/** The files' contents as they were hashed: what is served is these, never the disk read again. */
	files: Partial<Record<PluginFile, Buffer>>;
	hash: string;
}

/** Approved plugins: a trove's path, then a plugin's id, to the hash of the files approved. */
export type Approvals = Record<string, Record<string, string>>;

export function isPluginFile(name: string): name is PluginFile {
	return (PLUGIN_FILES as readonly string[]).includes(name);
}

/** Whether `id` can be a plugin's id, and so its folder's name. */
export function isPluginId(id: unknown): id is string {
	return typeof id === 'string' && /^[a-z0-9][a-z0-9_.-]*$/i.test(id);
}

/** One hash of a plugin's files. Each goes in with its name and length, so no two sets of files share one. */
export function hashPlugin(files: TrovePlugin['files']): string {
	const h = createHash('sha256');
	for (const name of PLUGIN_FILES) {
		const data = files[name];
		h.update(`${name}:${data ? data.length : 'none'}\n`);
		if (data) h.update(data);
	}
	return h.digest('hex');
}

/**
 * Read the plugin in a trove's plugins folder called `folder`, or null if it is not one (no manifest with an id, or no
 * main.js). `resolve` turns a trove path into a real one and refuses any that leaves the trove.
 */
export async function readTrovePlugin(folder: string, resolve: (rel: string) => Promise<string>): Promise<TrovePlugin | null> {
	const files: TrovePlugin['files'] = {};
	try {
		for (const name of PLUGIN_FILES) {
			const abs = await resolve(`.reedlight/plugins/${folder}/${name}`);
			try {
				files[name] = await fsp.readFile(abs);
			} catch (e) {
				// Only styles.css may be missing; one that is there but cannot be read is not the same as none.
				if (name !== 'styles.css' || (e as NodeJS.ErrnoException).code !== 'ENOENT') return null;
			}
		}
		const manifest = JSON.parse(files['manifest.json']!.toString('utf8')) as TrovePlugin['manifest'] | null;
		if (!manifest || typeof manifest.id !== 'string') return null;
		return { manifest, files, hash: hashPlugin(files) };
	} catch {
		return null;
	}
}

/**
 * Whether restricted mode is off in a trove, going by the settings: `outside` has each trove where the person turned it
 * off, by path, as true. Anything else, a trove not in it or a setting not as expected, is restricted.
 */
export function outsideAllowed(outside: unknown, trove: string): boolean {
	return !!outside && typeof outside === 'object' && Object.hasOwn(outside, trove) && (outside as Record<string, unknown>)[trove] === true;
}

/** The troves with restricted mode off, with one added (`allowed`) or taken away. */
export function withOutside(outside: unknown, trove: string, allowed: boolean): Record<string, true> {
	const troves = outside && typeof outside === 'object' ? Object.keys(outside).filter((t) => t !== trove && outsideAllowed(outside, t)) : [];
	if (allowed) troves.push(trove);
	return Object.fromEntries(troves.map((t) => [t, true as const]));
}

/** The approvals without any for one trove. */
export function withoutApprovals(approvals: unknown, trove: string): Approvals {
	const all = { ...(approvals && typeof approvals === 'object' ? approvals as Approvals : {}) };
	delete all[trove];
	return all;
}

/** The hash approved for a plugin in a trove, or null. `approvals` is as the settings file has it, so anything. */
export function approvedHash(approvals: unknown, trove: string, id: string): string | null {
	const hash = (approvals as Partial<Approvals> | null | undefined)?.[trove]?.[id];
	return typeof hash === 'string' ? hash : null;
}

/** Whether a plugin may run: approved as it is now, never approved, or changed since. */
export function approvalOf(approvals: unknown, trove: string, plugin: TrovePlugin): 'approved' | 'new' | 'changed' {
	const hash = approvedHash(approvals, trove, plugin.manifest.id);
	return hash === null ? 'new' : hash === plugin.hash ? 'approved' : 'changed';
}

/** The approvals with one set, or taken away (`hash` null). */
export function withApproval(approvals: unknown, trove: string, id: string, hash: string | null): Approvals {
	const all = { ...(approvals && typeof approvals === 'object' ? approvals as Approvals : {}) };
	const own = { ...all[trove] };
	if (hash === null) delete own[id];
	else own[id] = hash;
	if (Object.keys(own).length) all[trove] = own;
	else delete all[trove];
	return all;
}

/** Text for the system's dialog: one short line, with nothing in it that could rearrange the question. */
export function dialogLine(text: string): string {
	const line = text.replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim();
	return line.length > 60 ? `${line.slice(0, 60)}…` : line;
}

/** A plugin's name for the system's dialog. */
export function dialogName(plugin: TrovePlugin): string {
	const { id, name } = plugin.manifest;
	const short = typeof name === 'string' ? dialogLine(name) : '';
	return short && short !== id ? `${short} (${id.slice(0, 60)})` : id.slice(0, 60);
}
