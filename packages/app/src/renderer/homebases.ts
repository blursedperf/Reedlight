/**
 * Switching homebases: one list in the Docket (Mod+Shift+O, or the homebase's name in the status bar) of the
 * recent homebases, then opening a folder, creating one, and the example homebase. A homebase whose folder
 * has gone is marked as missing; "Remove a homebase from this list" takes entries off without touching folders.
 *
 * Templates: "Save this homebase's panels as a template…" keeps its Docket panels (`.quire/panels.json`) by name in the
 * app's settings; creating a homebase then offers them after Legal and Generic.
 */
import { type App, type HostBridge, Notice, type SearchResult, formatHotkey, setIcon } from '@fen/api';
import type { Docket } from './docket/docket';
import { ConfirmModal, NameModal } from './dialogs';
import { type HomebaseTemplate, MAX_TEMPLATES, describeTemplate, parsePanelsConfig, parseTemplates, templateFolders, withTemplate } from './docket/panels-model';

type Recent = Awaited<ReturnType<App['host']['app']['recentVaults']>>[number];

const docketOf = (app: App) => (app as unknown as { docketUI?: Docket }).docketUI ?? null;

/** "~/Documents/Torts" for a path in the home folder, as written otherwise. */
export function shortPath(p: string, home: string | null): string {
	return home && (p === home || p.startsWith(`${home}/`) || p.startsWith(`${home}\\`)) ? `~${p.slice(home.length)}` : displayLocation(p);
}

/**
 * A pond's place as shown. On iPhone and iPad a pond is known by where Files shows it ("iCloud Drive/Fen/Torts"),
 * written down before the app became Reedlight; the app's folder is shown by its name now, and the saved place kept.
 */
export function displayLocation(p: string): string {
	return p.replace(/^(iCloud Drive|On My iPhone|On My iPad)\/Fen(?=\/|$)/, '$1/Reedlight');
}

function homeOf(recents: Recent[], current: string | null): string | null {
	const m = /^(\/home\/[^/]+|\/Users\/[^/]+|[A-Za-z]:\\Users\\[^\\]+)/.exec(current ?? recents[0]?.path ?? '');
	return m ? m[1]! : null;
}

/** Open the homebase at `path`, saying so if its folder has gone (and taking it off the list). */
export async function openHomebase(app: App, r: Pick<Recent, 'path' | 'name'>): Promise<void> {
	if (await app.host.app.openVault(r.path)) return;
	new Notice(`The folder for “${r.name}” is not there any more (${r.path}). It has been taken off the list.`);
	await app.host.app.forgetVault?.(r.path);
}

let followUpRescan: ReturnType<typeof setTimeout> | null = null;

function formatRescanChanges(diff: { added: number; modified: number; removed: number }): string {
	const parts: string[] = [];
	if (diff.added) parts.push(`${diff.added} added`);
	if (diff.modified) parts.push(`${diff.modified} updated`);
	if (diff.removed) parts.push(`${diff.removed} removed`);
	return parts.join(', ');
}

/**
 * Soft-nudge cloud sync (writing a Windows-only hidden marker on win32) and hydrate text/config files for the
 * current homebase or a chosen one. For the current homebase, also rescans disk for changes the watcher missed.
 */
export async function refreshHomebase(app: App, target?: Pick<Recent, 'path' | 'name'>): Promise<void> {
	if (!app.host.app.refreshVault) return;
	const current = app.host.vault;
	const isCurrent = !target || (!!current && target.path === current.path);
	const name = isCurrent ? (current?.name ?? 'this pond') : target.name;
	const res = await app.host.app.refreshVault(isCurrent ? undefined : target.path);
	if (!res.ok) {
		new Notice(`Could not refresh “${name}”: its folder could not be reached.`);
		return;
	}
	const count = `${res.filesChecked} file${res.filesChecked === 1 ? '' : 's'}`;
	const failed = res.failed ? ` (${res.failed} could not be read)` : '';
	if (isCurrent) {
		const diff = await app.vault.rescan();
		const changes = formatRescanChanges(diff);
		if (changes) {
			new Notice(`${res.nudged ? 'Nudged sync and refreshed' : 'Refreshed'} “${name}” (${changes}).${failed}`);
		} else if (res.nudged) {
			new Notice(`Nudged sync for “${name}” (${count} checked). Changes from iCloud may take a few seconds to arrive.${failed}`);
		} else {
			new Notice(`“${name}” is up to date (${count} checked).${failed}`);
		}
		// After a Windows nudge, iCloud Drive can take a few seconds to pull remote edits; rescan once more quietly.
		if (res.nudged) {
			if (followUpRescan) clearTimeout(followUpRescan);
			followUpRescan = setTimeout(() => { followUpRescan = null; void app.vault.rescan(); }, 3000);
		}
		return;
	}
	if (res.nudged) {
		new Notice(`Nudged sync for “${name}” (${count} checked).${failed}`);
	} else {
		new Notice(`Checked “${name}” (${count}).${failed}`);
	}
}

/** Pick any homebase (current or recent/cloud) to nudge and refresh without switching to it. */
export async function showRefreshPicker(app: App): Promise<void> {
	if (!app.host.app.refreshVault) return;
	const docket = docketOf(app);
	if (!docket) { void refreshHomebase(app); return; }
	const recents = await app.host.app.recentVaults();
	const current = app.host.vault;
	const home = homeOf(recents, current?.path ?? null);
	const items: SearchResult[] = [];
	if (current) {
		items.push({
			id: 'refresh:current', type: 'Ponds', icon: 'refresh-cw', title: current.name,
			detail: `This pond · ${shortPath(current.path, home)}`,
			open: () => { void refreshHomebase(app); },
		});
	}
	for (const r of recents) {
		if (r.missing || r.path === current?.path) continue;
		items.push({
			id: `refresh:${r.path}`, type: 'Ponds', icon: 'refresh-cw', title: r.name,
			detail: shortPath(r.path, home),
			open: () => { void refreshHomebase(app, r); },
		});
	}
	if (!items.length) { new Notice('There are no ponds to refresh.'); return; }
	docket.showList('Refresh a pond', items);
}

/** The items of the switcher: recent homebases (this one first), then the other ways to open one. */
export async function switcherItems(app: App): Promise<SearchResult[]> {
	const recents = await app.host.app.recentVaults();
	const current = app.host.vault?.path ?? null;
	const home = homeOf(recents, current);
	const items: SearchResult[] = [];
	const others = recents.filter((r) => r.path !== current);
	for (const r of others) {
		items.push({
			id: `homebase:${r.path}`, type: 'Recent ponds', icon: r.missing ? 'folder-x' : 'house',
			title: r.name, detail: r.missing ? `Not found · ${shortPath(r.path, home)}` : shortPath(r.path, home),
			open: () => { void openHomebase(app, r); },
		});
	}
	if (current) {
		items.push({
			id: 'homebase:current', type: 'Recent ponds', icon: 'check', title: app.host.vault!.name,
			detail: `This pond · ${shortPath(current, home)}`, open: () => new Notice('This pond is open already.'),
		});
	}
	const action = (id: string, title: string, icon: string, tip: string, run: () => unknown): SearchResult => ({ id, type: 'Open', icon, title, tip, open: () => { void run(); } });
	items.push(action('homebase:open-folder', 'Open folder as pond…', 'folder-open', 'Any folder; its Markdown files become notes', () => app.host.app.chooseVault(false)));
	items.push(action('homebase:create', 'New pond…', 'folder-plus', 'Generic or legal planks, then a folder', () => createHomebase(app)));
	if (app.host.app.openExample) items.push(action('homebase:example', 'Open example pond', 'graduation-cap', 'Sample notes in “Reedlight example” in your Documents', () => openExample(app)));
	if (app.host.app.refreshVault && current) {
		items.push(action(
			'homebase:refresh', 'Refresh pond', 'refresh-cw',
			app.host.platform === 'win32' ? 'Nudge iCloud Drive sync and rescan files on disk' : 'Check cloud files and rescan this pond from disk',
			() => refreshHomebase(app),
		));
	}
	if (app.host.app.refreshVault && others.some((r) => !r.missing)) {
		items.push(action(
			'homebase:refresh-other', 'Refresh another pond…', 'refresh-cw',
			app.host.platform === 'win32' ? 'Nudge iCloud Drive sync for a chosen pond without switching to it' : 'Check a chosen pond without switching to it',
			() => showRefreshPicker(app),
		));
	}
	if (others.length) items.push(action('homebase:forget', 'Remove a pond from this list…', 'list-x', 'The folder and its notes stay where they are', () => showForget(app)));
	return items;
}

/** The two layouts a new homebase can start with, in words. */
export const LAYOUTS = [
	{ id: 'generic' as const, title: 'Generic', icon: 'folder-tree', detail: 'Pond, Files and Folders, Tasks, Daily and Layout (default); other planks can be shown later' },
	{ id: 'legal' as const, title: 'Legal', icon: 'scale', detail: 'Stashes, Authorities, Outline, Cite, Pond and Layout: for law notes and legal citations' },
];

// -------------------------------------------------------------------------------------------------
// Templates

/** The saved templates (the app's `homebaseTemplates` setting). */
export async function loadTemplates(host: Pick<HostBridge, 'app'>): Promise<HomebaseTemplate[]> {
	return parseTemplates((await host.app.getConfig()).homebaseTemplates);
}

/** Create a homebase from a template: the folder, then its panels and the folders they show. */
export function createFromTemplate(host: Pick<HostBridge, 'app'>, t: HomebaseTemplate): Promise<boolean> {
	return host.app.chooseVault(true, { panels: JSON.stringify(t.panels), folders: templateFolders(t.panels) });
}

/** This homebase's panels, as its panels file has them (the built-in panels when it has none). */
async function currentPanels(app: App) {
	const path = `${app.vault.configDir}/panels.json`;
	return parsePanelsConfig((await app.vault.adapter.exists(path)) ? await app.vault.adapter.read(path) : '{}');
}

/** Keep this homebase's panels as the template `name`, replacing one of that name. */
export async function saveTemplate(app: App, name: string): Promise<HomebaseTemplate> {
	const t: HomebaseTemplate = { name: name.trim(), panels: await currentPanels(app) };
	await app.host.app.setConfig({ homebaseTemplates: withTemplate(await loadTemplates(app.host), t) });
	return t;
}

export async function removeTemplate(app: App, name: string): Promise<void> {
	const left = (await loadTemplates(app.host)).filter((t) => t.name.toLowerCase() !== name.toLowerCase());
	await app.host.app.setConfig({ homebaseTemplates: left });
}

/** Ask for a name, then save (asking first before replacing a template of that name). */
export function promptSaveTemplate(app: App): void {
	new NameModal(app, "Save this pond's planks as a template", app.host.vault?.name ?? 'My template', 'Save', (name) => {
		if (!name) return;
		void (async () => {
			const list = await loadTemplates(app.host);
			const same = list.find((t) => t.name.toLowerCase() === name.toLowerCase());
			const save = async () => {
				const t = await saveTemplate(app, name);
				new Notice(`Saved the template “${t.name}”. Choose it when you create a new pond.`);
			};
			if (same) new ConfirmModal(app, 'Replace the template?', `There is a template called “${same.name}” already. Replace it with this pond's planks?`, 'Replace', () => { void save(); }).open();
			else if (list.length >= MAX_TEMPLATES) new Notice(`There are ${MAX_TEMPLATES} templates already: remove one first.`);
			else await save();
		})();
	}).open();
}

async function showRemoveTemplate(app: App): Promise<void> {
	const docket = docketOf(app);
	const list = await loadTemplates(app.host);
	if (!list.length) { new Notice("There are no templates yet. Save one with “Save this pond's planks as a template…”."); return; }
	if (!docket) return;
	docket.showList('Remove a pond template', list.map((t) => ({
		id: `template-remove:${t.name}`, type: 'Your templates', icon: 'trash-2', title: t.name, tip: `${describeTemplate(t)} · ponds made from it keep their planks`,
		open: () => { void removeTemplate(app, t.name).then(() => { new Notice(`Removed the template “${t.name}”.`); void showRemoveTemplate(app); }); },
	})));
}

/** Create a homebase: first which layout (a list in the Docket: Generic, Legal, then templates), then the folder. */
export function createHomebase(app: App): void {
	const docket = docketOf(app);
	if (!docket) { void app.host.app.chooseVault(true, 'generic'); return; }
	void loadTemplates(app.host).then((templates) => {
		const items: SearchResult[] = LAYOUTS.map((l) => ({
			id: `layout:${l.id}`, type: 'Layout', icon: l.icon, title: l.title, tip: l.detail,
			open: () => { void app.host.app.chooseVault(true, l.id); },
		}));
		for (const t of templates) {
			items.push({ id: `template:${t.name}`, type: 'Your templates', icon: 'layout-list', title: t.name, tip: describeTemplate(t), open: () => { void createFromTemplate(app.host, t); } });
		}
		if (templates.length) items.push({ id: 'template:remove', type: 'Change', icon: 'trash-2', title: 'Remove a template…', tip: 'Ponds made from it keep their planks', open: () => { void showRemoveTemplate(app); } });
		else items.push({ id: 'template:save', type: 'Change', icon: 'layout-list', title: "Save planks as pond template…", tip: 'Then it is offered here', open: () => promptSaveTemplate(app) });
		docket.showList('New pond: which planks should it start with?', items);
	});
}

export async function openExample(app: App): Promise<void> {
	try {
		await app.host.app.openExample?.();
	} catch (e) {
		new Notice(`Could not open the example homebase: ${e instanceof Error ? e.message : String(e)}`);
	}
}

async function showForget(app: App): Promise<void> {
	const docket = docketOf(app);
	if (!docket) return;
	const current = app.host.vault?.path ?? null;
	const recents = (await app.host.app.recentVaults()).filter((r) => r.path !== current);
	const home = homeOf(recents, current);
	docket.showList('Remove a pond from the list', recents.map((r) => ({
		id: `forget:${r.path}`, type: 'Recent ponds', icon: 'list-x', title: r.name,
		detail: `${r.missing ? 'Not found · ' : ''}${shortPath(r.path, home)}`,
		open: () => {
			void app.host.app.forgetVault?.(r.path).then(() => {
				new Notice(`“${r.name}” is off the list. Its folder was not touched.`);
				void showForget(app);
			});
		},
	})));
}

export async function showSwitcher(app: App): Promise<void> {
	const docket = docketOf(app);
	if (!docket) { void app.host.app.chooseVault(false); return; }
	docket.showList('Switch pond', await switcherItems(app));
}

export function registerHomebases(app: App): void {
	const add = (c: Parameters<App['commands']['addCommand']>[0]) => app.commands.addCommand({ section: 'Pond', ...c });
	add({
		id: 'app:switch-homebase', name: 'Switch pond…', icon: 'house', hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'o' }],
		aliases: ['Recent ponds', 'Open vault', 'Change pond'], run: () => { void showSwitcher(app); },
	});
	add({
		id: 'app:refresh-homebase', name: 'Refresh pond', icon: 'refresh-cw',
		aliases: ['Sync pond', 'Nudge sync', 'Nudge iCloud', 'Rescan pond', 'Update pond'],
		when: () => !!app.host.app.refreshVault && !!app.host.vault,
		run: () => { void refreshHomebase(app); },
	});
	add({
		id: 'app:refresh-other-homebase', name: 'Refresh a pond…', icon: 'refresh-cw',
		aliases: ['Sync another pond', 'Nudge sync for pond', 'Nudge iCloud for pond', 'Update selected pond'],
		when: () => !!app.host.app.refreshVault,
		run: () => { void showRefreshPicker(app); },
	});
	add({ id: 'app:create-homebase', name: 'New pond…', icon: 'folder-plus', aliases: ['New pond', 'New vault', 'Generic pond', 'Legal pond'], run: () => createHomebase(app) });
	add({ id: 'app:open-example-homebase', name: 'Open example pond', icon: 'graduation-cap', aliases: ['Sample notes', 'Demo', 'Tutorial'], when: () => !!app.host.app.openExample, run: () => { void openExample(app); } });
	add({ id: 'app:forget-homebase', name: 'Forget a recent pond…', icon: 'list-x', run: () => { void showForget(app); } });
	add({ id: 'app:save-homebase-template', name: "Save planks as pond template…", icon: 'layout-list', aliases: ['Pond template', 'Save layout as template'], run: () => promptSaveTemplate(app) });
	add({ id: 'app:remove-homebase-template', name: 'Remove pond template…', icon: 'trash-2', aliases: ['Delete template'], run: () => { void showRemoveTemplate(app); } });

	// The homebase's name at the left of the status bar, after the mode badge: click to switch.
	const el = createDiv({ cls: 'status-bar-item mod-clickable mod-homebase', attr: { 'aria-label': 'Switch pond', role: 'button', tabindex: '0' } });
	const badge = app.statusBarEl.querySelector('.status-bar-badge');
	if (badge) badge.after(el);
	else app.statusBarEl.prepend(el);
	setIcon(el.createSpan({ cls: 'status-bar-item-icon' }), 'house');
	el.createSpan({ text: app.host.vault?.name ?? '' });
	el.addEventListener('click', () => { void showSwitcher(app); });
	el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void showSwitcher(app); } });

	// Settings, beside the homebase's name: a gear that opens them (as Mod+, does).
	const cmd = app.commands.findCommand('app:open-settings');
	const key = cmd ? app.commands.hotkeysFor(cmd)[0] : undefined;
	const label = key ? `Settings (${formatHotkey(key)})` : 'Settings';
	const gear = createDiv({ cls: 'status-bar-item mod-clickable mod-settings', attr: { 'aria-label': label, title: label, role: 'button', tabindex: '0' } });
	el.after(gear);
	setIcon(gear.createSpan({ cls: 'status-bar-item-icon' }), 'settings');
	const open = () => app.setting.open();
	gear.addEventListener('click', open);
	gear.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
}
