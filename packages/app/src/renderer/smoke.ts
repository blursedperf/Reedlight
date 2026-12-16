/**
 * Smoke test, run by `npm run smoke` (Electron offscreen, on a throwaway vault). Exercises the core app
 * and the AGLC4 plugin end to end, and checks that network access is refused. Not part of the normal
 * app flow: it only runs when the main process was started with --smoke.
 *
 * The checks are in smoke/, one file for each area, run in this order: later checks depend on what earlier ones
 * leave behind.
 */
import { type App, MarkdownView, Platform, type TFile } from '@fen/api';
import { type Check, type CheckResult, keyboardAway, sleep, startupTimes, until, WIDE_ONLY } from './smoke/harness';
import { noteChecks } from './smoke/notes';
import { mediaChecks } from './smoke/media';
import { homebaseChecks } from './smoke/homebases';
import { editorChecks } from './smoke/editor';
import { spellingChecks } from './smoke/spelling';
import { previewChecks } from './smoke/preview';
import { commandChecks } from './smoke/commands';
import { aglc4Checks } from './smoke/aglc4';
import { layoutChecks } from './smoke/layout';
import { themingChecks } from './smoke/theming';
import { docketChecks } from './smoke/jetty';
import { tilingChecks } from './smoke/tiling';
import { lockingChecks } from './smoke/locking';
import { titleChecks } from './smoke/titles';
import { conflictChecks } from './smoke/conflicts';
import { TabsModal } from './compact';
import { applyKeyboard } from './layout-mode';
import { AFTER_LIFT, HOLD, holdOpensMenu, LongPress } from './long-press';
export { runBench } from './smoke/bench';
export { runShots } from './smoke/shots';

export async function runSmoke(app: App): Promise<void> {
	const checks: Check[] = [];
	const notices: string[] = [];
	(globalThis as { __fenNotices?: string[] }).__fenNotices = notices;
	const check = async (name: string, fn: () => Promise<CheckResult> | CheckResult) => {
		// On a narrow window (an iPhone) what needs a wide one is not offered: those checks say so and are skipped.
		const wide = document.body.classList.contains('is-compact') ? WIDE_ONLY.find(([prefix]) => name.startsWith(prefix)) : undefined;
		if (wide) { checks.push({ name, ok: true, skipped: `needs a wide window: ${wide[1]}` }); return; }
		const t0 = performance.now();
		const ms = () => Math.round(performance.now() - t0);
		try {
			const r = await fn();
			if (typeof r === 'object') { checks.push({ name, ok: true, skipped: r.skip, ms: ms() }); return; }
			checks.push({ name, ok: r === true, detail: typeof r === 'string' ? r : undefined, ms: ms() });
		} catch (e) {
			checks.push({ name, ok: false, detail: e instanceof Error ? `${e.message}\n${e.stack}` : String(e), ms: ms() });
		}
	};
	const { vault, workspace, commands } = app;
	await noteChecks(app, check);
	await mediaChecks(app, check);
	await homebaseChecks(app, check);
	await editorChecks(app, check);
	await spellingChecks(app, check);
	await previewChecks(app, check);
	await commandChecks(app, check);
	await aglc4Checks(app, check, notices);
	await layoutChecks(app, check);
	await themingChecks(app, check);

	await docketChecks(app, check);
	await tilingChecks(app, check);
	await lockingChecks(app, check);
	await titleChecks(app, check);
	await conflictChecks(app, check);
	await check('layout: the window\'s width sets body.is-compact; the device flags follow the host', async () => {
		const real = Object.getOwnPropertyDescriptor(window, 'innerWidth');
		const at = (w: number) => { Object.defineProperty(window, 'innerWidth', { value: w, configurable: true }); window.dispatchEvent(new Event('resize')); return document.body.classList.contains('is-compact'); };
		const wide = at(1200);
		const narrow = at(393);
		const back = at(1200);
		if (real) Object.defineProperty(window, 'innerWidth', real); else delete (window as { innerWidth?: number }).innerWidth;
		window.dispatchEvent(new Event('resize'));
		const f = app.host.formFactor ?? 'desktop';
		const flags = Platform.isDesktopApp === (f === 'desktop') && Platform.isMobile === (f !== 'desktop') && Platform.isPhone === (f === 'phone') && Platform.isTablet === (f === 'tablet') && Platform.isIosApp === (app.host.platform === 'ios');
		return (!wide && narrow && !back && flags) || `wide=${wide} narrow=${narrow} back=${back} flags=${flags} (${f})`;
	});

	await check('compact layout: one pane, its tabs behind "Open tabs", no tiling, swipe in from the left to go back', async () => {
		const problems: string[] = [];
		const real = Object.getOwnPropertyDescriptor(window, 'innerWidth');
		const width = (w: number) => { Object.defineProperty(window, 'innerWidth', { value: w, configurable: true }); window.dispatchEvent(new Event('resize')); };
		const shown = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.offsetParent !== null);
		// Two notes (earlier checks rename some): Welcome and any other.
		const welcome = vault.getFileByPath('Welcome.md')!;
		const second = vault.getMarkdownFiles().find((f) => f !== welcome && !f.path.includes('/'))!;
		// Two panes, as a desktop layout might bring (on a phone too: the check starts as if the window were wide).
		width(1200);
		await sleep(150);
		await workspace.getLeaf(false).openFile(welcome);
		commands.executeCommandById('app:split-right');
		await sleep(150);
		const panesBefore = workspace.rootTabs().length;
		try {
			width(393);
			await sleep(150);
			if (!workspace.singlePane) problems.push('not one pane at a time');
			if (shown('.workspace-split.mod-root .workspace-tabs').length !== 1) problems.push(`${shown('.workspace-split.mod-root .workspace-tabs').length} panes showing`);
			if (shown('.workspace-tab-header-container').length) problems.push('a tab bar shows');
			if (commands.isAvailable(commands.findCommand('app:split-right')!)) problems.push('Split right is offered');
			if (commands.isAvailable(commands.findCommand('app:focus-pane-left')!)) problems.push('moving between panes is offered');
			// What would split opens as a tab in this pane.
			const before = workspace.rootTabs().length;
			const leaf = workspace.getLeaf('split');
			if (workspace.rootTabs().length !== before) problems.push('a split made a new pane');
			leaf.detach();
			await sleep(80);
			// Open tabs: every tab, in every pane; choosing one shows it.
			const button = shown('.workspace-tabs.mod-active .view-action.mod-open-tabs')[0];
			if (!button) problems.push('no Open tabs button');
			button?.click();
			await sleep(150);
			const rows = [...document.querySelectorAll<HTMLElement>('.modal.mod-open-tabs .open-tabs-go')];
			let leaves = 0;
			workspace.iterateRootLeaves(() => { leaves++; });
			if (rows.length !== leaves) problems.push(`Open tabs lists ${rows.length} of ${leaves}`);
			const other = rows.find((r) => !r.parentElement!.classList.contains('is-active'));
			other?.click();
			await sleep(150);
			if (document.querySelector('.modal.mod-open-tabs')) problems.push('Open tabs did not close');
			if (shown('.workspace-split.mod-root .workspace-tabs').length !== 1) problems.push('after choosing a tab, not one pane showing');
			// The title in the header opens the tab's menu (the tab bar is hidden).
			const title = shown('.workspace-tabs.mod-active .view-header-title')[0];
			if (title) {
				const tr = title.getBoundingClientRect();
				title.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: tr.left + 5, clientY: tr.top + 5 }));
				const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].map((i) => i.textContent ?? '');
				if (!items.some((t) => /^Close/.test(t))) problems.push(`the header title's menu: ${items.join('|')}`);
				window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
				document.querySelectorAll('.menu').forEach((m) => m.remove());
			} else problems.push('no title in the header');
			// Swipe in from the left edge: back.
			await workspace.getLeaf(false).openFile(welcome);
			await workspace.getLeaf(false).openFile(second);
			await sleep(100);
			const root = workspace.containerEl;
			const touch = (type: string, x: number) => root.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: root, clientX: x, clientY: 300 })] }));
			touch('touchstart', 6); touch('touchmove', 40); touch('touchmove', 110); touch('touchend', 110);
			await sleep(200);
			const back = workspace.getActiveFile()?.path;
			if (back !== 'Welcome.md') problems.push(`swiping back from ${second.path} showed ${back}`);
			// A swipe that starts away from the edge does nothing.
			touch('touchstart', 200); touch('touchmove', 320); touch('touchend', 320);
			await sleep(200);
			if (workspace.getActiveFile()?.path !== 'Welcome.md') problems.push('a swipe away from the edge went back');
			// Wide again: the panes are all still there, and tiling is back.
			width(1200);
			await sleep(150);
			if (workspace.singlePane) problems.push('still one pane at a time when wide');
			if (workspace.rootTabs().length < panesBefore) problems.push('a pane was lost');
			if (!commands.isAvailable(commands.findCommand('app:split-right')!)) problems.push('Split right is not back');
			commands.executeCommandById('app:close-other-panes');
			await sleep(80);
		} finally {
			if (real) Object.defineProperty(window, 'innerWidth', real); else delete (window as { innerWidth?: number }).innerWidth;
			window.dispatchEvent(new Event('resize'));
			await sleep(150);
		}
		return problems.length === 0 || problems.join('; ');
	});

	await check('a long note name: its title wraps in the note, and Open tabs cuts it short instead of scrolling sideways', async () => {
		const problems: string[] = [];
		const long = 'Mabo v Queensland (No 2) native title recognition extinguishment and the limits of the common law revisited';
		const note = vault.getFileByPath(`${long}.md`) ?? await vault.create(`${long}.md`, 'Text.');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const v = leaf.view as MarkdownView;
		if (v.getMode() !== 'source') await v.setMode('source');
		await sleep(150);
		const title = leaf.view.containerEl.querySelector<HTMLTextAreaElement>('textarea.inline-title');
		if (!title) problems.push('no title');
		else {
			if (title.scrollWidth > title.clientWidth + 1) problems.push('the title runs past its width');
			const line = parseFloat(getComputedStyle(title).lineHeight) || 30;
			if (title.clientWidth < 900 && title.getBoundingClientRect().height < line * 1.5) problems.push(`the title is one line (${Math.round(title.getBoundingClientRect().height)}px) at ${title.clientWidth}px wide`);
			if (title.scrollHeight > title.clientHeight + 1) problems.push('the title is cut off at the foot');
		}
		const tabs = new TabsModal(app);
		tabs.open();
		await sleep(100);
		const content = tabs.modalEl.querySelector<HTMLElement>('.modal-content');
		if (content && content.scrollWidth > content.clientWidth + 1) problems.push(`Open tabs scrolls sideways (${content.scrollWidth} in ${content.clientWidth})`);
		const row = [...tabs.modalEl.querySelectorAll<HTMLElement>('.open-tabs-title')].find((t) => t.textContent === long);
		if (!row) problems.push('the note is not in Open tabs');
		else if (row.getBoundingClientRect().right > tabs.modalEl.getBoundingClientRect().right) problems.push('its name runs out of Open tabs');
		tabs.close();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('compact layout: no tiling, panel editing, page preview or hotkey editor; touch screens keep a density of their own', async () => {
		const problems: string[] = [];
		const cmds = ['app:split-right', 'app:arrange-panels', 'app:new-panel', 'aglc-citations:page-preview'];
		const available = (id: string) => { const c = app.commands.findCommand(id); return !!c && app.commands.isAvailable(c); };
		const had = document.body.classList.contains('is-compact');
		document.body.classList.remove('is-compact');
		for (const id of cmds) if (!available(id)) problems.push(`${id} is not available on a wide window`);
		document.body.classList.add('is-compact');
		try {
			for (const id of cmds) if (available(id)) problems.push(`${id} is offered while compact`);
			if (!available('app:docket')) problems.push('the Jetty is not offered while compact');
			const tabs = (app.setting as unknown as { coreTabs: { id: string; shown(): boolean }[] }).coreTabs;
			if (tabs.find((t) => t.id === 'hotkeys')?.shown() !== false) problems.push('the hotkey editor shows while compact');
			if (tabs.filter((t) => t.shown()).length < 4) problems.push('other settings pages went too');
			const editor = tabs.find((t) => t.id === 'editor') as unknown as { containerEl: HTMLElement; display(): void; hide(): void };
			editor.containerEl.empty(); editor.display();
			if (editor.containerEl.textContent?.includes('Vim key bindings')) problems.push('Vim key bindings offered while compact');
			editor.hide();
		} finally {
			document.body.classList.toggle('is-compact', had);
		}
		if (!had && !available('app:split-right')) problems.push('splitting is not back on a wide window');
		// Density: a touch screen's own, spacious until chosen; a computer's is the saved one.
		const key = app.densityKey();
		const want = key === 'touchDensity' ? app.config.touchDensity ?? 'spacious' : app.config.density;
		if (!document.body.classList.contains(`density-${want}`)) problems.push(`density is not ${want} (${key})`);
		if (Platform.isMobileApp !== (key === 'touchDensity')) problems.push(`${key} on ${Platform.isMobileApp ? 'a touch screen' : 'a computer'}`);
		return problems.length === 0 || problems.join('; ');
	});

	await check('compact layout: the Jetty opens from a button at the bottom, as a sheet; a swipe down closes it', async () => {
		const problems: string[] = [];
		await keyboardAway();
		const real = Object.getOwnPropertyDescriptor(window, 'innerWidth');
		const width = (w: number) => { Object.defineProperty(window, 'innerWidth', { value: w, configurable: true }); window.dispatchEvent(new Event('resize')); };
		const ui = (app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI;
		const docketEl = document.querySelector<HTMLElement>('.docket')!;
		const isOpen = () => !docketEl.hidden;
		try {
			ui?.close(true);
			width(393);
			await sleep(150);
			const handle = document.querySelector<HTMLElement>('.docket-handle');
			if (handle && handle.offsetParent !== null) problems.push('the top Jetty handle shows');
			const button = document.querySelector<HTMLElement>('.compact-docket-button');
			const b = button?.getBoundingClientRect();
			if (!button || button.offsetParent === null || !b) problems.push('no Jetty button');
			else {
				if (b.height < 44) problems.push(`the Jetty button is ${Math.round(b.height)}px tall`);
				if (b.bottom < window.innerHeight - 2) problems.push(`the Jetty button is not at the bottom (${Math.round(b.bottom)} of ${window.innerHeight})`);
			}
			button?.click();
			await sleep(250);
			if (!isOpen()) problems.push('the button did not open the Jetty');
			// A touch screen: no cursor in the search field, so no keyboard covers the panels. A mouse: the cursor is there.
			const typing = document.activeElement instanceof HTMLInputElement && docketEl.contains(document.activeElement);
			if (typing !== !document.body.classList.contains('is-touch')) problems.push(typing ? 'the search field took the keyboard on a touch screen' : 'no cursor in the search field with a mouse');
			const d = docketEl.getBoundingClientRect();
			if (Math.abs(d.bottom - window.innerHeight) > 2) problems.push(`the sheet ends at ${Math.round(d.bottom)}, not the bottom (${window.innerHeight})`);
			// Widths against the page's real layout width (the check only pretends the window is narrow).
			const pageW = document.documentElement.clientWidth;
			if (d.left < -1 || d.right > pageW + 1) problems.push(`the sheet is ${Math.round(d.left)}..${Math.round(d.right)} of ${pageW}`);
			const tabs = docketEl.querySelector<HTMLElement>('.docket-tabs')!.getBoundingClientRect();
			if (tabs.right > pageW + 1) problems.push('the panel tabs run past the window');
			for (const sel of ['.docket-foot', '.docket-resize', '.docket-mode']) if (docketEl.querySelector<HTMLElement>(sel)?.offsetParent) problems.push(`${sel} shows`);
			if (!docketEl.querySelector<HTMLElement>('.compact-docket-grab')?.offsetParent) problems.push('no grab bar');
			// A swipe down on its top closes it.
			const head = docketEl.querySelector<HTMLElement>('.docket-head')!;
			const touch = (type: string, y: number) => head.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 2, target: head, clientX: 200, clientY: y })] }));
			touch('touchstart', d.top + 20); touch('touchmove', d.top + 60); touch('touchmove', d.top + 120); touch('touchend', d.top + 120);
			await sleep(200);
			if (isOpen()) problems.push('a swipe down did not close it');
			// The button opens and closes it.
			button?.click(); await sleep(200);
			const opened = isOpen();
			button?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); button?.click(); await sleep(200);
			if (!opened || isOpen()) problems.push(`the button does not open and close it (opened=${opened}, then open=${isOpen()})`);
			ui?.close(true);
			width(1200);
			await sleep(150);
			if (document.querySelector<HTMLElement>('.compact-docket-button')?.offsetParent) problems.push('the bottom button shows on a wide window');
		} finally {
			ui?.close(true);
			if (real) Object.defineProperty(window, 'innerWidth', real); else delete (window as { innerWidth?: number }).innerWidth;
			window.dispatchEvent(new Event('resize'));
			await sleep(150);
		}
		return problems.length === 0 || problems.join('; ');
	});

	await check('keyboard toolbar: above the on-screen keyboard while a note is edited; each button does its edit and keeps the keyboard', async () => {
		const problems: string[] = [];
		await keyboardAway();
		const note = vault.getFileByPath('Toolbar smoke.md') ?? await vault.create('Toolbar smoke.md', 'Duty of care');
		await workspace.getLeaf(false).openFile(note);
		const v = workspace.getActiveViewOfType(MarkdownView)!;
		if (v.getMode() !== 'source') await v.setMode('source');
		v.editor.setValue('Duty of care');
		const cm = v.editor.cm;
		const bar = document.querySelector<HTMLElement>('.keyboard-toolbar');
		const button = (label: string) => [...(bar?.querySelectorAll<HTMLElement>('.keyboard-toolbar-button') ?? [])].find((b) => b.getAttribute('aria-label')!.startsWith(label)) ?? null;
		const press = (label: string) => {
			const b = button(label);
			if (!b) { problems.push(`no "${label}" button`); return; }
			const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
			b.dispatchEvent(down);
			if (!down.defaultPrevented) problems.push(`"${label}" would take the keyboard from the note`);
			b.click();
		};
		try {
			cm.focus();
			cm.dispatch({ selection: { anchor: 0, head: 4 } });
			await sleep(50);
			// (Focusing the note can bring up the simulator's real keyboard; then the toolbar rightly shows.)
			if (bar?.offsetParent && !document.body.classList.contains('has-keyboard')) problems.push('the toolbar shows with no keyboard');
			applyKeyboard(document.body, 300, window.innerHeight - 300);
			await sleep(50);
			if (!bar?.offsetParent) problems.push('the toolbar does not show with the keyboard up');
			if (document.querySelector<HTMLElement>('.status-bar')?.offsetParent) problems.push('the status bar shows under the toolbar');
			for (const label of ['Footnote', 'Cite a kind of source']) if (!button(label)?.offsetParent) problems.push(`no ${label} button with AGLC4 on`);
			press('Bold'); await sleep(30);
			if (v.editor.getValue() !== '**Duty** of care') problems.push(`bold: ${JSON.stringify(v.editor.getValue())}`);
			press('Make or tick task'); await sleep(30);
			if (v.editor.getValue() !== '- [ ] **Duty** of care') problems.push(`task: ${JSON.stringify(v.editor.getValue())}`);
			press('Make or tick task'); await sleep(30);
			if (v.editor.getValue() !== '- [x] **Duty** of care') problems.push(`done: ${JSON.stringify(v.editor.getValue())}`);
			v.editor.setValue('Negligence');
			press('Heading level'); await sleep(30);
			if (v.editor.getValue() !== '# Negligence') problems.push(`heading: ${JSON.stringify(v.editor.getValue())}`);
			press('Undo'); await sleep(30);
			if (v.editor.getValue() !== 'Negligence') problems.push(`undo: ${JSON.stringify(v.editor.getValue())}`);
			cm.dispatch({ selection: { anchor: cm.state.doc.length } });
			press('Slash menu'); await sleep(250);
			if (!v.editor.getValue().endsWith(' /')) problems.push(`slash: ${JSON.stringify(v.editor.getValue())}`);
			// (The popup is fixed, so it has no offsetParent: count its items.)
			if (!(await until(() => document.querySelectorAll('.suggestion-container .suggestion-item').length > 0, 1000))) problems.push('the slash menu did not open');
			document.querySelector('.suggestion-container') && cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
			await sleep(50);
			if (!cm.contentDOM.contains(document.activeElement)) problems.push('a button took the keyboard from the note');
			press('Put the keyboard away'); await sleep(50);
			if (cm.contentDOM.contains(document.activeElement)) problems.push('the keyboard was not put away');
			if (bar?.offsetParent) problems.push('the toolbar stays once the note is left');
		} finally {
			applyKeyboard(document.body, 0, window.innerHeight);
			await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
			await sleep(80);
			const f = vault.getFileByPath('Toolbar smoke.md');
			if (f) await vault.delete(f);
		}
		if (document.body.classList.contains('has-keyboard')) problems.push('has-keyboard stays');
		return problems.length === 0 || problems.join('; ');
	});

	await check('long-press: a held finger opens the menu a right-click opens; a moving one does not; note text keeps the system\'s hold', async () => {
		const problems: string[] = [];
		await keyboardAway();
		const menus = () => document.querySelectorAll('.menu .menu-item').length;
		const clear = async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await sleep(30); document.querySelectorAll('.menu').forEach((m) => m.remove()); };
		const note = vault.getFileByPath('Hold smoke.md') ?? await vault.create('Hold smoke.md', 'Plain words, then [[Welcome]] and more.');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const v = leaf.view as MarkdownView;
		if (v.getMode() !== 'source') await v.setMode('source');
		try {
			const tab = leaf.tabHeaderEl;
			const r = tab.getBoundingClientRect();
			const press = new LongPress(window, 30);
			press.start(tab, r.left + 5, r.top + 5);
			await sleep(80);
			if (!menus()) problems.push('holding a tab opened no menu');
			if (!press.fired) problems.push('the hold did not know it opened a menu');
			await clear();
			press.start(tab, r.left + 5, r.top + 5);
			press.move(r.left + 40, r.top + 5);
			await sleep(80);
			if (menus()) problems.push('a finger that moved opened a menu');
			await clear();
			press.start(tab, r.left + 5, r.top + 5);
			press.cancel();
			await sleep(80);
			if (menus()) problems.push('a finger that lifted opened a menu');
			// In the note: plain text is the system's; a link opens the editor's menu.
			await sleep(100);
			const text = v.editor.cm.contentDOM.querySelector('.cm-line');
			if (!text || holdOpensMenu(text)) problems.push('a hold on plain note text would open a menu');
			const link = v.editor.cm.contentDOM.querySelector('.cm-lp-link, .cm-wikilink, .cm-link, .internal-link');
			if (!link) problems.push('no link drawn in the note');
			else if (!holdOpensMenu(link)) problems.push('a hold on a link would not open its menu');
			const field = document.createElement('input');
			if (holdOpensMenu(field)) problems.push('a hold in a text field would open a menu');
			// The page's own listeners, with real touches where the engine makes them (Chromium; WebKit on iOS).
			let touches = false;
			try { touches = typeof Touch === 'function' && !!new Touch({ identifier: 1, target: tab, clientX: 1, clientY: 1 }); } catch { touches = false; }
			if (touches) {
				const t = new Touch({ identifier: 7, target: tab, clientX: r.left + 5, clientY: r.top + 5 });
				tab.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t], targetTouches: [t], changedTouches: [t] }));
				await sleep(HOLD + 120);
				if (!menus()) problems.push(`a ${HOLD} ms hold on a tab opened no menu`);
				const lift = new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t] });
				tab.dispatchEvent(lift);
				if (!lift.defaultPrevented) problems.push('the lift after a menu opened went on to the page');
				if (!menus()) problems.push('the menu went when the finger lifted');
				if (!document.body.classList.contains('is-holding')) problems.push('text under the menu could be selected as the finger lifted');
				await sleep(AFTER_LIFT + 100);
				if (document.body.classList.contains('is-holding')) problems.push('the page stays unselectable after the hold');
				if (!menus()) problems.push('the menu closed by itself');
				await clear();
				const t2 = new Touch({ identifier: 8, target: tab, clientX: r.left + 5, clientY: r.top + 5 });
				tab.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t2], targetTouches: [t2], changedTouches: [t2] }));
				await sleep(50);
				tab.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t2] }));
				await sleep(HOLD + 50);
				if (menus()) problems.push('a tap opened a menu');
			}
			// On a phone the menu is a sheet along the bottom, inside the window, whatever was held.
			const had = [...document.body.classList];
			document.body.classList.add('is-compact', 'is-touch');
			try {
				await keyboardAway(); // a sheet rightly stands on a keyboard that is up: measure it with none
				const far = new LongPress(window, 30);
				far.start(tab, r.left + 5, r.top + 5);
				await sleep(300); // (it rises into place)
				const m = document.querySelector<HTMLElement>('.menu');
				const mr = m?.getBoundingClientRect();
				if (!m?.classList.contains('mod-sheet')) problems.push('no sheet on a phone');
				else if (mr && (mr.left < 0 || mr.right > window.innerWidth + 1 || mr.bottom > window.innerHeight + 1 || mr.top < 0)) problems.push(`the sheet is out of the window (${window.innerWidth}×${window.innerHeight}, visible ${getComputedStyle(document.documentElement).getPropertyValue("--visible-height")}): ${JSON.stringify(mr)}`);
				else if (mr && Math.abs(window.innerHeight - mr.bottom) > 40) problems.push(`the sheet is not at the bottom: ${Math.round(mr.bottom)} of ${window.innerHeight}`);
				far.letGo();
				await clear();
			} finally {
				document.body.className = had.join(' ');
			}
		} finally {
			await clear();
			await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
			await sleep(80);
			const f = vault.getFileByPath('Hold smoke.md');
			if (f) await vault.delete(f);
		}
		return problems.length === 0 || problems.join('; ');
	});

	// Offline: the page itself must not be able to reach the network.
	await check('network blocked in the page', async () => {
		try {
			await fetch('https://example.com/');
			return 'request succeeded';
		} catch {
			return true;
		}
	});
	await check('no new files outside the vault', () => vault.getFiles().every((f: TFile) => !f.path.startsWith('..')));

	await sleep(800);
	const ok = checks.every((c) => c.ok);
	app.host.app.smokeReport?.({ ok, checks, notices, startup: startupTimes() });
}
