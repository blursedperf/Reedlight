/**
 * Smoke checks: the built-in plugins that live in the Jetty (Tasks, Whole-Tree Search, Pomodoro Flashcards,
 * Bluebook Citations, the Daily Planner).
 */
import { type App, MarkdownView, type TFile } from '@ragstone/api';
import { type CheckFn, isCompact, sleep, until } from './harness';
import { input, jettyKit, titles, type } from './jetty-kit';
import { plankStops, unreachable, viewStops } from './arrows';

/** Tasks and Whole-Tree Search, in the Jetty. */
export async function tasksAndOutlineChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace } = app;
	const { ui } = jettyKit(app);
	await check('Tasks: a Tasks plank in the Jetty; tasks checked off and rescheduled from it', async () => {
		const problems: string[] = [];
		const plugin = app.plugins.getPlugin('tasks') as unknown as { index: { all(): { text: string }[] } } | null;
		if (!plugin) return `not loaded: ${app.plugins.loadError('tasks')}`;
		const file = await vault.create('Tasks smoke.md', '- [ ] Overdue smoke task 📅 2020-01-01\n- [ ] Later smoke task 📅 2099-01-01\n- [x] Done smoke task\n- [ ] Box smoke task\n- [ ] Space smoke task\n- [ ] Open smoke task #tag\n');
		if (!(await until(() => plugin.index.all().some((t) => t.text.includes('Later smoke task')), 4000))) problems.push('not indexed');
		app.commands.executeCommandById('tasks:open');
		await sleep(200);
		const shown = () => [...document.querySelectorAll<HTMLElement>('.tasks-plank .jetty-option-title')].map((e) => e.textContent ?? '');
		const t = shown();
		if (!t.includes('Overdue smoke task') || !t.includes('Later smoke task') || t.includes('Done smoke task')) problems.push(`rows: ${t.join('|')}`);
		const sections = [...document.querySelectorAll('.tasks-plank .jetty-section-title')].map((e) => e.firstChild?.textContent);
		if (sections[0] !== 'Overdue') problems.push(`sections: ${sections.join(',')}`);
		// → on a row: its actions; "Check off" writes [x] into the note.
		const rowOf = (title: string) => [...document.querySelectorAll<HTMLElement>('.tasks-plank .jetty-item')].find((e) => e.querySelector('.jetty-option-title')?.textContent === title);
		const action = (title: string) => [...document.querySelectorAll<HTMLElement>('.jetty-option')].find((e) => e.querySelector('.jetty-option-title')?.textContent === title);
		rowOf('Later smoke task')?.dispatchEvent(new CustomEvent('jetty-actions'));
		// The row's actions take a moment to show on a slow machine: wait for them, not a fixed time.
		await until(() => !!action('Due today'), 2000);
		action('Due today')?.click();
		await until(async () => (await vault.read(file)).includes('Later smoke task 📅 ' + new Date().toISOString().slice(0, 4)), 2000);
		app.commands.executeCommandById('tasks:open');
		await sleep(150);
		rowOf('Overdue smoke task')?.dispatchEvent(new CustomEvent('jetty-actions'));
		await until(() => !!action('Check off'), 2000);
		action('Check off')?.click();
		if (!(await until(async () => (await vault.read(file)).startsWith('- [x] Overdue smoke task'), 2000))) problems.push(`check off: ${JSON.stringify(await vault.read(file))}`);
		const text = await vault.read(file);
		if (!/Later smoke task 📅 \d{4}-\d{2}-\d{2}/.test(text) || text.includes('2099')) problems.push(`due today: ${JSON.stringify(text)}`);
		// Checked off from the list itself: a click on the row's box, or Space on the row.
		app.commands.executeCommandById('tasks:open');
		await sleep(150);
		rowOf('Box smoke task')?.querySelector<HTMLElement>('.tasks-box')?.click();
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
		const prefix = () => document.querySelector('.jetty-prefix')?.textContent ?? '';
		// The command opens the Jetty with ~ typed.
		app.commands.executeCommandById('whole-tree-search:open');
		await sleep(150);
		if (input().value !== '~' || !ui()?.isOpen) problems.push(`command: "${input().value}"`);
		if (!(document.querySelector('.jetty-empty')?.textContent ?? '').startsWith('Type words')) problems.push(`empty: ${document.querySelector('.jetty-empty')?.textContent}`);
		await type('~smokedonoghue');
		await until(() => document.querySelectorAll('.jetty-option.mod-tree').length > 0, 2000);
		if (prefix() !== 'Whole-tree search') problems.push(`label: ${prefix()}`);
		const lines = [...document.querySelectorAll<HTMLElement>('.jetty-option.mod-tree .jetty-tree-line')].map((l) => `${l.style.getPropertyValue('--depth')}${l.classList.contains('is-match') ? '*' : ''}${l.textContent}`);
		if (lines.join('|') !== '0Smoke torts|1Smoke duty of care|2*Smokedonoghue v Stevenson|3snail in the bottle') problems.push(`tree: ${lines.join('|')}`);
		if (!document.querySelector('.jetty-option.mod-tree mark')) problems.push('no highlight');
		// Spread down a branch: "torts" in the heading, "standard" in a child.
		await type('~smoke standard');
		await sleep(150);
		const spread = [...document.querySelectorAll('.jetty-option.mod-tree .jetty-tree-line.is-match')].map((e) => e.textContent);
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
		// The Jetty's own full-text search: -word leaves notes out; a "phrase" must appear as written.
		const inNotes = async (q: string) => {
			ui()?.open({ query: q });
			await sleep(200);
			return [...document.querySelectorAll<HTMLElement>('.jetty-group[aria-label="Notes"] .jetty-option-title')].map((e) => e.textContent ?? '').filter((t) => t.startsWith('Outline smoke')).sort();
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
}

/** Pomodoro Flashcards, Bluebook Citations and the Daily Planner. */
export async function studyCitationAndPlannerChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace } = app;
	const { ui } = jettyKit(app);
	await check('Pomodoro Flashcards: a case brief makes cards; the Flashcards plank lists decks with what is due; the status bar has icons', async () => {
		const problems: string[] = [];
		type Fc = { cards: { question: string; deck: string }[] };
		const fc = app.plugins.getPlugin('pomodoro-flashcards') as unknown as Fc | null;
		if (!fc) return `not loaded: ${app.plugins.loadError('pomodoro-flashcards')}`;
		const brief = await vault.create('Smoke v Brief.md', '---\ntype: case-brief\n---\n# Smoke v Brief\n\n## Facts\n\nSmoke facts.\n\n## Ratio\n\nSmoke ratio.\n');
		const deck = await vault.create('Smoke deck.md', '---\ndeck: Smoke deck\n---\nSmoke question :: smoke answer\n');
		const qs = () => fc.cards.map((c) => c.question);
		if (!(await until(() => qs().includes('What is the ratio of *Smoke v Brief*?') && qs().includes('Smoke question'), 4000))) problems.push(`cards: ${qs().join(' | ')}`);
		ui()?.open({ plank: 'pomodoro-flashcards:flashcards' });
		await sleep(200);
		const rows = [...document.querySelectorAll<HTMLElement>('.pomo-fc-plank [data-jetty-item]')].map((r) => r.textContent ?? '');
		if (!rows.some((r) => r.startsWith('Focus')) || !rows.some((r) => r.startsWith('Smoke deck') && r.includes('1 due')) || !rows.some((r) => r.startsWith('All decks'))) problems.push(`plank: ${rows.join(' | ')}`);
		// Opened again and again, the plank keeps one countdown, not one for each time.
		const listening = () => (app.plugins.getPlugin('pomodoro-flashcards') as unknown as { pomodoro: { listeners: Set<unknown> } }).pomodoro.listeners.size;
		const once = listening();
		for (let i = 0; i < 4; i++) { ui()?.close(true); await sleep(30); ui()?.open({ plank: 'pomodoro-flashcards:flashcards' }); await sleep(60); }
		if (listening() !== once) problems.push(`the plank left ${listening() - once} countdowns behind`);
		// Its main button opens the study view.
		const main = [...document.querySelectorAll<HTMLElement>('.pomo-fc-plank .jetty-chip.mod-cta')];
		if (main.length !== 1 || !main[0]!.matches(':first-child') || !main[0]!.textContent?.includes('Open Flashcards')) problems.push(`its main button: ${main.map((b) => b.textContent).join(' | ')}`);
		const studies = () => workspace.getLeavesOfType('pomodoro-flashcards-study-view');
		main[0]?.click();
		if (!(await until(() => studies().length === 1, 2000))) problems.push(`Open Flashcards opened ${studies().length} tabs`);
		workspace.detachLeavesOfType('pomodoro-flashcards-study-view');
		await until(() => !studies().length, 2000);
		await sleep(80);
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
	await check('Pomodoro Flashcards: buttons and highlights as the Daily Planner has them; a drop-down opens the app\'s own list', async () => {
		const problems: string[] = [];
		const fc = app.plugins.getPlugin('pomodoro-flashcards') as unknown as { studyDeck(d: string, m: string): Promise<void>; pomodoro: { toggle(): void; getState(): { isRunning: boolean }; setPhase(p: string, run: boolean): void } } | null;
		if (!fc) return 'not loaded';
		const note = await vault.create('Smoke look deck.md', '---\ndeck: Smoke look\n---\nLook question :: look answer\n');
		const type = 'pomodoro-flashcards-study-view';
		try {
			await until(async () => { await fc.studyDeck('Smoke look', 'cram'); return !!document.querySelector('.pomo-fc-view-root .pomo-fc-card'); }, 4000);
			const root = document.querySelector<HTMLElement>('.pomo-fc-view-root')!;
			// The timer's buttons are the shared ones (Reset's, the planner's); its main actions the theme's accent.
			const controls = [...root.querySelectorAll<HTMLElement>('.pomo-fc-banner-controls button')];
			if (controls.length !== 3 || !controls.every((b) => b.hasClass('toolbar-button'))) problems.push(`timer buttons: ${controls.map((b) => b.className).join(' | ')}`);
			// Those shown: on a phone the timer starts folded, which hides Reset.
			const heights = new Set([...controls, root.querySelector<HTMLElement>('.pomo-fc-reset-btn')!].filter((b) => b.offsetParent).map((b) => b.offsetHeight));
			if (heights.size !== 1) problems.push(`timer buttons differ in height: ${[...heights].join(', ')}`);
			const start = controls[0]!;
			if (!start.hasClass('mod-cta')) problems.push(`Start is not an accent button: ${start.className}`);
			const ownPrimary = root.querySelector('.pomo-fc-btn-primary, .pomo-fc-show-answer-btn:not(.mod-cta)');
			if (ownPrimary) problems.push(`a main action is not an accent button: ${ownPrimary.className}`);
			fc.pomodoro.setPhase('short-break', false);
			await sleep(50);
			const accent = getComputedStyle(document.body).getPropertyValue('--interactive-accent').trim();
			const startBg = getComputedStyle(start).backgroundColor;
			const probe = document.body.createDiv();
			probe.style.color = accent;
			const want = getComputedStyle(probe).color;
			probe.remove();
			if (startBg !== want) problems.push(`Start in a break is ${startBg}, not the accent ${want}`);
			fc.pomodoro.setPhase('work', false);
			// Boxes as the planner's: no side stripe, and no highlight when the timer starts (it looked like a glitch).
			const banner = root.querySelector<HTMLElement>('.pomo-fc-banner')!;
			const bs = getComputedStyle(banner);
			if (bs.borderLeftWidth !== bs.borderTopWidth) problems.push(`the timer's box has a side stripe (${bs.borderLeftWidth})`);
			const still = `${bs.borderTopColor} ${bs.boxShadow}`;
			fc.pomodoro.toggle();
			await sleep(50);
			const run = getComputedStyle(banner);
			if (`${run.borderTopColor} ${run.boxShadow}` !== still) problems.push('running, the timer\'s box changes its frame');
			if (fc.pomodoro.getState().isRunning) fc.pomodoro.toggle();
			// A touch screen keeps the system's own picker for drop-downs (select-menu.ts), so only elsewhere.
			if (!document.body.classList.contains('is-touch')) {
				// The deck drop-down: the app's menu under it, the chosen deck ticked and with the keyboard; a choice changes it.
				const select = document.querySelector<HTMLSelectElement>('.pomo-fc-deck-select')!;
				const before = select.value;
				select.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
				await sleep(30);
				const menu = document.querySelector<HTMLElement>('.menu.mod-select');
				const items = [...(menu?.querySelectorAll<HTMLElement>('.menu-item') ?? [])].map((i) => i.textContent);
				const options = [...select.options].map((o) => o.text);
				if (!menu) problems.push('no themed list opened');
				else {
					if (items.join('|') !== options.join('|')) problems.push(`list ${items.join('|')} is not the options ${options.join('|')}`);
					const ticked = menu.querySelector('.menu-item.is-checked');
					if (select.selectedIndex >= 0 ? document.activeElement !== ticked : document.activeElement !== menu.querySelector('.menu-item')) problems.push(`the chosen option does not have the keyboard (${document.activeElement?.className})`);
					// Its place, not its box (which slides in from a little above).
					const r = select.getBoundingClientRect(), left = parseFloat(menu.style.left), top = parseFloat(menu.style.top);
					if (Math.abs(left - Math.max(4, r.left)) > 1 || top < r.bottom) problems.push(`the list (${left}, ${top}) is not under the drop-down (${r.left}, ${r.bottom})`);
					let changed = 0;
					const onChange = () => { changed++; };
					select.addEventListener('change', onChange);
					const other = [...menu.querySelectorAll<HTMLElement>('.menu-item')].find((i) => !i.hasClass('is-checked'));
					other?.click();
					await sleep(30);
					select.removeEventListener('change', onChange);
					if (select.value === before || changed !== 1) problems.push(`choosing did not change it (value ${select.value}, ${changed} change events)`);
					if (document.querySelector('.menu.mod-select')) problems.push('the list stayed open');
					if (document.activeElement !== select) problems.push('the keyboard did not go back to the drop-down');
				}
				// From the keyboard: ↓ goes on, Enter opens it, Escape leaves it as it was.
				select.focus();
				const was = select.value;
				select.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
				await sleep(30);
				if (document.querySelector('.menu.mod-select') || select.value !== was) problems.push('↓ opened the list or changed the choice');
				select.focus();
				select.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
				await sleep(30);
				if (!document.querySelector('.menu.mod-select')) problems.push('Enter did not open the list');
				window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
				await sleep(30);
				if (document.querySelector('.menu.mod-select') || select.value !== was) problems.push('Escape did not close the list unchanged');
			}
			// The arrows reach every control of the study view, the toolbar's too; → from Start goes to Skip; Space on a
			// Start reached by the keyboard is Start's, not the card's (the answer stays hidden).
			const scope = workspace.getLeavesOfType(type)[0]!.view.containerEl;
			const stops = viewStops(scope);
			const lost = unreachable(stops, stops[0]!);
			if (lost.length) problems.push(`the arrows cannot reach: ${lost.slice(0, 5).join(', ')}`);
			start.focus({ focusVisible: true } as FocusOptions);
			start.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
			await sleep(30);
			if (document.activeElement !== controls[1]) problems.push(`→ from Start went to ${(document.activeElement as HTMLElement | null)?.className}`);
			start.focus({ focusVisible: true } as FocusOptions);
			const hidden = !!root.querySelector('.pomo-fc-show-answer-btn');
			start.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
			await sleep(30);
			if (hidden && !root.querySelector('.pomo-fc-show-answer-btn')) problems.push('Space on Start showed the answer');
			// The Flashcards plank: every item within reach; → along its chips.
			const jettyUI = (app as unknown as { jettyUI?: { open(o?: { plank?: string }): number; close(hide?: boolean): void } }).jettyUI;
			jettyUI?.open({ plank: 'pomodoro-flashcards:flashcards' });
			try {
				await until(() => !!document.querySelector('.pomo-fc-plank [data-jetty-item]'), 2000);
				const body = document.querySelector<HTMLElement>('.pomo-fc-plank')!;
				const items = plankStops(body);
				const out = items.length ? unreachable(items, items[0]!) : ['(no items)'];
				if (out.length) problems.push(`in the Flashcards plank the arrows cannot reach: ${out.slice(0, 5).join(', ')}`);
				const chips = [...body.querySelectorAll<HTMLElement>('.jetty-filter [data-jetty-item]')];
				chips[0]?.focus();
				chips[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
				await sleep(60);
				if (document.activeElement !== chips[1]) problems.push(`→ from Open Flashcards went to ${(document.activeElement as HTMLElement | null)?.textContent}`);
			} finally {
				jettyUI?.close(true);
			}
		} finally {
			if (fc.pomodoro.getState().isRunning) fc.pomodoro.toggle();
			document.querySelector('.menu.mod-select')?.remove();
			workspace.detachLeavesOfType(type);
			await until(() => !workspace.getLeavesOfType(type).length, 2000);
			await sleep(80);
			await vault.delete(note);
		}
		return problems.length === 0 || problems.join('; ');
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
			// Open US Letter Bluebook Page Preview (not on a narrow window, which has no room beside the note for it).
			if (!isCompact()) {
				app.commands.executeCommandById('bluebook-citations:page-preview');
				await until(() => !!document.querySelector('.bb-pv-page'), 4000);
				if (!document.querySelector('.bb-pv-page')) problems.push('Bluebook page preview did not render');
			}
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
		const jettyUI = (app as unknown as { jettyUI?: { open(o?: { plank?: string }): number; close(hide?: boolean): void } }).jettyUI;
		try {
			if (!app.jetty.planks.has('daily-planner:daily')) problems.push('Daily plank not registered');
			if (!app.commands.findCommand('daily-planner:open-planner')) problems.push('missing open-planner command');
			// Seed yesterday's daily note with an unfinished task for carry-over verification.
			if (!vault.getAbstractFileByPath('Daily')) await vault.createFolder('Daily');
			await vault.create(yesterdayPath, `# Yesterday\n\n## Tasks\n- [ ] Carry-over smoke task\n`);
			await sleep(450);

			// 1. Open the Daily plank in the Jetty and confirm mini calendar and actions render.
			jettyUI?.open({ plank: 'daily-planner:daily' });
			await until(() => !!document.querySelector('.daily-planner-plank .dp-mini-cal'), 3000);
			if (!document.querySelector('.daily-planner-plank .dp-mini-cal')) problems.push('Daily plank mini calendar missing');
			if (!document.querySelector('.daily-planner-plank .jetty-chip')) problems.push('Daily plank action chips missing');
			jettyUI?.close(true);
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
				// Long, to show in Week whether a title keeps to its day.
				taskInput.value = 'Smoke daily task: read the whole of the judgment and brief its reasoning';
				taskForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
				await until(() => (document.querySelector('.dp-tasks-card')?.textContent ?? '').includes('Smoke daily task'), 3000);
			}
			if (!(document.querySelector('.dp-tasks-card')?.textContent ?? '').includes('Smoke daily task')) problems.push('daily task did not appear');

			// 4. Carry over unfinished task from yesterday.
			app.commands.executeCommandById('daily-planner:carry-over');
			await until(() => (document.querySelector('.dp-tasks-card')?.textContent ?? '').includes('Carry-over smoke task'), 3000);
			if (!(document.querySelector('.dp-tasks-card')?.textContent ?? '').includes('Carry-over smoke task')) problems.push('carry-over task missing');

			// 4a. The pointer on a task lights its row once, quietly: no box around the text inside it, the text's colour kept.
			const hoverLink = [...document.querySelectorAll<HTMLElement>('.dp-tasks-card .dp-task-link')].find((l) => l.textContent?.startsWith('Smoke daily task'));
			if (hoverLink && app.host.app.pointerAt) {
				const colour = getComputedStyle(hoverLink).color;
				const r = hoverLink.getBoundingClientRect();
				await app.host.app.pointerAt(r.left + 4, r.top + r.height / 2);
				await sleep(60);
				const row = hoverLink.closest<HTMLElement>('.dp-task-row')!;
				const clear = (c: string) => c === 'rgba(0, 0, 0, 0)' || c === 'transparent';
				if (!hoverLink.matches(':hover')) problems.push('the pointer did not reach the task');
				else {
					if (!clear(getComputedStyle(hoverLink).backgroundColor)) problems.push(`a hovered task's text has a box of its own (${getComputedStyle(hoverLink).backgroundColor})`);
					if (getComputedStyle(hoverLink).color !== colour) problems.push(`a hovered task's text changes colour (${colour} → ${getComputedStyle(hoverLink).color})`);
					if (clear(getComputedStyle(row).backgroundColor)) problems.push('a hovered task\'s row does not light up');
				}
				await app.host.app.pointerAt(1, 1);
			}

			// 4b. Clicking a task opens its note with the cursor at the end of the task's text, not before its "- [ ]".
			const plannerLeaf = app.workspace.getLeavesOfType('daily-planner-view')[0];
			const taskLink = [...document.querySelectorAll<HTMLElement>('.dp-tasks-card .dp-task-link')].find((l) => l.textContent?.startsWith('Smoke daily task'));
			if (!taskLink) problems.push('no link for the daily task');
			// Looseleaf panes beside the planner need a wider window: a narrow one has one pane at a time.
			else if (!isCompact()) {
				taskLink.click();
				await until(() => app.workspace.getActiveViewOfType(MarkdownView)?.editor.getLine(app.workspace.getActiveViewOfType(MarkdownView)!.editor.getCursor().line).includes('Smoke daily task') ?? false, 2000);
				const mv = app.workspace.getActiveViewOfType(MarkdownView);
				const cur = mv?.editor.getCursor();
				const text = cur ? mv!.editor.getLine(cur.line) : '';
				if (!cur || !text.includes('Smoke daily task') || cur.ch !== text.length) problems.push(`a task opened with the cursor at ${cur?.line}:${cur?.ch} in "${text}"`);
				// It opened in a new looseleaf pane beside the planner.
				const pane = mv?.leaf.parent;
				if (!pane || pane === plannerLeaf?.parent || !pane.stacked) problems.push('a task did not open in a looseleaf pane of its own');
				// A task in another note opens as a new tab in that pane; one in the same note goes to its tab.
				const other = 'Planner pane smoke.md';
				await vault.create(other, '# Planner pane smoke\n\n- [ ] Second note task\n');
				const plugin = app.plugins.getPlugin('daily-planner') as unknown as { openFileAtLine(p: string, l: number, w: string): Promise<void> } | null;
				await plugin?.openFileAtLine(other, 2, 'notes');
				await sleep(120);
				const second = app.workspace.getActiveViewOfType(MarkdownView);
				if (second?.file?.path !== other || second.leaf.parent !== pane || pane?.children.length !== 2) problems.push(`a second task opened in ${second?.leaf.parent === pane ? 'the pane' : 'another pane'} (${pane?.children.length} tabs there)`);
				taskLink.click();
				await sleep(150);
				if (pane?.children.length !== 2 || app.workspace.getActiveViewOfType(MarkdownView)?.leaf !== mv?.leaf) problems.push(`the first note's task made another tab (${pane?.children.length})`);
				for (const l of [...(pane?.children ?? [])]) l.detach();
				await sleep(80);
				await vault.delete(vault.getFileByPath(other)!);
				if (plannerLeaf) app.workspace.setActiveLeaf(plannerLeaf, { focus: true });
			}

			// 5. Switch to Week and Month modes in the tab.
			document.querySelector<HTMLButtonElement>('.dp-mode-tab[data-mode="week"]')?.click();
			await until(() => !!document.querySelector('.dp-week-grid'), 2000);
			if (document.querySelectorAll('.dp-week-col').length !== 7) problems.push('Week view did not render 7 day columns');
			// Every title stays inside its day (a button's centring and single line once spilled titles over the next day),
			// and the seven days fit the pane, no scrolling sideways: at 800 px, the width where they used to.
			const dpView = document.querySelector<HTMLElement>('.dp-view');
			if (dpView) dpView.style.width = '800px';
			await sleep(100);
			for (const link of document.querySelectorAll<HTMLElement>('.dp-week-col .dp-task-link')) {
				const [l, c] = [link.getBoundingClientRect(), link.closest('.dp-week-col')!.getBoundingClientRect()];
				if (l.left < c.left - 1 || l.right > c.right + 1) { problems.push(`a Week title runs out of its day: "${link.textContent}"`); break; }
			}
			const weekGrid = document.querySelector<HTMLElement>('.dp-week-grid');
			const scroller = weekGrid?.closest<HTMLElement>('.dp-body');
			if (scroller && scroller.scrollWidth > scroller.clientWidth + 1) problems.push(`the Week scrolls sideways (${scroller.scrollWidth} in ${scroller.clientWidth})`);
			if (dpView) dpView.style.width = '';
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
				// ↑ ↓ a week; past the first week shown, on up to the calendar's own buttons.
				await key('ArrowDown');
				if (at()?.closest('.dp-mini-cal-grid') && at()?.dataset.dpKey !== `mini:${isoIn(8)}`) problems.push(`↓ in the calendar went to ${at()?.dataset.dpKey}, not ${isoIn(8)}`);
				for (let i = 0; i < 8 && at()?.closest('.dp-mini-cal-grid'); i++) await key('ArrowUp');
				if (at()?.closest('.dp-mini-cal-grid') || at()?.tagName !== 'BUTTON') problems.push(`↑ past the first week shown went to ${at()?.className}, not the calendar's buttons`);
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

				// The arrows reach every control, by where it is drawn, in each view (the toolbar's too); on a control ← →
				// move to the next control, not the next day; ↓ from the planner itself goes in, ↑ from the toolbar to the tab.
				const scope = workspace.getLeavesOfType('daily-planner-view')[0]!.view.containerEl;
				for (const m of ['d', 'w', 'm']) {
					root.focus();
					await key(m, root);
					const stops = viewStops(scope);
					const lost = unreachable(stops, stops[0]!);
					if (lost.length) problems.push(`in view ${m.toUpperCase()} the arrows cannot reach: ${lost.slice(0, 5).join(', ')}`);
				}
				await key('d', root);
				// Its text fields: filled as every field of the app's is in this style (keyboard.css draws its ring).
				const field = scope.querySelector<HTMLInputElement>('.dp-input-grow');
				if (field) {
					const probe = root.createDiv();
					probe.style.background = 'var(--rs-field)';
					const filled = getComputedStyle(probe).backgroundColor;
					probe.remove();
					field.focus();
					const fs = getComputedStyle(field);
					if (fs.backgroundColor !== filled) problems.push(`a text field is ${fs.backgroundColor}, not the app's ${filled}`);
					// Drawn again while typed in (a daily note changed): the words, the cursor and the keyboard stay.
					field.value = 'Half typed';
					field.setSelectionRange(4, 4);
					(workspace.getLeavesOfType('daily-planner-view')[0]!.view as unknown as { refresh(): void }).refresh();
					const now = at() as HTMLInputElement | null;
					if (field.isConnected || now?.getAttribute('aria-label') !== field.getAttribute('aria-label') || now.value !== 'Half typed' || now.selectionStart !== 4) {
						problems.push(`drawn again, the field typed in became ${now?.className} “${now?.value ?? ''}”`);
					}
					if (now?.matches('input')) now.value = '';
				}
				root.focus();
				await key('ArrowDown', root);
				if (!root.contains(at()) || at() === root) problems.push(`↓ from the planner went to ${at()?.className}`);
				const todayBtn = scope.querySelector<HTMLElement>('[data-dp-key="today"]');
				if (!todayBtn) { problems.push(`no Today button in the planner's pane${document.querySelector('[data-dp-key="today"]') ? ' (there is one elsewhere)' : ''}`); return problems.join('; '); }
				const dayTitle = title();
				todayBtn.focus();
				await key('ArrowRight');
				if (at()?.dataset.dpKey !== 'next' || title() !== dayTitle) problems.push(`→ from Today went to ${at()?.dataset.dpKey} (${title()})`);
				await key('ArrowUp');
				// To the tab, where there is a tab bar: a narrow window hides it.
				if (!isCompact() && !at()?.classList.contains('workspace-tab-header')) problems.push(`↑ from the toolbar went to ${at()?.className}, not the tab`);
			}

			// The Daily plank, in the Jetty and pinned in a sidebar: the arrows reach every item, its calendar's buttons
			// and days too; → goes along the chips and the days, ↓ a week; Enter on a day keeps the keyboard on it.
			{
				const at = () => document.activeElement as HTMLElement | null;
				const key = async (k: string, on: Element | null = at()) => { on?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); await sleep(120); };
				const dayAfter = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); const n = new Date(y!, m! - 1, d! + 1); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; };
				const plankChecks = async (where: string, body: HTMLElement) => {
					const items = plankStops(body);
					if (!items.length) { problems.push(`${where}: no controls shown`); return; }
					const lost = unreachable(items, items[0]!);
					if (lost.length) problems.push(`${where}: the arrows cannot reach ${lost.slice(0, 5).join(', ')}`);
					const chips = [...body.querySelectorAll<HTMLElement>('.jetty-filter [data-jetty-item]')];
					chips[0]?.focus();
					await key('ArrowRight');
					if (at() !== chips[1]) problems.push(`${where}: → from the first chip went to ${at()?.textContent}`);
					// From the chosen day to the next, whatever day of the week it is.
					const from = body.querySelector<HTMLElement>('.dp-mini-cal-day.is-selected');
					const want = from ? `cal:${dayAfter(from.dataset.date!)}` : '';
					if (!from) problems.push(`${where}: no chosen day in the calendar`);
					else {
						from.focus();
						await key('ArrowRight');
						if (at()?.dataset.jettyKey !== want) problems.push(`${where}: → in the calendar went to ${at()?.dataset.jettyKey}, not ${want}`);
						await key('Enter');
						await until(() => at()?.dataset.jettyKey === want && at()?.classList.contains('is-selected') === true, 2000);
						if (at()?.dataset.jettyKey !== want || !at()?.classList.contains('is-selected')) problems.push(`${where}: Enter on a day left the keyboard on ${at()?.dataset.jettyKey ?? at()?.className}`);
						// Past the end of a week, and past the last and first days shown, → and ← still go one day.
						const shown = () => [...body.querySelectorAll<HTMLElement>('.dp-mini-cal-day')].filter((d) => d.getClientRects().length);
						const past = async (what: string, k: 'ArrowRight' | 'ArrowLeft', day: HTMLElement | undefined) => {
							const iso = day?.dataset.date;
							if (!iso) { problems.push(`${where}: no day to go from (${what})`); return; }
							day.focus();
							await key(k);
							const on = () => at()?.dataset.date;
							const right = () => { const o = on(); return !!o && (k === 'ArrowRight' ? dayAfter(iso) === o : dayAfter(o) === iso) && at()!.getClientRects().length > 0; };
							await until(right, 2000);
							if (!right()) problems.push(`${where}: ${k} from ${iso} (${what}) went to ${on() ?? at()?.className}`);
						};
						await past('the end of the first week', 'ArrowRight', shown()[6]);
						await past('the last day shown', 'ArrowRight', shown().at(-1));
						await past('the first day shown', 'ArrowLeft', shown()[0]);
						await past('the first day shown, again', 'ArrowLeft', shown()[0]);
						// The month buttons always leave days showing, in the week strip too; the month's name goes back to today.
						for (const button of ['cal:next', 'cal:next', 'cal:prev']) {
							body.querySelector<HTMLElement>(`[data-jetty-key="${button}"]`)?.click();
							await sleep(120);
							if (shown().length < 7) problems.push(`${where}: ${button} left ${shown().length} days showing`);
						}
						body.querySelector<HTMLElement>('[data-jetty-key="cal:month"]')?.click();
						await until(() => shown().some((d) => d.matches('.is-today.is-selected')), 2000);
						if (!shown().some((d) => d.matches('.is-today.is-selected'))) problems.push(`${where}: the month's name did not go back to today`);
					}
				};
				jettyUI?.open({ plank: 'daily-planner:daily' });
				await until(() => !!document.querySelector('.jetty-plank .dp-mini-cal'), 2000);
				const jettyBody = document.querySelector<HTMLElement>('.dp-mini-cal')!.closest<HTMLElement>('.jetty-plank')!;
				await plankChecks('the Daily plank', jettyBody);
				jettyUI?.close(true);
				await sleep(80);
				const sb = (app as unknown as { jettySidebars?: { pin(id: string, side: 'left' | 'right'): void; unpin(id: string): void } }).jettySidebars;
				// Sidebars belong on a wider window.
				if (sb && !isCompact()) {
					sb.pin('daily-planner:daily', 'right');
					try {
						await until(() => !!document.querySelector('.jetty-pinned-body .dp-mini-cal'), 2000);
						const pinned = document.querySelector<HTMLElement>('.jetty-pinned-body .dp-mini-cal')?.closest<HTMLElement>('.jetty-pinned-body');
						if (!pinned) problems.push('the Daily plank did not show pinned in a sidebar');
						else await plankChecks('the pinned Daily plank', pinned);
					} finally {
						sb.unpin('daily-planner:daily');
						await sleep(80);
					}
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
			jettyUI?.close(true);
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

	await check('Daily Planner: a finger holds, then drags, to draw a block, with no keyboard; a swipe scrolls instead; an interrupted one draws nothing', async () => {
		const problems: string[] = [];
		if (!(await app.plugins.enablePlugin('daily-planner'))) return 'failed to enable daily-planner';
		app.commands.executeCommandById('daily-planner:open-planner');
		await until(() => !!document.querySelector('.dp-view .dp-timeline'), 3000);
		(workspace.getLeavesOfType('daily-planner-view')[0]?.view as unknown as { setMode?(m: string): void } | undefined)?.setMode?.('day');
		await until(() => !!document.querySelector('.dp-view .dp-hour-track'), 2000);
		const track = document.querySelector<HTMLElement>('.dp-view .dp-hour-track');
		const start = document.querySelector<HTMLInputElement>('.dp-block-form input[type="time"]');
		const title = document.querySelector<HTMLInputElement>('.dp-block-form .dp-input-grow');
		if (!track || !start || !title) return 'no hours or new-block form';
		const r = track.getBoundingClientRect();
		const x = r.left + r.width / 2, y = r.top + 4;
		const hourH = r.height;
		const finger = (type: string, cy: number) => track.dispatchEvent(new PointerEvent(type, { pointerId: 41, pointerType: 'touch', isPrimary: true, button: type === 'pointermove' ? -1 : 0, clientX: x, clientY: cy, bubbles: true, cancelable: true }));
		const range = () => document.querySelector('.dp-view .dp-new-range');
		(document.activeElement as HTMLElement | null)?.blur();
		// A swipe: the finger moves at once. Nothing is drawn; the times stay as they were.
		const before = start.value;
		finger('pointerdown', y);
		finger('pointermove', y + hourH);
		await sleep(500);
		finger('pointermove', y + 2 * hourH);
		finger('pointerup', y + 2 * hourH);
		if (range()) problems.push('a swipe drew a block');
		if (start.value !== before) problems.push(`a swipe set the start to ${start.value}`);
		// Held still, then dragged two hours: the block is drawn and the form has its times, the keyboard still down.
		finger('pointerdown', y);
		await sleep(500);
		if (!range()) problems.push('holding did not start a block');
		finger('pointermove', y + 2 * hourH);
		finger('pointerup', y + 2 * hourH);
		await sleep(50);
		const end = document.querySelectorAll<HTMLInputElement>('.dp-block-form input[type="time"]')[1]?.value ?? '';
		const minutes = (t: string) => { const [h, m] = t.split(':').map(Number); return h! * 60 + m!; };
		if (start.value === before || !end || minutes(end) - minutes(start.value) < 105) problems.push(`drawn: ${start.value}–${end}`);
		if (document.activeElement === title) problems.push('the title field took the keyboard after a finger');
		// Held, then interrupted (the system took the touch): nothing drawn, the times as the last block left them.
		const kept = start.value;
		range()?.remove();
		finger('pointerdown', y + hourH);
		await sleep(500);
		finger('pointermove', y + 3 * hourH);
		finger('pointercancel', y + 3 * hourH);
		await sleep(50);
		if (range()) problems.push('an interrupted draw left its block');
		if (start.value !== kept) problems.push(`an interrupted draw set the start to ${start.value}`);
		return problems.length === 0 || problems.join('; ');
	});

	await check('Daily Planner: tasks and blocks drag onto the hours and off, between tasks, to another day, to next week and into another month', async () => {
		const problems: string[] = [];
		if (!(await app.plugins.enablePlugin('daily-planner'))) return 'failed to enable daily-planner';
		const prevFile = workspace.getActiveFile();
		// A fixed month, well away from today: a Wednesday near its end, so next week and next month are a page away.
		const day = '2031-01-29';
		const note = (iso: string) => `Daily/${iso}.md`;
		const read = async (iso: string) => { const f = vault.getFileByPath(note(iso)); return f ? vault.read(f) : ''; };
		type PlannerView = { setDate(iso: string): void; setMode(m: 'day' | 'week' | 'month'): void };
		try {
			if (!vault.getAbstractFileByPath('Daily')) await vault.createFolder('Daily');
			await vault.create(note(day), '# Day\n\n## Schedule\n- [ ] 09:00–10:30 Drag lecture\n\n## Tasks\n- [ ] Drag first\n- [ ] Drag second\n- [ ] Drag third\n- [/] Drag state\n');
			await sleep(450);
			app.commands.executeCommandById('daily-planner:open-planner');
			await until(() => workspace.getLeavesOfType('daily-planner-view').length > 0, 3000);
			const view = workspace.getLeavesOfType('daily-planner-view')[0]!.view as unknown as PlannerView;
			view.setMode('day');
			view.setDate(day);
			await until(() => !!document.querySelector('.dp-view .dp-timeline'), 3000);

			/** Drag `from` and drop it on `to` (at a point, or its middle), as the browser does, with time over it first. */
			const drag = async (from: Element | null | undefined, to: () => Element | null | undefined, at?: (r: DOMRect) => { x: number; y: number }, hold = 0) => {
				if (!from) return false;
				const dt = new DataTransfer();
				const ev = (type: string, el: Element, x = 0, y = 0) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
				ev('dragstart', from);
				if (hold) await sleep(hold);
				const target = to();
				if (!target) { ev('dragend', from); return false; }
				const r = target.getBoundingClientRect();
				const p = at ? at(r) : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
				ev('dragover', target, p.x, p.y);
				ev('drop', target, p.x, p.y);
				ev('dragend', from);
				await sleep(350);
				return true;
			};
			const row = (text: string) => [...document.querySelectorAll<HTMLElement>('.dp-view .dp-task-row, .dp-view .dp-week-task, .dp-view .dp-week-block, .dp-view .dp-month-item')].find((r) => r.textContent?.includes(text));
			const block = (text: string) => [...document.querySelectorAll<HTMLElement>('.dp-view .dp-block')].find((b) => b.textContent?.includes(text));

			// Every task state is drawn as notes draw it, and a click moves it on as notes do: under way to cancelled.
			{
				const box = () => row('Drag state')?.querySelector<HTMLElement>('.dp-checkbox');
				if (box()?.dataset.task !== '/' || box()?.getAttribute('aria-checked') !== 'mixed') problems.push(`an under way task's box: ${box()?.outerHTML.slice(0, 120)}`);
				box()?.click();
				await until(async () => (await read(day)).includes('- [-] Drag state'), 2000);
				if (!(await read(day)).includes('- [-] Drag state')) problems.push(`a click on under way: ${JSON.stringify(await read(day))}`);
				await until(() => box()?.dataset.task === '-', 2000);
				if (box()?.dataset.task !== '-' || !row('Drag state')?.classList.contains('is-done')) problems.push('a cancelled task is not drawn cancelled');
			}

			// Onto the hours: "Drag first" at 14:00, for the usual hour; the lecture to 11:15, keeping its hour and a half.
			const s = (app.plugins.getPlugin('daily-planner') as unknown as { settings: { timelineStartHour: number; timelineEndHour: number; defaultBlockMinutes: number } }).settings;
			const yAt = (r: DOMRect, min: number) => r.top + ((min - s.timelineStartHour * 60) / ((s.timelineEndHour - s.timelineStartHour) * 60)) * r.height + 1;
			await drag(row('Drag first')?.querySelector('.dp-task-link'), () => document.querySelector('.dp-view .dp-timeline'), (r) => ({ x: r.left + r.width * 0.7, y: yAt(r, 14 * 60) }));
			let text = await read(day);
			const end = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
			if (!text.includes(`- [ ] 14:00–${end(14 * 60 + s.defaultBlockMinutes)} Drag first`) || /## Tasks[\s\S]*Drag first/.test(text)) problems.push(`onto the hours: ${JSON.stringify(text)}`);
			await drag(block('Drag lecture'), () => document.querySelector('.dp-view .dp-timeline'), (r) => ({ x: r.left + r.width * 0.7, y: yAt(r, 11 * 60 + 15) }));
			text = await read(day);
			if (!text.includes('- [ ] 11:15–12:45 Drag lecture')) problems.push(`a block moved on the hours: ${JSON.stringify(text)}`);

			// Off the hours, into the tasks before "Drag second": its time goes.
			await drag(block('Drag lecture'), () => row('Drag second'), (r) => ({ x: r.left + 10, y: r.top + 2 }));
			text = await read(day);
			if (!/## Tasks\n- \[ \] Drag lecture\n- \[ \] Drag second/.test(text)) problems.push(`off the hours, between tasks: ${JSON.stringify(text)}`);
			// Between tasks: "Drag third" before "Drag lecture".
			await drag(row('Drag third'), () => row('Drag lecture'), (r) => ({ x: r.left + 10, y: r.top + 2 }));
			text = await read(day);
			if (!/## Tasks\n- \[ \] Drag third\n- \[ \] Drag lecture\n- \[ \] Drag second\n/.test(text)) problems.push(`reordered: ${JSON.stringify(text)}`);

			// Drawing on the hours: down from 13:00 to 14:30 fills the form's times; with a title, it is a block there.
			{
				const tl = () => document.querySelector<HTMLElement>('.dp-view .dp-timeline')!;
				const track = (h: number) => document.querySelector<HTMLElement>(`.dp-view .dp-hour-track[data-dp-key="hour-${h}"]`);
				const pe = (type: string, el: Element, y: number) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, button: 0, clientX: tl().getBoundingClientRect().left + 200, clientY: y }));
				const t13 = track(13);
				if (!t13) problems.push('no 13:00 to draw from');
				else {
					pe('pointerdown', t13, yAt(tl().getBoundingClientRect(), 13 * 60) + 2);
					pe('pointermove', t13, yAt(tl().getBoundingClientRect(), 14 * 60 + 25));
					pe('pointerup', t13, yAt(tl().getBoundingClientRect(), 14 * 60 + 25));
					t13.click();
					await sleep(50);
					const start = document.querySelector<HTMLInputElement>('.dp-block-form input[aria-label="Start time"]')?.value;
					const finish = document.querySelector<HTMLInputElement>('.dp-block-form input[aria-label="End time"]')?.value;
					if (start !== '13:00' || finish !== '14:30') problems.push(`drawing 13:00 to 14:25 gave ${start}–${finish}`);
					const title = document.querySelector<HTMLInputElement>('.dp-block-form .dp-input-grow')!;
					title.value = 'Drawn block';
					document.querySelector('.dp-block-form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
					await until(async () => (await read(day)).includes('Drawn block'), 2000);
					if (!(await read(day)).includes('13:00–14:30 Drawn block')) problems.push(`the drawn block: ${JSON.stringify(await read(day))}`);
				}
				// Resizing: its bottom edge down to 15:00, its top edge up to 12:45.
				await until(() => !!block('Drawn block'), 2000);
				const edge = (which: string) => block('Drawn block')?.querySelector<HTMLElement>(`.dp-block-resize.is-${which}`);
				const bottom = edge('bottom');
				if (!bottom) problems.push('a block has no bottom edge to resize by');
				else {
					pe('pointerdown', bottom, bottom.getBoundingClientRect().top + 2);
					pe('pointermove', bottom, yAt(tl().getBoundingClientRect(), 15 * 60) + 2);
					pe('pointerup', bottom, yAt(tl().getBoundingClientRect(), 15 * 60) + 2);
					await until(async () => (await read(day)).includes('13:00–15:00 Drawn block'), 2000);
					if (!(await read(day)).includes('13:00–15:00 Drawn block')) problems.push(`resized at the bottom: ${JSON.stringify(await read(day))}`);
				}
				// Drawn again since the save: the edge of the block as it was would change a line the note no longer has.
				if (!await until(() => !!block('Drawn block')?.getAttribute('aria-label')?.startsWith('13:00–15:00'), 5000)) problems.push(`the resized block was not drawn again: ${block('Drawn block')?.getAttribute('aria-label')}`);
				const top = edge('top');
				if (top) {
					pe('pointerdown', top, top.getBoundingClientRect().top + 2);
					pe('pointermove', top, yAt(tl().getBoundingClientRect(), 12 * 60 + 45) + 2);
					pe('pointerup', top, yAt(tl().getBoundingClientRect(), 12 * 60 + 45) + 2);
					await until(async () => (await read(day)).includes('12:45–15:00 Drawn block'), 2000);
					if (!(await read(day)).includes('12:45–15:00 Drawn block')) problems.push(`resized at the top: ${JSON.stringify(await read(day))}`);
				}
				if (workspace.getActiveViewOfType(MarkdownView)) problems.push('resizing a block opened its note');
			}

			/** Moved to another day: written there, then gone from here. A new day's note is made first, which can take a while. */
			const moved = (iso: string, line: string, name: string) => until(async () => (await read(iso)).includes(line) && !(await read(day)).includes(name), 8000);
			// Week: to the next day, keeping a block's time.
			view.setMode('week');
			await until(() => document.querySelectorAll('.dp-week-col').length === 7, 3000);
			const col = (iso: string) => document.querySelector(`.dp-week-col [aria-label="Add task for ${iso}"]`)?.closest<HTMLElement>('.dp-week-col') ?? undefined;
			await drag(row('Drag first')?.querySelector('.dp-task-link'), () => col('2031-01-30'));
			if (!(await moved('2031-01-30', '- [ ] 14:00–', 'Drag first'))) problems.push(`to the next day: ${JSON.stringify(await read('2031-01-30'))}`);
			// To next week, holding over Next until the page turns.
			const next = () => document.querySelector<HTMLElement>('.dp-toolbar [data-dp-key="next"]');
			{
				const from = row('Drag second')?.querySelector('.dp-task-link');
				const dt = new DataTransfer();
				from?.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
				next()?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
				await sleep(800);
				const target = col('2031-02-05');
				if (!target) problems.push('holding over Next did not turn to next week');
				else {
					target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
					await sleep(1000);
					if (!col('2031-02-05')) problems.push('the week kept turning after the drag left Next');
					col('2031-02-05')?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
					if (!(await moved('2031-02-05', '- [ ] Drag second', 'Drag second'))) problems.push(`to next week: ${JSON.stringify(await read('2031-02-05'))}`);
				}
			}

			// Month: across days, and into the next month through the days shown from it.
			view.setDate(day);
			view.setMode('month');
			await until(() => document.querySelectorAll('.dp-month-cell').length === 42, 3000);
			const cell = (iso: string) => document.querySelector<HTMLElement>(`.dp-month-cell[data-dp-key="month:${iso}"], .dp-month-cell [data-dp-key="month:${iso}"]`)?.closest<HTMLElement>('.dp-month-cell') ?? null;
			await drag(row('Drag third'), () => cell('2031-01-14'));
			if (!(await moved('2031-01-14', '- [ ] Drag third', 'Drag third'))) problems.push(`across days in Month: ${JSON.stringify(await read('2031-01-14'))}`);
			await drag(row('Drag lecture'), () => cell('2031-02-03'));
			if (!(await moved('2031-02-03', '- [ ] Drag lecture', 'Drag lecture'))) problems.push(`into next month's days: ${JSON.stringify(await read('2031-02-03'))}`);
			// The keyboard's drag: ⌥ and the arrows move what a drag moves, and the keyboard stays on it.
			{
				const kday = '2031-03-12';
				await vault.create(note(kday), '# Day\n\n## Schedule\n- [ ] 10:00–11:00 Key block\n\n## Tasks\n- [ ] Key one\n- [ ] Key two\n- [ ] Key three\n');
				await sleep(450);
				view.setMode('day');
				view.setDate(kday);
				await until(() => !!block('Key block'), 3000);
				const alt = (el: Element | null | undefined, key: string, shift = false) => el?.dispatchEvent(new KeyboardEvent('keydown', { key, altKey: true, shiftKey: shift, bubbles: true, cancelable: true }));
				const has = (iso: string, text: string) => until(async () => (await read(iso)).includes(text), 8000);
				// Press, see it in the note, then wait for the planner to be drawn again: until then the old row is still
				// there with the keyboard, and the next press on it would move the task from the day it has left.
				const move = async (el: Element | null | undefined, key: string, iso: string, want: string, what: string, shift = false) => {
					if (!el) { problems.push(`${what}: nothing to press it on`); return; }
					alt(el, key, shift);
					if (!(await has(iso, want))) problems.push(`${what}: ${JSON.stringify(await read(iso))}`);
					else if (!(await until(() => !el.isConnected, 8000))) problems.push(`${what}: the planner was not drawn again`);
				};
				const focusedOn = (text: string) => (document.activeElement as HTMLElement | null)?.dataset.dpKey?.endsWith(`:${text}`) ?? false;
				block('Key block')?.focus();
				await move(block('Key block'), 'ArrowDown', kday, '10:15–11:15 Key block', '⌥↓ on a block');
				await until(() => focusedOn('Key block'), 1500);
				if (!focusedOn('Key block')) problems.push('the keyboard left a block it moved');
				await move(block('Key block'), 'ArrowDown', kday, '10:15–11:30 Key block', '⇧⌥↓ on a block', true);
				const link = (text: string) => row(text)?.querySelector<HTMLElement>('.dp-task-link');
				link('Key one')?.focus();
				await move(link('Key one'), 'ArrowDown', kday, '- [ ] Key two\n- [ ] Key one\n- [ ] Key three', '⌥↓ on a task');
				await until(() => focusedOn('Key one'), 1500);
				await move(link('Key one'), 'ArrowDown', kday, '- [ ] Key three\n- [ ] Key one', '⌥↓ to the end of the list');
				await move(link('Key three'), 'ArrowRight', '2031-03-13', '- [ ] Key three', '⌥→ on a task in Day');
				view.setMode('week');
				await until(() => document.querySelectorAll('.dp-week-col').length === 7, 3000);
				link('Key two')?.focus();
				await move(link('Key two'), 'ArrowRight', '2031-03-13', '- [ ] Key two', '⌥→ in Week');
				await until(() => focusedOn('Key two'), 1500);
				if (!focusedOn('Key two')) problems.push('the keyboard left a task it moved in Week');
				await move(link('Key two'), 'ArrowDown', '2031-03-20', '- [ ] Key two', '⌥↓ in Week (a week on)');
				// Pressed again at once, and as soon as the note is written: one move, and no copy on another day.
				view.setDate('2031-04-02');
				await vault.create(note('2031-04-02'), '# Day\n\n## Tasks\n- [ ] Key twice\n');
				await until(() => !!link('Key twice'), 8000);
				const old = link('Key twice');
				alt(old, 'ArrowRight');
				alt(old, 'ArrowDown');
				if (!(await has('2031-04-03', '- [ ] Key twice'))) problems.push(`two presses: ${JSON.stringify(await read('2031-04-03'))}`);
				alt(old, 'ArrowDown');
				await until(() => !old?.isConnected, 8000);
				await sleep(400);
				const at: string[] = [];
				for (const iso of ['2031-04-02', '2031-04-03', '2031-04-09', '2031-04-10']) for (const _ of (await read(iso)).matchAll(/Key twice/g)) at.push(iso);
				if (at.join() !== '2031-04-03') problems.push(`pressed twice, the task is on ${at.join(' and ') || 'no day'}`);
			}
			// The planner is the colour of a note's page.
			{
				const body = document.querySelector<HTMLElement>('.dp-body')!;
				const probe = body.createDiv();
				probe.style.background = 'var(--rs-bg)';
				const page = getComputedStyle(probe).backgroundColor;
				probe.remove();
				if (getComputedStyle(body).backgroundColor !== page) problems.push(`the planner is ${getComputedStyle(body).backgroundColor}, not the page's ${page}`);
			}
		} finally {
			workspace.detachLeavesOfType('daily-planner-view');
			await sleep(80);
			await app.plugins.disablePlugin('daily-planner');
			if (prevFile) await workspace.getLeaf(false).openFile(prevFile);
			const dailyDir = vault.getAbstractFileByPath('Daily');
			if (dailyDir) await vault.delete(dailyDir, true);
		}
		return problems.length === 0 || problems.join('; ');
	});
}
