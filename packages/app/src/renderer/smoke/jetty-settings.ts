/** Smoke checks: Settings from the Jetty: its cog, and settings changed from the search. */
import type { App } from '@ragstone/api';
import { type CheckFn, isCompact, press, pressPlankKey, pressSearchKey, sleep, until } from './harness';
import { input, intoPlank, jettyKit, sideTabs, type } from './jetty-kit';

export async function jettySettingsChecks(app: App, check: CheckFn): Promise<void> {
	const { ui } = jettyKit(app);
	const selected = () => document.querySelector<HTMLElement>('.jetty-results .jetty-option.is-selected');
	const nameOf = (el: Element | null) => el?.querySelector('.jetty-option-title')?.textContent ?? '';
	const value = () => selected()?.querySelector('.jetty-option-value')?.textContent ?? '';
	const dialog = () => document.querySelector('.modal.mod-settings');
	/** Close it; a row just changed holds it open for a moment. */
	const shut = async () => { await sleep(600); ui()?.close(true); await sleep(20); };
	/** Search for a setting and go to its row with the arrows. */
	const goTo = async (name: string): Promise<boolean> => {
		if (!ui()?.isOpen) ui()?.open();
		input().focus();
		await type(name);
		const at = () => [...document.querySelectorAll('.jetty-results .jetty-group[aria-label="Settings"] .jetty-option')].findIndex((o) => nameOf(o) === name);
		if (!(await until(() => at() >= 0, 2000))) return false;
		for (let i = 0; i < 60 && !(nameOf(selected()) === name && selected()?.closest('[aria-label="Settings"]')); i++) press('ArrowDown');
		return nameOf(selected()) === name;
	};

	await check('Jetty: its cog opens Settings over it, and Esc goes back to the cog with the Jetty open; ⌘, too, back to the search', async () => {
		if (isCompact()) return document.querySelector<HTMLElement>('.jetty-settings')?.offsetParent == null || 'the cog shows on a phone';
		const problems: string[] = [];
		ui()?.open();
		await sleep(50);
		// ← from the empty search field: the search mode, then the cog; → comes back, and ↓ goes to the tabs.
		input().focus();
		if (sideTabs()) {
			const at = () => document.activeElement?.className ?? '';
			press('ArrowLeft');
			if (!at().includes('jetty-prefix')) problems.push(`← went to ${at()}`);
			press('ArrowLeft');
			if (!at().includes('jetty-settings')) problems.push(`← ← went to ${at()}, not the cog`);
			press('ArrowRight');
			if (!at().includes('jetty-prefix')) problems.push(`→ from the cog went to ${at()}`);
			press('ArrowLeft');
			press('ArrowDown');
			if (!at().includes('jetty-tab')) problems.push(`↓ from the cog went to ${at()}`);
		}
		document.querySelector<HTMLElement>('.jetty-settings')!.click();
		await sleep(80);
		if (!dialog()) problems.push('no Settings');
		if (!ui()?.isOpen) problems.push('the Jetty closed');
		press('Escape');
		await sleep(80);
		if (dialog()) problems.push('Esc left Settings open');
		if (!ui()?.isOpen) problems.push('Esc closed the Jetty too');
		if (!document.activeElement?.matches('.jetty-settings')) problems.push(`the keyboard is at ${document.activeElement?.className}`);
		input().focus();
		app.commands.executeCommandById('app:open-settings');
		await sleep(80);
		if (!dialog()) problems.push('the command opened nothing');
		press('Escape');
		await sleep(80);
		if (!ui()?.isOpen || document.activeElement !== input()) problems.push(`after the command: ${ui()?.isOpen ? 'open' : 'closed'}, at ${document.activeElement?.className}`);
		ui()?.close(true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('⌘1 goes to the Jetty\'s search from a note, a plank\'s tab and a plank, ready to type; ↓ there is the first plank', async () => {
		const problems: string[] = [];
		const go = async (from: string) => {
			pressSearchKey();
			await sleep(40);
			if (!ui()?.isOpen || document.activeElement !== input()) problems.push(`from ${from}: ${ui()?.isOpen ? 'open' : 'closed'}, at ${document.activeElement?.className}`);
		};
		ui()?.close(true);
		await go('a closed Jetty');
		await go('the search itself');
		pressPlankKey(2);
		await sleep(60);
		if (document.activeElement === input()) problems.push('the plank\'s number left the keyboard in the search field');
		const first = app.jetty.orderedPlanks()[0]?.id;
		await go('a plank\'s tab');
		if (document.querySelector<HTMLElement>('.jetty-tab.is-active')?.dataset.plank !== first) problems.push(`from a plank's tab: active plank is ${document.querySelector<HTMLElement>('.jetty-tab.is-active')?.dataset.plank}, not ${first}`);
		pressPlankKey(2);
		await sleep(60);
		press(intoPlank());
		await go('a plank');
		if (document.querySelector<HTMLElement>('.jetty-tab.is-active')?.dataset.plank !== first) problems.push(`from a plank: active plank is ${document.querySelector<HTMLElement>('.jetty-tab.is-active')?.dataset.plank}, not ${first}`);
		if (sideTabs()) {
			press('ArrowDown');
			await sleep(40);
			if ((document.activeElement as HTMLElement | null)?.dataset.plank !== first) problems.push(`↓ went to ${(document.activeElement as HTMLElement | null)?.dataset.plank}, not ${first}`);
			await go('the first plank\'s tab');
		}
		await type('palette');
		document.querySelector<HTMLElement>('.jetty-prefix')?.focus();
		await go('a button beside it');
		if (input().selectionStart !== 0 || input().selectionEnd !== 7) problems.push('the words there were not selected');
		ui()?.close(true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Jetty search: Enter switches a setting, or shows its choices; ← and → move a slider; the Jetty stays at the row', async () => {
		const problems: string[] = [];
		const was = { preview: app.config.hoverPreview, delay: app.config.hoverDelay, live: app.config.livePreview, density: app.config.tableDensity };
		const names = app.setting.listSettings();
		// A switch.
		const live = 'Live preview';
		if (!(await goTo(live))) problems.push(`"${live}" not found`);
		else {
			const before = value();
			press('Enter');
			await sleep(60);
			if (value() === before || !['On', 'Off'].includes(value())) problems.push(`Enter: ${before} to ${value()}`);
			if (app.config.livePreview === was.live) problems.push('Enter switched nothing');
			if (!ui()?.isOpen || nameOf(selected()) !== live || input().value !== live) problems.push('Enter left the row');
			press('Enter');
			await sleep(60);
			if (value() !== before || app.config.livePreview !== was.live) problems.push('Enter again did not switch it back');
		}
		// Choices: the one set is chosen; Esc and ← go back with nothing changed.
		await app.setConfig('tableDensity', 'compact');
		await shut();
		const density = 'Table density';
		if (!(await goTo(density))) problems.push(`"${density}" not found`);
		else {
			const before = value();
			press('Enter');
			await sleep(60);
			const choices = [...document.querySelectorAll('.jetty-results .jetty-option')].map(nameOf);
			if (choices.length < 3 || nameOf(selected()) !== before) problems.push(`choices: ${choices.join(' | ')}, at ${nameOf(selected())}, set to ${before}`);
			press('ArrowLeft');
			await sleep(60);
			if (nameOf(selected()) !== density || value() !== before || app.config.tableDensity !== 'compact') problems.push('← did not go back unchanged');
			press('Enter');
			await sleep(60);
			press('ArrowDown');
			const next = nameOf(selected());
			press('Enter');
			await sleep(80);
			if (nameOf(selected()) !== density || value() !== next || app.config.tableDensity === 'compact') problems.push(`chose ${next}: ${nameOf(selected())} is ${value()}`);
		}
		await app.setConfig('hoverPreview', 'hover');
		await app.setConfig('hoverDelay', 300);
		await shut();
		// A slider: ← and → once on its row. While the search is being typed, ← belongs to it.
		const delay = app.setting.listSettings().find((x) => x.state?.kind === 'number' && x.tabId === 'editor')?.name ?? 'the slider';
		// A phone, with no mouse to rest on a link, has no slider.
		if (isCompact()) { /* none */ } else if (!(await goTo(delay))) problems.push(`"${delay}" not found`);
		else {
			press('ArrowRight');
			press('ArrowRight');
			await sleep(60);
			if (app.config.hoverDelay !== 400 || value() !== '400') problems.push(`→ →: ${String(app.config.hoverDelay)}, shown as ${value()}`);
			press('ArrowLeft');
			await sleep(60);
			if (app.config.hoverDelay !== 350 || value() !== '350') problems.push(`←: ${String(app.config.hoverDelay)}, shown as ${value()}`);
			await type(delay);
			input().setSelectionRange(3, 3);
			press('ArrowLeft');
			await sleep(40);
			if (app.config.hoverDelay !== 350) problems.push('← in the words typed moved the slider');
		}
		// A setting that moves the Jetty itself: it moves, still open at the row.
		if (!isCompact()) {
			await app.setConfig('jettyDock', 'top');
			await shut();
			for (const [pick, dock] of [['Left sidebar', 'left'], ['Top', 'top']] as const) {
				if (!(await goTo('Position'))) { problems.push('"Position" not found'); break; }
				press('Enter');
				await sleep(60);
				const row = [...document.querySelectorAll<HTMLElement>('.jetty-results .jetty-option')].find((o) => nameOf(o).startsWith(pick));
				if (!row) { problems.push(`no "${pick}"`); break; }
				row.click();
				await sleep(300);
				if (app.config.jettyDock !== dock || !ui()?.isOpen || nameOf(selected()) !== 'Position' || !value().startsWith(pick) || document.activeElement !== input()) problems.push(`moved to ${dock}: at ${nameOf(selected()) || 'nothing'}, "${value()}", ${ui()?.isOpen ? 'open' : 'closed'}, keyboard at ${document.activeElement?.className}`);
			}
		}
		// In a sidebar's narrow list a long value leaves its setting's name to be read.
		if (!isCompact()) {
			await app.setConfig('jettyDock', 'left');
			await shut();
			if (!(await goTo('Hover preview'))) problems.push('"Hover preview" not found in the sidebar');
			const wide = selected()?.querySelector('.jetty-option-title')?.clientWidth ?? 0;
			if (wide < 40) problems.push(`the name has ${wide} px in the sidebar`);
			await app.setConfig('jettyDock', 'top');
			await shut();
		}
		// Drawn twice at once, a plank that waits for its note shows it once.
		if (!isCompact()) {
			const outline = ui() as unknown as { open(o: { plank: string }): void; renderPlank(): Promise<void> };
			outline.open({ plank: 'core:outline' });
			await Promise.all([outline.renderPlank(), outline.renderPlank()]);
			const heads = [...document.querySelectorAll('.jetty-plank .jetty-section-title')].filter((h) => h.textContent?.startsWith('Headings')).length;
			if (heads > 1) problems.push(`Outline drawn ${heads} times`);
			await shut();
		}
		// "," finds settings alone; by itself, every one but the commands' keys.
		await shut();
		ui()?.open();
		const groups = () => [...document.querySelectorAll('.jetty-results .jetty-group')].map((g) => g.getAttribute('aria-label')).join('|');
		await type(',');
		const every = [...document.querySelectorAll('.jetty-results .jetty-option')].map(nameOf);
		if (groups() !== 'Settings' || !every.includes('Live preview') || !every.includes('Light palette') || every.includes('Split down')) problems.push(`",": ${groups()}, ${every.length} rows`);
		if (document.querySelector('.jetty-prefix')?.textContent !== 'Settings') problems.push('"," is not named Settings');
		await type(',live preview');
		if (groups() !== 'Settings' || nameOf(selected()) !== 'Live preview') problems.push(`",live preview": ${groups()}, at ${nameOf(selected())}`);
		press('Enter');
		await sleep(60);
		if (app.config.livePreview === was.live || input().value !== ',live preview') problems.push('Enter after "," did not switch it');
		press('Enter');
		await sleep(60);
		// Off: Enter opens its page, and Esc comes back to the row.
		await app.setConfig('jettyChangesSettings', false);
		await shut();
		if (!isCompact()) {
			await goTo(live);
			press('Enter');
			await sleep(100);
			if (!dialog() || app.config.livePreview !== was.live) problems.push('with it off, Enter did not open the page');
			press('Escape');
			await sleep(100);
			if (dialog() || !ui()?.isOpen || nameOf(selected()) !== live) problems.push(`Esc went to ${nameOf(selected()) || 'nothing'}`);
		}
		await app.setConfig('jettyChangesSettings', true);
		// Locking's settings are changed on their page alone.
		await shut();
		for (const s of names.filter((x) => x.tabId === 'security' && x.state)) {
			if ((await goTo(s.name)) && value()) problems.push(`${s.name} can be changed from the search`);
		}
		await app.setConfig('hoverPreview', was.preview);
		await app.setConfig('tableDensity', was.density);
		await app.setConfig('hoverDelay', was.delay);
		// A command on the Hotkeys page goes by its name alone.
		if (!names.some((x) => x.tabId === 'hotkeys' && x.name === 'Split down') && !isCompact()) problems.push('no "Split down" among the hotkeys');
		await shut();
		return problems.length === 0 || problems.join('; ');
	});
}
