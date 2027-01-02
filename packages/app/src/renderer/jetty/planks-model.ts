/**
 * Your own Jetty planks, and how all the planks are arranged: kept in `.ragstone/planks.json`.
 *
 *   {
 *     "planks": [
 *       { "id": "my-week", "title": "My week", "icon": "calendar",
 *         "elements": [
 *           { "type": "notes", "rule": { "kind": "tag", "tag": "week" } },
 *           { "type": "commands", "commands": ["app:new-note", "media:insert-timestamp"] },
 *           { "type": "files", "folder": "Torts" },
 *           { "type": "section", "plank": "core:outline" }
 *         ] }
 *     ],
 *     "order": ["core:outline", "custom:my-week", "core:cite"],
 *     "hidden": ["core:cite"]
 *   }
 *
 * Pure (no app, no DOM): parsing and describing, tested on their own. custom-planks.ts draws and edits them.
 */

export type NoteRule =
	| { kind: 'folder'; folder: string }
	| { kind: 'tag'; tag: string }
	| { kind: 'recent' }
	| { kind: 'pinned' }
	| { kind: 'search'; query: string };

export type PlankElement =
	| { type: 'commands'; title?: string; commands: string[] }
	| { type: 'files'; title?: string; folder: string }
	| { type: 'notes'; title?: string; rule: NoteRule; limit?: number }
	| { type: 'section'; title?: string; plank: string };

export interface CustomPlank { id: string; title: string; icon?: string; elements: PlankElement[] }

export interface PlanksConfig { planks: CustomPlank[]; order: string[]; hidden: string[] }

/** The id a custom plank has in the Jetty. */
export const plankId = (p: { id: string }): string => `custom:${p.id}`;

const str = (v: unknown): v is string => typeof v === 'string';

function parseRule(v: unknown): NoteRule | null {
	if (!v || typeof v !== 'object') return null;
	const r = v as Record<string, unknown>;
	switch (r.kind) {
		case 'folder': return str(r.folder) ? { kind: 'folder', folder: r.folder } : null;
		case 'tag': return str(r.tag) && r.tag.replace(/^#/, '') ? { kind: 'tag', tag: r.tag.replace(/^#/, '') } : null;
		case 'recent': return { kind: 'recent' };
		case 'pinned': return { kind: 'pinned' };
		case 'search': return str(r.query) && r.query.trim() ? { kind: 'search', query: r.query.trim() } : null;
		default: return null;
	}
}

function parseElement(v: unknown): PlankElement | null {
	if (!v || typeof v !== 'object') return null;
	const e = v as Record<string, unknown>;
	const title = str(e.title) && e.title.trim() ? { title: e.title.trim() } : {};
	switch (e.type) {
		case 'commands': return Array.isArray(e.commands) ? { type: 'commands', ...title, commands: e.commands.filter(str) } : null;
		case 'files': return { type: 'files', ...title, folder: str(e.folder) ? e.folder.replace(/^\/+|\/+$/g, '') : '' };
		case 'notes': {
			const rule = parseRule(e.rule);
			if (!rule) return null;
			const limit = typeof e.limit === 'number' && e.limit > 0 ? Math.floor(e.limit) : undefined;
			return { type: 'notes', ...title, rule, ...(limit ? { limit } : {}) };
		}
		case 'section': return str(e.plank) && !e.plank.startsWith('custom:') ? { type: 'section', ...title, plank: e.plank } : null;
		default: return null;
	}
}

/** Read the file's JSON. Anything not understood is left out rather than failing the rest. */
export function parsePlanksConfig(json: string): PlanksConfig {
	const out: PlanksConfig = { planks: [], order: [], hidden: [] };
	let data: unknown;
	try { data = JSON.parse(json); } catch { return out; }
	if (!data || typeof data !== 'object' || Array.isArray(data)) return out;
	const d = data as Record<string, unknown>;
	const seen = new Set<string>();
	for (const p of Array.isArray(d.planks) ? d.planks : []) {
		if (!p || typeof p !== 'object') continue;
		const q = p as Record<string, unknown>;
		if (!str(q.id) || !/^[a-z0-9][a-z0-9-]*$/.test(q.id) || seen.has(q.id) || !str(q.title) || !q.title.trim()) continue;
		seen.add(q.id);
		out.planks.push({
			id: q.id, title: q.title.trim(), ...(str(q.icon) && q.icon ? { icon: q.icon } : {}),
			elements: (Array.isArray(q.elements) ? q.elements : []).map(parseElement).filter((e): e is PlankElement => !!e),
		});
	}
	out.order = Array.isArray(d.order) ? [...new Set(d.order.filter(str))] : [];
	out.hidden = Array.isArray(d.hidden) ? [...new Set(d.hidden.filter(str))] : [];
	return out;
}

/** An id for a new plank called `title`, not already used. */
export function newPlankId(title: string, taken: string[]): string {
	const base = title.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'plank';
	let id = base;
	for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
	return id;
}

/** What a note-list rule shows, in words ("Notes tagged #week"). */
export function describeRule(r: NoteRule): string {
	switch (r.kind) {
		case 'folder': return r.folder ? `Notes in ${r.folder.replace(/\//g, ' › ')}` : 'Notes at the top of the trove';
		case 'tag': return `Notes tagged #${r.tag}`;
		case 'recent': return 'Recent notes';
		case 'pinned': return 'Pinned notes';
		case 'search': return `Notes matching “${r.query}”`;
	}
}

/** An element's heading in the plank: its own title, or one made from what it shows. */
export function elementHeading(e: PlankElement, plankTitle: (id: string) => string | null): string {
	if (e.title) return e.title;
	switch (e.type) {
		case 'commands': return 'Commands';
		case 'files': return e.folder ? e.folder.split('/').pop()! : 'Files';
		case 'notes': return describeRule(e.rule);
		case 'section': return plankTitle(e.plank) ?? e.plank;
	}
}

/** One line about an element, for the editor's list ("3 commands", "File tree: Torts"). */
export function describeElement(e: PlankElement, plankTitle: (id: string) => string | null): string {
	switch (e.type) {
		case 'commands': return `Commands: ${e.commands.length} ${e.commands.length === 1 ? 'command' : 'commands'}`;
		case 'files': return `File tree: ${e.folder ? e.folder.replace(/\//g, ' › ') : 'the whole trove'}`;
		case 'notes': return `Note list: ${describeRule(e.rule)}${e.limit ? ` (up to ${e.limit})` : ''}`;
		case 'section': return `Section: ${plankTitle(e.plank) ?? e.plank}`;
	}
}

/** Move item `i` of `list` by `by` places (clamped); a new array. */
export function moveItem<T>(list: T[], i: number, by: number): T[] {
	const out = [...list];
	const j = Math.max(0, Math.min(out.length - 1, i + by));
	if (i < 0 || i >= out.length || i === j) return out;
	const [x] = out.splice(i, 1);
	out.splice(j, 0, x!);
	return out;
}

/** Layouts a new trove can start with: Generic (the default), Legal (AGLC4) or Legal (Bluebook). */
export type TroveLayout = 'generic' | 'legal-aglc4' | 'legal-bluebook';

/**
 * The plugins a new Generic trove starts with turned on: every built-in one but the citation plugins, AGLC4 and Bluebook
 * (held to the plugins there are by layouts.test.ts).
 */
export const GENERIC_PLUGINS = ['tasks', 'daily-planner', 'database', 'pomodoro-flashcards', 'whole-tree-search'];

/** The plugins a new Legal (AGLC4) trove starts with turned on: every non-citation built-in plugin plus AGLC4 Citations. */
export const LEGAL_AGLC4_PLUGINS = [...GENERIC_PLUGINS, 'aglc-citations'];

/** The plugins a new Legal (Bluebook) trove starts with turned on: every non-citation built-in plugin plus Bluebook Citations. */
export const LEGAL_BLUEBOOK_PLUGINS = [...GENERIC_PLUGINS, 'bluebook-citations'];

/** Whether `v` is one of the built-in new-trove layouts. */
export function isTroveLayout(v: unknown): v is TroveLayout {
	return v === 'generic' || v === 'legal-aglc4' || v === 'legal-bluebook';
}

/** The starting plugins for a built-in layout (`.ragstone/plugins.json`). */
export function layoutPlugins(layout: TroveLayout): string[] {
	switch (layout) {
		case 'generic': return GENERIC_PLUGINS;
		case 'legal-aglc4': return LEGAL_AGLC4_PLUGINS;
		case 'legal-bluebook': return LEGAL_BLUEBOOK_PLUGINS;
	}
}

/** The `.ragstone/plugins.json` text for a built-in layout. */
export function layoutPluginsFile(layout: TroveLayout): string {
	return JSON.stringify(layoutPlugins(layout), null, '\t');
}

/** A new Generic trove's plugins file (`.ragstone/plugins.json`): the plugins it starts with turned on. */
export function genericPluginsFile(): string {
	return JSON.stringify(GENERIC_PLUGINS, null, '\t');
}

/**
 * The Generic layout: all built-in planks shown (none hidden), starting with Trove, Daily, Tasks, Flashcards,
 * Properties, Outline, Authorities, Cite and Layout.
 */
export function genericPlanks(): PlanksConfig {
	return {
		planks: [],
		order: ['core:trove', 'daily-planner:daily', 'tasks:tasks', 'pomodoro-flashcards:flashcards', 'database:properties', 'core:outline', 'core:authorities', 'core:cite', 'core:layout'],
		hidden: [],
	};
}

// -------------------------------------------------------------------------------------------------
// Trove templates: a trove's planks, saved by name to start new troves with

/**
 * A plank setup saved from a trove ("Save planks as trove template…"), offered after Legal and Generic
 * when a trove is created. Kept in the app's settings (`troveTemplates`), not in any trove.
 */
export interface TroveTemplate { name: string; planks: PlanksConfig }

/** The most templates kept, and the longest name. */
export const MAX_TEMPLATES = 50;
const MAX_NAME = 80;
/** The most folders a template makes in a new trove. */
const MAX_FOLDERS = 100;

/** Read the setting. Anything not understood is left out; names are unique (case ignored), the first kept. */
export function parseTemplates(v: unknown): TroveTemplate[] {
	const out: TroveTemplate[] = [];
	for (const t of Array.isArray(v) ? v : []) {
		if (!t || typeof t !== 'object') continue;
		const r = t as Record<string, unknown>;
		const name = str(r.name) ? r.name.trim().slice(0, MAX_NAME) : '';
		if (!name || out.some((o) => o.name.toLowerCase() === name.toLowerCase())) continue;
		out.push({ name, planks: parsePlanksConfig(JSON.stringify(r.planks ?? {})) });
		if (out.length >= MAX_TEMPLATES) break;
	}
	return out;
}

/** The list with `t` in it: replacing one of the same name (case ignored) where it was, or added at the end. */
export function withTemplate(list: TroveTemplate[], t: TroveTemplate): TroveTemplate[] {
	const i = list.findIndex((o) => o.name.toLowerCase() === t.name.toLowerCase());
	return i < 0 ? [...list, t] : list.map((o, j) => (j === i ? t : o));
}

/**
 * Folders, as trove paths, that are safe to make in a new trove: relative, no "." or ".." parts, nothing hidden
 * (".ragstone"), no backslashes or drive letters. Others are left out.
 */
export function safeFolders(v: unknown): string[] {
	const out: string[] = [];
	for (const f of Array.isArray(v) ? v : []) {
		if (!str(f)) continue;
		const p = f.replace(/^\/+|\/+$/g, '');
		if (!p || p.length > 500 || /[\\:\0]/.test(p) || f.startsWith('/')) continue;
		if (p.split('/').some((s) => !s.trim() || s.startsWith('.'))) continue;
		if (!out.includes(p)) out.push(p);
		if (out.length >= MAX_FOLDERS) break;
	}
	return out;
}

/** The folders a setup's planks show (file trees, notes in a folder): made in a new trove so they are not empty. */
export function templateFolders(cfg: PlanksConfig): string[] {
	const folders: string[] = [];
	for (const p of cfg.planks) {
		for (const e of p.elements) {
			if (e.type === 'files' && e.folder) folders.push(e.folder);
			if (e.type === 'notes' && e.rule.kind === 'folder' && e.rule.folder) folders.push(e.rule.folder);
		}
	}
	return safeFolders(folders);
}

/** One line about a template, for the list it is chosen from ("Your planks: My week, Torts · 2 hidden · makes 1 folder"). */
export function describeTemplate(t: TroveTemplate): string {
	const parts: string[] = [];
	const own = t.planks.planks.map((p) => p.title);
	parts.push(own.length ? `Your planks: ${own.join(', ')}` : 'The built-in planks');
	if (t.planks.hidden.length) parts.push(`${t.planks.hidden.length} hidden`);
	const n = templateFolders(t.planks).length;
	if (n) parts.push(`makes ${n} ${n === 1 ? 'folder' : 'folders'}`);
	return parts.join(' · ');
}
