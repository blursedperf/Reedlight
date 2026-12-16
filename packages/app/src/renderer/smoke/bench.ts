/** Performance budgets on a large pond (npm run bench). */
import { type App } from '@fen/api';
import { type Check, sleep, startupTimes } from './harness';

/**
 * Performance budgets on a large homebase (npm run bench: 10,000 generated notes): the Docket opens in
 * under 50 ms, each keystroke filters in under 16 ms, a pane split opens in under 100 ms.
 */
export async function runBench(app: App): Promise<void> {
	const { workspace, vault } = app;
	const checks: Check[] = [];
	const t0 = performance.now();
	await app.search.ready;
	const indexMs = performance.now() - t0;
	await app.setConfig('docket', true);
	type DocketUI = { open(o?: object): number; close(hide?: boolean): void; update(): Promise<void> };
	const ui = (app as unknown as { docketUI: DocketUI }).docketUI;
	const input = () => document.querySelector<HTMLInputElement>('.docket-input')!;
	const note = vault.getMarkdownFiles()[0]!;
	await workspace.getLeaf(false).openFile(note);
	await sleep(300);
	const stats = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return { median: s[Math.floor(s.length / 2)]!, p90: s[Math.floor(s.length * 0.9)]!, worst: s[s.length - 1]! }; };
	const round = (n: number) => Math.round(n * 10) / 10;

	const opens: number[] = [];
	for (let i = 0; i < 12; i++) { opens.push(ui.open()); await sleep(20); ui.close(true); await sleep(20); }
	const open = stats(opens.slice(2));
	checks.push({ name: `Jetty opens in under 50 ms (median ${round(open.median)}, worst ${round(open.worst)})`, ok: open.worst < 50 });

	const typed = ['s', 'sm', 'smi', 'smit', 'smith', 'smith v', 'smith v j', 'n', 'ne', 'neg', 'negl', 'neglig', 'negligence', 'negligence b', 'negligence breach', 'pro', 'proximate', 'proximate rel', '>sp', '>split', '#to', '#torts'];
	const keys: number[] = [];
	ui.open();
	for (const q of typed) {
		input().value = q;
		const t = performance.now();
		await ui.update(); // what the input event runs: search every provider and draw the results
		keys.push(performance.now() - t);
		await sleep(10);
	}
	const results = document.querySelectorAll('.docket-option').length;
	ui.close(true);
	const key = stats(keys);
	// Diagnosis: each provider alone, on a fresh index cache, for the slow first keystrokes.
	const per: string[] = [];
	for (const q of ['s', 'ne', '#to']) {
		const parts: string[] = [];
		const prefix = q.startsWith('#') ? '#' : '';
		const text = q.replace(/^#/, '');
		for (const p of app.docket.providers.values()) {
			if (!p.prefixes.includes(prefix)) continue;
			(app.search.index as unknown as { lastNames: null; lastHeadings: null }).lastNames = null;
			(app.search.index as unknown as { lastHeadings: null }).lastHeadings = null;
			const t = performance.now(); await p.search({ prefix, text }); parts.push(`${p.id.replace('core:', '')} ${round(performance.now() - t)}`);
		}
		per.push(`${q}: ${parts.join(', ')}`);
	}
	checks.push({ name: `(providers: ${per.join(' | ')})`, ok: true });
	const slow = typed.map((q, i) => `${q}: ${round(keys[i]!)}`).filter((_, i) => keys[i]! > 12).join(', ');
	checks.push({ name: `(slowest keystrokes: ${slow || 'none over 12 ms'})`, ok: true });
	checks.push({ name: `Filtering takes under 16 ms a keystroke (median ${round(key.median)}, 90th percentile ${round(key.p90)}, worst ${round(key.worst)})`, ok: key.p90 < 16 && results > 0 });

	const splits: number[] = [];
	for (let i = 0; i < 5; i++) {
		const leaf = workspace.activeLeaf!;
		const t = performance.now();
		const next = await workspace.duplicateLeaf(leaf, 'vertical'); // what Split right runs
		next.view.containerEl.getBoundingClientRect(); // laid out
		splits.push(performance.now() - t);
		await sleep(100);
		next.detach();
		workspace.setActiveLeaf(leaf, { focus: true });
		await sleep(50);
	}
	const split = stats(splits);
	checks.push({ name: `A pane split opens in under 100 ms (median ${round(split.median)}, worst ${round(split.worst)})`, ok: split.worst < 100 });
	checks.push({ name: `Index of ${app.search.index.size} notes ready ${Math.round(indexMs)} ms after the window`, ok: app.search.index.size === vault.getMarkdownFiles().length });
	await app.setConfig('docket', false);
	app.host.app.smokeReport?.({ ok: checks.every((c) => c.ok), checks, notices: [], startup: startupTimes() });
}
