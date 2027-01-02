/**
 * Renderer entry. Publishes the app's single copy of the API and CodeMirror for plugins (their bare
 * imports resolve through the page's import map to shims that read `__ragstoneModules`), then starts the app
 * or, with no vault open, the welcome screen.
 */
import * as api from '@ragstone/api';
import * as cmState from '@codemirror/state';
import * as cmView from '@codemirror/view';
import * as cmLanguage from '@codemirror/language';
import * as cmCommands from '@codemirror/commands';
import * as cmSearch from '@codemirror/search';
import * as cmAutocomplete from '@codemirror/autocomplete';
import * as cmMarkdown from '@codemirror/lang-markdown';
import * as lezerCommon from '@lezer/common';
import * as lezerHighlight from '@lezer/highlight';
import * as lezerMarkdown from '@lezer/markdown';
import { App, applyHostPlatform, getHost, setIcon, setIconPack } from '@ragstone/api';
import { watchLayout } from './layout-mode';
import { registerCore } from './core';
import { showLaunchNotes, showOldVersion } from './whats-new';
import { registerBundledIconPacks } from './icon-packs';
import { LAYOUTS, createFromTemplate, loadTemplates } from './troves';
import { describeTemplate } from './jetty/planks-model';

const sharedModules = {
	'@ragstone/api': api,
	'@codemirror/state': cmState,
	'@codemirror/view': cmView,
	'@codemirror/language': cmLanguage,
	'@codemirror/commands': cmCommands,
	'@codemirror/search': cmSearch,
	'@codemirror/autocomplete': cmAutocomplete,
	'@codemirror/lang-markdown': cmMarkdown,
	'@lezer/common': lezerCommon,
	'@lezer/highlight': lezerHighlight,
	'@lezer/markdown': lezerMarkdown,
};
(globalThis as Record<string, unknown>).__ragstoneModules = sharedModules;

registerBundledIconPacks();
setIconPack('phosphor');

async function welcome() {
	const host = getHost();
	document.title = 'Ragstone';
	const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
	document.body.addClass(dark ? 'theme-dark' : 'theme-light');
	const root = document.body.createDiv({ cls: 'welcome' });
	const box = root.createDiv({ cls: 'welcome-box' });
	const logo = box.createDiv({ cls: 'welcome-logo' });
	setIcon(logo, 'notebook-pen');
	box.createEl('h1', { text: 'Ragstone' });
	box.createEl('p', { cls: 'welcome-tagline', text: 'Notes in plain Markdown files, kept on your device. Nothing goes online.' });
	const actions = box.createDiv({ cls: 'welcome-actions' });
	const b1 = actions.createEl('button', { cls: 'mod-cta', text: 'Open a folder as a trove' });
	b1.addEventListener('click', () => { void host.app.chooseVault(false); });
	const b2 = actions.createEl('button', { text: 'Create a new trove' });
	// Where to keep notes to have them on both the Mac and the iPhone: iCloud Drive, synced by the system.
	const sync = host.platform === 'ios'
		? 'A new trove goes in iCloud Drive › Ragstone, so it is on your Mac, iPhone and iPad too. iOS keeps it in sync; Ragstone itself never goes online.'
		: host.platform === 'darwin'
			? 'Troves made on your iPhone or iPad appear here by themselves, from iCloud Drive › Ragstone; make one there to have it on them too. macOS keeps it in sync; Ragstone itself never goes online.'
			: null;
	if (sync) box.createEl('p', { cls: 'welcome-note', text: sync });
	// Creating: first which setup it starts with (Generic, Legal options, or saved templates).
	const layouts = box.createDiv({ cls: 'welcome-layouts', attr: { hidden: '', role: 'group', 'aria-label': 'Starting setup for the new trove' } });
	layouts.createEl('p', { cls: 'welcome-layouts-title', text: 'Choose a starting setup' });
	const layoutCard = (attr: Record<string, string>, icon: string, name: string, detail: string, run: () => unknown) => {
		const card = layouts.createEl('button', { cls: 'welcome-layout', attr: { type: 'button', ...attr } });
		setIcon(card.createDiv({ cls: 'welcome-layout-icon' }), icon);
		const text = card.createDiv({ cls: 'welcome-layout-text' });
		text.createDiv({ cls: 'welcome-layout-name', text: name });
		text.createDiv({ cls: 'welcome-layout-detail', text: detail });
		card.addEventListener('click', () => { void run(); });
	};
	for (const l of LAYOUTS) layoutCard({ 'data-layout': l.id }, l.icon, l.title, l.detail, () => host.app.chooseVault(true, l.id));
	// Templates saved from a trove ("Save planks as trove template…").
	void loadTemplates(host).then((templates) => {
		for (const t of templates) layoutCard({ 'data-template': t.name }, 'layout-list', t.name, describeTemplate(t), () => createFromTemplate(host, t));
	}).catch((e: unknown) => console.error('Could not read the trove templates', e));
	b2.addEventListener('click', () => {
		layouts.toggleAttribute('hidden');
		if (!layouts.hasAttribute('hidden')) layouts.querySelector<HTMLElement>('.welcome-layout')?.focus();
	});
	if (host.app.openExample) {
		const b3 = actions.createEl('button', { text: 'Try the example trove' });
		b3.setAttr('title', 'Sample notes, copied into “Ragstone example” in your Documents');
		b3.addEventListener('click', () => { void host.app.openExample!().catch((e: unknown) => { status.setText(`Could not open the example trove: ${e instanceof Error ? e.message : String(e)}`); }); });
	}
	const status = box.createEl('p', { cls: 'welcome-status', attr: { role: 'status' } });
	const recentBox = box.createDiv();
	const renderRecent = async () => {
		recentBox.empty();
		const recent = await host.app.recentVaults();
		if (!recent.length) return;
		recentBox.createEl('h2', { text: 'Recent troves' });
		const list = recentBox.createDiv({ cls: 'welcome-recent' });
		for (const r of recent) {
			const item = list.createDiv({ cls: `welcome-recent-item${r.missing ? ' is-missing' : ''}` });
			const text = item.createDiv({ cls: 'welcome-recent-text', attr: { role: 'button', tabindex: '0' } });
			text.createDiv({ cls: 'welcome-recent-name', text: r.name });
			text.createDiv({ cls: 'welcome-recent-path', text: r.missing ? `Not found · ${r.path}` : r.path });
			const open = async () => {
				if (await host.app.openVault(r.path)) return;
				status.setText(`The folder for “${r.name}” is not there any more. Remove it from the list with ×.`);
			};
			item.addEventListener('click', (e) => {
				if ((e.target as HTMLElement).closest('.welcome-recent-remove')) return;
				void open();
			});
			text.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void open(); } });
			if (host.app.forgetVault) {
				const x = item.createEl('button', { cls: 'clickable-icon welcome-recent-remove', attr: { type: 'button', 'aria-label': `Remove ${r.name} from the list (the folder stays)`, title: 'Remove from the list (the folder stays)' } });
				setIcon(x, 'x');
				x.addEventListener('click', (e) => { e.stopPropagation(); void host.app.forgetVault!(r.path).then(renderRecent); });
			}
		}
	};
	await renderRecent();
}

/** With the title bar hidden: mark the page (the top bar moves the window), and colour the window buttons to match. */
function frameless(host: ReturnType<typeof getHost>, app?: App): void {
	if (!host.app.frameless) return;
	document.body.addClass('is-frameless');
	const color = () => {
		// The top bar's own colours, which a palette may set apart from the page's.
		const s = getComputedStyle(document.querySelector('.jetty-handle') ?? document.body);
		const bg = s.getPropertyValue('--rs-chrome').trim() || '#0e1116';
		const fg = s.getPropertyValue('--rs-text-muted').trim() || '#d4dce7';
		void host.app.setTitleBarColors?.(bg, fg);
	};
	color();
	if (app) app.customCss.on('css-change', color);
}

async function start() {
	const host = getHost();
	// iPhone and iPad: the device flags come from the host, before anything reads them.
	applyHostPlatform(host);
	// The system, for what differs by system in the styles (is-darwin, is-win32, is-linux, is-ios).
	document.body.addClass(`is-${host.platform}`);
	watchLayout(document.body);
	frameless(host);
	if (!host.vault) {
		await welcome();
		return;
	}
	document.title = `${host.vault.name} - Ragstone`;
	const app = new App(host, document.body);
	(globalThis as Record<string, unknown>).app = app;
	const core = registerCore(app);
	await app.start();
	frameless(host, app);
	core.reveal();
	if (host.app.isShots || host.app.isBench || host.app.isSmoke) {
		const { runBench, runShots, runSmoke } = await import('./smoke');
		if (host.app.isShots) {
			// Screenshots for comparison: no caret, no animations.
			document.body.addClass('is-shots');
			await runShots(app);
		} else if (host.app.isBench) {
			await runBench(app);
		} else {
			await runSmoke(app);
		}
	} else {
		// The first launch after the app was replaced by a newer (or older) copy.
		showLaunchNotes(app);
		showOldVersion(app);
	}
}

start().catch((e: unknown) => {
	console.error('Ragstone failed to start', e);
	const el = document.body.createDiv({ cls: 'fatal-error' });
	el.createEl('h2', { text: 'Ragstone failed to start' });
	el.createEl('pre', { text: e instanceof Error ? `${e.message}\n\n${e.stack ?? ''}` : String(e) });
	if (getHost().app.isSmoke) getHost().app.smokeReport?.({ ok: false, error: String(e) });
});
