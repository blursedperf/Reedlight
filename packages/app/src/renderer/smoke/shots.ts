/** Screenshot runs: desktop (npm run shots), iPhone (npm run shots:ios) and App Store screens. */
import { type App, MarkdownView, Platform, saveAttachment, type TFile, topModal, WorkspaceTabs } from '@ragstone/api';
import { isExampleTrove, runExampleCheck } from '../example-check';
import { enableSuitePlugins, sleep, until } from './harness';
import { revealInTroveFiles } from '../jetty/planks/trove';
import { runLooks } from './looks';
import { applyKeyboard } from '../layout-mode';
import { LongPress } from '../long-press';

/** Tabs down the side: the panes' (one wide, one narrow), then the Jetty's planks over them, and docked at the left. */
async function sideTabsShots(app: App, shot: (name: string) => Promise<void>): Promise<void> {
	const { workspace } = app;
	const jetty = (app as unknown as { jettyUI: { open(o?: { plank?: string }): number; close(hide?: boolean): void } }).jettyUI;
	jetty.close(true);
	workspace.mergeAllPanes();
	const tabs = workspace.rootTabs()[0]!;
	if (tabs.stacked) tabs.setStacked(false);
	const first = tabs.children[0]!;
	for (const l of tabs.children.slice(1)) l.detach();
	await sleep(100);
	const essay = app.vault.getFileByPath('AGLC4 example essay.md');
	if (essay) await first.openFile(essay);
	for (const f of app.vault.getMarkdownFiles().filter((x) => x !== essay && !x.path.includes('/')).sort((a, b) => a.path.localeCompare(b.path)).slice(0, 4)) await workspace.getLeaf('tab').openFile(f);
	workspace.moveLeafToPane(tabs.children[4] ?? first, 'right');
	workspace.setActiveLeaf(first, { focus: false });
	await app.setConfig('verticalTabs', true);
	document.querySelectorAll('.notice').forEach((n) => n.detach());
	(document.activeElement as HTMLElement | null)?.blur();
	await sleep(400);
	await shot('66-vertical-tabs');
	jetty.open({ plank: 'core:trove' });
	await sleep(400);
	(document.activeElement as HTMLElement | null)?.blur();
	await shot('67-vertical-plank-tabs');
	jetty.close(true);
	await app.setConfig('verticalTabs', false);
}

/**
 * Screenshot tour (npm run shots): the main surfaces in several palettes, densities and icon sets,
 * for design review. Files go to RAGSTONE_SMOKE_OUT.
 */
export async function runShots(app: App): Promise<void> {
	if (app.host.app.isLooks) { await runLooks(app); return; }
	if (app.host.app.isStoreShots) { await runStoreShots(app); return; }
	if (await isExampleTrove(app)) { await runExampleCheck(app); return; }
	if (Platform.isPhone) { await runPhoneShots(app); return; }
	const shot = async (name: string) => { await sleep(350); await app.host.app.capture?.(name); };
	const { workspace, commands } = app;
	await enableSuitePlugins(app);
	// The dictionary loads in the background; wait for it, so spelling marks are in every screenshot.
	await until(() => app.spellchecker.ready, 15000);
	commands.executeCommandById('aglc-citations:create-example-essay');
	await until(() => workspace.getActiveFile()?.basename === 'AGLC4 example essay', 8000);
	commands.executeCommandById('aglc-citations:page-preview');
	await until(() => document.querySelectorAll('.aglc-pv-page').length > 1, 15000);
	// The preview opens as a tab (no sidebars); put it in a pane beside the essay, as a user would (Mod+Alt+Shift+→).
	const pv = workspace.getLeavesOfType('aglc4-page-preview')[0];
	if (pv) { workspace.moveLeafToPane(pv, 'right'); const essayLeaf = workspace.getLeavesOfType('markdown')[0]; if (essayLeaf) workspace.setActiveLeaf(essayLeaf, { focus: true }); }
	await sleep(1200);
	document.querySelectorAll('.notice').forEach((n) => n.detach());
	// Light mode throughout (these pictures are also the website's), except the dark palettes, shown in dark mode.
	await app.setConfig('theme', 'light');
	(app as unknown as { jettyUI: { dismissHint(): void } }).jettyUI.dismissHint();
	await shot('01-main-light');
	// A note only for its picture, in a tab of its own, closed and deleted afterwards, so the screens that follow are as
	// they were.
	const ownNote = async (name: string, text: string, picture: (el: HTMLElement) => Promise<void>) => {
		const before = workspace.activeLeaf;
		const note = await app.vault.create(name, text);
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		await picture(leaf.view.containerEl);
		leaf.detach();
		await sleep(80);
		if (before) workspace.setActiveLeaf(before, { focus: true });
		await app.vault.delete(note);
	};
	// The numbers before an assignment's headings, one of each level.
	const headings = ['## Introduction', '## Recognition of Native Title at Common Law', '### From Terra Nullius to Mabo', '### The Statutory Definition in the Native Title Act',
		'#### Connection with Land or Waters', '#### Traditional Laws Acknowledged', '##### Continuity since Sovereignty', '## Extinguishment by Inconsistent Grant', '### Pastoral Leases and Coexisting Rights', '## Conclusion'];
	await ownNote('Numbered headings.md', `---\naglc: true\n---\n\n# Numbered headings\n\nEach heading has its AGLC4 number.\n\n${headings.join('\n\n')}\n`, async (el) => {
		await until(() => el.querySelectorAll('.aglc-heading-num').length === headings.length, 5000);
		await shot('01-aglc-headings-light');
	});
	await app.setConfig('theme', 'dark');
	await shot('01-main-dark');
	// An AGLC4 problem's explanation, in dark mode: a short note with one mistaken citation, at its top.
	await ownNote('Citation to fix.md', '# Citation to fix\n\nNative title can exist in the sea.[^1]\n\n[^1]: Commonwealth v Yarmirr [2001] 208 CLR 1.\n', async (el) => {
		await until(() => !!el.querySelector('.aglc-issue'), 5000);
		const issue = el.querySelector<HTMLElement>('.aglc-issue.aglc-error') ?? el.querySelector<HTMLElement>('.aglc-issue');
		if (issue) {
			const r = issue.getBoundingClientRect();
			issue.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + Math.min(8, r.width / 2), clientY: r.top + r.height / 2, bubbles: true }));
			await until(() => !!document.querySelector('.aglc-tooltip'), 3000);
		}
		await shot('01-aglc-tooltip-dark');
	});
	await until(() => !document.querySelector('.aglc-tooltip'), 1500);
	for (const p of ['reeds-night', 'nord-dark', 'solarized-dark', 'dracula', 'tokyo-night', 'gruvbox', 'retro-terminal', 'cyberpunk']) {
		await app.setConfig('darkPalette', p);
		await shot(`02-palette-${p}`);
	}
	await app.setConfig('darkPalette', 'focus-dark');
	await app.setConfig('theme', 'light');
	for (const p of ['plain-light', 'solarized-light', 'nord-light', 'gruvbox-light']) {
		await app.setConfig('lightPalette', p);
		await shot(`03-palette-${p}`);
	}
	await app.setConfig('lightPalette', 'focus-light');
	for (const d of ['compact', 'spacious'] as const) {
		await app.setConfig('density', d);
		await shot(`04-density-${d}`);
	}
	await app.setConfig('density', 'comfortable');
	await app.setConfig('iconSet', 'lucide');
	await shot('05-icons-lucide');
	await app.setConfig('iconSet', 'phosphor');
	await app.setConfig('iconWeight', 'light');
	await shot('05-icons-phosphor-light');
	await app.setConfig('iconWeight', 'regular');
	const view = workspace.getActiveViewOfType(MarkdownView);
	if (view) { await view.setMode('preview'); await shot('06-reading-view'); await view.setMode('source'); }
	// The Jetty replaces the palette, the switcher and the file menu (Phase 6).
	type Ui = { open(o?: { query?: string; plank?: string }): number; close(hide?: boolean): void };
	const dock = () => (app as unknown as { jettyUI: Ui }).jettyUI;
	dock().open({ query: '>' });
	await shot('07-jetty-commands');
	dock().close(true);
	dock().open({ query: 'second' });
	await sleep(50);
	document.querySelector<HTMLInputElement>('.jetty-input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
	await shot('09-jetty-note-actions');
	dock().close(true);
	app.setting.openTabById('appearance');
	await shot('10-settings-appearance');
	const scroller = document.querySelector('.vertical-tab-content-container');
	if (scroller) { scroller.scrollTop = scroller.scrollHeight; await shot('11-settings-appearance-end'); }
	app.setting.openTabById('aglc-citations');
	await shot('12-settings-plugin');
	app.setting.search('footnote');
	await shot('13-settings-search');
	app.setting.close();
	app.setting.openTabById('hotkeys');
	await shot('18-settings-hotkeys');
	app.setting.close();
	await app.setConfig('vimMode', true);
	await sleep(200);
	await shot('19-vim-normal');
	await app.setConfig('vimMode', false);
	// Attachments and embeds: a picture (drawn here, so the same every run) and embedded notes.
	const canvas = document.createElement('canvas');
	canvas.width = 480; canvas.height = 160;
	const g = canvas.getContext('2d')!;
	const grad = g.createLinearGradient(0, 0, 480, 0);
	grad.addColorStop(0, '#60a5fa'); grad.addColorStop(1, '#f472b6');
	g.fillStyle = grad; g.fillRect(0, 0, 480, 160);
	const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'));
	const pic = await saveAttachment(app, await blob.arrayBuffer(), 'Diagram.png', 'Embeds.md');
	const note = await app.vault.create('Embeds.md', `# Embeds\n\nA picture pasted or dropped in:\n\n![[${pic.name}|360]]\n\nA section of another note:\n\n![[AGLC4 example essay#Introduction]]\n\nA whole note:\n\n![[Welcome]]\n`);
	await workspace.getLeaf(false).openFile(note);
	await sleep(600);
	await shot('20-embeds-editor');
	const ev = workspace.getActiveViewOfType(MarkdownView);
	if (ev) { await ev.setMode('preview'); await sleep(600); await shot('21-embeds-reading'); await ev.setMode('source'); }
	// Spelling: a marked word and its menu.
	await until(() => app.spellchecker.ready, 10000);
	const sfile = await app.vault.create('Spelling.md', '# Spelling\n\nThe tribunal recieved the submisions on Tuesday.\n\nColour, organise and judgement are Australian spellings.\n\nCited in a footnote.[^1]\n\n[^1]: Mabo v Queensland (No 2) (1992) 175 CLR 1.\n\n');
	await workspace.getLeaf(false).openFile(sfile);
	const scm = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
	scm.dispatch({ selection: { anchor: scm.state.doc.length } });
	await sleep(300);
	const mark = [...document.querySelectorAll('.cm-misspelled')].find((e) => e.textContent === 'recieved');
	// Right-clicked in the middle of the word, as a person would (its bottom edge can be the line below).
	if (mark) { const r = mark.getBoundingClientRect(); mark.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 4, clientY: r.top + r.height / 2 })); }
	await shot('22-spelling');
	document.querySelector('.menu')?.detach();
	// The Jetty (preview).
	await app.setConfig('jetty', true);
	type JettyUI = { open(o?: { plank?: string; query?: string }): number; close(hide?: boolean): void; toggleMode(): void };
	const jetty = (app as unknown as { jettyUI: JettyUI }).jettyUI;
	const essay = app.vault.getFileByPath('AGLC4 example essay.md');
	if (essay) await workspace.getLeaf(false).openFile(essay);
	await sleep(300);
	jetty.open({ query: 'mabo' });
	await shot('23-jetty-search');
	jetty.close(true);
	jetty.open({ query: 'mabo' });
	await shot('57-jetty-light');
	jetty.close(true);
	// Settings › Appearance › Style: Air, in its own colours, light and dark.
	for (const [mode, key] of [['light', 'lightPalette'], ['dark', 'darkPalette']] as const) {
		await app.setConfig('style', 'air');
		await app.setConfig(key, `air-${mode}`);
		await app.setConfig('theme', mode);
		await shot(`68-air-${mode}`);
		jetty.open({ plank: 'core:trove' });
		await shot(`68-air-${mode}-jetty`);
		jetty.close(true);
		app.setting.open();
		app.setting.openTabById('appearance');
		await shot(`68-air-${mode}-settings`);
		app.setting.close();
		await app.setConfig(key, `focus-${mode}`);
	}
	await app.setConfig('style', 'focus');
	await app.setConfig('theme', 'light');
	jetty.open({ query: '>split' });
	await shot('24-jetty-commands');
	jetty.close(true);
	jetty.open({ query: 'second' });
	await sleep(50);
	document.querySelector<HTMLInputElement>('.jetty-input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
	await shot('25-jetty-actions');
	jetty.close(true);
	const ecm = workspace.getActiveViewOfType(MarkdownView)?.editor.cm;
	const at = ecm?.state.doc.toString().indexOf('Mabo v Queensland') ?? -1;
	if (ecm && at >= 0) { ecm.dispatch({ selection: { anchor: at + 2 } }); ecm.focus(); }
	jetty.open();
	await shot('26-jetty-authorities');
	jetty.close(true);
	jetty.toggleMode();
	jetty.open({ plank: 'core:outline' });
	await shot('27-jetty-pinned-outline');
	jetty.toggleMode();
	jetty.close(true);
	for (const n of document.querySelectorAll(".notice")) n.remove(); // the "pinned" notices
	jetty.open({ query: 'native title' });
	await sleep(50);
	(jetty as unknown as { showAll(type: string): void }).showAll('Notes');
	await shot('28-jetty-full-text');
	jetty.close(true);
	// Whole-Tree Search (~): outlines with their heading, parents and children; a long line cut around the word found.
	const outline = await app.vault.create('Torts outline.md', [
		'# Negligence', '',
		'- Duty of care',
		'\t- Donoghue v Stevenson [1932] AC 562: a manufacturer owes a duty to the ultimate consumer; the snail in the bottle. Lord Atkin’s neighbour principle: you must take reasonable care to avoid acts or omissions which you can reasonably foresee would be likely to injure your neighbour, being persons so closely and directly affected by your act.',
		'\t\t- Neighbour principle',
		'\t\t- Proximity',
		'\t- Sullivan v Moody (2001) 207 CLR 562: no duty where it would conflict with another duty',
		'- Breach',
		'\t- Wyong Shire Council v Shirt (1980) 146 CLR 40: the risk need only be foreseeable, not probable',
		'',
	].join('\n'));
	await until(() => app.search.index.has(outline.path), 3000);
	jetty.open({ query: '~foresee' });
	await sleep(300);
	await shot('46-jetty-whole-tree');
	jetty.close(true);
	// Pomodoro Flashcards: the Flashcards plank, then the study view on a case brief's cards.
	await app.vault.create('Donoghue v Stevenson brief.md', '---\ntype: case-brief\n---\n# Donoghue v Stevenson\n\n## Facts\n\nA snail in a bottle of ginger beer.\n\n## Held\n\nFor the pursuer, by a majority.\n\n## Ratio\n\nA manufacturer owes a duty of care to the ultimate consumer.\n');
	await app.vault.create('Torts cards.md', '---\ndeck: Torts\n---\nWhat are the elements of negligence? :: Duty, breach, damage.\n\nNegligence needs {{c1::a duty of care}}, {{c2::breach}} and {{c3::damage}}.\n');
	const pf = app.plugins.getPlugin('pomodoro-flashcards') as unknown as { cards: unknown[]; studyDeck(d: string, m: string): Promise<void> } | null;
	if (pf) {
		await until(() => pf.cards.length >= 6, 4000);
		jetty.open({ plank: 'pomodoro-flashcards:flashcards' });
		await sleep(250);
		await shot('47-jetty-flashcards');
		jetty.close(true);
		const before = app.workspace.activeLeaf;
		await pf.studyDeck('ALL', 'due');
		await sleep(400);
		await shot('48-study-view');
		// A drop-down's list: the app's own menu, under it.
		const deckSelect = document.querySelector<HTMLSelectElement>('.pomo-fc-deck-select');
		deckSelect?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
		await shot('63-select-menu');
		document.querySelector<HTMLElement>('.menu.mod-select .menu-item.is-checked')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await sleep(50);
		// Close it again, so the screens after this one are as they were.
		app.workspace.detachLeavesOfType('pomodoro-flashcards-study-view');
		await sleep(80);
		if (before?.view) app.workspace.setActiveLeaf(before, { focus: true });
		await sleep(100);
	}
	type Planks = { showPlank(id: string): void; refreshPlank(i?: number): Promise<void> };
	const dp = jetty as unknown as Planks;
	if (ecm) { ecm.dispatch({ selection: { anchor: 0 } }); ecm.focus(); }
	jetty.open({ plank: 'core:authorities' });
	await sleep(200);
	await shot('29-jetty-authorities-all');
	dp.showPlank('core:cite');
	await sleep(100);
	[...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-item')].find((r) => r.textContent?.includes('Case (reported)'))?.click();
	await sleep(150);
	const setField = (name: string, v: string) => { const i = document.querySelector<HTMLInputElement>(`.jetty-form [name="${name}"]`); if (i) { i.value = v; i.dispatchEvent(new Event('input')); } };
	setField('name', 'Example v Commonwealth'); setField('year', '1999'); setField('volume', '200'); setField('report', 'CLR'); setField('page', '10'); setField('short', 'Example'); setField('pinpoint', '15');
	(document.activeElement as HTMLElement | null)?.blur();
	await shot('30-jetty-cite');
	document.querySelector('.jetty-form')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
	await app.vault.createFolder('Torts/Negligence').catch(() => undefined);
	await app.vault.create('Torts/Negligence/Week 2 duty.md', '').catch(() => undefined);
	await app.vault.create('Torts/Negligence/Week 10 breach.md', '').catch(() => undefined);
	dp.showPlank('core:trove');
	await sleep(150);
	await shot('32-jetty-trove');
	jetty.close(true);
	// Looseleaf tabs: the note's pane with three tabs side by side, a tab for each in the strip above.
	{
		const leaf = workspace.activeLeaf!;
		const tabs = leaf.parent as WorkspaceTabs;
		const open = (leaf.view as { file?: unknown }).file;
		const files = app.vault.getMarkdownFiles().filter((f) => f !== open).slice(0, 2);
		const more = [];
		for (const f of files) { const l = workspace.createLeafInTabs(tabs); await l.openFile(f); more.push(l); }
		tabs.setStacked(true);
		workspace.setActiveLeaf(more[0] ?? leaf, { focus: true });
		await sleep(400);
		await shot('59-looseleaf-tabs');
		tabs.setStacked(false);
		for (const l of more) l.detach();
		workspace.setActiveLeaf(leaf, { focus: true });
		await sleep(150);
	}
	// Tiling: three panes, then the Layout plank over them.
	const first = workspace.activeLeaf!;
	const right = await workspace.duplicateLeaf(first, 'vertical');
	const below = workspace.createLeafBySplit(right, 'horizontal');
	await below.openFile(app.vault.getFileByPath('Welcome.md')!);
	workspace.setActiveLeaf(first, { focus: true });
	await sleep(300);
	await shot('33-tiling-three-panes');
	jetty.open({ plank: 'core:layout' });
	await sleep(150);
	await shot('34-jetty-layout');
	jetty.close(true);
	jetty.open({ query: '?' });
	await shot('35-jetty-cheat-sheet');
	jetty.close(true);
	// Locking: the Security settings page, Trove with a locked note, and the unlock dialog.
	// Live preview: only what the cursor touches shows its Markdown; lists laid out as in reading view.
	{
		const note = await app.vault.create('Lists and formatting.md', [
			'# Lists and formatting', '',
			'The cursor is in **this word**, so only it shows its marks: *italics*, ==a highlight== and a [[Welcome|link]] stay formatted.', '',
			'- A first point, long enough to wrap onto a second line, so that the wrapped part can be seen starting under the text and not under the bullet',
			'\t- A nested point with `code`',
			'\t\t- A third level',
			'- [ ] A task still to do, also long enough to wrap onto a second line under its text rather than under its box',
			'- [x] A task done',
			'- [/] A task under way', '- [-] A task cancelled', '- [>] A task moved on', '- [!] An important task', '- [?] A question',
			'', '1. A numbered point',
			'2. Another, long enough to wrap onto a second line, to show that numbers hang in the margin like bullets do',
			'\t1. A nested number', '',
		].join('\n'));
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		const v = leaf.view as MarkdownView;
		const at = v.editor.getValue().indexOf('this word') + 3;
		v.editor.cm.focus();
		v.editor.cm.dispatch({ selection: { anchor: at } });
		await shot('39-live-preview-lists');
		// The right-click menu on a selection: formatting, then editing.
		const word = v.editor.getValue().indexOf('a highlight');
		v.editor.cm.dispatch({ selection: { anchor: word, head: word + 'a highlight'.length } });
		await sleep(50);
		const c = v.editor.cm.coordsAtPos(word + 3);
		if (c) v.editor.cm.contentDOM.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.left, clientY: c.bottom }));
		await shot('41-editor-menu');
		document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
		await v.setMode('preview');
		await shot('40-reading-view-lists');
		await v.setMode('source');
		const pane = leaf.parent;
		leaf.detach();
		await sleep(80);
		// A new tab: its list of choices, the keyboard on the first.
		pane?.containerEl.querySelector<HTMLElement>('.workspace-tab-header-new-tab')?.click();
		await shot('62-new-tab');
		workspace.activeLeaf?.detach();
		await app.vault.delete(note);
	}
	// Properties edited in place, a hover preview, and the Tasks plank.
	{
		// Due yesterday, today and tomorrow: labels that read the same whichever day the screenshots are taken.
		const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
		const tasks = await app.vault.create('Torts/Negligence/Shot tasks.md', `- [ ] Read *Donoghue v Stevenson* and brief the ratio 📅 ${day(-1)} ⏫ #torts\n- [ ] Tutorial problem question 📅 ${day(0)} 14:00\n- [ ] Moot submissions [due:: ${day(1)}] [priority:: highest]\n- [x] Summarise *Wagon Mound*\n`);
		const note = await app.vault.create('Properties and links.md', '---\ncourse: Torts\ntopics: [duty, breach]\ndue: 2026-12-01\nreviewed: false\n---\n\nSee [[Welcome]] for how this trove works.\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		const v = leaf.view as MarkdownView;
		v.editor.setCursor({ line: v.editor.lineCount() - 1, ch: 0 });
		await sleep(150);
		await shot('42-properties');
		const link = v.contentEl.querySelector<HTMLElement>('.cm-lp-wikilink');
		link?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, ctrlKey: true }));
		await until(() => !!document.querySelector('.hover-popover'), 2000);
		await shot('43-hover-preview');
		// The same note, edited in the popup.
		document.querySelector<HTMLElement>('.hover-popover .hover-popover-edit')?.click();
		await until(() => !!document.querySelector('.hover-popover .workspace-leaf .cm-content'), 2000);
		await sleep(150);
		await shot('43-hover-preview-editing');
		document.querySelector<HTMLElement>('.hover-popover .hover-popover-close')?.click();
		await sleep(100);
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		app.commands.executeCommandById('tasks:open');
		await sleep(300);
		await shot('44-jetty-tasks');
		jetty.close(true);
		// The same tasks in a tab: a list, then a board.
		const beside = app.workspace.getLeavesOfType('aglc4-page-preview')[0];
		const was = app.workspace.activeLeaf;
		const besideUsed = beside?.activeTime;
		if (beside) app.workspace.setActiveLeaf(beside);
		app.commands.executeCommandById('tasks:open-tab');
		const tasksLeaf = () => app.workspace.getLeavesOfType('tasks-view')[0];
		await until(() => !!tasksLeaf()?.view.containerEl.querySelector('.database-table'), 3000);
		blur();
		await shot('64-tasks-list');
		tasksLeaf()?.view.containerEl.querySelector<HTMLElement>('[data-focus-key="view-1"]')?.click();
		await until(() => !!tasksLeaf()?.view.containerEl.querySelector('.database-board'), 3000);
		blur();
		await shot('65-tasks-board');
		tasksLeaf()?.detach();
		if (was) app.workspace.setActiveLeaf(was, { focus: true });
		// Not the pane used last, or the screens after this one would open there.
		if (beside && besideUsed !== undefined) beside.activeTime = besideUsed;
		// The note exported to PDF, opened in Ragstone's PDF viewer.
		app.commands.executeCommandById('app:export-pdf', { file: note });
		if (await until(() => !!app.vault.getFileByPath('Properties and links.pdf'), 15000)) {
			const pdfLeaf = workspace.getLeaf('tab');
			await pdfLeaf.openFile(app.vault.getFileByPath('Properties and links.pdf')!);
			await until(() => document.querySelectorAll('.pdf-page canvas, .pdf-page img').length > 0, 8000);
			await sleep(800);
			await shot('45-export-pdf');
			pdfLeaf.detach();
			await app.vault.delete(app.vault.getFileByPath('Properties and links.pdf')!);
			for (const n of document.querySelectorAll('.notice')) n.remove(); // clear the export toast so later shots are deterministic
		}
		leaf.detach();
		await app.vault.delete(note);
		await app.vault.delete(tasks);
	}
	// The Daily Planner's week, for the website: a fixed week (so the screen reads the same whichever day it is taken),
	// with a daily note for each weekday.
	{
		await app.plugins.enablePlugin('daily-planner');
		if (!app.vault.getAbstractFileByPath('Daily')) await app.vault.createFolder('Daily');
		const week: [string, string][] = [
			['2026-03-09', '- [x] 09:00–10:00 Torts lecture: duty of care\n- [ ] 14:00–15:30 Read [[Donoghue v Stevenson]]\n\n## Tasks\n- [x] Print the reading guide'],
			['2026-03-10', '- [ ] 10:00–11:00 Contracts tutorial\n- [ ] 13:00 Study group\n\n## Tasks\n- [ ] Draft the problem answer'],
			['2026-03-11', '- [ ] 09:00–10:30 Torts tutorial: breach\n- [ ] 15:00–16:30 Write the essay introduction\n\n## Tasks\n- [ ] Review the flashcards due today\n- [ ] Email the tutor'],
			['2026-03-12', '- [ ] 11:00–12:00 Criminal law lecture\n\n## Tasks\n- [ ] Brief *R v Brown*'],
			['2026-03-13', '- [ ] 09:00–12:00 Library: research memo\n\n## Tasks\n- [ ] Submit the memo'],
		];
		const made: TFile[] = [];
		for (const [d, body] of week) made.push(await app.vault.create(`Daily/${d}.md`, `---\ndate: ${d}\n---\n\n## Schedule\n${body}\n`));
		await sleep(400);
		// The planner alone in the window: the panes as they are kept, then put back afterwards.
		const panes = workspace.getMainLayout();
		await workspace.setMainLayout({ type: 'split', direction: 'vertical', children: [{ type: 'tabs', current: 0, children: [{ type: 'daily-planner-view', state: { date: '2026-03-11', mode: 'week' }, active: true }] }] });
		await until(() => workspace.getLeavesOfType('daily-planner-view').length > 0, 3000);
		const planner = workspace.getLeavesOfType('daily-planner-view')[0]!;
		const pv = planner.view as unknown as { setDate(d: string, redraw?: boolean): void; setMode(m: string): void };
		pv.setDate('2026-03-11', false);
		pv.setMode('week');
		// Notices hidden for this screen only: later screens are taken with them as they were.
		const notices = [...document.querySelectorAll<HTMLElement>('.notice')];
		notices.forEach((n) => { n.style.visibility = 'hidden'; });
		await sleep(500);
		await shot('61-daily-planner-week');
		notices.forEach((n) => { n.style.visibility = ''; });
		await workspace.setMainLayout(panes);
		await sleep(300);
		for (const f of made) await app.vault.delete(f);
		await app.plugins.disablePlugin('daily-planner');
	}
	// Editing: a property's value with its earlier values listed, and a table's cell.
	{
		const earlier = await app.vault.create('Shot earlier.md', '---\ncourse: Contracts\n---\n');
		const note = await app.vault.create('Editing properties and tables.md', '---\ncourse: Torts\ntopics: [duty, breach]\ndue: 2026-12-01\n---\n\n| Case | Year | Held |\n| --- | --- | --- |\n| Donoghue v Stevenson | 1932 | Duty of care |\n| Wagon Mound | 1961 | Remoteness |\n');
		await until(() => !!app.metadataCache.getFileCache(earlier)?.frontmatter?.course, 2000);
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		const v = leaf.view as MarkdownView;
		v.editor.setCursor({ line: v.editor.lineCount() - 1, ch: 0 });
		await sleep(150);
		const course = v.contentEl.querySelector<HTMLInputElement>('.cm-properties .metadata-property[data-key="course"] .metadata-property-value input');
		course?.focus();
		// The offscreen window may not send focus events: open the list as a focus would.
		course?.dispatchEvent(new FocusEvent('focus'));
		await shot('49-properties-editing');
		// A new property with a name no note uses: its kind chosen next.
		{
			document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
			app.commands.executeCommandById('editor:add-property');
			await sleep(100);
			const fresh = v.contentEl.querySelector<HTMLInputElement>('.metadata-property.is-new input');
			if (fresh) {
				fresh.value = 'Hearing date';
				fresh.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
				document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
				await sleep(80);
				await shot('52-property-kind');
				document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
				const back = v.contentEl.querySelector<HTMLInputElement>('.metadata-property.is-new input');
				back?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
				await sleep(80);
			}
		}
		v.editor.focus();
		document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
		const cell = v.contentEl.querySelectorAll<HTMLElement>('.cm-table-widget td')[2];
		cell?.focus();
		await shot('50-table-editing');
		// Mid-drag: the first row's grip held and moved below the last row; the row dimmed, the line where it goes.
		{
			const wrap = v.contentEl.querySelector<HTMLElement>('.cm-table-widget');
			const first = wrap?.querySelector<HTMLElement>('[data-row="0"][data-col="0"]');
			first?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			const h = wrap?.querySelector<HTMLElement>('.cm-table-row-handle');
			const lastRow = wrap?.querySelector<HTMLElement>('tbody tr:last-child');
			if (h && lastRow) {
				const hr = h.getBoundingClientRect();
				const at = (type: string, y: number) => (type === 'mousedown' ? h : document).dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: hr.left + 4, clientY: y, button: 0, buttons: 1 }));
				at('mousedown', hr.top + 4);
				at('mousemove', hr.top + 20);
				at('mousemove', lastRow.getBoundingClientRect().bottom + 4);
				await shot('51-table-row-drag');
				document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
				at('mouseup', hr.top + 4);
			}
		}
		leaf.detach();
		await app.vault.delete(note);
		await app.vault.delete(earlier);
	}
	// A database: cases by their properties, grouped by topic, sorted by year, filtered to a folder.
	if (app.plugins.getPlugin('database')) {
		const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
		const cases = [
			['Donoghue v Stevenson', 'HL', 1932, '[duty, neighbour]', 'true', -20],
			['Caparo Industries v Dickman', 'HL', 1990, '[duty]', 'true', -12],
			['Sullivan v Moody', 'HCA', 2001, '[duty]', 'false', 3],
			['Overseas Tankship v Morts Dock', 'PC', 1961, '[remoteness]', 'true', -5],
			['Wyong Shire Council v Shirt', 'HCA', 1980, '[breach]', 'false', 9],
			['Rogers v Whitaker', 'HCA', 1992, '[breach, disclosure]', 'false', 14],
		] as const;
		const made: TFile[] = [];
		for (const [name, court, year, topics, briefed, due] of cases) {
			made.push(await app.vault.create(`Torts cases/${name}.md`, `---\ncourt: ${court}\nyear: ${year}\ntopics: ${topics}\nbriefed: ${briefed}\nreview: ${day(due)}\n---\n`));
		}
		await until(() => made.every((f) => app.metadataCache.getFileCache(f)?.frontmatter), 3000);
		const db = await app.vault.create('Torts cases/Cases.base', 'filters:\n  and:\n    - file.inFolder("Torts cases")\nviews:\n  - type: table\n    name: By topic\n    order: [file.name, note.court, note.year, note.briefed, note.review]\n    sort:\n      - property: note.year\n        direction: ASC\n    groupBy:\n      property: note.topics\n      direction: ASC\n  - type: table\n    name: To review\n    order: [file.name, note.review]\n');
		const leaf = app.workspace.getLeaf('tab');
		await leaf.openFile(db);
		await shot('53-database');
		// Editing: a court being changed in place.
		const court = leaf.view.containerEl.querySelector<HTMLElement>('td[data-col="note.court"]');
		court?.focus();
		court?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		const field = leaf.view.containerEl.querySelector<HTMLInputElement>('.database-input');
		if (field) field.value = 'HCA';
		await shot('54-database-editing');
		field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await sleep(100);
		// The Properties plank in the Jetty: court opened to its values, HCA to its notes.
		jetty.open({ plank: 'database:properties' });
		await sleep(200);
		const item = (t: string) => [...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-item')].find((o) => o.querySelector('.jetty-option-title')?.textContent === t);
		item('court')?.click();
		await sleep(150);
		item('HCA')?.click();
		await sleep(150);
		await shot('55-jetty-properties');
		jetty.close(true);
		// A database in a note: the file's "To review" view embedded, and a block of its own.
		const page = await app.vault.create('Torts cases/Reading list.md', '# Reading list\n\nCases still to brief:\n\n```base\nfilters: file.inFolder("Torts cases") && briefed == false\nviews:\n  - type: table\n    name: To brief\n    order: [file.name, note.court, note.review]\n    sort:\n      - property: note.review\n        direction: ASC\n```\n');
		const pageLeaf = app.workspace.getLeaf('tab');
		await pageLeaf.openFile(page);
		await until(() => !!pageLeaf.view.containerEl.querySelector('.cm-code-block-widget .database-table'), 3000);
		await shot('56-database-in-note');
		pageLeaf.detach();
		// The same cases on a kanban board, a column for each court, in a tab of the wide pane on the right.
		const board = await app.vault.create('Torts cases/Board.base', 'filters:\n  and:\n    - file.inFolder("Torts cases")\nviews:\n  - type: kanban\n    name: By court\n    order: [file.name, note.year, note.topics]\n    groupBy:\n      property: note.court\n      direction: ASC\n');
		const wide = app.workspace.getLeavesOfType('aglc4-page-preview')[0];
		const boardLeaf = wide?.parent instanceof WorkspaceTabs ? app.workspace.createLeafInTabs(wide.parent) : app.workspace.getLeaf('tab');
		await boardLeaf.openFile(board);
		await until(() => boardLeaf.view.containerEl.querySelectorAll('.database-card').length === cases.length, 3000);
		await shot('58-database-kanban');
		boardLeaf.detach();
		leaf.detach();
		const folder = app.vault.getAbstractFileByPath('Torts cases');
		if (folder) await app.vault.delete(folder, true);
	}
	app.setting.openTabById('security');
	await shot('36-settings-security');
	app.setting.close();
	await app.lock.setUp('screenshot passphrase');
	const matter = await app.vault.create('Torts/Negligence/Client matter.md', '# Client matter\n\nPrivate.\n');
	await app.lock.encryptNote(matter);
	await app.lock.lock();
	// Trove › Files, opened to the folder the locked note is in.
	revealInTroveFiles('Torts/Negligence');
	document.querySelectorAll('.notice').forEach((n) => n.detach());
	jetty.open({ plank: 'core:trove' });
	await sleep(150);
	[...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-item')].find((r) => r.textContent?.startsWith('Client matter'))?.scrollIntoView({ block: 'center' });
	await shot('37-trove-locked-note');
	jetty.close(true);
	void app.lock.requestUnlock();
	await sleep(150);
	await shot('38-unlock');
	topModal()?.close();
	workspace.mergeAllPanes();
	await sideTabsShots(app, shot);
	await app.setConfig('jetty', false);
	app.host.app.smokeReport?.({ ok: true, checks: [], notices: [] });
}

/**
 * The iPhone's screens (docs/mobile/PLAN.md, Phase 2), in an iPhone-sized window: portrait, the Jetty's sheet,
 * writing with the keyboard up (its room left empty: a snapshot of the page does not show the system keyboard),
 * Open tabs, a long-press menu and settings. References in test/visual/ios/ (npm run shots:ios -w @ragstone/ios).
 */
async function runPhoneShots(app: App): Promise<void> {
	const shot = async (name: string) => { await sleep(400); await app.host.app.capture?.(name); };
	const { workspace, commands } = app;
	await enableSuitePlugins(app);
	const jetty = (app as unknown as { jettyUI: { open(o?: { plank?: string; query?: string }): void; close(hide?: boolean): void; dismissHint(): void } }).jettyUI;
	await until(() => app.spellchecker.ready, 15000);
	// Light mode, as the desktop screens.
	await app.setConfig('theme', 'light');
	commands.executeCommandById('aglc-citations:create-example-essay');
	await until(() => workspace.getActiveFile()?.basename === 'AGLC4 example essay', 8000);
	await sleep(800);
	document.querySelectorAll('.notice').forEach((n) => n.detach());
	jetty.dismissHint();
	(document.activeElement as HTMLElement | null)?.blur();
	await shot('01-phone-note');
	const find = document.querySelector<HTMLInputElement>('.workspace-tabs.mod-active .note-find-input');
	if (find) {
		const look = (words: string) => { find.value = words; find.dispatchEvent(new Event('input')); };
		look('native title');
		await sleep(200);
		await shot('10-phone-find');
		look('');
	}
	jetty.open();
	await sleep(250);
	(document.activeElement as HTMLElement | null)?.blur();
	await shot('02-phone-jetty');
	jetty.open({ plank: 'core:trove' });
	await sleep(250);
	(document.activeElement as HTMLElement | null)?.blur();
	await shot('03-phone-jetty-trove');
	jetty.close(true);
	// Writing: the keyboard's room at the foot, the toolbar on it.
	const view = workspace.getActiveViewOfType(MarkdownView);
	if (view) {
		view.editor.cm.focus();
		view.editor.setCursor({ line: 8, ch: 0 });
		applyKeyboard(document.body, 336, window.innerHeight - 336);
		await sleep(200);
		await shot('04-phone-keyboard');
		(document.activeElement as HTMLElement | null)?.blur();
		applyKeyboard(document.body, 0, window.innerHeight);
	}
	await sleep(150);
	document.querySelector<HTMLElement>('.workspace-tabs.mod-active .view-action.mod-open-tabs')?.click();
	await shot('05-phone-open-tabs');
	topModal()?.close();
	// A long-press menu on the tab's header: a sheet along the bottom.
	const header = workspace.activeLeaf?.view.containerEl.querySelector<HTMLElement>('.view-header-title');
	if (header) {
		const r = header.getBoundingClientRect();
		const press = new LongPress(window, 30);
		press.start(header, r.left + 20, r.top + 10);
		await sleep(400);
		await shot('06-phone-menu');
		press.letGo();
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		document.querySelectorAll('.menu').forEach((m) => m.remove());
	}
	app.setting.openTabById('appearance');
	await shot('07-phone-settings');
	app.setting.close();
	// The Tasks tab: a list, then a board.
	const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
	await app.vault.create('Phone tasks.md', `- [ ] Read Donoghue v Stevenson and brief the ratio 📅 ${day(0)} ⏫ #torts\n- [ ] Moot submissions 📅 ${day(1)}\n- [/] Tutorial problem question\n`);
	commands.executeCommandById('tasks:open-tab');
	const tasks = () => workspace.getLeavesOfType('tasks-view')[0]?.view.containerEl;
	await until(() => (tasks()?.querySelectorAll('.database-table tr[data-row]').length ?? 0) >= 3, 4000);
	blur();
	await shot('08-phone-tasks-list');
	tasks()?.querySelector<HTMLElement>('[data-focus-key="view-1"]')?.click();
	await until(() => !!tasks()?.querySelector('.database-board'), 3000);
	blur();
	await shot('09-phone-tasks-board');
	// The other style, in its own colours: a list and the Jetty, light and dark.
	await app.setConfig('style', 'air');
	await app.setConfig('lightPalette', 'air-light');
	await app.setConfig('darkPalette', 'air-dark');
	await shot('11-phone-air');
	jetty.open({ plank: 'core:trove' });
	await shot('12-phone-air-jetty');
	await app.setConfig('theme', 'dark');
	await shot('13-phone-air-jetty-dark');
	jetty.close(true);
	// Air Settings in light and dark, plus an Air Light note.
	app.setting.openTabById('appearance');
	await shot('14-phone-air-dark-settings');
	await app.setConfig('theme', 'light');
	app.setting.openTabById('appearance');
	await shot('15-phone-air-settings');
	app.setting.close();
	const essay = app.vault.getFileByPath('AGLC4 example essay.md');
	if (essay) await workspace.getLeaf(false).openFile(essay);
	await sleep(250);
	(document.activeElement as HTMLElement | null)?.blur();
	await shot('16-phone-air-note');
	// Focus Dark note with Properties and a Markdown table (with touch handles visible on focused cell).
	await app.setConfig('style', 'focus');
	await app.setConfig('lightPalette', 'focus-light');
	await app.setConfig('darkPalette', 'focus-dark');
	await app.setConfig('theme', 'dark');
	const propNote = await app.vault.create('Phone table.md', [
		'---', 'course: Torts', 'topics: [duty, breach]', 'due: 2026-12-01', 'reviewed: false', '---', '',
		'# Case summary', '',
		'| Case | Year | Principle |',
		'| --- | --- | --- |',
		'| Donoghue v Stevenson | 1932 | Neighbour principle |',
		'| Wagon Mound (No 1) | 1961 | Remoteness of damage |',
		'',
	].join('\n'));
	await workspace.getLeaf(false).openFile(propNote);
	await until(() => !!document.querySelector('.cm-table-widget tbody td'), 3000);
	const cell = document.querySelector<HTMLElement>('.cm-table-widget tbody td');
	cell?.focus();
	await sleep(250);
	await shot('17-phone-dark-note-table');
	(document.activeElement as HTMLElement | null)?.blur();
	// Daily Planner on phone (fixed date so the reference stays deterministic).
	await app.setConfig('theme', 'light');
	await app.plugins.enablePlugin('daily-planner');
	if (!app.vault.getAbstractFileByPath('Daily')) await app.vault.createFolder('Daily');
	await app.vault.create('Daily/2026-03-11.md', '---\ndate: 2026-03-11\n---\n\n## Schedule\n- [x] 09:00–10:30 Torts tutorial: breach\n- [ ] 15:00–16:30 Write the essay introduction\n\n## Tasks\n- [ ] Review the flashcards due today\n- [ ] Email the tutor\n');
	await sleep(200);
	await workspace.getLeaf(false).setViewState({ type: 'daily-planner-view', state: { date: '2026-03-11', mode: 'day' }, active: true });
	await until(() => !!document.querySelector('.dp-body'), 4000);
	const planner = workspace.getLeavesOfType('daily-planner-view')[0];
	if (planner) {
		const pv = planner.view as unknown as { setDate(d: string, redraw?: boolean): void; setMode(m: string): void };
		pv.setDate('2026-03-11', false);
		pv.setMode('day');
	}
	document.querySelectorAll('.notice').forEach((n) => n.detach());
	(document.activeElement as HTMLElement | null)?.blur();
	await sleep(300);
	await shot('18-phone-daily-planner');
	app.host.app.smokeReport?.({ ok: true, checks: [], notices: [] });
}

/**
 * The App Store's screenshots (npm run shots:store -w @ragstone/ios): a small law trove (Torts as a
 * folder, a case brief, an outline with flashcards, the AGLC4 example essay) shown at its best, in light mode. Each
 * screen is taken at the store's sizes by the native test; nothing here is compared with references.
 */
async function runStoreShots(app: App): Promise<void> {
	const shot = async (name: string) => { await sleep(500); await app.host.app.capture?.(name); };
	const blur = () => (document.activeElement as HTMLElement | null)?.blur();
	const { workspace, vault, commands } = app;
	await enableSuitePlugins(app);
	const jetty = (app as unknown as { jettyUI: { open(o?: { plank?: string; query?: string }): void; close(hide?: boolean): void; dismissHint(): void } }).jettyUI;
	await until(() => app.spellchecker.ready, 15000);
	await app.setConfig('theme', 'light');
	jetty.dismissHint();

	// Folders, a case brief and an outline with flashcards, without the test trove's own notes.
	for (const p of ['Second note.md', 'Folder']) { const f = vault.getAbstractFileByPath(p); if (f) await vault.delete(f, true); }
	for (const f of ['Torts', 'Torts/Negligence']) if (!vault.getFolderByPath(f)) await vault.createFolder(f);
	const brief = await vault.create('Torts/Negligence/Donoghue v Stevenson.md', [
		'---', 'type: case-brief', 'court: House of Lords', 'year: 1932', 'tags:', '  - negligence', '  - duty-of-care', '---',
		'## Facts', '', 'Mrs Donoghue drank ginger beer, bought for her by a friend, from an opaque bottle. The decomposed remains of a snail were in it, and she fell ill.', '',
		'## Issues', '', 'Does a manufacturer owe a duty of care to the ultimate consumer, with whom it has no contract?', '',
		'## Held', '', 'Yes, by a majority of 3 to 2: the manufacturer owed Mrs Donoghue a duty to take reasonable care.', '',
		'## Ratio', '', 'You must take reasonable care to avoid acts or omissions which you can reasonably foresee would be likely to injure your neighbour.', '',
		'## Obiter', '', 'Lord Atkin on who is my neighbour: persons so closely and directly affected by my act that I ought reasonably to have them in contemplation.', '',
	].join('\n'));
	await vault.create('Torts/Negligence/Duty of care.md', [
		'- Negligence',
		'    - Duty of care',
		'        - The neighbour principle: reasonably foreseeable harm to those closely and directly affected',
		'            - Donoghue v Stevenson [1932] AC 562',
		'        - Proximity',
		'    - Breach',
		'        - The standard of the reasonable person',
		'', 'What are the elements of negligence? :: Duty, breach, causation and damage.', '',
		'Which case established the neighbour principle? :: *Donoghue v Stevenson* [1932] AC 562', '',
	].join('\n'));
	commands.executeCommandById('aglc-citations:create-example-essay');
	await until(() => workspace.getActiveFile()?.basename === 'AGLC4 example essay', 8000);
	const essay = workspace.getActiveFile();
	document.querySelectorAll('.notice').forEach((n) => n.detach());

	// 1. A case brief, its headings in colour.
	await workspace.getLeaf(false).openFile(brief);
	await sleep(400);
	blur();
	await shot('01-store-case-brief');
	// 2. The Jetty: the trove's notes and folders.
	revealInTroveFiles('Torts/Negligence');
	jetty.open({ plank: 'core:trove' });
	await sleep(400);
	blur();
	await shot('02-store-trove');
	jetty.close(true);
	// 3. Citations: the essay's authorities.
	if (essay) await workspace.getLeaf(false).openFile(essay);
	await sleep(400);
	jetty.open({ plank: 'core:authorities' });
	await sleep(400);
	blur();
	await shot('03-store-authorities');
	jetty.close(true);
	// 4. Searching outlines: the branch around the words.
	jetty.open({ query: '~foresee' });
	await sleep(600);
	blur();
	await shot('04-store-outlines');
	jetty.close(true);
	// 5. Studying the brief's cards.
	const pf = app.plugins.getPlugin('pomodoro-flashcards') as unknown as { cards: unknown[]; studyDeck(d: string, m: string): Promise<void> } | null;
	if (pf) {
		await until(() => pf.cards.length >= 4, 4000);
		await pf.studyDeck('ALL', 'due');
		await sleep(600);
		blur();
		await shot('05-store-study');
	}
	app.host.app.smokeReport?.({ ok: true, checks: [], notices: [] });
}
