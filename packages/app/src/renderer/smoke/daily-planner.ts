/**
 * Smoke checks: the Daily Planner's calendars and cards, recorded step by step as they are now (SPLIT_PLAN.md,
 * step 0), so moving the planner's code into files of its own cannot change them unseen.
 */
import { type App } from '@reedlight/api';
import { type CheckFn, modKeys, sameSteps, sleep, until } from './harness';

type PlannerView = { setDate(iso: string): void; setMode(m: 'day' | 'week' | 'month'): void };

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The Daily Planner: moving round its calendars, and what its cards show and write. */
export async function plannerChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace } = app;
	const note = (iso: string) => `Daily/${iso}.md`;
	const read = async (iso: string) => { const f = vault.getFileByPath(note(iso)); return f ? vault.read(f) : ''; };
	const q = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(`.dp-view ${sel}`);
	const qa = <T extends HTMLElement = HTMLElement>(sel: string) => [...document.querySelectorAll<T>(`.dp-view ${sel}`)];
	/** Open the planner on `iso` in `mode`; returns its view. */
	const plannerOn = async (iso: string, mode: 'day' | 'week' | 'month' = 'day') => {
		if (!workspace.getLeavesOfType('daily-planner-view').length) app.commands.executeCommandById('daily-planner:open-planner');
		await until(() => workspace.getLeavesOfType('daily-planner-view').length > 0, 3000);
		const view = workspace.getLeavesOfType('daily-planner-view')[0]!.view as unknown as PlannerView;
		view.setMode(mode);
		view.setDate(iso);
		await sleep(200);
		return view;
	};
	const finish = async () => {
		workspace.detachLeavesOfType('daily-planner-view');
		await sleep(80);
		await app.plugins.disablePlugin('daily-planner');
		for (const p of ['Daily', 'Planner smoke']) { const f = vault.getAbstractFileByPath(p); if (f) await vault.delete(f, true); }
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
	};

	await check('Daily Planner: the mini calendar\'s months, a day in Week and in Month, and a day\'s note from the keys', async () => {
		if (!(await app.plugins.enablePlugin('daily-planner'))) return 'failed to enable daily-planner';
		const seen: string[] = [];
		// The toolbar is on the line under the tab, outside .dp-view.
		const bar = () => workspace.getLeavesOfType('daily-planner-view')[0]?.view.containerEl;
		const state = () => {
			const mode = [...(bar()?.querySelectorAll<HTMLElement>('.dp-mode-tabs .segment') ?? [])].find((s) => s.classList.contains('is-active') || s.getAttribute('aria-checked') === 'true' || s.getAttribute('aria-pressed') === 'true')?.textContent;
			const mini = q('.dp-mini-cal-title')?.textContent ?? 'no mini calendar';
			const chosen = q('.dp-mini-cal-day.is-selected')?.getAttribute('aria-label') ?? '';
			return `${mode}: "${bar()?.querySelector('.dp-toolbar-title')?.textContent}" mini "${mini}" chosen "${chosen}"`;
		};
		const click = async (el: HTMLElement | null | undefined, ms = 150) => { el?.click(); await sleep(ms); };
		try {
			if (!vault.getAbstractFileByPath('Daily')) await vault.createFolder('Daily');
			await plannerOn('2031-05-14');
			seen.push(`opened: ${state()}`);
			await click(q('button[aria-label="Previous month"]'));
			seen.push(`‹ in the mini calendar: ${state()}`);
			await click(q('button[aria-label="Next month"]'));
			await click(q('button[aria-label="Next month"]'));
			seen.push(`› twice: ${state()}`);
			await click(qa('.dp-mini-cal-day').find((b) => b.getAttribute('aria-label')?.includes('3 June 2031') || b.getAttribute('aria-label')?.includes('June 3, 2031')));
			seen.push(`a day in the mini calendar: ${state()}`);
			(workspace.getLeavesOfType('daily-planner-view')[0]!.view as unknown as PlannerView).setMode('week');
			await sleep(150);
			seen.push(`Week: ${state()} days ${qa('.dp-week-day-btn').map((b) => b.querySelector('.dp-week-num')?.textContent).join(',')}`);
			await click(qa('.dp-week-day-btn')[0]);
			seen.push(`its first day's header: ${state()}`);
			(workspace.getLeavesOfType('daily-planner-view')[0]!.view as unknown as PlannerView).setMode('month');
			await sleep(150);
			seen.push(`Month: ${state()} cells ${qa('.dp-month-cell').length}`);
			await click(qa('.dp-month-cell:not(.is-outside) .dp-month-day-num').find((b) => b.textContent === '20'));
			seen.push(`a month day's number: ${state()}`);
			(workspace.getLeavesOfType('daily-planner-view')[0]!.view as unknown as PlannerView).setMode('month');
			await sleep(150);
			const cell = qa('.dp-month-cell:not(.is-outside)').find((c) => c.querySelector('.dp-month-day-num')?.textContent === '25');
			cell?.querySelector<HTMLElement>('.dp-month-items')?.click();
			await sleep(150);
			seen.push(`a month day's box: ${state()}`);
			// Mod+Enter on a day in the mini calendar opens its note.
			const day = q('.dp-mini-cal-day.is-selected');
			day?.focus();
			day?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...modKeys() }));
			await until(() => workspace.getActiveFile()?.path === note('2031-06-25'), 3000);
			seen.push(`Mod+Enter on a day: ${workspace.getActiveFile()?.path ?? 'nothing open'}`);
		} finally {
			for (const l of workspace.getLeavesOfType('markdown')) if (l.view.getState().file === note('2031-06-25')) l.detach();
			await finish();
		}
		return sameSteps(seen, [
			"opened: Day: \"Wednesday, 14 May 2031\" mini \"May 2031\" chosen \"Wednesday, 14 May 2031\"",
			"‹ in the mini calendar: Day: \"Wednesday, 14 May 2031\" mini \"April 2031\" chosen \"\"",
			"› twice: Day: \"Wednesday, 14 May 2031\" mini \"June 2031\" chosen \"\"",
			"a day in the mini calendar: Day: \"Tuesday, 3 June 2031\" mini \"June 2031\" chosen \"Tuesday, 3 June 2031\"",
			"Week: Week: \"2 Jun – 8 Jun, 2031\" mini \"no mini calendar\" chosen \"\" days 2,3,4,5,6,7,8",
			"its first day's header: Day: \"Monday, 2 June 2031\" mini \"June 2031\" chosen \"Monday, 2 June 2031\"",
			"Month: Month: \"June 2031\" mini \"no mini calendar\" chosen \"\" cells 42",
			"a month day's number: Day: \"Friday, 20 June 2031\" mini \"June 2031\" chosen \"Friday, 20 June 2031\"",
			"a month day's box: Day: \"Wednesday, 25 June 2031\" mini \"June 2031\" chosen \"Wednesday, 25 June 2031\"",
			"Mod+Enter on a day: Daily/2031-06-25.md",
		]);
	});

	await check('Daily Planner: the day\'s cards: blocks side by side and outside the hours, carry-over, trove and overdue tasks, a task to tomorrow, a quick note', async () => {
		if (!(await app.plugins.enablePlugin('daily-planner'))) return 'failed to enable daily-planner';
		const seen: string[] = [];
		const now = new Date();
		const today = isoOf(now);
		const yesterday = isoOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
		const tomorrow = isoOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
		const plain = (s: string) => s.replaceAll(today, 'TODAY').replaceAll(yesterday, 'YESTERDAY').replaceAll(tomorrow, 'TOMORROW');
		try {
			if (!vault.getAbstractFileByPath('Daily')) await vault.createFolder('Daily');
			await vault.create(note(yesterday), '# Day\n\n## Tasks\n- [ ] Left over\n- [x] Finished\n');
			await vault.create(note(today), '# Day\n\n## Schedule\n- [ ] 05:00–05:30 Early\n- [ ] 09:00–10:00 Overlap one\n- [ ] 09:30–10:30 Overlap two\n\n## Tasks\n- [ ] Move me\n\n## Notes\nA line of notes.\n');
			await vault.create('Planner smoke/Due.md', `- [ ] Pay fees [due:: ${yesterday}]\n- [ ] Read cases [scheduled:: ${today}]\n`);
			await sleep(500);
			await plannerOn(today);
			const block = (t: string) => qa('.dp-block').find((b) => b.textContent?.includes(t))?.getBoundingClientRect();
			const [one, two] = [block('Overlap one'), block('Overlap two')];
			seen.push(`overlapping blocks side by side: ${!!one && !!two && Math.round(two.left - one.left) > 0 && Math.abs(one.width - two.width) < 2}`);
			seen.push(`outside the hours: ${q('.dp-out-of-range')?.textContent}`);
			seen.push(`tasks card: ${plain(qa('.dp-tasks-card :is(.dp-card-meta, .dp-rollover-banner, .dp-subhead, .dp-task-link, .dp-task-meta)').map((e) => e.textContent).join(' | '))}`);
			// The block form: a start time moves the end with it.
			const times = qa<HTMLInputElement>('.dp-schedule-card input[type="time"], .dp-card input[type="time"]');
			if (times.length >= 2) {
				times[0]!.value = '13:00';
				times[0]!.dispatchEvent(new Event('change', { bubbles: true }));
				times[0]!.dispatchEvent(new Event('input', { bubbles: true }));
				await sleep(50);
				seen.push(`block form: start 13:00 gives end ${times[1]!.value}`);
			} else seen.push(`block form: ${times.length} time fields`);
			// Carry over yesterday's open task.
			[...document.querySelectorAll<HTMLElement>('.dp-rollover-banner button')].find((b) => b.textContent === 'Carry over')?.click();
			await until(async () => (await read(today)).includes('Left over'), 3000);
			await sleep(200);
			seen.push(`carried over: ${JSON.stringify(plain((await read(today)).split('## Tasks')[1]?.split('##')[0] ?? ''))}`);
			// A task to tomorrow.
			qa('.dp-task-row').find((r) => r.textContent?.includes('Move me'))?.querySelector<HTMLElement>('.dp-task-defer')?.click();
			await until(async () => (await read(tomorrow)).includes('Move me'), 3000);
			await sleep(200);
			seen.push(`to tomorrow: today ${(await read(today)).includes('Move me') ? 'keeps it' : 'lets it go'}, tomorrow's tasks ${JSON.stringify((await read(tomorrow)).split('## Tasks')[1]?.split('##')[0] ?? '')}`);
			// A quick note, and the notes shown.
			const jot = q<HTMLInputElement>('input[aria-label="Jot a quick note"]');
			if (jot) {
				jot.value = 'Quick smoke note';
				jot.closest('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
			}
			await until(async () => (await read(today)).includes('Quick smoke note'), 3000);
			await sleep(300);
			// A quick note is stamped with the time it was written.
			seen.push(`quick note: ${JSON.stringify(plain((await read(today)).split('## Notes')[1] ?? (await read(today)).slice(-60)).replace(/\b\d\d:\d\d\b/g, 'HH:MM'))}`);
			seen.push(`notes shown: ${q('.dp-notes-preview')?.textContent?.trim()}`);
		} finally {
			await finish();
		}
		return sameSteps(seen, [
			"overlapping blocks side by side: true",
			"outside the hours: Outside timeline hours05:00–05:30Early",
			"tasks card: 0 / 5 done | 1 unfinished task from yesterdayCarry over | Move me | From trove (1) | Read cases | Due | Overdue (1) | Pay fees | Due · Yesterday",
			"block form: start 13:00 gives end 14:00",
			"carried over: \"\\n- [ ] Move me\\n- [ ] Left over\\n\\n\"",
			"to tomorrow: today lets it go, tomorrow's tasks \"\\n- [ ] Move me\\n\\n\"",
			"quick note: \"\\nA line of notes.\\n- HH:MM Quick smoke note\\n\"",
			"notes shown: A line of notes.",
		]);
	});

	await check('Daily Planner: Open when the trove opens: the planner, today\'s note, or both, each the tab already showing it', async () => {
		if (!(await app.plugins.enablePlugin('daily-planner'))) return 'failed to enable daily-planner';
		const plugin = app.plugins.getPlugin('daily-planner') as unknown as { settings: { openAtStart: string }; openAtStart(): Promise<void> };
		const today = note(isoOf(new Date()));
		const fileOf = (v: unknown) => (v as { file?: { path: string } | null }).file?.path;
		const count = () => `${workspace.getLeavesOfType('daily-planner-view').length} planner, ${workspace.getLeavesOfType('markdown').filter((l) => fileOf(l.view) === today).length} note`;
		const active = () => { const v = workspace.activeLeaf?.view; return (v && fileOf(v)) ?? v?.getViewType() ?? 'none'; };
		const seen: string[] = [];
		try {
			const welcome = workspace.getLeaf(false);
			await welcome.openFile(vault.getFileByPath('Welcome.md')!);
			workspace.setActiveLeaf(welcome, { focus: true });
			for (const what of ['none', 'planner', 'note', 'both']) {
				plugin.settings.openAtStart = what;
				await plugin.openAtStart();
				await sleep(150);
				seen.push(`${what}: ${count()}, active ${active()}`);
			}
		} finally {
			plugin.settings.openAtStart = 'none';
			for (const l of workspace.getLeavesOfType('markdown')) if (fileOf(l.view) === today) l.detach();
			await finish();
		}
		return sameSteps(seen, [
			'none: 0 planner, 0 note, active Welcome.md',
			'planner: 1 planner, 0 note, active daily-planner-view',
			`note: 1 planner, 1 note, active ${today}`,
			`both: 1 planner, 1 note, active ${today}`,
		]);
	});
}
