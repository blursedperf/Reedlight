/**
 * Checking the example trove (npm run check:example): the shots run, opened on a fresh copy of the example, goes
 * through its tour notes and planks, checks each draws what it should, and captures a screenshot of each to
 * RAGSTONE_SMOKE_OUT. Its report lists the checks, as the smoke run's does.
 */
import { type App, MarkdownView, type TFile } from '@ragstone/api';
import { todayIso, welcomeNote } from './welcome-note';

interface Check { name: string; ok: boolean; detail?: string; ms: number }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(test: () => boolean, ms: number): Promise<boolean> {
	const end = Date.now() + ms;
	while (Date.now() < end) { if (test()) return true; await sleep(50); }
	return test();
}

type Jetty = { open(o?: { plank?: string; query?: string }): void; close(hide?: boolean): void; dismissHint(): void };

/** Whether the open trove is Ragstone's example trove. */
export async function isExampleTrove(app: App): Promise<boolean> {
	return app.vault.adapter.exists(`${app.vault.configDir}/example.json`);
}

export async function runExampleCheck(app: App): Promise<void> {
	const { workspace, vault } = app;
	const jetty = (app as unknown as { jettyUI: Jetty }).jettyUI;
	const checks: Check[] = [];
	const shot = async (name: string) => { await sleep(400); await app.host.app.capture?.(`example-${name}`); };
	const check = async (name: string, fn: () => Promise<true | string>) => {
		const start = performance.now();
		try {
			const r = await fn();
			checks.push({ name, ok: r === true, ...(r === true ? {} : { detail: r }), ms: Math.round(performance.now() - start) });
		} catch (e) {
			checks.push({ name, ok: false, detail: e instanceof Error ? e.message : String(e), ms: Math.round(performance.now() - start) });
		}
	};
	jetty.dismissHint();
	await until(() => app.spellchecker.ready, 15000);
	const file = (path: string) => vault.getFileByPath(path);
	const leaf = workspace.getLeaf(false);
	const open = async (path: string) => {
		const f = file(path);
		if (!f) throw new Error(`${path} is not in the example`);
		await leaf.openFile(f);
		await sleep(300);
		return leaf.view;
	};
	/** A note open in live preview: its databases drawn as tables, none with an error. */
	const note = async (path: string, name: string, opts: { databases?: number; reading?: boolean } = {}) => {
		const view = await open(path);
		if (!(view instanceof MarkdownView)) return `${path} did not open as a note`;
		const el = view.contentEl;
		const problems: string[] = [];
		const want = opts.databases ?? 0;
		if (want) {
			// The editor draws what is on screen: bring the last database into view (the cursor stays where it is).
			const lines = view.editor.getValue().split('\n');
			let last = -1;
			lines.forEach((l, i) => { if (l.startsWith('```base') || /!\[\[[^\]]+\.base/.test(l)) last = i; });
			// Pictures, recordings and PDFs above it grow as they load and push it down: keep it in view until it is drawn.
			await until(() => {
				if (last >= 0) view.editor.scrollIntoView({ from: { line: last, ch: 0 }, to: { line: last, ch: 0 } }, true);
				return el.querySelectorAll('.database-table').length >= want;
			}, 6000);
			const n = el.querySelectorAll('.database-table').length;
			if (n < want) problems.push(`${n} of ${want} databases drawn`);
		}
		const err = el.querySelector('.database-error');
		if (err) problems.push(`database error: ${err.textContent}`);
		await shot(name);
		if (opts.reading) {
			await view.setMode('preview');
			await sleep(400);
			if (want && el.querySelectorAll('.markdown-reading-view .database-table').length < want) problems.push('databases missing in reading view');
			await shot(`${name}-reading`);
			await view.setMode('source');
		}
		return problems.length ? problems.join('; ') : true;
	};

	await check('every example date is filled in, in notes and their names', async () => {
		const left: string[] = [];
		for (const f of vault.getFiles()) {
			if (f.path.includes('{{example-date')) left.push(f.path);
			else if ((f.extension === 'md' || f.extension === 'base') && (await vault.read(f)).includes('{{example-date')) left.push(f.path);
		}
		return left.length ? `still to fill: ${left.join(', ')}` : true;
	});
	await check('every built-in plugin is on', async () => {
		const off = ['aglc-citations', 'bluebook-citations', 'tasks', 'daily-planner', 'pomodoro-flashcards', 'whole-tree-search', 'database'].filter((id) => !app.plugins.getPlugin(id));
		return off.length ? `off: ${off.join(', ')}` : true;
	});
	await check('The guide: its contents, and a page with its pictures', async () => {
		const r = await note('Ragstone guide/Ragstone guide.md', 'guide');
		if (r !== true) return r;
		const view = await open('Ragstone guide/10 Appearance.md');
		const pictures = () => [...view.containerEl.querySelectorAll<HTMLImageElement>('img')].filter((i) => i.complete && i.naturalWidth > 0).length;
		const ok = await until(() => pictures() >= 1, 4000);
		await shot('guide-appearance');
		return ok ? true : 'no picture shown in the Appearance page';
	});
	await check('Start here: the tour and checklist', () => note('Start here.md', 'start-here'));
	await check('Appearance and styles: Focus, Air, 23 palettes and retro caret', () => note('Ragstone tour/Appearance and styles.md', 'appearance-and-styles'));
	await check('Formatting: every kind of Markdown, with two words spelt wrong marked', async () => {
		const r = await note('Ragstone tour/Formatting.md', 'formatting', { reading: true });
		if (r !== true) return r;
		// Spelling is marked where the note is on screen: go to its Spelling section.
		const view = leaf.view as MarkdownView;
		const line = view.editor.getValue().split('\n').findIndex((l) => l.startsWith('These two words'));
		view.editor.setCursor({ line, ch: 0 });
		view.editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);
		await until(() => leaf.view.containerEl.querySelectorAll('.cm-misspelled').length >= 2, 3000);
		await shot('spelling');
		const marked = [...leaf.view.containerEl.querySelectorAll('.cm-misspelled')].map((e) => e.textContent);
		const wrong = marked.filter((w) => !['recieve', 'seperate'].includes(w ?? ''));
		if (marked.length < 2) return `words spelt wrong not marked (${marked.join(', ')})`;
		return wrong.length ? `also marked: ${wrong.join(', ')}` : true;
	});
	await check('Callouts: four boxes with their headings, as you write and in reading view', async () => {
		const view = await open('Ragstone tour/Formatting.md');
		if (!(view instanceof MarkdownView)) return 'Formatting did not open as a note';
		const line = view.editor.getValue().split('\n').indexOf('## Callouts');
		if (line < 0) return 'no Callouts section';
		// The cursor on the section's heading, so every callout is drawn without its marks.
		view.editor.setCursor({ line, ch: 0 });
		const want = 'Learn the equation first|Warning|Where does the oxygen come from?|What a leaf needs';
		const titles = (selector: string) => [...view.containerEl.querySelectorAll<HTMLElement>(selector)].map((t) => t.innerText.trim()).join('|');
		const problems: string[] = [];
		// The note goes back to where it was last read as it opens: keep the section in view until it stays there.
		const onScreen = () => {
			const at = view.containerEl.querySelector('.cm-lp-callout-title')?.getBoundingClientRect();
			const pane = view.containerEl.getBoundingClientRect();
			return !!at && at.top > pane.top && at.bottom < pane.bottom;
		};
		let steady = 0;
		await until(() => {
			steady = onScreen() ? steady + 1 : 0;
			if (!steady) view.editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);
			return steady >= 6;
		}, 5000);
		if (!onScreen()) problems.push('the callouts are not on screen');
		if (!await until(() => titles('.cm-lp-callout-title') === want, 3000)) problems.push(`as you write: ${titles('.cm-lp-callout-title')}`);
		await sleep(400);
		const misspelt = [...view.containerEl.querySelectorAll('.cm-misspelled')].map((e) => e.textContent);
		if (misspelt.length) problems.push(`marked as misspelt: ${misspelt.join(', ')}`);
		await shot('callouts');
		await view.setMode('preview');
		if (!await until(() => titles('.callout-title') === want, 3000)) problems.push(`in reading view: ${titles('.callout-title')}`);
		view.containerEl.querySelector('.callout')?.scrollIntoView({ block: 'start' });
		await shot('callouts-reading');
		await view.setMode('source');
		return problems.length ? problems.join('; ') : true;
	});
	await check('Typing shortcuts', () => note('Ragstone tour/Typing shortcuts.md', 'typing-shortcuts'));
	await check('Properties: a field for each kind', async () => {
		const view = await open('Ragstone tour/Properties.md');
		const el = view.containerEl;
		await until(() => el.querySelectorAll('.metadata-property').length >= 9, 3000);
		const kinds = new Set([...el.querySelectorAll<HTMLElement>('.metadata-property')].map((p) => p.dataset.type ?? ''));
		// A long table starts with its first three; "Show 6 more" shows the rest.
		if (!el.querySelector('.cm-properties.is-part')) return 'the properties did not start folded';
		el.querySelector<HTMLElement>('.cm-properties .metadata-more-button')?.click();
		await shot('properties');
		const missing = ['text', 'list', 'number', 'checkbox', 'date'].filter((k) => !kinds.has(k));
		return missing.length ? `no ${missing.join(', ')} field (saw ${[...kinds].join(', ')})` : true;
	});
	await check('Tables', () => note('Ragstone tour/Tables.md', 'tables'));
	await check('Links and embeds: a note, a section, a picture, a recording, a PDF, a database', async () => {
		const r = await note('Ragstone tour/Links and embeds.md', 'links-and-embeds', { databases: 1, reading: true });
		const el = leaf.view.containerEl;
		if (r !== true) return r;
		await until(() => !!el.querySelector('img'), 3000);
		if (!el.querySelector('img')) return 'the picture was not shown';
		// The sample reading, from its second page (printed 102).
		const pdf = () => el.querySelector<HTMLElement>('.pdf-embed');
		if (!(await until(() => !!pdf()?.querySelector('.pdf-page[data-page="2"] .textLayer span'), 8000))) return `the PDF was not shown: ${pdf()?.textContent ?? 'no box'}`;
		pdf()!.scrollIntoView({ block: 'center' });
		// The pointer on its title, so the embed's </> button shows beside the PDF's open button.
		const title = pdf()!.querySelector('.pdf-embed-title')!.getBoundingClientRect();
		await app.host.app.pointerAt?.(title.left + title.width / 2, title.top + title.height / 2);
		await shot('pdf-embed');
		await app.host.app.pointerAt?.(1, 1);
		return (pdf()!.querySelector('.pdf-embed-title')?.textContent ?? '').includes('p. 102') || `the PDF's title: ${pdf()!.querySelector('.pdf-embed-title')?.textContent}`;
	});
	await check('Databases: an embed, an inline block, and Show more pagination', async () => {
		const r = await note('Ragstone tour/Databases.md', 'databases', { databases: 2, reading: true });
		if (r !== true) return r;
		const more = leaf.view.containerEl.querySelector('.database-more-row .database-more-button');
		return more ? true : 'no Show more pagination bar on the multi-row embedded database block';
	});
	await check('Books.base: four views, books grouped by status', async () => {
		const view = await open('Reading list/Books.base');
		const el = view.containerEl;
		await until(() => !!el.querySelector('.database-table'), 4000);
		const rows = el.querySelectorAll('.database-table tbody tr td[data-col="file.name"]').length;
		await shot('books');
		if (el.querySelector('.database-error')) return `error: ${el.querySelector('.database-error')!.textContent}`;
		if (rows !== 6) return `${rows} books listed, not 6`;
		// Sorted by rating, best first, then by year: the two five-star books first among the finished ones.
		const finished = [...el.querySelectorAll('.database-table tbody tr td[data-col="file.name"]')].slice(0, 3).map((c) => c.textContent).join('|');
		if (finished !== 'Pride and Prejudice|The Left Hand of Darkness|Frankenstein') return `finished books in the order ${finished}`;
		// The Sort button shows the two sorts as rows (closed again after, so the file is not changed).
		el.querySelector<HTMLElement>('[data-focus-key="sort"]')?.click();
		const shown = await until(() => el.querySelectorAll('.database-sort-row').length === 2, 2000);
		await shot('books-sorts');
		el.querySelector<HTMLElement>('[data-focus-key="sort"]')?.click();
		if (!shown) return 'the Sort button did not show two sorts';
		// The pointer on the edge at the author heading's right: the line that drags the column wider or narrower.
		await sleep(100);
		const grip = el.querySelector<HTMLElement>('thead th[data-col="note.author"] .database-resize')?.getBoundingClientRect();
		if (!grip) return 'no edge to resize the author column';
		await app.host.app.pointerAt?.(grip.left + grip.width / 2, grip.top + grip.height / 2);
		await shot('books-resize');
		await app.host.app.pointerAt?.(1, 1);
		return true;
	});
	await check('Assignments.base: a table, and a kanban board by status', async () => {
		const view = await open('Assignments/Assignments.base');
		await until(() => !!view.containerEl.querySelector('.database-table'), 4000);
		await shot('assignments');
		if (!view.containerEl.querySelector('.database-table')) return 'no table';
		[...view.containerEl.querySelectorAll<HTMLElement>('.database-toolbar .segment')].find((t) => t.textContent === 'Board')?.click();
		await until(() => !!view.containerEl.querySelector('.database-board'), 3000);
		await shot('assignments-board');
		const cols = [...view.containerEl.querySelectorAll('.database-board-column')].map((c) => `${c.querySelector('.database-board-title')?.textContent}:${c.querySelectorAll('.database-card').length}`).join('|');
		return cols === 'Drafting:1|Not started:1|Researching:1' || `the board's columns: ${cols}`;
	});
	await check('Cell structure: a topic note with a table and cards', () => note('Biology/Cells/Cell structure.md', 'cell-structure'));
	await check('Steam power: a timeline and a page link', () => note('History/Industrial Revolution/Steam power.md', 'steam-power'));
	await check('Law: a topic note embedding its cases', () => note('Law/Torts/Duty of care.md', 'duty-of-care', { databases: 1 }));
	await check('Law: a case brief', () => note('Law/Torts/Donoghue v Stevenson.md', 'case-brief'));
	await check('Week 3 lecture: the recording plays in the note', async () => {
		const r = await note('Biology/Cells/Week 3 lecture.md', 'lecture');
		if (r !== true) return r;
		return (await until(() => !!leaf.view.containerEl.querySelector('audio, video, .media-embed, .cm-media-embed'), 3000)) ? true : 'no player';
	});
	await check('Reading notes: the reading opens beside them, at its page', async () => {
		const r = await note('History/Industrial Revolution/Reading notes.md', 'reading-notes');
		if (r !== true) return r;
		await workspace.openLinkText('Steam and the factory (sample reading).pdf#page=2', 'History/Industrial Revolution/Reading notes.md');
		const ok = await until(() => !!document.querySelector('.workspace-leaf .pdf-page canvas, .workspace-leaf canvas'), 6000);
		await sleep(800);
		await shot('reading-pdf');
		return ok ? true : 'the PDF did not draw';
	});
	await check('Week 3 lecture: the recording opens in a tab of its own', async () => {
		await workspace.openLinkText('Week 3 lecture.wav', 'Biology/Cells/Week 3 lecture.md');
		const ok = await until(() => !!document.querySelector('.workspace-leaf audio, .workspace-leaf video'), 3000);
		await shot('lecture-tab');
		return ok ? true : 'no player';
	});
	await check('Tasks: the plank lists them, overdue first', async () => {
		await open('Tasks.md');
		jetty.open({ plank: 'tasks:tasks' });
		const ok = await until(() => document.querySelectorAll('.jetty-plank .jetty-item').length >= 6, 4000);
		await shot('tasks-plank');
		const text = document.querySelector('.jetty-plank')?.textContent ?? '';
		jetty.close(true);
		if (!ok) return 'fewer than 6 tasks listed';
		return /overdue/i.test(text) ? true : 'no overdue group';
	});
	await check('Flashcards: the Flashcards plank has the Ragstone tour deck', async () => {
		jetty.open({ plank: 'pomodoro-flashcards:flashcards' });
		const ok = await until(() => (document.querySelector('.jetty-plank')?.textContent ?? '').includes('Ragstone tour'), 4000);
		await shot('flashcards-plank');
		jetty.close(true);
		return ok ? true : 'no Ragstone tour deck';
	});
	await check('The Properties plank', async () => {
		jetty.open({ plank: 'database:properties' });
		const ok = await until(() => (document.querySelector('.jetty-plank')?.textContent ?? '').includes('genres'), 4000);
		await shot('properties-plank');
		jetty.close(true);
		return ok ? true : 'genres is not listed';
	});
	await check('Whole-tree search: ~membrane finds the outline', async () => {
		jetty.open({ query: '~membrane' });
		const ok = await until(() => (document.querySelector('.jetty')?.textContent ?? '').includes('Biology outline'), 4000);
		await shot('outline-search');
		jetty.close(true);
		return ok ? true : 'Biology outline not found';
	});
	await check("Daily planner: the Daily plank comes after Trove, has today's note, and the planner opens", async () => {
		const first = app.jetty.orderedPlanks().slice(0, 3).map((p) => p.id).join(', ');
		if (first !== 'core:trove, daily-planner:daily, tasks:tasks') return `the first planks are ${first}`;
		jetty.open({ plank: 'daily-planner:daily' });
		const ok = await until(() => (document.querySelector('.jetty-plank')?.textContent ?? '').includes('Torts tutorial'), 4000);
		await shot('daily-plank');
		if (!ok) { jetty.close(true); return "today's schedule is not in the Daily plank"; }
		// Another day chosen: a Today button joins the calendar's header, and everything in it stays inside the calendar.
		const other = [...document.querySelectorAll<HTMLElement>('.dp-mini-cal-day')].find((d) => !d.matches('.is-today, .is-outside') && d.offsetParent);
		other?.click();
		const away = await until(() => !!document.querySelector('.dp-mini-cal-today'), 3000);
		await shot('daily-plank-another-day');
		const cal = document.querySelector('.dp-mini-cal')?.getBoundingClientRect();
		const outside = [...document.querySelectorAll<HTMLElement>('.dp-mini-cal-head > *')]
			.filter((b) => b.offsetParent && cal && (b.getBoundingClientRect().right > cal.right - 1 || b.getBoundingClientRect().left < cal.left))
			.map((b) => b.textContent || b.getAttribute('aria-label'));
		// The month is all there beside the agenda, so there is no week strip to open.
		const expand = document.querySelector<HTMLElement>('.dp-mini-cal-expand');
		if (expand?.offsetParent) outside.push('a Show full month button beside the whole month');
		document.querySelector<HTMLElement>('.dp-mini-cal-today')?.click();
		jetty.close(true);
		if (!away) return 'no Today button with another day chosen';
		if (outside.length) return `outside the calendar: ${outside.join(', ')}`;
		app.commands.executeCommandById('daily-planner:open-planner');
		const opened = await until(() => workspace.getLeavesOfType('daily-planner-view').length > 0, 4000);
		await shot('daily-planner');
		for (const l of workspace.getLeavesOfType('daily-planner-view')) l.detach();
		await sleep(80);
		return opened ? true : 'the planner did not open';
	});
	await check('Trove: Biology, History and Law', async () => {
		jetty.open({ plank: 'core:trove' });
		const ok = await until(() => { const t = document.querySelector('.jetty-plank')?.textContent ?? ''; return ['Biology', 'History', 'Law'].every((n) => t.includes(n)); }, 4000);
		await shot('trove');
		jetty.close(true);
		return ok ? true : 'the folders are not listed';
	});
	await check('Law: AGLC4 finds the mistake made on purpose in the essay', async () => {
		await open('Law/Negligence essay.md');
		const count = () => Number(app.statusBarEl.querySelector('.aglc-status-error-count')?.textContent ?? '0');
		const ok = await until(() => count() >= 1, 5000);
		await shot('aglc-essay');
		return ok ? true : 'no AGLC4 error counted in the status bar';
	});
	await check('Law: Bluebook finds the mistake made on purpose in the US memo, and leaves the AGLC4 essay alone', async () => {
		await open('Law/United States/Equal protection memo.md');
		const ok = await until(() => !!app.statusBarEl.querySelector('.bb-status-err'), 5000);
		await shot('bluebook-memo');
		await open('Law/Negligence essay.md');
		const left = await until(() => !!app.statusBarEl.querySelector('.bb-status-is-off'), 3000);
		if (!ok) return 'no Bluebook error counted in the status bar';
		return left ? true : 'Bluebook checks the AGLC4 essay';
	});
	await check("A new trove's welcome note: properties of each kind and a database", async () => {
		const welcome = await vault.create('Welcome (check).md', welcomeNote(todayIso()));
		const r = await note(welcome.path, 'welcome', { databases: 1, reading: true });
		const view = await open(welcome.path);
		const top = view.containerEl.querySelector('.cm-scroller');
		if (top) top.scrollTop = 0;
		await shot('welcome-top');
		await workspace.getLeaf(false).openFile(file('Start here.md')!);
		await sleep(100);
		await vault.delete(welcome);
		return r;
	});
	const startHere = file('Start here.md') as TFile | null;
	if (startHere) await leaf.openFile(startHere);
	app.host.app.smokeReport?.({ ok: checks.every((c) => c.ok), checks, notices: [] });
}
