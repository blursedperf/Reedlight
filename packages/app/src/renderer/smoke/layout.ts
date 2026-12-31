/** Smoke checks: alignment across panes, settings and fonts. */
import { type App, MarkdownView, Platform, topModal } from '@ragstone/api';
import { showOldVersion } from '../whats-new';
import { type CheckFn, sleep } from './harness';

/** Alignment across panes, settings and fonts. */
export async function layoutChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace, commands } = app;
	// Alignment (polish plan): bands line up across the three columns, in every density.
	const visible = (root: Element | null, sel: string) => [...(root?.querySelectorAll<HTMLElement>(sel) ?? [])].find((e) => e.offsetParent !== null) ?? null;
	// With the sidebars gone, the columns are the panes: split once so there are two to compare.
	const firstLeaf = workspace.activeLeaf!;
	const secondLeaf = await workspace.duplicateLeaf(firstLeaf, 'vertical');
	await sleep(100);
	const columns = () => workspace.rootTabs().map((t) => t.containerEl);
	for (const density of ['compact', 'comfortable', 'spacious'] as const) {
		await app.setConfig('density', density);
		await sleep(50);
		await check(`header bands line up across columns (${density})`, () => {
			const tabs = columns().map((c) => visible(c, '.workspace-tab-header-container')?.getBoundingClientRect().bottom);
			const heads = columns().map((c) => visible(c, '.view-header')?.getBoundingClientRect().bottom);
			const same = (xs: (number | undefined)[]) => xs.every((x) => x !== undefined && Math.abs(x - xs[0]!) < 0.5);
			return (same(tabs) && same(heads)) || `tab strips ${tabs.join('/')} · header lines ${heads.join('/')}`;
		});
	}
	await app.setConfig('density', 'comfortable');
	secondLeaf.detach();
	await sleep(50);
	await check('dialogs: a full-width text field has room for its focus ring at the sides', async () => {
		const file = vault.getMarkdownFiles()[0]!;
		commands.executeCommandById('app:rename-file', { file });
		await sleep(100);
		const input = document.querySelector<HTMLInputElement>('.modal input');
		const content = input?.closest<HTMLElement>('.modal-content');
		const modal = input?.closest<HTMLElement>('.modal');
		let detail = 'no field';
		let ok = false;
		if (input && content && modal) {
			input.focus();
			const r = input.getBoundingClientRect();
			const c = content.getBoundingClientRect();
			const m = modal.getBoundingClientRect();
			// The scroll box is the content's border box; the ring is 2px outside the field.
			const room = Math.min(r.left - c.left, c.right - r.right);
			ok = room >= 2;
			detail = `room=${room} field ${Math.round(r.left - m.left)}px from the dialog edge`;
		}
		topModal()?.close();
		return ok || detail;
	});
	await check('settings controls share one column', async () => {
		app.setting.openTabById('appearance');
		await sleep(50);
		const widths = [...document.querySelectorAll<HTMLElement>('.vertical-tab-content .setting-item:not(.setting-item-heading):not(.mod-buttons) .setting-item-control')].filter((e) => !e.querySelector(':scope > button, :scope > select + select')).map((e) => Math.round(e.getBoundingClientRect().width));
		app.setting.close();
		return (widths.length > 5 && widths.every((w) => w === widths[0])) || widths.join(',');
	});
	await check('the privacy policy opens from Settings › About, with no links', async () => {
		app.setting.openTabById('about');
		await sleep(50);
		const row = [...document.querySelectorAll<HTMLElement>('.vertical-tab-content .setting-item')].find((e) => e.querySelector('.setting-item-name')?.textContent === 'Privacy policy');
		row?.querySelector('button')?.click();
		await sleep(150);
		const text = document.querySelector<HTMLElement>('.modal.mod-privacy .markdown-rendered');
		const ok = /collects no data/.test(text?.textContent ?? '') && !text?.querySelector('a') && !/\]\(/.test(text?.textContent ?? '');
		const detail = `button ${!!row?.querySelector('button')}, text ${text?.textContent?.length ?? 0}, links ${text?.querySelectorAll('a').length ?? 0}`;
		topModal()?.close();
		app.setting.close();
		return ok || detail;
	});
	await check('an old copy says a newer version may have security fixes; a new one says nothing', () => {
		if (Platform.isMobileApp) return { skip: 'iPhone and iPad get new versions from the system' };
		const shown = () => [...document.querySelectorAll<HTMLElement>('.notice')].filter((e) => /may have security fixes/.test(e.textContent ?? ''));
		// Before this version was made: the clock is wrong, and nothing is said.
		showOldVersion(app, new Date('2020-01-01'));
		const early = shown().length;
		showOldVersion(app, new Date(Date.now() + 400 * 24 * 60 * 60 * 1000));
		const late = shown();
		for (const e of late) e.click();
		const want = app.host.fromStore ? 0 : 1; // the Microsoft Store brings new versions
		return (early === 0 && late.length === want) || `before ${early}, after ${late.length}`;
	});
	await check('the fonts shipped with Ragstone load, and are the defaults', async () => {
		const families = ['Inter', 'JetBrains Mono', 'Source Serif 4'];
		for (const f of families) { await document.fonts.load(`16px "${f}"`, 'Mabo ā'); await document.fonts.load(`italic 16px "${f}"`, 'Mabo'); }
		const loaded = families.map((f) => [...document.fonts].filter((x) => x.family.replace(/"/g, '') === f && x.status === 'loaded').length);
		const ui = getComputedStyle(document.body).getPropertyValue('--font-interface');
		const mono = getComputedStyle(document.body).getPropertyValue('--font-monospace');
		return (loaded.every((n) => n >= 3) && /^\s*"Inter"/.test(ui) && /^\s*"JetBrains Mono"/.test(mono)) || `loaded=${loaded.join(',')} ui=${ui} mono=${mono}`;
	});
	await check('fonts are chosen from the installed fonts, with a sample', async () => {
		if (Platform.isMobileApp) return { skip: 'iPhone and iPad offer only the fonts Ragstone ships' };
		const fonts = ((await app.host.app.fonts?.()) ?? []).filter((f) => !['Inter', 'JetBrains Mono', 'Source Serif 4'].includes(f.family));
		app.setting.openTabById('appearance');
		await sleep(100);
		const row = [...document.querySelectorAll<HTMLElement>('.setting-item.mod-font')].find((r) => r.textContent?.includes('Interface font'));
		const sel = row?.querySelector('select');
		const opts = sel ? [...sel.options].map((o) => o.value) : [];
		const pick = fonts[0]?.family;
		let applied = true;
		if (sel && pick) {
			sel.value = pick;
			sel.dispatchEvent(new Event('change'));
			await sleep(100);
			applied = app.config.interfaceFont === pick && document.body.style.getPropertyValue('--font-interface').includes(pick) && !!row?.querySelector<HTMLElement>('.setting-font-sample')?.style.fontFamily.includes(pick);
			await app.setConfig('interfaceFont', '');
		}
		app.setting.close();
		const listed = fonts.every((f) => opts.includes(f.family)) && opts[0] === '' && opts.at(-1)?.endsWith('other');
		return (fonts.length > 0 && listed && applied) || `fonts=${fonts.length} options=${opts.length} applied=${applied}`;
	});
	await check('the title bar is a setting of this computer: saved in the app, not the trove; a trove\'s old choice moves across', async () => {
		if (Platform.isMobileApp) return { skip: 'iPhone and iPad have no title bar' };
		const problems: string[] = [];
		const appJson = `${vault.configDir}/app.json`;
		const troveBefore = (await vault.adapter.exists(appJson)) ? await vault.adapter.read(appJson) : null;
		const before = (await app.host.app.getConfig()).windowFrame;
		await app.host.app.setConfig({ windowFrame: 'hidden' });
		app.setting.openTabById('appearance');
		await sleep(150);
		const select = document.querySelector<HTMLSelectElement>('.setting-item.mod-title-bar select');
		if (!select) problems.push('no title bar choice');
		else {
			if (select.value !== 'hidden') problems.push(`it showed ${select.value}, not the app's setting`);
			select.value = 'native';
			select.dispatchEvent(new Event('change'));
			await sleep(150);
			if ((await app.host.app.getConfig()).windowFrame !== 'native') problems.push('choosing System did not reach the app\'s settings');
			const trove = (await vault.adapter.exists(appJson)) ? await vault.adapter.read(appJson) : '';
			if (trove.includes('windowFrame')) problems.push('it was saved in the trove');
			const again = document.querySelector<HTMLSelectElement>('.setting-item.mod-title-bar select');
			if (again?.value !== 'native') problems.push(`drawn again, it shows ${again?.value}`);
		}
		app.setting.close();
		// A trove that chose System before the setting moved: its choice moves to the app once, if the app has none.
		await app.host.app.setConfig({ windowFrame: undefined });
		await vault.adapter.write(appJson, JSON.stringify({ ...(troveBefore ? JSON.parse(troveBefore) : {}), settingsFormat: 2, windowFrame: 'native' }));
		await app.loadConfig();
		if ((await app.host.app.getConfig()).windowFrame !== 'native') problems.push('a trove\'s old choice did not move to the app');
		if ('windowFrame' in app.config) problems.push('the trove\'s old choice is still read as a trove setting');
		await app.host.app.setConfig({ windowFrame: 'hidden' });
		await app.loadConfig();
		if ((await app.host.app.getConfig()).windowFrame !== 'hidden') problems.push('a trove\'s old choice replaced the app\'s own');
		if (troveBefore === null) await vault.adapter.remove(appJson); else await vault.adapter.write(appJson, troveBefore);
		await app.loadConfig();
		await app.host.app.setConfig({ windowFrame: before });
		return problems.length === 0 || problems.join('; ');
	});
	await check('settings search finds settings on every page', async () => {
		app.setting.open();
		app.setting.search('accent');
		const appearance = [...document.querySelectorAll('.settings-search-results .setting-item-name')].map((e) => e.textContent);
		app.setting.search('footnote pane');
		const plugin = document.querySelectorAll('.settings-search-results .setting-item:not(.setting-item-heading)').length;
		app.setting.search('zzzz-nothing');
		const none = !!document.querySelector('.settings-search-empty');
		app.setting.close();
		return (appearance.includes('Accent colour') && plugin > 0 && none) || `appearance=${appearance.join('|')} plugin=${plugin} none=${none}`;
	});
	await check('typing in the settings search keeps the keyboard there; the Hotkeys page itself starts at its filter', async () => {
		const problems: string[] = [];
		const at = () => document.activeElement as HTMLElement | null;
		// From the Hotkeys page, which comes back when the search is emptied.
		if (Platform.isMobileApp) app.setting.open(); else app.setting.openTabById('hotkeys');
		await sleep(50);
		if (!Platform.isMobileApp && at()?.getAttribute('placeholder') !== 'Filter commands…') problems.push(`Hotkeys starts at ${at()?.className}`);
		const search = document.querySelector<HTMLInputElement>('.settings-search')!;
		search.focus();
		// Letters that find rows on every page, the filter for commands and the font fields among them.
		for (const typed of ['f', 'fo', 'f', 'c', 'command', '']) {
			search.value = typed;
			search.dispatchEvent(new Event('input', { bubbles: true }));
			await sleep(40);
			if (at() !== search) { problems.push(`after “${typed}” the keyboard was on ${at()?.getAttribute('placeholder') ?? at()?.className}`); search.focus(); }
		}
		app.setting.openTabById('editor');
		app.setting.close();
		return problems.length === 0 || problems.join('; ');
	});
	await check('an empty tab is reused for "open in new tab"', async () => {
		const blank = workspace.getLeaf('tab');
		if (blank.view.getViewType() !== 'empty') return 'no blank tab';
		workspace.setActiveLeaf(blank, { focus: false });
		const again = workspace.getLeaf('tab');
		const ok = again === blank;
		await blank.openFile(vault.getFileByPath('Welcome.md')!);
		const badge = document.querySelector('.status-bar-badge')?.textContent;
		blank.detach();
		if (ok && badge !== 'edit') return `reused, but listeners missed the new view (badge ${badge})`;
		await sleep(50);
		return ok || 'a second tab was opened';
	});
	await check('modeline badge shows the mode', async () => {
		const leaf = workspace.getLeavesOfType('markdown')[0];
		if (!leaf) return 'no note open';
		workspace.setActiveLeaf(leaf, { focus: true });
		await sleep(50);
		const edit = document.querySelector('.status-bar-badge')?.textContent;
		await (leaf.view as MarkdownView).setMode('preview');
		const read = document.querySelector('.status-bar-badge')?.textContent;
		await (leaf.view as MarkdownView).setMode('source');
		return (edit === 'edit' && read === 'read') || `edit=${edit} read=${read} active=${workspace.activeLeaf?.view.getViewType()}`;
	});
}
