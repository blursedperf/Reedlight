/** Smoke checks: spellcheck, the right-click and menu-key menus, and moving tabs. */
import { type App, MarkdownView } from '@reedlight/api';
import { type CheckFn, sleep, until } from './harness';

/** Spellcheck, the right-click and menu-key menus, and moving tabs. */
export async function spellingChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace } = app;
	// Spellcheck (Phase 3).
	await check('spellcheck marks misspellings offline, skips citations, code and links', async () => {
		const sp = app.spellchecker;
		const ready = await until(() => sp.ready, 10000);
		const file = await vault.create('Spell.md', 'This sentense has a mispelled word.\n\nColour and organise are fine here.\n\nSee the case.[^1]\n\n`codde` and [[Welcom]] and https://exmaple.com/xx\n\n[^1]: Mabo v Queensland (No 2) (1992) 175 CLR 1 teh.\n\n');
		await workspace.getLeaf(false).openFile(file);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const cm = view.editor.cm;
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(100);
		const marked = () => [...document.querySelectorAll('.cm-misspelled')].map((e) => e.textContent);
		const au = marked().join(',');
		await app.setConfig('spellcheckLanguage', 'en-US');
		await until(() => sp.language === 'en-US', 10000);
		await sleep(100);
		const us = marked();
		await app.setConfig('spellcheckLanguage', 'en-AU');
		await until(() => sp.language === 'en-AU', 10000);
		await sleep(100);
		await app.setConfig('spellcheckFootnotes', true);
		await sleep(100);
		const withNotes = marked();
		await app.setConfig('spellcheckFootnotes', false);
		await sleep(100);
		const ok = ready && au === 'sentense,mispelled' && us.includes('Colour') && us.includes('organise') && withNotes.includes('teh');
		return ok || `ready=${ready} au=${au} us=${us.join(',')} footnotes=${withNotes.join(',')}`;
	});
	await check('spelling: names from note titles and cited authorities pass, and mid-sentence names unless turned off', async () => {
		const sp = app.spellchecker;
		await until(() => sp.ready, 10000);
		const party = await vault.create('Donoghue v Stevenson.md', 'A case brief.\n');
		const file = await vault.create('Names.md', "Donoghue's friend bought it.\n\nLords Atkin, Thankerton and Buckmaster sat. Negligance was argued.\n\nSee *Wyong Shire Council v Shirt* (1980) 146 CLR 40.\n\nWyong was cited.\n\nZqxville is a typo at the start.\n");
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(file);
		const cm = (leaf.view as MarkdownView).editor.cm;
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(150);
		const marked = () => [...(leaf.view as MarkdownView).contentEl.querySelectorAll('.cm-misspelled')].map((e) => e.textContent).join(',');
		const on = marked();
		await app.setConfig('spellcheckNames', false);
		await sleep(150);
		const off = marked();
		await app.setConfig('spellcheckNames', true);
		leaf.detach();
		await vault.delete(file);
		await vault.delete(party);
		// On: real misspellings only. Off: mid-sentence names are marked, but not those in note titles or authorities.
		return (on === 'Negligance,Zqxville' && off === 'Atkin,Thankerton,Buckmaster,Negligance,Zqxville') || `on=${on} off=${off}`;
	});
	await check('legal terms are accepted, and marked again when turned off', async () => {
		const sp = app.spellchecker;
		const file = await vault.create('Legal.md', 'The obiter dicta, eg on extinguishment, are not justiciable.\n\n');
		await workspace.getLeaf(false).openFile(file);
		const cm = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(100);
		const marked = () => [...document.querySelectorAll('.cm-misspelled')].map((e) => e.textContent).join(',');
		const on = marked();
		await app.setConfig('spellcheckLegal', false);
		await until(() => marked() !== '', 10000);
		const off = marked();
		await app.setConfig('spellcheckLegal', true);
		await until(() => marked() === '', 10000);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Spell.md')!);
		await sleep(100);
		void sp;
		return (on === '' && off.includes('obiter') && off.includes('extinguishment') && off.includes('eg')) || `on=${on} off=${off}`;
	});
	await check('right-click: suggestions replace the word; add to dictionary is saved', async () => {
		const cm = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const rightClick = (el: Element) => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 3, clientY: r.top + r.height / 2 })); };
		const first = [...document.querySelectorAll('.cm-misspelled')].find((e) => e.textContent === 'sentense');
		if (!first) return 'no mark';
		rightClick(first);
		const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
		const fix = items.find((i) => i.textContent === 'sentence');
		fix?.click();
		await sleep(50);
		const fixed = cm.state.doc.line(1).text === 'This sentence has a mispelled word.';
		const second = [...document.querySelectorAll('.cm-misspelled')].find((e) => e.textContent === 'mispelled');
		if (!second) return `fixed=${fixed}; second mark missing`;
		rightClick(second);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].find((i) => i.textContent?.startsWith('Add “mispelled”'))?.click();
		await sleep(150);
		const gone = ![...document.querySelectorAll('.cm-misspelled')].some((e) => e.textContent === 'mispelled');
		const saved = (await vault.adapter.read('.reedlight/dictionary.txt').catch(() => '')).includes('mispelled');
		const notices = await app.host.app.notices();
		const licences = notices.includes('SCOWL') && notices.includes('nspell');
		return (fixed && gone && saved && licences) || `menu=${items.map((i) => i.textContent).join('|')} fixed=${fixed} gone=${gone} saved=${saved} licences=${licences}`;
	});

	await check('menu key: Shift+F10 opens the menu of what has the keyboard (the word at the cursor with its spelling fixes, a tab), on its first item; Escape gives the keyboard back', async () => {
		const problems: string[] = [];
		const file = await vault.create('Menu key.md', 'A wrod here.\n\nEnd\n');
		await workspace.getLeaf(false).openFile(file);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const cm = view.editor.cm;
		cm.focus();
		cm.dispatch({ selection: { anchor: 4 } });
		await sleep(150);
		const press = (on: Element | null, init: KeyboardEventInit) => on?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
		press(cm.contentDOM, { key: 'F10', shiftKey: true });
		await sleep(60);
		const menu = document.querySelector('.menu');
		const items = [...menu?.querySelectorAll<HTMLElement>('.menu-item-title') ?? []].map((i) => i.textContent);
		if (!items.includes('word')) problems.push(`no fix for the word at the cursor: ${items.join('|')}`);
		const on = document.activeElement as HTMLElement | null;
		if (!on?.matches('.menu-item') || on.querySelector('.menu-item-title')?.textContent !== items[0]) problems.push(`the keyboard is on ${on?.className}, not the menu's first item`);
		// ↓ to the fix wanted, and Enter.
		for (let i = 0; i < 12 && (document.activeElement as HTMLElement | null)?.textContent !== 'word'; i++) { press(document.activeElement, { key: 'ArrowDown' }); await sleep(10); }
		press(document.activeElement, { key: 'Enter' });
		await sleep(60);
		if (cm.state.doc.line(1).text !== 'A word here.') problems.push(`↓ to "word" and Enter: ${cm.state.doc.line(1).text}`);
		// A tab: its menu, and Escape back to the tab.
		const tab = workspace.activeLeaf!.tabHeaderEl;
		tab.focus();
		press(tab, { key: 'ContextMenu' });
		await sleep(60);
		const tabItems = [...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].map((i) => i.textContent ?? '');
		if (!tabItems.some((t) => /close/i.test(t))) problems.push(`menu key on a tab: ${tabItems.join('|')}`);
		press(document.activeElement, { key: 'Escape' });
		await sleep(60);
		if (document.querySelector('.menu')) problems.push('Escape left the menu open');
		if (document.activeElement !== tab) problems.push(`Escape gave the keyboard to ${(document.activeElement as HTMLElement | null)?.className}, not the tab`);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(file);
		return problems.length === 0 || problems.join('; ');
	});

	await check('tabs: ⌥← ⌥→ on a tab moves it one place along its pane, the keyboard with it; the commands move the tab open', async () => {
		const problems: string[] = [];
		const files = [await vault.create('Tab A.md', 'A'), await vault.create('Tab B.md', 'B'), await vault.create('Tab C.md', 'C')];
		const leaves = [];
		for (const f of files) { const l = workspace.getLeaf('tab'); await l.openFile(f); leaves.push(l); }
		const b = leaves[1]!;
		const tabs = b.parent!;
		const place = () => tabs.children.indexOf(b);
		const start = place();
		workspace.setActiveLeaf(b, { focus: false });
		b.tabHeaderEl.focus();
		b.tabHeaderEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, cancelable: true }));
		await sleep(60);
		if (place() !== start + 1) problems.push(`⌥→ put the tab at ${place()}, from ${start}`);
		if (document.activeElement !== b.tabHeaderEl) problems.push('the tab lost the keyboard as it moved');
		if (workspace.activeLeaf !== b || (b.view as MarkdownView).file?.path !== 'Tab B.md') problems.push(`⌥→ on the tab also did something else: open ${(workspace.activeLeaf?.view as MarkdownView | undefined)?.file?.path}, the tab showing ${(b.view as MarkdownView).file?.path}`);
		b.tabHeaderEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true }));
		await sleep(60);
		if (place() !== start) problems.push(`⌥← put the tab at ${place()}, not back at ${start}`);
		app.commands.executeCommandById('app:move-tab-left-in-pane');
		await sleep(60);
		if (place() !== start - 1) problems.push(`Move tab one place left put it at ${place()}, from ${start}`);
		for (const l of leaves) l.detach();
		await sleep(80);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		for (const f of files) await vault.delete(f);
		return problems.length === 0 || problems.join('; ');
	});
}
