/** Smoke checks: the keyboard reaches everything a click does. */
import { type App, MarkdownView } from '@ragstone/api';
import { type CheckFn, isCompact, sleep, until } from './harness';

/** What a click works on: buttons and tabs, resize edges, clickable icons and status bar items. */
const CLICKABLE = [
	'[role=button]', '[role=tab]', '[role=checkbox]:not([aria-disabled=true])', '[role=switch]', '[role=radio]', '[role=treeitem]',
	'[role=slider]', '.clickable-icon', '.mod-clickable', '.jetty-resize', '.jetty-pinned-resize', '.workspace-leaf-resize-handle',
].join(', ');
/** What the keyboard can be on. */
const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex], [contenteditable="true"]';
/** Options and menu items, which the list they are in moves through (from its search field, say). */
const MANAGED = '[role=option], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], .suggestion-item';

/** Everything on screen a click works on that the keyboard cannot be on, nor anything around it. */
export function unreachable(root: ParentNode = document.body): string[] {
	const out: string[] = [];
	for (const el of root.querySelectorAll<HTMLElement>(CLICKABLE)) {
		if (!el.getClientRects().length || el.closest('[inert], [hidden], [aria-hidden=true], .cm-editor') || el.closest(MANAGED)) continue;
		if (el.matches(':disabled, [aria-disabled=true]') || el.closest(FOCUSABLE)) continue;
		const cls = [...el.classList].filter((c) => !/^is-/.test(c)).join('.');
		out.push(`${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`);
	}
	return [...new Set(out)];
}

export async function keyboardChecks(app: App, check: CheckFn): Promise<void> {
	const { workspace, commands, vault } = app;
	const key = (el: Element | null | undefined, k: string, mods: KeyboardEventInit = {}) =>
		el?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods }));

	await check('keyboard: everything a click works on can take the keyboard, in the main screens', async () => {
		const problems: string[] = [];
		const audit = (where: string) => { const bad = unreachable(); if (bad.length) problems.push(`${where}: ${bad.join(', ')}`); };
		const first = workspace.activeLeaf!;
		const second = await workspace.duplicateLeaf(first, 'vertical');
		await sleep(150);
		audit('two panes');
		const d = (app as unknown as { jettyUI?: { open(o?: { plank?: string }): void; close(hide?: boolean): void } }).jettyUI!;
		d.open();
		await sleep(150);
		audit('the Jetty');
		d.close(true);
		await sleep(80);
		app.setting.open();
		await sleep(150);
		audit('Settings');
		app.setting.close();
		await sleep(80);
		if (await app.plugins.enablePlugin('daily-planner')) {
			commands.executeCommandById('daily-planner:open-planner');
			await until(() => workspace.getLeavesOfType('daily-planner-view').length > 0, 3000);
			const view = workspace.getLeavesOfType('daily-planner-view')[0]!.view as unknown as { setMode(m: 'day' | 'week' | 'month'): void };
			for (const mode of ['day', 'week', 'month'] as const) {
				view.setMode(mode);
				await sleep(200);
				audit(`the Daily Planner's ${mode}`);
			}
			workspace.detachLeavesOfType('daily-planner-view');
			await sleep(80);
			await app.plugins.disablePlugin('daily-planner');
		}
		second.detach();
		await sleep(80);
		return problems.length === 0 || problems.join('; ');
	});

	await check('keyboard: the arrows go from every control to one beside it, and never the wrong way or out of sight', async () => {
		const problems: string[] = [];
		const vis = (el: HTMLElement) => el.getClientRects().length > 0 && !el.closest('[inert], [hidden], [aria-hidden=true]');
		const nameOf = (el: Element | null) => !el || el === document.body ? 'nothing' : `${[...el.classList][0] ?? el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 24)}"`;
		/** Press each arrow on each Tab stop in `root` (three of a kind are enough). */
		const walk = async (where: string, root: () => ParentNode | null, again?: () => unknown) => {
			const stops = () => [...root()?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []].filter((el) =>
				el.tabIndex >= 0 && vis(el) && !el.closest('.cm-editor, .markdown-reading-view') && !el.querySelector('button, input, [tabindex="0"]') && !el.matches('textarea, [role=separator], .jetty-resize, .jetty-pinned-resize'));
			const kinds = new Map<string, number>();
			for (let i = 0; i < stops().length && i < 60; i++) {
				const kind = stops()[i]!.className.replace(/is-\S+/g, '').trim();
				kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
				if (kinds.get(kind)! > 3) continue;
				let moved = false, label = '';
				for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
					if (again) { again(); await sleep(20); }
					const el = stops()[i];
					if (!el) break;
					// → on a plank's row shows its actions, in the search field.
					if (k === 'ArrowRight' && el.dataset.jettyActions !== undefined) continue;
					el.focus({ preventScroll: true });
					label = nameOf(el);
					key(el, k);
					await sleep(4);
					const to = document.activeElement as HTMLElement;
					if (to === el) continue;
					moved = true;
					if (to === document.body || !vis(to)) { problems.push(`${where}: ${k} from ${label} loses the keyboard`); continue; }
					// (A folded search field opens over the folder's name it was reached from.)
					if (!vis(el) || to.closest('.dp-mini-cal-grid, .cm-editor')) continue;
					// Both as they are now: the move may have scrolled them.
					const a = el.getBoundingClientRect(), b = to.getBoundingClientRect();
					if (k === 'ArrowUp' ? b.top > a.top + 4 : k === 'ArrowDown' ? b.bottom < a.bottom - 4 : k === 'ArrowLeft' ? b.left > a.left + 4 : b.right < a.right - 4) problems.push(`${where}: ${k} from ${label} goes back to ${nameOf(to)}`);
				}
				if (!moved && stops().length > 1) problems.push(`${where}: no arrow leaves ${label || kind}`);
			}
		};
		const ui = (app as unknown as { jettyUI: { open(o?: { plank?: string }): void; close(hide?: boolean): void } }).jettyUI;
		const window_ = () => document.querySelector('.workspace')?.parentElement ?? null;
		const first = workspace.activeLeaf!;
		await walk('tabs along the top', window_);
		const second = await workspace.duplicateLeaf(first, 'vertical');
		await app.setConfig('verticalTabs', true);
		await sleep(200);
		await walk('tabs down the side', window_);
		await app.setConfig('verticalTabs', false);
		second.detach();
		await sleep(80);
		first.parent!.setStacked(true);
		await sleep(200);
		await walk('looseleaf', window_);
		first.parent!.setStacked(false);
		await sleep(80);
		for (const side of [true, false]) {
			await app.setConfig('jettyVerticalTabs', side);
			const again = () => ui.open({ plank: 'core:trove' });
			again();
			await sleep(350);
			await walk(`the Jetty, planks ${side ? 'down its side' : 'along its top'}`, () => document.querySelector('.jetty'), again);
			ui.close(true);
			await sleep(300);
		}
		await app.setConfig('jettyVerticalTabs', true);
		app.setting.open();
		await sleep(150);
		await walk('Settings', () => document.querySelector('.modal.mod-settings'));
		app.setting.close();
		await sleep(80);
		return problems.length === 0 || problems.join('; ');
	});

	await check('keyboard: in Settings the arrows go past a drop-down, both ways and through a whole page; Enter opens its list, and Esc closes it', async () => {
		// A touch screen's drop-downs open the system's picker.
		if (document.body.classList.contains('is-touch')) return true;
		const problems: string[] = [];
		app.setting.openTabById('editor');
		await sleep(80);
		const press = (key: string, altKey = false) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, altKey, bubbles: true, cancelable: true }));
		const list = () => document.querySelector<HTMLElement>('.menu.mod-select');
		const at = () => document.activeElement as HTMLElement;
		const settingOf = (el: Element) => el.closest('.setting-item')?.querySelector('.setting-item-name')?.textContent ?? el.className;
		const drops = [...document.querySelectorAll<HTMLSelectElement>('.modal .setting-item select')];
		if (drops.length < 3) problems.push(`only ${drops.length} drop-downs`);
		for (const drop of drops) {
			const was = drop.value;
			for (const key of ['ArrowDown', 'ArrowUp']) {
				drop.focus();
				press(key);
				await sleep(20);
				const moved = at().getBoundingClientRect().top - drop.getBoundingClientRect().top;
				if (list() || drop.value !== was || at() === drop || (key === 'ArrowDown' ? moved <= 0 : moved >= 0)) problems.push(`${key} from ${settingOf(drop)}: at ${settingOf(at())}, list ${!!list()}, ${was} → ${drop.value}`);
			}
		}
		const drop = drops[0]!;
		const was = drop.value;
		for (const [key, alt] of [['Enter', false], [' ', false], ['ArrowDown', true]] as const) {
			drop.focus();
			press(key, alt);
			await sleep(30);
			const chosen = at();
			if (!list()?.contains(chosen)) { problems.push(`${alt ? 'Alt+' : ''}${key || 'Space'} did not open the list`); continue; }
			press('ArrowDown');
			await sleep(20);
			if (at() === chosen || !list()?.contains(at())) problems.push('↓ did not move in the list');
			press('Escape');
			await sleep(30);
			if (list() || at() !== drop || drop.value !== was) problems.push(`Esc: list ${!!list()}, at ${settingOf(at())}, ${was} → ${drop.value}`);
		}
		if (!document.querySelector('.modal.mod-settings')) problems.push('Esc closed Settings with the list');
		app.setting.close();
		return problems.length === 0 || problems.join('; ');
	});

	await check('keyboard: Settings tabs follow keyboard focus as in the Jetty', async () => {
		const problems: string[] = [];
		const compact = isCompact();
		const nextKey = compact ? 'ArrowRight' : 'ArrowDown';
		const prevKey = compact ? 'ArrowLeft' : 'ArrowUp';
		const enterKey = compact ? 'ArrowDown' : 'ArrowRight';
		const backKey = compact ? 'ArrowUp' : 'ArrowLeft';
		app.setting.openTabById('editor');
		await sleep(60);
		const search = document.querySelector<HTMLInputElement>('.modal.mod-settings .settings-search')!;
		const title = () => document.querySelector('.settings-titlebar-current')?.textContent ?? '';
		const activeTab = () => document.querySelector<HTMLElement>('.vertical-tab-nav-item.is-active');
		search.focus();
		key(search, 'ArrowDown');
		await sleep(30);
		const first = activeTab();
		if (document.activeElement !== first || first?.textContent !== 'Editor') problems.push(`↓ from search: at ${(document.activeElement as HTMLElement | null)?.textContent}, active ${first?.textContent}`);
		// Step through several tabs, including Hotkeys (which must not steal focus while stepping).
		const seen: string[] = [first?.textContent ?? ''];
		for (let i = 0; i < 4; i++) {
			key(document.activeElement, nextKey);
			await sleep(40);
			const now = activeTab();
			if (document.activeElement !== now) problems.push(`${nextKey} #${i + 1}: focus at ${(document.activeElement as HTMLElement | null)?.className}, active ${now?.textContent}`);
			if (title() !== now?.textContent) problems.push(`${nextKey} #${i + 1}: title "${title()}" !== active "${now?.textContent}"`);
			if (now?.textContent) seen.push(now.textContent);
		}
		if (new Set(seen).size < 4) problems.push(`tabs did not advance: ${seen.join(' → ')}`);
		// Enter the page and return to the active tab (never another tab).
		const onTab = activeTab();
		key(document.activeElement, enterKey);
		await sleep(30);
		if (!document.querySelector('.vertical-tab-content-container')?.contains(document.activeElement)) problems.push(`${enterKey} did not enter page from ${onTab?.textContent}`);
		if (!compact) {
			key(document.activeElement, backKey);
			await sleep(30);
			if (document.activeElement !== onTab || activeTab() !== onTab) problems.push(`${backKey} returned to ${(document.activeElement as HTMLElement | null)?.textContent} instead of ${onTab?.textContent}`);
		}
		// Step back up to the first tab and past it into search.
		activeTab()?.focus();
		for (let i = 0; i < 4; i++) { key(document.activeElement, prevKey); await sleep(20); }
		if (activeTab()?.textContent !== 'Editor' || document.activeElement !== activeTab()) problems.push(`stepping back landed on ${activeTab()?.textContent}`);
		key(document.activeElement, 'ArrowUp');
		await sleep(20);
		if (document.activeElement !== search) problems.push(`↑ from first tab went to ${(document.activeElement as HTMLElement | null)?.className}`);
		app.setting.close();
		return problems.length === 0 || problems.join('; ');
	});

	await check('keyboard: the arrows resize panes and the Jetty; the status bar takes the keyboard', async () => {
		const problems: string[] = [];
		// Pane dividers: a narrow window shows one pane at a time.
		if (!isCompact()) {
			const first = workspace.activeLeaf!;
			const second = await workspace.duplicateLeaf(first, 'vertical');
			await sleep(150);
			const handle = document.querySelector<HTMLElement>('.workspace-split.mod-root > .workspace-leaf-resize-handle');
			const width = () => first.parent?.containerEl.getBoundingClientRect().width ?? 0;
			const before = width();
			if (handle?.tabIndex !== 0) problems.push('a pane divider is not a Tab stop');
			key(handle, 'ArrowRight', { shiftKey: true });
			await sleep(80);
			if (!(width() > before + 20)) problems.push(`⇧→ on the divider: ${Math.round(before)} → ${Math.round(width())}px`);
			second.detach();
			await sleep(80);
		}
		const d = (app as unknown as { jettyUI?: { open(): void; close(hide?: boolean): void } }).jettyUI!;
		d.open();
		await sleep(150);
		const edge = document.querySelector<HTMLElement>('.jetty-resize');
		const h = Number(app.config.jettyHeight);
		key(edge, 'ArrowDown');
		await sleep(50);
		if (!(Number(app.config.jettyHeight) > h)) problems.push(`↓ on the Jetty's edge: ${h} → ${app.config.jettyHeight}`);
		key(edge, 'ArrowUp');
		await sleep(50);
		d.close(true);
		await sleep(80);
		const jettyBtn = document.querySelector<HTMLElement>('.status-bar .status-bar-item.mod-clickable[aria-label="Open the Jetty"]');
		if (jettyBtn?.tabIndex !== 0 || jettyBtn.getAttribute('role') !== 'button') problems.push('the status bar\'s Jetty button is not a Tab stop');
		jettyBtn?.focus();
		key(jettyBtn, 'Enter');
		await until(() => app.jettyOpen, 1500);
		if (!app.jettyOpen) problems.push('Enter on the status bar\'s Jetty button did not open it');
		d.close(true);
		await sleep(80);
		return problems.length === 0 || problems.join('; ');
	});

	await check('keyboard: ⌥↓ ⌥↑ move a plank tab, ⌥← ⌥→ a looseleaf page; a link previews from the cursor', async () => {
		const problems: string[] = [];
		// A plank tab, one place along.
		const d = (app as unknown as { jettyUI?: { open(o?: { plank?: string }): void; close(hide?: boolean): void } }).jettyUI!;
		d.open();
		await sleep(150);
		const ids = () => [...document.querySelectorAll<HTMLElement>('.jetty-tab')].map((t) => t.dataset.plank);
		const order = ids();
		const tab = document.querySelector<HTMLElement>('.jetty-tab');
		tab?.focus();
		const side = !!document.querySelector('.jetty.has-side-tabs');
		key(tab, side ? 'ArrowDown' : 'ArrowRight', { altKey: true });
		await until(() => ids()[1] === order[0], 2000);
		if (ids()[1] !== order[0]) problems.push(`⌥↓ on the first plank tab: ${ids().slice(0, 3).join(', ')}`);
		const moved = document.querySelector<HTMLElement>(`.jetty-tab[data-plank="${order[0]}"]`);
		moved?.focus();
		key(moved, side ? 'ArrowUp' : 'ArrowLeft', { altKey: true });
		await until(() => ids()[0] === order[0], 2000);
		d.close(true);
		await sleep(80);
		// A looseleaf page, by its spine.
		const a = await vault.create('Key spine A.md', '# A\n');
		const b = await vault.create('Key spine B.md', '# B\nSee [[Key spine A]] here.\n');
		await workspace.getLeaf('tab').openFile(a);
		await workspace.getLeaf('tab').openFile(b);
		await sleep(150);
		const tabs = workspace.activeLeaf!.parent!;
		tabs.setStacked(true);
		await sleep(200);
		const leafB = tabs.children.find((l) => (l.view as MarkdownView).file === b)!;
		const at = tabs.children.indexOf(leafB);
		const spine = leafB.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine');
		spine?.focus();
		key(spine, 'ArrowLeft', { altKey: true });
		await sleep(100);
		if (tabs.children.indexOf(leafB) !== at - 1) problems.push(`⌥← on a spine: ${at} → ${tabs.children.indexOf(leafB)}`);
		tabs.setStacked(false);
		await sleep(150);
		// The link at the cursor, previewed.
		workspace.setActiveLeaf(leafB, { focus: true });
		await sleep(100);
		const editor = (leafB.view as MarkdownView).editor;
		const text = editor.getValue();
		editor.setCursor(editor.offsetToPos(text.indexOf('Key spine A') + 3));
		await sleep(50);
		commands.executeCommandById('editor:preview-link');
		await until(() => !!document.querySelector('.hover-popover'), 2000);
		if (!document.querySelector('.hover-popover')) problems.push('Preview the link at the cursor showed nothing');
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await sleep(100);
		if (document.querySelector('.hover-popover')) problems.push('Escape did not close the preview');
		const welcome = vault.getFileByPath('Welcome.md');
		if (welcome) await workspace.getLeaf(false).openFile(welcome);
		for (const l of [...tabs.children]) if ((l.view as MarkdownView).file === a || (l.view as MarkdownView).file === b) l.detach();
		await sleep(80);
		await vault.delete(a);
		await vault.delete(b);
		return problems.length === 0 || problems.join('; ');
	});
}
