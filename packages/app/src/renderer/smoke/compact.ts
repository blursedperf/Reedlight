/** Smoke checks: the compact (phone) layout, the keyboard toolbar and long-press. */
import { type App, MarkdownView, Platform } from '@ragstone/api';
import { type CheckFn, keyboardAway, sleep, until } from './harness';
import { TabsModal } from '../compact';
import { applyKeyboard } from '../layout-mode';
import { AFTER_LIFT, HOLD, holdOpensMenu, LongPress } from '../long-press';

/** The compact (phone) layout, the keyboard toolbar and long-press. */
export async function compactChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace, commands } = app;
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
	await check('touch: no WebKit tap highlight over drop-downs, buttons or settings pages (it washed out their text on iOS)', async () => {
		const els = [document.createElement('select'), document.createElement('button'), createDiv({ cls: 'vertical-tab-nav-item' })];
		for (const el of els) document.body.appendChild(el);
		const shown = els.map((el) => getComputedStyle(el).getPropertyValue('-webkit-tap-highlight-color')).filter((c) => c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent');
		for (const el of els) el.remove();
		return !shown.length || `tap highlight: ${shown.join(', ')}`;
	});

	await check('compact layout: the search field in a note is an icon, and takes the line while it is used', async () => {
		const problems: string[] = [];
		const real = Object.getOwnPropertyDescriptor(window, 'innerWidth');
		const width = (w: number) => { Object.defineProperty(window, 'innerWidth', { value: w, configurable: true }); window.dispatchEvent(new Event('resize')); };
		const note = await vault.create('Find on a phone.md', 'One apple, then another Apple.\n');
		await workspace.getLeaf(false).openFile(note);
		const el = workspace.getActiveViewOfType(MarkdownView)!.containerEl;
		const page = el.closest<HTMLElement>('.workspace-split.mod-root')!;
		try {
			width(393);
			page.style.maxWidth = '393px';
			await sleep(150);
			const header = el.querySelector<HTMLElement>('.view-header')!, find = el.querySelector<HTMLElement>('.note-find')!, input = find.querySelector('input')!;
			const wide = () => find.getBoundingClientRect().width;
			if (!wide() || wide() > 50) problems.push(`at rest it is ${Math.round(wide())}px wide`);
			input.focus();
			input.value = 'apple';
			input.dispatchEvent(new Event('input', { bubbles: true }));
			await sleep(100);
			const box = find.getBoundingClientRect(), head = header.getBoundingClientRect();
			if (wide() < 200) problems.push(`in use it is ${Math.round(wide())}px wide`);
			if (box.left < head.left || box.right > head.right) problems.push('it runs out of the header');
			if (input.getBoundingClientRect().width < 60) problems.push(`${Math.round(input.getBoundingClientRect().width)}px to type in`);
			for (const a of header.querySelectorAll<HTMLElement>('.view-action')) if (a.offsetParent && a.getBoundingClientRect().left < box.right - 1 && a.getBoundingClientRect().right > box.left + 1) problems.push(`it lies over ${a.getAttribute('aria-label')}`);
			if (find.querySelector('.note-find-count')?.textContent !== '1 of 2') problems.push(`found ${find.querySelector('.note-find-count')?.textContent}`);
			find.querySelector<HTMLElement>('[aria-label="Clear the search"]')!.click();
			if (input.value) problems.push('× did not clear it');
			input.blur();
		} finally {
			page.style.maxWidth = '';
			if (real) Object.defineProperty(window, 'innerWidth', real); else delete (window as { innerWidth?: number }).innerWidth;
			window.dispatchEvent(new Event('resize'));
		}
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(note);
		await sleep(80);
		return !problems.length || problems.join('; ');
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
			// A link opens in the same tab, whatever Open links in a new tab says: Back returns.
			const from = workspace.activeLeaf!;
			const tabsBefore = workspace.rootTabs().reduce((n, t) => n + t.children.length, 0);
			await workspace.openLinkText(second.basename, '');
			if (workspace.activeLeaf !== from || workspace.rootTabs().reduce((n, t) => n + t.children.length, 0) !== tabsBefore) problems.push('a link did not open in the same tab');
			if (workspace.getActiveFile() !== second) problems.push('a link did not open its note');
			await from.openFile(welcome);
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
				const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].map((i) => i.textContent ?? '');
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

	await check('compact layout: a new tab lists what to open or make, in rows to tap, with no hotkeys, under a header with Open tabs', async () => {
		const problems: string[] = [];
		const real = Object.getOwnPropertyDescriptor(window, 'innerWidth');
		const touch = document.body.classList.contains('is-touch');
		Object.defineProperty(window, 'innerWidth', { value: 393, configurable: true });
		window.dispatchEvent(new Event('resize'));
		document.body.addClass('is-touch');
		await sleep(150);
		commands.executeCommandById('app:new-tab');
		await sleep(150);
		const leaf = workspace.activeLeaf!;
		try {
			const rows = [...leaf.containerEl.querySelectorAll<HTMLElement>('.new-tab-item')];
			if (leaf.view.getViewType() !== 'empty' || rows.length < 2) problems.push(`${rows.length} rows in ${leaf.view.getViewType()}`);
			if (rows.some((r) => r.getBoundingClientRect().height < 44)) problems.push('a row is under 44px');
			if (rows.some((r) => [...r.querySelectorAll<HTMLElement>('.keycap')].some((k) => k.offsetParent !== null))) problems.push('hotkeys show');
			const button = leaf.containerEl.querySelector<HTMLElement>('.view-action.mod-open-tabs');
			if (!button || button.offsetParent === null) problems.push('no Open tabs button');
		} finally {
			leaf.detach();
			await sleep(80);
			document.body.toggleClass('is-touch', touch);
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

	await check('compact layout: no tiling, plank editing, page preview or hotkey editor; touch screens keep a density of their own', async () => {
		const problems: string[] = [];
		const cmds = ['app:split-right', 'app:arrange-planks', 'app:new-plank', 'aglc-citations:page-preview'];
		const available = (id: string) => { const c = app.commands.findCommand(id); return !!c && app.commands.isAvailable(c); };
		const had = document.body.classList.contains('is-compact');
		document.body.classList.remove('is-compact');
		for (const id of cmds) if (!available(id)) problems.push(`${id} is not available on a wide window`);
		document.body.classList.add('is-compact');
		try {
			for (const id of cmds) if (available(id)) problems.push(`${id} is offered while compact`);
			if (!available('app:jetty')) problems.push('the Jetty is not offered while compact');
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

	await check('touch: Settings opens on its section\'s tab, not the search box (which brought up the keyboard over half of it)', async () => {
		const problems: string[] = [];
		const had = document.body.classList.contains('is-touch');
		const settings = app.setting as unknown as { open(): void; close(): void };
		try {
			for (const touch of [true, false]) {
				document.body.classList.toggle('is-touch', touch);
				settings.open();
				await sleep(50);
				const at = document.activeElement as HTMLElement | null;
				const onSearch = !!at?.matches('.settings-search');
				if (touch && (onSearch || !at?.matches('.vertical-tab-nav-item.is-active'))) problems.push(`touch: the focus is on ${at?.className || at?.tagName}`);
				if (!touch && !onSearch) problems.push(`computer: the focus is on ${at?.className || at?.tagName}, not the search box`);
				settings.close();
				await sleep(50);
			}
		} finally {
			document.body.classList.toggle('is-touch', had);
		}
		return problems.length === 0 || problems.join('; ');
	});

	await check('compact layout: the Jetty opens from a button at the bottom, as a sheet; a swipe down closes it', async () => {
		const problems: string[] = [];
		await keyboardAway();
		const real = Object.getOwnPropertyDescriptor(window, 'innerWidth');
		const width = (w: number) => { Object.defineProperty(window, 'innerWidth', { value: w, configurable: true }); window.dispatchEvent(new Event('resize')); };
		const ui = (app as unknown as { jettyUI?: { close(hide?: boolean): void } }).jettyUI;
		const jettyEl = document.querySelector<HTMLElement>('.jetty')!;
		const isOpen = () => !jettyEl.hidden;
		try {
			ui?.close(true);
			width(393);
			await sleep(150);
			const handle = document.querySelector<HTMLElement>('.jetty-handle');
			if (handle && handle.offsetParent !== null) problems.push('the top Jetty handle shows');
			const button = document.querySelector<HTMLElement>('.compact-jetty-button');
			const b = button?.getBoundingClientRect();
			if (!button || button.offsetParent === null || !b) problems.push('no Jetty button');
			else {
				if (b.height < 44) problems.push(`the Jetty button is ${Math.round(b.height)}px tall`);
				if (b.bottom < window.innerHeight - 2) problems.push(`the Jetty button is not at the bottom (${Math.round(b.bottom)} of ${window.innerHeight})`);
				// In the palette's Jetty button colours (timber in Ragstone's), as the desktop's button.
				const probe = button.createDiv();
				probe.style.background = 'var(--rs-jetty-button, var(--rs-chrome))';
				const want = getComputedStyle(probe).backgroundColor;
				probe.remove();
				if (getComputedStyle(button).backgroundColor !== want) problems.push(`the Jetty button is ${getComputedStyle(button).backgroundColor}, not the Jetty button colour ${want}`);
			}
			button?.click();
			await sleep(250);
			// The note behind it is dimmed by the sheet's own shadow, which nothing may cut off.
			if (getComputedStyle(jettyEl).clipPath !== 'none') problems.push(`the sheet is clipped (${getComputedStyle(jettyEl).clipPath}), so the note behind it is not dimmed`);
			if (!isOpen()) problems.push('the button did not open the Jetty');
			// A touch screen: no cursor in the search field, so no keyboard covers the planks. A mouse: the cursor is there.
			const typing = document.activeElement instanceof HTMLInputElement && jettyEl.contains(document.activeElement);
			if (typing !== !document.body.classList.contains('is-touch')) problems.push(typing ? 'the search field took the keyboard on a touch screen' : 'no cursor in the search field with a mouse');
			const d = jettyEl.getBoundingClientRect();
			if (Math.abs(d.top) > 2) problems.push(`the full-screen Jetty starts at ${Math.round(d.top)}, not the top`);
			if (Math.abs(d.bottom - window.innerHeight) > 2) problems.push(`the sheet ends at ${Math.round(d.bottom)}, not the bottom (${window.innerHeight})`);
			// When the on-screen keyboard rises (even if iOS shifts visualViewport.offsetTop), the Jetty stays pinned above it.
			applyKeyboard(document.body, 300, window.innerHeight - 300, window, 0);
			await sleep(50);
			const dk = jettyEl.getBoundingClientRect();
			if (Math.abs(dk.top - d.top) > 2) problems.push(`opening the keyboard shifted the Jetty's top from ${Math.round(d.top)} to ${Math.round(dk.top)}`);
			if (Math.abs(dk.bottom - (window.innerHeight - 300)) > 2) problems.push(`with the keyboard up, the Jetty ends at ${Math.round(dk.bottom)} instead of ${window.innerHeight - 300}`);
			// A visualViewport offsetTop shift must never drop has-keyboard while the keyboard is up.
			applyKeyboard(document.body, 300, window.innerHeight - 300, window, 220);
			if (!document.body.classList.contains('has-keyboard')) problems.push('visualViewport offsetTop dropped has-keyboard');
			applyKeyboard(document.body, 0, window.innerHeight, window, 0);
			await sleep(50);
			// Widths against the page's real layout width (the check only pretends the window is narrow).
			const pageW = document.documentElement.clientWidth;
			if (d.left < -1 || d.right > pageW + 1) problems.push(`the sheet is ${Math.round(d.left)}..${Math.round(d.right)} of ${pageW}`);
			const tabs = jettyEl.querySelector<HTMLElement>('.jetty-tabs')!.getBoundingClientRect();
			if (tabs.right > pageW + 1) problems.push('the plank tabs run past the window');
			for (const sel of ['.jetty-foot', '.jetty-resize', '.jetty-mode']) if (jettyEl.querySelector<HTMLElement>(sel)?.offsetParent) problems.push(`${sel} shows`);
			if (!jettyEl.querySelector<HTMLElement>('.compact-jetty-grab')?.offsetParent) problems.push('no grab bar');
			// A swipe down on its top closes it.
			const head = jettyEl.querySelector<HTMLElement>('.jetty-head')!;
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
			if (document.querySelector<HTMLElement>('.compact-jetty-button')?.offsetParent) problems.push('the bottom button shows on a wide window');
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
			if (!button('Footnote')?.offsetParent) problems.push('no Footnote button');
			press('Bold'); await sleep(30);
			if (v.editor.getValue() !== '**Duty** of care') problems.push(`bold: ${JSON.stringify(v.editor.getValue())}`);
			press('Make or tick task'); await sleep(30);
			if (v.editor.getValue() !== '- [ ] **Duty** of care') problems.push(`task: ${JSON.stringify(v.editor.getValue())}`);
			press('Make or tick task'); await sleep(30);
			if (v.editor.getValue() !== '- [x] **Duty** of care') problems.push(`done: ${JSON.stringify(v.editor.getValue())}`);
			// A new task's text is typed after its box: the cursor goes after "- [ ] ", from anywhere before it.
			v.editor.setValue('Brief it');
			cm.dispatch({ selection: { anchor: 0 } });
			press('Make or tick task'); await sleep(30);
			const head = cm.state.selection.main.head;
			if (v.editor.getValue() !== '- [ ] Brief it' || head !== 6) problems.push(`a new task's cursor is at ${head} in ${JSON.stringify(v.editor.getValue())}, not after "- [ ] "`);
			press('Indent'); await sleep(30);
			if (!/^\s+- \[ \] Brief it$/.test(v.editor.getValue())) problems.push(`indent: ${JSON.stringify(v.editor.getValue())}`);
			press('Outdent'); await sleep(30);
			if (v.editor.getValue() !== '- [ ] Brief it') problems.push(`outdent: ${JSON.stringify(v.editor.getValue())}`);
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

	await check('narrow window, title bar hidden (macOS): a strip at the top keeps the tabs clear of the window buttons', async () => {
		const body = document.body;
		const had = ['is-compact', 'is-frameless', 'is-darwin'].filter((c) => body.classList.contains(c));
		body.classList.add('is-compact', 'is-frameless', 'is-darwin');
		await sleep(50);
		const handle = document.querySelector<HTMLElement>('.jetty-handle');
		const strip = handle?.getBoundingClientRect();
		const header = document.querySelector<HTMLElement>('.workspace-split.mod-root .view-header');
		const top = header?.getBoundingClientRect().top ?? 0;
		const region = handle ? getComputedStyle(handle).getPropertyValue('-webkit-app-region') : '';
		for (const c of ['is-compact', 'is-frameless', 'is-darwin']) body.classList.toggle(c, had.includes(c));
		if (!strip || strip.height < 20) return `no strip at the top (${strip?.height ?? 'none'} px)`;
		if (top < strip.bottom - 1) return `a note's header starts at ${top} px, under the strip (to ${strip.bottom} px)`;
		// Only a desktop window is moved by a strip (Electron's -webkit-app-region).
		return Platform.isMobileApp || region === 'drag' || `the strip does not move the window (${region})`;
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
				const scrim = document.querySelector<HTMLElement>('.menu-scrim');
				if (!m?.classList.contains('mod-sheet')) problems.push('no sheet on a phone');
				else if (!scrim) problems.push('no scrim behind the sheet');
				else if (mr && (mr.left < 0 || mr.right > window.innerWidth + 1 || mr.bottom > window.innerHeight + 1 || mr.top < 0)) problems.push(`the sheet is out of the window (${window.innerWidth}×${window.innerHeight}, visible ${getComputedStyle(document.documentElement).getPropertyValue("--visible-height")}): ${JSON.stringify(mr)}`);
				else if (mr && Math.abs(window.innerHeight - mr.bottom) > 40) problems.push(`the sheet is not at the bottom: ${Math.round(mr.bottom)} of ${window.innerHeight}`);
				far.letGo();
				if (scrim) {
					scrim.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
					await sleep(50);
					if (document.querySelector('.menu') || document.querySelector('.menu-scrim')) problems.push('tapping the scrim did not close the sheet');
				}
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

	await check('touch: a tap clears keys-lead and software typing keeps it off; focusing a table cell shows its row and column handles', async () => {
		const problems: string[] = [];
		const hadTouch = document.body.classList.contains('is-touch');
		const note = vault.getFileByPath('Touch table smoke.md') ?? await vault.create('Touch table smoke.md', '# Table\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n');
		const leaf = workspace.getLeaf(false);
		try {
			document.body.classList.add('is-touch');
			document.body.classList.add('keys-lead');
			document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
			if (document.body.classList.contains('keys-lead')) problems.push('a touch pointerdown did not clear keys-lead');
			document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
			if (document.body.classList.contains('keys-lead')) problems.push('software typing turned keys-lead back on');

			await leaf.openFile(note);
			const v = leaf.view as MarkdownView;
			if (v.getMode() !== 'source') await v.setMode('source');
			if (v.editor.cm.contentDOM.contains(document.activeElement)) problems.push('opening a note on touch focused the editor (would pop up the keyboard and hide the Jetty button)');
			await until(() => !!v.editor.cm.contentDOM.querySelector('.cm-table-widget tbody td'), 2000);
			const wrap = v.editor.cm.contentDOM.querySelector<HTMLElement>('.cm-table-widget');
			const cell = wrap?.querySelector<HTMLElement>('tbody td');
			if (!wrap || !cell) problems.push('no table rendered');
			else {
				cell.focus();
				// Offscreen Chromium windows do not fire focusin on programmatic focus(): dispatch it as a real tap does.
				cell.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
				await sleep(50);
				if (!wrap.querySelector('.cm-table-col-handle.is-visible')) problems.push('column handle did not show on touch cell focus');
				if (!wrap.querySelector('.cm-table-row-handle.is-visible')) problems.push('row handle did not show on touch cell focus');
			}
		} finally {
			document.body.classList.toggle('is-touch', hadTouch);
			document.body.classList.remove('keys-lead');
			await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
			await sleep(80);
			const f = vault.getFileByPath('Touch table smoke.md');
			if (f) await vault.delete(f);
		}
		return problems.length === 0 || problems.join('; ');
	});
}
