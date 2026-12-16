/** Smoke checks: ponds: the Jetty key, switching, refreshing, and pond templates. */
import { type App, defaultDocketKey, formatHotkey, type HostBridge, Platform } from '@fen/api';
import { type CheckFn, pressDocketKey, sameJSON, sleep, until } from './harness';
import { docketKeyProblem, setDocketKey } from '../core';
import { createFromTemplate, createHomebase, loadTemplates, removeTemplate, saveTemplate } from '../homebases';

/** Ponds: the Jetty key, switching, refreshing, and pond templates. */
export async function homebaseChecks(app: App, check: CheckFn): Promise<void> {
	const { vault } = app;
	await check('the Jetty key can be changed for every homebase; the handle tooltip says the new one', async () => {
		const problems: string[] = [];
		const ui = (app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI;
		const press = (key: string, code: string, shift: boolean) => window.dispatchEvent(new KeyboardEvent('keydown', {
			key, code, shiftKey: shift, ctrlKey: !Platform.isMacOS, metaKey: Platform.isMacOS, bubbles: true, cancelable: true,
		}));
		const handleKey = () => document.querySelector<HTMLElement>('.docket-handle [data-docket-key="handle"]')?.dataset.shortcut ?? '';
		const modP = formatHotkey(defaultDocketKey(Platform));
		const next = { modifiers: ['Mod' as const, 'Shift' as const], key: 'k' };
		if (docketKeyProblem(app, next)) problems.push(`refused ${formatHotkey(next)}: ${docketKeyProblem(app, next)}`);
		if (!docketKeyProblem(app, { modifiers: [], key: 'k' })) problems.push('a plain letter was accepted');
		if (!docketKeyProblem(app, { modifiers: ['Shift'], key: 'k' })) problems.push('Shift and a letter was accepted');
		if (handleKey() !== modP) problems.push(`handle said ${handleKey()} before`);
		const shownKey = () => document.querySelector<HTMLElement>('.docket-handle .docket-handle-key')?.textContent ?? '';
		if (shownKey() !== modP) problems.push(`the top bar showed "${shownKey()}" beside Jetty, not ${modP}`);
		if (app.docketOpen) ui?.close(true);
		await setDocketKey(app, next);
		if (handleKey() !== formatHotkey(next)) problems.push(`handle says ${handleKey()}`);
		if (shownKey() !== formatHotkey(next)) problems.push(`the top bar still shows "${shownKey()}" after the key changed`);
		press('K', 'KeyK', true);
		await sleep(50);
		if (!app.docketOpen) problems.push('the new key did not open the Jetty');
		press('K', 'KeyK', true);
		await sleep(50);
		if (app.docketOpen) { problems.push('the new key did not close the Jetty'); ui?.close(true); }
		pressDocketKey();
		await sleep(50);
		if (app.docketOpen) { problems.push('the old key still opens the Jetty'); ui?.close(true); }
		const saved = (await app.host.app.getConfig()).hotkeys as Record<string, unknown> | undefined;
		if (!sameJSON(saved?.['app:docket'], [next])) problems.push(`app settings: ${JSON.stringify(saved)}`);
		await setDocketKey(app, null);
		if (handleKey() !== modP) problems.push(`after reset the handle says ${handleKey()}`);
		return problems.length === 0 || problems.join('; ');
	});
	await check('switch homebase: the name in the status bar opens recent homebases and the ways to open one', async () => {
		const bar = document.querySelector<HTMLElement>('.status-bar .mod-homebase');
		if (!bar) return 'no homebase in the status bar';
		if (!bar.textContent?.includes(app.host.vault!.name)) return `status bar says ${bar.textContent}`;
		if (!bar.previousElementSibling?.classList.contains('status-bar-badge')) return 'the homebase is not beside the mode badge';
		// The settings gear comes next, and opens settings.
		const gear = bar.nextElementSibling as HTMLElement | null;
		if (!gear?.classList.contains('mod-settings') || !gear.querySelector('svg')) return 'no settings gear after the homebase';
		gear.click();
		const opened = await until(() => !!document.querySelector('.modal.mod-settings, .modal-container .mod-settings, .vertical-tab-header'), 2000);
		app.setting.close();
		await sleep(80);
		if (!opened) return 'the gear did not open settings';
		bar.click();
		const text = () => document.querySelector('.docket')?.textContent ?? '';
		const shown = await until(() => app.docketOpen && text().includes('Open example pond'), 3000);
		const want = ['Switch pond', 'This pond', 'Open folder as pond', 'New pond', 'Open example pond', 'Refresh pond'];
		const missing = want.filter((w) => !text().includes(w));
		(app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI?.close(true);
		return (shown && missing.length === 0) || `missing: ${missing.join(', ')}`;
	});
	await check('refresh homebase: soft nudge and rescan check files and refuse unknown paths', async () => {
		const res = await app.host.app.refreshVault?.();
		if (!res || !res.ok || res.filesChecked < 3 || res.failed !== 0) return `unexpected refreshVault result: ${JSON.stringify(res)}`;
		const bad = await app.host.app.refreshVault?.('/nonexistent-fen-path-check');
		if (!bad || bad.ok) return `unknown path was not refused: ${JSON.stringify(bad)}`;
		const diff = await vault.rescan();
		if (diff.added !== 0 || diff.modified !== 0 || diff.removed !== 0) return `rescan saw unexpected diff: ${JSON.stringify(diff)}`;
		return true;
	});
	await check("homebase templates: this homebase's panels saved by name, offered when creating one, with the folders they show", async () => {
		const problems: string[] = [];
		const file = '.fen/panels.json';
		const before = (await vault.adapter.exists(file)) ? await vault.adapter.read(file) : null;
		const settingBefore = (await app.host.app.getConfig()).homebaseTemplates;
		try {
			const panels = { panels: [{ id: 'semester', title: 'Semester', elements: [{ type: 'files', folder: 'Template smoke/Cases' }] }], order: ['custom:semester'], hidden: ['core:cite'] };
			await vault.adapter.write(file, JSON.stringify(panels));
			await saveTemplate(app, 'Smoke template');
			await saveTemplate(app, 'smoke TEMPLATE'); // the same name: replaced, not added
			const saved = (await loadTemplates(app.host)).filter((t) => t.name.toLowerCase() === 'smoke template');
			if (saved.length !== 1 || JSON.stringify(saved[0]!.panels) !== JSON.stringify(panels)) problems.push(`saved: ${JSON.stringify(saved)}`);
			// Creating a homebase lists it after Legal and Generic; choosing it sends its panels and folders (to a
			// stand-in for the host, as the real one would show the folder picker).
			createHomebase(app);
			const text = () => document.querySelector('.docket')?.textContent ?? '';
			if (!(await until(() => app.docketOpen && text().includes('smoke TEMPLATE'), 3000))) problems.push(`not listed: ${text().slice(0, 200)}`);
			for (const w of ['Legal', 'Generic', 'Remove a template…']) if (!text().includes(w)) problems.push(`missing ${w}`);
			// What a template holds is its tooltip.
			const tips = [...document.querySelectorAll<HTMLElement>('.docket-option')].map((o) => o.title).join(' | ');
			if (!tips.includes('Your planks: Semester · 1 hidden · makes 1 folder')) problems.push(`template tooltip: ${tips}`);
			const chosen: unknown[] = [];
			const stand = { app: { chooseVault: async (...args: unknown[]) => { chosen.push(args); return false; } } } as unknown as Pick<HostBridge, 'app'>;
			await createFromTemplate(stand, saved[0]!);
			const [create, layout] = (chosen[0] as [boolean, { panels: string; folders: string[] }] | undefined) ?? [];
			if (create !== true || !layout || JSON.parse(layout.panels).panels?.[0]?.id !== 'semester' || layout.folders.join() !== 'Template smoke/Cases') problems.push(`chose ${JSON.stringify(chosen)}`);
			await removeTemplate(app, 'Smoke Template');
			if ((await loadTemplates(app.host)).some((t) => t.name.toLowerCase() === 'smoke template')) problems.push('not removed');
		} finally {
			(app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI?.close(true);
			await app.host.app.setConfig({ homebaseTemplates: settingBefore ?? [] });
			if (before === null) await vault.adapter.remove(file); else await vault.adapter.write(file, before);
		}
		return problems.length === 0 || problems.join('; ');
	});
}
