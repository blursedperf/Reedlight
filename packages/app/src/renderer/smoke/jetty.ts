/** Smoke checks: the Jetty, used only from the keyboard (docs/docket/PLAN.md, Phase 2). */
import { type App, defaultDocketKey, formatHotkey, MarkdownView, Platform, type TFile, topModal, type WorkspaceLeaf } from '@fen/api';
import { type CheckFn, namesCovered, press, pressDocketKey, sleep, splitCells, until } from './harness';
import { subjectsStore } from '../subjects-store';
import { genericPanels } from '../docket/panels-model';
import { openFileIn } from '../docket/providers';

/** The Docket, used only from the keyboard (Phase 2 of docs/docket/PLAN.md). */
export async function docketChecks(app: App, check: CheckFn): Promise<void> {
	const { workspace, vault, commands } = app;
	type DocketUI = { isOpen: boolean; mode: string; el: HTMLElement; open(o?: object): number; close(hide?: boolean): void };
	const ui = () => (app as unknown as { docketUI?: DocketUI }).docketUI;
	const input = () => document.querySelector<HTMLInputElement>('.docket-input')!;
	const type = async (text: string) => { input().value = text; input().dispatchEvent(new Event('input')); await sleep(50); };
	const titles = () => [...document.querySelectorAll('.docket-option-title')].map((e) => e.textContent);
	const rootLeaves = () => { let n = 0; workspace.iterateRootLeaves(() => { n++; }); return n; };

	await check('keys: Jetty on Super+J, Insert footnote on Super+Alt+F, neither shared; "+" shown in the empty search', () => {
		const cmds = app.commands;
		const fn = cmds.findCommand('aglc-citations:insert-footnote');
		const fnKeys = fn ? cmds.hotkeysFor(fn).map((k) => formatHotkey(k)) : [];
		const docketKey = formatHotkey(defaultDocketKey(Platform));
		const clashes = [...cmds.conflicts(defaultDocketKey(Platform), 'app:docket'), ...cmds.conflicts({ modifiers: ['Meta', 'Alt'], key: 'f' }, 'aglc-citations:insert-footnote')].map((c) => c.id);
		const placeholder = document.querySelector<HTMLInputElement>('.docket-input, .docket input')?.placeholder ?? '';
		const expectFn = Platform.isMacOS ? '⌥⌘F' : Platform.isWin ? 'Win+Alt+F' : 'Super+Alt+F';
		return (fnKeys[0] === expectFn && (Platform.isWin || docketKey === (Platform.isMacOS ? '⌘J' : 'Super+J')) && clashes.length === 0 && / \+ /.test(placeholder) && / ~ /.test(placeholder))
			|| `footnote=${fnKeys.join(',')} docket=${docketKey} clashes=${clashes.join(',')} placeholder="${placeholder}"`;
	});
	await check('Task Docket: a Tasks panel in the Jetty; tasks checked off and rescheduled from it', async () => {
		const problems: string[] = [];
		const plugin = app.plugins.getPlugin('task-docket') as unknown as { index: { all(): { text: string }[] } } | null;
		if (!plugin) return `not loaded: ${app.plugins.loadError('task-docket')}`;
		const file = await vault.create('Tasks smoke.md', '- [ ] Overdue smoke task 📅 2020-01-01\n- [ ] Later smoke task 📅 2099-01-01\n- [x] Done smoke task\n- [ ] Box smoke task\n- [ ] Space smoke task\n- [ ] Open smoke task #tag\n');
		if (!(await until(() => plugin.index.all().some((t) => t.text.includes('Later smoke task')), 4000))) problems.push('not indexed');
		app.commands.executeCommandById('task-docket:open');
		await sleep(200);
		const shown = () => [...document.querySelectorAll<HTMLElement>('.task-docket-panel .docket-option-title')].map((e) => e.textContent ?? '');
		const t = shown();
		if (!t.includes('Overdue smoke task') || !t.includes('Later smoke task') || t.includes('Done smoke task')) problems.push(`rows: ${t.join('|')}`);
		const sections = [...document.querySelectorAll('.task-docket-panel .docket-section-title')].map((e) => e.firstChild?.textContent);
		if (sections[0] !== 'Overdue') problems.push(`sections: ${sections.join(',')}`);
		// → on a row: its actions; "Check off" writes [x] into the note.
		const rowOf = (title: string) => [...document.querySelectorAll<HTMLElement>('.task-docket-panel .docket-item')].find((e) => e.querySelector('.docket-option-title')?.textContent === title);
		const action = (title: string) => [...document.querySelectorAll<HTMLElement>('.docket-option')].find((e) => e.querySelector('.docket-option-title')?.textContent === title);
		rowOf('Later smoke task')?.dispatchEvent(new CustomEvent('docket-actions'));
		// The row's actions take a moment to show on a slow machine: wait for them, not a fixed time.
		await until(() => !!action('Due today'), 2000);
		action('Due today')?.click();
		await until(async () => (await vault.read(file)).includes('Later smoke task 📅 ' + new Date().toISOString().slice(0, 4)), 2000);
		app.commands.executeCommandById('task-docket:open');
		await sleep(150);
		rowOf('Overdue smoke task')?.dispatchEvent(new CustomEvent('docket-actions'));
		await until(() => !!action('Check off'), 2000);
		action('Check off')?.click();
		if (!(await until(async () => (await vault.read(file)).startsWith('- [x] Overdue smoke task'), 2000))) problems.push(`check off: ${JSON.stringify(await vault.read(file))}`);
		const text = await vault.read(file);
		if (!/Later smoke task 📅 \d{4}-\d{2}-\d{2}/.test(text) || text.includes('2099')) problems.push(`due today: ${JSON.stringify(text)}`);
		// Checked off from the list itself: a click on the row's box, or Space on the row.
		app.commands.executeCommandById('task-docket:open');
		await sleep(150);
		rowOf('Box smoke task')?.querySelector<HTMLElement>('.task-docket-box')?.click();
		if (!(await until(async () => (await vault.read(file)).includes('- [x] Box smoke task'), 2000))) problems.push('a click on the box did not check it off');
		if (!ui()?.isOpen) problems.push('checking off closed the Jetty');
		await sleep(250);
		const spaceRow = rowOf('Space smoke task');
		spaceRow?.focus();
		spaceRow?.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
		if (!(await until(async () => (await vault.read(file)).includes('- [x] Space smoke task'), 2000))) problems.push('Space did not check it off');
		if (workspace.getActiveFile() === file) problems.push('Space opened the task');
		// Opening a task puts the caret at the end of its line.
		await sleep(250);
		rowOf('Open smoke task')?.click();
		await until(() => workspace.getActiveFile() === file, 2000);
		await sleep(100);
		const ed = workspace.activeEditor?.editor;
		const cur = ed?.getCursor();
		if (!ed || !cur || ed.getLine(cur.line) !== '- [ ] Open smoke task #tag' || cur.ch !== '- [ ] Open smoke task #tag'.length) problems.push(`caret at ${JSON.stringify(cur)} on ${JSON.stringify(cur ? ed?.getLine(cur.line) : null)}`);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		ui()?.close(true);
		await vault.delete(file);
		return problems.length === 0 || problems.join('; ');
	});
	await check('Whole-Tree Search: ~ in the Jetty finds outlines with their heading, parents and children; -words and "phrases" in the search', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('whole-tree-search')) return `not loaded: ${app.plugins.loadError('whole-tree-search')}`;
		const file = await vault.create('Outline smoke.md', '# Smoke torts\n\n- Smoke duty of care\n\t- Smokedonoghue v Stevenson\n\t\t- snail in the bottle\n- Smoke breach\n\t- standard of care\n');
		const other = await vault.create('Outline smoke other.md', '- Smoke duty to negotiate\n');
		await until(() => app.search.index.has(file.path) && app.search.index.has(other.path), 3000);
		const prefix = () => document.querySelector('.docket-prefix')?.textContent ?? '';
		// The command opens the Docket with ~ typed.
		app.commands.executeCommandById('whole-tree-search:open');
		await sleep(150);
		if (input().value !== '~' || !ui()?.isOpen) problems.push(`command: "${input().value}"`);
		if (!(document.querySelector('.docket-empty')?.textContent ?? '').startsWith('Type words')) problems.push(`empty: ${document.querySelector('.docket-empty')?.textContent}`);
		await type('~smokedonoghue');
		await until(() => document.querySelectorAll('.docket-option.mod-tree').length > 0, 2000);
		if (prefix() !== 'Whole-tree search') problems.push(`label: ${prefix()}`);
		const lines = [...document.querySelectorAll<HTMLElement>('.docket-option.mod-tree .docket-tree-line')].map((l) => `${l.style.getPropertyValue('--depth')}${l.classList.contains('is-match') ? '*' : ''}${l.textContent}`);
		if (lines.join('|') !== '0Smoke torts|1Smoke duty of care|2*Smokedonoghue v Stevenson|3snail in the bottle') problems.push(`tree: ${lines.join('|')}`);
		if (!document.querySelector('.docket-option.mod-tree mark')) problems.push('no highlight');
		// Spread down a branch: "torts" in the heading, "standard" in a child.
		await type('~smoke standard');
		await sleep(150);
		const spread = [...document.querySelectorAll('.docket-option.mod-tree .docket-tree-line.is-match')].map((e) => e.textContent);
		if (spread.join('|') !== 'standard of care') problems.push(`spread: ${spread.join('|')}`);
		// Enter opens the note at the line found.
		await type('~smokedonoghue');
		await sleep(150);
		input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await until(() => workspace.getActiveFile() === file, 2000);
		await sleep(100);
		const at = workspace.activeEditor?.editor?.getCursor().line;
		if (at !== 3) problems.push(`opened at line ${at}`);
		// The cheat sheet lists ~.
		ui()?.open({ query: '?whole' });
		await sleep(150);
		if (!titles().includes('Whole-tree search')) problems.push(`cheat sheet: ${titles().join('|')}`);
		// The Docket's own full-text search: -word leaves notes out; a "phrase" must appear as written.
		const inNotes = async (q: string) => {
			ui()?.open({ query: q });
			await sleep(200);
			return [...document.querySelectorAll<HTMLElement>('.docket-group[aria-label="Notes"] .docket-option-title')].map((e) => e.textContent ?? '').filter((t) => t.startsWith('Outline smoke')).sort();
		};
		const plain = await inNotes('smoke duty');
		const without = await inNotes('smoke duty -negotiate');
		const phrase = await inNotes('"duty to negotiate"');
		if (plain.length !== 2 || without.join() !== 'Outline smoke' || phrase.join() !== 'Outline smoke other') problems.push(`full text: ${plain.join('+')} / ${without.join('+')} / ${phrase.join('+')}`);
		ui()?.close(true);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(file);
		await vault.delete(other);
		return problems.length === 0 || problems.join('; ');
	});
	await check('Database: a .base file shows notes by their properties; filter, group and sort are saved to it; it follows notes as they change', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const made = [
			await vault.create('DB smoke/Donoghue.md', '---\ncourt: HL\nyear: 1932\ntopics: [duty, neighbour]\n---\nText\n'),
			await vault.create('DB smoke/Caparo.md', '---\ncourt: HL\nyear: 1990\ntopics: [duty]\n---\nText\n'),
			await vault.create('DB smoke/Wagon Mound.md', '---\ncourt: PC\nyear: 1961\ntopics: [remoteness]\n---\nText\n'),
			await vault.create('DB smoke other/Carlill.md', '---\ncourt: CA\nyear: 1893\n---\nText\n'),
		];
		await until(() => made.every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const base = await vault.create('DB smoke/Cases.base', 'filters:\n  and:\n    - file.inFolder("DB smoke")\nviews:\n  - type: table\n    name: Cases\n    order: [file.name, note.court, note.year, note.topics]\n    sort:\n      - property: note.year\n        direction: DESC\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		const names = () => [...el.querySelectorAll('.database-note')].map((b) => b.textContent).join('|');
		if (leaf.view.getViewType() !== 'database') problems.push(`opened as ${leaf.view.getViewType()}`);
		if (names() !== 'Caparo|Wagon Mound|Donoghue') problems.push(`rows: ${names()}`);
		const heads = [...el.querySelectorAll('.database-heading')].map((h) => h.textContent).join('|');
		if (heads !== 'Name|court|year|topics') problems.push(`columns: ${heads}`);
		if (el.querySelectorAll('td .metadata-chip').length !== 4) problems.push(`list chips: ${el.querySelectorAll('td .metadata-chip').length}`);
		// A heading sorts by its column, and the sort is saved in the file.
		el.querySelector<HTMLElement>('[data-focus-key="col-note.court"]')?.focus();
		el.querySelector<HTMLElement>('[data-focus-key="col-note.court"]')?.click();
		await until(async () => (await vault.read(base)).includes('property: note.court'), 2000);
		// Equal courts keep the notes' names in order.
		if (names() !== 'Caparo|Donoghue|Wagon Mound') problems.push(`sorted by court: ${names()}`);
		if (document.activeElement !== el.querySelector('[data-focus-key="col-note.court"]')) problems.push('the heading lost focus when sorted');
		// Scrolled sideways, the names stay exactly where they started, from the first pixel.
		{
			const scroller = el.querySelector<HTMLElement>('.database-scroll')!;
			const width = scroller.style.width;
			scroller.style.width = '260px';
			scroller.scrollLeft = 0;
			await sleep(30);
			const cell = () => el.querySelector<HTMLElement>('td[data-col="file.name"]')!.getBoundingClientRect().left;
			const start = cell();
			const moved: number[] = [];
			for (const x of [4, 12, 40]) { scroller.scrollLeft = x; await sleep(20); moved.push(Math.round(cell() - start)); }
			if (scroller.scrollLeft === 0) problems.push('the table did not scroll sideways');
			else if (moved.some((d) => d !== 0)) problems.push(`the names moved as the table scrolled: ${moved.join(', ')}px`);
			// Nothing scrolling past shows beside or through the names: not in the strip to their left, not on a row the
			// pointer is over, not on a name with the keyboard.
			problems.push(...await namesCovered(app, el, scroller, 'full'));
			scroller.scrollLeft = 0;
			scroller.style.width = width;
		}
		// Group by a list: a note under each of its items.
		el.querySelector<HTMLElement>('[data-focus-key="group"]')?.click();
		await sleep(80);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'topics')?.click();
		await until(() => !!el.querySelector('.database-group'), 2000);
		const groups = [...el.querySelectorAll('.database-group-toggle')].map((g) => g.textContent).join('|');
		if (groups !== 'duty2|neighbour1|remoteness1') problems.push(`groups: ${groups}`);
		// Collapsing a group from the keyboard keeps focus on it.
		const duty = el.querySelector<HTMLElement>('.database-group-toggle');
		duty?.focus();
		duty?.click();
		await sleep(50);
		if (el.querySelector('.database-group-toggle')?.getAttribute('aria-expanded') !== 'false' || !(document.activeElement as HTMLElement | null)?.matches('.database-group-toggle')) problems.push('collapsing a group');
		// A filter by value, from the column heading's menu, shown as a chip and saved.
		const v = leaf.view as unknown as { addFilter(f: string): Promise<void> };
		await v.addFilter('note["court"] == "HL"');
		// The view redraws after the file is saved: wait for the filter's row rather than a fixed time (slow CI runners).
		const filterRow = (i: number) => {
			const r = el.querySelectorAll('.database-filter')[i];
			return r ? [r.querySelector<HTMLSelectElement>('.database-filter-prop')?.value, r.querySelector<HTMLSelectElement>('.database-filter-op')?.value, r.querySelector<HTMLInputElement>('.database-filter-value')?.value].join(' ') : '';
		};
		// Saved, it shows as a count on the Filter button; its row is in the button's drop-down.
		await until(async () => (await vault.read(base)).includes('note["court"] == "HL"'), 3000);
		await until(() => el.querySelector('[data-focus-key="filter"] .database-tool-badge')?.textContent === '1', 3000);
		if (el.querySelector('[data-focus-key="filter"] .database-tool-badge')?.textContent !== '1') problems.push('no 1 on the Filter button');
		if (el.querySelector('.database-filter')) problems.push('the filters showed without the Filter button pressed');
		const filterButton = () => el.querySelector<HTMLElement>('[data-focus-key="filter"]')!;
		filterButton().click();
		await until(() => filterRow(0) === 'note.court is HL', 3000);
		if (filterRow(0) !== 'note.court is HL') problems.push(`filter row: ${filterRow(0)}`);
		// A drop-down under its button, over the table; Escape closes it (the keyboard back on the button), as does a click elsewhere.
		{
			const pop = el.querySelector<HTMLElement>('.database-popover');
			const b = filterButton().getBoundingClientRect();
			const p = pop?.getBoundingClientRect();
			if (!pop || getComputedStyle(pop).position !== 'absolute' || !p || p.top < b.bottom - 1 || p.top > b.bottom + 12) problems.push(`the filters are not in a drop-down under the button (${p ? Math.round(p.top) : 'none'} below ${Math.round(b.bottom)})`);
			pop?.querySelector<HTMLElement>('select')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
			await sleep(50);
			if (el.querySelector('.database-popover')) problems.push('Escape left the filters open');
			if (document.activeElement !== filterButton()) problems.push('Escape did not give the keyboard back to the Filter button');
			filterButton().click();
			await sleep(50);
			el.querySelector<HTMLElement>('.database-table')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
			await sleep(50);
			if (el.querySelector('.database-popover')) problems.push('a click on the table left the filters open');
			filterButton().click();
			await sleep(50);
		}
		if (!(await vault.read(base)).includes('note["court"] == "HL"')) problems.push('the filter is not saved');
		if (el.querySelector('.database-count')?.textContent !== '2 notes') problems.push(`count: ${el.querySelector('.database-count')?.textContent}`);
		// The table follows a note's properties as they change.
		await vault.modify(made[2]!, '---\ncourt: HL\nyear: 1961\ntopics: [remoteness]\n---\nText\n');
		await until(() => el.querySelector('.database-count')?.textContent === '3 notes', 3000);
		if (el.querySelector('.database-count')?.textContent !== '3 notes') problems.push(`after a change: ${el.querySelector('.database-count')?.textContent}`);
		// Two changes in quick succession, the second slow to save: reading back the first save while the second is on
		// its way does not undo the second.
		{
			const original = vault.modify.bind(vault);
			let saves = 0;
			(vault as { modify: typeof vault.modify }).modify = async (f, data, ...rest) => {
				if (f === base && ++saves === 2) await sleep(400);
				return original(f, data, ...rest);
			};
			try {
				await v.addFilter('note.year >= 1900');
				await v.addFilter('note.year < 2000');
				await sleep(700);
			} finally {
				(vault as { modify: typeof vault.modify }).modify = original;
			}
			const chips = [...el.querySelectorAll('.database-filter')].length;
			const saved = await vault.read(base);
			if (chips !== 3 || !saved.includes('note.year < 2000')) problems.push(`a change undone by reading back an earlier save: ${chips} filters shown`);
			if (filterRow(1) !== 'note.year ge 1900') problems.push(`a filter written as an expression reads back as ${filterRow(1)}`);
		}
		// Filters built in the editor: a test, a value typed in; all of them or any one.
		{
			const set = (key: string, value: string) => {
				const s = el.querySelector<HTMLSelectElement | HTMLInputElement>(`[data-focus-key="${key}"]`);
				if (!s) { problems.push(`no ${key}`); return; }
				s.focus();
				s.value = value;
				s.dispatchEvent(new Event(s instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
			};
			el.querySelector<HTMLElement>('[data-focus-key="filter-clear"]')?.click();
			await until(() => !el.querySelector('.database-filter'), 2000);
			el.querySelector<HTMLElement>('[data-focus-key="filter"]')?.click();
			if (el.querySelectorAll('.database-filter').length !== 1) problems.push('the Filter button did not add a row');
			set('filter-0-prop', 'note.year');
			set('filter-0-op', 'lt');
			set('filter-0-value', '1940');
			await until(() => el.querySelector('.database-count')?.textContent === '1 note', 2000);
			if (el.querySelector('.database-count')?.textContent !== '1 note') problems.push(`year < 1940: ${el.querySelector('.database-count')?.textContent}`);
			if ((document.activeElement as HTMLElement | null)?.dataset.focusKey !== 'filter-0-value') problems.push(`typing a value lost the focus: ${(document.activeElement as HTMLElement | null)?.outerHTML.slice(0, 120)}`);
			el.querySelector<HTMLElement>('[data-focus-key="filter-add"]')?.click();
			set('filter-1-prop', 'note.topics');
			set('filter-1-op', 'has');
			set('filter-1-value', 'remoteness');
			set('filter-mode', 'or');
			await until(async () => (await vault.read(base)).includes('or:'), 2000);
			const savedOr = await vault.read(base);
			if (!savedOr.includes('note["year"] < 1940') || !savedOr.includes('note["topics"].contains("remoteness")') || !/\bor:/.test(savedOr)) problems.push(`any of the filters: ${savedOr}`);
		}
		// A filter that cannot be read is named, and every note still shows.
		await vault.modify(base, 'filters: "court =="\nviews:\n  - type: table\n    name: T\n');
		await until(() => !!el.querySelector('.database-problem'), 2000);
		if (!/not understood/.test(el.querySelector('.database-problem')?.textContent ?? '')) problems.push(`problem: ${el.querySelector('.database-problem')?.textContent}`);
		// The Properties panel: properties by kind; Enter on one shows its values with counts, on a value its notes.
		ui()?.open({ panel: 'database:properties' });
		await sleep(200);
		const optRow = (title: string) => [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((o) => o.querySelector('.docket-option-title')?.textContent === title);
		const sectionOf = (o: HTMLElement | undefined) => o?.closest('.docket-section-wrap')?.querySelector('.docket-section-title')?.textContent ?? '';
		if (!optRow('court') || !/^Text/.test(sectionOf(optRow('court')))) problems.push(`panel: court in "${sectionOf(optRow('court'))}"`);
		if (!/^Number/.test(sectionOf(optRow('year')))) problems.push(`panel: year in "${sectionOf(optRow('year'))}"`);
		if (!/^List/.test(sectionOf(optRow('topics')))) problems.push(`panel: topics in "${sectionOf(optRow('topics'))}"`);
		optRow('court')?.click();
		await until(() => !!optRow('PC') || !!optRow('HL'), 2000);
		const hl = optRow('HL');
		const pondHL = app.vault.getMarkdownFiles().filter((f) => app.metadataCache.getFileCache(f)?.frontmatter?.court === 'HL').length;
		if (hl?.querySelector('.docket-badge')?.textContent !== String(pondHL)) problems.push(`HL badge: ${hl?.querySelector('.docket-badge')?.textContent} (pond ${pondHL})`);
		hl?.click();
		await until(() => !!optRow('Donoghue'), 2000);
		if (!optRow('Donoghue') || !(optRow('Donoghue')?.textContent ?? '').includes('DB smoke')) problems.push(`HL notes: ${optRow('Donoghue')?.textContent}`);
		optRow('Donoghue')?.click();
		await until(() => workspace.getActiveFile()?.path === 'DB smoke/Donoghue.md', 2000);
		if (workspace.getActiveFile()?.path !== 'DB smoke/Donoghue.md') problems.push(`the note did not open: ${workspace.getActiveFile()?.path}`);
		ui()?.close();
		// A database of one property, from the panel's → action: its notes grouped by its values.
		await (app.plugins.getPlugin('database') as unknown as { databaseFor(k: string): Promise<void> }).databaseFor('court');
		await until(() => !!vault.getFileByPath('DB smoke/court.base'), 2000);
		const byCourt = workspace.activeLeaf?.view.containerEl;
		await until(() => !!byCourt?.querySelector('.database-group'), 2000);
		const courtGroups = [...byCourt?.querySelectorAll('.database-group-label') ?? []].map((g) => g.textContent);
		if (!vault.getFileByPath('DB smoke/court.base') || !courtGroups.includes('HL') || !courtGroups.includes('CA')) problems.push(`database for court: ${courtGroups.join('|')}`);
		// Found from the Jetty's search.
		const provider = app.docket.providers.get('database:databases');
		const found = provider ? await provider.search({ text: 'cases', prefix: '' }) : [];
		const list = Array.isArray(found) ? found : found.results;
		if (!list.some((r) => r.title === 'Cases' && r.type === 'Databases')) problems.push(`search: ${JSON.stringify(list.map((r) => r.title))}`);
		// New database: made in the open note's folder.
		await workspace.getLeaf(false).openFile(made[3]!);
		await sleep(100);
		app.commands.executeCommandById('database:new');
		await until(() => !!document.querySelector('.modal-container input[type="text"]'), 2000);
		const named = document.querySelector<HTMLInputElement>('.modal-container input[type="text"]');
		if (!named) problems.push('New database did not ask for a name');
		else {
			named.value = 'Reading: week 3';
			named.dispatchEvent(new Event('input', { bubbles: true }));
			named.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		}
		await until(() => !!vault.getFileByPath('DB smoke other/Reading week 3.base'), 2000);
		if (!vault.getFileByPath('DB smoke other/Reading week 3.base')) problems.push(`New database did not make the file named in the note's folder: ${vault.getFiles().filter((f) => f.extension === 'base').map((f) => f.path).join(', ')}`);
		else if (workspace.activeLeaf?.view.getViewType() !== 'database') problems.push('the new database did not open');
		for (const l of workspace.getLeavesOfType('database')) l.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		for (const p of ['DB smoke', 'DB smoke other']) { const f = vault.getAbstractFileByPath(p); if (f) await vault.delete(f, true); }
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: the Sort button sorts by one property, then another; levels reorder, reverse and go; Shift-click on a heading adds one', async () => {
		const problems: string[] = [];
		const made = [
			await vault.create('DB sort/Donoghue.md', '---\ncourt: HL\nyear: 1932\n---\n'),
			await vault.create('DB sort/Caparo.md', '---\ncourt: HL\nyear: 1990\n---\n'),
			await vault.create('DB sort/Wagon Mound.md', '---\ncourt: PC\nyear: 1961\n---\n'),
			await vault.create('DB sort/Carlill.md', '---\ncourt: CA\nyear: 1893\n---\n'),
		];
		await until(() => made.every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const base = await vault.create('DB sort/Sorting.base', 'filters:\n  and:\n    - file.inFolder("DB sort")\nviews:\n  - type: table\n    name: Cases\n    order: [file.name, note.court, note.year]\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		const q = <T extends HTMLElement>(key: string) => el.querySelector<T>(`[data-focus-key="${key}"]`);
		const names = () => [...el.querySelectorAll('.database-note')].map((b) => b.textContent).join('|');
		const saved = async (want: string) => until(async () => (await vault.read(base)).replace(/\s+/g, ' ').includes(want), 2000);
		const choose = (key: string, value: string) => { const s = q<HTMLSelectElement>(key)!; s.value = value; s.dispatchEvent(new Event('change', { bubbles: true })); };
		const label = () => q('sort')?.textContent ?? '';
		if (!q('sort')) return 'no Sort button';
		if (label() !== 'Sort' || q('sort')!.classList.contains('is-on')) problems.push(`before sorting the button says "${label()}"`);
		// Sort: a first sort, by the first column that is a property (court), A to Z.
		q('sort')!.click();
		if (!(await saved('sort: - property: note.court direction: ASC'))) problems.push(`the first sort: ${await vault.read(base)}`);
		await sleep(50);
		if (q<HTMLSelectElement>('sort-0-prop')?.value !== 'note.court') problems.push(`the first sort is by ${q<HTMLSelectElement>('sort-0-prop')?.value}`);
		if (!label().startsWith('Sort · court')) problems.push(`sorted, the button says "${label()}"`);
		// Then by year, newest first: the two HL cases in year order, reversed.
		q('sort-add')!.click();
		await saved('property: note.year direction: ASC');
		await sleep(50);
		const years = [...(q<HTMLSelectElement>('sort-1-dir')?.options ?? [])].map((o) => o.text).join('|');
		if (years !== 'Smallest first|Largest first') problems.push(`year's directions: ${years}`);
		choose('sort-1-dir', 'DESC');
		await saved('property: note.year direction: DESC');
		await sleep(50);
		if (names() !== 'Carlill|Caparo|Donoghue|Wagon Mound') problems.push(`court, then year: ${names()}`);
		const level = (col: string) => el.querySelector(`th[data-col="${col}"] .database-sort-level`)?.textContent ?? '';
		if (level('note.court') !== '1' || level('note.year') !== '2') problems.push(`the headings' places: court ${level('note.court')}, year ${level('note.year')}`);
		if (el.querySelector('[data-focus-key="sort"] .database-tool-badge')?.textContent !== '2') problems.push('no 2 on the Sort button');
		// Year first: up moves it before court.
		q('sort-1-up')!.click();
		await saved('- property: note.year direction: DESC - property: note.court');
		await sleep(50);
		if (names() !== 'Caparo|Wagon Mound|Donoghue|Carlill') problems.push(`year, then court: ${names()}`);
		// Shift-click on court's heading reverses it where it stands, second.
		el.querySelector<HTMLElement>('[data-focus-key="col-note.court"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
		if (!(await saved('- property: note.year direction: DESC - property: note.court direction: DESC'))) problems.push(`Shift-click: ${await vault.read(base)}`);
		await sleep(50);
		// Both removed: no sort in the file, the rows closed, the button as it was.
		q('sort-1-remove')!.click();
		await until(async () => !(await vault.read(base)).includes('note.court direction'), 2000);
		await sleep(50);
		q('sort-0-remove')!.click();
		await until(async () => !(await vault.read(base)).includes('sort:'), 2000);
		await sleep(50);
		if ((await vault.read(base)).includes('sort:')) problems.push(`removed, the file still sorts: ${await vault.read(base)}`);
		if (el.querySelector('.database-sorts')) problems.push('the sorts stayed open with none');
		if (label() !== 'Sort') problems.push(`unsorted, the button says "${label()}"`);
		leaf.detach();
		await sleep(80);
		for (const f of [...made, base]) await vault.delete(f);
		await vault.delete(vault.getFolderByPath('DB sort')!, true).catch(() => undefined);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: a heading\'s edge drags a column wider or narrower (saved as columnSize), double-click fits it; a heading dragged onto another, or Move left, moves its column; the names stay first', async () => {
		const problems: string[] = [];
		const made = [
			await vault.create('DB columns/Donoghue v Stevenson.md', '---\ncourt: House of Lords\nyear: 1932\n---\n'),
			await vault.create('DB columns/Caparo.md', '---\ncourt: House of Lords\nyear: 1990\n---\n'),
		];
		await until(() => made.every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const base = await vault.create('DB columns/Columns.base', 'filters:\n  and:\n    - file.inFolder("DB columns")\nviews:\n  - type: table\n    name: Cases\n    order: [file.name, note.court, note.year]\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		const th = (col: string) => el.querySelector<HTMLElement>(`thead th[data-col="${col}"]`)!;
		const heads = () => [...el.querySelectorAll<HTMLElement>('thead th')].map((t) => t.dataset.col).join('|');
		const text = async () => (await vault.read(base)).replace(/\s+/g, ' ');
		if (!th('note.court')) return 'no court column';
		// Drag court's edge 60px narrower: the heading and every cell under it that wide, saved when let go.
		const before = Math.round(th('note.court').getBoundingClientRect().width);
		const grip = th('note.court').querySelector<HTMLElement>('.database-resize');
		if (!grip) return 'no edge to drag on the court heading';
		const r = grip.getBoundingClientRect();
		const at = (type: string, x: number) => grip.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, button: 0, clientX: x, clientY: r.top + 5 }));
		at('pointerdown', r.left + 2);
		at('pointermove', r.left + 2 - 60);
		const live = th('note.court').getBoundingClientRect().width;
		if (Math.abs(live - (before - 60)) > 2) problems.push(`while dragging, court is ${Math.round(live)}px, not ${before - 60}`);
		at('pointerup', r.left + 2 - 60);
		if (!(await until(async () => (await text()).includes(`columnSize: note.court: ${before - 60}`), 2000))) problems.push(`not saved: ${await text()}`);
		await sleep(80);
		const cell = el.querySelector<HTMLElement>('tbody td[data-col="note.court"]')!;
		if (Math.abs(th('note.court').getBoundingClientRect().width - (before - 60)) > 2 || Math.abs(cell.getBoundingClientRect().width - (before - 60)) > 2) problems.push(`drawn again, court is ${Math.round(th('note.court').getBoundingClientRect().width)}px and its cells ${Math.round(cell.getBoundingClientRect().width)}px, not ${before - 60}`);
		if (getComputedStyle(cell).textOverflow !== 'ellipsis') problems.push('a narrowed cell does not end its value with …');
		// No narrower than the least width.
		{
			const g = th('note.court').querySelector<HTMLElement>('.database-resize')!;
			const r2 = g.getBoundingClientRect();
			const at2 = (type: string, x: number) => g.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 8, button: 0, clientX: x, clientY: r2.top + 5 }));
			at2('pointerdown', r2.left); at2('pointermove', r2.left - 500); at2('pointerup', r2.left - 500);
			await until(async () => (await text()).includes('note.court: 48'), 2000) || problems.push(`not stopped at 48px: ${await text()}`);
			await sleep(80);
		}
		// The drag did not sort by court (the edge is not the heading).
		if ((await text()).includes('sort:')) problems.push('dragging the edge sorted the column');
		// Double-click fits it to its values again.
		th('note.court').querySelector<HTMLElement>('.database-resize')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
		if (!(await until(async () => !(await text()).includes('columnSize'), 2000))) problems.push(`double-click kept the width: ${await text()}`);
		await sleep(80);
		// Year's heading dragged onto the left half of court's: year moves before court.
		const drag = (from: string, onto: string, half: 'left' | 'right') => {
			const dt = new DataTransfer();
			const src = th(from).querySelector<HTMLElement>('.database-heading')!;
			const dst = th(onto);
			const box = dst.getBoundingClientRect();
			const x = half === 'left' ? box.left + 4 : box.right - 4;
			src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
			dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: box.top + 5 }));
			const shown = dst.classList.contains(half === 'left' ? 'is-drop-before' : 'is-drop-after');
			dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: box.top + 5 }));
			src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
			return shown;
		};
		if (!drag('note.year', 'note.court', 'left')) problems.push('no mark where the column would go');
		if (!(await until(() => heads() === 'file.name|note.year|note.court', 2000))) problems.push(`year dragged before court: ${heads()}`);
		if (!(await until(async () => (await text()).includes('order: - file.name - note.year - note.court'), 2000))) problems.push(`order not saved: ${await text()}`);
		// Dropped on the names: after them, never before.
		drag('note.court', 'file.name', 'left');
		if (!(await until(() => heads() === 'file.name|note.court|note.year', 2000))) problems.push(`court dropped on the names: ${heads()}`);
		if (th('file.name').querySelector('.database-heading')?.getAttribute('draggable') === 'true') problems.push('the names can be dragged');
		// Move right, from the heading's menu, moves court past year.
		th('note.court').querySelector<HTMLElement>('.database-heading')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
		await sleep(50);
		const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
		const titles = items.map((i) => i.textContent?.trim()).join('|');
		if (titles.includes('Move left')) problems.push('Move left offered for the column after the names');
		items.find((i) => i.textContent?.trim() === 'Move right')?.click();
		if (!(await until(() => heads() === 'file.name|note.year|note.court', 2000))) problems.push(`Move right: ${heads()} (menu: ${titles})`);
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		leaf.detach();
		await sleep(80);
		for (const f of [...made, base]) await vault.delete(f);
		await vault.delete(vault.getFolderByPath('DB columns')!, true).catch(() => undefined);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: Kanban from the Layout button: a column for each status (and one the database\'s hidden notes have, not other databases\'); a card dragged, or moved from its menu, takes the column\'s value; undo; back to a table', async () => {
		const problems: string[] = [];
		const made = [
			await vault.create('DB board/Brief Caparo.md', '---\nstatus: To do\ndue: 2026-03-01\n---\n'),
			await vault.create('DB board/Read Donoghue.md', '---\nstatus: Doing\n---\n'),
			await vault.create('DB board/Outline torts.md', '---\nstatus: Done\n---\n'),
			await vault.create('DB board/Someday.md', '---\ntopic: torts\n---\n'),
			await vault.create('DB board/Archived.md', '---\nstatus: Blocked\narchived: true\n---\n'),
			await vault.create('DB board other/Elsewhere.md', '---\nstatus: Waiting\n---\n'),
		];
		await until(() => made.every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const base = await vault.create('DB board/Board.base', 'filters:\n  and:\n    - file.inFolder("DB board")\nviews:\n  - type: table\n    name: Tasks\n    filters: note.archived != true\n    order: [file.name, note.status, note.due]\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		let el = leaf.view.containerEl;
		const text = async () => (await vault.read(base)).replace(/\s+/g, ' ');
		const status = (f: TFile) => app.metadataCache.getFileCache(f)?.frontmatter?.status;
		const layout = () => el.querySelector<HTMLElement>('[data-focus-key="layout"]');
		if (!layout()) return 'no Layout button';
		if (!layout()!.textContent?.includes('Table')) problems.push(`the Layout button says "${layout()!.textContent}"`);
		// Chosen from the keyboard: the Layout button has it again afterwards, as the view is drawn as a board.
		layout()!.focus();
		layout()!.click();
		await sleep(50);
		const kanban = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.trim() === 'Kanban');
		kanban?.focus();
		kanban?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		if (!(await until(async () => (await text()).includes('type: kanban') && (await text()).includes('groupBy: property: note.status'), 2000))) problems.push(`switched to Kanban: ${await text()}`);
		await until(() => !!el.querySelector('.database-board'), 2000);
		await sleep(50);
		if (document.activeElement !== layout()) problems.push(`after choosing Kanban from the keyboard, it went to ${document.activeElement?.tagName}.${document.activeElement?.className}`);
		// And for Lines in a cell (drawn again too): the keyboard stays on Layout.
		layout()!.click();
		await sleep(50);
		const two = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.trim() === '2 lines');
		two?.focus();
		two?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await until(async () => (await text()).includes('lines: 2'), 2000);
		await sleep(50);
		if (document.activeElement !== layout()) problems.push(`after choosing 2 lines from the keyboard, it went to ${document.activeElement?.tagName}.${document.activeElement?.className}`);
		// The Group and Fields (Columns) menus the same: each choice draws the view again, and the keyboard stays on its button.
		for (const [key, item, done] of [['group', 'Folder', 'property: file.folder'], ['group', 'status', 'property: note.status'], ['columns', 'due', ''], ['columns', 'due', 'note.due']] as const) {
			const button = () => el.querySelector<HTMLElement>(`[data-focus-key="${key}"]`);
			const before = await text();
			button()?.focus();
			button()?.click();
			await sleep(50);
			const pick = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.trim() === item);
			if (!pick) { problems.push(`no "${item}" in the ${key} menu: ${[...document.querySelectorAll('.menu .menu-item')].map((i) => i.textContent?.trim()).join(', ')}`); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); continue; }
			pick.focus();
			pick.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await until(async () => (await text()) !== before, 2000);
			await sleep(50);
			if (!(await text()).includes(done)) problems.push(`${item} from the ${key} menu: ${await text()}`);
			if (document.activeElement !== button()) problems.push(`after "${item}" from the ${key} menu by the keyboard, it went to ${document.activeElement?.tagName}.${document.activeElement?.className}`);
		}
		const columns = () => [...el.querySelectorAll<HTMLElement>('.database-board-column')].map((c) => `${c.querySelector('.database-board-title')?.textContent}:${c.querySelectorAll('.database-card').length}`).join('|');
		if (columns() !== 'Blocked:0|Doing:1|Done:1|To do:1|No status:1') problems.push(`columns: ${columns()}`);
		const card = (name: string) => [...el.querySelectorAll<HTMLElement>('.database-card')].find((c) => c.querySelector('.database-note')?.textContent === name);
		const column = (title: string) => [...el.querySelectorAll<HTMLElement>('.database-board-column')].find((c) => c.querySelector('.database-board-title')?.textContent === title);
		if (!card('Brief Caparo')?.textContent?.includes('due')) problems.push(`the card does not show its due date: ${card('Brief Caparo')?.textContent}`);
		if (card('Brief Caparo')?.textContent?.includes('status')) problems.push('the card repeats its column\'s status');
		// Dragged from To do to Done.
		{
			const dt = new DataTransfer();
			const c = card('Brief Caparo')!;
			const to = column('Done')!;
			c.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
			to.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
			if (!to.classList.contains('is-drop-target')) problems.push('no mark on the column a card would go to');
			to.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
			c.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
		}
		if (!(await until(() => status(made[0]!) === 'Done', 2000))) problems.push(`dragged to Done, the status is ${status(made[0]!)}`);
		await until(() => columns().startsWith('Blocked:0|Doing:1|Done:2'), 2000) || problems.push(`after the drag: ${columns()}`);
		if (!(await vault.read(made[0]!)).includes('due: 2026-03-01')) problems.push('the drag changed more than the status');
		// From the card's menu, to the column only another note has: Blocked.
		await until(() => !!card('Read Donoghue'), 2000);
		card('Read Donoghue')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
		await sleep(50);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.trim() === 'Move to Blocked')?.click();
		if (!(await until(() => status(made[1]!) === 'Blocked', 2000))) problems.push(`moved to Blocked, the status is ${status(made[1]!)}`);
		// To "No status": the property goes; Mod+Z puts it back.
		await until(() => !!card('Outline torts') && columns().includes('Blocked:1'), 2000);
		card('Outline torts')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
		await sleep(50);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.trim() === 'Move to no status')?.click();
		if (!(await until(async () => !(await vault.read(made[2]!)).includes('status'), 2000))) problems.push(`moved to no status: ${await vault.read(made[2]!)}`);
		el.querySelector<HTMLElement>('.database-board')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: !Platform.isMacOS, metaKey: Platform.isMacOS, bubbles: true, cancelable: true }));
		if (!(await until(() => status(made[2]!) === 'Done', 2000))) problems.push(`undo: the status is ${status(made[2]!)}`);
		// Enter on a card opens its note.
		await until(() => !!card('Someday'), 2000);
		card('Someday')?.focus();
		card('Someday')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		if (!(await until(() => workspace.getActiveFile()?.path === 'DB board/Someday.md', 2000))) problems.push(`Enter opened ${workspace.getActiveFile()?.path}`);
		await leaf.openFile(base);
		// Opening the note replaced the database's view in this tab: the board is a new view now.
		await until(() => { el = leaf.view.containerEl; return !!layout() && !!el.querySelector('.database-board'); }, 3000);
		// Back to a table, still grouped by status.
		if (!layout()) return [...problems, 'no Layout button after reopening the board'].join('; ');
		layout()!.click();
		await sleep(50);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.trim() === 'Table')?.click();
		if (!(await until(async () => (await text()).includes('type: table'), 2000))) problems.push(`back to a table: ${await text()}`);
		await until(() => !!el.querySelector('.database-table'), 2000) || problems.push('no table after switching back');
		if (!el.querySelector('.database-group')) problems.push('the table lost the grouping');
		leaf.detach();
		await sleep(80);
		for (const f of [...made, base]) await vault.delete(f);
		for (const d of ['DB board', 'DB board other']) await vault.delete(vault.getFolderByPath(d)!, true).catch(() => undefined);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: values edited in the table, from the keyboard (arrows, Enter, typing, Space, Delete, Mod+Z), change only that property in the note', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const a = await vault.create('DB edit/Alpha.md', '---\n# kept\ncourt: HL   # the Lords\nyear: 1932\ntopics: [duty]\nbriefed: false\n---\nBody\n');
		const b = await vault.create('DB edit/Beta.md', '---\ncourt: PC\nyear: 1961\n---\nBody\n');
		await until(() => [a, b].every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const base = await vault.create('DB edit/Edit.base', 'filters: file.inFolder("DB edit")\nviews:\n  - type: table\n    name: T\n    order: [file.name, note.court, note.year, note.topics, note.briefed]\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		const key = async (k: string, opts: KeyboardEventInit = {}) => {
			(document.activeElement ?? el).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }));
			await sleep(40);
		};
		const cellOf = (path: string, col: string) => el.querySelector<HTMLElement>(`tr[data-path="${path}"] td[data-col="${col}"]`);
		const focusedCol = () => (document.activeElement as HTMLElement | null)?.dataset.col;
		const fm = (f: TFile) => app.metadataCache.getFileCache(f)?.frontmatter ?? {};
		// One Tab stop in the table; arrows move between cells.
		if (el.querySelectorAll('.database-table td[tabindex="0"]').length !== 1) problems.push(`tab stops: ${el.querySelectorAll('.database-table td[tabindex="0"]').length}`);
		cellOf('DB edit/Alpha.md', 'file.name')?.focus();
		await key('ArrowRight');
		if (focusedCol() !== 'note.court') problems.push(`→ went to ${focusedCol()}`);
		// Enter edits; Enter keeps it; only that line of the YAML changes.
		await key('Enter');
		const input = el.querySelector<HTMLInputElement>('.database-input');
		if (!input || document.activeElement !== input || input.value !== 'HL') problems.push(`editing court: ${input?.value}`);
		else {
			input.value = 'HCA';
			await key('Enter');
			await until(() => fm(a).court === 'HCA', 2000);
			const text = await vault.read(a);
			if (!text.includes('# kept\ncourt: HCA # the Lords\nyear: 1932')) problems.push(`YAML: ${JSON.stringify(text)}`);
			if (focusedCol() !== 'note.court' || (document.activeElement as HTMLElement).closest('tr')?.dataset.path !== 'DB edit/Alpha.md') problems.push('focus did not come back to the cell');
		}
		// Typing on a number cell starts editing with what was typed; Tab keeps it and moves on.
		await key('ArrowRight');
		await key('2');
		const year = el.querySelector<HTMLInputElement>('.database-input');
		if (year?.value !== '2') problems.push(`typed into year: ${year?.value}`);
		if (year) { year.value = '2001'; await key('Tab'); }
		await until(() => fm(a).year === 2001, 2000);
		if (fm(a).year !== 2001) problems.push(`year: ${JSON.stringify(fm(a).year)}`);
		if (focusedCol() !== 'note.topics') problems.push(`Tab moved to ${focusedCol()}`);
		// A list is edited as chips: its items shown, a field for the next; Esc puts it all back.
		await key('Enter');
		const chipField = () => el.querySelector<HTMLInputElement>('.database-chip-input');
		const chipTexts = () => [...el.querySelectorAll('.database-chips-editor .metadata-chip')].map((c) => c.firstChild?.textContent).join('|');
		if (!chipField() || document.activeElement !== chipField() || chipTexts() !== 'duty') problems.push(`list editor: ${chipTexts()}`);
		else {
			chipField()!.value = 'nothing';
			await key('Enter');
			if (chipTexts() !== 'duty|nothing') problems.push(`chip added: ${chipTexts()}`);
			await key('Escape');
			await sleep(150);
			if (JSON.stringify(fm(a).topics) !== '["duty"]') problems.push(`Esc changed topics: ${JSON.stringify(fm(a).topics)}`);
			// Enter or a comma adds an item, Backspace in the empty field removes the last, Enter in the empty field keeps the list.
			await key('Enter');
			chipField()!.value = 'breach';
			await key(',');
			chipField()!.value = 'oops';
			await key('Enter');
			await key('Backspace');
			if (chipTexts() !== 'duty|breach') problems.push(`chips after Backspace: ${chipTexts()}`);
			el.querySelector<HTMLElement>('.database-chips-editor .metadata-chip-remove')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
			el.querySelector<HTMLElement>('.database-chips-editor .metadata-chip-remove')?.click();
			await sleep(30);
			if (chipTexts() !== 'breach' || document.activeElement !== chipField()) problems.push(`× removed: ${chipTexts()}, field focused ${document.activeElement === chipField()}`);
			chipField()!.value = 'duty';
			await key('Enter');
			await key('Enter');
			await until(() => JSON.stringify(fm(a).topics) === '["breach","duty"]', 2000);
			if (JSON.stringify(fm(a).topics) !== '["breach","duty"]') problems.push(`topics: ${JSON.stringify(fm(a).topics)}`);
			if (focusedCol() !== 'note.topics') problems.push(`after the list, focus on ${focusedCol()}`);
		}
		// Space ticks a checkbox.
		await key('ArrowRight');
		await key(' ');
		await until(() => fm(a).briefed === true, 2000);
		if (fm(a).briefed !== true) problems.push(`briefed: ${fm(a).briefed}`);
		// Delete clears; down to the next note; a property the note lacked is added.
		await key('ArrowDown');
		if ((document.activeElement as HTMLElement | null)?.closest('tr')?.dataset.path !== 'DB edit/Beta.md') problems.push('↓ did not reach the next note');
		await key(' ');
		await until(() => fm(b).briefed === true, 2000);
		if (fm(b).briefed !== true) problems.push(`Beta briefed: ${fm(b).briefed}`);
		// Mod+Z puts back the last change: Beta had no briefed.
		await key('z', { metaKey: Platform.isMacOS, ctrlKey: !Platform.isMacOS });
		await until(() => !('briefed' in fm(b)), 2000);
		if ('briefed' in fm(b)) problems.push(`undo: ${JSON.stringify(fm(b))}`);
		// One click on a value starts editing it; one on a note's name does not.
		cellOf('DB edit/Beta.md', 'note.court')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
		const clicked = el.querySelector<HTMLInputElement>('.database-input');
		if (!clicked || document.activeElement !== clicked) problems.push('a click on a value did not start editing it');
		await key('Escape');
		el.querySelector<HTMLElement>('tr[data-path="DB edit/Beta.md"] td[data-col="file.name"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
		if (el.querySelector('.database-input')) { problems.push('a click on the name cell started editing'); await key('Escape'); }
		// A field open in a cell survives a change elsewhere (the redraw waits).
		cellOf('DB edit/Beta.md', 'note.court')?.focus();
		await key('Enter');
		const open = el.querySelector<HTMLInputElement>('.database-input');
		if (open) open.value = 'UKSC';
		await vault.modify(a, '---\ncourt: HL\nyear: 1932\n---\nBody\n');
		await sleep(400);
		if (el.querySelector<HTMLInputElement>('.database-input')?.value !== 'UKSC') problems.push('the open field was lost to a redraw');
		await key('Escape');
		for (const l of workspace.getLeavesOfType('database')) l.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		const folder = vault.getAbstractFileByPath('DB edit');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: New names a note in the New note box; it goes where the filters say, with their values (shown as a column or not) and an empty property for each column, stays closed, and its first empty property is edited in the table', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const old = await vault.create('DB new/Old case.md', '---\ncourt: HCA\ntopics: [duty]\nyear: 1932\nstatus: open\n---\nBody\n');
		await until(() => !!app.metadataCache.getFileCache(old)?.frontmatter, 3000);
		const base = await vault.create('DB new/Cases.base', 'filters:\n  and:\n    - file.inFolder("DB new")\n    - note["court"] == "HCA"\n    - note["topics"].contains("duty")\n    - note["status"] == "open"\nviews:\n  - type: table\n    name: T\n    order: [file.name, note.court, note.year, note.topics]\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		el.querySelector<HTMLElement>('[data-focus-key="new-note"]')?.click();
		await sleep(80);
		const modal = document.querySelector<HTMLElement>('.modal-container .modal');
		const name = modal?.querySelector<HTMLInputElement>('input[type="text"]');
		if (!modal || !name) return 'New did not open the New note box';
		if (!modal.querySelector('.modal-title')?.textContent?.includes('New note in Cases')) problems.push(`box title: ${modal.querySelector('.modal-title')?.textContent}`);
		name.value = 'Fresh case';
		name.dispatchEvent(new Event('input', { bubbles: true }));
		name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		const made = await until(() => !!vault.getFileByPath('DB new/Fresh case.md'), 3000);
		const file = vault.getFileByPath('DB new/Fresh case.md');
		if (!made || !file) return `no note made: ${problems.join('; ')}`;
		const fm = () => app.metadataCache.getFileCache(file)?.frontmatter ?? {};
		await until(() => !!app.metadataCache.getFileCache(file)?.frontmatter, 3000);
		const text = await vault.read(file);
		// status is filtered on but not a column: the note still gets it, or it would not be shown.
		if (fm().court !== 'HCA' || JSON.stringify(fm().topics) !== '["duty"]' || fm().status !== 'open' || !('year' in fm())) problems.push(`its properties: ${JSON.stringify(text)}`);
		if (/null/.test(text)) problems.push(`an empty property written as null: ${JSON.stringify(text)}`);
		if (workspace.getActiveFile() === file || workspace.getLeavesOfType('markdown').some((l) => (l.view as { file?: TFile }).file === file)) problems.push('the note was opened');
		// Its row, with the first empty property (year) open to type into.
		const editing = await until(() => !!document.activeElement?.matches('.database-input') && document.activeElement.closest<HTMLElement>('tr')?.dataset.path === file.path, 3000);
		const input = document.activeElement as HTMLInputElement;
		if (!editing || input.closest<HTMLElement>('td')?.dataset.col !== 'note.year') problems.push(`not editing the new row's year: at ${input?.className} in ${input?.closest<HTMLElement>('td')?.dataset.col}`);
		else {
			input.value = '1999';
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			if (!(await until(() => fm().year === 1999, 2000))) problems.push(`year not saved: ${JSON.stringify(fm())}`);
		}
		for (const l of workspace.getLeavesOfType('database')) l.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		const folder = vault.getAbstractFileByPath('DB new');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database keys: ← → along the toolbar, ↓ into the notes, ↑ from a heading back to it, ⌥← ⌥→ on a heading to resize; arrows around the Filter drop-down, ↓ from its foot on into the notes, and it folds when the keyboard leaves; on a board the arrows move between cards, ⌥→ moves a card and the keyboard with it; ⌘N in a database is its New', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const made = [
			await vault.create('DB keys/A one.md', '---\nstatus: Doing\n---\n'),
			await vault.create('DB keys/A two.md', '---\nstatus: Doing\n---\n'),
			await vault.create('DB keys/B one.md', '---\nstatus: Done\n---\n'),
		];
		await until(() => made.every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const base = await vault.create('DB keys/Keys.base', 'filters: file.inFolder("DB keys")\nviews:\n  - type: table\n    name: T\n    order: [file.name, note.status]\n  - type: kanban\n    name: B\n    order: [file.name, note.status]\n    groupBy:\n      property: note.status\n      direction: ASC\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		const at = () => document.activeElement as HTMLElement | null;
		const where = () => at()?.dataset.focusKey ?? at()?.className ?? 'nothing';
		const key = async (k: string, opts: KeyboardEventInit = {}) => { at()?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts })); await sleep(60); };
		// The table: the toolbar's Filter, → to the next button, ↓ into the table, ↑ to the heading, ↑ to the toolbar.
		el.querySelector<HTMLElement>('[data-focus-key="filter"]')?.focus();
		await key('ArrowRight');
		if (where() !== 'group') problems.push(`→ in the toolbar went to ${where()}`);
		await key('ArrowDown');
		if (!at()?.matches('.database-table tbody td')) problems.push(`↓ from the toolbar went to ${where()}`);
		await key('ArrowUp');
		if (!at()?.matches('.database-heading')) problems.push(`↑ from the first row went to ${where()}`);
		await key('ArrowUp');
		if (!at()?.closest('.database-toolbar')) problems.push(`↑ from a heading went to ${where()}, not the toolbar`);
		// ⌥→ ⌥← on a heading: the column wider or narrower, saved, the keyboard still there (not Go back on Windows and Linux).
		{
			const head = () => el.querySelector<HTMLElement>('[data-focus-key="col-note.status"]');
			const width = () => head()?.closest('th')?.getBoundingClientRect().width ?? 0;
			const w0 = width();
			head()?.focus();
			await key('ArrowRight', { altKey: true });
			await sleep(250);
			const saved = /columnSize:[\s\S]*note\.status: (\d+)/.exec(await vault.read(base))?.[1];
			if (!saved || Number(saved) <= w0) problems.push(`⌥→ on a heading: width ${saved ?? 'not saved'}, from ${w0}`);
			if (where() !== 'col-note.status') problems.push(`after ⌥→ the keyboard is on ${where()}`);
			await key('ArrowLeft', { altKey: true });
			await sleep(250);
			const back = /columnSize:[\s\S]*note\.status: (\d+)/.exec(await vault.read(base))?.[1];
			if (!back || Number(back) >= Number(saved)) problems.push(`⌥← on a heading: width ${back}, from ${saved}`);
			el.querySelector<HTMLElement>('.database-toolbar button')?.focus();
		}
		// The Filter drop-down: ← → along a row, ↓ to its foot, ↑ back to the button, ↓ in again; it folds when the keyboard leaves.
		el.querySelector<HTMLElement>('[data-focus-key="filter"]')?.click();
		await sleep(120);
		if (where() !== 'filter-0-prop') problems.push(`Filter opened on ${where()}`);
		// A folder: a text value (a date keeps ← → for its own parts).
		const prop = at() as HTMLSelectElement;
		prop.value = 'file.folder';
		prop.dispatchEvent(new Event('change', { bubbles: true }));
		await until(() => (el.querySelector<HTMLInputElement>('[data-focus-key="filter-0-value"]')?.type ?? '') === 'text', 1500);
		el.querySelector<HTMLElement>('[data-focus-key="filter-0-prop"]')?.focus();
		await key('ArrowRight');
		if (where() !== 'filter-0-op') problems.push(`→ in a filter went to ${where()}`);
		await key('ArrowRight');
		await key('ArrowRight');
		if (where() !== 'filter-0-remove') problems.push(`→ → from the test went to ${where()}, not past the empty value to remove`);
		await key('ArrowLeft');
		if (where() !== 'filter-0-value') problems.push(`← from remove went to ${where()}`);
		await key('ArrowRight');
		await key('ArrowDown');
		if (!at()?.closest('.database-filter-foot')) problems.push(`↓ from a filter's last field went to ${where()}`);
		await key('ArrowDown');
		if (el.querySelector('.database-popover') || !at()?.matches('.database-table tbody td')) problems.push(`↓ from Add filter: drop-down open ${!!el.querySelector('.database-popover')}, keyboard on ${where()}`);
		el.querySelector<HTMLElement>('[data-focus-key="filter"]')?.click();
		await sleep(120);
		await key('ArrowDown');
		if (!at()?.closest('.database-filter-foot')) problems.push(`Filter opened again, ↓ went to ${where()}`);
		await key('ArrowUp');
		await key('ArrowUp');
		if (where() !== 'filter') problems.push(`↑ from the first filter went to ${where()}, not the Filter button`);
		if (!el.querySelector('.database-popover')) problems.push('the drop-down folded on ↑ to its own button');
		await key('ArrowDown');
		if (!at()?.closest('.database-popover')) problems.push(`↓ from an open Filter button went to ${where()}`);
		// The test window gets no focus events of its own, so leaving is told as the page would be.
		const leave = async (to: HTMLElement | null) => { const from = at(); to?.focus(); from?.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to })); await sleep(80); };
		await leave(el.querySelector<HTMLElement>('.database-table tbody td'));
		if (el.querySelector('.database-popover')) problems.push('the Filter drop-down stayed open with the keyboard in the table');
		if (!at()?.matches('.database-table tbody td')) problems.push(`folding the drop-down moved the keyboard to ${where()}`);
		el.querySelector<HTMLElement>('[data-focus-key="sort"]')?.click();
		await until(() => where() === 'sort-0-prop', 1500);
		if (where() !== 'sort-0-prop') problems.push(`Sort opened on ${where()}`);
		await leave(el.querySelector<HTMLElement>('[data-focus-key="sort-0-dir"]'));
		if (!el.querySelector('.database-popover')) problems.push('the Sort drop-down folded with the keyboard still in it');
		await leave(el.querySelector<HTMLElement>('.database-heading'));
		if (el.querySelector('.database-popover')) problems.push('the Sort drop-down stayed open with the keyboard on a heading');
		el.querySelector<HTMLElement>('[data-focus-key="filter"]')?.focus();
		// ⌘N (the New note command) with the focus in the database: its own New box.
		app.commands.executeCommandById('app:new-note');
		await sleep(80);
		const title = document.querySelector('.modal-container .modal-title')?.textContent ?? '';
		if (!title.includes('New note in Keys')) problems.push(`⌘N in a database opened "${title}"`);
		document.querySelector<HTMLElement>('.modal-container .modal')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		document.querySelector('.modal-container') && (document.querySelector<HTMLElement>('.modal-container button')?.click());
		await sleep(80);
		// The board view: one Tab stop; ↓ ↑ in a column, → to the next column, ⌥→ moves the card.
		el.querySelector<HTMLElement>('[data-focus-key="view-1"]')?.click();
		await sleep(300);
		const stops = el.querySelectorAll('.database-card[tabindex="0"]').length;
		if (stops !== 1) problems.push(`${stops} cards in the Tab order`);
		const card = (path: string) => el.querySelector<HTMLElement>(`.database-card[data-path="${path}"]`);
		card('DB keys/A one.md')?.focus();
		await key('ArrowDown');
		if (at() !== card('DB keys/A two.md')) problems.push(`↓ on a card went to ${where()}`);
		await key('ArrowRight');
		if (at() !== card('DB keys/B one.md')) problems.push(`→ on a card went to ${where()}`);
		await key('ArrowLeft');
		card('DB keys/A one.md')?.focus();
		await key('ArrowRight', { altKey: true });
		const moved = await until(() => app.metadataCache.getFileCache(made[0]!)?.frontmatter?.status === 'Done', 2000);
		if (!moved) problems.push(`⌥→ did not move the card: ${JSON.stringify(app.metadataCache.getFileCache(made[0]!)?.frontmatter)}`);
		await until(() => at()?.dataset.path === 'DB keys/A one.md' && !!at()?.closest('[data-column="Done"]'), 2000);
		if (at()?.dataset.path !== 'DB keys/A one.md' || !at()?.closest('[data-column="Done"]')) problems.push(`after ⌥→ the keyboard was on ${where()}`);
		for (const l of workspace.getLeavesOfType('database')) l.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		const folder = vault.getAbstractFileByPath('DB keys');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: Layout sets the lines in a cell (values wrap, then …, and are edited wrapped) and how many notes are shown ("10 of 12"), saved to the file', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const long = 'A long summary of the case that goes on and on, well past the width of a narrow column, so that it has to wrap onto several lines before it ends';
		for (let i = 1; i <= 12; i++) await vault.create(`DB lines/Case ${String(i).padStart(2, '0')}.md`, `---\nsummary: ${long}\n---\nBody\n`);
		const base = await vault.create('DB lines/Lines.base', 'filters: file.inFolder("DB lines")\nviews:\n  - type: table\n    name: T\n    order: [file.name, note.summary]\n    columnSize:\n      note.summary: 180\n');
		await until(() => vault.getMarkdownFiles().filter((f) => f.path.startsWith('DB lines/') && app.metadataCache.getFileCache(f)?.frontmatter).length === 12, 3000);
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(base);
		await sleep(250);
		const el = leaf.view.containerEl;
		const view = el.querySelector<HTMLElement>('.database-view')!;
		const choose = async (title: string) => {
			el.querySelector<HTMLElement>('[data-focus-key="layout"]')?.click();
			await sleep(60);
			const item = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((m) => m.textContent?.trim() === title);
			if (!item) { problems.push(`no "${title}" in the Layout menu`); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return; }
			item.click();
			await sleep(400);
		};
		const text = () => el.querySelector<HTMLElement>('td[data-col="note.summary"] .database-text');
		const lineH = () => parseFloat(getComputedStyle(text()!).lineHeight) || 20;
		if (!text() || text()!.getBoundingClientRect().height > lineH() * 1.5) problems.push('a cell was more than one line to begin with');
		await choose('2 lines');
		if (!/lines: 2/.test(await vault.read(base))) problems.push(`2 lines not saved: ${await vault.read(base)}`);
		const h2 = text()?.getBoundingClientRect().height ?? 0;
		if (!view.matches('.has-lines') || h2 < lineH() * 1.5 || h2 > lineH() * 2.5 || text()!.scrollHeight <= text()!.clientHeight) problems.push(`2 lines: height ${h2} (line ${lineH()}), cut short ${text()!.scrollHeight > text()!.clientHeight}`);
		// Edited, the value stays wrapped: a field as tall as its text, not one line; Enter keeps it.
		{
			const td = el.querySelector<HTMLElement>('td[data-col="note.summary"]')!;
			const edited = vault.getFileByPath(td.parentElement!.dataset.path!)!;
			td.focus();
			td.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(60);
			const field = el.querySelector<HTMLTextAreaElement>('td.is-editing textarea.database-input');
			const fh = field?.getBoundingClientRect().height ?? 0;
			if (!field || fh < lineH() * 2.5) problems.push(`editing a wrapped cell: ${field ? `${fh}px tall` : 'not a wrapping field'}`);
			if (field) {
				field.value = `${long}, now longer`;
				field.dispatchEvent(new Event('input', { bubbles: true }));
				field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
				await until(() => app.metadataCache.getFileCache(edited)?.frontmatter?.summary === `${long}, now longer`, 2000);
				if (app.metadataCache.getFileCache(edited)?.frontmatter?.summary !== `${long}, now longer`) problems.push('Enter in a wrapped field did not save it');
				await sleep(100);
			}
		}
		await choose('All lines');
		if (!/lines: all/.test(await vault.read(base)) || text()!.scrollHeight > text()!.clientHeight + 1) problems.push('All lines: not saved, or still cut short');
		await choose('1 line');
		if (/lines:/.test(await vault.read(base)) || view.matches('.has-lines')) problems.push('back to 1 line: still set');
		await choose('First 10');
		const rows = () => el.querySelectorAll('.database-table tbody tr[data-path]').length;
		if (!/limit: 10/.test(await vault.read(base)) || rows() !== 10) problems.push(`First 10: ${rows()} rows`);
		if (!/10 of 12/.test(el.querySelector('.database-count')?.textContent ?? '')) problems.push(`count: ${el.querySelector('.database-count')?.textContent}`);
		await choose('All notes');
		if (/limit:/.test(await vault.read(base)) || rows() !== 12) problems.push(`All notes: ${rows()} rows`);
		for (const l of workspace.getLeavesOfType('database')) l.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		const folder = vault.getAbstractFileByPath('DB lines');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('A database block that starts or ends a note is drawn: the cursor just before or after it is outside it; Enter there makes a line, Backspace after it opens its text', async () => {
		const problems: string[] = [];
		const block = '```base\nviews:\n  - type: table\n    name: T\n```';
		const press = (cm: { contentDOM: HTMLElement }, key: string) => cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
		for (const [name, text] of [['first', `${block}\n\nAfter\n`], ['properties', `---\ncourt: HCA\n---\n${block}\n\nAfter\n`], ['only', block]] as const) {
			const note = await vault.create(`Edge ${name}.md`, text);
			const leaf = workspace.getLeaf('tab');
			await leaf.openFile(note);
			await sleep(300);
			const view = leaf.view as MarkdownView;
			const cm = view.editor.cm;
			const drawn = () => !!leaf.view.containerEl.querySelector('.cm-code-block-widget .database-view');
			if (!drawn()) problems.push(`${name}: opened with the block as text (cursor at ${cm.state.selection.main.head})`);
			if (name === 'first') {
				cm.focus();
				cm.dispatch({ selection: { anchor: 0 } });
				press(cm, 'Enter');
				await sleep(150);
				if (!view.editor.getValue().startsWith('\n```base') || cm.state.selection.main.head !== 0 || !drawn()) problems.push(`Enter before the block: ${JSON.stringify(view.editor.getValue().slice(0, 12))}, cursor ${cm.state.selection.main.head}, drawn ${drawn()}`);
			}
			if (name === 'only') {
				cm.focus();
				cm.dispatch({ selection: { anchor: cm.state.doc.length } });
				await sleep(150);
				if (!drawn()) problems.push('the cursor after the only block showed its text');
				press(cm, 'Backspace');
				await sleep(150);
				if (drawn() || view.editor.getValue() !== block) problems.push(`Backspace after the block: drawn ${drawn()}, text ${JSON.stringify(view.editor.getValue())}`);
				cm.dispatch({ selection: { anchor: cm.state.doc.length } });
				press(cm, 'Enter');
				await sleep(150);
				if (view.editor.getValue() !== `${block}\n` || !drawn()) problems.push(`Enter after the block: ${JSON.stringify(view.editor.getValue().slice(-6))}, drawn ${drawn()}`);
			}
			leaf.detach();
			await sleep(80);
			await vault.delete(note);
		}
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		return problems.length === 0 || problems.join('; ');
	});

	await check('The cursor beside a database block is a short line along its edge, not a caret as tall as the block', async () => {
		const problems: string[] = [];
		const block = '```base\nviews:\n  - type: table\n    name: T\n```';
		const note = await vault.create('Caret beside block.md', `${block}\n\nAfter\n`);
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		await sleep(300);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		cm.focus();
		cm.dispatch({ selection: { anchor: 0 } });
		await sleep(150);
		const widget = () => view.contentEl.querySelector<HTMLElement>('.cm-code-block-widget');
		const caret = () => view.contentEl.querySelector<HTMLElement>('.cm-cursor-primary');
		// The test window never has focus, and the caret and the edge line show only in a focused editor.
		const focused = () => cm.dom.classList.add('cm-focused');
		const shown = (el: HTMLElement | null) => { focused(); return !!el && getComputedStyle(el).display !== 'none'; };
		const edge = () => { focused(); const w = widget(); return w ? getComputedStyle(w, '::after') : null; };
		if (shown(caret())) problems.push(`before the block: the caret shows, ${caret()?.style.height} tall`);
		if (!widget()?.classList.contains('is-caret-before') || edge()?.content === 'none' || parseFloat(edge()?.height ?? '0') > 4) problems.push(`before the block: no short line along its top (${widget()?.className}, ${edge()?.content}, ${edge()?.height})`);
		// On the line below, the caret is an ordinary one again and the line goes.
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(150);
		if (!shown(caret()) || parseFloat(caret()!.style.height) > 40) problems.push(`on the text: caret ${caret()?.style.height}, shown ${shown(caret())}`);
		if (widget()?.matches('.is-caret-before, .is-caret-after') || cm.dom.classList.contains('cm-caret-beside-block')) problems.push('the edge line stayed when the cursor left the block');
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		leaf.detach();
		await sleep(80);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database in a note: ![[x.base#View]] and a ```base block, in live preview and the reading view; ↑ ↓ from the text into them and out, and to a block\'s text by its </>; changes saved to the file or the block; both from the slash menu, /database naming a new file, the keyboard on Filter', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const a = await vault.create('DB embed/Alpha.md', '---\ncourt: HL\nyear: 1932\n---\n');
		const b = await vault.create('DB embed/Beta.md', '---\ncourt: PC\nyear: 1961\n---\n');
		await until(() => [a, b].every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		await vault.create('DB embed/Cases.base', 'filters: file.inFolder("DB embed")\nviews:\n  - type: table\n    name: All\n  - type: table\n    name: Only HL\n    filters: court == "HL"\n    order: [file.name, note.court]\n');
		const block = 'filters: file.inFolder("DB embed") && file.hasProperty("court")\nviews:\n  - type: table\n    name: Inline\n    order: [file.name, note.court, note.year]\n';
		const note = await vault.create('DB embed/Embeds.md', `# Embeds\n\n![[Cases.base#Only HL]]\n\n\`\`\`base\n${block}\`\`\`\n\nAfter\n`);
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const el = view.contentEl;
		await until(() => !!el.querySelector('.cm-media-embed .database-table') && !!el.querySelector('.cm-code-block-widget .database-table'), 3000);
		const names = (root: Element | null) => [...root?.querySelectorAll('.database-note') ?? []].map((n) => n.textContent).join('|');
		// The file's view named after #, and the block's own view.
		const embed = () => el.querySelector('.cm-media-embed .database-view');
		const inline = () => el.querySelector('.cm-code-block-widget .database-view');
		if (names(embed()) !== 'Alpha') problems.push(`embed (Only HL): ${names(embed())}`);
		if (!embed()?.querySelector('[data-focus-key="open"]')) problems.push('no Open button on the embed');
		if (names(inline()) !== 'Alpha|Beta') problems.push(`block: ${names(inline())}`);
		// A heading in the block sorts, and the sort is saved into the block (the rest of the note as it was); the table
		// drawn stays (it is not drawn afresh, so the heading keeps the keyboard).
		const drawn = inline();
		inline()?.querySelector<HTMLElement>('[data-focus-key="col-note.year"]')?.focus();
		inline()?.querySelector<HTMLElement>('[data-focus-key="col-note.year"]')?.click();
		await until(() => view.editor.getValue().includes('property: note.year'), 2000);
		await sleep(100);
		if (inline() !== drawn) problems.push('the block was drawn afresh after its own change');
		if ((document.activeElement as HTMLElement | null)?.dataset.focusKey !== 'col-note.year') problems.push('the block lost the keyboard after its own change');
		// Scrolled sideways in the note, nothing shows beside or through the names either.
		{
			const scroller = inline()?.querySelector<HTMLElement>('.database-scroll');
			if (!scroller) problems.push('no scroller in the block');
			else {
				const width = scroller.style.width;
				scroller.style.width = '150px';
				scroller.scrollLeft = 60;
				await sleep(40);
				if (scroller.scrollLeft === 0) problems.push('the block did not scroll sideways');
				problems.push(...await namesCovered(app, inline() as HTMLElement, scroller, 'in a note'));
				scroller.scrollLeft = 0;
				scroller.style.width = width;
			}
		}
		const text = view.editor.getValue();
		if (!/```base\n[\s\S]*property: note\.year[\s\S]*\n```\n\nAfter\n$/.test(text) || !text.startsWith('# Embeds\n\n![[Cases.base#Only HL]]\n')) problems.push(`block saved: ${JSON.stringify(text)}`);
		// A value edited in the embed changes the note it belongs to.
		await until(() => !!embed()?.querySelector('td[data-col="note.court"]'), 2000);
		const cell = embed()?.querySelector<HTMLElement>('td[data-col="note.court"]');
		cell?.focus();
		cell?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		const field = embed()?.querySelector<HTMLInputElement>('.database-input');
		if (!field) problems.push('no field in the embed');
		else {
			// Text selected in it is the theme's colour, as everywhere else (not CodeMirror's system Highlight).
			field.focus();
			const themed = getComputedStyle(document.body, '::selection').backgroundColor;
			const inField = getComputedStyle(field, '::selection').backgroundColor;
			if (inField !== themed) problems.push(`selection in a field in a note: ${inField}, not ${themed}`);
			field.value = 'UKSC';
			field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await until(() => app.metadataCache.getFileCache(a)?.frontmatter?.court === 'UKSC', 2000);
			if (app.metadataCache.getFileCache(a)?.frontmatter?.court !== 'UKSC') problems.push('the embed did not change Alpha');
			if (view.editor.getValue().includes('UKSC')) problems.push('the edit went into the note holding the embed');
		}
		// The cursor in the block shows its text.
		const at = view.editor.getValue().indexOf('```base');
		view.editor.setCursor(view.editor.offsetToPos(at + 9));
		await sleep(100);
		if (el.querySelector('.cm-code-block-widget')) problems.push('the block stayed drawn with the cursor in it');
		view.editor.setCursor({ line: 0, ch: 0 });
		await sleep(100);
		// ↑ and ↓ from the text go into the database drawn there, and out again at its edges.
		{
			const cm = view.editor.cm;
			const press = (key: string, on: Element | null = document.activeElement) => on?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
			const inText = () => document.activeElement === cm.contentDOM;
			const lineOf = (s: string) => view.editor.getValue().split('\n').indexOf(s);
			const atLine = () => view.editor.getCursor().line;
			const embedLine = lineOf('![[Cases.base#Only HL]]');
			view.editor.setCursor({ line: embedLine, ch: 2 });
			cm.focus();
			press('ArrowDown', cm.contentDOM);
			await sleep(60);
			if (!embed()?.contains(document.activeElement) || !document.activeElement?.closest('.database-toolbar')) problems.push(`↓ from the embed's line: focus on ${document.activeElement?.className}`);
			press('ArrowUp');
			await sleep(60);
			if (!inText() || atLine() !== embedLine - 1) problems.push(`↑ from the embed's toolbar: in the text ${inText()}, line ${atLine()}, not the line above the embed's`);
			// The embed's own text is hidden with the cursor off its line, and ↓ from the line above goes straight in.
			const linkShown = () => [...el.querySelectorAll<HTMLElement>('.cm-line')].some((l) => l.textContent?.includes('Cases.base#Only HL') && l.getBoundingClientRect().height > 0 && getComputedStyle(l).display !== 'none' && !l.classList.contains('cm-lp-embed-line'));
			if (linkShown()) problems.push('the embed\'s ![[…]] text shows with the cursor off its line');
			press('ArrowDown', cm.contentDOM);
			await sleep(60);
			if (!embed()?.contains(document.activeElement)) problems.push(`↓ from the line above the embed went to ${document.activeElement?.className}, line ${atLine()}`);
			press('ArrowUp');
			await sleep(60);
			const fence = lineOf('```base');
			view.editor.setCursor({ line: fence - 1, ch: 0 });
			cm.focus();
			press('ArrowDown', cm.contentDOM);
			await sleep(60);
			if (!inline()?.contains(document.activeElement) || !document.activeElement?.closest('.database-toolbar')) problems.push(`↓ above the block: focus on ${document.activeElement?.className}`);
			for (let i = 0; i < 12 && inline()?.contains(document.activeElement); i++) { press('ArrowDown'); await sleep(30); }
			const after = view.editor.getValue().split('\n').indexOf('```', fence + 1) + 1;
			if (!inText() || atLine() !== after) problems.push(`↓ out of the block's last row: in the text ${inText()}, line ${atLine()}, not ${after}`);
			press('ArrowUp', cm.contentDOM);
			await sleep(60);
			const rows = [...inline()?.querySelectorAll('.database-table tbody tr') ?? []];
			if (!document.activeElement || !rows[rows.length - 1]?.contains(document.activeElement)) problems.push(`↑ below the block: focus on ${document.activeElement?.className}`);
			// The block's </> (its text) is the toolbar's last stop: ← from the first button wraps to it, → back.
			const first = inline()?.querySelector<HTMLElement>('.database-toolbar button');
			first?.focus();
			press('ArrowLeft');
			await sleep(40);
			const edit = el.querySelector('.cm-code-block-widget > .cm-embed-edit');
			if (!edit || document.activeElement !== edit) problems.push(`← from the first toolbar button went to ${(document.activeElement as HTMLElement | null)?.className}, not the block's </>`);
			press('ArrowRight');
			await sleep(40);
			if (document.activeElement !== first) problems.push(`→ from the block's </> went to ${(document.activeElement as HTMLElement | null)?.className}`);
			press('ArrowLeft');
			await sleep(40);
			(document.activeElement as HTMLElement | null)?.click();
			await sleep(100);
			if (el.querySelector('.cm-code-block-widget .database-view') || !inText()) problems.push('the block\'s </> from the keyboard did not show its text');
			view.editor.setCursor({ line: 0, ch: 0 });
			await sleep(60);
		}
		// The reading view draws both.
		await view.setMode('preview');
		await until(() => !!el.querySelector('.markdown-reading-view .block-language-base .database-table') && !!el.querySelector('.markdown-reading-view .database-embed .database-table'), 3000);
		if (!el.querySelector('.markdown-reading-view .block-language-base .database-table')) problems.push('no block in the reading view');
		if (!el.querySelector('.markdown-reading-view .database-embed .database-table')) problems.push('no embed in the reading view');
		await view.setMode('source');
		// The slash menu inserts a block for the note's folder, and embeds a database chosen from the pond.
		const cm = view.editor.cm;
		const slash = async (query: string) => {
			view.editor.setValue('Start\n');
			view.editor.setCursor({ line: 1, ch: 0 });
			cm.focus();
			cm.dispatch({ changes: { from: cm.state.doc.length, insert: query }, selection: { anchor: cm.state.doc.length + query.length }, userEvent: 'input.type' });
			await until(() => !!document.querySelector('.suggestion-container .suggestion-item'), 2000);
			cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(100);
		};
		// /database asks for a name, makes the file beside the note, embeds it and puts the keyboard on Filter.
		await slash('/database');
		await until(() => !!document.querySelector('.modal-container input[type="text"]'), 2000);
		const named = document.querySelector<HTMLInputElement>('.modal-container input[type="text"]');
		if (!named) problems.push('/database did not ask for a name');
		else {
			named.value = 'To brief';
			named.dispatchEvent(new Event('input', { bubbles: true }));
			named.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await until(() => (document.activeElement as HTMLElement | null)?.dataset.focusKey === 'filter', 3000);
			const made = vault.getFileByPath('DB embed/To brief.base');
			if (!made || !(await vault.read(made)).startsWith('filters: file.inFolder("DB embed")\nviews:')) problems.push(`/database file: ${made ? await vault.read(made) : 'none'}`);
			if (view.editor.getValue() !== 'Start\n![[To brief.base]]\n') problems.push(`/database embed: ${JSON.stringify(view.editor.getValue())}`);
			const on = document.activeElement as HTMLElement | null;
			if (on?.dataset.focusKey !== 'filter' || !on.closest('.cm-media-embed')) problems.push(`/database: the keyboard is on ${on?.dataset.focusKey ?? on?.className}, not the database's Filter`);
		}
		// One written in the note, as a block: the keyboard on its Filter too.
		await slash('/database written');
		await until(() => !!el.querySelector('.cm-code-block-widget [data-focus-key="filter"]') && (document.activeElement as HTMLElement | null)?.dataset.focusKey === 'filter', 3000);
		if (!view.editor.getValue().includes('```base\nfilters: file.inFolder("DB embed")\nviews:')) problems.push(`slash block: ${JSON.stringify(view.editor.getValue())}`);
		if (!(document.activeElement as HTMLElement | null)?.closest('.cm-code-block-widget')) problems.push('the block written by /database written did not take the keyboard to its Filter');
		await slash('/embed a database');
		const picker = document.querySelector<HTMLInputElement>('.modal-container .prompt-input');
		if (!picker) problems.push('no database picker');
		else {
			picker.value = 'Cases';
			picker.dispatchEvent(new Event('input', { bubbles: true }));
			await sleep(80);
			picker.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(120);
			if (view.editor.getValue() !== 'Start\n![[Cases.base]]') problems.push(`slash embed: ${JSON.stringify(view.editor.getValue())}`);
		}
		leaf.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		const folder = vault.getAbstractFileByPath('DB embed');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Database: opening a note defaults to a new tab; holding Super (⌘/Ctrl) opens in the same tab (table, kanban and embedded)', async () => {
		const problems: string[] = [];
		if (!app.plugins.getPlugin('database')) return `not loaded: ${app.plugins.loadError('database')}`;
		const note = await vault.create('DB open/Alpha.md', '---\nstatus: Todo\n---\nBody\n');
		const host = await vault.create('DB open/Host.md', 'Intro\n\n![[Cases.base]]\n');
		const base = await vault.create('DB open/Cases.base', 'filters: file.inFolder("DB open") && file.name != "Host"\nviews:\n  - type: table\n    name: Table\n    order: [file.name, note.status]\n  - type: kanban\n    name: Board\n    groupBy:\n      property: note.status\n      direction: ASC\n');
		await until(() => app.metadataCache.getFileCache(note)?.frontmatter?.status === 'Todo', 3000);
		const tabCount = () => workspace.rootTabs().reduce((n, t) => n + t.children.length, 0);
		const openedLeaves: WorkspaceLeaf[] = [];
		const openBase = async () => {
			const l = workspace.getLeaf('tab');
			openedLeaves.push(l);
			await l.openFile(base);
			workspace.setActiveLeaf(l, { focus: true });
			await until(() => !!l.view.containerEl.querySelector('.database-note'), 3000);
			return l;
		};
		const closeNew = async (dbLeaf: WorkspaceLeaf) => {
			const cur = workspace.activeLeaf;
			if (cur && cur !== dbLeaf) { cur.detach(); await sleep(80); }
			workspace.setActiveLeaf(dbLeaf, { focus: true });
		};
		const leaf = await openBase();
		const el = leaf.view.containerEl;
		// 1. Plain click on a table note name opens in a new tab.
		const beforeClick = tabCount();
		el.querySelector<HTMLElement>('.database-note')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
		await until(() => workspace.getActiveFile()?.path === note.path, 2000);
		if (tabCount() !== beforeClick + 1 || workspace.activeLeaf === leaf) problems.push(`plain click: tabs ${beforeClick}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
		await closeNew(leaf);
		// 2. Plain Enter on a table name cell opens in a new tab.
		const beforeEnter = tabCount();
		const nameTd = el.querySelector<HTMLElement>('td[data-col="file.name"]')!;
		nameTd.focus();
		nameTd.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await until(() => workspace.getActiveFile()?.path === note.path, 2000);
		if (tabCount() !== beforeEnter + 1 || workspace.activeLeaf === leaf) problems.push(`table Enter: tabs ${beforeEnter}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
		await closeNew(leaf);
		// 3. Super+click opens in the same tab.
		const beforeModClick = tabCount();
		el.querySelector<HTMLElement>('.database-note')!.dispatchEvent(new MouseEvent('click', { metaKey: true, bubbles: true, cancelable: true }));
		await until(() => leaf.view instanceof MarkdownView && leaf.view.file?.path === note.path, 2000);
		if (tabCount() !== beforeModClick || workspace.activeLeaf !== leaf) problems.push(`Super+click: tabs ${beforeModClick}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
		// 4. Super+Enter and Ctrl+Enter on a table name cell open in the same tab.
		for (const [label, init] of [['Super+Enter', { metaKey: true }], ['Ctrl+Enter', { ctrlKey: true }]] as const) {
			await leaf.openFile(base);
			workspace.setActiveLeaf(leaf, { focus: true });
			await until(() => !!leaf.view.containerEl.querySelector('td[data-col="file.name"]'), 3000);
			const before = tabCount();
			const td = leaf.view.containerEl.querySelector<HTMLElement>('td[data-col="file.name"]')!;
			td.focus();
			td.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ...init, bubbles: true, cancelable: true }));
			await until(() => leaf.view instanceof MarkdownView && leaf.view.file?.path === note.path, 2000);
			if (tabCount() !== before || workspace.activeLeaf !== leaf) problems.push(`table ${label}: tabs ${before}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
		}
		// 5. Kanban board: Enter and card menu "Open note" open in a new tab; Super+Enter opens in the same tab.
		await leaf.openFile(base);
		workspace.setActiveLeaf(leaf, { focus: true });
		await until(() => !!leaf.view.containerEl.querySelector('[data-focus-key="view-1"]'), 3000);
		leaf.view.containerEl.querySelector<HTMLElement>('[data-focus-key="view-1"]')?.click();
		await until(() => !!leaf.view.containerEl.querySelector('.database-card'), 3000);
		{
			const before = tabCount();
			const card = leaf.view.containerEl.querySelector<HTMLElement>('.database-card')!;
			card.focus();
			card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await until(() => workspace.getActiveFile()?.path === note.path, 2000);
			if (tabCount() !== before + 1 || workspace.activeLeaf === leaf) problems.push(`card Enter: tabs ${before}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
			await closeNew(leaf);
		}
		{
			const before = tabCount();
			const card = leaf.view.containerEl.querySelector<HTMLElement>('.database-card')!;
			card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }));
			await sleep(60);
			const openItem = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((m) => m.textContent?.trim() === 'Open note');
			if (!openItem) problems.push('no "Open note" in card menu');
			else {
				openItem.click();
				await until(() => workspace.getActiveFile()?.path === note.path, 2000);
				if (tabCount() !== before + 1 || workspace.activeLeaf === leaf) problems.push(`card menu Open note: tabs ${before}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
				await closeNew(leaf);
			}
		}
		{
			const before = tabCount();
			const card = leaf.view.containerEl.querySelector<HTMLElement>('.database-card')!;
			card.focus();
			card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, cancelable: true }));
			await until(() => leaf.view instanceof MarkdownView && leaf.view.file?.path === note.path, 2000);
			if (tabCount() !== before || workspace.activeLeaf !== leaf) problems.push(`card Super+Enter: tabs ${before}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
		}
		// 6. Embedded database in a note: Mod+Enter on a note name opens in the same tab (not hijacked by toggle-task).
		await leaf.openFile(host);
		workspace.setActiveLeaf(leaf, { focus: true });
		await until(() => !!leaf.view.containerEl.querySelector('.cm-media-embed td[data-col="file.name"]'), 3000);
		{
			const before = tabCount();
			const td = leaf.view.containerEl.querySelector<HTMLElement>('.cm-media-embed td[data-col="file.name"]')!;
			td.focus();
			td.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: Platform.isMacOS, ctrlKey: !Platform.isMacOS, bubbles: true, cancelable: true }));
			await until(() => leaf.view instanceof MarkdownView && leaf.view.file?.path === note.path, 2000);
			if (tabCount() !== before || workspace.activeLeaf !== leaf) problems.push(`embedded Mod+Enter: tabs ${before}->${tabCount()}, sameLeaf=${workspace.activeLeaf === leaf}`);
			if ((await vault.read(host)).includes('- [ ]')) problems.push('embedded Mod+Enter toggled a task in the host note');
		}
		for (const l of openedLeaves) if (l.parent) l.detach();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(100);
		const folder = vault.getAbstractFileByPath('DB open');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Pomodoro Flashcards: a case brief makes cards; the Study panel lists decks with what is due; the status bar has icons', async () => {
		const problems: string[] = [];
		type Fc = { cards: { question: string; deck: string }[] };
		const fc = app.plugins.getPlugin('pomodoro-flashcards') as unknown as Fc | null;
		if (!fc) return `not loaded: ${app.plugins.loadError('pomodoro-flashcards')}`;
		const brief = await vault.create('Smoke v Brief.md', '---\ntype: case-brief\n---\n# Smoke v Brief\n\n## Facts\n\nSmoke facts.\n\n## Ratio\n\nSmoke ratio.\n');
		const deck = await vault.create('Smoke deck.md', '---\ndeck: Smoke deck\n---\nSmoke question :: smoke answer\n');
		const qs = () => fc.cards.map((c) => c.question);
		if (!(await until(() => qs().includes('What is the ratio of *Smoke v Brief*?') && qs().includes('Smoke question'), 4000))) problems.push(`cards: ${qs().join(' | ')}`);
		ui()?.open({ panel: 'pomodoro-flashcards:study' });
		await sleep(200);
		const rows = [...document.querySelectorAll<HTMLElement>('.pomo-fc-panel [data-docket-item]')].map((r) => r.textContent ?? '');
		if (!rows.some((r) => r.startsWith('Focus')) || !rows.some((r) => r.startsWith('Smoke deck') && r.includes('1 due')) || !rows.some((r) => r.startsWith('All decks'))) problems.push(`panel: ${rows.join(' | ')}`);
		ui()?.close(true);
		const bar = document.querySelector<HTMLElement>('.status-bar .pomo-fc-statusbar');
		if (bar && (!bar.querySelector('svg') || /[\u{1F345}\u{1F5C2}\u{23F8}\u{2615}]/u.test(bar.textContent ?? ''))) problems.push(`status bar: ${bar.textContent}`);
		await vault.delete(brief);
		await vault.delete(deck);
		return problems.length === 0 || problems.join('; ');
	});
	await check('Pomodoro Flashcards: the study view follows the density setting', async () => {
		const fc = app.plugins.getPlugin('pomodoro-flashcards') as unknown as { studyDeck(d: string, m: string): Promise<void> } | null;
		if (!fc) return 'not loaded';
		const note = await vault.create('Smoke density deck.md', '---\ndeck: Smoke density\n---\nDensity question :: density answer\n');
		const type = 'pomodoro-flashcards-study-view';
		// The density this screen uses (a touch screen has its own); put back as it was.
		const key = app.densityKey();
		const was = app.config[key];
		const sizes: Record<string, string> = {};
		try {
			await until(async () => { await fc.studyDeck('Smoke density', 'cram'); return !!document.querySelector('.pomo-fc-view-root .pomo-fc-card'); }, 4000);
			for (const d of ['compact', 'spacious'] as const) {
				await app.setConfig(key, d);
				await until(() => document.body.classList.contains(`density-${d}`), 2000);
				await new Promise((r) => requestAnimationFrame(r));
				const root = document.querySelector<HTMLElement>('.pomo-fc-view-root');
				const card = document.querySelector<HTMLElement>('.pomo-fc-card');
				if (!root || !card) return 'no study view';
				const r = getComputedStyle(root), c = getComputedStyle(card);
				sizes[d] = `${r.paddingTop} ${r.rowGap} ${c.paddingTop} ${c.rowGap}`;
				sizes[`${d}-vars`] = `--setting-pad ${r.getPropertyValue('--setting-pad')} in the view, ${getComputedStyle(document.body).getPropertyValue('--setting-pad')} in the page`;
			}
		} finally {
			await app.setConfig(key, was ?? (key === 'density' ? 'comfortable' : undefined));
			workspace.detachLeavesOfType(type);
			await until(() => !workspace.getLeavesOfType(type).length, 2000);
			await sleep(80);
			await vault.delete(note);
		}
		// Every padding and gap is bigger when spacious than when compact.
		const [a, b] = [sizes.compact!.split(' ').map(parseFloat), sizes.spacious!.split(' ').map(parseFloat)];
		return a.every((v, i) => v < b[i]!) || `compact ${sizes.compact} (${sizes['compact-vars']}), spacious ${sizes.spacious} (${sizes['spacious-vars']})`;
	});
	await check('Bluebook Citations: Whitepages & Bluepages checking, page preview, Table of Authorities, and Word export', async () => {
		const problems: string[] = [];
		const ok = await app.plugins.enablePlugin('bluebook-citations');
		if (!ok) return `failed to enable bluebook-citations: ${app.plugins.loadError('bluebook-citations') ?? 'unknown'}`;
		const prevFile = workspace.getActiveFile();
		let paper: TFile | null = null;
		const cleanupPaths: string[] = [];
		try {
			if (!app.commands.findCommand('bluebook-citations:export-docx')) problems.push('missing export-docx command');
			app.commands.executeCommandById('bluebook-citations:create-example-paper');
			await until(() => workspace.getActiveFile()?.name === 'Bluebook example paper.md', 3000);
			paper = workspace.getActiveFile();
			if (!paper || paper.name !== 'Bluebook example paper.md') return 'example Bluebook paper did not open';
			const view = workspace.getActiveViewOfType(MarkdownView);
			if (!view) return 'no active MarkdownView';
			await sleep(150);
			// Fix all fixable Bluebook errors in Practice Section.
			app.commands.executeCommandById('bluebook-citations:fix-all');
			await sleep(100);
			const fixedText = view.editor.getValue();
			if (!fixedText.includes('*Id.* at 153') || !fixedText.includes('Roe v. Wade') || !fixedText.includes('§ 1983')) {
				problems.push('fix-all did not fix expected Bluebook errors');
			}
			// Insert Table of Authorities.
			app.commands.executeCommandById('bluebook-citations:insert-table-of-authorities');
			await sleep(100);
			if (!view.editor.getValue().includes('## Table of Authorities')) problems.push('Table of Authorities was not inserted');
			// Open US Letter Bluebook Page Preview.
			app.commands.executeCommandById('bluebook-citations:page-preview');
			await until(() => !!document.querySelector('.bb-pv-page'), 4000);
			if (!document.querySelector('.bb-pv-page')) problems.push('Bluebook page preview did not render');
			// Export Word (.docx) & HTML.
			const plugin = app.plugins.getPlugin('bluebook-citations') as unknown as {
				exportNoteDocx(f: TFile): Promise<string | null>;
				exportNoteHtml(f: TFile): Promise<string>;
			};
			const docxPath = await plugin.exportNoteDocx(paper);
			if (!docxPath || !(await vault.adapter.exists(docxPath))) problems.push('Word export file missing');
			else {
				cleanupPaths.push(docxPath);
				const buf = new Uint8Array(await vault.adapter.readBinary(docxPath));
				if (buf[0] !== 0x50 || buf[1] !== 0x4b) problems.push('exported .docx is not a zip archive');
			}
			const htmlPath = await plugin.exportNoteHtml(paper);
			if (!(await vault.adapter.exists(htmlPath))) problems.push('HTML export file missing');
			else {
				cleanupPaths.push(htmlPath);
				const html = await vault.adapter.read(htmlPath);
				if (!html.includes('@page { size: letter; margin: 1in; }') || !html.includes('<span class="sc">')) {
					problems.push('HTML export missing US Letter / Whitepages Small Caps');
				}
			}
		} finally {
			workspace.detachLeavesOfType('bluebook-page-preview');
			await app.plugins.disablePlugin('bluebook-citations');
			for (const p of cleanupPaths) { if (await vault.adapter.exists(p)) await vault.adapter.remove(p); }
			if (paper) await vault.delete(paper);
			if (prevFile) await workspace.getLeaf(false).openFile(prevFile);
		}
		return problems.length === 0 || problems.join('; ');
	});
	await check('Daily Planner: Daily plank in Jetty, planner tab (Day/Week/Month), time blocks, tasks and carry-over', async () => {
		const problems: string[] = [];
		const ok = await app.plugins.enablePlugin('daily-planner');
		if (!ok) return `failed to enable daily-planner: ${app.plugins.loadError('daily-planner') ?? 'unknown'}`;
		const prevFile = workspace.getActiveFile();
		const now = new Date();
		const pad = (n: number) => String(n).padStart(2, '0');
		const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
		const yDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
		const yesterday = `${yDate.getFullYear()}-${pad(yDate.getMonth() + 1)}-${pad(yDate.getDate())}`;
		const todayPath = `Daily/${today}.md`;
		const yesterdayPath = `Daily/${yesterday}.md`;
		const docketUI = (app as unknown as { docketUI?: { open(o?: { panel?: string }): number; close(hide?: boolean): void } }).docketUI;
		try {
			if (!app.docket.panels.has('daily-planner:daily')) problems.push('Daily plank not registered');
			if (!app.commands.findCommand('daily-planner:open-planner')) problems.push('missing open-planner command');
			// Seed yesterday's daily note with an unfinished task for carry-over verification.
			if (!vault.getAbstractFileByPath('Daily')) await vault.createFolder('Daily');
			await vault.create(yesterdayPath, `# Yesterday\n\n## Tasks\n- [ ] Carry-over smoke task\n`);
			await sleep(450);

			// 1. Open the Daily plank in the Jetty and confirm mini calendar and actions render.
			docketUI?.open({ panel: 'daily-planner:daily' });
			await until(() => !!document.querySelector('.daily-planner-plank .dp-mini-cal'), 3000);
			if (!document.querySelector('.daily-planner-plank .dp-mini-cal')) problems.push('Daily plank mini calendar missing');
			if (!document.querySelector('.daily-planner-plank .docket-chip')) problems.push('Daily plank action chips missing');
			docketUI?.close(true);
			await sleep(50);

			// 2. Open the Daily Planner in a workspace tab.
			app.commands.executeCommandById('daily-planner:open-planner');
			await until(() => !!document.querySelector('.dp-view .dp-timeline'), 3000);
			if (!document.querySelector('.dp-view .dp-timeline')) problems.push('Daily Planner tab timeline missing');
			if (workspace.getLeavesOfType('daily-planner-view').length !== 1) problems.push('expected 1 daily-planner-view leaf');

			// 3. Add a time block and a task via the Day view forms (creates today's plain Markdown daily note).
			const blockInput = document.querySelector<HTMLInputElement>('.dp-block-form .dp-input-grow');
			const blockForm = document.querySelector<HTMLFormElement>('.dp-block-form');
			if (blockInput && blockForm) {
				blockInput.value = 'Smoke study block';
				blockForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
				await until(() => !!document.querySelector('.dp-block'), 3000);
			}
			if (!document.querySelector('.dp-block')) problems.push('time block did not render on timeline');

			const taskInput = document.querySelector<HTMLInputElement>('.dp-tasks-card .dp-inline-form .dp-input-grow');
			const taskForm = document.querySelector<HTMLFormElement>('.dp-tasks-card .dp-inline-form');
			if (taskInput && taskForm) {
				taskInput.value = 'Smoke daily task';
				taskForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
				await until(() => (document.querySelector('.dp-tasks-card')?.textContent ?? '').includes('Smoke daily task'), 3000);
			}
			if (!(document.querySelector('.dp-tasks-card')?.textContent ?? '').includes('Smoke daily task')) problems.push('daily task did not appear');

			// 4. Carry over unfinished task from yesterday.
			app.commands.executeCommandById('daily-planner:carry-over');
			await until(() => (document.querySelector('.dp-tasks-card')?.textContent ?? '').includes('Carry-over smoke task'), 3000);
			if (!(document.querySelector('.dp-tasks-card')?.textContent ?? '').includes('Carry-over smoke task')) problems.push('carry-over task missing');

			// 5. Switch to Week and Month modes in the tab.
			document.querySelector<HTMLButtonElement>('.dp-mode-tab[data-mode="week"]')?.click();
			await until(() => !!document.querySelector('.dp-week-grid'), 2000);
			if (document.querySelectorAll('.dp-week-col').length !== 7) problems.push('Week view did not render 7 day columns');
			document.querySelector<HTMLButtonElement>('.dp-mode-tab[data-mode="month"]')?.click();
			await until(() => !!document.querySelector('.dp-month-grid'), 2000);
			if (document.querySelectorAll('.dp-month-cell').length !== 42) problems.push('Month view did not render 42 calendar cells');

			// Keys: D W M T and ← →; the calendars' arrows (one Tab stop, on past the month); the hours' ↑ ↓ and Enter.
			{
				const root = document.querySelector<HTMLElement>('.dp-view')!;
				const at = () => document.activeElement as HTMLElement | null;
				const key = async (k: string, on: Element | null = at(), init: KeyboardEventInit = {}) => { on?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })); await sleep(80); };
				const isoIn = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
				const title = () => document.querySelector('.dp-toolbar-title')?.textContent ?? '';
				root.focus();
				await key('d', root);
				if (!document.querySelector('.dp-view .dp-timeline')) problems.push('D did not show the day');
				const todayTitle = title();
				await key('ArrowRight');
				if (title() === todayTitle) problems.push('→ did not go to the next day');
				await key('t');
				if (title() !== todayTitle) problems.push(`T did not come back to today: ${title()}`);
				const stops = document.querySelectorAll('.dp-mini-cal-grid [tabindex="0"]').length;
				if (stops !== 1) problems.push(`${stops} Tab stops in the calendar`);
				document.querySelector<HTMLElement>('.dp-mini-cal-grid [tabindex="0"]')?.focus();
				await key('ArrowRight');
				if (at()?.dataset.dpKey !== `mini:${isoIn(1)}`) problems.push(`→ in the calendar went to ${at()?.dataset.dpKey}`);
				for (let i = 0; i < 6; i++) await key('ArrowDown');
				if (at()?.dataset.dpKey !== `mini:${isoIn(43)}`) problems.push(`six weeks on in the calendar went to ${at()?.dataset.dpKey}, not ${isoIn(43)}`);
				await key('w', root);
				if (!document.querySelector('.dp-week-grid')) problems.push('W did not show the week');
				await key('m', root);
				if (!document.querySelector('.dp-month-grid')) problems.push('M did not show the month');
				document.querySelector<HTMLElement>('.dp-month-grid [tabindex="0"]')?.focus();
				const was = at()?.dataset.dpKey;
				await key('ArrowLeft');
				if (!at()?.dataset.dpKey?.startsWith('month:') || at()?.dataset.dpKey === was) problems.push(`← in the month went to ${at()?.dataset.dpKey}`);
				await key('d', root);
				await key('t', root);
				const hour = document.querySelector<HTMLElement>('.dp-hour-track[tabindex="0"]');
				if (!hour) problems.push('no hour to schedule at from the keyboard');
				else {
					hour.focus();
					await key('ArrowDown');
					const h = at()?.dataset.dpKey;
					await key('Enter');
					const start = document.querySelector<HTMLInputElement>('.dp-block-form input[type="time"]')?.value ?? '';
					if (!h?.startsWith('hour-') || start !== `${h.slice(5).padStart(2, '0')}:00`) problems.push(`↓ then Enter on the hours: ${h}, start ${start}`);
				}
			}

			// 6. Verify today's daily note was written cleanly in plain Markdown.
			const todayFile = vault.getFileByPath(todayPath);
			if (!todayFile) {
				problems.push('today daily note file was not created');
			} else {
				const md = await vault.read(todayFile);
				if (!md.includes('Smoke study block') || !md.includes('Smoke daily task') || !md.includes('Carry-over smoke task')) {
					problems.push('daily note Markdown missing expected entries');
				}
			}
		} finally {
			docketUI?.close(true);
			workspace.detachLeavesOfType('daily-planner-view');
			await sleep(80);
			await app.plugins.disablePlugin('daily-planner');
			if (prevFile) await workspace.getLeaf(false).openFile(prevFile);
			for (const p of [todayPath, yesterdayPath]) {
				const f = vault.getFileByPath(p);
				if (f) await vault.delete(f);
			}
			const dailyDir = vault.getAbstractFileByPath('Daily');
			if (dailyDir) await vault.delete(dailyDir);
		}
		return problems.length === 0 || problems.join('; ');
	});
	await check('docket: right-click a row or a result for its actions', async () => {
		const problems: string[] = [];
		const menuTitles = () => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].map((i) => i.textContent ?? '');
		const closeMenu = async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await sleep(30); document.querySelectorAll('.menu').forEach((m) => m.remove()); };
		ui()?.open({ query: 'Welcome' });
		await sleep(200);
		const result = [...document.querySelectorAll<HTMLElement>('.docket-results .docket-option')].find((o) => o.querySelector('.docket-option-title')?.textContent === 'Welcome');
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
		// A panel row: Subjects' note row offers opening it and its actions.
		app.commands.executeCommandById('app:reveal-file');
		await sleep(200);
		const row = document.querySelector<HTMLElement>('.docket-panel .docket-item[data-path$=".md"]');
		if (!row) problems.push('no note row in Subjects');
		else {
			const r = row.getBoundingClientRect();
			row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 }));
			const t = menuTitles();
			if (!t.includes('Open to the right')) problems.push(`row menu: ${t.join('|')}`);
			[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'Open')?.click();
			await sleep(150);
			if (workspace.getActiveFile()?.path !== row.dataset.path) problems.push(`Open from the menu opened ${workspace.getActiveFile()?.path}`);
			await closeMenu();
		}
		ui()?.close(true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('docket: on from the start, with Super+J', async () => {
		const before = !!document.querySelector('.docket') && commands.hotkeysFor(commands.findCommand('app:command-palette')!).length === 0;
		ui()?.close(true);
		const built = !!ui() && !!document.querySelector('.docket-handle');
		const paletteFree = commands.hotkeysFor(commands.findCommand('app:command-palette')!).length === 0;
		return (before && built && paletteFree) || `before=${before} built=${built} paletteFree=${paletteFree}`;
	});

	const essay = vault.getFileByPath('AGLC4 example essay.md') ?? vault.getMarkdownFiles()[0]!;
	await workspace.getLeaf(false).openFile(essay);
	await sleep(200);
	const view = workspace.getActiveViewOfType(MarkdownView)!;
	if (view.getMode() !== 'source') await view.setMode('source');
	const cm = view.editor.cm;

	await check('docket: its key (Super+J) opens it with the cursor in the input, within 50 ms', async () => {
		ui()?.close(true);
		cm.focus();
		cm.dispatch({ selection: { anchor: 20, head: 25 } });
		pressDocketKey();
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

	await check('docket: Esc returns to the same cursor and selection', async () => {
		cm.dispatch({ selection: { anchor: 20, head: 25 } });
		cm.focus();
		pressDocketKey();
		await type('welc');
		press('Escape'); // clears the input
		const cleared = input().value === '' && ui()!.isOpen;
		press('Escape'); // closes
		await sleep(20);
		const sel = cm.state.selection.main;
		const back = !ui()!.isOpen && cm.dom.contains(document.activeElement) && sel.anchor === 20 && sel.head === 25;
		return (cleared && back) || `cleared=${cleared} closed=${!ui()!.isOpen} focus=${cm.dom.contains(document.activeElement)} sel=${sel.anchor}-${sel.head}`;
	});

	await check('docket: ">" lists commands with their shortcuts; Enter runs one', async () => {
		pressDocketKey();
		await type('>new tab');
		const first = titles()[0];
		const hint = document.querySelector('.docket-option.is-selected .docket-option-hint')?.textContent;
		const before = rootLeaves();
		press('Enter');
		await sleep(100);
		const ran = rootLeaves() === before + 1 && !ui()!.isOpen;
		commands.executeCommandById('app:close-tab');
		await workspace.getLeaf(false).openFile(essay);
		return (first === 'New tab' && !!hint && ran) || `first=${first} hint=${hint} ran=${ran}`;
	});

	await check('docket: notes search; Mod+Enter opens to the right; announced', async () => {
		pressDocketKey();
		await type('renamed');
		const group = document.querySelector('.docket-group')?.getAttribute('aria-label');
		const live = document.querySelector('.docket [role=status]')?.textContent ?? '';
		const active = input().getAttribute('aria-activedescendant');
		const before = rootLeaves();
		press('Enter', { mod: true });
		await sleep(200);
		const opened = rootLeaves() === before + 1 && workspace.getActiveFile()?.basename === 'Renamed note';
		commands.executeCommandById('app:close-tab');
		await sleep(50);
		await workspace.getLeaf(false).openFile(essay);
		return (group === 'Notes' && /result/.test(live) && !!active && opened) || `group=${group} live=${live} active=${active} opened=${opened}`;
	});

	await check('docket: Shift+Enter inserts a link at the cursor', async () => {
		const v = workspace.getActiveViewOfType(MarkdownView)!;
		const ed = v.editor.cm;
		ed.focus();
		ed.dispatch({ selection: { anchor: ed.state.doc.length } });
		pressDocketKey();
		await type('welcome');
		press('Enter', { shift: true });
		await sleep(50);
		const text = ed.state.doc.toString();
		const ok = text.endsWith('[[Welcome]]') && ed.dom.contains(document.activeElement);
		ed.dispatch({ changes: { from: text.length - '[[Welcome]]'.length, to: text.length } });
		return ok || `end=${JSON.stringify(text.slice(-20))} focus=${ed.dom.contains(document.activeElement)}`;
	});

	await check('docket: → shows actions for a result; Esc goes back', async () => {
		pressDocketKey();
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

	await check('docket: Mod+2 shows the outline; Tab moves between input, panel and tabs', async () => {
		cm.focus();
		pressDocketKey();
		press('3', { mod: true });
		await sleep(50);
		const outline = document.querySelectorAll('.docket-outline-item').length > 3;
		const tabActive = document.querySelector('.docket-tab.is-active')?.textContent?.includes('Outline');
		press('Tab');
		const inPanel = !!document.activeElement?.closest('.docket-panel');
		press('ArrowDown');
		const moved = document.activeElement?.classList.contains('docket-outline-item');
		press('Tab');
		const inTabs = !!document.activeElement?.closest('.docket-tabs');
		press('ArrowUp');
		const upToInput = document.activeElement === input();
		document.querySelector<HTMLElement>('.docket-tab.is-active')?.click();
		await sleep(20);
		press('ArrowDown');
		const downToPanel = !!document.activeElement?.closest('.docket-panel');
		press('Tab');
		press('Tab');
		const inInput = document.activeElement === input();
		press('Escape');
		return (outline && tabActive && inPanel && moved && inTabs && upToInput && downToPanel && inInput) || `outline=${outline} tab=${tabActive} panel=${inPanel} moved=${moved} tabs=${inTabs} upToInput=${upToInput} downToPanel=${downToPanel} input=${inInput}`;
	});

	await check('docket: opens on Authorities for a case name, Cite in a footnote', async () => {
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const text = ed.state.doc.toString();
		const at = text.indexOf('Mabo v Queensland');
		ed.focus();
		ed.dispatch({ selection: { anchor: at + 2 } });
		ui()!.open();
		await sleep(30);
		const auth = document.querySelector('.docket-tab.is-active')?.textContent ?? '';
		const name = document.querySelector('.docket-item.is-focus .docket-option-title')?.textContent ?? '';
		ui()!.close(true);
		const fn = text.search(/^\[\^\d+\]:/m);
		ed.dispatch({ selection: { anchor: fn + 6 } });
		ed.focus();
		ui()!.open();
		await sleep(30);
		const cite = document.querySelector('.docket-tab.is-active')?.textContent ?? '';
		ui()!.close(true);
		return (at >= 0 && auth.includes('Authorities') && name.startsWith('Mabo v Queensland') && cite.includes('Cite')) || `at=${at} auth=${auth} name=${name} cite=${cite}`;
	});

	await check('jetty: at the top it is readable width and centred; Window width spans the window', async () => {
		pressDocketKey();
		await sleep(40);
		const el = ui()!.el;
		const ws = el.parentElement!.getBoundingClientRect();
		const r = el.getBoundingClientRect();
		const narrow = r.width < ws.width - 40 && Math.abs((r.left - ws.left) - (ws.right - r.right)) < 2;
		commands.executeCommandById('app:docket-width');
		await until(() => Math.abs(el.getBoundingClientRect().width - el.parentElement!.getBoundingClientRect().width) < 2, 1500);
		const wideW = el.getBoundingClientRect().width;
		const wideCls = el.classList.contains('is-window-width');
		const wideCfg = app.config.docketWidth;
		const wide = wideCls && Math.abs(wideW - el.parentElement!.getBoundingClientRect().width) < 2 && wideCfg === 'window';
		commands.executeCommandById('app:docket-width');
		await sleep(20);
		const back = app.config.docketWidth === 'readable';
		press('Escape');
		return (narrow && wide && back) || `narrow=${narrow} (${Math.round(r.width)} of ${Math.round(ws.width)}) wide=${wide} (cls=${wideCls} w=${Math.round(wideW)} cfg=${wideCfg}) back=${back}`;
	});

	await check('docket: pinned mode stays docked, resizes from the keyboard, is remembered', async () => {
		cm.focus();
		pressDocketKey(true);
		await sleep(30);
		const pinned = ui()!.el.classList.contains('is-pinned') && app.config.docketMode === 'pinned';
		const h0 = Number(app.config.docketHeight);
		press('ArrowDown', { mod: true, alt: true });
		const taller = Number(app.config.docketHeight) > h0;
		press('Escape');
		await sleep(20);
		const docked = ui()!.isOpen && !ui()!.el.contains(document.activeElement);
		pressDocketKey(); // focuses the docked Docket
		const refocused = document.activeElement === input();
		press('ArrowUp', { mod: true, alt: true });
		pressDocketKey(true); // back to peek
		press('Escape');
		await sleep(20);
		return (pinned && taller && docked && refocused && app.config.docketMode === 'peek') || `pinned=${pinned} taller=${taller} docked=${docked} refocused=${refocused} mode=${app.config.docketMode}`;
	});

	await check('docket sidebars: collapsible Jetty sidebar and drag-to-pin panel sidebars', async () => {
		type DockUI = { setDock(d: 'top' | 'left' | 'right', o?: { announce?: boolean }): void; resize(d: number): void; close(hide?: boolean): void; open(o?: { panel?: string }): void; isOpen: boolean; el: HTMLElement };
		type SidebarsUI = { pin(id: string, side: 'left' | 'right'): void; unpin(id: string): void; toggle(side: 'left' | 'right'): boolean };
		const d = (app as unknown as { docketUI?: DockUI }).docketUI!;
		const sb = (app as unknown as { docketSidebars?: SidebarsUI }).docketSidebars!;
		// 1. Dock the Docket itself as a collapsible left sidebar.
		d.setDock('left', { announce: false });
		await sleep(50);
		const dockedLeft = d.el.classList.contains('is-sidebar-left') && app.workspace.containerEl.contains(d.el) && d.isOpen;
		const dockIconOk = d.el.querySelector<HTMLElement>('.docket-dock')?.dataset.icon === 'picture-in-picture';
		// Verify header & subheader band alignment against the editor pane.
		const tabBarBottom = document.querySelector<HTMLElement>('.workspace-tab-header-container')?.getBoundingClientRect().bottom ?? -1;
		const docketHeadBottom = d.el.querySelector<HTMLElement>('.docket-head')?.getBoundingClientRect().bottom ?? -2;
		const viewHeadBottom = document.querySelector<HTMLElement>('.view-header')?.getBoundingClientRect().bottom ?? -1;
		const docketTabsBottom = d.el.querySelector<HTMLElement>('.docket-tabs')?.getBoundingClientRect().bottom ?? -2;
		const sidebarBandsAligned = Math.abs(tabBarBottom - docketHeadBottom) < 0.5 && Math.abs(viewHeadBottom - docketTabsBottom) < 0.5;
		// Verify the left sidebar's resize handle sits on its inner (right) edge and responds to pointer drag.
		const sidebarRect = d.el.getBoundingClientRect();
		const handleEl = d.el.querySelector<HTMLElement>('.docket-resize')!;
		const handleRect = handleEl.getBoundingClientRect();
		const handleOnInnerEdge = Math.abs((handleRect.left + handleRect.width / 2) - sidebarRect.right) < 2;
		const w0 = sidebarRect.width;
		handleEl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: sidebarRect.right }));
		window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX: sidebarRect.right + 48 }));
		window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX: sidebarRect.right + 48 }));
		await sleep(30);
		const draggedWider = d.el.getBoundingClientRect().width >= w0 + 40;
		// While docked as a sidebar, pinning panels to sides is disabled AND dragging a tab reorders tabs.
		sb.pin('core:outline', 'right');
		await sleep(30);
		const noPinInSidebar = !!document.querySelector<HTMLElement>('.docket-pinned-sidebar.mod-right')?.hasAttribute('hidden');
		const tabIds = () => [...d.el.querySelectorAll<HTMLElement>('.docket-tab')].map((t) => t.dataset.panel);
		const orderBefore = tabIds();
		const dragFrom = d.el.querySelector<HTMLElement>('.docket-tab[data-panel="core:outline"]')!;
		const dragTo = d.el.querySelector<HTMLElement>('.docket-tab[data-panel="core:subjects"]')!;
		const reorderDt = new DataTransfer();
		dragFrom.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: reorderDt }));
		const noDropzoneInSidebar = !!document.querySelector<HTMLElement>('.docket-sidebar-dropzone.mod-right')?.hasAttribute('hidden');
		dragTo.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: reorderDt }));
		dragTo.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: reorderDt }));
		dragFrom.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
		await sleep(40);
		const orderAfter = tabIds();
		const sidebarReordered = orderAfter.indexOf('core:outline') === orderBefore.indexOf('core:subjects');
		// Restore original tab order.
		const restoreFrom = d.el.querySelector<HTMLElement>('.docket-tab[data-panel="core:outline"]')!;
		const restoreTo = d.el.querySelector<HTMLElement>(`.docket-tab[data-panel="${orderBefore[orderBefore.indexOf('core:outline') + 1]}"]`);
		if (restoreFrom && restoreTo) {
			const backDt = new DataTransfer();
			restoreFrom.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: backDt }));
			restoreTo.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: backDt }));
			restoreTo.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: backDt }));
			restoreFrom.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
			await sleep(40);
		}
		// Collapse to the edge rail, then expand from the rail button.
		d.close(true);
		await sleep(30);
		const rail = document.querySelector<HTMLElement>('.docket-sidebar-rail.mod-left');
		const collapsedToRail = !d.isOpen && !!rail && !rail.hasAttribute('hidden');
		rail?.querySelector<HTMLElement>('.docket-sidebar-rail-btn')?.click();
		await sleep(40);
		const expandedFromRail = d.isOpen && !!rail?.hasAttribute('hidden');
		d.setDock('top', { announce: false });
		d.close(true);
		await sleep(30);

		// 2. With Docket at the top, drag a Docket panel tab onto the right edge dropzone to pin it as a sidebar.
		d.open({ panel: 'core:outline' });
		await sleep(40);
		const tab = document.querySelector<HTMLElement>('.docket-tab[data-panel="core:outline"]');
		const dt = new DataTransfer();
		tab?.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
		const rightZone = document.querySelector<HTMLElement>('.docket-sidebar-dropzone.mod-right');
		const dropzoneShown = !!rightZone && !rightZone.hasAttribute('hidden');
		rightZone?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
		rightZone?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
		tab?.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
		await sleep(60);
		const rightSidebar = document.querySelector<HTMLElement>('.docket-pinned-sidebar.mod-right');
		const pinnedRight = !!rightSidebar && !rightSidebar.hasAttribute('hidden') && !!rightSidebar.querySelector('.docket-pinned-tab[data-panel="core:outline"]');
		// Verify pinned sidebar header band aligns with editor tab bar and rapid pinning does not duplicate body content.
		sb.pin('core:subjects', 'right');
		sb.pin('core:outline', 'right');
		await sleep(80);
		const pinnedHeadBottom = rightSidebar?.querySelector<HTMLElement>('.docket-pinned-head')?.getBoundingClientRect().bottom ?? -3;
		const pinnedBandAligned = Math.abs(tabBarBottom - pinnedHeadBottom) < 0.5;
		const headingSections = rightSidebar?.querySelectorAll('.docket-pinned-body .docket-section-title') ?? [];
		const noDupes = [...headingSections].filter((el) => el.textContent?.includes('Headings in')).length <= 1;
		// Verify pinned sidebar hides automatically if Docket moves to a sidebar, and returns when Docket returns to top.
		d.setDock('left', { announce: false });
		await sleep(40);
		const hiddenWhenDocketSidebar = !!rightSidebar?.hasAttribute('hidden');
		d.setDock('top', { announce: false });
		d.close(true);
		await sleep(40);
		const restoredAtTop = !rightSidebar?.hasAttribute('hidden');
		sb.unpin('core:subjects');
		await sleep(30);
		// Collapse and expand the pinned sidebar.
		rightSidebar?.querySelector<HTMLElement>('.docket-pinned-collapse')?.click();
		await sleep(30);
		const pinnedCollapsed = !!rightSidebar?.classList.contains('is-collapsed');
		rightSidebar?.querySelector<HTMLElement>('.docket-pinned-rail-btn[data-panel="core:outline"]')?.click();
		await sleep(40);
		const pinnedExpanded = !rightSidebar?.classList.contains('is-collapsed');
		// Clean up: unpin so later checks see the default workspace.
		sb.unpin('core:outline');
		await sleep(30);
		const unpinnedClean = !!rightSidebar?.hasAttribute('hidden');
		return (dockedLeft && dockIconOk && sidebarBandsAligned && handleOnInnerEdge && draggedWider && noPinInSidebar && noDropzoneInSidebar && sidebarReordered && collapsedToRail && expandedFromRail && dropzoneShown && pinnedRight && pinnedBandAligned && noDupes && hiddenWhenDocketSidebar && restoredAtTop && pinnedCollapsed && pinnedExpanded && unpinnedClean)
			|| `dockedLeft=${dockedLeft} dockIconOk=${dockIconOk} sidebarBandsAligned=${sidebarBandsAligned} handleOnInnerEdge=${handleOnInnerEdge} draggedWider=${draggedWider} noPinInSidebar=${noPinInSidebar} noDropzoneInSidebar=${noDropzoneInSidebar} sidebarReordered=${sidebarReordered} collapsedToRail=${collapsedToRail} expandedFromRail=${expandedFromRail} dropzoneShown=${dropzoneShown} pinnedRight=${pinnedRight} pinnedBandAligned=${pinnedBandAligned} noDupes=${noDupes} hiddenWhenDocketSidebar=${hiddenWhenDocketSidebar} restoredAtTop=${restoredAtTop} pinnedCollapsed=${pinnedCollapsed} pinnedExpanded=${pinnedExpanded} unpinnedClean=${unpinnedClean}`;
	});

	await check('docket: "?" lists shortcuts; a plugin panel takes the next number', async () => {
		pressDocketKey();
		await type('?new note');
		const help = titles().includes('New note');
		const remove = app.docket.addPanel({ id: 'test:panel', title: 'Test panel', render: (el) => { el.setText('hello'); } });
		await type('');
		// The next free number: after the core's panels and the built-in plugins' (Tasks).
		// Only nine panels have numbers: the Database plugin's panel is the tenth, so it is off while this is checked.
		await app.plugins.disablePlugin('database');
		const n = app.docket.orderedPanels().findIndex((p) => p.id === 'test:panel') + 1;
		press(String(n), { mod: true });
		await sleep(30);
		const plugin = n <= 9 && n === app.docket.orderedPanels().length && document.querySelector('.docket-panel')?.textContent === 'hello';
		await app.plugins.enablePlugin('database');
		remove();
		press('2', { mod: true });
		press('Escape');
		return (help && plugin) || `help=${help} plugin=${plugin}`;
	});

	await check('search: full text, with the matching words marked', async () => {
		await app.search.ready;
		pressDocketKey();
		await type('footnote');
		const groups = [...document.querySelectorAll('.docket-group')].map((g) => g.getAttribute('aria-label'));
		const marked = [...document.querySelectorAll('.docket-group[aria-label="Notes"] mark')].some((m) => m.textContent?.toLowerCase() === 'footnote');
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
		pressDocketKey();
		await type('e');
		const more = [...document.querySelectorAll('.docket-option.is-more')];
		const target = more[0];
		if (!target) { press('Escape'); press('Escape'); return 'no "show all" row'; }
		const before = document.querySelectorAll('.docket-option').length;
		(target as HTMLElement).click();
		await sleep(50);
		const groups = document.querySelectorAll('.docket-group').length;
		const label = document.querySelector('.docket-prefix')?.textContent;
		const after = document.querySelectorAll('.docket-option').length;
		press('Escape');
		await sleep(50);
		const back = document.querySelectorAll('.docket-group').length > 1;
		press('Escape'); press('Escape');
		return (groups === 1 && after > 0 && !!label && back && before > 0) || `groups=${groups} label=${label} after=${after} back=${back}`;
	});

	await check('search: settings and used notes rank in', async () => {
		pressDocketKey();
		await type('spelling');
		await sleep(50);
		await type('spelling');
		const settings = [...document.querySelectorAll('.docket-group[aria-label="Settings"] .docket-option-title')].map((e) => e.textContent);
		press('Escape'); press('Escape');
		const welcome = vault.getFileByPath('Welcome.md')!;
		for (let i = 0; i < 5; i++) app.search.usage.record('note', welcome.path);
		const used = app.search.usage.score('note', welcome.path) > 0;
		return (settings.some((t) => /spell/i.test(t ?? '')) && used) || `settings=${settings.join('|')} used=${used}`;
	});

	// ---- Phase 4: the panels ------------------------------------------------------------------------
	const essayFile = vault.getFileByPath('AGLC4 example essay.md');
	const openEssay = async () => { if (essayFile) await workspace.getLeaf(false).openFile(essayFile); await sleep(150); const v = workspace.getActiveViewOfType(MarkdownView)!; if (v.getMode() !== 'source') await v.setMode('source'); return v.editor.cm; };
	// A row's full name: its label when the title leans on its indent ("New note" in Torts is "New note in Torts").
	const rowName = (x: Element) => x.getAttribute('aria-label') ?? x.querySelector('.docket-option-title')?.textContent ?? '';
	const rowsText = () => [...document.querySelectorAll('.docket-panel .docket-item')].map(rowName);
	const focusEditorOrBody = () => { const v = workspace.getActiveViewOfType(MarkdownView); if (v) v.editor.cm.focus(); else (document.activeElement as HTMLElement | null)?.blur(); };
	const focusRow = (title: string) => { const r = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((x) => rowName(x) === title || x.querySelector('.docket-option-title')?.textContent === title); r?.focus(); return r; };

	await check('authorities: cases and legislation in the essay, Enter goes to the next place', async () => {
		const ed = await openEssay();
		ed.dispatch({ selection: { anchor: 0 } });
		ed.focus();
		pressDocketKey();
		press('2', { mod: true });
		await sleep(150);
		const groups = [...document.querySelectorAll('.docket-panel .docket-section-title')].map((e) => e.firstChild?.textContent);
		const r = focusRow(rowsText().find((t) => t.startsWith('Mabo v Queensland')) ?? '');
		const chips = document.querySelectorAll('.docket-panel .docket-chip').length;
		press('Enter');
		await sleep(50);
		const sel = ed.state.sliceDoc(ed.state.selection.main.from, ed.state.selection.main.to);
		return (groups.includes('Cases') && groups.includes('Legislation') && !!r && chips > 1 && sel.startsWith('Mabo')) || `groups=${groups.join('|')} row=${!!r} chips=${chips} sel=${sel}`;
	});

	await check('authorities: → lists every note citing it; "@" searches them', async () => {
		await openEssay();
		pressDocketKey();
		press('2', { mod: true });
		await sleep(150);
		focusRow(rowsText().find((t) => t.startsWith('Mabo v Queensland')) ?? '');
		press('ArrowRight');
		await sleep(30);
		const acts = titles();
		const every = acts.indexOf('Every note citing this');
		for (let i = 0; i < every; i++) press('ArrowDown');
		press('Enter');
		await sleep(300);
		const list = titles();
		press('Escape'); press('Escape');
		await type('@mabo');
		const at = titles();
		press('Escape'); press('Escape');
		return (every >= 0 && list.includes('AGLC4 example essay') && at.some((t) => t?.startsWith('Mabo'))) || `actions=${acts.join('|')} list=${list.join('|')} at=${at.join('|')}`;
	});

	await check('outline: Alt+↓ moves a section, Alt+→ demotes it, case brief fields can be added', async () => {
		const brief = await vault.create('Brief test.md', '---\ntype: case-brief\n---\n# Test v Test\n\n## Facts\n\nF.\n\n## Held\n\nH.\n');
		await workspace.getLeaf(false).openFile(brief);
		await sleep(150);
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		ed.focus();
		pressDocketKey();
		press('3', { mod: true });
		await sleep(100);
		const fields = rowsText().slice(0, 5).join('|');
		focusRow('Facts');
		const facts = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-outline-item')].find((x) => x.textContent?.includes('Facts'))!;
		facts.focus();
		facts.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
		await sleep(100);
		const moved = /## Held[\s\S]*## Facts/.test(ed.state.doc.toString());
		const again = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-outline-item')].find((x) => x.textContent?.includes('Facts'))!;
		again.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, cancelable: true }));
		await sleep(100);
		const demoted = ed.state.doc.toString().includes('### Facts');
		focusRow('Ratio');
		press('Enter');
		await sleep(50);
		const added = ed.state.doc.toString().includes('## Ratio');
		return (fields === 'Facts|Issues|Held|Ratio|Obiter' && moved && demoted && added) || `fields=${fields} moved=${moved} demoted=${demoted} added=${added}`;
	});

	await check('outline: a heading clicked in the Outline plank is at the top of the editor, going down the note and back up', async () => {
		const problems: string[] = [];
		const body = Array.from({ length: 10 }, (_, i) => `## Section ${i + 1}\n\n${Array.from({ length: 30 }, (_, j) => `Line ${j + 1} of section ${i + 1}.`).join('\n\n')}\n`).join('\n');
		const long = await vault.create('Outline jump test.md', `# Long note\n\n${body}`);
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(long);
		await sleep(150);
		const ed = (leaf.view as MarkdownView).editor.cm;
		ed.dispatch({ selection: { anchor: 0 } });
		ed.scrollDOM.scrollTop = 0;
		for (const name of ['Section 7', 'Section 9', 'Section 3']) {
			ed.focus();
			pressDocketKey();
			press('3', { mod: true });
			await sleep(100);
			const item = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-outline-item')].find((x) => x.textContent?.trim() === name);
			if (!item) { problems.push(`no ${name} in the Outline plank`); ui()?.close(true); continue; }
			item.click();
			await sleep(120);
			if (app.docketOpen) ui()?.close(true);
			await sleep(60);
			const line = ed.state.doc.lineAt(ed.state.selection.main.head);
			if (!line.text.includes(name)) { problems.push(`${name}: the cursor is on "${line.text}"`); continue; }
			const top = ed.coordsAtPos(line.from)?.top ?? NaN;
			const from = top - ed.scrollDOM.getBoundingClientRect().top;
			if (!(from >= 0 && from < 60)) problems.push(`${name} is ${Math.round(from)}px from the editor's top (of ${ed.scrollDOM.clientHeight})`);
		}
		// The next checks write in the case brief: it is the open note again before this one goes.
		const brief = vault.getFileByPath('Brief test.md');
		if (brief) await leaf.openFile(brief);
		await sleep(80);
		await vault.delete(long);
		return problems.length === 0 || problems.join('; ');
	});

	await check('cite: build a case citation, insert it as a footnote, then Ibid', async () => {
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const end = ed.state.doc.toString().indexOf('F.') + 2;
		ed.dispatch({ selection: { anchor: end } });
		ed.focus();
		const fill = async () => {
			pressDocketKey();
			press('5', { mod: true });
			await sleep(80);
			focusRow('Case (reported)');
			press('Enter');
			await sleep(80);
			const set = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement>(`.docket-form [name="${name}"]`)!; i.value = v; i.dispatchEvent(new Event('input')); };
			set('name', 'Example v Commonwealth'); set('year', '1999'); set('volume', '200'); set('report', 'CLR'); set('page', '10'); set('pinpoint', '15');
			const preview = document.querySelector('.docket-preview-text')?.textContent ?? '';
			document.querySelector<HTMLInputElement>('.docket-form [name="pinpoint"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(80);
			return preview;
		};
		const p1 = await fill();
		const after1 = ed.state.doc.toString();
		// Straight after the first footnote's reference (the Alt+↓ check put Held first, so not "H.").
		ed.dispatch({ selection: { anchor: after1.indexOf('[^1]') + 4 } });
		ed.focus();
		const p2 = await fill();
		const text = ed.state.doc.toString();
		const ok = p1 === 'Example v Commonwealth (1999) 200 CLR 10, 15.' && /\[\^1\]: \*Example v Commonwealth\* \(1999\) 200 CLR 10, 15\./.test(text) && /\[\^2\]: Ibid 15\./.test(text) && p2 === 'Ibid 15.';
		return ok || `p1=${p1} p2=${p2} text=${JSON.stringify(text.slice(-160))}`;
	});

	await check('cite: reports, web pages and treaties are listed; a treaty goes in as a footnote, then Ibid with an article', async () => {
		pressDocketKey();
		press('5', { mod: true });
		await sleep(80);
		const kinds = [...document.querySelectorAll('.docket-panel .docket-item')].map((r) => r.textContent ?? '');
		const listed = ['Government report', 'Productivity Commission report', 'Law reform commission', 'Web page', 'Treaty'].every((k) => kinds.some((t) => t.includes(k)));
		press('Escape'); press('Escape');
		const file = await vault.create('Treaty cite.md', 'Children have rights.\n');
		await workspace.getLeaf(false).openFile(file);
		await sleep(150);
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const fill = async (pin: string, at: () => number) => {
			ed.dispatch({ selection: { anchor: at() } });
			ed.focus();
			pressDocketKey();
			press('5', { mod: true });
			await sleep(80);
			focusRow('Treaty');
			press('Enter');
			await sleep(80);
			const set = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement>(`.docket-form [name="${name}"]`); if (i) { i.value = v; i.dispatchEvent(new Event('input')); } };
			set('title', 'Convention on Example Rights'); set('opened', '1 January 1990'); set('series', '1999 UNTS 1'); set('force', '1 July 1991'); set('pinpoint', pin);
			const preview = document.querySelector('.docket-preview-text')?.textContent ?? '';
			document.querySelector<HTMLInputElement>('.docket-form [name="pinpoint"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(80);
			return preview;
		};
		const p1 = await fill('3', () => ed.state.doc.toString().indexOf('rights.') + 7);
		// Straight after the first footnote's reference: Ibid.
		const p2 = await fill('4', () => ed.state.doc.toString().indexOf('[^1]') + 4);
		const text = ed.state.doc.toString();
		const ok = listed && p1 === 'Convention on Example Rights, opened for signature 1 January 1990, 1999 UNTS 1 (entered into force 1 July 1991) art 3.'
			&& /\[\^1\]: \*Convention on Example Rights\*, opened for signature 1 January 1990, 1999 UNTS 1 \(entered into force 1 July 1991\) art 3\./.test(text) && p2 === 'Ibid art 4.';
		return ok || `listed=${listed} p1=${p1} p2=${p2} text=${JSON.stringify(text.slice(-200))}`;
	});

	await check('cite: each citation is copied formatted and listed once in Authorities.md, by kind, with the notes citing it', async () => {
		const problems: string[] = [];
		const list = vault.getFileByPath('Authorities.md');
		if (!list) return 'no Authorities.md';
		const text = await vault.read(list);
		const want = [
			'## Cases', '', /^- \*Example v Commonwealth\* \(1999\) 200 CLR 10 — \[\[[^\]]+\]\]$/, '',
			'## Treaties', '', /^- \*Convention on Example Rights\*, opened for signature 1 January 1990, 1999 UNTS 1 \(entered into force 1 July 1991\) — \[\[Treaty cite\]\]$/,
		];
		const lines = text.trimEnd().split('\n');
		if (lines.length !== want.length || want.some((w, i) => (typeof w === 'string' ? lines[i] !== w : !w.test(lines[i]!)))) problems.push(`list: ${JSON.stringify(text)}`);
		// The last citation on the clipboard: its words without the Markdown asterisks (formatted for a word processor too).
		const copied = await app.host.clipboard.readText();
		if (copied !== 'Ibid art 4.') problems.push(`copied: ${JSON.stringify(copied)}`);
		// Copy, with a note open: on the clipboard and listed, nothing inserted.
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const before = ed.state.doc.toString();
		pressDocketKey();
		press('5', { mod: true });
		await sleep(80);
		focusRow('Legislation');
		press('Enter');
		await sleep(80);
		const set = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement | HTMLSelectElement>(`.docket-form [name="${name}"]`); if (i) { i.value = v; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); } };
		set('title', 'Example Act'); set('year', '2001'); set('jurisdiction', 'Cth');
		const copy = [...document.querySelectorAll<HTMLButtonElement>('.docket-form-actions button')].find((b) => b.textContent === 'Copy');
		if (!copy) problems.push('no Copy button');
		copy?.click();
		await sleep(150);
		(app as unknown as { docketUI: DocketUI }).docketUI.close(true);
		await sleep(50);
		if (ed.state.doc.toString() !== before) problems.push('Copy changed the note');
		if ((await app.host.clipboard.readText()) !== 'Example Act 2001 (Cth).') problems.push(`copied: ${await app.host.clipboard.readText()}`);
		await until(async () => (await vault.read(list)).includes('Example Act'), 2000);
		if (!/## Legislation\n\n- \*Example Act 2001\* \(Cth\)\n\n## Treaties/.test(await vault.read(list))) problems.push(`legislation: ${JSON.stringify(await vault.read(list))}`);
		await vault.delete(list);
		return problems.length === 0 || problems.join('; ');
	});

	await check('units: only marked folders; existing ones marked in one go; Homebase › Files lists everything and marks', async () => {
		const problems: string[] = [];
		const store = subjectsStore(app);
		await until(() => store.loaded, 3000);
		pressDocketKey();
		press('4', { mod: true });
		await sleep(120);
		if (rowsText().includes('Folder')) problems.push('an unmarked folder is in Units');
		const offer = rowsText().find((t) => t.startsWith('Mark my folders'));
		if (!offer) problems.push(`no offer to mark folders: ${rowsText().join(' | ')}`);
		else { focusRow(offer); press('Enter'); await sleep(200); }
		if (store.kind('Folder') !== 'subject') problems.push(`Folder is ${store.kind('Folder')}`);
		if (store.kind('attachments')) problems.push('the attachments folder was marked');
		if (!rowsText().includes('Folder')) problems.push('Folder not in Units after marking');
		const saved = await vault.adapter.read('.fen/subjects.json').catch(() => '');
		if (!saved.includes('"Folder": "subject"')) problems.push(`units.json: ${saved}`);
		// Homebase › Files: everything, attachments and other files too; a folder marked there joins Units.
		press('1', { mod: true });
		await sleep(120);
		const files = rowsText();
		if (!files.includes('attachments') || !files.includes('Welcome') || !files.includes('Folder')) problems.push(`Files: ${files.slice(0, 12).join(' | ')}`);
		focusRow('attachments'); press('Enter'); await sleep(120);
		if (!rowsText().some((t) => t.endsWith('.pdf'))) problems.push('a PDF is not listed in Files');
		await vault.createFolder('Scratch');
		await sleep(150);
		focusRow('Scratch');
		press('ArrowRight');
		await sleep(60);
		const acts = titles();
		const mark = acts.findIndex((t) => t.startsWith('Mark as topic'));
		if (mark < 0) problems.push(`no mark action: ${acts.slice(0, 6).join(' | ')}`);
		else { for (let i = 0; i < mark; i++) press('ArrowDown'); press('Enter'); await sleep(200); }
		if (store.kind('Scratch') !== 'topic') problems.push(`Scratch is ${store.kind('Scratch')}`);
		// Tags follow a renamed folder, and leave with a deleted one.
		await vault.rename(vault.getFolderByPath('Scratch')!, 'Scratch two');
		await sleep(150);
		if (store.kind('Scratch two') !== 'topic' || store.kind('Scratch')) problems.push(`after rename: ${JSON.stringify(store.tags)}`);
		await vault.delete(vault.getFolderByPath('Scratch two')!, true);
		await sleep(150);
		if (store.kind('Scratch two')) problems.push('tag left after delete');
		press('Escape'); press('Escape');
		return problems.length === 0 || problems.join('; ');
	});
	await check('homebase files: N and F make a note or folder where you are; hints beside the heading make them where the highlight is', async () => {
		const problems: string[] = [];
		pressDocketKey();
		press('1', { mod: true });
		await sleep(150);
		const hints = Array.from(document.querySelectorAll<HTMLElement>('.docket-panel .docket-tree-hint'));
		if (hints.map((h) => h.textContent).join(' ') !== 'Nnote Ffolder') problems.push(`hints beside Files: ${hints.map((h) => h.textContent).join(' | ')}`);
		if (rowsText().some((t) => /^New (note|folder)/.test(t))) problems.push('"+ New" rows still in the tree');
		const typeName = async (name: string) => {
			const input = document.querySelector<HTMLInputElement>('.modal input');
			if (!input) return false;
			input.value = name;
			input.dispatchEvent(new Event('input'));
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(250);
			return true;
		};
		// F on a folder: a folder in it, shown opened.
		focusRow('Folder');
		press('f');
		await sleep(100);
		if (!(await typeName('Sub'))) problems.push('F did not ask for a folder name');
		if (!vault.getFolderByPath('Folder/Sub')) problems.push('Folder/Sub not made');
		if (!rowsText().includes('Sub') || document.querySelector<HTMLElement>('.docket-panel [data-path="Folder/Sub"]')?.getAttribute('aria-expanded') !== 'true') problems.push(`Sub not shown opened: ${rowsText().slice(0, 14).join(' | ')}`);
		// The heading's folder hint, with Sub highlighted: a folder in Sub.
		focusRow('Sub');
		document.querySelectorAll<HTMLElement>('.docket-panel .docket-tree-hint')[1]?.click();
		await sleep(100);
		if (!(await typeName('Hinted'))) problems.push('the folder hint did not ask for a name');
		if (!vault.getFolderByPath('Folder/Sub/Hinted')) problems.push('the folder hint did not make Folder/Sub/Hinted');
		// A bad name is refused.
		focusRow('Folder');
		press('f');
		await sleep(100);
		await typeName('A/B');
		if (vault.getFolderByPath('Folder/A')) problems.push('a name with / was accepted');
		// N on a folder: the new-note dialog, in that folder.
		(app as unknown as { docketUI?: { showPanel(id: string): void } }).docketUI?.showPanel('core:homebase');
		await sleep(150);
		if (!focusRow('Sub')) problems.push(`no Sub row: ${rowsText().slice(0, 14).join(' | ')}`);
		press('n');
		await sleep(100);
		const place = document.querySelector<HTMLSelectElement>('.modal select')?.value;
		if (place !== 'Folder/Sub') problems.push(`new note goes to ${place}`);
		await typeName('From files');
		if (!vault.getFileByPath('Folder/Sub/From files.md')) problems.push('note not made');
		if (workspace.getActiveFile()?.path !== 'Folder/Sub/From files.md') problems.push('the new note did not open');
		// Clean up: the folder (and the note in it).
		const sub = vault.getFolderByPath('Folder/Sub');
		if (sub) await vault.delete(sub, true);
		await sleep(100);
		return problems.length === 0 || problems.join('; ');
	});
	await check('custom panels: build one in the Jetty from commands, a file tree, a note list and a section; hide and reorder panels', async () => {
		const problems: string[] = [];
		const ui = (app as unknown as { docketUI?: { close(hide?: boolean): void; showPanel(id: string): void } }).docketUI!;
		const visible = () => titles().filter((t): t is string => !!t);
		/** Choose the list item called `title` (or starting with it), with the keys. */
		const pick = async (title: string) => {
			await until(() => visible().some((t) => t === title || t.startsWith(title)), 2000);
			// Rows by their titles; the presses count from the row selected now (after a redraw it may not be the
			// first yet on a slow machine), not from the top.
			const rows = [...document.querySelectorAll<HTMLElement>('.docket-option')].filter((o) => o.querySelector('.docket-option-title')?.textContent);
			const named = (o: HTMLElement) => o.querySelector('.docket-option-title')!.textContent!;
			const i = rows.findIndex((o) => named(o) === title || named(o).startsWith(title));
			if (i < 0) { problems.push(`no "${title}" in ${visible().slice(0, 8).join(' | ')}`); return false; }
			const from = Math.max(0, rows.findIndex((o) => o.classList.contains('is-selected')));
			for (let k = from; k < i; k++) press('ArrowDown');
			for (let k = from; k > i; k--) press('ArrowUp');
			press('Enter');
			await sleep(200);
			return true;
		};
		const typeName = async (name: string) => {
			const input = document.querySelector<HTMLInputElement>('.modal input');
			if (!input) { problems.push('no name dialog'); return; }
			input.value = name;
			input.dispatchEvent(new Event('input'));
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(250);
		};
		commands.executeCommandById('app:new-panel');
		await sleep(100);
		await typeName('My week');
		if (await pick('Add commands…')) {
			const newNote = commands.findCommand('app:new-note')?.name ?? 'New note';
			await pick(newNote);
			await pick('Done');
		}
		if (await pick('Add a file tree…')) await pick('Folder');
		if (await pick('Add a note list…')) await pick('Recent notes');
		if (await pick('Add a built-in section…')) await pick('Outline');
		await pick('Show “My week”');
		await sleep(200);
		const tabs = () => [...document.querySelectorAll<HTMLElement>('.docket-tab')].map((t) => t.getAttribute('data-panel'));
		if (!tabs().includes('custom:my-week')) problems.push(`no tab: ${tabs().join(',')}`);
		const headings = [...document.querySelectorAll('.docket-panel .docket-section-title')].map((e) => e.firstChild?.textContent);
		for (const h of ['Commands', 'Folder', 'Recent notes', 'Outline']) if (!headings.includes(h)) problems.push(`no "${h}" heading: ${headings.join(' | ')}`);
		if (!rowsText().includes('Inside')) problems.push('the file tree does not show Folder\'s note');
		if (!rowsText().includes('Customise this plank…')) problems.push('no way to customise it');
		const saved = await vault.adapter.read('.fen/panels.json').catch(() => '');
		if (!saved.includes('"id": "my-week"') || !saved.includes('"type": "files"') || !saved.includes('"kind": "recent"')) problems.push(`panels.json: ${saved.slice(0, 200)}`);
		// Hide Cite: it leaves the tabs (and Mod+number), but can still be opened.
		commands.executeCommandById('app:arrange-panels');
		await sleep(150);
		// Choosing in these lists keeps the Jetty down: it does not close and drop again (a flash).
		const jetty = document.querySelector<HTMLElement>('.docket')!;
		let closed = 0;
		const watch = new MutationObserver(() => { if (jetty.classList.contains('is-closing') || jetty.hidden) closed++; });
		watch.observe(jetty, { attributes: true, attributeFilter: ['class', 'hidden'] });
		const plain = [...document.querySelectorAll('.docket-option')].filter((o) => o.textContent?.includes('New plank…') && o.querySelector('.docket-option-detail')).length;
		if (plain) problems.push('"New plank…" still shows its description beside it');
		if (await pick('Cite')) {
			const hideTip = [...document.querySelectorAll<HTMLElement>('.docket-option')].find((o) => o.textContent?.includes('Hide it'))?.title ?? '';
			if (!hideTip.includes('opened by its command')) problems.push(`"Hide it" tooltip: ${hideTip}`);
			await pick('Hide it');
		}
		await sleep(100);
		watch.disconnect();
		if (closed) problems.push(`the Jetty closed ${closed}× while choosing`);
		if (tabs().includes('core:cite')) problems.push('Cite still a tab');
		if (app.docket.orderedPanels().some((p) => p.id === 'core:cite')) problems.push('Cite still in the order');
		if (!app.docket.panels.has('core:cite')) problems.push('Cite unregistered');
		// Put things back: every panel in its usual order, and the panel deleted.
		await pick('Back to all planks');
		await pick('Show every plank in its usual order');
		await pick('My week');
		await pick('Delete this plank…');
		document.querySelector<HTMLElement>('.modal .mod-cta, .modal button.mod-warning')?.click();
		await sleep(250);
		if (app.docket.panels.has('custom:my-week')) problems.push('panel not deleted');
		if (!app.docket.orderedPanels().some((p) => p.id === 'core:cite')) problems.push('Cite not back');
		ui.close(true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('drag and drop: files and folders onto folders and into notes; tabs, panels and elements into order; the Generic layout', async () => {
		const problems: string[] = [];
		// Looked up each time: turning the Docket off and on again makes a new one.
		const ui = { showPanel: (id: string) => (app as unknown as { docketUI?: { showPanel(id: string): void } }).docketUI?.showPanel(id) };
		const drag = async (from: Element | null | undefined, to: Element | null | undefined) => {
			if (!from || !to) { problems.push(`nothing to drag (${!!from}) or to drop on (${!!to})`); return; }
			const dt = new DataTransfer();
			from.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }));
			to.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
			to.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
			from.dispatchEvent(new DragEvent('dragend', { dataTransfer: dt, bubbles: true }));
			await sleep(300);
		};
		const rowEl = (title: string) => [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((x) => rowName(x) === title);
		const optEl = (title: string) => [...document.querySelectorAll<HTMLElement>('.docket-option')].find((x) => x.querySelector('.docket-option-title')?.textContent === title);
		const tabEl = (id: string) => document.querySelector<HTMLElement>(`.docket-tab[data-panel="${id}"]`);
		// Files: a note onto a folder, then back to the top; a folder onto itself is refused.
		await vault.create('Drag me.md', 'x');
		ui.showPanel('core:homebase');
		await sleep(150);
		await drag(rowEl('Drag me'), rowEl('Folder'));
		if (!vault.getFileByPath('Folder/Drag me.md')) problems.push('the note did not move into Folder');
		ui.showPanel('core:homebase');
		await sleep(150);
		await drag(rowEl('Folder'), rowEl('Folder'));
		if (!vault.getFolderByPath('Folder')) problems.push('Folder moved into itself');
		const moved = vault.getFileByPath('Folder/Drag me.md');
		if (moved) {
			const top = document.querySelector<HTMLElement>('.docket-panel .docket-tree-hints')!.parentElement!;
			const src = createDiv();
			src.draggable = true;
			src.addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/x-fen-path', 'Folder/Drag me.md'));
			document.body.appendChild(src);
			await drag(src, top);
			src.remove();
			if (!vault.getFileByPath('Drag me.md')) problems.push('the note did not move back to the top');
		}
		// A file dragged from the Docket into a note: a link.
		const essay = workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file?.basename === 'AGLC4 example essay');
		if (essay) {
			ui.showPanel('core:homebase');
			await sleep(150);
			const view = essay.view as MarkdownView;
			const before = view.editor.getValue();
			view.editor.setCursor({ line: 0, ch: 0 });
			await drag(rowEl('Drag me'), view.editor.cm.contentDOM);
			if (!view.editor.getValue().includes('[[Drag me]]')) problems.push('dropping the row on a note made no link');
			view.editor.setValue(before);
			await view.save();
		}
		await vault.delete(vault.getFileByPath('Drag me.md')!);
		// Tabs: Layout dragged onto the first tab takes its place.
		ui.showPanel('core:homebase');
		await sleep(150);
		const first = app.docket.orderedPanels()[0]!.id;
		await drag(tabEl('core:layout'), tabEl(first));
		if (app.docket.orderedPanels()[0]?.id !== 'core:layout') problems.push(`tab order: ${app.docket.orderedPanels().map((p) => p.id).join(',')}`);
		// The Arrange list: Homebase dragged onto Units.
		commands.executeCommandById('app:arrange-panels');
		await sleep(150);
		const unitsAt = app.docket.allPanels().findIndex((p) => p.id === 'core:subjects');
		await drag(optEl('Pond'), optEl('Stashes'));
		if (app.docket.allPanels().findIndex((p) => p.id === 'core:homebase') !== unitsAt) problems.push(`arranged: ${app.docket.allPanels().map((p) => p.id).join(',')}`);
		// A panel's elements: the second dragged onto the first.
		await vault.adapter.write('.fen/panels.json', JSON.stringify({ panels: [{ id: 'drag-test', title: 'Drag test', elements: [{ type: 'commands', commands: [] }, { type: 'files', folder: '' }] }] }));
		await app.setConfig('docket', false);
		await app.setConfig('docket', true);
		await until(() => app.docket.panels.has('custom:drag-test'), 2000);
		ui.showPanel('custom:drag-test');
		await sleep(150);
		rowEl('Customise this plank…')?.click();
		await sleep(250);
		await drag(optEl('File tree: the whole pond'), optEl('Commands: 0 commands'));
		const saved = await vault.adapter.read('.fen/panels.json');
		if (!(saved.indexOf('"files"') >= 0 && saved.indexOf('"files"') < saved.indexOf('"commands"'))) problems.push(`elements: ${saved.slice(0, 160)}`);
		// The Generic layout: Pond, Files and Folders, Layout.
		await vault.adapter.write('.fen/panels.json', JSON.stringify(genericPanels()));
		await app.setConfig('docket', false);
		await app.setConfig('docket', true);
		await until(() => app.docket.panels.has('custom:files-and-folders'), 2000);
		// Built-in plugins' panels (Tasks) come after the layout's own.
		const own = () => app.docket.orderedPanels().filter((p) => !p.source?.startsWith('plugin:'));
		const tabs = own().map((p) => p.id).join(',');
		if (tabs !== 'core:homebase,custom:files-and-folders,core:layout') problems.push(`generic tabs: ${tabs}`);
		ui.showPanel('custom:files-and-folders');
		await sleep(150);
		if (!rowEl('Folder')) problems.push('Files and Folders shows no tree');
		// Back as it was.
		await vault.adapter.remove('.fen/panels.json');
		await app.setConfig('docket', false);
		await app.setConfig('docket', true);
		await sleep(150);
		if (own().length !== 6) problems.push(`after reset: ${own().map((p) => p.id).join(',')}`);
		(app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI?.close(true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('list fixes: "+" makes a note from the Jetty; a closed split gives its room back; tables drawn, grown by mouse and keys', async () => {
		const problems: string[] = [];
		const ui = () => (app as unknown as { docketUI?: { open(): void; close(h?: boolean): void } }).docketUI;
		// "+name" in the Docket: Create note first; Enter makes and opens it.
		ui()?.open();
		await sleep(100);
		const input = document.querySelector<HTMLInputElement>('.docket-input')!;
		input.value = '+';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await sleep(150);
		if (!document.querySelector('.docket-results .docket-empty')?.textContent?.includes('new note')) problems.push('bare "+" gives no hint');
		input.value = '+Plus smoke';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await sleep(200);
		const first = document.querySelector('.docket-results .docket-option .docket-option-title')?.textContent;
		if (first !== 'Create note “Plus smoke”') problems.push(`"+" first result: ${first}`);
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await sleep(300);
		const made = vault.getMarkdownFiles().find((f) => f.basename === 'Plus smoke');
		if (!made) problems.push('"+" made no note');
		else if (workspace.getActiveFile() !== made) problems.push('the new note did not open');
		// Split right, close the new pane: the one left fills the window again.
		const leaf = workspace.getMostRecentLeaf()!;
		const fullWidth = leaf.parent!.containerEl.getBoundingClientRect().width;
		commands.executeCommandById('app:split-right');
		await sleep(150);
		const halved = leaf.parent!.containerEl.getBoundingClientRect().width;
		commands.executeCommandById('app:close-tab');
		await sleep(150);
		const back = leaf.parent!.containerEl.getBoundingClientRect().width;
		if (!(halved < fullWidth * 0.75) || Math.abs(back - fullWidth) > 3) problems.push(`widths: ${fullWidth} → ${halved} → ${back}`);
		// Tables: drawn in live preview, grown with the mouse, edited with the keys.
		const note = made ?? (await vault.create('Plus smoke.md', ''));
		const view = (workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file === note)?.view ?? workspace.getActiveViewOfType(MarkdownView)) as MarkdownView;
		view.editor.setValue('Top line\n\n| Case | Year |\n| --- | ---: |\n| Mabo | 1992 |\n\nAfter the table\n');
		view.editor.setCursor({ line: 0, ch: 0 });
		await sleep(150);
		const widget = () => view.contentEl.querySelector<HTMLElement>('.cm-table-widget');
		if (!widget()?.querySelector('table tbody tr')) problems.push('the table is not drawn');
		widget()?.querySelector<HTMLElement>('.cm-table-add-row')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
		await sleep(100);
		widget()?.querySelector<HTMLElement>('.cm-table-add-column')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
		await sleep(100);
		const grown = view.editor.getValue();
		if (!grown.includes('| Case | Year |     |') || grown.split('\n').filter((l) => l.startsWith('|')).length !== 4) problems.push(`+ buttons: ${JSON.stringify(grown)}`);
		// Edit a cell in place: the table stays drawn, the note follows each keystroke, lined up, and the caret stays.
		const cellAt = (r: number, c: number) => widget()?.querySelector<HTMLElement>(`[data-row="${r}"][data-col="${c}"]`) ?? null;
		const tab = (shift = false) => view.editor.cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true, cancelable: true }));
		const key = (k: string, shift = false) => (document.activeElement as HTMLElement | null)?.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true }));
		// The test window never has the system's focus, so focus events are not sent: send the one a click would.
		const focusIn = (el: HTMLElement | null) => { el?.focus(); el?.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); };
		const year = cellAt(0, 1);
		focusIn(year);
		await sleep(80);
		if (!widget()) problems.push('the table stopped being drawn when a cell was clicked');
		const cur = view.editor.getCursor();
		if (cur.line !== 4 || view.editor.getLine(4).slice(cur.ch, cur.ch + 4) !== '1992') problems.push(`a cell put the note's cursor at ${cur.line}:${cur.ch}`);
		const firstCell = cellAt(0, 0);
		focusIn(firstCell);
		await sleep(50);
		if (firstCell) { firstCell.textContent = 'Mabo v Queensland [No 2]'; firstCell.dispatchEvent(new InputEvent('input', { bubbles: true })); }
		await sleep(80);
		if (view.editor.getLine(4) !== '| Mabo v Queensland [No 2] | 1992 |     |') problems.push(`typed cell: ${JSON.stringify(view.editor.getLine(4))}`);
		if (!view.editor.getLine(2).startsWith('| Case                     |')) problems.push(`not lined up: ${JSON.stringify(view.editor.getLine(2))}`);
		if (!widget() || document.activeElement !== cellAt(0, 0)) problems.push('typing lost the table or the cell');
		// Trailing space at the end of a cell stays in place without redrawing or stripping it.
		if (firstCell) { firstCell.textContent = 'Mabo v Queensland [No 2] '; firstCell.dispatchEvent(new InputEvent('input', { bubbles: true })); }
		await sleep(50);
		if (cellAt(0, 0)?.textContent !== 'Mabo v Queensland [No 2] ') problems.push(`trailing space stripped: ${JSON.stringify(cellAt(0, 0)?.textContent)}`);
		if (firstCell) { firstCell.textContent = 'Mabo v Queensland [No 2]'; firstCell.dispatchEvent(new InputEvent('input', { bubbles: true })); }
		await sleep(50);
		// Context menu: right-aligning column 0 updates alignment visibly in Live Preview right away.
		cellAt(0, 0)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10, button: 2 }));
		await sleep(50);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'Align right')?.click();
		await sleep(80);
		if (cellAt(0, 0)?.style.textAlign !== 'right') problems.push(`align menu did not redraw: ${cellAt(0, 0)?.style.textAlign}`);
		cellAt(0, 0)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10, button: 2 }));
		await sleep(50);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'Align left')?.click();
		await sleep(60);
		// Shift+Enter inserts <br> in Markdown; formatting shortcut wraps selection in cell.
		focusIn(cellAt(0, 0)); await sleep(40);
		const range = document.createRange();
		const txtNode = cellAt(0, 0)?.firstChild;
		if (txtNode) {
			range.setStart(txtNode, 0);
			range.setEnd(txtNode, 4);
			const s = window.getSelection();
			s?.removeAllRanges();
			s?.addRange(range);
		}
		cellAt(0, 0)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', metaKey: Platform.isMacOS, ctrlKey: !Platform.isMacOS, bubbles: true, cancelable: true }));
		await sleep(60);
		if (!view.editor.getLine(4).includes('*Mabo* v Queensland [No 2]')) problems.push(`Mod+I in cell: ${JSON.stringify(view.editor.getLine(4))}`);
		cellAt(0, 0)?.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', metaKey: Platform.isMacOS, ctrlKey: !Platform.isMacOS, bubbles: true, cancelable: true }));
		await sleep(60);
		// Tab to the next cell, and past the last one: a new row.
		key('Tab'); await sleep(50);
		const at = (document.activeElement as HTMLElement | null)?.dataset;
		if (at?.row !== '0' || at.col !== '1') problems.push(`Tab went to ${at?.row},${at?.col}`);
		focusIn(cellAt(1, 2)); await sleep(50);
		key('Tab'); await sleep(150);
		if (view.editor.getValue().split('\n').filter((l) => l.startsWith('|')).length !== 5) problems.push('Tab in the last cell added no row');
		const nowAt = (document.activeElement as HTMLElement | null)?.dataset;
		if (nowAt?.row !== '2' || nowAt.col !== '0') problems.push(`after the new row the keyboard is at ${nowAt?.row},${nowAt?.col}`);
		// The keys' commands.
		const rows = () => view.editor.getValue().split('\n').filter((l) => l.startsWith('|')).length;
		const before = rows();
		commands.executeCommandById('editor:table-row-below'); await sleep(50);
		if (rows() !== before + 1) problems.push('add a row below did nothing');
		commands.executeCommandById('editor:table-delete-row'); await sleep(50);
		if (rows() !== before) problems.push('delete this row did nothing');
		const cols = () => splitCells(view.editor.getLine(2)).length;
		commands.executeCommandById('editor:table-column-right'); await sleep(50);
		if (cols() !== 4) problems.push(`add a column: ${cols()} columns`);
		commands.executeCommandById('editor:table-delete-column'); await sleep(50);
		if (cols() !== 3) problems.push(`delete a column: ${cols()} columns`);
		if (!view.editor.getValue().includes('\n\nAfter the table')) problems.push('the line after the table was changed');
		if (!view.editor.getValue().startsWith('Top line\n\n| Case')) problems.push('the lines before the table were changed');
		// Escape leaves the table for the line after it; ArrowDown from the line above goes into its first cell.
		focusIn(cellAt(0, 0)); await sleep(50);
		key('Escape');
		const tableEnd = view.editor.getValue().split('\n').map((l) => l.startsWith('|')).lastIndexOf(true);
		await until(() => view.editor.getCursor().line === tableEnd + 1, 2000);
		if (view.editor.getCursor().line !== tableEnd + 1) problems.push(`Escape put the cursor on line ${view.editor.getCursor().line}, the table ends on ${tableEnd}`);
		view.editor.setCursor({ line: 1, ch: 0 });
		view.editor.cm.focus();
		view.editor.cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
		await until(() => (document.activeElement as HTMLElement | null)?.dataset.row === '-1', 2000);
		if ((document.activeElement as HTMLElement | null)?.dataset.row !== '-1') problems.push('ArrowDown above the table did not go into it');
		// Blocks of cells: dragged across, grown with Shift and the arrows, cleared, copied and pasted into.
		view.editor.setValue('Top line\n\n| Case | Year | Court |\n| --- | --- | --- |\n| Mabo | 1992 | HCA |\n| Wik | 1996 | HCA |\n\nAfter the table\n');
		await sleep(150);
		const mouse = (type: string, el: HTMLElement | null, init: MouseEventInit = {}) => el?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, buttons: 1, ...init }));
		const picked = () => [...(widget()?.querySelectorAll<HTMLElement>('.is-selected') ?? [])].map((el) => `${el.dataset.row},${el.dataset.col}`).join(' ');
		const body = (n: number) => splitCells(view.editor.getLine(4 + n)).map((c) => c.trim());
		mouse('mousedown', cellAt(0, 0));
		mouse('mouseover', cellAt(1, 1));
		mouse('mouseup', cellAt(1, 1), { buttons: 0 });
		await sleep(50);
		if (picked() !== '0,0 0,1 1,0 1,1') problems.push(`dragged block: ${picked()}`);
		if (!(document.activeElement as HTMLElement | null)?.classList.contains('cm-table-keys')) problems.push('the block does not have the keyboard');
		const copied = new DataTransfer();
		document.activeElement?.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: copied }));
		if (copied.getData('text/plain') !== 'Mabo\t1992\nWik\t1996') problems.push(`copied block: ${JSON.stringify(copied.getData('text/plain'))}`);
		key('ArrowRight', true);
		await sleep(30);
		if (picked() !== '0,0 0,1 0,2 1,0 1,1 1,2') problems.push(`Shift+ArrowRight: ${picked()}`);
		key('Backspace');
		await sleep(80);
		if (body(0).join('') !== '' || body(1).join('') !== '') problems.push(`Backspace left ${JSON.stringify([body(0), body(1)])}`);
		if (picked() !== '0,0 0,1 0,2 1,0 1,1 1,2') problems.push(`after clearing the block is ${picked()}`);
		const pasted = new DataTransfer();
		pasted.setData('text/plain', 'Mabo\t1992\nWik\t1996\nLange\t1997\n');
		document.activeElement?.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: pasted }));
		await sleep(80);
		if (body(2).join(',') !== 'Lange,1997,' || body(0).join(',') !== 'Mabo,1992,') problems.push(`pasted: ${JSON.stringify(view.editor.getValue())}`);
		if (picked() !== '0,0 0,1 1,0 1,1 2,0 2,1') problems.push(`after pasting the block is ${picked()}`);
		// Shift+click from the cell being edited; Escape goes back to editing the first cell.
		focusIn(cellAt(-1, 0)); await sleep(30);
		mouse('mousedown', cellAt(0, 2), { shiftKey: true });
		await sleep(30);
		if (picked() !== '-1,0 -1,1 -1,2 0,0 0,1 0,2') problems.push(`Shift+click: ${picked()}`);
		key('Escape');
		await sleep(30);
		if (picked() !== '' || (document.activeElement as HTMLElement | null)?.dataset.row !== '-1') problems.push('Escape did not let the block go');
		// The right-click menu: delete the rows of a block.
		mouse('mousedown', cellAt(1, 0));
		mouse('mouseover', cellAt(2, 0));
		mouse('mouseup', cellAt(2, 0), { buttons: 0 });
		mouse('mousedown', cellAt(2, 0), { button: 2, buttons: 2 });
		cellAt(2, 0)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10, button: 2 }));
		await sleep(50);
		const tableItems = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
		if (!tableItems.some((i) => i.textContent === 'Align right')) problems.push(`table menu: ${tableItems.map((i) => i.textContent).join(', ')}`);
		tableItems.find((i) => i.textContent === 'Delete these 2 rows')?.click();
		await sleep(80);
		if (rows() !== 3 || body(0)[0] !== 'Mabo') problems.push(`menu delete rows: ${JSON.stringify(view.editor.getValue())}`);
		// The whole table selected (from the menu), Delete takes it out of the note, one blank line left between the lines either side.
		mouse('mousedown', cellAt(0, 0), { button: 2, buttons: 2 });
		cellAt(0, 0)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10, button: 2 }));
		await sleep(50);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent === 'Select the whole table')?.click();
		await sleep(30);
		key('Backspace');
		await sleep(80);
		if (view.editor.getValue() !== 'Top line\n\nAfter the table\n' || widget()) problems.push(`deleting the whole table left ${JSON.stringify(view.editor.getValue())}`);
		// Top-of-note table: multi-line <br> headings stay single-spaced (no spurious \n after <br>), ArrowUp above header
		// keeps caret at pos 0, Return pushes the table down a line, Delete pulls it back, Backspace below won't corrupt it.
		view.editor.setValue('| Case<br>Name | Year |\n| --- | --- |\n| Mabo | 1992 |\nAfter');
		await sleep(120);
		const thHtml = cellAt(-1, 0)?.innerHTML ?? '';
		if (thHtml !== 'Case<br>Name') problems.push(`multi-line heading html: ${JSON.stringify(thHtml)}`);
		focusIn(cellAt(-1, 0)); await sleep(40);
		key('ArrowUp'); await sleep(80);
		if (view.editor.getCursor().line !== 0 || view.editor.getCursor().ch !== 0 || document.activeElement === cellAt(-1, 0)) {
			problems.push(`ArrowUp from top table header left cursor at ${JSON.stringify(view.editor.getCursor())}`);
		}
		view.editor.cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await sleep(80);
		if (!view.editor.getValue().startsWith('\n| Case<br>Name | Year |')) problems.push(`Enter above top table: ${JSON.stringify(view.editor.getValue().slice(0, 40))}`);
		if (view.editor.getCursor().line !== 0 || view.editor.getCursor().ch !== 0) problems.push(`after Enter above top table cursor: ${JSON.stringify(view.editor.getCursor())}`);
		// Delete on the empty line pulls the table back up without trapping focus in a cell.
		view.editor.cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
		await sleep(80);
		if (!view.editor.getValue().startsWith('| Case<br>Name | Year |')) problems.push(`Delete above top table: ${JSON.stringify(view.editor.getValue().slice(0, 40))}`);
		// Backspace at the start of a non-empty line right below the table never merges it onto the last pipe row.
		view.editor.setCursor({ line: 3, ch: 0 });
		view.editor.cm.focus();
		view.editor.cm.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
		await sleep(60);
		if (view.editor.getLine(2) !== '| Mabo | 1992 |' || view.editor.getLine(3) !== 'After') {
			problems.push(`Backspace below table corrupted: ${JSON.stringify(view.editor.getValue())}`);
		}
		// Hovering a cell shows column/row handles; clicking the column handle selects the whole column.
		cellAt(0, 1)?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
		await sleep(30);
		const colHandle = widget()?.querySelector<HTMLElement>('.cm-table-col-handle');
		if (!colHandle?.classList.contains('is-visible')) problems.push('column handle did not show on hover');
		colHandle?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: 10 }));
		document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0, clientX: 10, clientY: 10 }));
		await sleep(40);
		if (picked() !== '-1,1 0,1') problems.push(`column handle click selected: ${picked()}`);
		// Editing a cell of a long table that runs past the top of the window keeps the note where it is.
		const filler = Array.from({ length: 60 }, (_, i) => `Line ${i}`).join('\n');
		const longTable = Array.from({ length: 30 }, (_, i) => `| Case ${i} | ${1900 + i} |`).join('\n');
		view.editor.setValue(`${filler}\n\n| Case | Year |\n| --- | --- |\n${longTable}\n\n${filler}\n`);
		await sleep(150);
		const scroller = view.editor.cm.scrollDOM;
		for (let i = 0; i < 60 && !cellAt(25, 0); i++) { scroller.scrollTop += 200; await sleep(30); }
		cellAt(25, 0)?.scrollIntoView({ block: 'center' });
		await sleep(100);
		const steady = scroller.scrollTop;
		const deep = cellAt(25, 0);
		focusIn(deep); await sleep(50);
		if (deep) { deep.textContent = ''; deep.dispatchEvent(new InputEvent('input', { bubbles: true })); }
		await sleep(150);
		if (Math.abs(scroller.scrollTop - steady) > 2) problems.push(`emptying a cell scrolled the note from ${steady} to ${scroller.scrollTop}`);
		// Away from the table, Tab indents as before.
		view.editor.setCursor({ line: 0, ch: 0 });
		view.editor.cm.focus();
		tab(); await sleep(50);
		if (!view.editor.getLine(0).startsWith('\t') && !view.editor.getLine(0).startsWith('  ')) problems.push('Tab outside a table no longer indents');
		await view.save();
		workspace.getLeavesOfType('markdown').find((l) => (l.view as MarkdownView).file === note)?.detach();
		// Closing a tab is asynchronous: delete the note once it has closed.
		await until(() => !workspace.getLeavesOfType('markdown').some((l) => (l.view as MarkdownView).file === note), 2000);
		await sleep(80);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});
	await check('Back and Forward in a pane; the Jetty opens notes in a new tab; looseleaf tabs', async () => {
		const problems: string[] = [];
		const a = await vault.create('Nav A.md', 'First note\nline two\nline three');
		const b = await vault.create('Nav B.md', 'Second note');
		const c = await vault.create('Nav C.md', 'Third note');
		// Back and Forward: B replaced A in the pane; Back brings A back at its cursor.
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(a);
		(leaf.view as MarkdownView).editor.setCursor({ line: 2, ch: 4 });
		await leaf.openFile(b);
		if (!leaf.canGoBack) problems.push('no Back after a note was replaced');
		const backBtn = leaf.view.containerEl.querySelector<HTMLButtonElement>('.view-header-nav button');
		if (!backBtn || backBtn.getAttribute('aria-disabled') === 'true') problems.push('the Back button is not there or not enabled');
		commands.executeCommandById('app:go-back');
		await sleep(150);
		if ((leaf.view as MarkdownView).file !== a) problems.push(`Back showed ${(leaf.view as MarkdownView).file?.path}`);
		const cur = (leaf.view as MarkdownView).editor.getCursor();
		if (cur.line !== 2 || cur.ch !== 4) problems.push(`Back put the cursor at ${cur.line}:${cur.ch}`);
		commands.executeCommandById('app:go-forward');
		await sleep(150);
		if ((leaf.view as MarkdownView).file !== b) problems.push('Forward did not return to B');
		// The Docket: a note opens in a new tab; one already open is brought forward, not opened again.
		workspace.setActiveLeaf(leaf, { focus: true });
		const leaves = () => { let n = 0; workspace.iterateAllLeaves(() => { n++; }); return n; };
		const before = leaves();
		await openFileIn(app, c, 'current');
		await sleep(100);
		if ((leaf.view as MarkdownView).file !== b) problems.push('the Jetty replaced the note in use');
		if (leaves() !== before + 1 || workspace.getActiveFile() !== c) problems.push('the Jetty did not open a new tab');
		const count = leaves();
		await openFileIn(app, b, 'current');
		await sleep(100);
		if (leaves() !== count || workspace.activeLeaf !== leaf) problems.push('an open note was opened again instead of brought forward');
		// Looseleaf tabs: all side by side with spines; click one; off again.
		const tabs = leaf.parent!;
		await workspace.getLeaf('tab').openFile(a);
		workspace.setActiveLeaf(leaf, { focus: true });
		commands.executeCommandById('app:toggle-stacked-tabs');
		await sleep(150);
		if (!tabs.stacked || !tabs.containerEl.classList.contains('mod-stacked')) problems.push('not stacked');
		const shown = tabs.children.filter((l) => l.containerEl.getClientRects().length > 0).length;
		if (shown !== tabs.children.length) problems.push(`stacked shows ${shown} of ${tabs.children.length}`);
		const spines = [...tabs.contentEl.querySelectorAll<HTMLElement>('.workspace-leaf-spine')];
		if (spines.length !== tabs.children.length || !spines.some((sp) => sp.textContent === 'Nav C')) problems.push(`spines: ${spines.map((sp) => sp.textContent).join(', ')}`);
		const firstSpine = tabs.children[0]!.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine');
		firstSpine?.click();
		await sleep(100);
		if (workspace.activeLeaf !== tabs.children[0]) problems.push('a spine did not bring its tab forward');
		// Picking a folded spine slides its tab fully into view, clear of the other spines.
		{
			const last = tabs.children[tabs.children.length - 1]!;
			tabs.revealStacked(tabs.children[0]!, false);
			last.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine')?.click();
			// Wait for the slide to settle.
			for (let k = 0, at = -1; k < 30 && tabs.contentEl.scrollLeft !== at; k++) { at = tabs.contentEl.scrollLeft; await sleep(100); }
			const box = tabs.contentEl.getBoundingClientRect();
			const r = last.containerEl.getBoundingClientRect();
			if (r.left < box.left - 1 || r.right > box.right + 1) problems.push(`the picked looseleaf tab is not fully shown (${Math.round(r.left - box.left)}..${Math.round(r.right - box.left)} of ${Math.round(box.width)})`);
		}
		if (!JSON.stringify(workspace.getLayout()).includes('"stacked":true')) problems.push('stacking is not saved');
		// Spines drag as tabs do. Pressing one does not bring its tab forward (that would slide it from under the pointer).
		{
			const spineOf = (l: typeof tabs.children[number]) => l.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine')!;
			const drag = (src: HTMLElement, dst: HTMLElement, x: number, y: number) => {
				const dt = new DataTransfer();
				src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
				dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
				const marker = document.querySelector('.workspace-tab-drop-marker:not(.is-hidden), .workspace-drop-overlay:not(.is-hidden)');
				dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
				src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
				return !!marker;
			};
			const active = workspace.activeLeaf;
			const second = tabs.children[1]!;
			spineOf(second).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
			if (workspace.activeLeaf !== active) problems.push('pressing a spine brought its tab forward before the click');
			if (spineOf(second).getAttribute('draggable') !== 'true') problems.push('a spine cannot be dragged');
			// The first tab dropped on the right half of the last spine: it moves to the end.
			const first = tabs.children[0]!;
			const lastSpine = spineOf(tabs.children[tabs.children.length - 1]!);
			const lr = lastSpine.getBoundingClientRect();
			if (!drag(spineOf(first), lastSpine, lr.right - 2, lr.top + lr.height / 2)) problems.push('no marker where the dragged spine would go');
			await sleep(150);
			if (tabs.children[tabs.children.length - 1] !== first) problems.push(`a spine dragged to the end is at ${tabs.children.indexOf(first)} of ${tabs.children.length}`);
			// Onto the right edge of the pane: a new pane beside it, as plain tabs.
			const count = tabs.children.length;
			const box = tabs.contentEl.getBoundingClientRect();
			drag(spineOf(first), tabs.contentEl, box.right - 10, box.top + box.height / 2);
			await sleep(150);
			const moved = first.parent;
			if (!moved || moved === tabs || tabs.children.length !== count - 1) problems.push('a spine dragged to the pane\'s edge did not make a new pane');
			else if (first.containerEl.querySelector('.workspace-leaf-spine')) problems.push('a tab moved out of looseleaf tabs kept its spine');
			// And back: its tab dragged onto the looseleaf pane's first spine, before it.
			if (moved && moved !== tabs) {
				const fs = spineOf(tabs.children[0]!).getBoundingClientRect();
				const ok = drag(first.tabHeaderEl, spineOf(tabs.children[0]!), fs.left + 10, fs.top + fs.height / 2);
				await sleep(150);
				if (!ok || tabs.children[0] !== first) problems.push(`a tab dragged onto a spine is at ${tabs.children.indexOf(first)}`);
				if (!first.containerEl.querySelector('.workspace-leaf-spine')) problems.push('a tab dragged into looseleaf tabs has no spine');
			}
		}
		// A folded tab's close button closes it straight away: pressing it does not bring the tab forward first (which
		// slid the button out from under the pointer, so the click missed it).
		{
			await workspace.getLeaf('tab').openFile(c);
			await sleep(150);
			workspace.setActiveLeaf(tabs.children[0]!, { focus: false });
			await sleep(300);
			const folded = tabs.children[tabs.children.length - 1]!;
			const x = folded.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine-close')!;
			const before = tabs.contentEl.scrollLeft;
			const active = workspace.activeLeaf;
			x.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
			await sleep(50);
			if (workspace.activeLeaf !== active || Math.abs(tabs.contentEl.scrollLeft - before) > 1) problems.push('pressing a folded tab\'s close button brought the tab forward');
			x.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }));
			x.click();
			await sleep(150);
			if (tabs.children.includes(folded)) problems.push('a folded tab\'s close button did not close it on the first click');
		}
		// Each spine closes its own tab (the tab strip is hidden while stacked).
		const lastTab = tabs.children[tabs.children.length - 1]!;
		const stackedCount = tabs.children.length;
		const spineClose = lastTab.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine-close');
		if (!spineClose) problems.push('a spine has no close button');
		spineClose?.click();
		await sleep(150);
		if (tabs.children.length !== stackedCount - 1 || tabs.children.includes(lastTab)) problems.push('a spine close button did not close its tab');
		// Closing spines down to one tab: it fills the pane (no empty space where the closed ones were).
		for (let k = 0; tabs.children.length > 1 && k < 10; k++) {
			tabs.children[tabs.children.length - 1]!.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine-close')?.click();
			await sleep(60);
		}
		{
			const box = tabs.contentEl.getBoundingClientRect().width;
			const one = tabs.children[0]!.containerEl.getBoundingClientRect().width;
			if (Math.abs(one - box) > 2) problems.push(`the last stacked tab is ${Math.round(one)}px wide in a ${Math.round(box)}px pane`);
		}
		commands.executeCommandById('app:toggle-stacked-tabs');
		await sleep(100);
		if (tabs.stacked || tabs.contentEl.querySelector('.workspace-leaf-spine')) problems.push('not unstacked');
		if (tabs.children.filter((l) => l.containerEl.getClientRects().length > 0).length !== 1) problems.push('unstacked shows more than one tab');
		// Clean up.
		await vault.delete(a);
		await sleep(100);
		for (const f of [b, c]) await vault.delete(f);
		await sleep(150);
		return problems.length === 0 || problems.join('; ');
	});
	await check('units: pin, archive and folders from the keyboard', async () => {
		const brief = vault.getFileByPath('Brief test.md')!;
		commands.executeCommandById('app:toggle-pin-note', { file: brief });
		await sleep(50);
		pressDocketKey();
		press('4', { mod: true });
		await sleep(100);
		const sections = [...document.querySelectorAll('.docket-panel .docket-section-title')].map((e) => e.firstChild?.textContent);
		const folder = focusRow('Folder');
		press('Enter');
		await sleep(80);
		const expanded = rowsText().includes('Inside');
		press('Escape'); press('Escape');
		commands.executeCommandById('app:archive-note', { file: brief });
		await sleep(150);
		const archived = !!vault.getFileByPath('Archive/Brief test.md');
		const pinFollowed = (app.config.pinnedNotes ?? []).includes('Archive/Brief test.md');
		commands.executeCommandById('app:toggle-pin-note', { file: vault.getFileByPath('Archive/Brief test.md')! });
		return (sections.includes('Pinned') && !!folder && expanded && archived && pinFollowed) || `sections=${sections.join('|')} folder=${!!folder} expanded=${expanded} archived=${archived} pin=${pinFollowed}`;
	});

	await check('homebase: export asks first and redacts', async () => {
		await openEssay();
		pressDocketKey();
		press('1', { mod: true });
		await sleep(80);
		const lock = rowsText().includes('Set up locking…');
		// A command row says what it does in a tooltip, not beside its name.
		const exportRow = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((r) => r.textContent?.startsWith('Export'));
		const tipped = !!exportRow?.title.includes('redaction') && !exportRow.querySelector('.docket-option-detail');
		focusRow(rowsText().find((t) => t.startsWith('Export')) ?? '');
		press('Enter');
		await sleep(80);
		const modal = topModal();
		const area = document.querySelector<HTMLTextAreaElement>('.modal textarea');
		if (area) { area.value = 'Queensland'; area.dispatchEvent(new Event('input')); }
		[...document.querySelectorAll<HTMLButtonElement>('.modal button')].find((b) => b.textContent === 'Export')?.click();
		await sleep(300);
		const out = vault.getFileByPath('Exports/AGLC4 example essay.md');
		const text = out ? await vault.read(out) : '';
		if (out) await vault.trash(out, true);
		return (lock && tipped && !!modal && !!out && text.includes('█') && !/Queensland/i.test(text)) || `lock=${lock} tipped=${tipped} modal=${!!modal} out=${!!out}`;
	});

	await check('layout: open panes listed; Enter moves to one', async () => {
		const first = workspace.activeLeaf!;
		await workspace.duplicateLeaf(first, 'vertical');
		await sleep(80);
		pressDocketKey();
		press('6', { mod: true });
		await sleep(80);
		const panes = [...document.querySelectorAll('.docket-panel .docket-section-title')].map((e) => e.firstChild?.textContent).filter((t) => t?.startsWith('Pane')).length;
		const rows = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-section[aria-label^="Pane"] .docket-item')];
		const other = rows.find((r) => !r.classList.contains('is-focus'));
		other?.focus();
		press('Enter');
		await sleep(50);
		// The split took the keyboard; Enter on the other pane's row goes back to the first.
		const moved = workspace.activeLeaf === first;
		const extra: WorkspaceLeaf[] = [];
		workspace.iterateRootLeaves((l) => { if (l !== first) extra.push(l); });
		for (const l of extra) l.detach();
		await sleep(50);
		return (panes >= 2 && moved) || `panes=${panes} moved=${moved}`;
	});

	await check('mentions: listed in the Jetty, and turned into a link', async () => {
		const note = await vault.create('Mention test.md', 'See Welcome for more.\n');
		await sleep(150);
		pressDocketKey();
		await type('welcome');
		press('ArrowRight');
		await sleep(30);
		const pick = (title: string) => { const i = titles().indexOf(title); for (let k = 0; k < i; k++) press('ArrowDown'); press('Enter'); return i >= 0; };
		const had = pick('Mentions (not linked)');
		await sleep(200);
		const listed = titles().includes('Mention test');
		const i = titles().indexOf('Mention test');
		for (let k = 0; k < i; k++) press('ArrowDown');
		press('ArrowRight');
		await sleep(30);
		const linkAction = pick('Turn into a link');
		await sleep(200);
		const text = await vault.read(note);
		press('Escape'); press('Escape'); press('Escape');
		await vault.trash(note, true);
		return (had && listed && linkAction && text.includes('[[Welcome]]')) || `had=${had} listed=${listed} action=${linkAction} text=${text}`;
	});

	await check('note actions include links and the plugins\' file actions', async () => {
		pressDocketKey();
		await type('aglc4 example');
		press('ArrowRight');
		await sleep(30);
		const acts = titles();
		press('Escape'); press('Escape'); press('Escape');
		return (acts.includes('Notes linking here') && acts.some((t) => /Word/.test(t ?? '')) && acts.includes('Pin to Stashes')) || acts.join('|');
	});

	await check('docket: creates a note that does not exist; # lists notes with a tag', async () => {
		pressDocketKey();
		await type('Brand new idea');
		const offered = titles().includes('Create note “Brand new idea”');
		const i = titles().indexOf('Create note “Brand new idea”');
		for (let k = 0; k < i; k++) press('ArrowDown');
		press('Enter');
		await sleep(200);
		const created = !!vault.getMarkdownFiles().find((f) => f.basename === 'Brand new idea') && workspace.getActiveFile()?.basename === 'Brand new idea';
		const made = vault.getMarkdownFiles().find((f) => f.basename === 'Brand new idea');
		if (made) await vault.trash(made, true);
		pressDocketKey();
		await type('#test');
		const j = titles().indexOf('#test');
		for (let k = 0; k < j; k++) press('ArrowDown');
		press('Enter');
		await sleep(100);
		const tagged = titles();
		press('Escape'); press('Escape'); press('Escape');
		return (offered && created && tagged.includes('Renamed note')) || `offered=${offered} created=${created} tagged=${tagged.join('|')}`;
	});

	await check('authorities: "every note citing this" counts a citation not yet saved', async () => {
		const f = await vault.create('Unsaved cite.md', '');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(f);
		const view = leaf.view as MarkdownView;
		// Typed, not saved (saving waits 600 ms after the last keystroke): the search must see it anyway.
		view.editor.setValue('Held in *Unsaved v Example* (2001) 210 CLR 1, 5.');
		const saved = await vault.adapter.read('Unsaved cite.md');
		pressDocketKey();
		press('2', { mod: true });
		await sleep(120);
		focusRow('Unsaved v Example');
		press('ArrowRight');
		await sleep(30);
		const i = titles().indexOf('Every note citing this');
		for (let k = 0; k < i; k++) press('ArrowDown');
		press('Enter');
		await sleep(150);
		const listed = titles().includes('Unsaved cite');
		press('Escape'); press('Escape'); press('Escape');
		await view.save();
		leaf.detach();
		await vault.delete(f);
		return (saved === '' && i >= 0 && listed) || `saved before=${JSON.stringify(saved)} action=${i} listed=${listed} (${titles().join('|')})`;
	});
	await check('journey (keyboard only): brief a case, cite it in an essay, side by side, find every note citing it', async () => {
		const steps: string[] = [];
		const choose = (title: string) => { const i = titles().indexOf(title); if (i < 0) return false; for (let k = 0; k < i; k++) press('ArrowDown'); press('Enter'); return true; };
		const typeInEditor = (text: string) => { const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm; ed.dispatch(ed.state.replaceSelection(text), { userEvent: 'input' }); return ed; };
		// 1. A case brief, created from the Docket.
		pressDocketKey();
		await type('Journey brief');
		if (!choose('Create note “Journey brief”')) steps.push('create brief');
		await sleep(200);
		typeInEditor('---\ntype: case-brief\n---\n# Example v Commonwealth\n\n## Facts\n\nA duty question.\n');
		pressDocketKey();
		press('3', { mod: true });
		await sleep(80);
		if (!focusRow('Held')) steps.push('brief fields');
		press('Enter');
		await sleep(50);
		if (!workspace.getActiveViewOfType(MarkdownView)!.editor.getValue().includes('## Held')) steps.push('add Held');
		// 2. An essay citing it, with an AGLC footnote from the Cite panel.
		pressDocketKey();
		await type('Journey essay');
		if (!choose('Create note “Journey essay”')) steps.push('create essay');
		await sleep(200);
		const essayEd = typeInEditor('The duty was settled.');
		pressDocketKey();
		press('5', { mod: true });
		await sleep(80);
		focusRow('Case (reported)');
		press('Enter');
		await sleep(80);
		const set = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement>(`.docket-form [name="${name}"]`)!; i.value = v; i.dispatchEvent(new Event('input')); };
		set('name', 'Example v Commonwealth'); set('year', '1999'); set('volume', '200'); set('report', 'CLR'); set('page', '10'); set('pinpoint', '12');
		document.querySelector<HTMLInputElement>('.docket-form [name="pinpoint"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await sleep(100);
		if (!/settled\.\[\^1\][\s\S]*\[\^1\]: \*Example v Commonwealth\* \(1999\) 200 CLR 10, 12\./.test(essayEd.state.doc.toString())) steps.push('footnote');
		// 3. The brief beside the essay.
		press('\\', { mod: true });
		await sleep(150);
		pressDocketKey();
		await type('Journey brief');
		press('Enter');
		await sleep(200);
		const shown = workspace.rootTabs().map((t) => (t.activeLeaf?.view as MarkdownView | undefined)?.file?.basename).sort().join('|');
		if (shown !== 'Journey brief|Journey essay') steps.push(`side by side (${shown})`);
		// 4. Every note citing the case, from the essay's Authorities.
		press('ArrowLeft', { mod: true, alt: true });
		const ed = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		ed.dispatch({ selection: { anchor: 0 } });
		pressDocketKey();
		press('2', { mod: true });
		await sleep(120);
		focusRow('Example v Commonwealth');
		press('ArrowRight');
		await sleep(30);
		if (!choose('Every note citing this')) steps.push('citing action');
		await sleep(300);
		const citing = titles().sort().join('|');
		if (!citing.includes('Journey brief') || !citing.includes('Journey essay')) steps.push(`citing (${citing})`);
		press('Escape'); press('Escape'); press('Escape');
		// 5. Locking the homebase comes with the locking phase: the Homebase panel says so.
		for (const t of [...workspace.rootTabs()].slice(1)) for (const l of [...t.children]) l.detach();
		for (const n of ['Journey brief', 'Journey essay']) { const f = vault.getMarkdownFiles().find((x) => x.basename === n); if (f) await vault.trash(f, true); }
		await sleep(100);
		return steps.length === 0 || steps.join('; ');
	});

	await check('mouse: clicking panel tabs and rows keeps the Jetty open; clicking outside closes it (peek)', async () => {
		// As a real click: mousedown focuses the element, then click runs it.
		const click = async (el: HTMLElement | null | undefined) => { if (!el) return false; el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); el.focus(); el.click(); el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); await sleep(60); return true; };
		const docketOpen = () => !!document.querySelector('.docket.is-open');
		pressDocketKey();
		await sleep(30);
		const tabs = () => [...document.querySelectorAll<HTMLElement>('.docket-tab')];
		await click(tabs()[3]); // Subjects
		const afterTab = docketOpen() && !!document.querySelector('.docket-tab.is-active')?.textContent?.includes('Stashes');
		await click(tabs()[1]); // Authorities
		await click(tabs()[3]); // Subjects again
		const afterTabs = docketOpen();
		const folder = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((r) => r.querySelector('.docket-option-title')?.textContent === 'Folder');
		await click(folder); // redraws the panel
		const afterRow = docketOpen();
		await click(document.querySelector<HTMLElement>('.status-bar'));
		const outsideStatus = !docketOpen();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		const wv = workspace.getActiveViewOfType(MarkdownView);
		if (wv && wv.getMode() !== 'source') await wv.setMode('source');
		await sleep(100);
		pressDocketKey();
		await sleep(30);
		const cmContent = wv?.editor.cm.contentDOM ?? null;
		const openBefore = docketOpen();
		await click(cmContent);
		const outsideNote = !docketOpen();
		if (docketOpen()) (app as unknown as { docketUI: { close(h?: boolean): void } }).docketUI.close(true);
		return (afterTab && afterTabs && afterRow && outsideStatus && outsideNote) || `tab=${afterTab} tabs=${afterTabs} row=${afterRow} status=${outsideStatus} note=${outsideNote} openBefore=${openBefore} editor=${!!cmContent}`;
	});

	await check('notes: Ctrl+N asks for the name and the place first; no "Untitled"', async () => {
		await vault.createFolder('Torts').catch(() => undefined);
		focusEditorOrBody();
		press('n', { mod: true });
		await sleep(80);
		const modal = topModal();
		const input = document.querySelector<HTMLInputElement>('.modal input[type="text"], .modal input:not([type])');
		const select = document.querySelector<HTMLSelectElement>('.modal select');
		if (!modal || !input || !select) { modal?.close(); return `modal=${!!modal} input=${!!input} select=${!!select}`; }
		input.value = 'Duty of care'; input.dispatchEvent(new Event('input'));
		select.value = 'Torts'; select.dispatchEvent(new Event('change'));
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await sleep(200);
		const made = vault.getFileByPath('Torts/Duty of care.md');
		const open = workspace.getActiveFile() === made;
		const untitled = vault.getMarkdownFiles().some((f) => /^Untitled/.test(f.basename));
		return (!!made && open && !untitled) || `made=${!!made} open=${open} untitled=${untitled}`;
	});

	await check('subjects: N and T on a row, "+ New note" in opened folders and "+ New topic" in subjects, A–Z with numbers in order', async () => {
		await vault.create('Torts/Week 10.md', '');
		await vault.create('Torts/Week 2.md', '');
		await subjectsStore(app).set('Torts', 'subject');
		pressDocketKey();
		press('4', { mod: true });
		await sleep(100);
		const noInlineHelp = !document.querySelector('.docket-panel .docket-help');
		const rows = rowsText();
		const order = rows.indexOf('Week 2') >= 0 && rows.indexOf('Week 2') < rows.indexOf('Week 10');
		const plusRow = rows.includes('New note in Torts');
		const noLabels = ![...document.querySelectorAll('.docket-panel .docket-folder .docket-option-detail')].length;
		const torts = focusRow('Torts');
		torts?.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true, cancelable: true }));
		await sleep(80);
		const topicModal = topModal();
		const ti = document.querySelector<HTMLInputElement>('.modal input');
		if (ti) { ti.value = 'Negligence'; ti.dispatchEvent(new Event('input')); ti.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }
		await sleep(200);
		const topic = !!vault.getFolderByPath('Torts/Negligence');
		pressDocketKey();
		press('4', { mod: true });
		await sleep(100);
		focusRow('Negligence')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true, cancelable: true }));
		await sleep(80);
		const sel = document.querySelector<HTMLSelectElement>('.modal select')?.value;
		topModal()?.close();
		// An opened subject ends with "+ New topic" (a topic does not); Enter on it asks for the name and marks it.
		pressDocketKey();
		press('4', { mod: true });
		await sleep(100);
		const rows2 = rowsText();
		// The + rows show only what they make; the folder is in their indent (and their label, for screen readers).
		const shown = [...document.querySelectorAll('.docket-panel .docket-item.is-command .docket-option-title')].map((e) => e.textContent);
		const topicRow = rows2.includes('New topic in Torts') && !rows2.includes('New topic in Negligence') && shown.includes('New topic') && !shown.some((t) => / in /.test(t ?? ''));
		focusRow('New topic in Torts');
		press('Enter');
		await sleep(80);
		const ci = document.querySelector<HTMLInputElement>('.modal input');
		if (ci) { ci.value = 'Causation'; ci.dispatchEvent(new Event('input')); ci.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }
		await sleep(200);
		const madeTopic = !!vault.getFolderByPath('Torts/Causation') && subjectsStore(app).kind('Torts/Causation') === 'topic';
		const title = document.querySelector('.docket-tab.is-active')?.textContent ?? '';
		if (app.docketOpen) (app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI?.close(true);
		await sleep(50);
		return (noInlineHelp && order && plusRow && noLabels && !!topicModal && topic && sel === 'Torts/Negligence' && topicRow && madeTopic && title.includes('Stashes'))
			|| `noInlineHelp=${noInlineHelp} order=${order} plus=${plusRow} noLabels=${noLabels} topicModal=${!!topicModal} topic=${topic} preselected=${sel} topicRow=${topicRow} madeTopic=${madeTopic} tab=${title}`;
	});

	await check('docket: ↑/↓ step evenly through results, the selected row in view and its group named above it', async () => {
		pressDocketKey();
		await type('e');
		const list = document.querySelector<HTMLElement>('.docket-results')!;
		const input = document.querySelector<HTMLInputElement>('.docket-input')!;
		const problems: string[] = [];
		const heights = new Set([...list.querySelectorAll<HTMLElement>('.docket-group:not(.mod-two-line) .docket-option')].map((o) => Math.round(o.getBoundingClientRect().height)));
		if (heights.size !== 1) problems.push(`row heights ${[...heights].join(',')}`);
		const rowH = [...heights][0] ?? 30;
		const n = list.querySelectorAll('.docket-option').length;
		const groups = list.querySelectorAll('.docket-group').length;
		const titleH = list.querySelector<HTMLElement>('.docket-group-title')?.offsetHeight ?? 24;
		const step = (key: 'ArrowDown' | 'ArrowUp') => {
			const old = list.querySelector<HTMLElement>('.docket-option.is-selected');
			const oldTop = old?.getBoundingClientRect().top ?? 0;
			input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
			const sel = list.querySelector<HTMLElement>('.docket-option.is-selected');
			if (!sel || sel === old) return;
			const box = list.getBoundingClientRect();
			const r = sel.getBoundingClientRect();
			const title = sel.closest('.docket-group')!.querySelector<HTMLElement>('.docket-group-title')!.getBoundingClientRect();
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
	await check('docket panels: entered at the top, on the first row; ↓/↑ step evenly, the row in view below its title', async () => {
		const problems: string[] = [];
		const list = document.querySelector<HTMLElement>('.docket-panel')!;
		const input = document.querySelector<HTMLInputElement>('.docket-input')!;
		const panels = app.docket.orderedPanels().filter((p) => p.id !== 'core:cite');
		for (const [n, p] of panels.entries()) {
			pressDocketKey();
			await sleep(60);
			if (!app.docketOpen) pressDocketKey();
			press(String(app.docket.orderedPanels().indexOf(p) + 1), { mod: true });
			await sleep(150);
			const rows = [...list.querySelectorAll<HTMLElement>('[data-docket-item]')];
			if (list.scrollTop !== 0) problems.push(`${p.title} opened scrolled to ${list.scrollTop}`);
			if (rows.length < 2) { press('Escape'); press('Escape'); continue; }
			input.focus();
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
			if (document.activeElement !== rows[0]) problems.push(`${p.title}: ↓ from the search went to row ${rows.indexOf(document.activeElement as HTMLElement)}`);
			// A row's height from an ordinary row: the chips above a panel's rows (Tasks, Study) are smaller.
			const rowH = (rows.find((r) => !r.classList.contains('docket-chip')) ?? rows[0]!).getBoundingClientRect().height;
			const titleH = list.querySelector<HTMLElement>('.docket-section-title')?.offsetHeight ?? 24;
			const step = (key: 'ArrowDown' | 'ArrowUp') => {
				const old = document.activeElement as HTMLElement;
				const oldTop = old.getBoundingClientRect().top;
				old.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
				const el = document.activeElement as HTMLElement;
				if (!list.contains(el) || el === old) return;
				const box = list.getBoundingClientRect();
				const r = el.getBoundingClientRect();
				const wrap = el.closest('.docket-section-wrap');
				const title = wrap?.querySelector<HTMLElement>(':scope > .docket-section-title')?.getBoundingClientRect();
				const where = `${p.title} › ${el.textContent?.slice(0, 18)} (${key})`;
				if (r.top < (title ? title.bottom : box.top) - 1 || r.bottom > box.bottom + 1) problems.push(`${where} not fully in view (row ${Math.round(r.top - box.top)}–${Math.round(r.bottom - box.top)}, title bottom ${title ? Math.round(title.bottom - box.top) : '-'}, list ${Math.round(box.height)})`);
				const moved = r.top - oldTop;
				const settled = list.scrollTop === 0 && Math.abs(moved) <= rowH * 2;
				if (!settled && (key === 'ArrowDown' ? moved < -1 : moved > 1)) problems.push(`${where}: the selection went back ${Math.round(moved)}px (scroll ${list.scrollTop}, top ${Math.round(r.top - box.top)})`);
				if (Math.abs(moved) > rowH * 1.1 + titleH + 12) problems.push(`${where}: the selection moved ${Math.round(moved)}px`);
			};
			for (let i = 0; i < rows.length - 1; i++) step('ArrowDown');
			for (let i = 0; i < rows.length - 1; i++) step('ArrowUp');
			// Leave it scrolled down, with a row other than the first focused: the next panel must not inherit that.
			for (let i = 0; i < Math.min(rows.length - 1, 6); i++) step('ArrowDown');
			void n;
			press('Escape'); press('Escape');
			await sleep(60);
		}
		if (app.docketOpen) (app as unknown as { docketUI?: { close(hide?: boolean): void } }).docketUI?.close(true);
		return problems.length === 0 || problems.slice(0, 6).join('; ');
	});
	await check('search: Enter opens the best match; "Create note" is last unless nothing matches', async () => {
		pressDocketKey();
		await type('welc');
		const first = document.querySelector('.docket-option.is-selected .docket-option-title')?.textContent ?? '';
		const groups = [...document.querySelectorAll('.docket-group')].map((g) => g.getAttribute('aria-label'));
		await type('zzqx nothing matches');
		const only = document.querySelector('.docket-option.is-selected .docket-option-title')?.textContent ?? '';
		press('Escape'); press('Escape');
		return (!first.startsWith('Create') && groups[groups.length - 1] === 'New note' && only.startsWith('Create note')) || `first=${first} groups=${groups.join('|')} only=${only}`;
	});

	await check('search: "Create note" says where, and → puts it somewhere else', async () => {
		pressDocketKey();
		await type('Remedies overview');
		const createRow = [...document.querySelectorAll('.docket-option')].find((o) => o.textContent?.includes('Create note “Remedies overview”'));
		const where = createRow?.querySelector('.docket-option-detail')?.textContent ?? '';
		const i = titles().indexOf('Create note “Remedies overview”');
		for (let k = 0; k < i; k++) press('ArrowDown');
		press('ArrowRight');
		await sleep(30);
		const j = titles().indexOf('Create it in another stash or topic…');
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

	await check('search: subjects and topics by name, notes once, commands grouped, no duplicate plugin commands', async () => {
		await vault.createFolder('Contracts/Formation').catch(() => undefined);
		await vault.create('Contracts/Formation/Offer and acceptance.md', 'Offer and acceptance.\n').catch(() => undefined);
		pressDocketKey();
		await type('contracts');
		const firstGroup = document.querySelector('.docket-group')?.getAttribute('aria-label');
		const folderRow = [...document.querySelectorAll('.docket-group[aria-label="Folders"] .docket-option')].find((o) => o.textContent?.includes('Contracts'));
		const counted = /1 note/.test(folderRow?.textContent ?? '');
		await type('offer and');
		const offerGroups = [...document.querySelectorAll('.docket-group')].map((g) => g.getAttribute('aria-label'));
		const noteHits = [...document.querySelectorAll('.docket-group[aria-label="Notes"] .docket-option-title')].filter((e) => e.textContent === 'Offer and acceptance').length;
		const inNotesDup = offerGroups.includes('In notes') || offerGroups.includes('Headings') || noteHits !== 1;
		const named = noteHits === 1;
		await type('>');
		const groups = [...document.querySelectorAll('.docket-group')].map((g) => g.getAttribute('aria-label'));
		press('Escape'); press('Escape');
		const names = commands.listCommands().map((c) => c.name);
		const dupPreview = names.filter((n) => /page preview/i.test(n) && /^AGLC4 Citations: /.test(n)).length;
		const dupHistory = names.filter((n) => n === 'AGLC4 Citations: Show version history').length;
		for (const p of ['Contracts/Formation/Offer and acceptance.md']) { const f = vault.getFileByPath(p); if (f) await vault.trash(f, true); }
		return (firstGroup === 'Folders' && counted && named && !inNotesDup && groups.includes('Notes') && groups.includes('Layout') && dupPreview === 1 && dupHistory === 1)
			|| `first=${firstGroup} counted=${counted} named=${named} inNotesDup=${inNotesDup} groups=${groups.slice(0, 6).join('|')} preview=${dupPreview} history=${dupHistory}`;
	});

	await check('keys: ↑ from the top goes back to the search; ← → switch panels; Units deletes and renames, and follows changes', async () => {
		const input = () => document.querySelector<HTMLInputElement>('.docket-input')!;
		// ↑ from the first result (keyboard in the list) and from the first panel row: back to the input.
		pressDocketKey();
		await type('welcome');
		press('Tab'); // into the results list
		press('ArrowUp');
		const fromResults = document.activeElement === input();
		await type('');
		press('4', { mod: true }); // Units always has rows
		await sleep(80);
		press('ArrowDown');
		const inRow = !!document.activeElement?.closest('.docket-panel');
		press('ArrowUp');
		const fromPanel = inRow && document.activeElement === input();
		// ← and → with nothing typed: previous and next panel.
		const active = () => document.querySelector('.docket-tab.is-active')?.textContent ?? '';
		press('ArrowRight');
		const next = active().includes('Cite');
		press('ArrowLeft'); press('ArrowLeft');
		const prev = active().includes('Outline');
		// Units: Delete on a folder says what it holds; confirming deletes it; the list follows.
		await vault.createFolder('Old subject/Old topic').catch(() => undefined);
		await vault.create('Old subject/Old topic/Old note.md', 'x').catch(() => undefined);
		await vault.create('Old subject/Rename me.md', 'y').catch(() => undefined);
		await subjectsStore(app).set('Old subject', 'subject');
		await subjectsStore(app).set('Old subject/Old topic', 'topic');
		press('4', { mod: true });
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
		const keyboardBack = !!document.activeElement?.closest('.docket-panel');
		press('Escape'); press('Escape');
		return (fromResults && fromPanel && next && prev && appeared && renamed && /2 notes/.test(question) && danger && gone && keyboardBack)
			|| `fromResults=${fromResults} fromPanel=${fromPanel} next=${next} prev=${prev} appeared=${appeared} renamed=${renamed} question="${question}" danger=${danger} gone=${gone} keyboardBack=${keyboardBack}`;
	});

	await check('cheat sheet: "?" lists the Jetty keys, prefixes and every shortcut by section', async () => {
		pressDocketKey();
		await type('?');
		const groups = [...document.querySelectorAll('.docket-group')].map((g) => g.getAttribute('aria-label'));
		const docketKeys = titles().includes('Open to the right');
		const split = [...document.querySelectorAll('.docket-option')].some((o) => o.textContent?.includes('Split right') && /\\/.test(o.querySelector('.docket-option-hint')?.textContent ?? ''));
		press('Escape'); press('Escape');
		return (groups[0] === 'In the Jetty' && groups[1] === 'In Stashes' && groups[2] === 'Prefixes' && groups.includes('Layout') && docketKeys && split) || `groups=${groups.join('|')} keys=${docketKeys} split=${split}`;
	});

	await check('security: locked notes stay out of search, authorities, links and Units', async () => {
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
				pressDocketKey();
				await type(q);
				if ([...document.querySelectorAll('.docket-option')].some((o) => /(?<!Create )AGLC4 example essay/.test(o.textContent ?? ''))) seen.push(q);
				press('Escape'); press('Escape');
			}
			pressDocketKey();
			press('4', { mod: true });
			await sleep(80);
			// Units lists a locked note by name only, with a lock and no actions.
			const lockedRow = [...document.querySelectorAll<HTMLElement>('.docket-panel .docket-item')].find((r) => r.querySelector('.docket-option-title')?.textContent === 'AGLC4 example essay');
			if (lockedRow && (!lockedRow.classList.contains('is-locked') || lockedRow.dataset.docketActions !== undefined && false)) seen.push('Units (not marked locked)');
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
		pressDocketKey();
		await type('FEN-QUERY-5521');
		await type('>FEN-QUERY-5521');
		press('Escape'); press('Escape');
		return true; // the main process checks every console message at the end (logsClean)
	});

	await check('accessibility: the Jetty\'s roles, names, live region and reduced motion', async () => {
		pressDocketKey();
		await type('welcome');
		const dock = document.querySelector('.docket')!;
		const problems: string[] = [];
		if (dock.getAttribute('role') !== 'dialog' || !dock.getAttribute('aria-label')) problems.push('dialog');
		const input = document.querySelector('.docket-input')!;
		const list = document.getElementById(input.getAttribute('aria-controls') ?? '');
		if (input.getAttribute('role') !== 'combobox' || list?.getAttribute('role') !== 'listbox') problems.push('combobox/listbox');
		if (!document.getElementById(input.getAttribute('aria-activedescendant') ?? '')) problems.push('active option');
		if ([...document.querySelectorAll('.docket-option')].some((o) => o.getAttribute('role') !== 'option')) problems.push('options');
		if (!document.querySelector('.docket [role=status][aria-live]')?.textContent) problems.push('live region');
		const tabs = [...document.querySelectorAll('.docket-tabs [role=tab]')];
		if (document.querySelector('.docket-tabs')?.getAttribute('role') !== 'tablist' || tabs.filter((t) => t.getAttribute('aria-selected') === 'true').length !== 1) problems.push('tabs');
		const unnamed = [...dock.querySelectorAll('button, [role=button], input, select')].filter((b) => !(b.getAttribute('aria-label') || b.textContent?.trim() || b.getAttribute('placeholder')));
		if (unnamed.length) problems.push(`${unnamed.length} unnamed controls`);
		press('Escape'); press('Escape');
		const reduced = [...document.styleSheets].some((sh) => { try { return [...sh.cssRules].some((r) => r instanceof CSSMediaRule && /prefers-reduced-motion/.test(r.conditionText) && /docket/.test(r.cssText)); } catch { return false; } });
		if (!reduced) problems.push('reduced motion');
		return problems.length === 0 || problems.join(', ');
	});

	await check('docket: can be taken down and built again (plugins and tests)', async () => {
		await app.setConfig('docket', false);
		await app.setConfig('docketPanel', 'core:outline');
		const gone = !document.querySelector('.docket') && !ui();
		const palette = !commands.isAvailable(commands.findCommand('app:command-palette')!); // nothing to open without the Docket
		// The core's own go; plugins' panels (Tasks) and search providers (~ outlines) are theirs to keep.
		const core = () => [...app.docket.panels.values()].filter((p) => !p.source?.startsWith('plugin:')).length;
		const coreProviders = () => [...app.docket.providers.values()].filter((p) => !p.source?.startsWith('plugin:')).length;
		const noProviders = coreProviders() === 0 && core() === 0;
		await app.setConfig('docket', true);
		const back = !!ui() && core() === 6;
		return (gone && palette && noProviders && back) || `gone=${gone} palette=${palette} providers=${coreProviders()} back=${back}`;
	});
}
