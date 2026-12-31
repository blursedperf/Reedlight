/** Smoke checks: tiling, from the keyboard only. */
import { type App, MarkdownView, paneRects, Platform, type WorkspaceLeaf, type WorkspaceSplit, WorkspaceTabs } from '@ragstone/api';
import { type CheckFn, press, sleep, until } from './harness';

/** Tiling, from the keyboard only (Phase 5). */
export async function tilingChecks(app: App, check: CheckFn): Promise<void> {
	const { workspace, vault } = app;
	const panes = () => workspace.rootTabs().length;
	const essay = vault.getFileByPath('AGLC4 example essay.md') ?? vault.getMarkdownFiles()[0]!;
	const single = async () => { workspace.mergeAllPanes(); for (const t of workspace.rootTabs()) for (const l of [...t.children].slice(1)) l.detach(); await sleep(80); };
	await single();
	await workspace.getLeaf(false).openFile(essay);
	await sleep(150);
	const focusEditor = () => workspace.getActiveViewOfType(MarkdownView)?.editor.cm.focus();

	await check('tiling: Mod+\\ splits right, Mod+Shift+\\ splits down; arrows move between panes', async () => {
		focusEditor();
		press('\\', { mod: true });
		await sleep(150);
		const two = panes() === 2;
		press('\\', { mod: true, shift: true });
		await sleep(150);
		const three = panes() === 3;
		const bottomRight = workspace.activeLeaf!;
		press('ArrowUp', { mod: true, alt: true });
		const up = workspace.activeLeaf !== bottomRight;
		press('ArrowLeft', { mod: true, alt: true });
		const left = workspace.activeLeaf;
		press('ArrowRight', { mod: true, alt: true });
		const right = workspace.activeLeaf !== left;
		return (two && three && up && right) || `two=${two} three=${three} up=${up} right=${right} panes=${panes()}`;
	});

	await check('tiling: resize, equalise and zoom from the keyboard; sizes are saved', async () => {
		const leaf = workspace.activeLeaf!;
		const share = () => { const { tree, idOf } = workspace.layoutTree(); const id = idOf(leaf.parent)!; return paneRects(tree).get(id)!.w; };
		const before = share();
		press(Platform.isMacOS ? 'ArrowRight' : ']', Platform.isMacOS ? { mod: true, ctrl: true } : { mod: true, alt: true });
		const wider = share() > before + 0.01;
		const saved = JSON.stringify(workspace.getLayout()).includes(String(leaf.parent!.parent!.children[0]!.weight).slice(0, 4));
		press('=', { mod: true, shift: true });
		const equal = workspace.rootSplit.children.every((c) => c.weight === 1);
		press('Enter', { mod: true, shift: true });
		await sleep(50);
		const hidden = workspace.rootTabs().filter((t) => t.containerEl.offsetParent === null).length;
		const zoomed = workspace.zoomed && hidden === panes() - 1;
		press('Enter', { mod: true, shift: true });
		await sleep(50);
		const back = !workspace.zoomed && workspace.rootTabs().every((t) => t.containerEl.offsetParent !== null);
		return (wider && saved && equal && zoomed && back) || `wider=${wider} saved=${saved} equal=${equal} zoomed=${zoomed} back=${back}`;
	});

	await check('tiling: the arrows go from one pane\'s tabs to the next pane\'s, along the top, down the side, looseleaf and mixed', async () => {
		const problems: string[] = [];
		await single();
		const at: Record<string, WorkspaceLeaf> = {};
		const names = ['a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'c1', 'c2', 'c3'];
		for (const n of names) await vault.create(`Arrow ${n}.md`, n).catch(() => undefined);
		const show = (l: WorkspaceLeaf, n: string) => { at[n] = l; return l.openFile(vault.getFileByPath(`Arrow ${n}.md`)!); };
		// a on the left; b above c on the right. The second of each pane's three tabs is the one shown.
		await show(workspace.getLeaf(false), 'a1');
		await show(await workspace.duplicateLeaf(at.a1!, 'vertical'), 'b1');
		await show(await workspace.duplicateLeaf(at.b1!, 'horizontal'), 'c1');
		for (const p of 'abc') for (const i of [2, 3]) await show(workspace.createLeafInTabs(at[`${p}1`]!.parent!), `${p}${i}`);
		const pane = (p: string) => at[`${p}1`]!.parent!;
		const stop = (n: string) => {
			if (/\d$/.test(n)) return pane(n[0]!).stacked ? at[n]!.spine! : at[n]!.tabHeaderEl;
			const buttons = [...pane(n[0]!).headerEl.querySelectorAll<HTMLElement>(':scope > .clickable-icon[tabindex]')].filter((el) => el.getClientRects().length);
			return n.endsWith('new') ? buttons[0]! : buttons.at(-1)!;
		};
		const where = () => {
			const el = document.activeElement;
			return [...names, 'anew', 'bnew', 'cnew'].find((n) => stop(n) === el) ?? (el?.closest('.jetty-handle') ? 'jetty' : `${el?.className} "${el?.getAttribute('aria-label') ?? ''}"`);
		};
		/** Start on a stop, then each arrow and where it should go (⌥⌘ as `*`). */
		const walk = async (label: string, start: string, ...steps: string[]) => {
			for (const p of 'abc') pane(p).selectTab(at[`${p}2`]!);
			workspace.setActiveLeaf(at[`${start[0]}2`]!, { focus: false });
			stop(start).focus({ preventScroll: true });
			let was = start;
			for (const s of steps) {
				const [, all, k, to] = /^(\*?)([←→↑↓])(.*)$/.exec(s)!;
				press({ '←': 'ArrowLeft', '→': 'ArrowRight', '↑': 'ArrowUp', '↓': 'ArrowDown' }[k!]!, all ? { mod: true, alt: true } : {});
				await sleep(20);
				if (where() !== to) { problems.push(`${label}: ${all}${k} from ${was} went to ${where()}, not ${to}`); return; }
				if (/^[abc]\d$/.test(to!)) {
					if (workspace.activeLeaf?.parent !== pane(to![0]!)) problems.push(`${label}: ${to}'s pane is not the active one`);
					// A looseleaf page opens as the keyboard reaches its spine (where the window has the focus, as on an iPhone).
					for (const p of 'abc') if (!pane(p).stacked && pane(p).activeLeaf !== at[`${p}2`]) problems.push(`${label}: passing over ${to} opened it`);
				}
				was = to!;
			}
		};
		const everywhere = async (label: string) => {
			// ⌥⌘ and an arrow: from tabs to tabs, back to the pane come from, however the tabs run.
			await walk(label, 'b2', '*↓c2', '*↑b2', '*←a2', '*→b2');
			await walk(label, 'c2', '*←a2', '*→c2');
			if (pane('b').stacked) await walk(label, 'bnew', '↑jetty');
		};
		await sleep(300);
		await walk('top', 'b1', '←a3');
		await walk('top', 'c1', '←a3');
		await walk('top', 'aend', '→c1');
		await walk('top', 'c3', '↑b2', '↑jetty');
		await everywhere('top');
		await app.setConfig('verticalTabs', true);
		await sleep(300);
		await walk('side', 'b3', '←a2');
		await walk('side', 'c1', '↑b3');
		await walk('side', 'bend', '↓c1');
		await walk('side', 'b1', '↑jetty');
		await everywhere('side');
		await app.setConfig('verticalTabs', false);
		// The shortcut, for the pane in use: on, off, on.
		const looseleaf = () => press('l', Platform.isLinux ? { mod: true, shift: true } : { mod: true, alt: true });
		workspace.setActiveLeaf(at.a2!, { focus: true });
		looseleaf();
		if (!pane('a').stacked || pane('b').stacked) problems.push('the shortcut did not turn on looseleaf tabs in its pane alone');
		looseleaf();
		if (pane('a').stacked) problems.push('the shortcut did not turn looseleaf tabs off');
		for (const p of 'abc') pane(p).setStacked(true);
		await sleep(300);
		await walk('looseleaf', 'b1', '←a3', '→b1', '←a3', '←a2');
		await walk('looseleaf', 'aend', '→b1');
		await walk('looseleaf', 'b3', '→bnew');
		await walk('looseleaf', 'cnew', '↑b2');
		await everywhere('looseleaf');
		await app.setConfig('verticalTabs', true);
		pane('a').setStacked(false);
		pane('c').setStacked(false);
		await sleep(300);
		await walk('mixed', 'b1', '←a2');
		await walk('mixed', 'c1', '↑b2');
		await walk('mixed', 'c3', '←a2');
		await everywhere('mixed');
		await app.setConfig('verticalTabs', false);
		pane('b').setStacked(false);
		await single();
		await workspace.getLeaf(false).openFile(essay);
		for (const n of names) { const f = vault.getFileByPath(`Arrow ${n}.md`); if (f) await vault.trash(f, true); }
		await sleep(80);
		focusEditor();
		return problems.length === 0 || problems.join('; ');
	});

	await check('tiling: five looseleaf tabs in half a window each show whole between the spines, in one place from either side', async () => {
		const problems: string[] = [];
		await single();
		const first = workspace.getLeaf(false);
		await first.openFile(essay);
		const other = await workspace.duplicateLeaf(first, 'vertical');
		const tabs = first.parent!;
		for (let i = 0; i < 4; i++) await workspace.createLeafInTabs(tabs).openFile(essay);
		tabs.setStacked(true);
		const pages = [...tabs.children], box = tabs.contentEl;
		/** Until the pages have stopped sliding. */
		const still = async () => { for (let was = -1, same = 0; same < 4;) { await sleep(50); same = box.scrollLeft === was ? same + 1 : 0; was = box.scrollLeft; } };
		// Half a pixel over, as half of a 1512px window is.
		tabs.containerEl.style.flex = `0 0 ${Math.floor(tabs.containerEl.getBoundingClientRect().width) - 0.5}px`;
		await still();
		const stops: number[][] = [[], []];
		for (const back of [0, 1]) for (const i of back ? [4, 3, 2, 1, 0] : [0, 1, 2, 3, 4]) {
			tabs.revealStacked(pages[i]!, false);
			await sleep(30);
			stops[back]![i] = box.scrollLeft;
			const lefts = pages.map((l) => l.containerEl.getBoundingClientRect().left), end = box.getBoundingClientRect().right;
			const page = pages[i]!.containerEl.getBoundingClientRect(), way = back ? 'going left' : 'going right';
			if (page.right > (lefts[i + 1] ?? end) + 3) problems.push(`page ${i + 1}, ${way}: ${Math.round(page.right - (lefts[i + 1] ?? end))}px of it covered`);
			const spine = pages[0]!.spine!.offsetWidth;
			// The spines folded at the right stay exactly where they are until their page is the one come to.
			lefts.forEach((x, k) => { const off = end - (5 - k) * spine - x; if (k > i && Math.abs(off) > 0.1) problems.push(`page ${i + 1}, ${way}: spine ${k + 1} nudged ${off.toFixed(1)}px`); });
			lefts.forEach((x, k) => { if (k !== i && (lefts[k + 1] ?? end) - x < spine - 3) problems.push(`page ${i + 1}, ${way}: spine ${k + 1} covered`); });
		}
		stops[0]!.forEach((x, i) => { if (Math.abs(x - stops[1]![i]!) > 2) problems.push(`page ${i + 1} stops at ${x} going right, ${stops[1]![i]} going left`); });
		// A wide table in the second page must not hold it open: it slid over the first, and out of the window.
		const wide = await vault.create('Wide table.md', `| ${'Unbreakablecolumnname | '.repeat(9)}\n| ${'--- | '.repeat(9)}\n| ${'cell | '.repeat(9)}\n`);
		await pages[1]!.openFile(wide);
		await still();
		// In a small window: the last page ends flush with the pane, however little room there is; whole while it can be.
		for (const width of [449.5, 399.5, 329.5]) {
			tabs.containerEl.style.flex = `0 0 ${width}px`;
			await still();
			for (const i of [3, 4]) { tabs.revealStacked(pages[i]!); await still(); }
			const last = pages[4]!.containerEl.getBoundingClientRect(), pane = box.getBoundingClientRect();
			if (Math.abs(last.right - pane.right) > 1) problems.push(`in ${width}px the last page ends ${Math.round(last.right - pane.right)}px past the pane`);
			const left = pages[1]!.containerEl.getBoundingClientRect().left - pane.left, spine = pages[0]!.spine!.offsetWidth;
			if (Math.abs(left - spine) > 1) problems.push(`in ${width}px the second page, with a wide table, is at ${Math.round(left)}px, not ${spine}`);
			if (width > 368 && last.left - pages[3]!.spine!.getBoundingClientRect().right < -1) problems.push(`in ${width}px the last page covers the spine before it`);
		}
		tabs.containerEl.style.flex = '';
		await pages[1]!.openFile(essay);
		await vault.trash(wide, true);
		// Turning round before a slide has got going, with room to spare: back to the page, not on to the next.
		for (const l of pages.slice(3)) l.detach();
		await sleep(80);
		tabs.revealStacked(pages[0]!);
		await still();
		tabs.revealStacked(pages[1]!);
		tabs.revealStacked(pages[0]!);
		await still();
		const over = pages[0]!.containerEl.getBoundingClientRect().right - pages[1]!.containerEl.getBoundingClientRect().left;
		if (over > 3) problems.push(`turning round at once: ${Math.round(over)}px of page 1 covered`);
		tabs.setStacked(false);
		if (other.parent !== tabs) other.detach();
		await sleep(80);
		await single();
		focusEditor();
		return problems.length === 0 || problems.join('; ');
	});

	await check('tiling: a tab moved to a new pane takes the highlight with it, at once', async () => {
		await single();
		const second = vault.getMarkdownFiles().find((f) => f !== essay)!;
		await workspace.getLeaf('tab').openFile(second);
		await sleep(120);
		const moved = workspace.activeLeaf!;
		const from = moved.parent!;
		workspace.moveLeafToPane(moved, 'right');
		await sleep(80);
		const problems: string[] = [];
		const activePanes = [...document.querySelectorAll('.workspace-tabs.mod-active')];
		const activeTabs = [...document.querySelectorAll('.workspace-leaf.mod-active')];
		if (moved.parent === from) problems.push('not moved');
		if (!moved.parent?.containerEl.hasClass('mod-active')) problems.push('its new pane is not highlighted');
		if (from.containerEl.hasClass('mod-active')) problems.push('its old pane is still highlighted');
		if (activePanes.length !== 1 || activeTabs.length !== 1) problems.push(`${activePanes.length} panes and ${activeTabs.length} tabs highlighted`);
		await single();
		await workspace.getLeaf(false).openFile(essay);
		await sleep(80);
		return problems.length === 0 || problems.join('; ');
	});

	await check('tiling: move a tab to the next pane; close it; Mod+Shift+T reopens it', async () => {
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(vault.getFileByPath('Welcome.md')!);
		workspace.setActiveLeaf(leaf, { focus: true });
		const from = leaf.parent;
		press('ArrowLeft', { mod: true, alt: true, shift: true });
		await sleep(50);
		const moved = leaf.parent !== from && workspace.activeLeaf === leaf;
		const before = panes();
		press('w', { mod: true });
		await sleep(150);
		const closed = !workspace.getLeavesOfType('markdown').some((l) => l === leaf);
		press('t', { mod: true, shift: true });
		await sleep(200);
		const reopened = workspace.getActiveFile()?.path === 'Welcome.md';
		return (moved && closed && reopened && panes() <= before) || `moved=${moved} closed=${closed} reopened=${reopened}`;
	});

	await check('tiling: the same note in two panes stays in sync, each with its own cursor', async () => {
		await single();
		const note = await vault.create('Sync test.md', 'Hello world\n');
		const a = workspace.getLeaf(false);
		await a.openFile(note);
		const b = await workspace.duplicateLeaf(a, 'vertical');
		await sleep(150);
		const ca = (a.view as MarkdownView).editor.cm;
		const cb = (b.view as MarkdownView).editor.cm;
		cb.dispatch({ selection: { anchor: 0 } });
		ca.dispatch({ changes: { from: 5, insert: ',' }, selection: { anchor: 6 }, userEvent: 'input' });
		const same = ca.state.doc.toString() === cb.state.doc.toString() && cb.state.doc.toString() === 'Hello, world\n';
		const own = cb.state.selection.main.head === 0 && ca.state.selection.main.head === 6;
		b.detach();
		await sleep(50);
		return (same && own) || `a=${JSON.stringify(ca.state.doc.toString())} b=${JSON.stringify(cb.state.doc.toString())} own=${own}`;
	});

	await check('tiling: drag tabs along the bar, onto a pane\'s edge or middle, and to the window\'s edges', async () => {
		await single();
		const names = ['Welcome.md', 'Renamed note.md', 'Folder/Inside.md'];
		const leaves: WorkspaceLeaf[] = [];
		for (const n of names) { const l = workspace.getLeaf('tab'); await l.openFile(vault.getFileByPath(n) ?? vault.getMarkdownFiles()[0]!); leaves.push(l); }
		await sleep(150);
		const textBefore = leaves.map((l) => (l.view as MarkdownView).editor?.getValue?.() ?? '');
		const drag = async (leaf: WorkspaceLeaf, x: number, y: number) => {
			const dt = new DataTransfer();
			leaf.tabHeaderEl.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
			const target = document.elementFromPoint(x, y) ?? workspace.containerEl;
			target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
			const overlay = !!document.querySelector('.workspace-drop-overlay:not(.is-hidden), .is-making-room') && !!document.querySelector('.workspace-tab-ghost:not(.is-hidden)');
			target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
			leaf.tabHeaderEl.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
			await sleep(80);
			return overlay;
		};
		const titlesOf = (t: WorkspaceLeaf['parent']) => t!.children.map((l) => l.getDisplayText());
		// 1. Along the bar: the last tab to before the first of these three.
		const tabs = leaves[0]!.parent!;
		const first = leaves[0]!.tabHeaderEl.getBoundingClientRect();
		const shown1 = await drag(leaves[2]!, first.left + 3, first.top + first.height / 2);
		const order = titlesOf(tabs);
		const reordered = leaves[2]!.parent === tabs && order.indexOf(leaves[2]!.getDisplayText()) < order.indexOf(leaves[0]!.getDisplayText());
		// The whole height of the bar and both its ends move the tab, and so does straying a little below it: none tiles.
		const strays: string[] = [];
		{
			const bar = tabs.headerEl.getBoundingClientRect();
			const past = Math.min(bar.right - 60, tabs.children.at(-1)!.tabHeaderEl.getBoundingClientRect().right + 40);
			for (const [what, x, y, at] of [
				['the top of the bar', past, bar.top + 1, 'end'], ['the left end', bar.left + 2, bar.top + 12, 'start'],
				['the right end', bar.right - 2, bar.top + 12, 'end'], ['just below the bar', bar.left + 2, bar.bottom + bar.height - 4, 'start'],
			] as const) {
				await drag(leaves[2]!, x, y);
				const i = tabs.children.indexOf(leaves[2]!);
				if (workspace.rootTabs().length !== 1 || i !== (at === 'start' ? 0 : tabs.children.length - 1)) strays.push(`${what}: ${workspace.rootTabs().length} panes, tab at ${i}`);
			}
		}
		// 2. Onto the right edge of the pane: a split.
		const r = tabs.contentEl.getBoundingClientRect();
		const panesBefore = workspace.rootTabs().length;
		const shown2 = await drag(leaves[1]!, r.right - 40, r.top + r.height / 2);
		const newPane = leaves[1]!.parent!;
		const nb = newPane.containerEl.getBoundingClientRect();
		const split = workspace.rootTabs().length === panesBefore + 1 && newPane !== tabs && nb.left >= r.left + r.width / 2 - 2;
		// 3. Into the middle of the other pane: moves there.
		const other = leaves[1]!.parent!.contentEl.getBoundingClientRect();
		await drag(leaves[0]!, other.left + other.width / 2, other.top + other.height / 2);
		const moved = leaves[0]!.parent === leaves[1]!.parent;
		// 4. The window's left edge: a new pane down the whole left side.
		const root = workspace.rootSplit.containerEl.getBoundingClientRect();
		const shown4 = await drag(leaves[0]!, root.left + 8, root.top + root.height / 2);
		const leftmost = workspace.rootSplit.children[0] === leaves[0]!.parent;
		// 5. The window's bottom edge: the main area becomes a column, the new pane across the bottom.
		await drag(leaves[2]!, root.left + root.width / 2, root.bottom - 8);
		const bottom = workspace.rootSplit.direction === 'horizontal' && workspace.rootSplit.children[workspace.rootSplit.children.length - 1] === leaves[2]!.parent;
		const saved = (workspace.getLayout().main as { direction?: string }).direction === 'horizontal';
		// 6. Across the top of the window: below the tab bar, past where a drag along it may stray.
		const top = workspace.rootTabs()[0]!.headerEl.getBoundingClientRect();
		await drag(leaves[1]!, top.left + top.width / 2, top.bottom + top.height + 10);
		const across = workspace.rootSplit.direction === 'horizontal' && workspace.rootSplit.children[0] === leaves[1]!.parent;
		const textAfter = leaves.map((l) => (l.view as MarkdownView).editor?.getValue?.() ?? '');
		const untouched = textBefore.every((t, i) => t === textAfter[i]);
		workspace.rootSplit.setDirection('vertical');
		await single();
		const ok = shown1 && reordered && shown2 && split && moved && shown4 && leftmost && bottom && saved && untouched && across && !strays.length;
		return ok || `marker=${shown1} reordered=${reordered} overlay=${shown2} split=${split} moved=${moved} edgeOverlay=${shown4} leftmost=${leftmost} bottom=${bottom} saved=${saved} untouched=${untouched} top=${across} strays=${strays.join('; ')}`;
	});

	/** Take up `tab` and watch each frame: the tab or its copy must be there, whole, with its name in the same place. */
	const takeUp = async (tab: HTMLElement, name: string, dataTransfer: DataTransfer): Promise<string | null> => {
		const r = tab.getBoundingClientRect(), title = () => tab.querySelector(name)!.getBoundingClientRect().left;
		const at = { bubbles: true, cancelable: true, dataTransfer, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
		const was = title();
		let bad: string | null = null;
		const look = () => {
			const ghost = document.querySelector<HTMLElement>('.workspace-tab-ghost:not(.is-hidden)');
			const seen = Math.max(parseFloat(getComputedStyle(tab).opacity), ghost ? parseFloat(getComputedStyle(ghost).opacity) : 0);
			const moved = Math.abs((ghost?.querySelector(name)?.getBoundingClientRect().left ?? title()) - was);
			if (seen < 0.99) bad ??= `a tab taken up faded to ${seen.toFixed(2)}`;
			if (moved > 1) bad ??= `a tab taken up moved its name ${moved.toFixed(1)}px`;
		};
		tab.dispatchEvent(new DragEvent('dragstart', at));
		for (let i = 0; i < 4; i++) { await sleep(16); look(); }
		tab.dispatchEvent(new DragEvent('dragover', at));
		look();
		if (!document.querySelector('.workspace-tab-ghost.mod-in-bar:not(.is-hidden)')) bad ??= 'a tab taken up has no copy';
		for (let i = 0; i < 10; i++) { await sleep(16); look(); }
		tab.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
		await sleep(400);
		return bad;
	};

	await check('tiling: a dragged tab slides along the bar, the others make room in its own bar and another, and nothing is left behind', async () => {
		const problems: string[] = [];
		await single();
		await workspace.getLeaf(false).openFile(essay);
		const tabs = workspace.rootTabs()[0]!;
		for (let i = 0; i < 3; i++) workspace.setActiveLeaf(workspace.createLeafInTabs(tabs), { focus: false });
		await sleep(400);
		const [a, b, c, d] = tabs.children as [WorkspaceLeaf, WorkspaceLeaf, WorkspaceLeaf, WorkspaceLeaf];
		const dt = new DataTransfer();
		const fire = (type: string, x: number, y: number, on?: Element) => (on ?? document.elementFromPoint(x, y) ?? workspace.containerEl).dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
		const boxOf = (l: WorkspaceLeaf) => l.tabHeaderEl.getBoundingClientRect();
		const middle = (l: WorkspaceLeaf) => { const r = boxOf(l); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
		const clean = (when: string) => {
			const left = document.querySelectorAll('.workspace-tab-ghost, .workspace-tab-gap, .is-making-room, .workspace-tab-header.is-dragging, .workspace-tab-header.is-in-hand').length;
			const moved = workspace.rootTabs().flatMap((t) => t.children).filter((l) => l.tabHeaderEl.style.transform).length;
			if (left || moved) problems.push(`${when}: ${left} parts of the drag and ${moved} moved tabs left behind`);
		};
		workspace.setActiveLeaf(a, { focus: false });
		await sleep(400);
		const blink = await takeUp(a.tabHeaderEl, '.workspace-tab-header-inner-title', dt);
		if (blink) problems.push(blink);
		const starts = tabs.children.map((l) => boxOf(l).left);
		const from = middle(a), to = middle(c);
		fire('dragstart', from.x, from.y, a.tabHeaderEl);
		await sleep(50);
		// Resting where the tabs have moved must not change the answer.
		for (let i = 0; i < 3; i++) { fire('dragover', to.x + 4, to.y); await sleep(200); }
		if (Math.abs(boxOf(b).left - starts[0]!) > 1.5 || Math.abs(boxOf(c).left - starts[1]!) > 1.5 || Math.abs(boxOf(d).left - starts[3]!) > 1.5) problems.push(`the tabs did not make room: ${tabs.children.map((l) => Math.round(boxOf(l).left)).join(' ')}, from ${starts.map(Math.round).join(' ')}`);
		const ghost = document.querySelector<HTMLElement>('.workspace-tab-ghost')?.getBoundingClientRect();
		if (getComputedStyle(document.querySelector('.workspace-tab-ghost > .tab-frame')!, '::before').display === 'none') problems.push('the tab in the hand has no feet');
		if (!ghost || Math.abs(ghost.top - boxOf(b).top) > 1.5 || Math.abs(ghost.left + ghost.width / 2 - (to.x + 4)) > 3) problems.push(`the tab in the hand is not under the pointer in the bar: ${JSON.stringify(ghost)}`);
		// Given up: everything goes back.
		fire('dragend', 0, 0, a.tabHeaderEl);
		await sleep(400);
		clean('given up');
		if (tabs.children[0] !== a || Math.abs(boxOf(a).left - starts[0]!) > 1.5) problems.push('a drag given up moved the tab');
		// Dropped: the order changes.
		fire('dragstart', from.x, from.y, a.tabHeaderEl);
		fire('dragover', to.x + 4, to.y);
		await sleep(250);
		fire('drop', to.x + 4, to.y);
		fire('dragend', 0, 0, a.tabHeaderEl);
		await sleep(400);
		clean('dropped');
		if (tabs.children.indexOf(a) !== 2) problems.push(`dropped at ${tabs.children.indexOf(a)}, not 2`);
		// Into another pane's bar, before its only tab.
		workspace.moveLeafToPane(d, 'right');
		await sleep(400);
		const other = d.parent!;
		const at = boxOf(d);
		fire('dragstart', middle(b).x, middle(b).y, b.tabHeaderEl);
		fire('dragover', at.left + 4, at.top + 8);
		await sleep(300);
		if (boxOf(d).left < at.left + 40) problems.push(`no room in the other bar: ${Math.round(boxOf(d).left - at.left)}px`);
		fire('drop', at.left + 4, at.top + 8);
		fire('dragend', 0, 0, b.tabHeaderEl);
		await sleep(400);
		clean('dropped in the other bar');
		if (b.parent !== other || other.children[0] !== b) problems.push('not dropped first in the other bar');
		await single();
		return problems.length === 0 || problems.join('; ');
	});

	await check('jetty: it comes down from the top bar as a blind, and rolls back up', async () => {
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
		const problems: string[] = [];
		const ui = (app as unknown as { jettyUI: { open(o?: { plank?: string }): void; close(hide?: boolean): void } }).jettyUI;
		const el = document.querySelector<HTMLElement>('.jetty')!;
		const bar = document.querySelector('.jetty-handle')!.getBoundingClientRect().bottom;
		ui.close(true);
		await sleep(300);
		const slide = () => el.getAnimations().filter((x) => /transform|clip-path/.test((x as CSSTransition).transitionProperty ?? ''));
		/** Where it is, `ms` into the slide: how much is cut from its top, and what shows below the bar. */
		const at = (ms: number) => {
			for (const x of slide()) { x.pause(); x.currentTime = ms; }
			const r = el.getBoundingClientRect(), [top, , foot] = getComputedStyle(el).clipPath.replace(/^inset\(|\)$/g, '').split(' ');
			const cut = parseFloat(top!) / 100 * r.height;
			return { cut, shows: r.bottom - bar, seam: r.top + cut - bar, below: -parseFloat(foot ?? '0') };
		};
		const go = () => { for (const x of slide()) x.play(); };
		ui.open({ plank: 'core:outline' });
		if (slide().length !== 2) problems.push(`opening: ${slide().length} parts to the slide`);
		let now = at(60);
		if (Math.abs(now.seam) > 1.5 || now.cut < 5 || now.shows < 5) problems.push(`opening: not part-way, its top at the bar (${JSON.stringify(now)})`);
		go();
		await sleep(400);
		if (Math.abs(el.getBoundingClientRect().top - bar) > 1.5 || slide().length) problems.push('it did not come to rest at the bar');
		const full = el.offsetHeight;
		ui.close(true);
		// Read before touching the clock: it must set off from where it was, not from the end.
		const from = el.getBoundingClientRect().bottom - bar;
		if (slide().length !== 2 || from < full - 5) problems.push(`closing: it starts with ${Math.round(from)} of ${full}px showing`);
		now = at(80);
		if (Math.abs(now.seam) > 1.5 || now.shows < full / 2) problems.push(`closing: more than half gone after 80 ms, or its top off the bar (${JSON.stringify(now)})`);
		now = at(259);
		if (now.shows > 3 || now.below > 3) problems.push(`closing: a shadow is left under the bar (${JSON.stringify(now)})`);
		// Opened again part-way, it turns round where it is.
		at(130);
		const mid = el.getBoundingClientRect().bottom;
		ui.open({ plank: 'core:outline' });
		if (Math.abs(el.getBoundingClientRect().bottom - mid) > 3) problems.push('opened again part-way, it jumps');
		go();
		await sleep(400);
		if (el.hidden || el.inert || Math.abs(el.getBoundingClientRect().top - bar) > 1.5) problems.push('opened again part-way, it did not come back');
		ui.close(true);
		await sleep(500);
		if (!el.hidden || el.hasClass('is-closing') || el.hasClass('is-rolled')) problems.push('it did not go');
		return problems.length === 0 || problems.join('; ');
	});

	await check('tiling: a dragged plank tab slides along its row as a note tab does, feet and all, and nothing is left behind', async () => {
		const problems: string[] = [];
		const ui = (app as unknown as { jettyUI: { open(o?: { plank?: string }): void; close(hide?: boolean): void } }).jettyUI;
		// Along the top, as they are when Vertical plank tabs is off.
		await app.setConfig('jettyVerticalTabs', false);
		ui.open({ plank: 'core:outline' });
		await sleep(250);
		const tabs = () => [...document.querySelectorAll<HTMLElement>('.jetty-tabs > .jetty-tab')];
		const ids = () => tabs().map((t) => t.dataset.plank!);
		const before = ids();
		const dt = new DataTransfer();
		const drag = async (id: string, onto: string, drop: boolean) => {
			const from = tabs().find((t) => t.dataset.plank === id)!, to = tabs().find((t) => t.dataset.plank === onto)!;
			const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
			const at = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: b.left + b.width / 2 + (a.left < b.left ? 3 : -3), clientY: b.top + b.height / 2 };
			from.dispatchEvent(new DragEvent('dragstart', { ...at, clientX: a.left + a.width / 2 }));
			for (let i = 0; i < 2; i++) { to.dispatchEvent(new DragEvent('dragover', at)); await sleep(200); }
			const moved = Math.abs(to.getBoundingClientRect().left - b.left);
			if (Math.abs(moved - a.width) > 1.5) problems.push(`${onto} moved ${Math.round(moved)}px, not ${Math.round(a.width)}`);
			const ghost = document.querySelector<HTMLElement>('.workspace-tab-ghost.mod-in-bar'), frame = ghost?.querySelector<HTMLElement>('.tab-frame');
			if (!ghost || !frame) problems.push('no tab in the hand');
			else {
				if (Math.abs(ghost.getBoundingClientRect().bottom - b.bottom) > 1.5) problems.push('the tab in the hand does not stand on the row');
				if (getComputedStyle(frame, '::before').display === 'none' || getComputedStyle(frame, '::after').width === '0px') problems.push('the tab in the hand has no feet');
			}
			if (drop) to.dispatchEvent(new DragEvent('drop', at));
			from.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
			await sleep(700);
			const left = document.querySelectorAll('.workspace-tab-ghost, .workspace-tab-gap, .is-making-room, .jetty-tab.is-dragging, .jetty-tab.is-in-hand').length + tabs().filter((t) => t.style.transform).length;
			if (left) problems.push(`${left} parts of the drag left behind`);
		};
		const [one, , three] = before as [string, string, string];
		const blink = await takeUp(tabs().find((t) => t.hasClass('is-active'))!, '.jetty-tab-title', dt);
		if (blink) problems.push(blink);
		await drag(one, three, false);
		if (ids().join() !== before.join()) problems.push('a drag given up changed the order');
		await drag(one, three, true);
		if (ids().indexOf(one) !== 2) problems.push(`dropped at ${ids().indexOf(one)}, not 2`);
		await drag(one, ids()[0]!, true);
		if (ids().join() !== before.join()) problems.push(`not put back: ${ids().join(' ')}`);
		ui.close(true);
		await app.setConfig('jettyVerticalTabs', true);
		await sleep(200);
		return problems.length === 0 || problems.join('; ');
	});

	await check('vertical tabs: down the left of each pane, joined to the page, dragged and stepped through up and down', async () => {
		const problems: string[] = [];
		await single();
		await workspace.getLeaf(false).openFile(essay);
		const tabs = workspace.rootTabs()[0]!;
		for (let i = 0; i < 3; i++) workspace.setActiveLeaf(workspace.createLeafInTabs(tabs), { focus: false });
		await app.setConfig('verticalTabs', true);
		try {
			await sleep(400);
			const boxOf = (l: WorkspaceLeaf) => l.tabHeaderEl.getBoundingClientRect();
			const [a, b, c, d] = tabs.children as [WorkspaceLeaf, WorkspaceLeaf, WorkspaceLeaf, WorkspaceLeaf];
			const page = tabs.contentEl.getBoundingClientRect(), column = tabs.headerEl.getBoundingClientRect();
			if (Math.abs(column.right - page.left) > 1 || Math.abs(column.top - page.top) > 1 || Math.abs(column.height - page.height) > 1) problems.push('the tabs are not a column beside the page');
			if (tabs.children.some((l, i) => i > 0 && boxOf(l).top < boxOf(tabs.children[i - 1]!).bottom - 1)) problems.push('the tabs are not one below another');
			workspace.setActiveLeaf(b, { focus: false });
			await sleep(300);
			const frame = b.tabHeaderEl.querySelector<HTMLElement>('.tab-frame')!.getBoundingClientRect();
			if (Math.abs(frame.right - page.left) > 1 || Math.abs(frame.top - boxOf(b).top) > 1.5) problems.push(`the shown tab does not meet the page: ${Math.round(frame.right)} and ${Math.round(page.left)}`);
			// Dragged down the column, the others make room; places are worked out first, as they move at once with Reduce Motion.
			const dt = new DataTransfer();
			const fire = (type: string, x: number, y: number, on?: Element) => (on ?? document.elementFromPoint(x, y) ?? workspace.containerEl).dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
			const from = boxOf(a), to = boxOf(c), second = boxOf(b), x = from.left + 40, y = to.top + to.height / 2 + 4;
			fire('dragstart', x, from.top + from.height / 2, a.tabHeaderEl);
			for (let i = 0; i < 2; i++) { fire('dragover', x, y); await sleep(250); }
			if (Math.abs(boxOf(b).top - from.top) > 1.5 || Math.abs(boxOf(c).top - second.top) > 1.5) problems.push('the tabs did not make room');
			const ghost = document.querySelector<HTMLElement>('.workspace-tab-ghost.mod-in-column')?.getBoundingClientRect();
			if (!ghost || Math.abs(ghost.top + ghost.height / 2 - y) > 3 || Math.abs(ghost.right - page.left) > 1.5) problems.push(`the tab in the hand is not under the pointer in the column: ${JSON.stringify(ghost)}`);
			fire('drop', x, y);
			fire('dragend', 0, 0, a.tabHeaderEl);
			await sleep(400);
			if (tabs.children.indexOf(a) !== 2) problems.push(`dropped at ${tabs.children.indexOf(a)}, not 2`);
			const left = document.querySelectorAll('.workspace-tab-ghost, .workspace-tab-gap, .is-making-room').length + tabs.children.filter((l) => l.tabHeaderEl.style.transform).length;
			if (left) problems.push(`${left} parts of the drag left behind`);
			// Keys: down and up along them, with Alt moving one, and right into the page.
			const press = (key: string, altKey = false) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, altKey, bubbles: true, cancelable: true }));
			b.tabHeaderEl.focus();
			press('ArrowDown');
			if (document.activeElement !== c.tabHeaderEl) problems.push('down did not go to the next tab');
			press('ArrowUp');
			if (document.activeElement !== b.tabHeaderEl) problems.push('up did not go back');
			press('ArrowDown', true);
			await sleep(300);
			if (tabs.children.indexOf(b) !== 1) problems.push('Alt and down did not move the tab');
			workspace.setActiveLeaf(a, { focus: false });
			a.tabHeaderEl.focus();
			press('ArrowRight');
			await sleep(50);
			if (tabs.headerEl.contains(document.activeElement)) problems.push('right did not go into the page');
			// Beside the column, the window's left edge still takes a new pane.
			const middle = page.top + page.height / 2;
			fire('dragstart', x, boxOf(d).top + 8, d.tabHeaderEl);
			fire('dragover', page.left + 36, middle);
			fire('drop', page.left + 36, middle);
			fire('dragend', 0, 0, d.tabHeaderEl);
			await sleep(300);
			if (panes() !== 2 || workspace.rootTabs()[0] !== d.parent) problems.push(`dropped beside the column: ${panes()} panes`);
			// Three panes are narrow: icons alone, each still a tab to press.
			workspace.moveLeafToPane(b, 'right');
			await sleep(300);
			const narrow = workspace.rootTabs().filter((t) => t.containerEl.clientWidth < 480);
			for (const t of narrow) if (t.headerEl.offsetWidth > 60 || !boxOf(t.children[0]!).width) problems.push(`a narrow pane's column is ${t.headerEl.offsetWidth}px`);
			if (!narrow.length) problems.push('no pane was narrow');
			await single();
			// Looseleaf keeps its bar along the top.
			const one = workspace.rootTabs()[0]!;
			one.setStacked(true);
			await sleep(100);
			if (one.headerEl.getBoundingClientRect().height > 60) problems.push('looseleaf tabs have a column');
			one.setStacked(false);
		} finally { await app.setConfig('verticalTabs', false); }
		await sleep(100);
		const back = workspace.rootTabs()[0]!;
		if (back.headerEl.getBoundingClientRect().height > 60 || back.containerEl.hasClass('mod-side-tabs')) problems.push('the tabs did not go back along the top');
		await single();
		return problems.length === 0 || problems.join('; ');
	});

	await check('vertical plank tabs: down the left of the Jetty, stepped through and dragged up and down, icons alone at a side', async () => {
		const problems: string[] = [];
		const ui = (app as unknown as { jettyUI: { open(o?: { plank?: string }): void; close(hide?: boolean): void } }).jettyUI;
		const el = document.querySelector<HTMLElement>('.jetty')!, row = el.querySelector<HTMLElement>('.jetty-tabs')!;
		const tabs = () => [...row.querySelectorAll<HTMLElement>(':scope > .jetty-tab')];
		const ids = () => tabs().map((t) => t.dataset.plank!);
		const dock = app.config.jettyDock;
		await app.setConfig('jettyVerticalTabs', true);
		try {
			const before = ids();
			ui.open({ plank: before[0] });
			await sleep(400);
			const body = el.querySelector<HTMLElement>('.jetty-body')!.getBoundingClientRect(), column = row.getBoundingClientRect(), head = el.querySelector<HTMLElement>('.jetty-head')!.getBoundingClientRect();
			if (Math.abs(column.right - body.left) > 1 || Math.abs(column.top - head.bottom) > 1 || Math.abs(body.top - head.bottom) > 1 || body.height < 100) problems.push('the planks are not a column beside what they show');
			if (tabs().some((t, i, all) => i > 0 && t.getBoundingClientRect().top < all[i - 1]!.getBoundingClientRect().bottom - 1)) problems.push('the planks are not one below another');
			const room = el.querySelector<HTMLElement>('.jetty-body')!.offsetWidth;
			if (!el.hasClass('is-sidebar') && !el.hasClass('is-window-width') && room < 700) problems.push(`the column takes room from the plank (${room}px left)`);
			const widths = new Set(tabs().map((t) => t.offsetWidth));
			if (widths.size !== 1) problems.push(`the planks are not one width: ${[...widths].join(', ')}`);
			const press = (key: string, altKey = false) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, altKey, bubbles: true, cancelable: true }));
			// From the search field: ↓ to the first plank, which shows that it has the keyboard; → into the plank.
			const field = el.querySelector<HTMLInputElement>('.jetty-input')!;
			ui.open({ plank: before[2] });
			await sleep(100);
			field.focus();
			press('ArrowDown');
			await sleep(100);
			if (document.activeElement !== tabs()[0] || !tabs()[0]!.hasClass('is-active')) problems.push('down from the search field did not go to the first plank');
			if (tabs()[0]!.matches(':focus-visible') && getComputedStyle(tabs()[0]!, '::after').boxShadow === 'none') problems.push('the first plank does not show that it has the keyboard');
			press('ArrowUp');
			if (document.activeElement !== field) problems.push('up from the first plank did not go to the search field');
			press('ArrowRight');
			if (!document.activeElement?.closest('.jetty-plank')) problems.push('right from the search field did not go into the plank');
			tabs()[0]!.focus();
			press('ArrowDown');
			await sleep(100);
			const on = () => row.querySelector<HTMLElement>('.is-active')?.dataset.plank;
			if (on() !== before[1] || (document.activeElement as HTMLElement).dataset.plank !== before[1]) problems.push(`down showed ${on()}, not ${before[1]}`);
			press('ArrowUp');
			await sleep(100);
			press('ArrowUp');
			if (!document.activeElement?.matches('.jetty-input')) problems.push('up from the first plank did not go to the search field');
			tabs()[0]!.focus();
			press('ArrowRight');
			if (!el.querySelector('.jetty-plank')!.contains(document.activeElement)) problems.push('right did not go into the plank');
			const a = tabs()[0]!, b = tabs()[2]!, r = a.getBoundingClientRect(), to = b.getBoundingClientRect(), dt = new DataTransfer();
			const at = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: to.left + 30, clientY: to.top + to.height / 2 + 3 };
			a.dispatchEvent(new DragEvent('dragstart', { ...at, clientY: r.top + r.height / 2 }));
			for (let i = 0; i < 2; i++) { b.dispatchEvent(new DragEvent('dragover', at)); await sleep(200); }
			if (Math.abs(to.top - b.getBoundingClientRect().top - r.height) > 1.5) problems.push('the planks did not make room');
			b.dispatchEvent(new DragEvent('drop', at));
			a.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
			await sleep(700);
			if (ids().indexOf(before[0]!) !== 2) problems.push(`dropped at ${ids().indexOf(before[0]!)}, not 2`);
			tabs()[2]!.focus();
			press('ArrowUp', true);
			await sleep(150);
			press('ArrowUp', true);
			await sleep(150);
			if (ids().join() !== before.join()) problems.push(`Alt and up did not put it back: ${ids().join(' ')}`);
			await app.setConfig('jettyDock', 'left');
			ui.open({ plank: before[0] });
			await sleep(150);
			if (row.offsetWidth > 60 || row.offsetHeight < 200) problems.push(`docked at the left the column is ${row.offsetWidth} by ${row.offsetHeight}`);
		} finally {
			await app.setConfig('jettyDock', dock);
			await app.setConfig('jettyVerticalTabs', false);
			if (row.hasClass('is-column') || el.hasClass('has-side-tabs')) problems.push('the planks did not go along the top');
			await app.setConfig('jettyVerticalTabs', true);
			ui.close(true);
		}
		await sleep(400);
		return problems.length === 0 || problems.join('; ');
	});

	await check('tiling: presets and saved layouts', async () => {
		await workspace.getLeaf(false).openFile(essay);
		await sleep(80);
		app.commands.executeCommandById('app:layout-brief-source');
		await sleep(250);
		const two = panes() === 2;
		const files = workspace.rootTabs().map((t) => (t.activeLeaf?.view as MarkdownView | undefined)?.file?.basename);
		const saved = workspace.getMainLayout();
		await app.setConfig('savedLayouts', { Test: saved });
		app.commands.executeCommandById('app:layout-single');
		await sleep(150);
		const one = panes() === 1;
		await (app as unknown as { tiling: { applySaved(n: string): Promise<void> } }).tiling.applySaved('Test');
		await sleep(150);
		const restored = panes() === 2;
		await app.setConfig('savedLayouts', {});
		app.commands.executeCommandById('app:layout-single');
		await sleep(100);
		return (two && files[0] === essay.basename && !!files[1] && one && restored) || `two=${two} files=${files.join('|')} one=${one} restored=${restored}`;
	});

	await check('tab menus: a tab closes others or those to its right, pins, duplicates, moves; the tab bar splits and manages panes', async () => {
		const problems: string[] = [];
		await single();
		const files = vault.getMarkdownFiles().slice(0, 3);
		await workspace.getLeaf(false).openFile(files[0]!);
		for (const f of files.slice(1)) await workspace.getLeaf('tab').openFile(f);
		await sleep(100);
		const tabs = workspace.rootTabs()[0]!;
		const titles = () => [...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].map((i) => i.textContent ?? '');
		const click = async (title: string) => { [...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].find((i) => i.textContent === title)?.click(); await sleep(120); };
		const rightClick = (el: HTMLElement) => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 })); };
		const n = tabs.children.length;
		// The first tab: close those to its right, after duplicating it and pinning the copy (pinned tabs stay).
		rightClick(tabs.children[0]!.tabHeaderEl);
		for (const want of ['Close', 'Close the other tabs', 'Close tabs to the right', 'Pin', 'Duplicate tab', 'Split left', 'Move to the pane right']) if (!titles().includes(want)) problems.push(`tab menu lacks ${want}: ${titles().join('|')}`);
		await click('Duplicate tab');
		if (tabs.children.length !== n + 1) problems.push(`duplicate: ${tabs.children.length} tabs`);
		const copy = tabs.children[1]!;
		rightClick(copy.tabHeaderEl);
		await click('Pin');
		if (!copy.pinned) problems.push('not pinned');
		rightClick(tabs.children[0]!.tabHeaderEl);
		await click('Close tabs to the right');
		if (tabs.children.length !== 2 || !tabs.children.includes(copy)) problems.push(`close to the right left ${tabs.children.length} tabs (pinned kept: ${tabs.children.includes(copy)})`);
		copy.setPinned(false);
		// Move a tab into a new pane to the right.
		rightClick(copy.tabHeaderEl);
		await click('Move to the pane right');
		if (panes() !== 2) problems.push(`move: ${panes()} panes`);
		// The empty part of a tab bar: its own menu.
		const bar = workspace.rootTabs()[0]!.headerEl;
		const spacer = bar.querySelector<HTMLElement>('.workspace-tab-header-spacer') ?? bar;
		rightClick(spacer);
		for (const want of ['New tab', 'Split right', 'Looseleaf tabs', 'Close other panes', 'Close pane']) if (!titles().includes(want)) problems.push(`tab bar menu lacks ${want}: ${titles().join('|')}`);
		if (titles().includes('Pin')) problems.push('the tab bar showed a tab\'s menu');
		await click('Close other panes');
		if (panes() !== 1) problems.push(`close other panes from the bar: ${panes()}`);
		document.querySelectorAll('.menu').forEach((m) => m.remove());
		await single();
		await workspace.getLeaf(false).openFile(essay);
		return problems.length === 0 || problems.join('; ');
	});

	await check('too many tabs to fit: the wheel scrolls the strip, the shown tab stays in view, the ends fade, a tab list lists them all', async () => {
		const problems: string[] = [];
		await single();
		await workspace.getLeaf(false).openFile(essay);
		const tabs = workspace.rootTabs()[0]!;
		const first = tabs.activeLeaf!;
		const strip = tabs.tabsEl;
		const button = tabs.headerEl.querySelector<HTMLElement>('.workspace-tab-header-tab-list')!;
		const inView = (l: WorkspaceLeaf) => { const s = strip.getBoundingClientRect(), t = l.tabHeaderEl.getBoundingClientRect(); return t.left >= s.left - 1 && t.right <= s.right + 1; };
		if (tabs.headerEl.hasClass('mod-overflowing') || button.offsetParent) problems.push('one tab: the strip counts as overflowing');
		const extra = Math.ceil(strip.parentElement!.clientWidth / 80) + 4;
		for (let i = 0; i < extra; i++) workspace.setActiveLeaf(workspace.createLeafInTabs(tabs), { focus: false });
		await sleep(500); // the strip glides to the new tab
		// Longer on a machine that draws late (it failed 3.6.0's first release run).
		await until(() => strip.hasClass('mod-hidden-start') && !strip.hasClass('mod-hidden-end'), 3000);
		const last = tabs.activeLeaf!;
		if (!tabs.headerEl.hasClass('mod-overflowing') || !button.offsetParent) problems.push('many tabs: no tab list button');
		if (!inView(last)) problems.push('the new tab is out of view');
		if (!strip.hasClass('mod-hidden-start') || strip.hasClass('mod-hidden-end')) problems.push(`fades at the end: ${strip.className}`);
		const before = strip.scrollLeft;
		strip.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true }));
		await sleep(400);
		if (!(strip.scrollLeft < before)) problems.push(`the wheel did not scroll: ${before} → ${strip.scrollLeft}`);
		if (!strip.hasClass('mod-hidden-end')) problems.push('no fade at the end after scrolling back');
		button.click();
		await sleep(50);
		const items = [...document.querySelectorAll<HTMLElement>('.menu .menu-item')];
		if (items.length !== tabs.children.length) problems.push(`tab list: ${items.length} items for ${tabs.children.length} tabs`);
		items[0]?.click();
		await sleep(600);
		if (tabs.activeLeaf !== first || !inView(first)) problems.push(`choosing the first tab: shown=${tabs.activeLeaf === first} in view=${inView(first)}`);
		document.querySelectorAll('.menu').forEach((m) => m.remove());
		for (const l of tabs.children.filter((l) => l !== first)) l.detach();
		await sleep(500); // closed tabs shrink away
		if (tabs.headerEl.hasClass('mod-overflowing')) problems.push('still overflowing after closing the extra tabs');
		return problems.length === 0 || problems.join('; ');
	});

	await check('tiling: a tab moved away leaves no fade on the one left; the tab list button is there for three tabs or more', async () => {
		const problems: string[] = [];
		await single();
		await workspace.getLeaf(false).openFile(essay);
		const tabs = workspace.rootTabs()[0]!;
		const button = tabs.headerEl.querySelector<HTMLElement>('.workspace-tab-header-tab-list')!;
		const expect = (when: string, wanted: boolean) => { if (!!button.offsetParent !== wanted) problems.push(`${when}: the tab list button is ${wanted ? 'missing' : 'there'}`); };
		expect('one tab', false);
		workspace.setActiveLeaf(workspace.createLeafInTabs(tabs), { focus: false });
		await sleep(400);
		expect('two tabs', false);
		// The shown tab leaves: the frame glides from its place to the tab that is left, past the end of the strip.
		workspace.moveLeafToPane(tabs.activeLeaf!, 'right');
		await sleep(600);
		if (tabs.children.length !== 1 || panes() !== 2) problems.push(`the move: ${tabs.children.length} tabs left, ${panes()} panes`);
		if (tabs.headerEl.hasClass('mod-overflowing') || tabs.tabsEl.hasClass('mod-hidden-end')) problems.push('the tab left behind is faded, as if more were hidden');
		expect('one tab left', false);
		for (let i = 0; i < 2; i++) workspace.setActiveLeaf(workspace.createLeafInTabs(tabs), { focus: false });
		await sleep(400);
		expect('three tabs', true);
		tabs.setStacked(true);
		await sleep(100);
		expect('three looseleaf tabs', true);
		tabs.activeLeaf!.detach();
		await sleep(500);
		expect('two looseleaf tabs', false);
		tabs.setStacked(false);
		await single();
		return problems.length === 0 || problems.join('; ');
	});

	await check('tiling: a new looseleaf tab slides all the way open', async () => {
		const problems: string[] = [];
		await single();
		await workspace.getLeaf(false).openFile(essay);
		const tabs = workspace.rootTabs()[0]!;
		tabs.setStacked(true);
		for (const count of [2, 3, 4]) {
			// The new tab's list takes the keyboard while the tab is still sliding, which must not stop it.
			tabs.headerEl.querySelector<HTMLElement>('.workspace-tab-header-new-tab')!.click();
			for (let k = 0, at = -1; k < 30 && tabs.contentEl.scrollLeft !== at; k++) { at = tabs.contentEl.scrollLeft; await sleep(100); }
			const leaf = tabs.activeLeaf!;
			const box = tabs.contentEl.getBoundingClientRect(), page = leaf.containerEl.getBoundingClientRect();
			if (tabs.children.length !== count) problems.push(`${tabs.children.length} tabs, not ${count}`);
			if (page.left < box.left - 1 || page.right > box.right + 1) problems.push(`tab ${count} is not fully open (${Math.round(page.left - box.left)}..${Math.round(page.right - box.left)} of ${Math.round(box.width)})`);
			if (!leaf.containerEl.contains(document.activeElement)) problems.push(`tab ${count} does not have the keyboard`);
		}
		tabs.setStacked(false);
		await single();
		return problems.length === 0 || problems.join('; ');
	});

	await check('Jetty: a list that scrolls further fades at its foot, and not at its end', async () => {
		const ui = (app as unknown as { jettyUI?: { open(opts?: { query?: string }): number; close(hide?: boolean): void } }).jettyUI!;
		ui.open({ query: '>' });
		await sleep(300);
		const list = document.querySelector<HTMLElement>('.jetty-results')!;
		const shade = () => Number(getComputedStyle(list, '::after').opacity);
		const problems: string[] = [];
		if (list.scrollHeight <= list.clientHeight) problems.push('the command list does not scroll');
		list.scrollTop = 0;
		await sleep(100);
		if (!(shade() > 0.5)) problems.push(`no fade at the top of a long list: ${shade()}`);
		list.scrollTop = list.scrollHeight;
		await sleep(100);
		if (!(shade() < 0.1)) problems.push(`a fade at the end of the list: ${shade()}`);
		ui.close(true);
		await sleep(200);
		return problems.length === 0 || problems.join('; ');
	});

	await check('tabs: a closed tab shrinks away without upsetting the order of new ones; the shown tab opens into its page', async () => {
		const problems: string[] = [];
		await single();
		await workspace.getLeaf(false).openFile(essay);
		const tabs = workspace.rootTabs()[0]!;
		const a = workspace.createLeafInTabs(tabs);
		const b = workspace.createLeafInTabs(tabs);
		await sleep(80);
		b.detach();
		await sleep(10);
		// A new tab where the closed one was, while its copy may still be shrinking there.
		const c = workspace.createLeafInTabs(tabs, tabs.children.indexOf(a) + 1);
		const domOrder = [...tabs.tabsEl.children].filter((el) => !el.hasClass('is-closing'));
		if (domOrder.length !== tabs.children.length || tabs.children.some((l, i) => domOrder[i] !== l.tabHeaderEl)) problems.push('the tab strip is out of order with the tabs');
		await sleep(500);
		if (tabs.tabsEl.querySelector('.is-closing')) problems.push('a closed tab\'s copy stayed in the strip');
		// Connected tabs: the shown tab is the page's colour, framed on three sides and open at its foot, standing on the
		// strip's line so tab and page are one sheet. Hidden tabs have no frame; every tab is one width.
		workspace.setActiveLeaf(a, { focus: false });
		await sleep(250); // the tabs' colours ease over
		const frameOf = (l: WorkspaceLeaf) => l.tabHeaderEl.querySelector<HTMLElement>('.tab-frame')!;
		const activeStyle = getComputedStyle(frameOf(a));
		const page = getComputedStyle(a.containerEl.querySelector<HTMLElement>('.view-header')!).backgroundColor;
		if (activeStyle.backgroundColor !== page) problems.push(`the shown tab (${activeStyle.backgroundColor}) is not the page's colour (${page})`);
		if (activeStyle.borderTopWidth === '0px' || activeStyle.borderLeftStyle === 'none' || activeStyle.borderBottomStyle !== 'none') problems.push('the shown tab is not framed on three sides and open at its foot');
		if (activeStyle.borderTopColor === activeStyle.backgroundColor) problems.push('the shown tab\'s frame does not show');
		if (getComputedStyle(frameOf(c)).display !== 'none') problems.push('a hidden tab is framed');
		// The frame glides: another tab's starts where the last one's was and ends on its own tab, from part-way too.
		// With Reduce Motion on (as on GitHub's Windows machines) it is on its own tab at once.
		const glides = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		const at = (l: WorkspaceLeaf) => frameOf(l).getBoundingClientRect().left;
		const near = (x: number, y: number) => Math.abs(x - y) <= 1.5;
		const start = at(a);
		workspace.setActiveLeaf(c, { focus: false });
		const from = glides ? start : c.tabHeaderEl.getBoundingClientRect().left;
		if (!near(at(c), from)) problems.push(`the frame did not start from ${glides ? 'the last tab' : 'its own tab, with Reduce Motion on'}: ${at(c)}, not ${from}`);
		await sleep(40);
		const between = at(c);
		workspace.setActiveLeaf(a, { focus: false });
		if (glides && Math.abs(at(a) - between) > 40) problems.push(`shown again part-way, the frame jumped from ${between} to ${at(a)}`);
		await sleep(300);
		if (!near(at(a), a.tabHeaderEl.getBoundingClientRect().left)) problems.push('the frame did not come to rest on its tab');
		// Closing the shown tab: the frame goes straight to the next one's place (its own, unless the tabs grow wider).
		workspace.setActiveLeaf(c, { focus: false }); // the tab to go back to
		const closing = workspace.createLeafInTabs(tabs, tabs.children.indexOf(c));
		workspace.setActiveLeaf(closing, { focus: false });
		await sleep(300);
		const was = at(closing);
		closing.detach();
		await sleep(60);
		const during = at(tabs.activeLeaf!);
		await sleep(300);
		const rest = at(tabs.activeLeaf!);
		if (during < Math.min(was, rest) - 12 || during > Math.max(was, rest) + 12) problems.push(`the shown tab closed: the frame went from ${was} to ${rest} by way of ${during}`);
		workspace.setActiveLeaf(a, { focus: false });
		await sleep(250);
		const strip = tabs.headerEl.getBoundingClientRect();
		if (Math.abs(a.tabHeaderEl.getBoundingClientRect().bottom - strip.bottom) > 0.5) problems.push('the shown tab does not stand on the strip\'s line');
		if (Math.abs(a.tabHeaderEl.offsetWidth - c.tabHeaderEl.offsetWidth) > 1) problems.push(`tabs differ in width: ${a.tabHeaderEl.offsetWidth} and ${c.tabHeaderEl.offsetWidth}`);
		// The width goes by the room and how many there are, never by the titles; crowded, only the shown tab can be closed.
		const wide = a.tabHeaderEl.offsetWidth, room = tabs.headerEl.clientWidth;
		if (room > 220 * tabs.children.length + 100 && wide !== 200) problems.push(`with room to spare a tab is ${wide}px wide, not 200`);
		// (A phone has no tab bar.)
		if (wide) {
			const more: WorkspaceLeaf[] = [];
			while (tabs.children.length < Math.ceil(room / 100)) more.push(workspace.createLeafInTabs(tabs));
			workspace.setActiveLeaf(a, { focus: false });
			await sleep(300);
			const crowd = new Set(tabs.children.map((l) => l.tabHeaderEl.offsetWidth));
			if (Math.max(...crowd) - Math.min(...crowd) > 1 || Math.min(...crowd) < 96 || Math.max(...crowd) > 123) problems.push(`crowded tabs are ${[...crowd].join(', ')}px wide`);
			const closes = tabs.children.filter((l) => l.tabHeaderEl.querySelector<HTMLElement>('.workspace-tab-header-inner-close-button')?.offsetWidth);
			if (closes.length !== 1 || closes[0] !== a) problems.push(`${closes.length} crowded tabs have a close button`);
			for (const l of more) l.detach();
			await sleep(450);
			if (Math.abs(a.tabHeaderEl.offsetWidth - wide) > 1) problems.push(`the tabs did not widen again: ${a.tabHeaderEl.offsetWidth}, not ${wide}`);
		}
		a.detach();
		c.detach();
		await sleep(80);
		return problems.length === 0 || problems.join('; ');
	});

	await check('links: a note opens in a new tab, or the tab already showing it; with the setting off, in the tab in use', async () => {
		const problems: string[] = [];
		await single();
		await workspace.getLeaf(false).openFile(essay);
		const tabs = workspace.rootTabs()[0]!;
		const from = workspace.activeLeaf!;
		const count = tabs.children.length;
		await workspace.openLinkText('Welcome', essay.path);
		if (tabs.children.length !== count + 1 || workspace.activeLeaf === from) problems.push('the first link did not open a tab');
		const opened = workspace.activeLeaf!;
		workspace.setActiveLeaf(from, { focus: true });
		await workspace.openLinkText('Welcome', essay.path);
		if (tabs.children.length !== count + 1 || workspace.activeLeaf !== opened) problems.push('the second did not go to that tab');
		opened.detach();
		await sleep(80);
		workspace.setActiveLeaf(from, { focus: true });
		await app.setConfig('linksNewTab', false);
		await workspace.openLinkText('Welcome', essay.path);
		if (tabs.children.length !== count || workspace.getActiveFile()?.path !== 'Welcome.md') problems.push('with the setting off it did not use the same tab');
		await app.setConfig('linksNewTab', true);
		await workspace.getLeaf(false).openFile(essay);
		return problems.length === 0 || problems.join('; ');
	});

	await check('new tab: a list of things to open or make, the keyboard on the first; ↑ ↓ move in it, ↑ from the first to the tab; hotkeys and plugins keep it up to date', async () => {
		const problems: string[] = [];
		await single();
		await workspace.getLeaf(false).openFile(essay);
		const tabs = workspace.rootTabs()[0]!;
		const open = async () => { tabs.headerEl.querySelector<HTMLElement>('.workspace-tab-header-new-tab')!.click(); await sleep(120); return workspace.activeLeaf!; };
		const leaf = await open();
		const rows = () => [...leaf.containerEl.querySelectorAll<HTMLButtonElement>('.new-tab-list > button.new-tab-item')];
		const names = () => rows().map((b) => b.querySelector('.new-tab-label')?.textContent).join(', ');
		if (leaf.view.getViewType() !== 'empty') problems.push(`the new tab is ${leaf.view.getViewType()}`);
		const has = (id: string) => !!app.commands.findCommand(id);
		const expected = ['New note', has('database:new') && 'New database', has('daily-planner:open-today') && 'Today’s note', has('daily-planner:open-planner') && 'Planner', has('tasks:open-tab') && 'Tasks', 'Find a note'].filter(Boolean).join(', ');
		if (names() !== expected) problems.push(`its list is: ${names()}`);
		const boxes = rows().map((b) => b.getBoundingClientRect());
		if (boxes.some((r, i) => i > 0 && (r.top < boxes[i - 1]!.bottom - 1 || Math.abs(r.left - boxes[0]!.left) > 1))) problems.push('its choices are not one under another');
		const pane = leaf.containerEl.getBoundingClientRect(), list = leaf.containerEl.querySelector('.new-tab-list')!.getBoundingClientRect();
		if (Math.abs((list.left + list.right) / 2 - (pane.left + pane.right) / 2) > 2) problems.push('the list is not in the middle');
		const on = (i: number) => document.activeElement === rows().at(i);
		if (!on(0)) problems.push(`the keyboard is on ${document.activeElement?.className}, not New note`);
		press('ArrowDown');
		if (!on(1)) problems.push('↓ did not move to the second');
		for (let i = 0; i < rows().length; i++) press('ArrowDown');
		if (!on(-1)) problems.push('↓ did not stop at the last');
		for (let i = 1; i < rows().length; i++) press('ArrowUp');
		if (!on(0)) problems.push('↑ did not go back to the first');
		press('ArrowUp');
		if (document.activeElement !== leaf.tabHeaderEl) problems.push('↑ from the first did not go to the tab');
		// A hotkey changed, and a plugin's command gone and back, while the tab is open; the keyboard stays on its row.
		rows()[0]!.focus();
		const key = () => rows()[0]!.querySelector('.keycap')?.textContent;
		const before = key();
		await app.commands.setHotkeys('app:new-note', [{ modifiers: ['Mod', 'Alt'], key: 'F9' }]);
		if (!key()?.includes('F9')) problems.push(`its key is ${key()} after a change`);
		if (!on(0)) problems.push('a changed key took the keyboard away');
		await app.commands.setHotkeys('app:new-note', null);
		if (key() !== before) problems.push(`its key is ${key()}, not ${before}, put back`);
		const database = app.commands.findCommand('database:new');
		if (database) {
			app.commands.removeCommand('database:new');
			if (names().includes('New database')) problems.push('it offers a database with the plugin off');
			app.commands.addCommand(database);
			if (names() !== expected) problems.push(`with the plugin back: ${names()}`);
		}
		// A choice opens in this tab: New note asks for its name first.
		const count = tabs.children.length;
		rows()[0]!.click();
		await sleep(80);
		const name = document.querySelector<HTMLInputElement>('.modal input[type="text"]');
		if (!name) return [...problems, 'New note did not ask for a name'].join('; ');
		name.value = 'From a new tab';
		name.dispatchEvent(new Event('input', { bubbles: true }));
		name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		await sleep(200);
		const made = workspace.getActiveFile();
		if (made?.basename !== 'From a new tab' || tabs.children.length !== count) problems.push(`New note: ${made?.path}, ${tabs.children.length} tabs of ${count}`);
		workspace.activeLeaf?.detach();
		await sleep(80);
		if (made && made !== essay) await vault.delete(made);
		return problems.length === 0 || problems.join('; ');
	});

	await check('tiling commands: split left and up, swap, next pane, pane by number, turn the split, close panes and tabs, saved layouts', async () => {
		const problems: string[] = [];
		const run = (id: string) => { if (!app.commands.executeCommandById(id)) problems.push(`${id} did not run`); };
		await single();
		const second = vault.getMarkdownFiles().find((f) => f !== essay)!;
		await workspace.getLeaf(false).openFile(essay);
		const first = workspace.activeLeaf!;
		run('app:split-left');
		await sleep(120);
		const order = () => workspace.rootTabs().map((t) => t.activeLeaf?.view.getState().file);
		if (panes() !== 2 || workspace.rootTabs()[0]!.activeLeaf !== workspace.activeLeaf) problems.push(`split left: ${panes()} panes, new one first=${workspace.rootTabs()[0]!.activeLeaf === workspace.activeLeaf}`);
		await workspace.activeLeaf!.openFile(second);
		await sleep(80);
		// The new pane (left, holding `second`) swaps with the one to its right.
		run('app:swap-pane-right');
		await sleep(80);
		if (order()[1] !== second.path || workspace.activeLeaf?.view.getState().file !== second.path) problems.push(`swap: ${order().join(' | ')}`);
		run('app:next-pane');
		if (workspace.activeLeaf?.parent !== workspace.rootTabs()[0]) problems.push('next pane did not go round');
		run('app:focus-pane-2');
		if (workspace.activeLeaf?.parent !== workspace.rootTabs()[1]) problems.push('pane 2');
		const split = workspace.activeLeaf!.parent!.parent!;
		const dir = split.direction;
		run('app:rotate-split');
		if (split.direction === dir) problems.push('the split did not turn');
		run('app:rotate-split');
		run('app:split-up');
		await sleep(120);
		if (panes() !== 3) problems.push(`split up: ${panes()} panes`);
		run('app:close-pane');
		await sleep(80);
		if (panes() !== 2) problems.push(`close pane: ${panes()} panes`);
		run('app:close-other-panes');
		await sleep(80);
		if (panes() !== 1) problems.push(`close other panes: ${panes()} panes`);
		await workspace.getLeaf('tab').openFile(essay);
		run('app:close-other-tabs');
		await sleep(80);
		if (workspace.rootTabs()[0]!.children.length !== 1) problems.push(`close other tabs: ${workspace.rootTabs().map((t) => t.children.map((l) => `${l.view.getViewType()}${l.pinned ? '(pinned)' : ''}${l === workspace.activeLeaf ? '*' : ''}`).join(',')).join(' / ')}`);
		// A saved layout is a command of its own (so it can have a hotkey).
		await app.setConfig('savedLayouts', { ...(app.config.savedLayouts ?? {}), 'Smoke desk': workspace.getMainLayout() });
		if (!app.commands.findCommand('app:saved-layout-smoke-desk')) problems.push('no command for a saved layout');
		const rest = { ...app.config.savedLayouts };
		delete rest['Smoke desk'];
		await app.setConfig('savedLayouts', rest);
		if (app.commands.findCommand('app:saved-layout-smoke-desk')) problems.push('a deleted layout kept its command');
		void first;
		await single();
		await workspace.getLeaf(false).openFile(essay);
		return problems.length === 0 || problems.join('; ');
	});

	// The layout as text: `row(1:[A,B] 0.5:col(…))`, each child with its weight, notes by letter (A is the essay).
	const others = vault.getMarkdownFiles().filter((f) => f !== essay && !f.path.startsWith('Folder/')).slice(0, 2);
	const [noteA, noteB, noteC] = [essay, others[0]!, others[1]!];
	const letter = (l: WorkspaceLeaf) => {
		const file = (l.view as MarkdownView).file;
		return file === noteA ? 'A' : file === noteB ? 'B' : file === noteC ? 'C' : l.view.getViewType();
	};
	const shape = (x: WorkspaceSplit | WorkspaceTabs = workspace.rootSplit): string =>
		x instanceof WorkspaceTabs
			? `[${x.children.map(letter).join(',')}]`
			: `${x.direction === 'vertical' ? 'row' : 'col'}(${x.children.map((c) => `${Math.round(c.weight * 100) / 100}:${shape(c)}`).join(' ')})`;
	/** A on the left, B over C on the right; returns the three leaves. */
	const aBesideBOverC = async (): Promise<WorkspaceLeaf[]> => {
		await single();
		const a = workspace.getLeaf(false);
		await a.openFile(noteA);
		workspace.setActiveLeaf(a, { focus: true });
		const b = workspace.getLeaf('split', 'vertical');
		await b.openFile(noteB);
		workspace.setActiveLeaf(b, { focus: true });
		const c = workspace.getLeaf('split', 'horizontal');
		await c.openFile(noteC);
		workspace.setActiveLeaf(c, { focus: true });
		await sleep(120);
		return [a, b, c];
	};

	await check('tiling: a saved layout with a split inside a split comes back as it was, sizes and active pane too', async () => {
		const [a, , c] = await aBesideBOverC();
		const built = shape();
		a!.parent!.weight = 2;
		c!.parent!.weight = 0.5;
		const before = shape();
		const saved = workspace.getMainLayout();
		app.commands.executeCommandById('app:layout-single');
		await sleep(150);
		const one = panes() === 1;
		await workspace.setMainLayout(saved);
		await sleep(150);
		const after = shape();
		const active = workspace.activeLeaf ? letter(workspace.activeLeaf) : 'none';
		const leaves = workspace.rootTabs().map((t) => t.activeLeaf!);
		const [rb, rc] = [leaves[1]?.parent?.containerEl.getBoundingClientRect(), leaves[2]?.parent?.containerEl.getBoundingClientRect()];
		const drawn = !!rb && !!rc && rc.top >= rb.bottom - 2;
		await single();
		const ok = built === 'row(0.5:[A] 0.5:col(1:[B] 1:[C]))' && before === 'row(2:[A] 0.5:col(1:[B] 0.5:[C]))' && one && after === before && active === 'C' && drawn;
		return ok || `built=${built} before=${before} one=${one} after=${after} active=${active} drawn=${drawn}`;
	});

	await check('tiling: moving and dropping a tab beside a pane, with the split running the same way and across', async () => {
		const problems: string[] = [];
		const expect = (what: string, want: string, leaf: WorkspaceLeaf) => {
			const got = shape();
			if (got !== want) problems.push(`${what}: ${got}, not ${want}`);
			if (workspace.activeLeaf !== leaf) problems.push(`${what}: the moved tab is not the active one`);
		};
		const oneTabGroup = async (): Promise<WorkspaceLeaf[]> => {
			workspace.rootSplit.setDirection('vertical');
			await single();
			const out: WorkspaceLeaf[] = [];
			for (const [i, f] of [noteA, noteB, noteC].entries()) {
				const l = i === 0 ? workspace.getLeaf(false) : workspace.getLeaf('tab');
				await l.openFile(f);
				out.push(l);
			}
			await sleep(100);
			return out;
		};
		type Drop = Parameters<typeof workspace.dropTab>[1];
		// Moving with the keys: across the main row makes a column in its place, along it a pane beside.
		let [, b, c] = await oneTabGroup();
		workspace.moveLeafToPane(c!, 'down');
		expect('C moved down', 'row(1:col(1:[A,B] 1:[C]))', c!);
		[, b, c] = await oneTabGroup();
		workspace.moveLeafToPane(b!, 'left');
		expect('B moved left (taking half the room, as splitting does)', 'row(0.5:[B] 0.5:[A,C])', b!);
		// Dropping: along the bar, then beside a pane the same way (halves its room), then across, then along the
		// window's top (what was there is wrapped, and the column left inside the column folds into it).
		let a: WorkspaceLeaf | undefined;
		[a, b, c] = await oneTabGroup();
		const tabs = a!.parent!;
		workspace.dropTab(c!, { kind: 'tab', tabs, index: 0 } as Drop);
		expect('C dropped first on the bar', 'row(1:[C,A,B])', c!);
		workspace.dropTab(b!, { kind: 'pane', tabs, side: 'right' } as Drop);
		expect('B dropped on the right', 'row(0.5:[C,A] 0.5:[B])', b!);
		workspace.dropTab(c!, { kind: 'pane', tabs: b!.parent!, side: 'down' } as Drop);
		expect('C dropped below B', 'row(0.5:[A] 0.5:col(1:[B] 1:[C]))', c!);
		workspace.dropTab(a!, { kind: 'window', side: 'up' } as Drop);
		expect('A dropped along the top', 'col(1:[A] 0.5:[B] 0.5:[C])', a!);
		// Left alone, a pane takes the whole room again; a tab dropped along the window's side beside it is not wrapped.
		await single();
		const lone = workspace.rootTabs()[0]!.weight;
		if (lone !== 1) problems.push(`a pane left alone kept weight ${lone}`);
		[a, b, c] = await oneTabGroup();
		workspace.rootSplit.setDirection('horizontal');
		workspace.dropTab(c!, { kind: 'window', side: 'left' } as Drop);
		expect('C dropped along the left of one pane', 'row(1:[C] 1:[A,B])', c!);
		workspace.rootSplit.setDirection('vertical');
		await single();
		return problems.length === 0 || problems.join('; ');
	});

	await check('tiling: closing tabs folds away empty panes and splits; the last one closed leaves an empty tab', async () => {
		const problems: string[] = [];
		const [a, b, c] = await aBesideBOverC();
		c!.detach();
		await sleep(80);
		if (shape() !== 'row(0.5:[A] 0.5:[B])') problems.push(`C closed: ${shape()}`);
		if (!workspace.activeLeaf || letter(workspace.activeLeaf) === 'C') problems.push('no active tab after closing C');
		b!.detach();
		await sleep(80);
		if (shape() !== 'row(1:[A])') problems.push(`B closed: ${shape()}`);
		if (workspace.activeLeaf !== a) problems.push('A is not active after closing B');
		a!.detach();
		await sleep(80);
		const left = workspace.activeLeaf;
		if (shape() !== 'row(1:[empty])' || left?.view.getViewType() !== 'empty') problems.push(`A closed: ${shape()}, active ${left?.view.getViewType()}`);
		if (workspace.getLeaf(false) !== left) problems.push('getLeaf did not reuse the empty tab');
		// A floating pane closed gives the active pane back.
		await left!.openFile(noteA);
		const floating = workspace.createFloatingLeaf();
		await floating.openFile(noteB);
		workspace.setActiveLeaf(floating, { focus: true });
		floating.detach();
		await sleep(80);
		if (workspace.activeLeaf !== left) problems.push(`after a floating pane closed, the active tab is ${workspace.activeLeaf ? letter(workspace.activeLeaf) : 'none'}`);
		await single();
		await workspace.getLeaf(false).openFile(essay);
		return problems.length === 0 || problems.join('; ');
	});
}
