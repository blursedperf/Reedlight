/** Smoke checks: the keyboard reaches everything a click does. */
import { type App, MarkdownView } from '@ragstone/api';
import { type CheckFn, isCompact, sleep, until } from './harness';

/** What a click works on: buttons and tabs, resize edges, clickable icons and status bar items. */
const CLICKABLE = [
	'[role=button]', '[role=tab]', '[role=checkbox]:not([aria-disabled=true])', '[role=switch]', '[role=radio]', '[role=treeitem]',
	'[role=slider]', '.clickable-icon', '.mod-clickable', '.jetty-resize', '.jetty-pinned-resize', '.workspace-leaf-resize-handle',
].join(', ');
/** What the keyboard can be on. */
const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex], [contenteditable="true"]';
/** Options and menu items, which the list they are in moves through (from its search field, say). */
const MANAGED = '[role=option], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], .suggestion-item';

/** Everything on screen a click works on that the keyboard cannot be on, nor anything around it. */
export function unreachable(root: ParentNode = document.body): string[] {
	const out: string[] = [];
	for (const el of root.querySelectorAll<HTMLElement>(CLICKABLE)) {
		if (!el.getClientRects().length || el.closest('[inert], [hidden], [aria-hidden=true], .cm-editor') || el.closest(MANAGED)) continue;
		if (el.matches(':disabled, [aria-disabled=true]') || el.closest(FOCUSABLE)) continue;
		const cls = [...el.classList].filter((c) => !/^is-/.test(c)).join('.');
		out.push(`${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`);
	}
	return [...new Set(out)];
}

export async function keyboardChecks(app: App, check: CheckFn): Promise<void> {
	const { workspace, commands, vault } = app;
	const key = (el: Element | null | undefined, k: string, mods: KeyboardEventInit = {}) =>
		el?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods }));

	await check('keyboard: everything a click works on can take the keyboard, in the main screens', async () => {
		const problems: string[] = [];
		const audit = (where: string) => { const bad = unreachable(); if (bad.length) problems.push(`${where}: ${bad.join(', ')}`); };
		const first = workspace.activeLeaf!;
		const second = await workspace.duplicateLeaf(first, 'vertical');
		await sleep(150);
		audit('two panes');
		const d = (app as unknown as { jettyUI?: { open(o?: { plank?: string }): void; close(hide?: boolean): void } }).jettyUI!;
		d.open();
		await sleep(150);
		audit('the Jetty');
		d.close(true);
		await sleep(80);
		app.setting.open();
		await sleep(150);
		audit('Settings');
		app.setting.close();
		await sleep(80);
		if (await app.plugins.enablePlugin('daily-planner')) {
			commands.executeCommandById('daily-planner:open-planner');
			await until(() => workspace.getLeavesOfType('daily-planner-view').length > 0, 3000);
			const view = workspace.getLeavesOfType('daily-planner-view')[0]!.view as unknown as { setMode(m: 'day' | 'week' | 'month'): void };
			for (const mode of ['day', 'week', 'month'] as const) {
				view.setMode(mode);
				await sleep(200);
				audit(`the Daily Planner's ${mode}`);
			}
			workspace.detachLeavesOfType('daily-planner-view');
			await sleep(80);
			await app.plugins.disablePlugin('daily-planner');
		}
		second.detach();
		await sleep(80);
		return problems.length === 0 || problems.join('; ');
	});

	await check('keyboard: the arrows resize panes and the Jetty; the status bar takes the keyboard', async () => {
		const problems: string[] = [];
		// Pane dividers: a narrow window shows one pane at a time.
		if (!isCompact()) {
			const first = workspace.activeLeaf!;
			const second = await workspace.duplicateLeaf(first, 'vertical');
			await sleep(150);
			const handle = document.querySelector<HTMLElement>('.workspace-split.mod-root > .workspace-leaf-resize-handle');
			const width = () => first.parent?.containerEl.getBoundingClientRect().width ?? 0;
			const before = width();
			if (handle?.tabIndex !== 0) problems.push('a pane divider is not a Tab stop');
			key(handle, 'ArrowRight', { shiftKey: true });
			await sleep(80);
			if (!(width() > before + 20)) problems.push(`⇧→ on the divider: ${Math.round(before)} → ${Math.round(width())}px`);
			second.detach();
			await sleep(80);
		}
		const d = (app as unknown as { jettyUI?: { open(): void; close(hide?: boolean): void } }).jettyUI!;
		d.open();
		await sleep(150);
		const edge = document.querySelector<HTMLElement>('.jetty-resize');
		const h = Number(app.config.jettyHeight);
		key(edge, 'ArrowDown');
		await sleep(50);
		if (!(Number(app.config.jettyHeight) > h)) problems.push(`↓ on the Jetty's edge: ${h} → ${app.config.jettyHeight}`);
		key(edge, 'ArrowUp');
		await sleep(50);
		d.close(true);
		await sleep(80);
		const jettyBtn = document.querySelector<HTMLElement>('.status-bar .status-bar-item.mod-clickable[aria-label="Open the Jetty"]');
		if (jettyBtn?.tabIndex !== 0 || jettyBtn.getAttribute('role') !== 'button') problems.push('the status bar\'s Jetty button is not a Tab stop');
		jettyBtn?.focus();
		key(jettyBtn, 'Enter');
		await until(() => app.jettyOpen, 1500);
		if (!app.jettyOpen) problems.push('Enter on the status bar\'s Jetty button did not open it');
		d.close(true);
		await sleep(80);
		return problems.length === 0 || problems.join('; ');
	});

	await check('keyboard: ⌥↓ ⌥↑ move a plank tab, ⌥← ⌥→ a looseleaf page; a link previews from the cursor', async () => {
		const problems: string[] = [];
		// A plank tab, one place along.
		const d = (app as unknown as { jettyUI?: { open(o?: { plank?: string }): void; close(hide?: boolean): void } }).jettyUI!;
		d.open();
		await sleep(150);
		const ids = () => [...document.querySelectorAll<HTMLElement>('.jetty-tab')].map((t) => t.dataset.plank);
		const order = ids();
		const tab = document.querySelector<HTMLElement>('.jetty-tab');
		tab?.focus();
		const side = !!document.querySelector('.jetty.has-side-tabs');
		key(tab, side ? 'ArrowDown' : 'ArrowRight', { altKey: true });
		await until(() => ids()[1] === order[0], 2000);
		if (ids()[1] !== order[0]) problems.push(`⌥↓ on the first plank tab: ${ids().slice(0, 3).join(', ')}`);
		const moved = document.querySelector<HTMLElement>(`.jetty-tab[data-plank="${order[0]}"]`);
		moved?.focus();
		key(moved, side ? 'ArrowUp' : 'ArrowLeft', { altKey: true });
		await until(() => ids()[0] === order[0], 2000);
		d.close(true);
		await sleep(80);
		// A looseleaf page, by its spine.
		const a = await vault.create('Key spine A.md', '# A\n');
		const b = await vault.create('Key spine B.md', '# B\nSee [[Key spine A]] here.\n');
		await workspace.getLeaf('tab').openFile(a);
		await workspace.getLeaf('tab').openFile(b);
		await sleep(150);
		const tabs = workspace.activeLeaf!.parent!;
		tabs.setStacked(true);
		await sleep(200);
		const leafB = tabs.children.find((l) => (l.view as MarkdownView).file === b)!;
		const at = tabs.children.indexOf(leafB);
		const spine = leafB.containerEl.querySelector<HTMLElement>('.workspace-leaf-spine');
		spine?.focus();
		key(spine, 'ArrowLeft', { altKey: true });
		await sleep(100);
		if (tabs.children.indexOf(leafB) !== at - 1) problems.push(`⌥← on a spine: ${at} → ${tabs.children.indexOf(leafB)}`);
		tabs.setStacked(false);
		await sleep(150);
		// The link at the cursor, previewed.
		workspace.setActiveLeaf(leafB, { focus: true });
		await sleep(100);
		const editor = (leafB.view as MarkdownView).editor;
		const text = editor.getValue();
		editor.setCursor(editor.offsetToPos(text.indexOf('Key spine A') + 3));
		await sleep(50);
		commands.executeCommandById('editor:preview-link');
		await until(() => !!document.querySelector('.hover-popover'), 2000);
		if (!document.querySelector('.hover-popover')) problems.push('Preview the link at the cursor showed nothing');
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await sleep(100);
		if (document.querySelector('.hover-popover')) problems.push('Escape did not close the preview');
		const welcome = vault.getFileByPath('Welcome.md');
		if (welcome) await workspace.getLeaf(false).openFile(welcome);
		for (const l of [...tabs.children]) if ((l.view as MarkdownView).file === a || (l.view as MarkdownView).file === b) l.detach();
		await sleep(80);
		await vault.delete(a);
		await vault.delete(b);
		return problems.length === 0 || problems.join('; ');
	});
}
