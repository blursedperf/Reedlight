/** Smoke checks: live preview, the right-click menu in the text, hover preview and templates. */
import { type App, MarkdownView } from '@ragstone/api';
import { type CheckFn, silentWav, sleep, until } from './harness';

/** Live preview, the right-click menu in the text, hover preview and templates. */
export async function previewChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace } = app;
	// Live preview (Phase 3).
	await check('live preview formats away from the cursor; only what the cursor touches shows its marks', async () => {
		const file = await vault.create('Live.md', '# Heading\n\nSome **bold** and *em* and `code` and ==hi==.\n\nA [link](Welcome.md) and [[Welcome|home]].\n\n- bullet\n- [ ] task\n\n> quote\n\n---\n\nEnd');
		await workspace.getLeaf(false).openFile(file);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const cm = view.editor.cm;
		// Find each line's element from its end: its start may be inside hidden marks ("# ").
		const lineText = (n: number) => { const d = cm.domAtPos(cm.state.doc.line(n).to).node; return (d instanceof HTMLElement ? d : d.parentElement)?.closest<HTMLElement>('.cm-line')?.innerText ?? ''; };
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(50);
		const heading = lineText(1);
		const inline = lineText(3);
		const links = lineText(5);
		const bullets = document.querySelectorAll('.cm-lp-bullet').length;
		const box = document.querySelector<HTMLElement>('.cm-lp-task');
		const quote = document.querySelector<HTMLElement>('.cm-line.cm-lp-quote')?.innerText;
		const rule = !!document.querySelector('.cm-lp-hr');
		const formatted = heading === 'Heading' && inline === 'Some bold and em and code and hi.' && links === 'A link and home.' && bullets === 1 && !!box && quote === 'quote' && rule;
		box?.click();
		await sleep(30);
		const ticked = cm.state.doc.line(8).text === '- [x] task';
		// In "bold": that word shows its marks, the rest of its line stays formatted; at the line's start, nothing shows.
		cm.dispatch({ selection: { anchor: cm.state.doc.line(3).from + 8 } });
		await sleep(30);
		const inBold = lineText(3);
		cm.dispatch({ selection: { anchor: cm.state.doc.line(3).from + 2 } });
		await sleep(30);
		const inSome = lineText(3);
		cm.dispatch({ selection: { anchor: cm.state.doc.line(1).from + 2 } });
		await sleep(30);
		const headingRaw = lineText(1);
		const raw = inBold === 'Some **bold** and em and code and hi.' && inSome === 'Some bold and em and code and hi.' && headingRaw === '# Heading';
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(30);
		const link = [...document.querySelectorAll<HTMLElement>('.cm-lp-wikilink')].find((e) => e.textContent === 'home');
		link?.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }));
		const opened = await until(() => workspace.getActiveFile()?.path === 'Welcome.md', 2000);
		// It opened in a tab of its own: back to the note.
		if (workspace.activeLeaf !== view.leaf) { workspace.activeLeaf?.detach(); await sleep(80); }
		workspace.setActiveLeaf(view.leaf, { focus: true });
		await workspace.getLeaf(false).openFile(file);
		await app.setConfig('livePreview', false);
		await sleep(50);
		const v2 = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const sourceLine = v2.domAtPos(v2.state.doc.line(3).from).node.parentElement?.closest('.cm-line')?.textContent;
		await app.setConfig('livePreview', true);
		const source = sourceLine === 'Some **bold** and *em* and `code` and ==hi==.';
		const ok = formatted && ticked && raw && opened && source;
		return ok || `formatted=${formatted} [h=${JSON.stringify(heading)} i=${JSON.stringify(inline)} l=${JSON.stringify(links)} bullets=${bullets} box=${!!box} q=${quote} hr=${rule}] ticked=${ticked} raw=${raw} [${JSON.stringify(inBold)} ${JSON.stringify(inSome)} ${JSON.stringify(headingRaw)}] opened=${opened} source=${source}`;
	});

	await check('callouts: a coloured box with a heading in live preview, its marks shown at the cursor, and the same in reading view', async () => {
		const file = await vault.create('Callouts.md', 'Start\n\n> [!tip] Water early\n> and often\n\n> [!warning]\n> Mind the step\n\n> [2020] HCA 3');
		await workspace.getLeaf(false).openFile(file);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const cm = view.editor.cm;
		const shown = () => [...cm.contentDOM.querySelectorAll<HTMLElement>('.cm-lp-callout')].map((l) => l.innerText.trim()).join('|');
		const problems: string[] = [];
		cm.dispatch({ selection: { anchor: 0 } });
		await sleep(50);
		if (shown() !== 'Water early|and often|Warning|Mind the step') problems.push(`shown: ${shown()}`);
		if (cm.contentDOM.querySelectorAll('.cm-lp-callout.mod-tip').length !== 2) problems.push('the tip has not its colour');
		// A title written in the note looks as one that stands for the kind does: its text in the kind's colour, upright.
		const title = cm.contentDOM.querySelector<HTMLElement>('.cm-lp-callout-title')!;
		const words = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
		while (words.nextNode() && !words.currentNode.textContent?.includes('Water'));
		const text = getComputedStyle(words.currentNode.parentElement!);
		if (text.color !== getComputedStyle(title).color || text.fontStyle !== 'normal') problems.push(`the title is ${text.color}, ${text.fontStyle}`);
		cm.dispatch({ selection: { anchor: cm.state.doc.line(3).from + 6 } });
		await sleep(50);
		if (!shown().startsWith('[!tip] Water early|')) problems.push(`at the cursor: ${shown()}`);
		await app.commands.executeCommandById('app:toggle-reading');
		await until(() => !!view.previewEl.querySelector('.callout'), 2000);
		const read = [...view.previewEl.querySelectorAll<HTMLElement>('.callout-title')].map((t) => t.textContent).join('|');
		if (read !== 'Water early|Warning') problems.push(`read: ${read}`);
		await app.commands.executeCommandById('app:toggle-reading');
		return problems.length === 0 || problems.join('; ');
	});

	await check('live preview: a mark hides once the caret moves away from it and shows when the caret comes next to one of its characters', async () => {
		const file = await vault.create('Marks at the caret.md', '# Heading here\n\nx\n\n> quoted words\n\nEnd');
		await workspace.getLeaf(false).openFile(file);
		const cm = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		const shown = (n: number) => { const d = cm.domAtPos(cm.state.doc.line(n).to).node; return (d instanceof HTMLElement ? d : d.parentElement)?.closest<HTMLElement>('.cm-line')?.innerText ?? ''; };
		const at = async (pos: number) => { cm.dispatch({ selection: { anchor: pos }, userEvent: 'select' }); await sleep(30); };
		const type = async (text: string) => { const p = cm.state.selection.main.head; cm.dispatch({ changes: { from: p, insert: text }, selection: { anchor: p + text.length }, userEvent: 'input.type' }); await sleep(30); };
		const problems: string[] = [];
		const expect = (what: string, got: string, want: string) => { if (got !== want) problems.push(`${what}: ${JSON.stringify(got)}`); };
		// Each kind of inline mark, typed on line 3 one character at a time, then a space, then the caret moved about.
		for (const [open, close] of [['**', '**'], ['*', '*'], ['~~', '~~'], ['`', '`'], ['==', '=='], ['[[', ']]']] as const) {
			const l = cm.state.doc.line(3);
			cm.dispatch({ changes: { from: l.from, to: l.to, insert: 'a ' } });
			await at(cm.state.doc.line(3).from + 2);
			for (const ch of `${open}word${close}`) await type(ch);
			const end = cm.state.doc.line(3).from + 2 + open.length + 4 + close.length;
			const whole = `a ${open}word${close}`;
			const k = `${open}word${close}`;
			expect(`${k} as typed`, shown(3), whole);
			await type(' ');
			expect(`${k} after a space`, shown(3).trimEnd(), 'a word');
			await at(end);
			expect(`${k}, the caret right after it`, shown(3).trimEnd(), whole);
			await at(end + 1);
			expect(`${k}, the caret a space after it`, shown(3).trimEnd(), 'a word');
			await at(cm.state.doc.line(3).from + 2);
			expect(`${k}, the caret right before it`, shown(3).trimEnd(), whole);
			await at(cm.state.doc.line(3).from + 1);
			expect(`${k}, the caret a space before it`, shown(3).trimEnd(), 'a word');
		}
		// Line-start marks the same: shown next to the caret, hidden once it moves along the line.
		await at(cm.state.doc.line(1).to);
		expect('heading, the caret at its end', shown(1), 'Heading here');
		await at(cm.state.doc.line(1).from + 3);
		expect('heading, the caret in its first word', shown(1), 'Heading here');
		await at(cm.state.doc.line(1).from + 2);
		expect('heading, the caret right after "# "', shown(1), '# Heading here');
		await at(cm.state.doc.line(1).from);
		expect('heading, the caret before "#"', shown(1), '# Heading here');
		await at(cm.state.doc.line(5).to);
		expect('quote, the caret at its end', shown(5), 'quoted words');
		await at(cm.state.doc.line(5).from + 2);
		expect('quote, the caret right after "> "', shown(5), '> quoted words');
		await at(cm.state.doc.length);
		return problems.length ? problems.join('; ') : true;
	});

	await check('task states: "[/]", "[-]", "[>]" and the rest show as boxes with their mark, in live preview and reading view', async () => {
		const problems: string[] = [];
		const file = await vault.create('Task states.md', '# Task states\n\n- [ ] to do\n- [x] done\n- [/] under way\n- [-] cancelled\n- [>] moved on\n- [!] important\n- [q] other\n\nEnd');
		await workspace.getLeaf(false).openFile(file);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const cm = view.editor.cm;
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(60);
		const states = (root: HTMLElement, sel: string) => [...root.querySelectorAll<HTMLElement>(sel)].map((b) => b.dataset.task).join('');
		const live = states(view.contentEl, '.cm-lp-task');
		if (live !== ' x/->!q') problems.push(`live preview boxes: "${live}"`);
		if (view.contentEl.querySelector('.cm-line')?.closest('.cm-content')?.textContent?.includes('[/]')) problems.push('"[/]" still shows as text');
		const cancelled = [...view.contentEl.querySelectorAll<HTMLElement>('.cm-lp-task-done')].map((e) => e.textContent?.trim()).join('|');
		if (cancelled !== 'done|cancelled') problems.push(`struck through: ${cancelled}`);
		// Every box is the same size and sits at the same height in its line, whatever its state.
		const place = () => [...view.contentEl.querySelectorAll<HTMLElement>('.cm-lp-task')].map((b) => {
			const r = b.getBoundingClientRect();
			const line = b.closest('.cm-line')!.getBoundingClientRect();
			return `${r.width.toFixed(1)}×${r.height.toFixed(1)}@${(r.top - line.top).toFixed(1)}`;
		});
		if (new Set(place()).size !== 1) problems.push(`boxes differ: ${place().join(', ')}`);
		// A click cycles the state: to do, done, under way, cancelled, to do; and the box stays put.
		const at = () => view.contentEl.querySelectorAll<HTMLElement>('.cm-lp-task')[0]!;
		const where = () => { const r = at().getBoundingClientRect(); return `${r.left.toFixed(1)},${r.top.toFixed(1)}`; };
		const first = where();
		const seen: string[] = [];
		for (let i = 0; i < 4; i++) {
			at().click();
			await sleep(40);
			seen.push(cm.state.doc.line(3).text.slice(0, 5));
			if (where() !== first) problems.push(`the box moved from ${first} to ${where()} at "${seen.at(-1)}"`);
		}
		if (seen.join(' | ') !== '- [x] | - [/] | - [-] | - [ ]') problems.push(`clicks made: ${seen.join(' | ')}`);
		at().click();
		await sleep(40);
		await view.setMode('preview');
		await sleep(150);
		const reading = states(view.containerEl, '.markdown-rendered .task-list-item-checkbox');
		if (reading !== 'xx/->!q') problems.push(`reading view boxes: "${reading}"`);
		if (!view.containerEl.querySelector('.markdown-rendered .task-list-item.is-cancelled')) problems.push('no cancelled item in reading view');
		// Every task's text starts in line with a plain task's, in reading view as in live preview.
		const textLeft = (li: Element | null | undefined) => {
			const box = li?.querySelector('.task-list-item-checkbox');
			const text = box?.nextSibling;
			if (!text) return NaN;
			const range = document.createRange();
			range.selectNodeContents(text);
			return range.getBoundingClientRect().left;
		};
		const items = [...view.containerEl.querySelectorAll('.markdown-rendered li.task-list-item')];
		const lefts = items.map((li) => Math.round(textLeft(li) * 10) / 10);
		if (new Set(lefts).size !== 1) problems.push(`reading view text starts: ${lefts.join(', ')}; boxes: ${items.map((li) => { const r = li.querySelector('.task-list-item-checkbox')!.getBoundingClientRect(); return `${r.left.toFixed(1)}+${r.width.toFixed(1)}`; }).join(', ')}`);
		await view.setMode('source');
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(60);
		await vault.delete(file);
		return problems.length === 0 || problems.join('; ');
	});
	await check('a pane without the focus shows no Markdown at its cursor; the pane being worked in does', async () => {
		const file = await vault.create('Idle panes.md', '# Idle heading\n\nSome words.');
		const first = workspace.getLeaf(false);
		await first.openFile(file);
		workspace.setActiveLeaf(first);
		const cm = (first.view as MarkdownView).editor.cm;
		// Right after "# ": the heading's mark shows here, in the pane being worked in.
		cm.dispatch({ selection: { anchor: 2 } });
		await sleep(30);
		const heading = () => cm.contentDOM.querySelector<HTMLElement>('.cm-line')?.innerText ?? '';
		const worked = heading();
		const other = workspace.getLeaf('split');
		await other.openFile(file);
		workspace.setActiveLeaf(other);
		await sleep(50);
		const idle = heading();
		workspace.setActiveLeaf(first);
		await sleep(50);
		const back = heading();
		other.detach();
		await sleep(80);
		const ok = worked === '# Idle heading' && idle === 'Idle heading' && back === '# Idle heading';
		return ok || `worked=${JSON.stringify(worked)} idle=${JSON.stringify(idle)} back=${JSON.stringify(back)}`;
	});

	await check('live preview lists: indented by level, wrapped lines under the text, markers as written when touched', async () => {
		const file = await vault.create('Lists smoke.md', 'Top\n\n- one, a point long enough to wrap onto a second line in the pane so that its wrapped part can be measured against the start of its text\n\t- two\n- [ ] task\n1. first\n');
		await workspace.getLeaf(false).openFile(file);
		const cm = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		cm.dispatch({ selection: { anchor: 0 } });
		await sleep(80);
		const lineEl = (n: number) => { const d = cm.domAtPos(cm.state.doc.line(n).to).node; return (d instanceof HTMLElement ? d : d.parentElement)!.closest<HTMLElement>('.cm-line')!; };
		const problems: string[] = [];
		const one = lineEl(3);
		const two = lineEl(4);
		if (!one.classList.contains('cm-lp-li') || !two.classList.contains('cm-lp-li')) problems.push('no list class');
		const pad = (el: HTMLElement) => parseFloat(getComputedStyle(el).paddingLeft);
		if (!(pad(two) > pad(one) && pad(one) > 0)) problems.push(`padding ${pad(one)} ${pad(two)}`);
		// The text starts where wrapped lines do: at the line's padding.
		const range = document.createRange();
		const walker = document.createTreeWalker(one, NodeFilter.SHOW_TEXT);
		let textNode: Node | null = null;
		for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.textContent?.startsWith('one')) { textNode = n; break; }
		if (textNode) {
			range.setStart(textNode, 0); range.setEnd(textNode, 1);
			const rects = [...range.getClientRects()];
			const lineLeft = one.getBoundingClientRect().left + pad(one);
			if (rects[0] && Math.abs(rects[0].left - lineLeft) > 2) problems.push(`text at ${rects[0].left}, wrap at ${lineLeft}`);
		} else problems.push('no text node');
		if (one.querySelector('.cm-lp-bullet')?.textContent !== '•' || two.querySelector('.cm-lp-bullet')?.textContent !== '◦') problems.push('bullets by level');
		if (!lineEl(5).querySelector('.cm-lp-task-slot .cm-lp-task')) problems.push('task box');
		if (lineEl(6).querySelector('.cm-lp-list-number')?.textContent !== '1. ') problems.push('number');
		cm.dispatch({ selection: { anchor: cm.state.doc.line(3).from } });
		await sleep(50);
		if (!lineEl(3).innerText.startsWith('- one')) problems.push(`touched marker: ${JSON.stringify(lineEl(3).innerText.slice(0, 8))}`);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(file);
		return problems.length === 0 || problems.join('; ');
	});

	await check('right-click menu: link actions on a link, formatting for a selection, undo and redo', async () => {
		const file = await vault.create('Menu smoke.md', 'Go to [[Welcome]] now.\n\nFormat these words please.\n');
		await workspace.getLeaf(false).openFile(file);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		const cm = view.editor.cm;
		cm.focus();
		cm.dispatch({ selection: { anchor: cm.state.doc.length } });
		await sleep(50);
		const titles = () => [...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].map((i) => i.textContent ?? '');
		const close = async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.querySelectorAll('.menu').forEach((m) => m.remove()); await sleep(30); };
		const problems: string[] = [];
		const link = cm.contentDOM.querySelector<HTMLElement>('.cm-lp-wikilink');
		if (!link) problems.push('no link');
		else {
			const r = link.getBoundingClientRect();
			link.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 3, clientY: r.top + r.height / 2 }));
			const t = titles();
			for (const want of ['Open link', 'Open in new tab', 'Open to the right', 'Rename note…', 'Copy link', 'Undo', 'Paste']) if (!t.includes(want)) problems.push(`link menu lacks ${want}: ${t.join('|')}`);
			await close();
		}
		const line3 = cm.state.doc.line(3);
		cm.dispatch({ selection: { anchor: line3.from + 7, head: line3.from + 18 } });
		await sleep(30);
		const c = cm.coordsAtPos(line3.from + 10)!;
		cm.contentDOM.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.left, clientY: (c.top + c.bottom) / 2 }));
		const t = titles();
		for (const want of ['Bold', 'Italics', 'Highlight', 'Make a link', 'Cut', 'Copy']) if (!t.includes(want)) problems.push(`selection menu lacks ${want}: ${t.join('|')}`);
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].find((i) => i.textContent === 'Bold')?.click();
		await sleep(50);
		if (cm.state.doc.line(3).text !== 'Format **these words** please.') problems.push(`bold: ${cm.state.doc.line(3).text}`);
		await close();
		cm.contentDOM.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.left, clientY: (c.top + c.bottom) / 2 }));
		[...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].find((i) => i.textContent === 'Undo')?.click();
		await sleep(50);
		if (cm.state.doc.line(3).text !== 'Format these words please.') problems.push(`undo: ${cm.state.doc.line(3).text}`);
		await close();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(file);
		return problems.length === 0 || problems.join('; ');
	});

	await check('a hidden embed comes back: its button shows the text; its right-click menu acts on it', async () => {
		const wav = await vault.createBinary('Embed button smoke.wav', silentWav(1));
		const file = await vault.create('Embed button smoke.md', 'Before\n\n![[Embed button smoke.wav]]\n\nAfter\n');
		await workspace.getLeaf(false).openFile(file);
		const cm = workspace.getActiveViewOfType(MarkdownView)!.editor.cm;
		cm.dispatch({ selection: { anchor: 0 } });
		const problems: string[] = [];
		if (!(await until(() => !!document.querySelector('.cm-media-embed .cm-embed-edit'), 3000))) problems.push('no button');
		else {
			document.querySelector<HTMLElement>('.cm-media-embed .cm-embed-edit')!.click();
			await sleep(50);
			const line = cm.state.doc.lineAt(cm.state.selection.main.head);
			if (line.text !== '![[Embed button smoke.wav]]') problems.push(`cursor on ${JSON.stringify(line.text)}`);
			const shown = cm.dom.querySelector('.cm-lp-embed-line');
			if (shown) problems.push('line still hidden');
			cm.dispatch({ selection: { anchor: 0 } });
			await sleep(50);
			const wrap = document.querySelector<HTMLElement>('.cm-media-embed')!;
			const r = wrap.getBoundingClientRect();
			wrap.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 }));
			const t = [...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].map((i) => i.textContent ?? '');
			for (const want of ['Open link', 'Rename file…', 'Show the embed\'s text', 'Remove embed']) if (!t.includes(want)) problems.push(`embed menu lacks ${want}: ${t.join('|')}`);
			[...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].find((i) => i.textContent === 'Remove embed')?.click();
			await sleep(50);
			if (cm.state.doc.toString() !== 'Before\n\nAfter\n') problems.push(`removed: ${JSON.stringify(cm.state.doc.toString())}`);
			document.querySelectorAll('.menu').forEach((m) => m.remove());
		}
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(file);
		await vault.delete(wav);
		return problems.length === 0 || problems.join('; ');
	});

	await check('hover preview: a linked section in a popup, at once with Ctrl or ⌘; by default only so; after a pause of the chosen length when set to', async () => {
		const problems: string[] = [];
		if (app.config.hoverPreview !== 'mod') problems.push(`the default is "${app.config.hoverPreview}", not only with the key held`);
		const target = await vault.create('Hover target.md', '# First\n\nAlpha text.\n\n# Second\n\nBeta text.\n');
		const note = await vault.create('Hover smoke.md', 'See [[Hover target#Second]] here.\n\nEnd\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		view.editor.setCursor({ line: 2, ch: 0 });
		await sleep(80);
		const pop = () => document.querySelector<HTMLElement>('.hover-popover');
		const link = view.contentEl.querySelector<HTMLElement>('.cm-lp-wikilink');
		if (!link) problems.push('no link');
		else {
			link.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, ctrlKey: true }));
			if (!(await until(() => !!pop()?.textContent?.includes('Beta'), 2000))) problems.push(`ctrl: ${pop()?.textContent ?? 'no popup'}`);
			else if (pop()!.textContent!.includes('Alpha')) problems.push('the whole note, not the section');
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			await sleep(30);
			if (pop()) problems.push('Escape left it');
		}
		await view.setMode('preview');
		await sleep(100);
		const a = view.contentEl.querySelector<HTMLElement>('.markdown-rendered a.internal-link');
		const away = () => { a?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); };
		if (!a) problems.push('no reading-view link');
		else {
			// The default: no popup however long the mouse rests, without the key; ⌘ (meta) held shows it.
			a.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			await sleep(700);
			if (pop()) problems.push('shown without the key held, by default');
			away();
			await sleep(30);
			a.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, metaKey: true }));
			if (!(await until(() => !!pop(), 1500))) problems.push('not shown with ⌘ held');
			away();
			await sleep(30);
			// When the mouse rests on a link: after the pause chosen (here a second), not before.
			await app.setConfig('hoverPreview', 'hover');
			await app.setConfig('hoverDelay', 1000);
			a.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			await sleep(650);
			if (pop()) problems.push('shown before the chosen pause of a second');
			if (!(await until(() => !!pop(), 1500))) problems.push('not shown after the pause');
			document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
			await sleep(30);
			if (pop()) problems.push('a click elsewhere left it');
			await app.setConfig('hoverDelay', 450);
			await app.setConfig('hoverPreview', 'mod');
		}
		await view.setMode('source');
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(note);
		await vault.delete(target);
		return problems.length === 0 || problems.join('; ');
	});

	await check('hover preview: none after a link to a note not made yet is clicked, or once the link has gone (no "cannot embed itself" in the corner)', async () => {
		const problems: string[] = [];
		// The popup that waits for the mouse to rest (the key held shows one at once, with nothing to wait for).
		await app.setConfig('hoverPreview', 'hover');
		const note = await vault.create('Hover new smoke.md', 'Write [[Not yet written smoke]] next.\n\nEnd\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		view.editor.setCursor({ line: 2, ch: 0 });
		await sleep(80);
		const pops = () => [...document.querySelectorAll<HTMLElement>('.hover-popover')];
		const embedsItself = () => document.body.textContent?.includes('cannot embed itself') ?? false;
		const link = () => view.contentEl.querySelector<HTMLElement>('.cm-lp-wikilink');
		// Rested on, then clicked before the popup shows: the note is made and opened, and no popup follows.
		if (!link()) problems.push('no link');
		else {
			link()!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			await sleep(100);
			link()!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
			if (!(await until(() => !!vault.getFileByPath('Not yet written smoke.md') && workspace.getActiveFile()?.path === 'Not yet written smoke.md', 3000))) problems.push(`the click did not make and open the note (open: ${workspace.getActiveFile()?.path})`);
			await sleep(700);
			if (pops().length) problems.push(`a popup showed after the click: "${pops()[0]!.textContent}" at ${Math.round(pops()[0]!.getBoundingClientRect().left)},${Math.round(pops()[0]!.getBoundingClientRect().top)}`);
			if (embedsItself()) problems.push('"cannot embed itself" is shown');
		}
		// Rested on, then the note is redrawn without the link before the popup shows: no popup.
		await leaf.openFile(note);
		await sleep(80);
		view.editor.setCursor({ line: 2, ch: 0 });
		await sleep(50);
		const again = (leaf.view as MarkdownView).contentEl.querySelector<HTMLElement>('.cm-lp-wikilink');
		if (!again) problems.push('no link the second time');
		else {
			again.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
			await sleep(100);
			(leaf.view as MarkdownView).editor.setValue('No link now.\n');
			await sleep(700);
			if (pops().length) problems.push(`a popup showed for a link no longer there: "${pops()[0]!.textContent}"`);
			if (embedsItself()) problems.push('"cannot embed itself" is shown for a link no longer there');
		}
		for (const p of pops()) p.remove();
		await (leaf.view as MarkdownView).save();
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(note);
		const made = vault.getFileByPath('Not yet written smoke.md');
		if (made) await vault.delete(made);
		await app.setConfig('hoverPreview', 'mod');
		return problems.length === 0 || problems.join('; ');
	});

	await check('hover preview: edited in place, in step with the note\'s pane, saved on Escape or a click elsewhere', async () => {
		const problems: string[] = [];
		const target = await vault.create('Hover edit target.md', '# First\n\nAlpha text.\n\n# Second\n\nBeta text.\n');
		const note = await vault.create('Hover edit smoke.md', 'See [[Hover edit target#Second]] here.\n\nEnd\n');
		const home = workspace.getLeaf(false);
		await home.openFile(note);
		const beside = workspace.createLeafBySplit(home);
		await beside.openFile(target, { active: false });
		workspace.setActiveLeaf(home, { focus: true });
		const view = home.view as MarkdownView;
		view.editor.setCursor({ line: 2, ch: 0 });
		await sleep(80);
		const pop = () => document.querySelector<HTMLElement>('.hover-popover');
		const editor = () => pop()?.querySelector<HTMLElement>('.workspace-leaf .cm-content') ?? null;
		const hover = async () => {
			const link = view.contentEl.querySelector<HTMLElement>('.cm-lp-wikilink');
			link?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, ctrlKey: true }));
			return until(() => !!pop()?.textContent?.includes('Beta'), 2000);
		};
		if (!(await hover())) problems.push('no popup');
		else {
			pop()!.querySelector<HTMLElement>('.hover-popover-edit')?.click();
			if (!(await until(() => !!editor(), 2000))) problems.push('Edit did not put the note in the popup');
			else {
				// The editor shows while the note is still opening; its pane is made active once it has opened.
				await until(() => !!workspace.activeLeaf && workspace.floatingLeaves.has(workspace.activeLeaf), 2000);
				const floating = workspace.activeLeaf;
				if (!floating || !workspace.floatingLeaves.has(floating)) problems.push('the popup\'s pane is not the active one');
				const cm = (floating!.view as MarkdownView).editor.cm;
				if (!cm.state.doc.toString().includes('Alpha')) problems.push('the popup does not hold the whole note');
				cm.dispatch({ changes: { from: cm.state.doc.length, insert: 'Gamma added.\n' }, userEvent: 'input' });
				await sleep(30);
				if (!(beside.view as MarkdownView).editor.getValue().includes('Gamma added.')) problems.push('the note\'s pane did not follow the edit');
				pop()!.dispatchEvent(new MouseEvent('mouseleave', { relatedTarget: document.body }));
				document.body.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
				await sleep(450);
				if (!pop()) problems.push('leaving it with the mouse closed it while editing');
				// Typing in the note's pane shows in the popup.
				const other = (beside.view as MarkdownView).editor.cm;
				other.dispatch({ changes: { from: 0, insert: 'Top. ' }, userEvent: 'input' });
				await sleep(30);
				if (!cm.state.doc.toString().startsWith('Top. ')) problems.push('the popup did not follow the note\'s pane');
				editor()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
				if (!(await until(() => !pop(), 1000))) problems.push('Escape left it');
				await until(async () => (await vault.read(target)).includes('Gamma added.'), 2000);
				if (!(await vault.read(target)).includes('Gamma added.')) problems.push('not saved');
				await sleep(80);
				if (workspace.floatingLeaves.size) problems.push('its pane stayed');
				if (workspace.activeLeaf !== home) problems.push('the pane used before is not active again');
				if (document.querySelector('.workspace-leaf.is-floating')) problems.push('its pane is still in the page');
				if (JSON.stringify(workspace.getLayout()).includes('is-floating')) problems.push('saved in the layout');
			}
		}
		// A click in the text edits it too; a click elsewhere saves and closes.
		if (!(await hover())) problems.push('no popup the second time');
		else {
			pop()!.querySelector<HTMLElement>('.markdown-preview-view p')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
			if (!(await until(() => !!editor(), 2000))) problems.push('a click in the text did not edit it');
			else {
				const cm = (workspace.activeLeaf!.view as MarkdownView).editor.cm;
				cm.dispatch({ changes: { from: cm.state.doc.length, insert: 'Delta.\n' }, userEvent: 'input' });
				document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
				if (!(await until(() => !pop(), 1000))) problems.push('a click elsewhere left it');
				if (!(await until(async () => (await vault.read(target)).includes('Delta.'), 2000))) problems.push('not saved after a click elsewhere');
			}
		}
		await sleep(80);
		beside.detach();
		await sleep(80);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(note);
		await vault.delete(target);
		return problems.length === 0 || problems.join('; ');
	});

	await check('templates: from the / menu (title, date, cursor, properties), saved from a selection, a new note from one, the New note dialog\'s Template menu', async () => {
		const problems: string[] = [];
		const template = await vault.create('Templates/Brief smoke.md', '---\ntype: brief\n---\n# {{title}}\n\nDate: {{date:YYYY}}\n\n## Facts\n\n{{cursor}}\n');
		const note = await vault.create('Tmpl smoke.md', 'Intro\n\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		cm.focus();
		view.editor.setCursor({ line: 2, ch: 0 });
		const at = cm.state.selection.main.head;
		cm.dispatch({ changes: { from: at, insert: '/Brief sm' }, selection: { anchor: at + 9 }, userEvent: 'input.type' });
		const item = () => [...document.querySelectorAll<HTMLElement>('.suggestion-container .suggestion-item')].find((e) => e.textContent?.includes('Brief smoke'));
		if (!(await until(() => !!item(), 2000))) problems.push('template not in the / menu');
		else {
			item()!.click();
			await until(() => cm.state.doc.toString().includes('## Facts'), 2000);
			const text = cm.state.doc.toString();
			const year = String(new Date().getFullYear());
			if (!text.startsWith('---\ntype: brief\n---\n')) problems.push(`properties: ${JSON.stringify(text.slice(0, 30))}`);
			if (!text.includes('# Tmpl smoke') || !text.includes(`Date: ${year}`) || text.includes('{{')) problems.push(`filled: ${JSON.stringify(text)}`);
			const line = cm.state.doc.lineAt(cm.state.selection.main.head);
			if (line.number !== cm.state.doc.lines && cm.state.doc.line(line.number - 2).text !== '## Facts') problems.push(`cursor on ${JSON.stringify(line.text)} (line ${line.number})`);
		}
		// Save a selection as a template.
		view.editor.setValue('Reusable bit');
		view.editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 12 });
		app.commands.executeCommandById('templates:save');
		await sleep(80);
		const nameInput = document.querySelector<HTMLInputElement>('.modal input[type="text"], .modal input:not([type])');
		if (!nameInput) problems.push('no name dialog');
		else {
			nameInput.value = 'Saved smoke';
			nameInput.dispatchEvent(new Event('input', { bubbles: true }));
			nameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			if (!(await until(() => !!vault.getFileByPath('Templates/Saved smoke.md'), 2000))) problems.push('template not saved');
			else if ((await vault.read(vault.getFileByPath('Templates/Saved smoke.md')!)) !== 'Reusable bit') problems.push('saved text');
		}
		// A new note from a template.
		app.commands.executeCommandById('templates:new-note');
		await sleep(80);
		const picker = document.querySelector<HTMLInputElement>('.prompt-input');
		if (!picker) problems.push('no template picker');
		else {
			picker.value = 'Brief smoke';
			picker.dispatchEvent(new Event('input', { bubbles: true }));
			await sleep(80);
			picker.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			await sleep(120);
			const name = document.querySelector<HTMLInputElement>('.modal input[type="text"], .modal input:not([type])');
			if (!name) problems.push('no name for the new note');
			else {
				name.value = 'From template smoke';
				name.dispatchEvent(new Event('input', { bubbles: true }));
				name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
				const made = await until(() => workspace.getActiveFile()?.basename === 'From template smoke', 3000);
				const f = workspace.getActiveFile();
				const text = made && f ? await vault.read(f) : '';
				if (!text.includes('# From template smoke') || !text.startsWith('---\ntype: brief')) problems.push(`new note: ${JSON.stringify(text)}`);
				if (f && made) await vault.delete(f);
			}
		}
		document.querySelectorAll('.modal-container').forEach((m) => m.remove());
		// The New note dialog itself: a Template menu (None, then each template); choosing one starts the note from it.
		app.commands.executeCommandById('app:new-note');
		await sleep(120);
		const menu = [...document.querySelectorAll<HTMLElement>('.modal .setting-item')].find((r) => r.querySelector('.setting-item-name')?.textContent === 'Template')?.querySelector('select');
		if (!menu) problems.push('the New note dialog has no Template menu');
		else {
			if (menu.value !== '' || menu.options[0]?.textContent !== 'None') problems.push(`Template menu starts on ${JSON.stringify(menu.value)}`);
			menu.value = 'Templates/Brief smoke.md';
			menu.dispatchEvent(new Event('change', { bubbles: true }));
			const name = document.querySelector<HTMLInputElement>('.modal input[type="text"], .modal input:not([type])')!;
			name.value = 'Dialog template smoke';
			name.dispatchEvent(new Event('input', { bubbles: true }));
			name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
			const made = await until(() => workspace.getActiveFile()?.basename === 'Dialog template smoke', 3000);
			const f = workspace.getActiveFile();
			const text = made && f ? await vault.read(f) : '';
			if (!text.startsWith('---\ntype: brief') || !text.includes('# Dialog template smoke') || text.includes('{{')) problems.push(`from the dialog: ${JSON.stringify(text)}`);
			if (f && made) await vault.delete(f);
		}
		document.querySelectorAll('.modal-container').forEach((m) => m.remove());
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(note);
		await vault.delete(template);
		const saved = vault.getFileByPath('Templates/Saved smoke.md');
		if (saved) await vault.delete(saved);
		return problems.length === 0 || problems.join('; ');
	});
}
