/** Smoke checks: the Tasks tab, every task as a list or a board (the Tasks plugin's rows, the Database plugin's drawing). */
import { type App, defaultJettyKey, formatHotkey, MarkdownView, Platform } from '@ragstone/api';
import { type CheckFn, isCompact, sleep, until } from './harness';

const TYPE = 'tasks-view';

export async function tasksTabChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace, commands } = app;
	const PATH = 'Tasks tab/One.md';
	const root = () => workspace.getLeavesOfType(TYPE)[0]?.view.containerEl ?? null;
	const at = () => document.activeElement as HTMLElement | null;
	const named = (sel: string, name: string) => [...root()?.querySelectorAll<HTMLElement>(sel) ?? []].find((e) => e.querySelector('.database-note')?.textContent === name);
	const row = (name: string) => named('.database-table tr[data-row]', name);
	const card = (name: string) => named('.database-card', name);
	const columnOf = (name: string) => card(name)?.closest<HTMLElement>('[data-column]')?.dataset.column;
	const press = async (key: string, init: KeyboardEventInit = {}) => { at()?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })); await sleep(80); };
	const line = async (n: number) => (await vault.read(vault.getFileByPath(PATH)!)).split('\n')[n] ?? '';
	const has = (n: number, re: RegExp) => until(async () => re.test(await line(n)), 2500);
	const notice = () => [...document.querySelectorAll('.notice')].map((e) => e.textContent ?? '').join('|');
	const view = async (i: number) => { root()?.querySelector<HTMLElement>(`[data-focus-key="view-${i}"]`)?.click(); await sleep(120); };
	const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
	const setUp = async () => {
		const old = vault.getAbstractFileByPath('Tasks tab');
		if (old) await vault.delete(old, true);
		await vault.create(PATH, [
			`- [ ] Tab alpha 📅 ${day(-2)} ⏫ #torts`, '- [ ] Tab beta', '- [/] Tab gamma', `- [x] Tab recent ✅ ${day(-3)}`, `- [x] Tab old ✅ ${day(-40)}`, '- [x] Tab undated', '- [-] Tab dropped', '',
		].join('\n'));
		commands.executeCommandById('tasks:open-tab');
		await until(() => !!row('Tab alpha') || !!card('Tab alpha'), 4000);
	};
	const tidy = async () => {
		for (const l of workspace.getLeavesOfType(TYPE)) l.detach();
		await sleep(80);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		const folder = vault.getAbstractFileByPath('Tasks tab');
		if (folder) await vault.delete(folder, true);
	};

	await check('Tasks tab: opened by its command, hotkey, /tasks and the plank’s button, always the one tab', async () => {
		const problems: string[] = [];
		const command = commands.findCommand('tasks:open-tab');
		if (!command) return `not loaded: ${app.plugins.loadError('tasks')}`;
		const key = { modifiers: ['Mod' as const, 'Alt' as const], key: 'k' };
		if (formatHotkey(commands.hotkeysFor(command)[0] ?? defaultJettyKey(Platform)) !== formatHotkey(key)) problems.push('its hotkey is not ⌥⌘K');
		const clashes = commands.conflicts(key, 'tasks:open-tab');
		if (clashes.length) problems.push(`⌥⌘K is shared with ${clashes.map((c) => c.id).join()}`);
		const count = () => workspace.getLeavesOfType(TYPE).length;
		const note = await vault.create('Tasks tab slash.md', '');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		const cm = (leaf.view as MarkdownView).editor.cm;
		cm.focus();
		const items = () => [...document.querySelectorAll<HTMLElement>('.suggestion-container .suggestion-item .suggestion-content')].filter((e) => e.offsetParent !== null).map((e) => e.textContent);
		const type = (text: string) => { const from = cm.state.selection.main.head; cm.dispatch({ changes: { from, insert: text }, selection: { anchor: from + text.length }, userEvent: 'input.type' }); };
		type('/task');
		await until(() => items().length > 0, 2000);
		if (items()[0] !== 'Task') problems.push(`/task offers ${items()[0]} first`);
		type('s');
		await until(() => items()[0] === 'Tasks tab', 2000);
		if (items()[0] !== 'Tasks tab') problems.push(`/tasks offers ${items()[0]} first`);
		cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		if (!(await until(() => count() === 1 && !!root()?.querySelector('.database-toolbar'), 3000))) problems.push(`/tasks opened ${count()} tabs`);
		if (cm.state.doc.toString() !== '') problems.push(`/tasks left ${JSON.stringify(cm.state.doc.toString())}`);
		workspace.setActiveLeaf(leaf, { focus: true });
		commands.executeCommandById('tasks:open-tab');
		await until(() => workspace.activeLeaf?.view.getViewType() === TYPE, 2000);
		if (count() !== 1) problems.push(`the command made ${count()} tabs`);
		workspace.setActiveLeaf(leaf, { focus: true });
		commands.executeCommandById('tasks:open');
		const button = () => [...document.querySelectorAll<HTMLElement>('.tasks-plank .jetty-chip')].find((b) => b.textContent?.includes('Open Tasker'));
		await until(() => !!button(), 2000);
		if (!button()?.matches('.mod-cta:first-child')) problems.push('Open Tasker is not the plank’s main button');
		button()?.click();
		await until(() => workspace.activeLeaf?.view.getViewType() === TYPE, 2000);
		if (count() !== 1 || workspace.activeLeaf?.view.getViewType() !== TYPE) problems.push('the plank’s button did not go to the tab');
		if (vault.getFiles().some((f) => f.path.startsWith('Tasks') && f.extension === 'base')) problems.push('a .base file was made');
		// Its tab goes before the note does, so no empty tab is left.
		leaf.detach();
		await sleep(80);
		await vault.delete(note);
		await tidy();
		return problems.length === 0 || problems.join('; ');
	});

	await check('Tasks tab: the list groups open tasks by when they are due; ticked, rescheduled and undone from the keyboard', async () => {
		const problems: string[] = [];
		await setUp();
		if (!row('Tab alpha')) await view(0);
		const groupOf = (name: string) => { let r: Element | null | undefined = row(name)?.closest('tr'); while (r && !r.classList.contains('database-group')) r = r.previousElementSibling; return r?.querySelector('.database-group-label')?.textContent; };
		if (groupOf('Tab alpha') !== 'Overdue' || groupOf('Tab beta') !== 'No date') problems.push(`groups: ${groupOf('Tab alpha')}, ${groupOf('Tab beta')}`);
		if (row('Tab recent') || row('Tab dropped')) problems.push('finished tasks are in the list');
		if (!row('Tab alpha')?.querySelector('[data-task=" "]')) problems.push('no box on the row');
		// Space ticks it: dated in its note, and gone from the list once the keyboard moves on; ⌘Z puts the very line back.
		const before = await line(1);
		row('Tab beta')?.querySelector<HTMLElement>('td')?.focus();
		await press(' ');
		if (!(await has(1, /^- \[x\] Tab beta ✅ \d{4}-\d{2}-\d{2}$/))) problems.push(`Space wrote ${await line(1)}`);
		if (!row('Tab beta')?.contains(at())) problems.push('ticked, it left the keyboard');
		await press('ArrowUp');
		await until(() => !row('Tab beta'), 2000);
		if (row('Tab beta')) problems.push('ticked and left, it stayed in the list');
		if (!at()?.closest('.database-table tr[data-row]')) problems.push(`the keyboard went to ${at()?.className || at()?.tagName}`);
		await press('z', { metaKey: true });
		if (!(await until(async () => (await line(1)) === before, 2500))) problems.push(`undo gave ${await line(1)}`);
		// Two changes at once to two tasks of one note: both written.
		await until(() => !!row('Tab beta'), 2000);
		row('Tab beta')?.querySelector<HTMLElement>('.database-box')?.click();
		row('Tab gamma')?.querySelector<HTMLElement>('.database-box')?.click();
		if (!(await has(1, /^- \[x\]/)) || !(await has(2, /^- \[-\] Tab gamma$/))) problems.push(`two at once: ${await line(1)} / ${await line(2)}`);
		// Priority from its menu.
		const cell = row('Tab alpha')?.querySelector<HTMLElement>('[data-col="note.Priority"]');
		cell?.focus();
		await press('Enter');
		const low = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'Low');
		if (!low) problems.push('no menu of priorities'); else low.click();
		if (!(await has(0, /🔽/))) problems.push(`priority: ${await line(0)}`);
		await tidy();
		return problems.length === 0 || problems.join('; ');
	});

	await check('Tasks tab: Space goes through every state from any cell or card, the keyboard staying on the task; Enter opens its note with the line picked out', async () => {
		const problems: string[] = [];
		await setUp();
		if (!row('Tab alpha')) await view(0);
		const cycle = [/^- \[x\] Tab beta ✅/, /^- \[\/\] Tab beta$/, /^- \[-\] Tab beta$/, /^- \[ \] Tab beta$/];
		for (const col of ['file.name', 'note.Due', 'note.Priority', 'note.Note']) {
			row('Tab beta')?.querySelector<HTMLElement>(`[data-col="${col}"]`)?.focus();
			for (const [i, want] of cycle.entries()) {
				await press(' ');
				if (!(await has(1, want))) problems.push(`${col}, press ${i + 1}: ${await line(1)}`);
				if (document.querySelector('.menu')) problems.push(`${col}: Space opened a menu`);
				if (at()?.closest<HTMLElement>('td')?.dataset.col !== col || !row('Tab beta')?.contains(at())) problems.push(`${col}, press ${i + 1}: the keyboard went to ${at()?.className || at()?.tagName}`);
			}
		}
		if (/^- \[ \] Tab gamma/.test(await line(2)) || !/^- \[ \] Tab alpha/.test(await line(0))) problems.push('another task changed');
		await view(1);
		card('Tab beta')?.focus();
		for (const [i, want] of cycle.entries()) {
			await press(' ');
			if (!(await has(1, want))) problems.push(`card, press ${i + 1}: ${await line(1)}`);
			if (!card('Tab beta') || at() !== card('Tab beta')) problems.push(`card, press ${i + 1}: the keyboard did not stay on it`);
		}
		await view(0);
		for (const col of ['file.name', 'note.Note']) {
			workspace.setActiveLeaf(workspace.getLeavesOfType(TYPE)[0]!, { focus: true });
			row('Tab gamma')?.querySelector<HTMLElement>(`[data-col="${col}"]`)?.focus();
			await press('Enter');
			const open = () => (workspace.activeLeaf?.view instanceof MarkdownView && workspace.activeLeaf.view.file?.path === PATH ? workspace.activeLeaf : null);
			const marked = () => [...open()?.view.containerEl.querySelectorAll('.is-marked-line') ?? []].map((e) => e.textContent ?? '');
			await until(() => marked().length > 0, 3000);
			const leaf = open();
			if (marked().length !== 1 || !marked()[0]!.includes('Tab gamma')) problems.push(`${col}: Enter picked out ${JSON.stringify(marked())}`);
			if (!leaf) continue;
			const { editor } = leaf.view as MarkdownView;
			if (editor.getCursor().line !== 2 || !leaf.view.containerEl.contains(at())) problems.push(`${col}: the cursor is on line ${editor.getCursor().line}, the keyboard on ${at()?.className}`);
			editor.setCursor({ line: 0, ch: 0 });
			if (marked().length) problems.push('the line stayed picked out once the cursor left it');
			leaf.detach();
			await sleep(80);
		}
		await tidy();
		return problems.length === 0 || problems.join('; ');
	});

	await check('Tasks tab: the board has a column for each state; a card dragged, or moved by ⌥→, changes its box; finished ones stay two weeks', async () => {
		const problems: string[] = [];
		await setUp();
		await view(1);
		const columns = [...root()!.querySelectorAll<HTMLElement>('[data-column]')].map((c) => c.dataset.column).join();
		if (columns !== 'To do,Under way,Done,Cancelled') problems.push(`columns: ${columns}`);
		if (columnOf('Tab gamma') !== 'Under way' || columnOf('Tab recent') !== 'Done') problems.push(`Tab gamma is in ${columnOf('Tab gamma')}, Tab recent in ${columnOf('Tab recent')}`);
		for (const n of ['Tab old', 'Tab undated', 'Tab dropped']) if (card(n)) problems.push(`${n} is shown`);
		if (!isCompact()) {
			const data = new DataTransfer();
			const drag = (el: Element | null | undefined, type: string) => el?.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
			const target = root()!.querySelector('[data-column="Under way"]');
			const dragged = card('Tab beta');
			drag(dragged, 'dragstart'); drag(target, 'dragover'); drag(target, 'drop'); drag(dragged, 'dragend');
			if (!(await has(1, /^- \[\/\] Tab beta$/))) problems.push(`dragged: ${await line(1)}`);
		}
		await until(() => !!card('Tab gamma'), 1000);
		card('Tab gamma')?.focus();
		await press('ArrowRight', { altKey: true });
		if (!(await has(2, /^- \[x\] Tab gamma ✅/))) problems.push(`⌥→: ${await line(2)}`);
		await until(() => columnOf('Tab gamma') === 'Done', 2000);
		if (at() !== card('Tab gamma')) problems.push('the keyboard did not go with the card');
		await press('z', { metaKey: true });
		if (!(await has(2, /^- \[\/\] Tab gamma$/))) problems.push(`undone: ${await line(2)}`);
		// Everything, with the filter cleared.
		root()!.querySelector<HTMLElement>('[data-focus-key="filter"]')?.click();
		await sleep(100);
		root()!.querySelector<HTMLElement>('.database-filter-remove')?.click();
		await until(() => !!card('Tab dropped'), 2000);
		if (columnOf('Tab dropped') !== 'Cancelled' || columnOf('Tab old') !== 'Done') problems.push('without the filter, not all are shown');
		// The layout is kept, though not as a file.
		const plugin = app.plugins.getPlugin('tasks') as unknown as { settings: { tabLayout: string }; saveSettings(): Promise<void>; redrawTabs(): void };
		if (!plugin.settings.tabLayout) problems.push('the changed filter was not saved');
		if (root()!.scrollWidth > root()!.clientWidth + 1) problems.push('wider than its pane');
		plugin.settings.tabLayout = '';
		await plugin.saveSettings();
		plugin.redrawTabs();
		await tidy();
		return problems.length === 0 || problems.join('; ');
	});

	await check('Tasks tab: a line changed meanwhile is left alone; locked notes stay out; with Database off it offers to turn it on', async () => {
		const problems: string[] = [];
		await setUp();
		if (!row('Tab alpha')) await view(0);
		// Changed in the note by something the index has not heard of yet.
		const plugin = app.plugins.getPlugin('tasks') as unknown as { index: { all(): { text: string; raw: string }[] } };
		const beta = plugin.index.all().find((t) => t.text === 'Tab beta');
		if (beta) beta.raw = '- [ ] Tab beta as it was';
		const was = await line(1);
		document.querySelectorAll('.notice').forEach((n) => n.remove());
		row('Tab beta')?.querySelector<HTMLElement>('.database-box')?.click();
		await until(() => notice().includes('changed in its note'), 2000);
		if (!notice().includes('changed in its note')) problems.push(`no word of the change: ${notice()}`);
		if ((await line(1)) !== was) problems.push(`it wrote ${await line(1)}`);
		const isLocked = app.isLocked;
		app.isLocked = (f) => f?.path === PATH || isLocked.call(app, f);
		try {
			app.trigger('lock-change');
			if (!(await until(() => !row('Tab alpha'), 3000))) problems.push('a locked note’s tasks are shown');
		} finally {
			app.isLocked = isLocked;
			app.trigger('lock-change');
		}
		if (!(await until(() => !!row('Tab alpha'), 3000))) problems.push('unlocked, its tasks did not come back');
		await app.plugins.disablePluginAndSave('database');
		const on = () => root()?.querySelector<HTMLElement>('.tasks-tab-off button');
		await until(() => !!on(), 2000);
		if (!on()) problems.push('no offer to turn Database on');
		if (root()?.querySelector('.database-table')) problems.push('the list is still there');
		on()?.click();
		if (!(await until(() => !!row('Tab alpha'), 4000))) problems.push('turned on, the list did not come back');
		if (!app.plugins.getPlugin('database')) await app.plugins.enablePluginAndSave('database');
		await tidy();
		return problems.length === 0 || problems.join('; ');
	});
}
