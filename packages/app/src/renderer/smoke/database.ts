/**
 * Smoke checks: the Database plugin, in a tab and in notes.
 */
import { type App, MarkdownView, Platform, type TFile, type WorkspaceLeaf } from '@ragstone/api';
import { type CheckFn, namesCovered, sameSteps, sleep, until } from './harness';
import { input, jettyKit } from './jetty-kit';

/** Databases: tables, sorting, columns, Kanban, editing, new notes, keys, and databases in notes. */
export async function databaseChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace } = app;
	const { ui } = jettyKit(app);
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
			const cellEl = el.querySelector<HTMLElement>('td[data-col="file.name"]')!;
			const sticky = getComputedStyle(cellEl).position === 'sticky';
			const cell = () => el.querySelector<HTMLElement>('td[data-col="file.name"]')!.getBoundingClientRect().left;
			const start = cell();
			const moved: number[] = [];
			for (const x of [4, 12, 40]) { scroller.scrollLeft = x; await sleep(20); moved.push(Math.round(cell() - start)); }
			if (scroller.scrollLeft === 0) problems.push('the table did not scroll sideways');
			else if (sticky && moved.some((d) => d !== 0)) problems.push(`the names moved as the table scrolled: ${moved.join(', ')}px`);
			// Nothing scrolling past shows beside or through the names: not in the strip to their left, not on a row the
			// pointer is over, not on a name with the keyboard.
			if (sticky) problems.push(...await namesCovered(app, el, scroller, 'full'));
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
		// Scrolled sideways, a group's row stops at the table's edge as the others do: its label stays put, and nothing of
		// its band shows in the strip to the left of the names.
		{
			const scroller = el.querySelector<HTMLElement>('.database-scroll')!;
			const width = scroller.style.width;
			scroller.style.width = '260px';
			scroller.scrollLeft = 0;
			await sleep(30);
			const toggle = el.querySelector<HTMLElement>('.database-group-toggle')!;
			const stickyGroup = getComputedStyle(toggle).position === 'sticky';
			const start = toggle.getBoundingClientRect().left;
			scroller.scrollLeft = 40;
			await sleep(30);
			const r = toggle.getBoundingClientRect();
			const box = scroller.getBoundingClientRect();
			if (scroller.scrollLeft === 0) problems.push('the grouped table did not scroll sideways');
			else if (stickyGroup && Math.round(r.left - start) !== 0) problems.push(`a group's label moved ${Math.round(r.left - start)}px as the table scrolled`);
			if (stickyGroup) {
				const shows: number[] = [];
				for (let x = Math.ceil(box.left); x < r.left; x++) {
					const hit = document.elementFromPoint(x, r.top + r.height / 2);
					if (hit && !hit.closest('.database-group-toggle') && hit.closest('.database-group')) shows.push(Math.round(x - box.left));
				}
				if (shows.length) problems.push(`scrolled sideways, a group's row shows left of the table's edge (at ${shows.slice(0, 4).join(', ')}px)`);
			}
			scroller.scrollLeft = 0;
			scroller.style.width = width;
		}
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
		// The Properties plank: properties by kind; Enter on one shows its values with counts, on a value its notes.
		ui()?.open({ plank: 'database:properties' });
		await sleep(200);
		const optRow = (title: string) => [...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-item')].find((o) => o.querySelector('.jetty-option-title')?.textContent === title);
		const sectionOf = (o: HTMLElement | undefined) => o?.closest('.jetty-section-wrap')?.querySelector('.jetty-section-title')?.textContent ?? '';
		if (!optRow('court') || !/^Text/.test(sectionOf(optRow('court')))) problems.push(`plank: court in "${sectionOf(optRow('court'))}"`);
		if (!/^Number/.test(sectionOf(optRow('year')))) problems.push(`plank: year in "${sectionOf(optRow('year'))}"`);
		if (!/^List/.test(sectionOf(optRow('topics')))) problems.push(`plank: topics in "${sectionOf(optRow('topics'))}"`);
		optRow('court')?.click();
		await until(() => !!optRow('PC') || !!optRow('HL'), 2000);
		const hl = optRow('HL');
		const troveHL = app.vault.getMarkdownFiles().filter((f) => app.metadataCache.getFileCache(f)?.frontmatter?.court === 'HL').length;
		if (hl?.querySelector('.jetty-badge')?.textContent !== String(troveHL)) problems.push(`HL badge: ${hl?.querySelector('.jetty-badge')?.textContent} (trove ${troveHL})`);
		hl?.click();
		await until(() => !!optRow('Donoghue'), 2000);
		if (!optRow('Donoghue') || !(optRow('Donoghue')?.textContent ?? '').includes('DB smoke')) problems.push(`HL notes: ${optRow('Donoghue')?.textContent}`);
		optRow('Donoghue')?.click();
		await until(() => workspace.getActiveFile()?.path === 'DB smoke/Donoghue.md', 2000);
		if (workspace.getActiveFile()?.path !== 'DB smoke/Donoghue.md') problems.push(`the note did not open: ${workspace.getActiveFile()?.path}`);
		ui()?.close();
		// A database of one property, from the plank's → action: its notes grouped by its values.
		await (app.plugins.getPlugin('database') as unknown as { databaseFor(k: string): Promise<void> }).databaseFor('court');
		await until(() => !!vault.getFileByPath('DB smoke/court.base'), 2000);
		const byCourt = workspace.activeLeaf?.view.containerEl;
		await until(() => !!byCourt?.querySelector('.database-group'), 2000);
		const courtGroups = [...byCourt?.querySelectorAll('.database-group-label') ?? []].map((g) => g.textContent);
		if (!vault.getFileByPath('DB smoke/court.base') || !courtGroups.includes('HL') || !courtGroups.includes('CA')) problems.push(`database for court: ${courtGroups.join('|')}`);
		// Found from the Jetty's search.
		const provider = app.jetty.providers.get('database:databases');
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
		// Opened, a database has the keyboard: a new one, one opened again, and one with no notes to show.
		const has = (what: string, selector: string) => {
			const el = document.activeElement as HTMLElement | null;
			if (!el?.matches(selector) || !workspace.activeLeaf?.containerEl.contains(el)) problems.push(`${what}: the keyboard is on ${el?.className || el?.tagName}`);
		};
		await until(() => workspace.activeLeaf?.view.getViewType() === 'database' && !!document.activeElement?.closest('.database-view'), 1000);
		has('a new database', '.database-table tbody td');
		const first = document.activeElement;
		first?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
		if (document.activeElement === first) problems.push('↓ did not move in a new database');
		await workspace.getLeaf(false).openFile(made[3]!);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('DB smoke other/Reading week 3.base')!);
		has('a database opened again', '.database-table tbody td');
		await workspace.getLeaf(false).openFile(await vault.create('DB smoke other/None.base', 'filters: file.name == "no such note"\nviews:\n  - type: table\n    name: None\n'));
		has('a database with no notes', '.toolbar-button');
		// Whatever had the keyboard gone, an arrow brings it back to the tab open.
		(document.activeElement as HTMLElement).blur();
		document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
		has('an arrow with nothing focused', '.toolbar-button');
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
		// Dropped before the names: court is first, and is the column that stays put as the table scrolls, at any width.
		if (!drag('note.court', 'file.name', 'left')) problems.push('no mark before the names');
		if (!(await until(() => heads() === 'note.court|file.name|note.year', 2000))) problems.push(`court dropped before the names: ${heads()}`);
		for (const size of [null, 90]) {
			if (size) {
				const g = th('note.court').querySelector<HTMLElement>('.database-resize')!;
				const from = th('note.court').getBoundingClientRect();
				const send = (type: string, x: number) => g.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, button: 0, clientX: x, clientY: from.top + 5 }));
				send('pointerdown', from.right); send('pointermove', from.right + size - from.width); send('pointerup', from.right + size - from.width);
				await until(async () => (await text()).includes(`note.court: ${size}`), 2000);
				await sleep(80);
			}
			const scroller = el.querySelector<HTMLElement>('.database-scroll')!;
			const width = scroller.style.width;
			scroller.style.width = '170px';
			const courtCell = el.querySelector<HTMLElement>('tbody td[data-col="note.court"]')!;
			const stickyCourt = getComputedStyle(courtCell).position === 'sticky';
			const left = () => el.querySelector<HTMLElement>('tbody td[data-col="note.court"]')!.getBoundingClientRect().left;
			const start = left();
			scroller.scrollLeft = 60;
			await sleep(40);
			if (scroller.scrollLeft === 0) problems.push('with court first, the table did not scroll sideways');
			if (stickyCourt) {
				if (Math.abs(left() - start) > 0.5) problems.push(`court, first, moved ${left() - start}px as the table scrolled`);
				problems.push(...await namesCovered(app, el, scroller, `court first, ${size ? 'sized' : 'its own width'}`));
			}
			scroller.scrollLeft = 0;
			scroller.style.width = width;
		}
		// The names, dragged back in front of it.
		drag('file.name', 'note.court', 'left');
		if (!(await until(() => heads() === 'file.name|note.court|note.year', 2000))) problems.push(`the names dragged first: ${heads()}`);
		// Move right, from the heading's menu, moves court past year.
		th('note.court').querySelector<HTMLElement>('.database-heading')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
		await sleep(50);
		const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
		const titles = items.map((i) => i.textContent?.trim()).join('|');
		if (!titles.includes('Move left')) problems.push('no Move left for the column after the names');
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
				if (getComputedStyle(inline()!.querySelector('tbody td[data-col]:first-child')!).position === 'sticky') {
					problems.push(...await namesCovered(app, inline() as HTMLElement, scroller, 'in a note'));
				}
				scroller.scrollLeft = 0;
				scroller.style.width = width;
			}
		}
		// A heading dragged to the front, in the block and in the embed: saved in the block, and in the file.
		for (const [root, col, saved] of [
			[inline, 'note.year', async () => /order:\n\s+- note\.year\n\s+- file\.name\n\s+- note\.court/.test(view.editor.getValue())],
			[embed, 'note.court', async () => /order:\n\s+- note\.court\n\s+- file\.name/.test(await vault.read(vault.getFileByPath('DB embed/Cases.base')!))],
		] as const) {
			const src = root()?.querySelector<HTMLElement>(`[data-focus-key="col-${col}"]`);
			const dst = root()?.querySelector<HTMLElement>('thead th');
			if (!src || !dst) { problems.push(`no headings to drag ${col}`); continue; }
			const dt = new DataTransfer();
			const r = dst.getBoundingClientRect();
			const where = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 4, clientY: r.top + 5 };
			src.dispatchEvent(new DragEvent('dragstart', where));
			dst.dispatchEvent(new DragEvent('dragover', where));
			dst.dispatchEvent(new DragEvent('drop', where));
			src.dispatchEvent(new DragEvent('dragend', where));
			if (!(await until(saved, 2000))) problems.push(`${col} dragged first in a note was not saved`);
			if (!(await until(() => root()?.querySelector<HTMLElement>('thead th')?.dataset.col === col, 2000))) problems.push(`${col} is not first in a note`);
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
			// The block's </> (its text) is the toolbar's last stop: → along the buttons reaches it, ← goes back.
			const last = [...inline()?.querySelectorAll<HTMLElement>('.database-toolbar button') ?? []].filter((b) => b.getClientRects().length).at(-1);
			last?.focus();
			press('ArrowRight');
			await sleep(40);
			const edit = el.querySelector('.cm-code-block-widget > .cm-embed-edit');
			if (!edit || document.activeElement !== edit) problems.push(`→ from the last toolbar button went to ${(document.activeElement as HTMLElement | null)?.className}, not the block's </>`);
			press('ArrowLeft');
			await sleep(40);
			if (document.activeElement !== last) problems.push(`← from the block's </> went to ${(document.activeElement as HTMLElement | null)?.className}`);
			press('ArrowRight');
			await sleep(40);
			(document.activeElement as HTMLElement | null)?.click();
			await sleep(100);
			if (el.querySelector('.cm-code-block-widget .database-view') || !inText()) problems.push('the block\'s </> from the keyboard did not show its text');
			view.editor.setCursor({ line: 0, ch: 0 });
			await sleep(60);
		}
		// The reading view draws both, and Markdown table rules must not collapse an embedded database's scroller.
		await view.setMode('preview');
		await until(() => !!el.querySelector('.markdown-reading-view .block-language-base .database-table') && !!el.querySelector('.markdown-reading-view .database-embed .database-table'), 3000);
		if (!el.querySelector('.markdown-reading-view .block-language-base .database-table')) problems.push('no block in the reading view');
		if (!el.querySelector('.markdown-reading-view .database-embed .database-table')) problems.push('no embed in the reading view');
		{
			const rvScroller = el.querySelector<HTMLElement>('.markdown-reading-view .block-language-base .database-scroll');
			const rvTable = rvScroller?.querySelector<HTMLElement>('.database-table');
			if (!rvScroller || !rvTable) problems.push('no scroller or table in reading view block');
			else {
				if (getComputedStyle(rvTable).display !== 'table') problems.push(`reading view database table display=${getComputedStyle(rvTable).display}`);
				const prevW = rvScroller.style.width;
				rvScroller.style.width = '140px';
				rvScroller.scrollLeft = 50;
				await sleep(40);
				if (rvScroller.scrollLeft === 0) problems.push('reading view embedded database did not scroll sideways');
				rvScroller.scrollLeft = 0;
				rvScroller.style.width = prevW;
			}
		}
		await view.setMode('source');
		// The slash menu inserts a block for the note's folder, and embeds a database chosen from the trove.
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

	// The two checks below record what the database shows and saves, step by step, as it is now (SPLIT_PLAN.md, step 0).
	const menuTitles = () => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].map((i) => `${i.textContent?.trim()}${i.classList.contains('is-checked') || i.querySelector('.is-checked, .menu-item-check:not(:empty)') ? '✓' : ''}`).join('|');
	const pickMenu = async (title: string) => { [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((i) => i.textContent?.trim() === title)?.click(); await sleep(150); };
	const focusKey = () => document.activeElement?.getAttribute('data-focus-key') ?? document.activeElement?.className ?? 'none';
	const open = async (path: string) => {
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(vault.getFileByPath(path)!);
		await sleep(250);
		return leaf;
	};

	await check('Database: filter rows, an expression among them, are changed and removed; the views switch; a file that cannot be read says so', async () => {
		const seen: string[] = [];
		const made = [
			await vault.create('DB rows/Donoghue.md', '---\nyear: 1932\n---\nText\n'),
			await vault.create('DB rows/Caparo.md', '---\nyear: 1990\n---\nText\n'),
			await vault.create('DB rows/Wagon Mound.md', '---\nyear: 1961\n---\nText\n'),
		];
		await until(() => made.every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		// The filters the drop-down edits are the view's own (a file-wide `filters:` is not shown there).
		const yaml = 'views:\n  - type: table\n    name: All\n    filters:\n      and:\n        - file.inFolder("DB rows")\n        - note.year >= 1950 && note.year < 2000\n    order: [file.name, note.year]\n  - type: table\n    name: Years\n    filters:\n      and:\n        - file.inFolder("DB rows")\n    order: [note.year, file.name]\n';
		const base = await vault.create('DB rows/Rows.base', yaml);
		const leaf = await open(base.path);
		const el = leaf.view.containerEl;
		// The filter drop-down may be drawn outside the view, so keys are looked for in the view first, then the page.
		const k = (key: string) => el.querySelector<HTMLElement>(`[data-focus-key="${key}"]`) ?? document.querySelector<HTMLElement>(`[data-focus-key="${key}"]`);
		const names = () => [...el.querySelectorAll('.database-note')].map((b) => b.textContent).join(',');
		const heads = () => [...el.querySelectorAll('.database-heading')].map((h) => h.textContent).join(',');
		// The first view's filters, on one line.
		const filters = async () => /\n\s*(filters:[\s\S]*?)\n\s*order:/.exec((await vault.read(base)).split('  - type: table')[1] ?? '')?.[1]?.trim().replace(/\n\s*/g, ' ') ?? '(none)';
		try {
			seen.push(`opened: ${names()} / ${heads()} / ${await filters()}`);
			k('filter')?.click();
			await sleep(100);
			// Each row's controls and their values.
			const rows = () => [...document.querySelectorAll('.database-filter')].map((r) => [...r.querySelectorAll<HTMLInputElement | HTMLSelectElement>('select, input')].map((c) => `${c.dataset.focusKey}=${c.value}`).join(' ')).join(' ; ');
			seen.push(`Filter: ${rows()} / keyboard on ${focusKey()}`);
			const expr = document.querySelector<HTMLInputElement>('.database-filter-expr');
			if (!expr) return `no expression row: ${rows()}`;
			expr.value = 'note.year >= 1970 && note.year < 2000';
			expr.dispatchEvent(new Event('input', { bubbles: true }));
			await until(async () => (await filters()).includes('1970'), 3000);
			await sleep(150);
			seen.push(`expression changed: ${names()} / ${await filters()}`);
			k('filter-1-remove')?.click();
			await until(async () => !(await filters()).includes('note.year'), 3000);
			await sleep(150);
			seen.push(`second removed: ${names()} / ${await filters()} / keyboard on ${focusKey()}`);
			k('filter-0-remove')?.click();
			await until(async () => !(await filters()).includes('inFolder'), 3000);
			await sleep(150);
			seen.push(`first removed: drop-down ${document.querySelector('.database-filter-box') ? 'open' : 'closed'} / ${await filters()} / keyboard on ${focusKey()}`);
			k('view-1')?.click();
			await sleep(150);
			seen.push(`second view: ${heads()}`);
			k('view-picker')?.click();
			await sleep(80);
			seen.push(`view list: ${menuTitles()}`);
			await pickMenu('All');
			seen.push(`first view again: ${heads()}`);
			await vault.modify(base, 'views: [\n');
			await until(() => !!el.querySelector('.database-problem'), 3000);
			seen.push(`unreadable: ${el.querySelector('.database-problem')?.textContent}`);
			await vault.modify(base, yaml);
			await until(() => !el.querySelector('.database-problem'), 3000);
			await sleep(150);
			seen.push(`readable again: ${names()} / ${heads()}`);
		} finally {
			document.querySelectorAll('.menu').forEach((m) => m.remove());
			leaf.detach();
			await sleep(80);
			const folder = vault.getAbstractFileByPath('DB rows');
			if (folder) await vault.delete(folder, true);
		}
		const want: string[] = [
			"opened: Caparo,Wagon Mound / Name,year / filters: and: - file.inFolder(\"DB rows\") - note.year >= 1950 && note.year < 2000",
			"Filter: filter-0-prop=file.folder filter-0-op=in filter-0-value=DB rows ; filter-mode=and filter-1-value=note.year >= 1950 && note.year < 2000 / keyboard on filter-0-prop",
			"expression changed: Caparo / filters: and: - file.inFolder(\"DB rows\") - note.year >= 1970 && note.year < 2000",
			"second removed: Caparo,Donoghue,Wagon Mound / filters: and: - file.inFolder(\"DB rows\") / keyboard on filter-0-remove",
			"first removed: drop-down closed / (none) / keyboard on filter",
			"second view: year,Name",
			"view list: All|Years✓",
			"first view again: Name,year",
			"unreadable: This database cannot be read.Flow sequence in block collection must be sufficiently indented and end with a ] at line 2, column 1:\n\nviews: [\n\n^\n",
			"readable again: Caparo,Wagon Mound / Name,year",
		];
		return sameSteps(seen, want);
	});

	await check('Database: a heading\'s menu from the keys moves and hides its column, ↓ goes down it; lists are edited with suggestions; ticked boxes show', async () => {
		const seen: string[] = [];
		const one = await vault.create('DB keys/One.md', '---\ntopics: [duty]\ndone: true\n---\nText\n');
		const two = await vault.create('DB keys/Two.md', '---\ntopics: [remoteness]\ndone: false\n---\nText\n');
		await until(() => [one, two].every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const base = await vault.create('DB keys/Keys.base', 'filters:\n  and:\n    - file.inFolder("DB keys")\nviews:\n  - type: table\n    name: Keys\n    order: [file.name, note.topics, note.done]\n');
		const leaf = await open(base.path);
		const el = leaf.view.containerEl;
		const order = async () => /order: \[?([^\]\n]*)/.exec(await vault.read(base))?.[1] ?? (await vault.read(base)).split('order:')[1]?.trim().replace(/\n\s*/g, ' ') ?? '';
		const fm = async (f: TFile) => (await vault.read(f)).split('---')[1]!.trim().replace(/\n/g, ' ');
		const cell = (note: string, col: string) => [...el.querySelectorAll<HTMLElement>(`tbody tr`)].find((tr) => tr.querySelector('.database-note')?.textContent === note)?.querySelector<HTMLElement>(`td[data-col="${col}"]`);
		const keydown = (on: Element | null | undefined, key: string, opts: KeyboardEventInit = {}) => on?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...opts }));
		try {
			seen.push(`done cells: ${['One', 'Two'].map((n) => { const td = cell(n, 'note.done'); return `${n} "${td?.textContent}" ${[...(td?.querySelectorAll('*') ?? [])].map((c) => c.className).filter(Boolean).join(' ')}`; }).join(', ')}`);
			const heading = el.querySelector<HTMLElement>('[data-focus-key="col-note.topics"]')!;
			heading.focus();
			keydown(heading, 'ContextMenu');
			await sleep(80);
			seen.push(`heading menu: ${menuTitles()}`);
			await pickMenu('Move right');
			await until(async () => (await order()).indexOf('note.done') < (await order()).indexOf('note.topics'), 3000);
			await sleep(100);
			seen.push(`moved right: ${await order()} / keyboard on ${focusKey()}`);
			keydown(document.activeElement, 'ArrowDown');
			seen.push(`↓ from the heading: ${(document.activeElement as HTMLElement | null)?.dataset.col ?? focusKey()}`);
			// A list cell: Enter edits it, typing offers the trove's values, Tab keeps it and moves on.
			const td = cell('One', 'note.topics')!;
			td.focus();
			keydown(td, 'Enter');
			await sleep(80);
			const field = el.querySelector<HTMLInputElement>('.database-chip-input')!;
			field.value = 'rem';
			field.dispatchEvent(new Event('input', { bubbles: true }));
			await sleep(150);
			seen.push(`suggested: ${[...document.querySelectorAll('.mod-property-suggest .suggestion-item')].map((s) => s.textContent).join('|')}`);
			field.value = 'tort';
			keydown(field, 'Tab');
			await until(async () => (await fm(one)).includes('tort'), 3000);
			await sleep(100);
			seen.push(`Tab: ${await fm(one)} / keyboard on ${(document.activeElement as HTMLElement | null)?.dataset.col ?? focusKey()}`);
			// Leaving the field keeps what was typed.
			const td2 = cell('Two', 'note.topics')!;
			td2.focus();
			keydown(td2, 'Enter');
			await sleep(80);
			const field2 = el.querySelector<HTMLInputElement>('.database-chip-input')!;
			field2.value = 'negligence';
			field2.blur();
			// The offscreen smoke window sends no focus events: the field is told it lost the keyboard.
			field2.dispatchEvent(new FocusEvent('blur'));
			await until(async () => (await fm(two)).includes('negligence'), 3000);
			await sleep(100);
			seen.push(`left the field: ${await fm(two)}`);
			// Delete empties a list.
			const td3 = cell('Two', 'note.topics')!;
			td3.focus();
			keydown(td3, 'Delete');
			await until(async () => !(await fm(two)).includes('negligence'), 3000);
			seen.push(`Delete: ${await fm(two)}`);
			// Hide a column from its heading's menu.
			await sleep(150);
			const doneHead = el.querySelector<HTMLElement>('[data-focus-key="col-note.done"]')!;
			doneHead.focus();
			keydown(doneHead, 'F10', { shiftKey: true });
			await sleep(80);
			await pickMenu('Hide column');
			await until(async () => !(await order()).includes('note.done'), 3000);
			seen.push(`hidden: ${await order()}`);
		} finally {
			document.querySelectorAll('.menu').forEach((m) => m.remove());
			leaf.detach();
			await sleep(80);
			const folder = vault.getAbstractFileByPath('DB keys');
			if (folder) await vault.delete(folder, true);
		}
		const alt = Platform.isMacOS ? '⌥' : 'Alt+';
		const want: string[] = [
			"done cells: One \"\" , Two \"\" ",
			// The menu writes Alt as this platform does (⌥ on a Mac, Alt+ elsewhere).
			`heading menu: Sort ascending|Sort descending|Group by this|Filter by a value…|Move left|Move right|Wider (${alt}→)|Narrower (${alt}←)|Hide column`,
			"moved right: - file.name - note.done - note.topics / keyboard on col-note.topics",
			"↓ from the heading: note.topics",
			"suggested: remoteness",
			"Tab: topics:   - duty   - tort done: true / keyboard on note.topics",
			"left the field: topics:   - remoteness   - negligence done: false",
			"Delete: topics: [] done: false",
			"hidden: - file.name - note.topics",
		];
		return sameSteps(seen, want);
	});
}
