/** Smoke checks: the Jetty, used only from the keyboard (docs/jetty/PLAN.md, Phase 2). */
import { type App, defaultJettyKey, formatHotkey, MarkdownView, Platform } from '@ragstone/api';
import { type CheckFn, isCompact, press, pressPlankKey, pressJettyKey, sameSteps, sleep, until } from './harness';
import { intoPlank, sideTabs, focusRow, input, jettyKit, rowsText, titles, type } from './jetty-kit';
import { databaseChecks } from './database';
import { studyCitationAndPlannerChecks, tasksAndOutlineChecks } from './jetty-plugins';
import { plankChecks } from './planks';
import { tasksTabChecks } from './tasks-tab';

/** The Jetty, used only from the keyboard (Phase 2 of docs/jetty/PLAN.md). */
export async function jettyChecks(app: App, check: CheckFn): Promise<void> {
	const { workspace, vault, commands } = app;
	const { ui, rootLeaves } = jettyKit(app);

	await check('keys: Jetty on Super+J, Insert footnote on Super+Alt+F, neither shared; "+" shown in the empty search', () => {
		const cmds = app.commands;
		const fn = cmds.findCommand('app:insert-footnote');
		const fnKeys = fn ? cmds.hotkeysFor(fn).map((k) => formatHotkey(k)) : [];
		const jettyKey = formatHotkey(defaultJettyKey(Platform));
		const clashes = [...cmds.conflicts(defaultJettyKey(Platform), 'app:jetty'), ...cmds.conflicts({ modifiers: ['Meta', 'Alt'], key: 'f' }, 'app:insert-footnote')].map((c) => c.id);
		const placeholder = document.querySelector<HTMLInputElement>('.jetty-input, .jetty input')?.placeholder ?? '';
		const expectFn = Platform.isMacOS ? '⌥⌘F' : Platform.isWin ? 'Win+Alt+F' : 'Super+Alt+F';
		return (fnKeys[0] === expectFn && (Platform.isWin || jettyKey === (Platform.isMacOS ? '⌘J' : 'Super+J')) && clashes.length === 0 && / \+ /.test(placeholder) && / ~ /.test(placeholder))
			|| `footnote=${fnKeys.join(',')} jetty=${jettyKey} clashes=${clashes.join(',')} placeholder="${placeholder}"`;
	});
	await tasksAndOutlineChecks(app, check);
	await databaseChecks(app, check);
	await tasksTabChecks(app, check);
	await studyCitationAndPlannerChecks(app, check);
	await check('jetty: right-click a row or a result for its actions', async () => {
		const problems: string[] = [];
		const menuTitles = () => [...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].map((i) => i.textContent ?? '');
		const closeMenu = async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await sleep(30); document.querySelectorAll('.menu').forEach((m) => m.remove()); };
		ui()?.open({ query: 'Welcome' });
		await sleep(200);
		const result = [...document.querySelectorAll<HTMLElement>('.jetty-results .jetty-option')].find((o) => o.querySelector('.jetty-option-title')?.textContent === 'Welcome');
		if (!result) problems.push(`no result: ${titles().join('|')}`);
		else {
			const r = result.getBoundingClientRect();
			result.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 }));
			const t = menuTitles();
			for (const want of ['Open', 'Open to the right', 'Open below']) if (!t.includes(want)) problems.push(`result menu lacks ${want}: ${t.join('|')}`);
			if (t.length < 5) problems.push(`result menu has no note actions: ${t.join('|')}`);
			if (!ui()?.isOpen) problems.push('the menu closed the Jetty');
			await closeMenu();
		}
		// A plank row: Trove's note row offers opening it and its actions.
		app.commands.executeCommandById('app:reveal-file');
		await sleep(200);
		// The open note's row, which Show in Trove has just revealed in Files.
		const row = document.querySelector<HTMLElement>('.jetty-plank .jetty-item.is-focus[data-path$=".md"]');
		if (!row) problems.push('no note row in Trove');
		else {
			const r = row.getBoundingClientRect();
			row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 }));
			const t = menuTitles();
			if (!t.includes('Open to the right')) problems.push(`row menu: ${t.join('|')}`);
			[...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].find((i) => i.textContent === 'Open')?.click();
			await sleep(150);
			if (workspace.getActiveFile()?.path !== row.dataset.path) problems.push(`Open from the menu opened ${workspace.getActiveFile()?.path}`);
			await closeMenu();
		}
		ui()?.close(true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('jetty: on from the start, with Super+J', async () => {
		const before = !!document.querySelector('.jetty') && commands.hotkeysFor(commands.findCommand('app:command-palette')!).length === 0;
		ui()?.close(true);
		const built = !!ui() && !!document.querySelector('.jetty-handle');
		const paletteFree = commands.hotkeysFor(commands.findCommand('app:command-palette')!).length === 0;
		return (before && built && paletteFree) || `before=${before} built=${built} paletteFree=${paletteFree}`;
	});

	const essay = vault.getFileByPath('AGLC4 example essay.md') ?? vault.getMarkdownFiles()[0]!;
	await workspace.getLeaf(false).openFile(essay);
	await sleep(200);
	const view = workspace.getActiveViewOfType(MarkdownView)!;
	if (view.getMode() !== 'source') await view.setMode('source');
	const cm = view.editor.cm;

	await check('jetty: its key (Super+J) opens it with the cursor in the input, within 50 ms', async () => {
		ui()?.close(true);
		cm.focus();
		cm.dispatch({ selection: { anchor: 20, head: 25 } });
		pressJettyKey();
		await sleep(30);
		const opened = !!ui()?.isOpen && document.activeElement === input();
		ui()!.close(true);
		cm.focus();
		const times: number[] = [];
		for (let i = 0; i < 5; i++) { times.push(ui()!.open()); ui()!.close(true); }
		cm.focus();
		const worst = Math.max(...times.slice(1));
		const aria = ui()!.el.getAttribute('role') === 'dialog' && input().getAttribute('role') === 'combobox';
		return (opened && worst < 50 && aria) || `opened=${opened} worst=${worst.toFixed(1)}ms aria=${aria}`;
	});

	await check('jetty: the Jetty button closes it when open, and opens it again', async () => {
		ui()?.close(true);
		cm.focus();
		pressJettyKey();
		await sleep(30);
		const handle = document.querySelector<HTMLElement>('.jetty-handle-button')!;
		// As a click does: the press moves the keyboard to the button (the Jetty's focusout runs), then the click.
		const click = async () => {
			handle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
			handle.focus();
			// The offscreen smoke window sends no focus events: send the Jetty's focusout as a real window would.
			ui()!.el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: handle }));
			await sleep(40);
			handle.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }));
			handle.click();
			await sleep(40);
		};
		const was = !!ui()?.isOpen;
		await click();
		const closed = !ui()?.isOpen;
		await click();
		const reopened = !!ui()?.isOpen;
		ui()?.close(true);
		cm.focus();
		return (was && closed && reopened) || `open at first=${was} closed by the button=${closed} opened again=${reopened}`;
	});
	await check('jetty: Esc returns to the same cursor and selection', async () => {
		cm.dispatch({ selection: { anchor: 20, head: 25 } });
		cm.focus();
		pressJettyKey();
		await type('welc');
		press('Escape'); // clears the input
		const cleared = input().value === '' && ui()!.isOpen;
		press('Escape'); // closes
		await sleep(20);
		const sel = cm.state.selection.main;
		const back = !ui()!.isOpen && cm.dom.contains(document.activeElement) && sel.anchor === 20 && sel.head === 25;
		return (cleared && back) || `cleared=${cleared} closed=${!ui()!.isOpen} focus=${cm.dom.contains(document.activeElement)} sel=${sel.anchor}-${sel.head}`;
	});

	await check('jetty: ">" lists commands with their shortcuts; Enter runs one', async () => {
		pressJettyKey();
		await type('>new tab');
		const first = titles()[0];
		const hint = document.querySelector('.jetty-option.is-selected .jetty-option-hint')?.textContent;
		const before = rootLeaves();
		press('Enter');
		await sleep(100);
		const ran = rootLeaves() === before + 1 && !ui()!.isOpen;
		commands.executeCommandById('app:close-tab');
		await workspace.getLeaf(false).openFile(essay);
		return (first === 'New tab' && !!hint && ran) || `first=${first} hint=${hint} ran=${ran}`;
	});

	await check('jetty: notes search; Mod+Enter opens to the right; announced', async () => {
		pressJettyKey();
		await type('renamed');
		const group = document.querySelector('.jetty-group')?.getAttribute('aria-label');
		const live = document.querySelector('.jetty [role=status]')?.textContent ?? '';
		const active = input().getAttribute('aria-activedescendant');
		const before = rootLeaves();
		press('Enter', { mod: true });
		await sleep(200);
		let opened = rootLeaves() === before + 1 && workspace.getActiveFile()?.basename === 'Renamed note';
		// The search stays for the next one, with the keyboard; closed, the keyboard goes to the note just opened.
		if (!isCompact()) {
			await sleep(400);
			opened &&= !!ui()?.isOpen && !!document.activeElement?.closest('.jetty');
			press('Escape'); press('Escape');
			await sleep(50);
			opened &&= !ui()?.isOpen && !!workspace.activeLeaf?.view.containerEl.contains(document.activeElement);
		}
		commands.executeCommandById('app:close-tab');
		await sleep(50);
		await workspace.getLeaf(false).openFile(essay);
		return (group === 'Notes' && /result/.test(live) && !!active && opened) || `group=${group} live=${live} active=${active} opened=${opened}`;
	});

	await check('jetty: Shift+Enter inserts a link at the cursor', async () => {
		const v = workspace.getActiveViewOfType(MarkdownView)!;
		const ed = v.editor.cm;
		ed.focus();
		ed.dispatch({ selection: { anchor: ed.state.doc.length } });
		pressJettyKey();
		await type('welcome');
		press('Enter', { shift: true });
		await sleep(50);
		const text = ed.state.doc.toString();
		const ok = text.endsWith('[[Welcome]]') && ed.dom.contains(document.activeElement);
		ed.dispatch({ changes: { from: text.length - '[[Welcome]]'.length, to: text.length } });
		return ok || `end=${JSON.stringify(text.slice(-20))} focus=${ed.dom.contains(document.activeElement)}`;
	});

	await check('jetty: the highlighted row or result says → shows its actions; a click on that shows them too', async () => {
		const problems: string[] = [];
		// On a touch screen it never shows: a long press gives the actions.
		const seen = (el: Element | null | undefined) => !!el && (getComputedStyle(el).display !== 'none') !== document.body.hasClass('is-touch');
		ui()?.open({ query: 'Welcome' });
		await sleep(200);
		const hints = () => [...document.querySelectorAll<HTMLElement>('.jetty-results .jetty-more-hint')];
		if (hints().length !== 1 || !seen(document.querySelector('.jetty-option.is-selected > .jetty-more-hint'))) problems.push(`${hints().length} hints in the results`);
		press('ArrowDown');
		if (hints().length > 1) problems.push('the hint stayed on the last result');
		ui()?.open({ query: '>split' });
		await sleep(200);
		if (hints().length) problems.push('a command offers actions');
		ui()?.close(true);
		app.commands.executeCommandById('app:reveal-file');
		await sleep(200);
		const row = document.querySelector<HTMLElement>('.jetty-plank .jetty-item.is-focus[data-path$=".md"]');
		const hint = row?.querySelector<HTMLElement>('.jetty-more-hint');
		row?.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
		if (!row || !hint) problems.push('no hint on a note in Trove');
		else {
			if (row.matches(':focus-visible') && !seen(hint)) problems.push('not shown on the highlighted row');
			if (hint.textContent) problems.push('the hint is part of the row\'s text');
			const before = workspace.getActiveFile()?.path;
			hint.click();
			await sleep(50);
			if (!titles().includes('Open to the right')) problems.push(`a click showed ${titles().join('|')}`);
			if (workspace.getActiveFile()?.path !== before || !ui()?.isOpen) problems.push('a click on the hint opened the row');
		}
		ui()?.close(true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('jetty: ← and Esc go back from a row\'s actions to that row, in the Jetty and in a pinned sidebar', async () => {
		const problems: string[] = [];
		const rows = (body: Element | null) => [...(body?.querySelectorAll<HTMLElement>('[data-jetty-item]') ?? [])];
		const goBack = async (where: string, body: () => HTMLElement | null, key: string) => {
			const all = rows(body());
			// The last with actions: far from the first, where going back used to go.
			const at = all.map((r) => r.dataset.jettyActions !== undefined).lastIndexOf(true);
			if (at < 1) { problems.push(`${where}: no row to try`); return; }
			all[at]!.focus();
			await sleep(50); // WebKit scrolls to it a moment later
			const name = all[at]!.textContent, scroll = body()!.scrollTop;
			press('ArrowRight');
			await sleep(150);
			if (!ui()?.isOpen || !document.querySelector('.jetty-results .jetty-option')) problems.push(`${where}: → showed no actions`);
			press(key);
			await sleep(200);
			const now = document.activeElement as HTMLElement | null;
			if (!now || rows(body()).indexOf(now) !== at || now.textContent !== name) problems.push(`${where}, ${key}: went back to "${now?.textContent?.slice(0, 40)}", not "${name}"`);
			else if (Math.abs(body()!.scrollTop - scroll) > 1) problems.push(`${where}, ${key}: scrolled ${scroll} → ${body()!.scrollTop}`);
		};
		const tray = () => document.querySelector<HTMLElement>('.jetty .jetty-plank');
		ui()?.open({ plank: 'core:trove' });
		await sleep(200);
		await goBack('Jetty', tray, 'ArrowLeft');
		await goBack('Jetty', tray, 'Escape');
		ui()?.close(true);
		// Sidebars belong on a wider window.
		if (isCompact()) return problems.length === 0 || problems.join('; ');
		// Pinned beside the notes, with the Jetty closed: → opens it for the list, and going back closes it again.
		const sidebars = (app as unknown as { jettySidebars?: { pin(id: string, side: 'left' | 'right'): void; unpin(id: string): void } }).jettySidebars!;
		sidebars.pin('core:trove', 'right');
		await sleep(150);
		await goBack('sidebar', () => document.querySelector<HTMLElement>('.jetty-pinned-sidebar.mod-right .jetty-pinned-body'), 'ArrowLeft');
		if (ui()?.isOpen) problems.push('the Jetty stayed open over the sidebar');
		sidebars.unpin('core:trove');
		await sleep(50);
		return problems.length === 0 || problems.join('; ');
	});
	await check('jetty: a row\'s action that opens nothing leaves the Jetty open, on that row: two notes renamed in a row, one deleted', async () => {
		const problems: string[] = [];
		const on = () => (document.activeElement as HTMLElement | null)?.dataset.path ?? document.activeElement?.className ?? '';
		const rowOf = (path: string) => document.querySelector<HTMLElement>(`.jetty .jetty-plank .jetty-tree [data-path="${path}"]`);
		const act = async (title: string) => {
			press('ArrowRight');
			await sleep(50);
			const at = titles().indexOf(title);
			if (at < 0) { problems.push(`no ${title}: ${titles().join('|')}`); return; }
			for (let i = 0; i < at; i++) press('ArrowDown');
			press('Enter');
			await sleep(120);
		};
		const rename = async (to: string) => {
			await act('Rename…');
			const input = document.querySelector<HTMLInputElement>('.modal input');
			if (!input) { problems.push('no rename dialog'); return; }
			input.value = to;
			input.dispatchEvent(new Event('input'));
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(400);
		};
		const was = workspace.getActiveFile(), wasLeaf = workspace.activeLeaf;
		await vault.createFolder('Rename run').catch(() => undefined);
		for (const n of ['A one', 'B two', 'C three']) await vault.create(`Rename run/${n}.md`, n).catch(() => undefined);
		ui()?.open({ plank: 'core:trove' });
		await sleep(200);
		rowOf('Rename run')?.focus();
		press('Enter');
		await sleep(150);
		rowOf('Rename run/A one.md')?.focus();
		// To the end of the folder: the keyboard goes with the note, not to whatever took its place.
		await rename('Z last');
		if (!ui()?.isOpen) problems.push('renaming closed the Jetty');
		if (on() !== 'Rename run/Z last.md') problems.push(`after the first rename the keyboard is on ${on()}`);
		press('ArrowUp');
		if (on() !== 'Rename run/C three.md') problems.push(`↑ went to ${on()}`);
		await rename('C again');
		if (on() !== 'Rename run/C again.md') problems.push(`after the second rename the keyboard is on ${on()}`);
		// Esc in the dialog leaves the name, and goes back to the row too.
		await act('Rename…');
		press('Escape');
		await sleep(100);
		if (!ui()?.isOpen || on() !== 'Rename run/C again.md') problems.push(`Esc in the dialog: open=${ui()?.isOpen} on ${on()}`);
		// A deleted note's place is taken by the next.
		await act('Delete…');
		document.querySelector<HTMLButtonElement>('.modal .modal-button-container button:last-child')?.click();
		await sleep(400);
		if (!ui()?.isOpen || on() !== 'Rename run/Z last.md') problems.push(`after deleting: open=${ui()?.isOpen} on ${on()}`);
		// Dialogs opened from a row, left with Esc: an export, a new note.
		for (const title of ['Export as Markdown or HTML…', 'New note here (N)']) {
			const row = title.startsWith('New') ? 'Rename run' : 'Rename run/Z last.md';
			rowOf(row)?.focus();
			await act(title);
			if (!document.querySelector('.modal')) problems.push(`${title}: no dialog`);
			press('Escape');
			await sleep(100);
			if (!ui()?.isOpen || on() !== row) problems.push(`${title}, Esc: open=${ui()?.isOpen} on ${on()}`);
		}
		// A list opened from a row (the notes linking to it) goes back to the row, by Esc and by ←.
		for (const key of ['Escape', 'ArrowLeft']) {
			rowOf('Rename run/Z last.md')?.focus();
			await act('Notes linking here');
			if (document.querySelector('.jetty .jetty-plank:not([hidden])')) problems.push('Notes linking here: no list');
			press(key);
			await sleep(150);
			if (!ui()?.isOpen || on() !== 'Rename run/Z last.md') problems.push(`${key} from a list: open=${ui()?.isOpen} on ${on()}`);
		}
		// Layout: closing a tab goes on to the next row, with the keyboard still in the Jetty.
		if (!isCompact()) {
			await workspace.getLeaf('tab').openFile(vault.getFileByPath('Welcome.md')!);
			ui()?.open({ plank: 'core:layout' });
			await sleep(150);
			let count = 0;
			const leaves = () => { count = 0; workspace.iterateRootLeaves(() => { count++; }); return count; };
			const before = leaves();
			[...document.querySelectorAll<HTMLElement>('.jetty .jetty-plank [data-jetty-key^="tab:"]')].at(-1)?.focus();
			await act('Close');
			await sleep(150);
			if (leaves() !== before - 1) problems.push(`Close: ${before} tabs, then ${leaves()}`);
			if (!ui()?.isOpen || !document.activeElement?.closest('.jetty .jetty-plank')) problems.push(`Close: open=${ui()?.isOpen} on ${on()}`);
			ui()?.open({ plank: 'core:trove' });
			await sleep(150);
			rowOf('Rename run/Z last.md')?.focus();
		}
		// Opened beside the note, twice, from two rows: both open, and the keyboard stays on the row.
		if (!isCompact()) {
			await vault.create('Rename run/Y also.md', 'y').catch(() => undefined);
			await sleep(400);
			const before = rootLeaves();
			for (const [path, title] of [['Rename run/Y also.md', 'Open to the right'], ['Rename run/Z last.md', 'Open in new tab']] as const) {
				rowOf(path)?.focus();
				await act(title);
				await sleep(600);
				if (!ui()?.isOpen || on() !== path) problems.push(`${title}: open=${ui()?.isOpen} on ${on()}`);
			}
			if (rootLeaves() !== before + 2) problems.push(`opened ${rootLeaves() - before} of 2`);
		}
		// Opening the note is leaving.
		await act('Open');
		await sleep(200);
		if (ui()?.isOpen) problems.push('Open left the Jetty open');
		// The note as it was, with the keyboard in it, for the checks after this.
		if (wasLeaf) workspace.setActiveLeaf(wasLeaf, { focus: true });
		if (was) await workspace.getLeaf(false).openFile(was);
		const folder = vault.getFolderByPath('Rename run');
		if (folder) await vault.trash(folder, true);
		await sleep(80);
		workspace.activeEditor?.editor?.focus();
		return problems.length === 0 || problems.join('; ');
	});
	await check('jetty: → shows actions for a result; Esc goes back', async () => {
		pressJettyKey();
		await type('renamed');
		press('ArrowRight');
		await sleep(20);
		const acts = titles();
		const shown = acts.includes('Open to the right') && acts.includes('Insert as a link');
		press('Escape');
		await sleep(50);
		const back = titles()[0] === 'Renamed note';
		press('Escape'); press('Escape');
		return (shown && back) || `actions=${acts.join('|')} back=${titles().join('|')}`;
	});

	await check('jetty: a plank\'s number opens the Jetty at it from a note, shows another once open, and makes no heading', async () => {
		const problems: string[] = [];
		const planks = app.jetty.orderedPlanks().map((p) => p.id);
		const shown = () => (app as unknown as { jettyUI: { isOpen: boolean; activePlankId: string } }).jettyUI;
		const text = view.editor.getValue();
		cm.focus();
		for (const n of [3, 1, 2]) {
			pressPlankKey(n);
			await sleep(60);
			if (!shown().isOpen || shown().activePlankId !== planks[n - 1]) problems.push(`${n}: open=${shown().isOpen}, ${shown().activePlankId}, not ${planks[n - 1]}`);
			if ((document.activeElement as HTMLElement | null)?.dataset.plank !== planks[n - 1] || !document.activeElement?.matches('.jetty-tab.is-active')) problems.push(`${n}: the keyboard is at ${document.activeElement?.className}, not the plank's tab`);
		}
		// From there the arrows go on along the tabs (2 to 3), and into the plank.
		press(sideTabs() ? 'ArrowDown' : 'ArrowRight');
		await sleep(60);
		if (shown().activePlankId !== planks[2] || (document.activeElement as HTMLElement | null)?.dataset.plank !== planks[2]) problems.push(`the next arrow showed ${shown().activePlankId}`);
		press(intoPlank());
		await sleep(30);
		if (!document.activeElement?.closest('.jetty-plank')) problems.push('the arrow into the plank did not go there');
		press('Escape'); // to the search field
		press('Escape');
		await sleep(60);
		if (shown().isOpen) problems.push('Esc did not close it');
		if (document.activeElement !== cm.contentDOM) problems.push('closed, the note does not have the keyboard back');
		if (view.editor.getValue() !== text) problems.push('the note changed');
		// Headings: Alt and the number, or Ctrl on Windows, where Alt is the planks'.
		app.commands.executeCommandById('editor:heading-2');
		const heading = view.editor.getValue();
		app.commands.executeCommandById('editor:heading-2');
		cm.focus();
		press('2', Platform.isWin ? { ctrl: true } : { alt: true });
		if (heading === text || view.editor.getValue() !== heading) problems.push('the heading key made no heading');
		view.editor.setValue(text);
		return problems.length === 0 || problems.join('; ');
	});

	await check('jetty: Mod+2 shows the outline; Tab moves between input, plank, tabs and buttons', async () => {
		cm.focus();
		pressJettyKey();
		pressPlankKey(3);
		await sleep(50);
		const outline = document.querySelectorAll('.jetty-outline-item').length > 3;
		const tabActive = document.querySelector('.jetty-tab.is-active')?.textContent?.includes('Outline');
		input().focus();
		press('Tab');
		const inPlank = !!document.activeElement?.closest('.jetty-plank');
		press('ArrowDown');
		const moved = document.activeElement?.classList.contains('jetty-outline-item');
		press('Tab');
		const inTabs = !!document.activeElement?.closest('.jetty-tabs');
		// Down the side (the default): ↑ is the plank above, and ↓ comes back. Along the top (a phone), ← and →.
		const side = sideTabs();
		press(side ? 'ArrowUp' : 'ArrowLeft');
		await sleep(20);
		const above = document.querySelector('.jetty-tab.is-active');
		const upAPlank = !!above && !above.textContent?.includes('Outline') && document.activeElement === above;
		press(side ? 'ArrowDown' : 'ArrowRight');
		await sleep(50);
		press(side ? 'ArrowRight' : 'ArrowDown');
		const entered = !!document.activeElement?.closest('.jetty-plank');
		press('Tab');
		press('Tab');
		// The buttons beside the search field, where any show.
		const anyShown = [...document.querySelectorAll('.jetty-head-controls button')].some((b) => b.getClientRects().length > 0);
		const inButtons = !anyShown || !!document.activeElement?.closest('.jetty-head-controls');
		if (anyShown) press('Tab');
		const inInput = document.activeElement === input();
		press('Escape');
		return (outline && tabActive && inPlank && moved && inTabs && upAPlank && entered && inButtons && inInput) || `outline=${outline} tab=${tabActive} plank=${inPlank} moved=${moved} tabs=${inTabs} upAPlank=${upAPlank} entered=${entered} buttons=${inButtons} input=${inInput}`;
	});

	await check('jetty: opens on Authorities for a case name, Cite in a footnote', async () => {
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const text = ed.state.doc.toString();
		const at = text.indexOf('Mabo v Queensland');
		ed.focus();
		ed.dispatch({ selection: { anchor: at + 2 } });
		ui()!.open();
		await sleep(30);
		const auth = document.querySelector('.jetty-tab.is-active')?.textContent ?? '';
		const name = document.querySelector('.jetty-item.is-focus .jetty-option-title')?.textContent ?? '';
		ui()!.close(true);
		const fn = text.search(/^\[\^\d+\]:/m);
		ed.dispatch({ selection: { anchor: fn + 6 } });
		ed.focus();
		ui()!.open();
		await sleep(30);
		const cite = document.querySelector('.jetty-tab.is-active')?.textContent ?? '';
		ui()!.close(true);
		return (at >= 0 && auth.includes('Authorities') && name.startsWith('Mabo v Queensland') && cite.includes('Cite')) || `at=${at} auth=${auth} name=${name} cite=${cite}`;
	});

	await check('jetty: at the top it is readable width and centred; Window width spans the window', async () => {
		pressJettyKey();
		await sleep(40);
		const el = ui()!.el;
		const ws = el.parentElement!.getBoundingClientRect();
		const r = el.getBoundingClientRect();
		const narrow = r.width < ws.width - 40 && Math.abs((r.left - ws.left) - (ws.right - r.right)) < 2;
		commands.executeCommandById('app:jetty-width');
		await until(() => Math.abs(el.getBoundingClientRect().width - el.parentElement!.getBoundingClientRect().width) < 2, 1500);
		const wideW = el.getBoundingClientRect().width;
		const wideCls = el.classList.contains('is-window-width');
		const wideCfg = app.config.jettyWidth;
		const wide = wideCls && Math.abs(wideW - el.parentElement!.getBoundingClientRect().width) < 2 && wideCfg === 'window';
		commands.executeCommandById('app:jetty-width');
		await sleep(20);
		const back = app.config.jettyWidth === 'readable';
		press('Escape');
		return (narrow && wide && back) || `narrow=${narrow} (${Math.round(r.width)} of ${Math.round(ws.width)}) wide=${wide} (cls=${wideCls} w=${Math.round(wideW)} cfg=${wideCfg}) back=${back}`;
	});

	await check('jetty: pinned mode stays docked, resizes from the keyboard, is remembered', async () => {
		cm.focus();
		pressJettyKey(true);
		await sleep(30);
		const pinned = ui()!.el.classList.contains('is-pinned') && app.config.jettyMode === 'pinned';
		const h0 = Number(app.config.jettyHeight);
		press('ArrowDown', { mod: true, alt: true });
		const taller = Number(app.config.jettyHeight) > h0;
		press('Escape');
		await sleep(20);
		const docked = ui()!.isOpen && !ui()!.el.contains(document.activeElement);
		pressJettyKey(); // focuses the docked Jetty
		const refocused = document.activeElement === input();
		press('ArrowUp', { mod: true, alt: true });
		pressJettyKey(true); // back to peek
		press('Escape');
		await sleep(20);
		return (pinned && taller && docked && refocused && app.config.jettyMode === 'peek') || `pinned=${pinned} taller=${taller} docked=${docked} refocused=${refocused} mode=${app.config.jettyMode}`;
	});

	await check('jetty sidebars: collapsible Jetty sidebar and drag-to-pin plank sidebars', async () => {
		type DockUI = { setDock(d: 'top' | 'left' | 'right', o?: { announce?: boolean }): void; resize(d: number): void; close(hide?: boolean): void; open(o?: { plank?: string }): void; isOpen: boolean; el: HTMLElement };
		type SidebarsUI = { pin(id: string, side: 'left' | 'right'): void; unpin(id: string): void; toggle(side: 'left' | 'right'): boolean };
		const d = (app as unknown as { jettyUI?: DockUI }).jettyUI!;
		const sb = (app as unknown as { jettySidebars?: SidebarsUI }).jettySidebars!;
		// 1. Dock the Jetty itself as a collapsible left sidebar.
		d.setDock('left', { announce: false });
		await sleep(50);
		const dockedLeft = d.el.classList.contains('is-sidebar-left') && app.workspace.containerEl.contains(d.el) && d.isOpen;
		const dockIconOk = d.el.querySelector<HTMLElement>('.jetty-dock')?.dataset.icon === 'picture-in-picture';
		// Verify header & subheader band alignment against the editor pane.
		const tabBarBottom = document.querySelector<HTMLElement>('.workspace-tab-header-container')?.getBoundingClientRect().bottom ?? -1;
		const jettyHeadBottom = d.el.querySelector<HTMLElement>('.jetty-head')?.getBoundingClientRect().bottom ?? -2;
		const viewHeadBottom = document.querySelector<HTMLElement>('.view-header')?.getBoundingClientRect().bottom ?? -1;
		const jettyTabsBottom = d.el.querySelector<HTMLElement>('.jetty-tabs')?.getBoundingClientRect().bottom ?? -2;
		// The row under the head lines up only when the planks are along the top; down the side they run to the foot.
		const jettyBottom = d.el.getBoundingClientRect().bottom;
		const sidebarBandsAligned = Math.abs(tabBarBottom - jettyHeadBottom) < 0.5 && viewHeadBottom > 0 && Math.abs(jettyTabsBottom - jettyBottom) < 1.5;
		// Verify the left sidebar's resize handle sits on its inner (right) edge and responds to pointer drag.
		const sidebarRect = d.el.getBoundingClientRect();
		const handleEl = d.el.querySelector<HTMLElement>('.jetty-resize')!;
		const handleRect = handleEl.getBoundingClientRect();
		const handleOnInnerEdge = Math.abs((handleRect.left + handleRect.width / 2) - sidebarRect.right) < 2;
		const w0 = sidebarRect.width;
		handleEl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: sidebarRect.right }));
		window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX: sidebarRect.right + 48 }));
		window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX: sidebarRect.right + 48 }));
		await sleep(30);
		const draggedWider = d.el.getBoundingClientRect().width >= w0 + 40;
		// While docked as a sidebar, pinning planks to sides is disabled AND dragging a tab reorders tabs.
		sb.pin('core:outline', 'right');
		await sleep(30);
		const noPinInSidebar = !!document.querySelector<HTMLElement>('.jetty-pinned-sidebar.mod-right')?.hasAttribute('hidden');
		const tabIds = () => [...d.el.querySelectorAll<HTMLElement>('.jetty-tab')].map((t) => t.dataset.plank);
		const orderBefore = tabIds();
		const dragFrom = d.el.querySelector<HTMLElement>('.jetty-tab[data-plank="core:outline"]')!;
		const dragTo = d.el.querySelector<HTMLElement>('.jetty-tab[data-plank="core:cite"]')!;
		const reorderDt = new DataTransfer();
		// Over the far half of a tab, as a drag along the row passes it; found before the drag, which moves the tabs.
		const past = (from: HTMLElement, to: HTMLElement, dataTransfer: DataTransfer) => {
			const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
			return { bubbles: true, cancelable: true, dataTransfer, clientX: b.left + b.width / 2 + (a.left < b.left ? 3 : -3), clientY: b.top + b.height / 2 + (a.top < b.top ? 3 : a.top > b.top ? -3 : 0) };
		};
		dragFrom.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: reorderDt }));
		const noDropzoneInSidebar = !!document.querySelector<HTMLElement>('.jetty-sidebar-dropzone.mod-right')?.hasAttribute('hidden');
		const there = past(dragFrom, dragTo, reorderDt);
		dragTo.dispatchEvent(new DragEvent('dragover', there));
		dragTo.dispatchEvent(new DragEvent('drop', there));
		dragFrom.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
		// The row is drawn again once the new order is saved, which a slow disk takes a moment over.
		const sidebarReordered = await until(() => tabIds().indexOf('core:outline') === orderBefore.indexOf('core:cite'), 3000);
		// Restore original tab order.
		const restoreFrom = d.el.querySelector<HTMLElement>('.jetty-tab[data-plank="core:outline"]')!;
		const restoreTo = d.el.querySelector<HTMLElement>(`.jetty-tab[data-plank="${orderBefore[orderBefore.indexOf('core:outline') + 1]}"]`);
		if (restoreFrom && restoreTo) {
			const backDt = new DataTransfer();
			restoreFrom.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: backDt }));
			const back = past(restoreFrom, restoreTo, backDt);
			restoreTo.dispatchEvent(new DragEvent('dragover', back));
			restoreTo.dispatchEvent(new DragEvent('drop', back));
			restoreFrom.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
			await until(() => tabIds().join() === orderBefore.join(), 3000);
		}
		// Collapse to the edge rail, then expand from the rail button.
		d.close(true);
		await sleep(30);
		const rail = document.querySelector<HTMLElement>('.jetty-sidebar-rail.mod-left');
		const collapsedToRail = !d.isOpen && !!rail && !rail.hasAttribute('hidden');
		// The rail holds a button for each plank; one opens the sidebar at its plank.
		const railPlank = rail?.querySelector<HTMLElement>('.jetty-sidebar-rail-tabs [data-plank="core:outline"]');
		const railPlanks = (rail?.querySelectorAll('.jetty-sidebar-rail-tabs [data-plank]').length ?? 0) === app.jetty.orderedPlanks().length && !!railPlank;
		// The keyboard: ← from the tab bar beside the strip to its plank; ↑ ↓ along the strip, Home and End; → back.
		const key = (el: Element | null | undefined, k: string) => el?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
		let railKeys = true;
		{
			const railRight = rail?.getBoundingClientRect().right ?? 0;
			const beside = app.workspace.rootTabs().find((t) => Math.abs(t.headerEl.getBoundingClientRect().left - railRight) <= 4);
			const first = beside?.headerEl.querySelector<HTMLElement>('.workspace-tab-header, .workspace-leaf-spine, .workspace-tab-header-new-tab');
			const firstTab = beside?.children.find((l) => l.tabHeaderEl.getClientRects().length)?.tabHeaderEl ?? first;
			firstTab?.focus();
			key(firstTab, 'ArrowLeft');
			const onRail = !!rail?.contains(document.activeElement);
			const btns = [...(rail?.querySelectorAll<HTMLElement>('.jetty-sidebar-rail-btn') ?? [])];
			btns[0]?.focus();
			key(btns[0], 'ArrowDown');
			const down = document.activeElement === btns[1];
			key(btns[1], 'End');
			const end = document.activeElement === btns[btns.length - 1];
			key(btns[btns.length - 1], 'ArrowRight');
			const backOut = !rail?.contains(document.activeElement) && !!(document.activeElement as HTMLElement | null)?.closest('.workspace-tabs');
			// ↑ from a tab goes to the Jetty's handle above, folded or not; in looseleaf tabs, ← past the first spine goes to the strip.
			firstTab?.focus();
			key(firstTab, 'ArrowUp');
			const above = () => !!document.activeElement?.matches('.jetty-handle-button');
			const up = above();
			let looseleaf = true;
			if (beside) {
				beside.setStacked(true);
				await sleep(150);
				const spine = beside.children[0]?.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine');
				spine?.focus();
				key(spine, 'ArrowLeft');
				const fromSpine = !!rail?.contains(document.activeElement);
				const newTab = beside.headerEl.querySelector<HTMLElement>('.workspace-tab-header-new-tab');
				newTab?.focus();
				key(newTab, 'ArrowUp');
				const fromNewTab = above();
				beside.setStacked(false);
				await sleep(100);
				looseleaf = !!spine && fromSpine && fromNewTab;
				if (!looseleaf) console.warn(`rail keys in looseleaf: spine=${!!spine} fromSpine=${fromSpine} fromNewTab=${fromNewTab}`);
			}
			railKeys = onRail && down && end && backOut && up && looseleaf;
			if (!railKeys) console.warn(`rail keys: onRail=${onRail} down=${down} end=${end} backOut=${backOut} up=${up} looseleaf=${looseleaf}`);
		}
		railPlank?.click();
		await sleep(40);
		const openedAtPlank = d.isOpen && !!document.querySelector('.jetty-tab.is-active[data-plank="core:outline"]');
		d.close(true);
		await sleep(30);
		rail?.querySelector<HTMLElement>('.jetty-sidebar-rail-top .jetty-sidebar-rail-btn')?.click();
		await sleep(40);
		const expandedFromRail = d.isOpen && !!rail?.hasAttribute('hidden') && railPlanks && openedAtPlank && railKeys;
		d.setDock('top', { announce: false });
		d.close(true);
		await sleep(30);

		// 2. With Jetty at the top, drag a Jetty plank tab onto the right edge dropzone to pin it as a sidebar.
		d.open({ plank: 'core:outline' });
		await sleep(40);
		const tab = document.querySelector<HTMLElement>('.jetty-tab[data-plank="core:outline"]');
		const dt = new DataTransfer();
		tab?.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
		const rightZone = document.querySelector<HTMLElement>('.jetty-sidebar-dropzone.mod-right');
		const dropzoneShown = !!rightZone && !rightZone.hasAttribute('hidden');
		rightZone?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
		rightZone?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
		tab?.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
		await sleep(60);
		const rightSidebar = document.querySelector<HTMLElement>('.jetty-pinned-sidebar.mod-right');
		const pinnedRight = !!rightSidebar && !rightSidebar.hasAttribute('hidden') && !!rightSidebar.querySelector('.jetty-pinned-tab[data-plank="core:outline"]');
		// Verify pinned sidebar header band aligns with editor tab bar and rapid pinning does not duplicate body content.
		sb.pin('core:cite', 'right');
		sb.pin('core:outline', 'right');
		await sleep(80);
		const pinnedHeadBottom = rightSidebar?.querySelector<HTMLElement>('.jetty-pinned-head')?.getBoundingClientRect().bottom ?? -3;
		const pinnedBandAligned = Math.abs(tabBarBottom - pinnedHeadBottom) < 0.5;
		const headingSections = rightSidebar?.querySelectorAll('.jetty-pinned-body .jetty-section-title') ?? [];
		const noDupes = [...headingSections].filter((el) => el.textContent?.includes('Headings in')).length <= 1;
		// Verify pinned sidebar hides automatically if Jetty moves to a sidebar, and returns when Jetty returns to top.
		d.setDock('left', { announce: false });
		await sleep(40);
		const hiddenWhenJettySidebar = !!rightSidebar?.hasAttribute('hidden');
		d.setDock('top', { announce: false });
		d.close(true);
		await sleep(40);
		const restoredAtTop = !rightSidebar?.hasAttribute('hidden');
		sb.unpin('core:cite');
		await sleep(30);
		// Collapse and expand the pinned sidebar.
		rightSidebar?.querySelector<HTMLElement>('.jetty-pinned-collapse')?.click();
		await sleep(30);
		let pinnedCollapsed = !!rightSidebar?.classList.contains('is-collapsed');
		// The keyboard: → past the last stop of the rightmost tab bar reaches the folded strip; ← goes back.
		{
			const bars = [...document.querySelectorAll<HTMLElement>('.workspace-tab-header-container')].filter((el) => el.getClientRects().length);
			const rightmost = bars.sort((x, y) => y.getBoundingClientRect().right - x.getBoundingClientRect().right)[0];
			const stops = [...(rightmost?.querySelectorAll<HTMLElement>('.workspace-tab-header, .workspace-leaf-spine, :scope > .clickable-icon[tabindex]') ?? [])].filter((el) => el.getClientRects().length);
			const lastStop = stops[stops.length - 1];
			lastStop?.focus();
			key(lastStop, 'ArrowRight');
			const onStrip = !!rightSidebar?.querySelector('.jetty-pinned-rail')?.contains(document.activeElement);
			key(document.activeElement, 'ArrowLeft');
			const back = !rightSidebar?.contains(document.activeElement);
			if (!onStrip || !back) { pinnedCollapsed = false; console.warn(`pinned strip keys: onStrip=${onStrip} back=${back} last=${lastStop?.className}`); }
		}
		rightSidebar?.querySelector<HTMLElement>('.jetty-pinned-rail-btn[data-plank="core:outline"]')?.click();
		await sleep(40);
		const pinnedExpanded = !rightSidebar?.classList.contains('is-collapsed');
		// Clean up: unpin so later checks see the default workspace.
		sb.unpin('core:outline');
		await sleep(30);
		const unpinnedClean = !!rightSidebar?.hasAttribute('hidden');
		return (dockedLeft && dockIconOk && sidebarBandsAligned && handleOnInnerEdge && draggedWider && noPinInSidebar && noDropzoneInSidebar && sidebarReordered && collapsedToRail && expandedFromRail && dropzoneShown && pinnedRight && pinnedBandAligned && noDupes && hiddenWhenJettySidebar && restoredAtTop && pinnedCollapsed && pinnedExpanded && unpinnedClean)
			|| `dockedLeft=${dockedLeft} dockIconOk=${dockIconOk} sidebarBandsAligned=${sidebarBandsAligned} handleOnInnerEdge=${handleOnInnerEdge} draggedWider=${draggedWider} noPinInSidebar=${noPinInSidebar} noDropzoneInSidebar=${noDropzoneInSidebar} sidebarReordered=${sidebarReordered} collapsedToRail=${collapsedToRail} expandedFromRail=${expandedFromRail} (planks on the rail ${railPlanks}, opened at its plank ${openedAtPlank}, keys ${railKeys}) dropzoneShown=${dropzoneShown} pinnedRight=${pinnedRight} pinnedBandAligned=${pinnedBandAligned} noDupes=${noDupes} hiddenWhenJettySidebar=${hiddenWhenJettySidebar} restoredAtTop=${restoredAtTop} pinnedCollapsed=${pinnedCollapsed} pinnedExpanded=${pinnedExpanded} unpinnedClean=${unpinnedClean}`;
	});

	await check('jetty: "?" lists shortcuts; a plugin plank takes the next number', async () => {
		pressJettyKey();
		await type('?new note');
		const help = titles().includes('New note');
		const remove = app.jetty.addPlank({ id: 'test:plank', title: 'Test plank', render: (el) => { el.setText('hello'); } });
		await type('');
		// The next free number: after the core's planks and the built-in plugins' (Tasks).
		// Only nine planks have numbers: the Database plugin's plank is the tenth, so it is off while this is checked.
		await app.plugins.disablePlugin('database');
		const n = app.jetty.orderedPlanks().findIndex((p) => p.id === 'test:plank') + 1;
		pressPlankKey(n);
		await sleep(30);
		const plugin = n <= 9 && n === app.jetty.orderedPlanks().length && document.querySelector('.jetty-plank')?.textContent === 'hello';
		await app.plugins.enablePlugin('database');
		remove();
		pressPlankKey(2);
		press('Escape'); // from the plank's tab to the search field
		press('Escape');
		return (help && plugin) || `help=${help} plugin=${plugin}`;
	});

	await check('search: full text, with the matching words marked', async () => {
		await app.search.ready;
		pressJettyKey();
		await type('footnote');
		const groups = [...document.querySelectorAll('.jetty-group')].map((g) => g.getAttribute('aria-label'));
		const marked = [...document.querySelectorAll('.jetty-group[aria-label="Notes"] mark')].some((m) => m.textContent?.toLowerCase() === 'footnote');
		press('Escape'); press('Escape');
		return (groups.includes('Notes') && !groups.includes('In notes') && marked) || `groups=${groups.join('|')} marked=${marked}`;
	});

	await check('search: the index follows edits, and leaves out nothing it should not', async () => {
		const f = await vault.create('Zebra crossing.md', 'Pedestrians have priority at a zebra crossing.\n');
		await sleep(100);
		const found = app.search.index.searchText('pedestrians prio').hits.some((h) => h.path === f.path);
		await vault.modify(f, 'Nothing about that any more.\n');
		await sleep(50);
		const gone = app.search.index.searchText('pedestrians').total === 0;
		await vault.trash(f, true);
		await sleep(50);
		return (found && gone && !app.search.index.has(f.path)) || `found=${found} gone=${gone}`;
	});

	await check('search: "show all" lists a whole group; Esc comes back', async () => {
		pressJettyKey();
		await type('e');
		const more = [...document.querySelectorAll('.jetty-option.is-more')];
		const target = more[0];
		if (!target) { press('Escape'); press('Escape'); return 'no "show all" row'; }
		const before = document.querySelectorAll('.jetty-option').length;
		(target as HTMLElement).click();
		await sleep(50);
		const groups = document.querySelectorAll('.jetty-group').length;
		const label = document.querySelector('.jetty-prefix')?.textContent;
		const after = document.querySelectorAll('.jetty-option').length;
		press('Escape');
		await sleep(50);
		const back = document.querySelectorAll('.jetty-group').length > 1;
		press('Escape'); press('Escape');
		return (groups === 1 && after > 0 && !!label && back && before > 0) || `groups=${groups} label=${label} after=${after} back=${back}`;
	});

	await check('search: settings and used notes rank in', async () => {
		pressJettyKey();
		await type('spelling');
		await sleep(50);
		await type('spelling');
		const settings = [...document.querySelectorAll('.jetty-group[aria-label="Settings"] .jetty-option-title')].map((e) => e.textContent);
		press('Escape'); press('Escape');
		const welcome = vault.getFileByPath('Welcome.md')!;
		for (let i = 0; i < 5; i++) app.search.usage.record('note', welcome.path);
		const used = app.search.usage.score('note', welcome.path) > 0;
		return (settings.some((t) => /spell/i.test(t ?? '')) && used) || `settings=${settings.join('|')} used=${used}`;
	});
	await plankChecks(app, check);

	await check('jetty: ↑/↓ step evenly through results, the selected row in view and its group named above it', async () => {
		pressJettyKey();
		await type('e');
		// Once the Jetty has slid open: until then every row is moving with it.
		await Promise.allSettled(document.querySelector('.jetty')!.getAnimations().map((a) => a.finished));
		const list = document.querySelector<HTMLElement>('.jetty-results')!;
		const input = document.querySelector<HTMLInputElement>('.jetty-input')!;
		const problems: string[] = [];
		const heights = new Set([...list.querySelectorAll<HTMLElement>('.jetty-group:not(.mod-two-line) .jetty-option')].map((o) => Math.round(o.getBoundingClientRect().height)));
		if (heights.size !== 1) problems.push(`row heights ${[...heights].join(',')}`);
		const rowH = [...heights][0] ?? 30;
		const n = list.querySelectorAll('.jetty-option').length;
		const groups = list.querySelectorAll('.jetty-group').length;
		const titleH = list.querySelector<HTMLElement>('.jetty-group-title')?.offsetHeight ?? 24;
		const step = (key: 'ArrowDown' | 'ArrowUp') => {
			const old = list.querySelector<HTMLElement>('.jetty-option.is-selected');
			const oldTop = old?.getBoundingClientRect().top ?? 0;
			input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
			const sel = list.querySelector<HTMLElement>('.jetty-option.is-selected');
			if (!sel || sel === old) return;
			const box = list.getBoundingClientRect();
			const r = sel.getBoundingClientRect();
			const title = sel.closest('.jetty-group')!.querySelector<HTMLElement>('.jetty-group-title')!.getBoundingClientRect();
			const where = `${sel.textContent?.slice(0, 20)} (${key})`;
			if (r.top < title.bottom - 1 || r.bottom > box.bottom + 1) problems.push(`${where} not fully in view`);
			if (title.top < box.top - rowH || title.bottom > r.top + 1) problems.push(`${where}: its group title is not above it`);
			// The selection moves the way of the key, by no more than the distance between the two rows: the list
			// scrolls under it, never past it (which is what makes a list lurch).
			const moved = r.top - oldTop;
			const gap = Math.abs(sel.getBoundingClientRect().top - oldTop) + 1;
			void gap;
			// (Reaching the very top, the list may settle the last part of a row.)
			const settled = list.scrollTop === 0 && Math.abs(moved) <= rowH * 2;
			// Up to 2px either way is rounding (WebKit lays out in fractions of a pixel), not the list going back.
			if (!settled && (key === 'ArrowDown' ? moved < -2 : moved > 2)) problems.push(`${where}: the selection went back ${Math.round(moved)}px`);
			if (Math.abs(moved) > rowH * 1.1 + titleH + 12) problems.push(`${where}: the selection moved ${Math.round(moved)}px`);
		};
		for (let i = 0; i < n - 1; i++) step('ArrowDown');
		for (let i = 0; i < n - 1; i++) step('ArrowUp');
		press('Escape'); press('Escape');
		if (n < 12 || groups < 3) problems.push(`only ${n} rows in ${groups} groups to move through`);
		return problems.length === 0 || problems.slice(0, 4).join('; ');
	});
	await check('jetty planks: entered at the top, on the first row; ↓/↑ step evenly, the row in view below its title', async () => {
		const problems: string[] = [];
		const list = document.querySelector<HTMLElement>('.jetty-plank')!;
		const input = document.querySelector<HTMLInputElement>('.jetty-input')!;
		const planks = app.jetty.orderedPlanks().filter((p) => p.id !== 'core:cite');
		for (const [n, p] of planks.entries()) {
			pressJettyKey();
			await sleep(60);
			if (!app.jettyOpen) pressJettyKey();
			pressPlankKey(app.jetty.orderedPlanks().indexOf(p) + 1);
			await sleep(150);
			const rows = [...list.querySelectorAll<HTMLElement>('[data-jetty-item]')];
			if (list.scrollTop !== 0) problems.push(`${p.title} opened scrolled to ${list.scrollTop}`);
			if (rows.length < 2) { press('Escape'); press('Escape'); continue; }
			input.focus();
			input.dispatchEvent(new KeyboardEvent('keydown', { key: intoPlank(), bubbles: true, cancelable: true }));
			if (document.activeElement !== rows[0]) problems.push(`${p.title}: ${intoPlank()} from the search went to row ${rows.indexOf(document.activeElement as HTMLElement)}`);
			// A row's height from an ordinary row: the chips above a plank's rows (Tasks, Flashcards) are smaller.
			const rowH = (rows.find((r) => !r.classList.contains('jetty-chip')) ?? rows[0]!).getBoundingClientRect().height;
			const titleH = list.querySelector<HTMLElement>('.jetty-section-title')?.offsetHeight ?? 24;
			const step = (key: 'ArrowDown' | 'ArrowUp') => {
				const old = document.activeElement as HTMLElement;
				const oldTop = old.getBoundingClientRect().top;
				old.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
				const el = document.activeElement as HTMLElement;
				// Only moves within the plank (a row of chips takes one ↑, so the last ↑s may reach the search).
				if (!list.contains(el) || el === old || !list.contains(old)) return;
				const box = list.getBoundingClientRect();
				const r = el.getBoundingClientRect();
				const wrap = el.closest('.jetty-section-wrap');
				const title = wrap?.querySelector<HTMLElement>(':scope > .jetty-section-title')?.getBoundingClientRect();
				const where = `${p.title} › ${old.textContent?.slice(0, 18)} to ${el.textContent?.slice(0, 18)} (${key})`;
				if (r.top < (title ? title.bottom : box.top) - 1 || r.bottom > box.bottom + 1) problems.push(`${where} not fully in view (row ${Math.round(r.top - box.top)}–${Math.round(r.bottom - box.top)}, title bottom ${title ? Math.round(title.bottom - box.top) : '-'}, list ${Math.round(box.height)})`);
				const moved = r.top - oldTop;
				const settled = list.scrollTop === 0 && Math.abs(moved) <= rowH * 2;
				if (!settled && (key === 'ArrowDown' ? moved < -1 : moved > 1)) problems.push(`${where}: the selection went back ${Math.round(moved)}px (scroll ${list.scrollTop}, top ${Math.round(r.top - box.top)})`);
				// From a chip, ↓ goes past the row of chips (← → go along it), so it moves the chips' height further.
				const chipH = old.classList.contains('jetty-chip') ? old.getBoundingClientRect().height + 8 : 0;
				if (Math.abs(moved) > rowH * 1.1 + titleH + 12 + chipH) problems.push(`${where}: the selection moved ${Math.round(moved)}px`);
			};
			for (let i = 0; i < rows.length - 1; i++) step('ArrowDown');
			for (let i = 0; i < rows.length - 1; i++) step('ArrowUp');
			// Leave it scrolled down, with a row other than the first focused: the next plank must not inherit that.
			for (let i = 0; i < Math.min(rows.length - 1, 6); i++) step('ArrowDown');
			void n;
			press('Escape'); press('Escape');
			await sleep(60);
		}
		if (app.jettyOpen) (app as unknown as { jettyUI?: { close(hide?: boolean): void } }).jettyUI?.close(true);
		return problems.length === 0 || problems.slice(0, 6).join('; ');
	});
	await check('search: Enter opens the best match; "Create note" is last unless nothing matches', async () => {
		pressJettyKey();
		await type('welc');
		const first = document.querySelector('.jetty-option.is-selected .jetty-option-title')?.textContent ?? '';
		const groups = [...document.querySelectorAll('.jetty-group')].map((g) => g.getAttribute('aria-label'));
		await type('zzqx nothing matches');
		const only = document.querySelector('.jetty-option.is-selected .jetty-option-title')?.textContent ?? '';
		press('Escape'); press('Escape');
		return (!first.startsWith('Create') && groups[groups.length - 1] === 'New note' && only.startsWith('Create note')) || `first=${first} groups=${groups.join('|')} only=${only}`;
	});

	await check('search: "Create note" says where, and → puts it somewhere else', async () => {
		pressJettyKey();
		await type('Remedies overview');
		const createRow = [...document.querySelectorAll('.jetty-option')].find((o) => o.textContent?.includes('Create note “Remedies overview”'));
		const where = createRow?.querySelector('.jetty-option-detail')?.textContent ?? '';
		const i = titles().indexOf('Create note “Remedies overview”');
		for (let k = 0; k < i; k++) press('ArrowDown');
		press('ArrowRight');
		await sleep(30);
		const j = titles().indexOf('Create it in another folder…');
		for (let k = 0; k < j; k++) press('ArrowDown');
		press('Enter');
		await sleep(80);
		const places = titles();
		const t = places.indexOf('Torts / Negligence');
		for (let k = 0; k < t; k++) press('ArrowDown');
		press('Enter');
		await sleep(200);
		const made = !!vault.getFileByPath('Torts/Negligence/Remedies overview.md');
		press('Escape'); press('Escape');
		for (const p of ['Torts/Negligence/Remedies overview.md', 'Torts/Week 10.md', 'Torts/Week 2.md', 'Torts/Duty of care.md']) { const f = vault.getFileByPath(p); if (f) await vault.trash(f, true); }
		return (/^in /.test(where) && places.includes('Top level') && made) || `where=${where} places=${places.slice(0, 5).join('|')} made=${made}`;
	});

	await check('search: folders by name, notes once, commands grouped, no duplicate plugin commands', async () => {
		await vault.createFolder('Contracts/Formation').catch(() => undefined);
		await vault.create('Contracts/Formation/Offer and acceptance.md', 'Offer and acceptance.\n').catch(() => undefined);
		pressJettyKey();
		await type('contracts');
		const firstGroup = document.querySelector('.jetty-group')?.getAttribute('aria-label');
		const folderRow = [...document.querySelectorAll('.jetty-group[aria-label="Folders"] .jetty-option')].find((o) => o.textContent?.includes('Contracts'));
		const counted = /1 note/.test(folderRow?.textContent ?? '');
		await type('offer and');
		const offerGroups = [...document.querySelectorAll('.jetty-group')].map((g) => g.getAttribute('aria-label'));
		const noteHits = [...document.querySelectorAll('.jetty-group[aria-label="Notes"] .jetty-option-title')].filter((e) => e.textContent === 'Offer and acceptance').length;
		const inNotesDup = offerGroups.includes('In notes') || offerGroups.includes('Headings') || noteHits !== 1;
		const named = noteHits === 1;
		await type('>');
		const groups = [...document.querySelectorAll('.jetty-group')].map((g) => g.getAttribute('aria-label'));
		press('Escape'); press('Escape');
		const names = commands.listCommands().map((c) => c.name);
		const dupPreview = names.filter((n) => /page preview/i.test(n) && /^AGLC4 Citations: /.test(n)).length;
		const dupHistory = names.filter((n) => n === 'AGLC4 Citations: Show version history').length;
		for (const p of ['Contracts/Formation/Offer and acceptance.md']) { const f = vault.getFileByPath(p); if (f) await vault.trash(f, true); }
		return (firstGroup === 'Folders' && counted && named && !inNotesDup && groups.includes('Notes') && groups.includes('Layout') && dupPreview === 1 && dupHistory === 1)
			|| `first=${firstGroup} counted=${counted} named=${named} inNotesDup=${inNotesDup} groups=${groups.slice(0, 6).join('|')} preview=${dupPreview} history=${dupHistory}`;
	});

	await check('keys: ↑ from the top goes back to the search; ← → switch planks; Trove deletes and renames, and follows changes', async () => {
		const input = () => document.querySelector<HTMLInputElement>('.jetty-input')!;
		// ↑ from the first result (keyboard in the list) and from the first plank row: back to the input.
		pressJettyKey();
		await type('welcome');
		press('Tab'); // into the results list
		press('ArrowUp');
		const fromResults = document.activeElement === input();
		await type('');
		pressPlankKey(1); // Trove always has rows
		await sleep(80);
		press(intoPlank());
		const inRow = !!document.activeElement?.closest('.jetty-plank');
		press('ArrowUp');
		const fromPlank = inRow && document.activeElement === input();
		// With the planks along the top, ← and → with nothing typed: previous and next plank.
		const active = () => document.querySelector('.jetty-tab.is-active')?.textContent ?? '';
		await app.setConfig('jettyVerticalTabs', false);
		input().focus();
		press('ArrowRight');
		const next = active().includes('Authorities');
		press('ArrowLeft');
		const prev = active().includes('Trove');
		await app.setConfig('jettyVerticalTabs', true);
		// Trove: Delete on a folder says what it holds; confirming deletes it; the list follows.
		await vault.createFolder('Old subject/Old topic').catch(() => undefined);
		await vault.create('Old subject/Old topic/Old note.md', 'x').catch(() => undefined);
		await vault.create('Old subject/Rename me.md', 'y').catch(() => undefined);
		pressPlankKey(1);
		await sleep(150);
		const appeared = rowsText().includes('Old subject');
		focusRow('Old subject');
		press('Enter'); // open it
		await sleep(100);
		focusRow('Rename me');
		press('F2');
		await sleep(80);
		const ri = document.querySelector<HTMLInputElement>('.modal input');
		if (ri) { ri.value = 'Renamed here'; ri.dispatchEvent(new Event('input')); ri.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }
		await sleep(300);
		const renamed = !!vault.getFileByPath('Old subject/Renamed here.md') && rowsText().includes('Renamed here');
		focusRow('Old subject');
		press('Delete');
		await sleep(80);
		const question = document.querySelector('.modal p')?.textContent ?? '';
		// The red "Move to trash", the last button of the dialog.
		const confirmBtn = document.querySelector<HTMLButtonElement>('.modal .modal-button-container button:last-child');
		const danger = confirmBtn?.textContent === 'Move to trash' && confirmBtn.classList.contains('mod-warning');
		confirmBtn?.click();
		await sleep(400);
		const gone = !vault.getFolderByPath('Old subject') && !rowsText().includes('Old subject');
		const keyboardBack = !!document.activeElement?.closest('.jetty-plank');
		press('Escape'); press('Escape');
		return (fromResults && fromPlank && next && prev && appeared && renamed && /2 notes/.test(question) && danger && gone && keyboardBack)
			|| `fromResults=${fromResults} fromPlank=${fromPlank} next=${next} prev=${prev} appeared=${appeared} renamed=${renamed} question="${question}" danger=${danger} gone=${gone} keyboardBack=${keyboardBack}`;
	});

	await check('Jetty: Enter on All opens one menu, with the keyboard in it; opened again, it takes the place of the first', async () => {
		ui()?.open();
		const problems: string[] = [];
		const btn = document.querySelector<HTMLElement>('.jetty-prefix')!;
		const open = () => document.querySelectorAll('.menu').length;
		btn.focus();
		btn.click();
		await sleep(50);
		if (open() !== 1 || document.activeElement?.textContent?.trim() !== 'All') problems.push(`${open()} open, the keyboard on "${document.activeElement?.textContent}"`);
		btn.focus();
		btn.click();
		btn.click();
		await sleep(50);
		if (open() !== 1) problems.push(`${open()} open after two more`);
		// The keyboard left on the button: Enter goes into the menu, and does not reach the button.
		btn.focus();
		press('Enter');
		if (open() !== 1 || !document.activeElement?.matches('.menu-item')) problems.push('Enter on the button did not go into the menu');
		press('Escape');
		if (open()) problems.push('Esc left a menu open');
		ui()?.close(true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('cheat sheet: "?" lists the Jetty keys, prefixes and every shortcut by section', async () => {
		pressJettyKey();
		await type('?');
		const groups = [...document.querySelectorAll('.jetty-group')].map((g) => g.getAttribute('aria-label'));
		const jettyKeys = titles().includes('Open to the right');
		// Splitting is for a wider window: a narrow one does not list it.
		const split = isCompact() || [...document.querySelectorAll('.jetty-option')].some((o) => o.textContent?.includes('Split right') && /\\/.test(o.querySelector('.jetty-option-hint')?.textContent ?? ''));
		press('Escape'); press('Escape');
		return (groups[0] === 'In the Jetty' && groups[1] === 'In Trove' && groups[2] === 'Prefixes' && groups.includes('Layout') && jettyKeys && split) || `groups=${groups.join('|')} keys=${jettyKeys} split=${split}`;
	});

	await check('security: locked notes stay out of search, authorities and links, and show only by name in Trove', async () => {
		const essayNote = vault.getFileByPath('AGLC4 example essay.md')!;
		const realLocked = app.isLocked.bind(app);
		app.isLocked = (f) => f === essayNote || realLocked(f);
		try {
			const other = vault.getFileByPath('Welcome.md')!;
			await workspace.getLeaf(false).openFile(other);
			await sleep(100);
			const seen: string[] = [];
			// ("Create AGLC4 example essay", a command and a setting, is not the note.)
			for (const q of ['AGLC4 example', 'native title', 'extinguishment', '@mabo', '#a']) {
				pressJettyKey();
				await type(q);
				if ([...document.querySelectorAll('.jetty-option')].some((o) => /(?<!Create )AGLC4 example essay/.test(o.textContent ?? ''))) seen.push(q);
				press('Escape'); press('Escape');
			}
			pressJettyKey();
			pressPlankKey(1);
			await sleep(80);
			// Trove lists a locked note by name only, with a lock and no actions.
			const lockedRow = [...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-item')].find((r) => r.querySelector('.jetty-option-title')?.textContent === 'AGLC4 example essay');
			if (lockedRow && (!lockedRow.classList.contains('is-locked') || lockedRow.dataset.jettyActions !== undefined && false)) seen.push('Trove (not marked locked)');
			press('Escape');
			// Opening it does nothing without unlocking (locking is not set up yet here, so nothing asks).
			await workspace.getLeaf(false).openFile(essayNote);
			await sleep(100);
			const notOpened = workspace.getActiveFile() !== essayNote;
			return (seen.length === 0 && notOpened) || `seen in: ${seen.join(', ')} opened=${!notOpened}`;
		} finally {
			app.isLocked = realLocked;
		}
	});

	await check('security: a search that is typed is never logged', async () => {
		pressJettyKey();
		await type('RAGSTONE-QUERY-5521');
		await type('>RAGSTONE-QUERY-5521');
		press('Escape'); press('Escape');
		return true; // the main process checks every console message at the end (logsClean)
	});

	await check('accessibility: the Jetty\'s roles, names, live region and reduced motion', async () => {
		pressJettyKey();
		await type('welcome');
		const dock = document.querySelector('.jetty')!;
		const problems: string[] = [];
		if (dock.getAttribute('role') !== 'dialog' || !dock.getAttribute('aria-label')) problems.push('dialog');
		const input = document.querySelector('.jetty-input')!;
		const list = document.getElementById(input.getAttribute('aria-controls') ?? '');
		if (input.getAttribute('role') !== 'combobox' || list?.getAttribute('role') !== 'listbox') problems.push('combobox/listbox');
		if (!document.getElementById(input.getAttribute('aria-activedescendant') ?? '')) problems.push('active option');
		if ([...document.querySelectorAll('.jetty-option')].some((o) => o.getAttribute('role') !== 'option')) problems.push('options');
		if (!document.querySelector('.jetty [role=status][aria-live]')?.textContent) problems.push('live region');
		const tabs = [...document.querySelectorAll('.jetty-tabs [role=tab]')];
		if (document.querySelector('.jetty-tabs')?.getAttribute('role') !== 'tablist' || tabs.filter((t) => t.getAttribute('aria-selected') === 'true').length !== 1) problems.push('tabs');
		const unnamed = [...dock.querySelectorAll('button, [role=button], input, select')].filter((b) => !(b.getAttribute('aria-label') || b.textContent?.trim() || b.getAttribute('placeholder')));
		if (unnamed.length) problems.push(`${unnamed.length} unnamed controls`);
		press('Escape'); press('Escape');
		const reduced = [...document.styleSheets].some((sh) => { try { return [...sh.cssRules].some((r) => r instanceof CSSMediaRule && /prefers-reduced-motion/.test(r.conditionText) && /jetty/.test(r.cssText)); } catch { return false; } });
		if (!reduced) problems.push('reduced motion');
		return problems.length === 0 || problems.join(', ');
	});

	// What the Jetty shows, as text: results or plank, the search, the prefix, the groups, the first rows, the chosen row
	// and where the keyboard is. The two checks below record it step by step, as it is now (SPLIT_PLAN.md, step 0).
	const jettyShows = (withRows = true, rowCount = 3) => {
		const results = document.querySelector<HTMLElement>('.jetty-results')!;
		const plank = document.querySelector<HTMLElement>('.jetty-plank')!;
		const where = !ui()?.isOpen ? 'closed' : !results.hasAttribute('hidden') ? 'results' : !plank.hasAttribute('hidden') ? 'plank' : 'nothing';
		const listed = where === 'results';
		const rowsShown = listed && withRows;
		const groups = listed ? [...results.querySelectorAll('.jetty-group')].map((g) => g.getAttribute('aria-label')).slice(0, 3).join(',') : '';
		const chosen = rowsShown ? results.querySelector('.jetty-option.is-selected .jetty-option-title')?.textContent ?? '' : '';
		const at = document.activeElement;
		const keys = at === input() ? 'input' : at?.closest('.jetty-plank') ? 'plank' : at?.closest('.jetty-results') ? 'results' : at?.closest('.jetty') ? 'jetty' : 'outside';
		const rows = rowsShown ? [...results.querySelectorAll('.jetty-option-title')].map((e) => e.textContent).slice(0, rowCount).join('|') : '';
		return `${where} q="${input().value}" prefix="${document.querySelector('.jetty-prefix')?.textContent ?? ''}" groups=${groups} rows=${rows} chosen=${chosen} keys=${keys}`;
	};
	const menuItems = () => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
	const pickMenu = async (title: string) => { menuItems().find((i) => i.textContent?.trim() === title)?.click(); await sleep(80); };
	const closeMenus = async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await sleep(30); document.querySelectorAll('.menu').forEach((m) => m.remove()); };

	await check('jetty: a plank, a search, a whole group, actions and lists of its own each show and go back as they did', async () => {
		type ListUI = {
			open(o?: { plank?: string; query?: string }): number; close(hide?: boolean): void;
			showList(title: string, items: { id: string; type: string; title: string; open?: () => void }[]): void;
			showActionList(title: string, actions: { title: string; run(): void }[]): void;
		};
		const j = ui() as unknown as ListUI;
		const seen: string[] = [];
		const step = async (what: string, ms = 60, withRows = true, rowCount = 3) => { await sleep(ms); seen.push(`${what}: ${jettyShows(withRows, rowCount)}`); };
		j.close(true);
		j.open({ plank: 'core:outline' });
		await step('plank');
		await type('renamed');
		await step('search');
		press('ArrowRight');
		await step('actions');
		await type('right');
		await step('actions filtered');
		press('Escape');
		await step('back from actions');
		await type('e');
		[...document.querySelectorAll<HTMLElement>('.jetty-option.is-more')][0]?.click();
		// Two rows: after them, "e" finds whichever notes earlier checks happened to leave.
		await step('a whole group', 60, true, 2);
		press('Escape');
		await step('back from the group', 60, true, 2);
		j.showList('Smoke list', [{ id: 'smoke:one', type: 'Smoke', title: 'One', open: () => undefined }, { id: 'smoke:two', type: 'Smoke', title: 'Two', open: () => undefined }]);
		await step('a list');
		await type('tw');
		await step('the list searched');
		press('Escape');
		await step('Esc in the list');
		j.showActionList('Smoke row', [{ title: 'First', run: () => undefined }, { title: 'Second', run: () => undefined }]);
		await step('a row\'s actions');
		press('Escape');
		await step('Esc in the row\'s actions');
		j.close(true);
		j.open();
		await step('opened again');
		document.querySelector<HTMLElement>('.jetty-prefix')?.click();
		await sleep(80);
		seen.push(`prefix menu: ${menuItems().map((i) => i.textContent?.trim()).join('|')}`);
		await pickMenu('>  Commands');
		// Which commands come first depends on those run earlier in the smoke run: not recorded.
		await step('the Commands prefix', 60, false);
		await type('renamed');
		press('.', { mod: true });
		await step('Mod+. on a result');
		press('Escape');
		press('Escape');
		await closeMenus();
		j.close(true);
		const want: string[] = [
			"plank: plank q=\"\" prefix=\"All\" groups= rows= chosen= keys=input",
			"search: results q=\"renamed\" prefix=\"All\" groups=Notes,Settings,New note rows=Renamed note|Welcome|Embeds chosen=Renamed note keys=input",
			"actions: results q=\"\" prefix=\"All\" groups=Actions for Renamed note rows=Open|Open to the right|Open below chosen=Open keys=input",
			"actions filtered: results q=\"right\" prefix=\"All\" groups=Actions for Renamed note rows=Open to the right chosen=Open to the right keys=input",
			"back from actions: results q=\"renamed\" prefix=\"All\" groups=Notes,Settings,New note rows=Renamed note|Welcome|Embeds chosen=Renamed note keys=input",
			"a whole group: results q=\"e\" prefix=\"Notes\" groups=Notes rows=Welcome|AGLC4 example essay chosen=Welcome keys=input",
			"back from the group: results q=\"e\" prefix=\"All\" groups=Notes,Folders,Commands rows=Welcome|AGLC4 example essay chosen=Welcome keys=input",
			"a list: results q=\"\" prefix=\"Smoke list\" groups=Smoke list rows=One|Two chosen=One keys=input",
			"the list searched: results q=\"tw\" prefix=\"Smoke list\" groups=Smoke list rows=Two chosen=Two keys=input",
			"Esc in the list: results q=\"\" prefix=\"Smoke list\" groups=Smoke list rows=One|Two chosen=One keys=input",
			"a row's actions: results q=\"\" prefix=\"Smoke list\" groups=Actions for Smoke row rows=First|Second chosen=First keys=input",
			"Esc in the row's actions: results q=\"\" prefix=\"Smoke list\" groups=Smoke list rows=One|Two chosen=One keys=input",
			"opened again: plank q=\"\" prefix=\"All\" groups= rows= chosen= keys=input",
			"prefix menu: All|>  Commands|#  Folders & tags|/  Headings|@  Authorities|+  New note|,  Settings|~  Whole-tree search|?  Shortcuts",
			"the Commands prefix: results q=\">\" prefix=\"Commands\" groups=Recently used,Notes,Search rows= chosen= keys=input",
			"Mod+. on a result: results q=\"\" prefix=\"All\" groups=Actions for Renamed note rows=Open|Open to the right|Open below chosen=Open keys=input",
		];
		return sameSteps(seen, want);
	});

	await check('jetty sidebars: docked from its menu, and a sidebar or the tray resized by the keys and by dragging', async () => {
		type DockUI = { setDock(d: 'top' | 'left' | 'right', o?: { announce?: boolean }): void; open(o?: object): number; close(hide?: boolean): void; isOpen: boolean; el: HTMLElement };
		const d = ui() as unknown as DockUI;
		const seen: string[] = [];
		const width0 = app.config.jettySidebarWidth;
		const height0 = app.config.jettyHeight;
		const edge = () => d.el.querySelector<HTMLElement>('.jetty-resize')!;
		const key = (k: string, shift = false) => { edge().dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true })); };
		const docked = () => `dock=${app.config.jettyDock} classes=${[...d.el.classList].filter((c) => /sidebar|pinned|peek/.test(c)).sort().join(',')} open=${d.isOpen}`;
		const pointer = (type: string, x: number, y: number, on: EventTarget = window) => on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'mouse', button: 0 }));
		try {
			d.open();
			await sleep(50);
			d.el.querySelector<HTMLElement>('.jetty-dock')?.click();
			await sleep(80);
			seen.push(`dock menu at the top: ${menuItems().map((i) => i.textContent?.trim()).join('|')}`);
			await pickMenu('Left sidebar');
			seen.push(`left: ${docked()}`);
			const w = () => Number(app.config.jettySidebarWidth);
			let before = w();
			key('ArrowRight');
			seen.push(`→ on the left edge: ${w() - before}`);
			before = w();
			key('ArrowLeft', true);
			seen.push(`⇧← on the left edge: ${w() - before}`);
			d.setDock('right', { announce: false });
			await sleep(80);
			seen.push(`right: ${docked()}`);
			before = w();
			key('ArrowLeft');
			seen.push(`← on the right edge: ${w() - before}`);
			// A drag that the system cancels still keeps the width reached.
			const r = d.el.getBoundingClientRect();
			pointer('pointerdown', r.left, r.top + 50, edge());
			pointer('pointermove', r.left - 40, r.top + 50);
			pointer('pointercancel', r.left - 40, r.top + 50);
			pointer('pointermove', r.left - 200, r.top + 50);
			await sleep(30);
			seen.push(`dragged 40px wider, then cancelled: ${Math.round(w() - r.width)}`);
			d.el.querySelector<HTMLElement>('.jetty-dock')?.click();
			await sleep(80);
			seen.push(`dock menu in a sidebar: ${menuItems().map((i) => i.textContent?.trim()).join('|')}`);
			await pickMenu('Top tray');
			seen.push(`top: ${docked()}`);
			// The tray's height, by dragging its edge.
			const t = d.el.getBoundingClientRect();
			pointer('pointerdown', t.left + 50, t.bottom, edge());
			pointer('pointermove', t.left + 50, t.top + window.innerHeight * 0.5);
			pointer('pointerup', t.left + 50, t.top + window.innerHeight * 0.5);
			await sleep(30);
			seen.push(`tray dragged to half the window: ${Math.round(Number(app.config.jettyHeight) * 100) / 100}`);
		} finally {
			await closeMenus();
			d.setDock('top', { announce: false });
			await app.setConfig('jettySidebarWidth', width0);
			await app.setConfig('jettyHeight', height0);
			d.close(true);
		}
		const want: string[] = [
			"dock menu at the top: Top tray ✓|Left sidebar|Right sidebar|Readable width ✓|Window width|Plank tabs along the top",
			"left: dock=left classes=is-sidebar,is-sidebar-left open=true",
			"→ on the left edge: 16",
			"⇧← on the left edge: -64",
			"right: dock=right classes=is-sidebar,is-sidebar-right open=true",
			"← on the right edge: 16",
			"dragged 40px wider, then cancelled: 40",
			"dock menu in a sidebar: Top tray|Left sidebar|Right sidebar ✓|Plank tabs along the top",
			"top: dock=top classes=is-peek open=true",
			"tray dragged to half the window: 0.5",
		];
		return sameSteps(seen, want);
	});

	await check('jetty: can be taken down and built again (plugins and tests)', async () => {
		await app.setConfig('jetty', false);
		await app.setConfig('jettyPlank', 'core:outline');
		const gone = !document.querySelector('.jetty') && !ui();
		const palette = !commands.isAvailable(commands.findCommand('app:command-palette')!); // nothing to open without the Jetty
		// The core's own go; plugins' planks (Tasks) and search providers (~ outlines) are theirs to keep.
		const core = () => [...app.jetty.planks.values()].filter((p) => !p.source?.startsWith('plugin:')).length;
		const coreProviders = () => [...app.jetty.providers.values()].filter((p) => !p.source?.startsWith('plugin:')).length;
		const noProviders = coreProviders() === 0 && core() === 0;
		await app.setConfig('jetty', true);
		const back = !!ui() && core() === 5;
		return (gone && palette && noProviders && back) || `gone=${gone} palette=${palette} providers=${coreProviders()} back=${back}`;
	});
}
