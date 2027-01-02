/** Smoke checks: troves: the Jetty key, switching, refreshing, and trove templates. */
import { type App, defaultJettyKey, formatHotkey, type HostBridge, Platform } from '@ragstone/api';
import { type CheckFn, isCompact, pressJettyKey, sameJSON, sleep, until } from './harness';
import { jettyKeyProblem, setJettyKey } from '../core';
import { createFromTemplate, createTrove, loadTemplates, removeTemplate, saveTemplate } from '../troves';

/** Troves: the Jetty key, switching, refreshing, and trove templates. */
export async function troveChecks(app: App, check: CheckFn): Promise<void> {
	const { vault } = app;
	await check('the Jetty key can be changed for every trove; the handle tooltip says the new one', async () => {
		const problems: string[] = [];
		const ui = (app as unknown as { jettyUI?: { close(hide?: boolean): void } }).jettyUI;
		const press = (key: string, code: string, shift: boolean) => window.dispatchEvent(new KeyboardEvent('keydown', {
			key, code, shiftKey: shift, ctrlKey: !Platform.isMacOS, metaKey: Platform.isMacOS, bubbles: true, cancelable: true,
		}));
		const handleKey = () => document.querySelector<HTMLElement>('.jetty-handle [data-jetty-key="handle"]')?.dataset.shortcut ?? '';
		const modP = formatHotkey(defaultJettyKey(Platform));
		const next = { modifiers: ['Mod' as const, 'Shift' as const], key: 'k' };
		if (jettyKeyProblem(app, next)) problems.push(`refused ${formatHotkey(next)}: ${jettyKeyProblem(app, next)}`);
		if (!jettyKeyProblem(app, { modifiers: [], key: 'k' })) problems.push('a plain letter was accepted');
		if (!jettyKeyProblem(app, { modifiers: ['Shift'], key: 'k' })) problems.push('Shift and a letter was accepted');
		if (handleKey() !== modP) problems.push(`handle said ${handleKey()} before`);
		const shownKey = () => document.querySelector<HTMLElement>('.jetty-handle .jetty-handle-key')?.textContent ?? '';
		if (shownKey() !== modP) problems.push(`the top bar showed "${shownKey()}" beside Jetty, not ${modP}`);
		if (app.jettyOpen) ui?.close(true);
		await setJettyKey(app, next);
		if (handleKey() !== formatHotkey(next)) problems.push(`handle says ${handleKey()}`);
		if (shownKey() !== formatHotkey(next)) problems.push(`the top bar still shows "${shownKey()}" after the key changed`);
		press('K', 'KeyK', true);
		await sleep(50);
		if (!app.jettyOpen) problems.push('the new key did not open the Jetty');
		press('K', 'KeyK', true);
		await sleep(50);
		if (app.jettyOpen) { problems.push('the new key did not close the Jetty'); ui?.close(true); }
		pressJettyKey();
		await sleep(50);
		if (app.jettyOpen) { problems.push('the old key still opens the Jetty'); ui?.close(true); }
		const saved = (await app.host.app.getConfig()).hotkeys as Record<string, unknown> | undefined;
		if (!sameJSON(saved?.['app:jetty'], [next])) problems.push(`app settings: ${JSON.stringify(saved)}`);
		await setJettyKey(app, null);
		if (handleKey() !== modP) problems.push(`after reset the handle says ${handleKey()}`);
		return problems.length === 0 || problems.join('; ');
	});
	await check('switch trove: the name in the status bar opens the trove menu, above it; Switch trove lists recent troves and the ways to open one', async () => {
		const bar = document.querySelector<HTMLElement>('.status-bar .mod-trove');
		if (!bar) return 'no trove in the status bar';
		if (!bar.textContent?.includes(app.host.vault!.name)) return `status bar says ${bar.textContent}`;
		if (!bar.previousElementSibling?.classList.contains('status-bar-badge')) return 'the trove is not beside the mode badge';
		// The items run from the left, side by side, with the word count alone at the far right.
		const words = document.querySelector<HTMLElement>('.status-bar .mod-word-count');
		const inBar = [...document.querySelectorAll<HTMLElement>('.status-bar > *')].filter((el) => el !== words && el.getClientRects().length).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
		const gap = inBar.slice(1).findIndex((el, i) => el.getBoundingClientRect().left - inBar[i]!.getBoundingClientRect().right > 12);
		if (gap >= 0) return `a gap in the status bar before ${inBar[gap + 1]!.className}`;
		const edge = document.querySelector('.status-bar')!.getBoundingClientRect().right;
		if (words?.getClientRects().length && edge - words.getBoundingClientRect().right > 12) return 'the word count is not at the far right of the status bar';
		// The settings gear comes next, and opens settings.
		const gear = bar.nextElementSibling as HTMLElement | null;
		if (!gear?.classList.contains('mod-settings') || !gear.querySelector('svg')) return 'no settings gear after the trove';
		gear.click();
		const opened = await until(() => !!document.querySelector('.modal.mod-settings, .modal-container .mod-settings, .vertical-tab-header'), 2000);
		app.setting.close();
		await sleep(80);
		if (!opened) return 'the gear did not open settings';
		bar.click();
		await sleep(80);
		const menu = document.querySelector<HTMLElement>('.menu');
		const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
		const itemTitles = items.map((i) => i.querySelector('.menu-item-title')?.textContent ?? '');
		// Planks are arranged on a wider window: a narrow one leaves Arrange planks out.
		const menuMissing = ['Switch trove…', 'New trove…', 'Open the trove folder', ...(isCompact() ? [] : ['Arrange planks…']), 'Settings'].filter((w) => !itemTitles.includes(w));
		if (!menu || menuMissing.length) { document.querySelectorAll('.menu').forEach((m) => m.remove()); return `the trove menu lacks ${menuMissing.join(', ')}`; }
		// Above the status bar; on a phone menus are a sheet along the bottom instead (Menu, mod-sheet).
		if (!menu.classList.contains('mod-sheet') && menu.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 1) { document.querySelectorAll('.menu').forEach((m) => m.remove()); return 'the trove menu covers the status bar'; }
		items[itemTitles.indexOf('Switch trove…')]!.click();
		document.querySelectorAll('.menu').forEach((m) => m.remove());
		const text = () => document.querySelector('.jetty')?.textContent ?? '';
		const shown = await until(() => app.jettyOpen && text().includes('Open example trove'), 3000);
		// Refresh trove only where the host can nudge its sync (desktop; not iOS, where iCloud brings changes itself).
		const want = ['Switch trove', 'This trove', 'Open folder as trove', 'New trove', 'Open example trove', ...(app.host.app.refreshVault ? ['Refresh trove'] : [])];
		const missing = want.filter((w) => !text().includes(w));
		(app as unknown as { jettyUI?: { close(hide?: boolean): void } }).jettyUI?.close(true);
		return (shown && missing.length === 0) || `missing: ${missing.join(', ')}`;
	});
	await check('refresh trove: soft nudge and rescan check files and refuse unknown paths', async () => {
		if (!app.host.app.refreshVault) return { skip: 'the host does not refresh troves' };
		const res = await app.host.app.refreshVault();
		if (!res || !res.ok || res.filesChecked < 3 || res.failed !== 0) return `unexpected refreshVault result: ${JSON.stringify(res)}`;
		const bad = await app.host.app.refreshVault?.('/nonexistent-trove-path-check');
		if (!bad || bad.ok) return `unknown path was not refused: ${JSON.stringify(bad)}`;
		const diff = await vault.rescan();
		if (diff.added !== 0 || diff.modified !== 0 || diff.removed !== 0) return `rescan saw unexpected diff: ${JSON.stringify(diff)}`;
		return true;
	});
	await check("trove templates: this trove's planks saved by name, offered when creating one, with the folders they show", async () => {
		const problems: string[] = [];
		const file = '.ragstone/planks.json';
		const before = (await vault.adapter.exists(file)) ? await vault.adapter.read(file) : null;
		const settingBefore = (await app.host.app.getConfig()).troveTemplates;
		try {
			const planks = { planks: [{ id: 'semester', title: 'Semester', elements: [{ type: 'files', folder: 'Template smoke/Cases' }] }], order: ['custom:semester'], hidden: ['core:cite'] };
			await vault.adapter.write(file, JSON.stringify(planks));
			await saveTemplate(app, 'Smoke template');
			await saveTemplate(app, 'smoke TEMPLATE'); // the same name: replaced, not added
			const saved = (await loadTemplates(app.host)).filter((t) => t.name.toLowerCase() === 'smoke template');
			if (saved.length !== 1 || JSON.stringify(saved[0]!.planks) !== JSON.stringify(planks)) problems.push(`saved: ${JSON.stringify(saved)}`);
			// Creating a trove lists it after Legal and Generic; choosing it sends its planks and folders (to a
			// stand-in for the host, as the real one would show the folder picker).
			createTrove(app);
			const text = () => document.querySelector('.jetty')?.textContent ?? '';
			if (!(await until(() => app.jettyOpen && text().includes('smoke TEMPLATE'), 3000))) problems.push(`not listed: ${text().slice(0, 200)}`);
			const optTitles = [...document.querySelectorAll<HTMLElement>('.jetty-option .jetty-result-title')].map((o) => o.textContent?.trim() ?? '');
			for (const w of ['Generic', 'Legal (AGLC4)', 'Legal (Bluebook)', 'Remove a template…']) if (!text().includes(w)) problems.push(`missing ${w}`);
			if (optTitles.includes('Legal')) problems.push('old minimal Legal layout still listed');
			// What a template holds is its tooltip.
			const tips = [...document.querySelectorAll<HTMLElement>('.jetty-option')].map((o) => o.title).join(' | ');
			if (!tips.includes('Your planks: Semester · 1 hidden · makes 1 folder')) problems.push(`template tooltip: ${tips}`);
			const chosen: unknown[] = [];
			const stand = { app: { chooseVault: async (...args: unknown[]) => { chosen.push(args); return false; } } } as unknown as Pick<HostBridge, 'app'>;
			await createFromTemplate(stand, saved[0]!);
			const [create, layout] = (chosen[0] as [boolean, { planks: string; folders: string[] }] | undefined) ?? [];
			if (create !== true || !layout || JSON.parse(layout.planks).planks?.[0]?.id !== 'semester' || layout.folders.join() !== 'Template smoke/Cases') problems.push(`chose ${JSON.stringify(chosen)}`);
			await removeTemplate(app, 'Smoke Template');
			if ((await loadTemplates(app.host)).some((t) => t.name.toLowerCase() === 'smoke template')) problems.push('not removed');
		} finally {
			(app as unknown as { jettyUI?: { close(hide?: boolean): void } }).jettyUI?.close(true);
			await app.host.app.setConfig({ troveTemplates: settingBefore ?? [] });
			if (before === null) await vault.adapter.remove(file); else await vault.adapter.write(file, before);
		}
		return problems.length === 0 || problems.join('; ');
	});
}
