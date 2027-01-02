/**
 * Switching troves: one list in the Jetty (Mod+Shift+O, or the trove's name in the status bar) of the
 * recent troves, then opening a folder, creating one, and the example trove. A trove whose folder
 * has gone is marked as missing; "Remove a trove from this list" takes entries off without touching folders.
 *
 * Templates: "Save this trove's planks as a template…" keeps its Jetty planks (`.ragstone/planks.json`) by name in the
 * app's settings; creating a trove then offers them after Legal and Generic.
 */
import { type App, type HostBridge, Menu, Notice, type SearchResult, setIcon, setTooltip } from '@ragstone/api';
import type { Jetty } from './jetty/jetty';
import { ConfirmModal, NameModal } from './dialogs';
import { type TroveTemplate, MAX_TEMPLATES, describeTemplate, parsePlanksConfig, parseTemplates, templateFolders, withTemplate } from './jetty/planks-model';

type Recent = Awaited<ReturnType<App['host']['app']['recentVaults']>>[number];

const jettyOf = (app: App) => (app as unknown as { jettyUI?: Jetty }).jettyUI ?? null;

/** "~/Documents/Torts" for a path in the home folder, as written otherwise. */
export function shortPath(p: string, home: string | null): string {
	return home && (p === home || p.startsWith(`${home}/`) || p.startsWith(`${home}\\`)) ? `~${p.slice(home.length)}` : p;
}

function homeOf(recents: Recent[], current: string | null): string | null {
	const m = /^(\/home\/[^/]+|\/Users\/[^/]+|[A-Za-z]:\\Users\\[^\\]+)/.exec(current ?? recents[0]?.path ?? '');
	return m ? m[1]! : null;
}

/** Open the trove at `path`, saying so if its folder has gone (and taking it off the list). */
export async function openTrove(app: App, r: Pick<Recent, 'path' | 'name'>): Promise<void> {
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
 * current trove or a chosen one. For the current trove, also rescans disk for changes the watcher missed.
 */
export async function refreshTrove(app: App, target?: Pick<Recent, 'path' | 'name'>): Promise<void> {
	if (!app.host.app.refreshVault) return;
	const current = app.host.vault;
	const isCurrent = !target || (!!current && target.path === current.path);
	const name = isCurrent ? (current?.name ?? 'this trove') : target.name;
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

/** Pick any trove (current or recent/cloud) to nudge and refresh without switching to it. */
export async function showRefreshPicker(app: App): Promise<void> {
	if (!app.host.app.refreshVault) return;
	const jetty = jettyOf(app);
	if (!jetty) { void refreshTrove(app); return; }
	const recents = await app.host.app.recentVaults();
	const current = app.host.vault;
	const home = homeOf(recents, current?.path ?? null);
	const items: SearchResult[] = [];
	if (current) {
		items.push({
			id: 'refresh:current', type: 'Troves', icon: 'refresh-cw', title: current.name,
			detail: `This trove · ${shortPath(current.path, home)}`,
			open: () => { void refreshTrove(app); },
		});
	}
	for (const r of recents) {
		if (r.missing || r.path === current?.path) continue;
		items.push({
			id: `refresh:${r.path}`, type: 'Troves', icon: 'refresh-cw', title: r.name,
			detail: shortPath(r.path, home),
			open: () => { void refreshTrove(app, r); },
		});
	}
	if (!items.length) { new Notice('There are no troves to refresh.'); return; }
	jetty.showList('Refresh a trove', items);
}

/** The items of the switcher: recent troves (this one first), then the other ways to open one. */
export async function switcherItems(app: App): Promise<SearchResult[]> {
	const recents = await app.host.app.recentVaults();
	const current = app.host.vault?.path ?? null;
	const home = homeOf(recents, current);
	const items: SearchResult[] = [];
	const others = recents.filter((r) => r.path !== current);
	for (const r of others) {
		items.push({
			id: `trove:${r.path}`, type: 'Recent troves', icon: r.missing ? 'folder-x' : 'house',
			title: r.name, detail: `${r.missing ? 'Not found · ' : r.open ? 'Open in its own window · ' : ''}${shortPath(r.path, home)}`,
			open: () => { void openTrove(app, r); },
		});
	}
	if (current) {
		items.push({
			id: 'trove:current', type: 'Recent troves', icon: 'check', title: app.host.vault!.name,
			detail: `This trove · ${shortPath(current, home)}`, open: () => new Notice('This trove is open already.'),
		});
	}
	const action = (id: string, title: string, icon: string, tip: string, run: () => unknown): SearchResult => ({ id, type: 'Open', icon, title, tip, open: () => { void run(); } });
	items.push(action('trove:open-folder', 'Open folder as trove…', 'folder-open', 'Any folder; its Markdown files become notes', () => app.host.app.chooseVault(false)));
	items.push(action('trove:create', 'New trove…', 'folder-plus', 'Generic or legal planks, then a folder', () => createTrove(app)));
	if (app.host.app.openExample) items.push(action('trove:example', 'Open example trove', 'graduation-cap', 'Sample notes in “Ragstone example” in your Documents', () => openExample(app)));
	if (app.host.app.refreshVault && current) {
		items.push(action(
			'trove:refresh', 'Refresh trove', 'refresh-cw',
			app.host.platform === 'win32' ? 'Nudge iCloud Drive sync and rescan files on disk' : 'Check cloud files and rescan this trove from disk',
			() => refreshTrove(app),
		));
	}
	if (app.host.app.refreshVault && others.some((r) => !r.missing)) {
		items.push(action(
			'trove:refresh-other', 'Refresh another trove…', 'refresh-cw',
			app.host.platform === 'win32' ? 'Nudge iCloud Drive sync for a chosen trove without switching to it' : 'Check a chosen trove without switching to it',
			() => showRefreshPicker(app),
		));
	}
	if (others.length) items.push(action('trove:forget', 'Remove a trove from this list…', 'list-x', 'The folder and its notes stay where they are', () => showForget(app)));
	return items;
}

/** The built-in layouts a new trove can start with, in words. */
export const LAYOUTS = [
	{ id: 'generic' as const, title: 'Generic', icon: 'folder-tree', detail: 'All planks and all built-in plugins except AGLC4 and Bluebook active (default)' },
	{ id: 'legal-aglc4' as const, title: 'Legal (AGLC4)', icon: 'scale', detail: 'All planks, built-in plugins and AGLC4 Citations active, with an Australian contract law assignment and Word preview' },
	{ id: 'legal-bluebook' as const, title: 'Legal (Bluebook)', icon: 'scale', detail: 'All planks, built-in plugins and Bluebook Citations active, with a US contract law assignment and Word preview' },
];

// -------------------------------------------------------------------------------------------------
// Templates

/** The saved templates (the app's `troveTemplates` setting). */
export async function loadTemplates(host: Pick<HostBridge, 'app'>): Promise<TroveTemplate[]> {
	return parseTemplates((await host.app.getConfig()).troveTemplates);
}

/** Create a trove from a template: the folder, then its planks and the folders they show. */
export function createFromTemplate(host: Pick<HostBridge, 'app'>, t: TroveTemplate): Promise<boolean> {
	return host.app.chooseVault(true, { planks: JSON.stringify(t.planks), folders: templateFolders(t.planks) });
}

/** This trove's planks, as its planks file has them (the built-in planks when it has none). */
async function currentPlanks(app: App) {
	const path = `${app.vault.configDir}/planks.json`;
	return parsePlanksConfig((await app.vault.adapter.exists(path)) ? await app.vault.adapter.read(path) : '{}');
}

/** Keep this trove's planks as the template `name`, replacing one of that name. */
export async function saveTemplate(app: App, name: string): Promise<TroveTemplate> {
	const t: TroveTemplate = { name: name.trim(), planks: await currentPlanks(app) };
	await app.host.app.setConfig({ troveTemplates: withTemplate(await loadTemplates(app.host), t) });
	return t;
}

export async function removeTemplate(app: App, name: string): Promise<void> {
	const left = (await loadTemplates(app.host)).filter((t) => t.name.toLowerCase() !== name.toLowerCase());
	await app.host.app.setConfig({ troveTemplates: left });
}

/** Templates are for every trove, and the person can say no when asked. */
function notSaved(e: unknown): void {
	console.error('The trove templates were not changed', e);
	new Notice('The templates were not changed.');
}

/** Ask for a name, then save (asking first before replacing a template of that name). */
export function promptSaveTemplate(app: App): void {
	new NameModal(app, "Save this trove's planks as a template", app.host.vault?.name ?? 'My template', 'Save', (name) => {
		if (!name) return;
		void (async () => {
			const list = await loadTemplates(app.host);
			const same = list.find((t) => t.name.toLowerCase() === name.toLowerCase());
			const save = async () => {
				const t = await saveTemplate(app, name);
				new Notice(`Saved the template “${t.name}”. Choose it when you create a new trove.`);
			};
			if (same) new ConfirmModal(app, 'Replace the template?', `There is a template called “${same.name}” already. Replace it with this trove's planks?`, 'Replace', () => { void save().catch(notSaved); }).open();
			else if (list.length >= MAX_TEMPLATES) new Notice(`There are ${MAX_TEMPLATES} templates already: remove one first.`);
			else await save();
		})().catch(notSaved);
	}).open();
}

async function showRemoveTemplate(app: App): Promise<void> {
	const jetty = jettyOf(app);
	const list = await loadTemplates(app.host);
	if (!list.length) { new Notice("There are no templates yet. Save one with “Save this trove's planks as a template…”."); return; }
	if (!jetty) return;
	jetty.showList('Remove a trove template', list.map((t) => ({
		id: `template-remove:${t.name}`, type: 'Your templates', icon: 'trash-2', title: t.name, tip: `${describeTemplate(t)} · troves made from it keep their planks`,
		open: () => { void removeTemplate(app, t.name).then(() => { new Notice(`Removed the template “${t.name}”.`); void showRemoveTemplate(app); }, notSaved); },
	})));
}

/** Create a trove: first which layout (a list in the Jetty: Generic, Legal, then templates), then the folder. */
export function createTrove(app: App): void {
	const jetty = jettyOf(app);
	if (!jetty) { void app.host.app.chooseVault(true, 'generic'); return; }
	void loadTemplates(app.host).then((templates) => {
		const items: SearchResult[] = LAYOUTS.map((l) => ({
			id: `layout:${l.id}`, type: 'Layout', icon: l.icon, title: l.title, tip: l.detail,
			open: () => { void app.host.app.chooseVault(true, l.id); },
		}));
		for (const t of templates) {
			items.push({ id: `template:${t.name}`, type: 'Your templates', icon: 'layout-list', title: t.name, tip: describeTemplate(t), open: () => { void createFromTemplate(app.host, t); } });
		}
		if (templates.length) items.push({ id: 'template:remove', type: 'Change', icon: 'trash-2', title: 'Remove a template…', tip: 'Troves made from it keep their planks', open: () => { void showRemoveTemplate(app); } });
		else items.push({ id: 'template:save', type: 'Change', icon: 'layout-list', title: "Save planks as trove template…", tip: 'Then it is offered here', open: () => promptSaveTemplate(app) });
		jetty.showList('New trove: choose a starting setup', items);
	});
}

export async function openExample(app: App): Promise<void> {
	try {
		await app.host.app.openExample?.();
	} catch (e) {
		new Notice(`Could not open the example trove: ${e instanceof Error ? e.message : String(e)}`);
	}
}

async function showForget(app: App): Promise<void> {
	const jetty = jettyOf(app);
	if (!jetty) return;
	const current = app.host.vault?.path ?? null;
	const recents = (await app.host.app.recentVaults()).filter((r) => r.path !== current);
	const home = homeOf(recents, current);
	jetty.showList('Remove a trove from the list', recents.map((r) => ({
		id: `forget:${r.path}`, type: 'Recent troves', icon: 'list-x', title: r.name,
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
	const jetty = jettyOf(app);
	if (!jetty) { void app.host.app.chooseVault(false); return; }
	jetty.showList('Switch trove', await switcherItems(app));
}

/**
 * The trove menu: what is done to the trove as a whole (switching, its folder, locking, its planks, settings). Opened
 * from the trove's name in the status bar and at the top of the Trove plank; `before` runs first (the Jetty closes).
 */
export function showTroveMenu(app: App, at: { x: number; y: number }, before?: () => void): Menu {
	const menu = new Menu();
	const run = (id: string) => () => { before?.(); app.commands.executeCommandById(id); };
	const cmd = (id: string, title: string) => {
		const c = app.commands.findCommand(id);
		if (c && app.commands.isAvailable(c)) menu.addItem((i) => i.setTitle(title).setIcon(c.icon ?? 'terminal').setHotkey(app.commands.hotkeyFor(id)).onClick(run(id)));
	};
	cmd('app:switch-trove', 'Switch trove…');
	cmd('app:create-trove', 'New trove…');
	menu.addItem((i) => i.setTitle('Open the trove folder').setIcon('folder-open').onClick(() => { before?.(); void app.host.app.showItemInFolder(''); }));
	cmd('app:refresh-trove', 'Refresh trove');
	menu.addSeparator();
	if (app.lock.isSetUp) {
		cmd('app:lock-now', 'Lock now');
		cmd('app:unlock', 'Unlock…');
		cmd('app:change-passphrase', 'Change passphrase…');
	} else cmd('app:set-up-encryption', 'Set up encryption…');
	menu.addSeparator();
	cmd('app:arrange-planks', 'Arrange planks…');
	cmd('app:save-trove-template', 'Save planks as trove template…');
	cmd('app:open-settings', 'Settings');
	return menu.showAtPosition(at);
}

export function registerTroves(app: App): void {
	const add = (c: Parameters<App['commands']['addCommand']>[0]) => app.commands.addCommand({ section: 'Trove', ...c });
	add({
		id: 'app:switch-trove', name: 'Switch trove…', icon: 'house', hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'o' }],
		aliases: ['Recent troves', 'Open vault', 'Change trove'], run: () => { void showSwitcher(app); },
	});
	add({
		id: 'app:refresh-trove', name: 'Refresh trove', icon: 'refresh-cw',
		aliases: ['Sync trove', 'Nudge sync', 'Nudge iCloud', 'Rescan trove', 'Update trove'],
		when: () => !!app.host.app.refreshVault && !!app.host.vault,
		run: () => { void refreshTrove(app); },
	});
	add({
		id: 'app:refresh-other-trove', name: 'Refresh a trove…', icon: 'refresh-cw',
		aliases: ['Sync another trove', 'Nudge sync for trove', 'Nudge iCloud for trove', 'Update selected trove'],
		when: () => !!app.host.app.refreshVault,
		run: () => { void showRefreshPicker(app); },
	});
	add({ id: 'app:create-trove', name: 'New trove…', icon: 'folder-plus', aliases: ['New trove', 'New vault', 'Generic trove', 'Legal trove', 'AGLC4 trove', 'Bluebook trove'], run: () => createTrove(app) });
	add({ id: 'app:open-example-trove', name: 'Open example trove', icon: 'graduation-cap', aliases: ['Sample notes', 'Demo', 'Tutorial'], when: () => !!app.host.app.openExample, run: () => { void openExample(app); } });
	add({ id: 'app:forget-trove', name: 'Forget a recent trove…', icon: 'list-x', run: () => { void showForget(app); } });
	add({ id: 'app:save-trove-template', name: "Save planks as trove template…", icon: 'layout-list', aliases: ['Trove template', 'Save layout as template'], run: () => promptSaveTemplate(app) });
	add({ id: 'app:remove-trove-template', name: 'Remove trove template…', icon: 'trash-2', aliases: ['Delete template'], run: () => { void showRemoveTemplate(app); } });

	// The trove's name at the left of the status bar, after the mode badge: the trove menu, above it.
	const el = createDiv({ cls: 'status-bar-item mod-clickable mod-trove', attr: { role: 'button', tabindex: '0', 'aria-haspopup': 'menu' } });
	setTooltip(el, 'Trove: switch, its folder, locking, planks');
	const badge = app.statusBarEl.querySelector('.status-bar-badge');
	if (badge) badge.after(el);
	else app.statusBarEl.prepend(el);
	setIcon(el.createSpan({ cls: 'status-bar-item-icon' }), 'house');
	el.createSpan({ text: app.host.vault?.name ?? '' });
	const menuAbove = () => {
		const r = el.getBoundingClientRect();
		const menu = showTroveMenu(app, { x: r.left, y: r.top });
		if (!menu.dom.hasClass('mod-sheet')) menu.dom.setCssStyles({ top: `${Math.max(4, r.top - menu.dom.offsetHeight - 4)}px` });
	};
	el.addEventListener('click', menuAbove);
	el.addEventListener('contextmenu', (e) => { e.preventDefault(); menuAbove(); });
	el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); menuAbove(); } });

	// Settings, beside the trove's name: a gear that opens them (as Mod+, does).
	const gear = createDiv({ cls: 'status-bar-item mod-clickable mod-settings', attr: { role: 'button', tabindex: '0' } });
	setTooltip(gear, 'Settings', { hotkey: app.commands.hotkeyFor('app:open-settings') });
	el.after(gear);
	setIcon(gear.createSpan({ cls: 'status-bar-item-icon' }), 'settings');
	const open = () => app.setting.open();
	gear.addEventListener('click', open);
	gear.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
}
