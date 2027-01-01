/** Smoke checks: wherever the keyboard is, one marker shows it, whole, and the part of the window it is in is marked. */
import { type App } from '@ragstone/api';
import { keyboardRegion } from '../keyboard-lead';
import { type CheckFn, isCompact, sleep, until } from './harness';
import { rgba } from './looks';

const shows = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
const short = (el: Element) => {
	const cls = [...el.classList].filter((c) => !/^(is-|mod-active|keeps-)/.test(c)).slice(0, 2).join('.');
	return el.tagName.toLowerCase() + (cls ? `.${cls}` : '');
};
const named = (el: Element) => { const p = el.parentElement?.closest('[class]'); return `${p ? `${short(p)} > ` : ''}${short(el)}`; };

interface Ring { el: Element; box: DOMRect; outside: boolean; edge?: boolean }

/** Every marker drawn in the window: a 2px ring in its colour, as an outline or inside a row or tab; an edge the arrows move, filled. */
export function markers(): Ring[] {
	const out: Ring[] = [];
	const lines = new Map<string, string>();
	const colour = (c: string) => { let v = lines.get(c); if (!v) lines.set(c, v = rgba(c).join()); return v; };
	for (const el of document.querySelectorAll<HTMLElement>('body *')) {
		if (!el.getClientRects().length || !shows(el)) continue;
		for (const part of ['', '::after']) {
			const s = getComputedStyle(el, part || undefined);
			if (part && (s.content === 'none' || s.opacity === '0')) continue;
			const line = () => colour(s.getPropertyValue('--marker-ring').trim());
			const box = el.getBoundingClientRect();
			if (s.outlineStyle === 'solid' && s.outlineWidth === '2px' && colour(s.outlineColor) === line()) {
				const off = Math.max(0, parseFloat(s.outlineOffset) + 2);
				out.push({ el, box: new DOMRect(box.x - off, box.y - off, box.width + 2 * off, box.height + 2 * off), outside: off > 0 });
			}
			const ring = /^(.+?) 0px 0px 0px 2px inset/.exec(s.boxShadow);
			if (ring && colour(ring[1]!) === line()) out.push({ el, box, outside: false });
			if (!part && !document.body.classList.contains('window-away') && el.matches('.jetty-option.is-selected, .jetty-item:not(.jetty-chip), .suggestion-item.is-selected, .menu-item, .new-tab-item, .aglc-hist-row.is-selected')) {
				const bg = rgba(s.backgroundColor);
				if (bg[3]! > 200 && bg.join() === colour(s.getPropertyValue('--interactive-accent').trim())) out.push({ el, box, outside: false });
			}
			if (!part && el.matches('.workspace-leaf-resize-handle:focus, .jetty-resize:focus, .jetty-pinned-resize:focus')) out.push({ el, box, outside: false, edge: true });
		}
	}
	return out;
}

/** What hides part of a marker: an ancestor that cuts it off, the window's edge, or something drawn over it. */
function hidden({ el, box, outside, edge }: Ring): string {
	if (edge) return '';
	const e = 0.6;
	for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
		const s = getComputedStyle(p);
		const q = p.getBoundingClientRect();
		if (s.overflowX !== 'visible' && (box.left < q.left - e || box.right > q.right + e)) return `cut off at the side by ${short(p)} (${Math.round(box.left - q.left)} and ${Math.round(q.right - box.right)}px; scrolled ${Math.round(p.scrollLeft)} of ${p.scrollWidth - p.clientWidth}, ${s.overflowX})`;
		if (s.overflowY !== 'visible' && (box.top < q.top - e || box.bottom > q.bottom + e)) return `cut off above or below by ${short(p)}`;
	}
	if (box.left < -e || box.top < -e || box.right > innerWidth + e || box.bottom > innerHeight + e) return 'off the window';
	if (outside) return '';
	const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
	for (const [side, px, py] of [['top', x, box.top + 1], ['foot', x, box.bottom - 1], ['left', box.left + 1, y], ['right', box.right - 1, y]] as const) {
		const over = document.elementFromPoint(px, py);
		if (!over || el.contains(over) || over.contains(el)) continue;
		// A resize edge reaches a few clear pixels past the line it draws.
		const at = over.getBoundingClientRect();
		const clear = over.matches('.workspace-leaf-resize-handle, .jetty-resize, .jetty-pinned-resize, .database-resize');
		if (!clear || (px >= at.left && px <= at.right && py >= at.top && py <= at.bottom && !over.matches('.database-resize'))) return `its ${side} is covered by ${short(over)}`;
	}
	return '';
}

const STOPS = 'button, a[href], input:not([type="file"]), select, textarea, [tabindex], summary, [contenteditable="true"]';
/** What holds other stops, and the note's text, whose caret is its marker. */
const HOLDERS = '.cm-content, .cm-scroller, .cm-editor, .cm-table-keys, .modal, .jetty, .jetty-plank, .jetty-results, .jetty-pinned-body, .workspace-leaf, .view-content, [aria-hidden="true"]';

/** Puts the keyboard on one of every kind of stop in these parts of the window; what is wrong with its marker. */
export async function sweepMarkers(where: string, roots: string): Promise<string[]> {
	const found = new Set<string>();
	const parts = [...document.querySelectorAll<HTMLElement>(roots)].filter(shows);
	if (!parts.length) return [`${where}: ${roots} is not shown`];
	const seen = new Set<string>();
	for (const part of parts) for (const el of [...part.querySelectorAll<HTMLElement>(STOPS)]) {
		if (!el.isConnected || !shows(el) || el.matches(`[disabled], ${HOLDERS}`)) continue;
		const kind = named(el) + (el.matches('.is-active, .is-selected') ? ' (chosen)' : '');
		if (seen.has(kind)) continue;
		seen.add(kind);
		el.focus();
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F13' }));
		await new Promise((done) => requestAnimationFrame(done));
		if (document.activeElement !== el) continue;
		// What the keyboard left may still be fading.
		for (const a of document.getAnimations()) if (a instanceof CSSTransition) a.finish();
		const rings = markers();
		if (rings.length !== 1) found.add(`${where}: ${kind} has ${rings.length} markers${rings.length ? ` (${rings.map((r) => short(r.el)).join(', ')})` : ''}`);
		for (const r of rings) { const why = hidden(r); if (why) found.add(`${where}: ${kind}: ${why}`); }
		const regions = [...document.querySelectorAll('[data-keyboard-region]')];
		if (regions.length !== 1 || regions[0] !== keyboardRegion(el)) found.add(`${where}: ${kind}: the region is ${regions.map(short).join(', ') || 'none'}`);
	}
	return [...found];
}

export async function markerChecks(app: App, check: CheckFn): Promise<void> {
	const { pretendFocus } = app.host.app;
	if (!pretendFocus || isCompact()) return;
	const { workspace, commands } = app;
	const jetty = (app as unknown as { jettyUI: { open(o?: { plank?: string; query?: string }): number; close(hide?: boolean): void } }).jettyUI;
	const was = { style: app.config.style, theme: app.config.theme, vertical: app.config.verticalTabs, jettyVertical: app.config.jettyVerticalTabs };
	const looks = [['focus', 'light'], ['focus', 'dark'], ['air', 'light'], ['air', 'dark']] as const;
	await pretendFocus(true);
	for (const [style, mode] of looks) await check(`keyboard marker: one, whole, in the right part of the window, on every kind of stop (${style}, ${mode})`, async () => {
		await app.setConfig('style', style);
		await app.setConfig('theme', mode);
		const problems: string[] = [];
		const sweep = async (where: string, roots: string) => { problems.push(...await sweepMarkers(where, roots)); };
		const first = workspace.activeLeaf!;
		await sweep('window', '.workspace-split.mod-root, .status-bar, .jetty-handle');
		for (const side of [false, true]) {
			await app.setConfig('verticalTabs', side);
			await app.setConfig('jettyVerticalTabs', side);
			await sleep(150);
			if (side) await sweep('tabs down the side', '.workspace-tab-header-container');
			jetty.open({ plank: 'core:trove' });
			await sleep(400);
			await sweep(`Jetty, tabs ${side ? 'down the side' : 'along the top'}`, '.jetty');
			if (!side) for (const p of app.jetty.allPlanks()) { jetty.open({ plank: p.id }); await sleep(200); await sweep(`${p.title} plank`, '.jetty-plank'); }
			jetty.close(true);
		}
		await app.setConfig('verticalTabs', false);
		commands.executeCommandById('app:toggle-stacked-tabs');
		await sleep(300);
		if (document.querySelector('.workspace-tabs.mod-stacked')) await sweep('looseleaf', '.workspace-tabs.mod-stacked');
		else problems.push('looseleaf tabs did not turn on');
		commands.executeCommandById('app:toggle-stacked-tabs');
		await sleep(200);
		// A menu, by the keys: its own arrows move through it, so each row is where a key put it.
		const tab = document.querySelector<HTMLElement>('.workspace-tab-header.is-active')!;
		tab.focus();
		tab.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 60 }));
		await sleep(150);
		if (document.querySelector('.menu')) await sweep('a menu', '.menu');
		else problems.push('a tab has no menu');
		document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await sleep(80);
		jetty.open({ query: 'note' });
		await until(() => !!document.querySelector('.jetty-option.is-selected'), 3000);
		await sleep(400);
		await sweep('searching', '.jetty');
		jetty.close(true);
		app.setting.open();
		for (const page of ['editor', 'files', 'appearance', 'hotkeys', 'plugins', 'security', 'about']) {
			app.setting.openTabById(page);
			await sleep(120);
			await sweep(`Settings, ${page}`, page === 'editor' ? '.modal.mod-settings' : '.modal.mod-settings .vertical-tab-content');
		}
		app.setting.close();
		workspace.setActiveLeaf(first, { focus: false });
		const file = app.vault.getMarkdownFiles()[0]!;
		for (const id of ['app:quick-switcher', 'app:rename-file', 'app:move-file', 'app:delete-file']) {
			commands.executeCommandById(id, { file });
			await sleep(200);
			if (document.querySelector('.modal')) await sweep(id, '.modal');
			document.querySelector<HTMLElement>('.modal-close-button')?.click();
			document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			jetty.close(true);
			await sleep(80);
		}
		return problems.length === 0 || `${problems.length}: ${problems.join('; ')}`;
	});
	for (const name of ['daily-planner', 'bluebook-citations']) if (!app.plugins.getPlugin(name)) await app.plugins.enablePlugin(name);
	if (!app.vault.getFileByPath('Marker tasks.md')) await app.vault.create('Marker tasks.md', '- [ ] Read Donoghue v Stevenson #torts\n- [ ] Moot submissions ⏫\n- [/] Tutorial problem\n');
	if (!app.vault.getFileByPath('Marker cards.md')) await app.vault.create('Marker cards.md', '---\ndeck: Torts\n---\nWhat are the elements of negligence? :: Duty, breach, damage.\n\nWho decided it? :: The House of Lords.\n');
	for (const [style, mode] of looks) await check(`keyboard marker: the same in every built-in plugin's pages (${style}, ${mode})`, async () => {
		await app.setConfig('style', style);
		await app.setConfig('theme', mode);
		const problems: string[] = [];
		const sweep = async (where: string, roots: string) => { problems.push(...await sweepMarkers(where, roots)); };
		const first = workspace.activeLeaf!;
		commands.executeCommandById('daily-planner:open-planner');
		await until(() => !!document.querySelector('.dp-view .dp-input'), 4000);
		const planner = workspace.getLeavesOfType('daily-planner-view')[0]!.view as unknown as { setMode(m: string): void };
		for (const m of ['day', 'week', 'month']) { planner.setMode(m); await sleep(200); await sweep(`planner, ${m}`, '.workspace-leaf:has(.dp-view)'); }
		commands.executeCommandById('tasks:open-tab');
		const tasks = () => workspace.getLeavesOfType('tasks-view')[0]?.view.containerEl;
		await until(() => (tasks()?.querySelectorAll('tr[data-row]').length ?? 0) >= 2, 4000);
		await sweep('tasks, list', '.workspace-leaf:has(.database-view)');
		for (const part of ['Filter', 'Sort', 'Group', 'Columns']) {
			[...(tasks()?.querySelectorAll<HTMLElement>('.view-toolbar button') ?? [])].find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').includes(part))?.click();
			await sleep(120);
			if (document.querySelector('.database-popover, .menu')) await sweep(`tasks, ${part}`, '.database-popover, .menu');
			document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			await sleep(60);
		}
		tasks()?.querySelector<HTMLElement>('[data-focus-key="view-1"]')?.click();
		await until(() => !!tasks()?.querySelector('.database-board'), 3000);
		await sweep('tasks, board', '.database-view');
		tasks()?.querySelector<HTMLElement>('[data-focus-key="view-0"]')?.click();
		const cards = app.plugins.getPlugin('pomodoro-flashcards') as unknown as { studyDeck(d: string, m: string): Promise<void> } | null;
		await cards?.studyDeck('ALL', 'due');
		await until(() => !!document.querySelector('.pomo-fc-view-root button.mod-cta'), 3000);
		await sweep('flashcards, question', '.workspace-leaf:has(.pomo-fc-view-root)');
		[...document.querySelectorAll<HTMLElement>('.pomo-fc-view-root button')].find((b) => b.textContent?.includes('Show answer'))?.click();
		await sleep(150);
		await sweep('flashcards, answer', '.pomo-fc-view-root');
		workspace.setActiveLeaf(first, { focus: false });
		for (const id of ['aglc-citations:page-preview', 'aglc-citations:show-version-history']) {
			commands.executeCommandById(id);
			await sleep(400);
			const at = '.workspace-leaf:has(.aglc-hist-list), .workspace-leaf:has([class*="aglc-pv"])';
			if (document.querySelector(at)) await sweep(id, at);
			workspace.setActiveLeaf(first, { focus: false });
		}
		app.setting.open();
		for (const page of ['aglc-citations', 'bluebook-citations', 'tasks', 'daily-planner', 'pomodoro-flashcards']) {
			app.setting.openTabById(page);
			await sleep(120);
			await sweep(`Settings, ${page}`, '.modal.mod-settings .vertical-tab-content');
		}
		app.setting.close();
		return problems.length === 0 || `${problems.length}: ${problems.join('; ')}`;
	});
	await check('keyboard marker: a click on a button shows none until the next key; another window in front dims it', async () => {
		const problems: string[] = [];
		const button = document.querySelector<HTMLElement>('.status-bar-item[tabindex]')!;
		document.body.classList.remove('keys-lead');
		const r = button.getBoundingClientRect();
		await app.host.app.pointerAt?.(r.x + r.width / 2, r.y + r.height / 2);
		button.focus();
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F13' }));
		if (markers().length !== 1) problems.push(`${markers().length} markers after a key`);
		window.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', movementX: 3 }));
		const strength = () => rgba(getComputedStyle(button).outlineColor)[3]!;
		const full = strength();
		window.dispatchEvent(new Event('blur'));
		await sleep(50);
		if (!button.classList.contains('keeps-marker') || strength() >= full) problems.push(`not dimmed in a window behind another (${full} to ${strength()})`);
		window.dispatchEvent(new Event('focus'));
		if (document.querySelector('.keeps-marker') || document.body.classList.contains('window-away')) problems.push('still dimmed when it is back in front');
		return problems.length === 0 || problems.join('; ');
	});
	await pretendFocus(false);
	await app.setConfig('style', was.style);
	await app.setConfig('theme', was.theme);
	await app.setConfig('verticalTabs', was.vertical);
	await app.setConfig('jettyVerticalTabs', was.jettyVertical);
}
