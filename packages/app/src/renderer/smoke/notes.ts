/** Smoke checks: notes, links and the chrome around them. */
import { type App, MarkdownView } from '@reedlight/api';
import { type CheckFn, enableSuitePlugins, sleep, SUITE_PLUGINS } from './harness';

/** Notes, links and the chrome around them. */
export async function noteChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace, metadataCache, commands } = app;
	await check('vault indexed', () => vault.getMarkdownFiles().length === 3 || `found ${vault.getMarkdownFiles().map((f) => f.path).join(', ')}`);
	await check('plugins: a new trove without a layout starts with Database on, the other built-in plugins off', async () => {
		const initial = [...app.plugins.enabledPlugins].sort().join(', ');
		await enableSuitePlugins(app);
		const missing = SUITE_PLUGINS.filter((id) => !app.plugins.enabledPlugins.has(id));
		if (initial !== 'database') return `expected only Database on at start, got: ${initial || 'none'}`;
		return missing.length === 0 || `failed to enable suite plugins: ${missing.join(', ')}`;
	});
	await check('frontmatter parsed', () => {
		const f = vault.getFileByPath('Second note.md');
		return JSON.stringify(metadataCache.getFileCache(f)?.frontmatter) === '{"tags":["test"]}' || JSON.stringify(metadataCache.getFileCache(f));
	});
	await check('links resolved', () => metadataCache.resolvedLinks['Welcome.md']?.['Second note.md'] === 1 || JSON.stringify(metadataCache.resolvedLinks));
	// The Jetty's own key is the one shown in the chrome, beside its name in the top bar (checked with the Jetty key).
	await check('first run: no inline shortcut hint banners clutter the chrome', async () => {
		const noHint = !document.querySelector('.jetty-hint');
		const ui = (app as unknown as { jettyUI?: { open(): number; close(hide?: boolean): void } }).jettyUI;
		ui?.open();
		const noFoot = !document.querySelector('.jetty-foot');
		const noTabKeys = !document.querySelector('.jetty-tab-key');
		ui?.close(true);
		await sleep(50);
		return (noHint && noFoot && noTabKeys) || `noHint=${noHint} noFoot=${noFoot} noTabKeys=${noTabKeys}`;
	});
	await check('context shortcuts tooltip: adapts to editor, citation, Jetty plank and tab bar', async () => {
		const tip = () => document.querySelector<HTMLElement>('.shortcuts-tooltip');
		// 1. Editor caret on plain text
		const f = vault.getFileByPath('Welcome.md')!;
		await workspace.getLeaf(false).openFile(f);
		await sleep(50);
		commands.executeCommandById('app:context-shortcuts');
		await sleep(30);
		const editorOk = tip()?.dataset.region === 'editor' && !!tip()?.querySelector('.shortcuts-tooltip-key');
		// Toggle closes it
		commands.executeCommandById('app:context-shortcuts');
		const closedOnToggle = !tip();
		// 2. Jetty open on Outline shows Jetty · Outline
		const ui = (app as unknown as { jettyUI?: { open(o?: { plank?: string }): number; close(hide?: boolean): void } }).jettyUI;
		ui?.open({ plank: 'core:outline' });
		await sleep(40);
		commands.executeCommandById('app:context-shortcuts');
		await sleep(30);
		const jettyOk = tip()?.dataset.region === 'jetty-plank' && !!tip()?.textContent?.includes('Outline');
		// Escape closes tooltip without error
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await sleep(20);
		const closedOnEsc = !tip();
		ui?.close(true);
		await sleep(30);
		// 3. Hovering tab bar shows Tabs shortcuts
		const tabBar = document.querySelector<HTMLElement>('.workspace-tab-header-container');
		if (tabBar) {
			const r = tabBar.getBoundingClientRect();
			tabBar.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: r.left + 20, clientY: r.top + 10 }));
		}
		commands.executeCommandById('app:context-shortcuts');
		await sleep(30);
		const tabBarOk = !tabBar || tip()?.dataset.region === 'tab-bar';
		commands.executeCommandById('app:context-shortcuts');
		return (editorOk && closedOnToggle && jettyOk && closedOnEsc && tabBarOk)
			|| `editorOk=${editorOk} closedOnToggle=${closedOnToggle} jettyOk=${jettyOk} closedOnEsc=${closedOnEsc} tabBarOk=${tabBarOk}`;
	});
	await check('no sidebars or ribbon: the Jetty is the way in', () => {
		const hidden = !document.querySelector('.workspace-ribbon, .mod-sidedock, .workspace-sidedock-resize-handle');
		const handle = !!document.querySelector('.jetty-handle');
		const sideLeaves = workspace.getLeavesOfType('file-explorer').length + workspace.getLeavesOfType('backlink').length;
		return (hidden && handle && sideLeaves === 0) || `hidden=${hidden} handle=${handle} sideLeaves=${sideLeaves}`;
	});

	await check('open, edit and save a note', async () => {
		const f = vault.getFileByPath('Welcome.md')!;
		await workspace.getLeaf(false).openFile(f);
		const view = workspace.getActiveViewOfType(MarkdownView);
		if (!view) return 'no markdown view';
		view.editor.replaceRange('Typed in the smoke test. ', { line: 2, ch: 0 });
		await view.save();
		const disk = await vault.adapter.read('Welcome.md');
		return disk.includes('Typed in the smoke test.') || disk;
	});
	await check('an opening note is never active before its text is in the editor', async () => {
		const seen: string[] = [];
		const watch = () => {
			const v = workspace.getActiveViewOfType(MarkdownView);
			if (v?.file?.path === 'Folder/Inside.md' && v.editor.getValue() === '') seen.push('empty');
		};
		const ref = workspace.on('active-leaf-change', watch);
		const ref2 = workspace.on('file-open', watch);
		// Reading the note is slowed down, so any moment where it is active with an empty editor is long.
		const read = vault.read.bind(vault);
		vault.read = async (f) => { await sleep(300); return read(f); };
		const timer = window.setInterval(watch, 10);
		try {
			// As when a command opens a note into the empty tab you are in: the tab is already active.
			const blank = workspace.getLeaf('tab');
			workspace.setActiveLeaf(blank, { focus: false });
			await workspace.getLeaf('tab').openFile(vault.getFileByPath('Folder/Inside.md')!);
		} finally {
			vault.read = read;
		}
		watch();
		window.clearInterval(timer);
		workspace.offref(ref);
		workspace.offref(ref2);
		workspace.activeLeaf?.detach();
		await sleep(50);
		return seen.length === 0 || `seen with an empty editor ${seen.length} time(s)`;
	});
	await check('reading view renders links and footnotes', async () => {
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		await view.setMode('preview');
		const ok = !!view.previewEl.querySelector('a.internal-link[data-href="Second note"]') && !!view.previewEl.querySelector('.footnotes, section.footnotes, hr.footnotes-sep');
		const html = view.previewEl.textContent ?? '';
		await view.setMode('source');
		return ok || html;
	});
	await check('rename updates links', async () => {
		const f = vault.getFileByPath('Second note.md')!;
		await app.fileManager.renameFile(f, 'Renamed note.md');
		await workspace.saveAll();
		const text = await vault.read(vault.getFileByPath('Welcome.md')!);
		return text.includes('[[Renamed note]]') || text;
	});
	await check('command palette lists commands', () => commands.listCommands().length > 20);
}
