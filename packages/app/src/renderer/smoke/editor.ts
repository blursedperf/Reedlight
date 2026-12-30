/** Smoke checks: the editor and properties. */
import { type App, MarkdownView, Platform } from '@ragstone/api';
import { type CheckFn, press, silentWav, sleep, until } from './harness';

/** The editor and properties. */
export async function editorChecks(app: App, check: CheckFn): Promise<void> {
	const { vault, workspace } = app;
	await check('live preview: citation brackets are not links, punctuation stays with its link, embeds take their line', async () => {
		const problems: string[] = [];
		const wav = await vault.createBinary('Polish smoke.wav', silentWav(2));
		const note = await vault.create('Polish smoke.md', 'Top line\n\nNotes: [[Welcome]].\n\nCite *Donoghue v Stevenson* [1932] AC 562, [78] and [a link](https://example.org).\n\n![[Polish smoke.wav]]\n\n![[Not here.mp4]]\n\nEnd\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		view.editor.setCursor({ line: 0, ch: 0 });
		await sleep(200);
		const lineEl = (n: number): HTMLElement => {
			const { node } = cm.domAtPos(cm.state.doc.line(n).from);
			return (node instanceof Element ? node : node.parentElement!).closest<HTMLElement>('.cm-line')!;
		};
		// B2: nothing the browser could break at between a link and the full stop after it.
		if (lineEl(3).querySelector('img.cm-widgetBuffer')) problems.push(`break point by the link: ${lineEl(3).innerHTML}`);
		if (lineEl(3).innerText !== 'Notes: Welcome.') problems.push(`link line reads ${lineEl(3).innerText}`);
		// B1: [1932] and [78] are not links; a link with a URL is.
		const links = Array.from(lineEl(5).querySelectorAll('.cm-link')).map((e) => e.textContent ?? '');
		if (links.some((t) => /1932|78/.test(t))) problems.push(`citation drawn as a link: ${links.join(' | ')}`);
		if (!links.some((t) => t.includes('a link'))) problems.push('the real link lost its style');
		// B5: the embed's own line takes no room while the player shows; it comes back to be edited.
		const player = () => view.contentEl.querySelector<HTMLAudioElement>('.cm-media-embed audio');
		if (!(await until(() => !!player()))) problems.push('no player');
		const first = player();
		if (lineEl(7).getBoundingClientRect().height > 2) problems.push(`embed line is ${lineEl(7).getBoundingClientRect().height}px tall`);
		view.editor.setCursor({ line: 6, ch: 2 });
		await sleep(100);
		if (lineEl(7).getBoundingClientRect().height < 10 || !lineEl(7).textContent?.includes('Polish smoke.wav')) problems.push('the embed line did not come back to be edited');
		if (player() !== first) problems.push('the player was rebuilt when its line was edited');
		view.editor.setCursor({ line: 0, ch: 0 });
		await sleep(100);
		// An embed of a missing file stays as written, so it can be fixed.
		if (!lineEl(9).textContent?.includes('Not here.mp4') || lineEl(9).getBoundingClientRect().height < 10) problems.push(`missing embed hidden: "${lineEl(9).textContent}"`);
		leaf.detach();
		await vault.delete(note);
		await vault.delete(wav);
		return problems.length === 0 || problems.join('; ');
	});
	await check('properties are edited in place, with names and values suggested from other notes, a kind menu, and the cursor after them on opening', async () => {
		const problems: string[] = [];
		const other = await vault.create('Props other.md', '---\nstatus: draft\ncourse: Torts\ntopics: [duty, breach]\n---\n\nBody\n');
		const note = await vault.create('Props edit.md', '---\ntitle: Old\ntopics: [duty]\n---\n\nBody\n');
		await until(() => !!app.metadataCache.getFileCache(other)?.frontmatter?.status, 2000);
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		// Opened with the cursor after the properties, so typing goes into the text.
		if (cm.state.selection.main.head !== '---\ntitle: Old\ntopics: [duty]\n---\n'.length) problems.push(`cursor on opening at ${cm.state.selection.main.head}`);
		view.editor.setCursor({ line: view.editor.lineCount() - 1, ch: 0 });
		await sleep(100);
		const yaml = () => cm.state.doc.toString().split('\n---')[0]!.replace(/^---\n/, '');
		const row = (key: string) => view.contentEl.querySelector<HTMLElement>(`.cm-properties .metadata-property[data-key="${key}"]`);
		const typeInto = async (input: HTMLInputElement, text: string) => {
			input.focus();
			input.value = text;
			input.dispatchEvent(new Event('input', { bubbles: true }));
			await sleep(40);
		};
		const press = async (el: HTMLElement, key: string) => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await sleep(80); };
		const suggestions = () => [...document.querySelectorAll('.mod-input-suggest .suggestion-item')].map((e) => e.textContent);
		// A value changed in its field.
		const title = row('title')?.querySelector<HTMLInputElement>('.metadata-property-value input');
		if (!title) problems.push('no title field');
		else {
			await typeInto(title, 'New title');
			await press(title, 'Enter');
			if (!yaml().includes('title: New title')) problems.push(`title: ${yaml()}`);
		}
		// A list: a chip added from the other note's values (suggested), one removed with its ×.
		const chipInput = row('topics')?.querySelector<HTMLInputElement>('.metadata-chip-input');
		if (!chipInput) problems.push('no chip input');
		else {
			await typeInto(chipInput, 'bre');
			if (!suggestions().includes('breach')) problems.push(`topic suggestions: ${suggestions().join(',')}`);
			await press(chipInput, 'ArrowDown');
			await press(chipInput, 'Enter');
			if (!/topics:\s*\[duty, breach\]|topics:\n\s+- duty\n\s+- breach/.test(yaml())) problems.push(`topics: ${JSON.stringify(yaml())}`);
			await sleep(80);
			row('topics')?.querySelector<HTMLElement>('.metadata-chip-remove')?.click();
			// "Add property" straight after, before the table drawn for the change has put the keyboard back in its field.
			app.commands.executeCommandById('editor:add-property');
			await sleep(150);
			const quick = view.contentEl.querySelector<HTMLInputElement>('.metadata-property.is-new input');
			if (!quick || document.activeElement !== quick) problems.push(`a property added straight after a change lost the keyboard to ${document.activeElement?.className}`);
			if (quick) await press(quick, 'Escape');
			// Esc gives the editor the keyboard: let it settle, as a person would. On an iPhone, CodeMirror (6.44.3 to 6.44.5)
			// logs "null is not an object (pendingKey.force)" when an update comes within about 50 ms; nothing is lost by it.
			await sleep(200);
			if (yaml().includes('duty')) problems.push(`chip not removed: ${JSON.stringify(yaml())}`);
		}
		// A new property by keyboard (Mod+; command): its name suggested from other notes.
		app.commands.executeCommandById('editor:add-property');
		await sleep(80);
		const name = view.contentEl.querySelector<HTMLInputElement>('.metadata-property.is-new input');
		if (!name || document.activeElement !== name) problems.push('no focused name field for a new property');
		else {
			await typeInto(name, 'stat');
			if (suggestions()[0] !== 'status') problems.push(`name suggestions: ${suggestions().join(',')}`);
			await press(name, 'ArrowDown');
			await press(name, 'Enter');
			await sleep(80);
			if (!/\nstatus:\s*$/m.test(`${yaml()}\n`)) problems.push(`new property: ${JSON.stringify(yaml())}`);
			const valueInput = row('status')?.querySelector<HTMLInputElement>('.metadata-property-value input');
			if (document.activeElement !== valueInput) problems.push('the new value field is not focused');
		}
		// Earlier values from the ▾ beside a field: status was "draft" in the other note.
		const drop = row('status')?.querySelector<HTMLElement>('.metadata-property-dropdown');
		if (!drop) problems.push('no ▾ for earlier values');
		else {
			drop.click();
			await sleep(80);
			if (!suggestions().includes('draft')) problems.push(`▾ values: ${suggestions().join(',')}`);
			document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
		}
		// The kind menu on a name's icon: a list to text and back.
		const kind = async (k: string, to: string) => {
			row(k)?.querySelector<HTMLElement>('.metadata-property-type')?.click();
			await sleep(80);
			const item = [...document.querySelectorAll<HTMLElement>('.menu .menu-item-title')].find((i) => i.textContent === to);
			if (!item) { problems.push(`no "${to}" in the kind menu`); document.querySelector('.menu')?.remove(); return; }
			item.click();
			await sleep(120);
		};
		await kind('topics', 'Text');
		if (!/^topics: breach$/m.test(yaml()) || row('topics')?.dataset.type !== 'text') problems.push(`list to text: ${JSON.stringify(yaml())}`);
		await kind('topics', 'List');
		if (!/topics:\s*\[breach\]|topics:\n\s+- breach/.test(yaml()) || !row('topics')?.querySelector('.metadata-chip')) problems.push(`text to list: ${JSON.stringify(yaml())}`);
		// An empty value shown as a date once chosen, its YAML unchanged.
		await kind('status', 'Date');
		if (!row('status')?.querySelector('input[type="date"]')) problems.push('status not shown as a date');
		// Kinds are kept for the trove, as Obsidian keeps them.
		await sleep(100);
		const types = (await vault.adapter.exists('.ragstone/types.json')) ? JSON.parse(await vault.adapter.read('.ragstone/types.json')) as { types?: Record<string, string> } : {};
		if (types.types?.status !== 'date' || types.types?.topics !== 'multitext') problems.push(`types.json: ${JSON.stringify(types)}`);
		if (app.metadataCache.getPropertyKeys().find((k) => k.key === 'status')?.type !== 'date') problems.push('the saved kind is not offered for new status properties');
		// Renamed in place.
		const key = row('title')?.querySelector<HTMLInputElement>('.metadata-property-key input');
		if (key) { await typeInto(key, 'heading'); await press(key, 'Enter'); }
		if (!yaml().startsWith('heading: New title')) problems.push(`rename: ${JSON.stringify(yaml())}`);
		// Removed, from the kind menu.
		await kind('heading', 'Remove property');
		if (yaml().includes('heading')) problems.push(`remove: ${JSON.stringify(yaml())}`);
		// A note without properties gets a block for its first one.
		// A name no note uses: its kind is chosen next (the name's guess first; → moves, Enter takes it).
		{
			document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
			app.commands.executeCommandById('editor:add-property');
			await sleep(80);
			const fresh = view.contentEl.querySelector<HTMLInputElement>('.metadata-property.is-new input');
			if (!fresh) problems.push('no name field for a second new property');
			else {
				await typeInto(fresh, 'Bench');
				document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
				await press(fresh, 'Enter');
				const kinds = [...view.contentEl.querySelectorAll<HTMLElement>('.metadata-property.is-new .metadata-kind')];
				const checked = () => kinds.find((k) => k.getAttribute('aria-checked') === 'true');
				if (kinds.length !== 5) problems.push(`kinds offered: ${kinds.length}`);
				else if (checked()?.textContent !== 'Text' || document.activeElement !== checked()) problems.push(`first kind: ${checked()?.textContent}, focused ${document.activeElement === checked()}`);
				else {
					await press(checked()!, 'ArrowRight');
					if (checked()?.textContent !== 'List' || document.activeElement !== checked()) problems.push(`→ chose ${checked()?.textContent}`);
					checked()!.click();
					await sleep(120);
					if (!/\nBench: \[\]\s*$/m.test(`${yaml()}\n`)) problems.push(`Bench as a list: ${JSON.stringify(yaml())}`);
					if (row('Bench')?.dataset.type !== 'list') problems.push(`Bench's field: ${row('Bench')?.dataset.type}`);
				}
			}
		}
		view.editor.setValue('Just text\n');
		view.editor.setCursor({ line: 1, ch: 0 });
		app.commands.executeCommandById('editor:add-property');
		await until(() => !!view.contentEl.querySelector('.metadata-property.is-new input'), 2000);
		const first = view.contentEl.querySelector<HTMLInputElement>('.metadata-property.is-new input');
		if (!cm.state.doc.toString().startsWith('---\n---\n') || !first) problems.push(`first property: ${JSON.stringify(cm.state.doc.toString())} field=${!!first}`);
		document.querySelectorAll('.mod-input-suggest').forEach((e) => e.remove());
		// A heading right after the properties: the cursor opens under it.
		const headed = await vault.create('Props headed.md', '---\na: 1\n---\n\n# Head\nText\n');
		await leaf.openFile(headed);
		const hcm = (leaf.view as MarkdownView).editor.cm;
		if (hcm.state.selection.main.head !== '---\na: 1\n---\n\n# Head\n'.length) problems.push(`cursor under the heading: ${hcm.state.selection.main.head}`);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(note);
		await vault.delete(other);
		await vault.delete(headed);
		return problems.length === 0 || problems.join('; ');
	});
	await check('properties: dates read "1 Dec 2026", checkboxes in Reading view, an empty block shows only Add property', async () => {
		const problems: string[] = [];
		const note = await vault.create('Props look.md', '---\ndue: 2026-12-01\ndone: true\n---\n\nBody\n');
		const empty = await vault.create('Props empty.md', '---\n---\n\nBody\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		await sleep(150);
		const date = view.contentEl.querySelector('.cm-properties .metadata-property[data-key="due"] .metadata-date-text')?.textContent;
		if (date !== '1 Dec 2026') problems.push(`date shown as ${date}`);
		await view.setMode('preview');
		await sleep(150);
		const read = view.contentEl.querySelector<HTMLElement>('.markdown-rendered .metadata-container');
		const box = read?.querySelector<HTMLInputElement>('.metadata-property-value input[type="checkbox"]');
		if (!box?.checked) problems.push('no ticked checkbox in Reading view');
		if (!read?.textContent?.includes('1 Dec 2026')) problems.push(`Reading view date: ${read?.textContent}`);
		await view.setMode('source');
		await leaf.openFile(empty);
		await sleep(150);
		const hidden = view.contentEl.querySelector<HTMLElement>('.cm-properties');
		const shown = (sel: string) => [...view.contentEl.querySelectorAll<HTMLElement>(sel)].filter((e) => e.offsetHeight > 0).length;
		if (!hidden?.hasClass('is-empty') || shown('.cm-add-property') !== 1 || shown('.metadata-header, .metadata-add-row')) problems.push('the empty block does not show Add property alone');
		// Pressed, then left with Esc: a name field, then the button again.
		view.contentEl.querySelector<HTMLElement>('.cm-add-property')?.click();
		await sleep(80);
		const field = view.contentEl.querySelector<HTMLInputElement>('.metadata-property.is-new input');
		if (!field || document.activeElement !== field || shown('.cm-add-property')) problems.push('Add property in an empty block opened no name field');
		field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await sleep(80);
		if (shown('.cm-add-property') !== 1 || shown('.metadata-header')) problems.push('Esc in the first name field did not bring Add property back');
		// Removing the only property leaves the button.
		view.editor.setValue('---\ncourse: Torts\n---\nBody\n');
		view.editor.setCursor({ line: 3, ch: 0 });
		await until(() => shown('.metadata-property[data-key="course"]') === 1, 2000);
		const name = view.contentEl.querySelector<HTMLElement>('.metadata-property[data-key="course"] .metadata-property-key');
		name?.focus();
		name?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
		await sleep(120);
		if (view.editor.getValue().includes('course') || shown('.cm-add-property') !== 1) problems.push('no Add property once the last property is removed');
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await vault.delete(note);
		await vault.delete(empty);
		return problems.length === 0 || problems.join('; ');
	});
	await check('editor: the text does not move sideways as a note grows long enough to scroll', async () => {
		const note = await vault.create('Steady width.md', '- one\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		await sleep(150);
		const left = () => view.editor.cm.contentDOM.getBoundingClientRect().left;
		const scroller = view.editor.cm.scrollDOM;
		const before = left();
		view.editor.setCursor({ line: 0, ch: 5 });
		// List items until the note scrolls, as pressing Enter in a list makes them.
		for (let i = 0; i < 80 && scroller.scrollHeight <= scroller.clientHeight; i++) view.editor.replaceSelection('\n- item');
		await sleep(150);
		const scrolls = scroller.scrollHeight > scroller.clientHeight;
		const after = left();
		leaf.detach();
		await sleep(80);
		await vault.delete(note);
		return (scrolls && Math.abs(after - before) < 0.5) || `scrolls=${scrolls} left ${before.toFixed(1)} → ${after.toFixed(1)}`;
	});

	await check('a note opened in a tab where another was scrolled down starts at its top, in both views', async () => {
		const long = await vault.create('Scrolled far.md', Array.from({ length: 200 }, (_, i) => `Line ${i + 1} of a long note.`).join('\n\n'));
		const short = await vault.create('Opened after.md', `${Array.from({ length: 200 }, (_, i) => `Another line ${i + 1}.`).join('\n\n')}`);
		const leaf = workspace.getLeaf('tab');
		const problems: string[] = [];
		await leaf.openFile(long);
		const view = leaf.view as MarkdownView;
		await sleep(150);
		for (const mode of ['source', 'preview'] as const) {
			await view.setMode(mode);
			if (mode === 'preview') { await leaf.openFile(long); await sleep(150); }
			const scroller = () => mode === 'source' ? view.editor.cm.scrollDOM : view.previewEl;
			scroller().scrollTop = scroller().scrollHeight;
			await sleep(100);
			if (scroller().scrollTop < 100) problems.push(`${mode}: the long note did not scroll`);
			await leaf.openFile(short);
			await sleep(150);
			if (scroller().scrollTop > 1) problems.push(`${mode}: the next note opened ${Math.round(scroller().scrollTop)}px down`);
			if (mode === 'source') {
				// The editor knows it is at the top: going to a line far down (as a link to a heading does) scrolls there.
				view.editor.scrollIntoView({ from: { line: 300, ch: 0 }, to: { line: 300, ch: 0 } }, true);
				await sleep(150);
				if (scroller().scrollTop < 100) problems.push('source: going to a line far down did not scroll after opening');
			}
			await leaf.openFile(long);
			await sleep(100);
		}
		await view.setMode('source');
		// A line holding only a picture is drawn with no height (the picture shows in its place): going to that line
		// still scrolls there (CodeMirror finds no place on screen for it; scrollToEmbedLine in live-preview.ts).
		{
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = 8;
			const g = canvas.getContext('2d')!;
			g.fillStyle = '#a00'; g.fillRect(0, 0, 8, 8); g.fillStyle = '#00a'; g.fillRect(0, 0, 4, 4);
			const bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]!), (c) => c.charCodeAt(0));
			const pic = await vault.createBinary('Scroll dot.png', bytes.buffer);
			const withPic = await vault.create('Scroll to a picture.md', `${'Filler line.\n\n'.repeat(80)}![[Scroll dot.png]]\n\n${'More filler.\n\n'.repeat(20)}`);
			await leaf.openFile(withPic);
			await sleep(200);
			const line = view.editor.getValue().split('\n').findIndex((l) => l.startsWith('![['));
			view.editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);
			await sleep(200);
			const sd = view.editor.cm.scrollDOM;
			const img = view.contentEl.querySelector('img');
			const box = sd.getBoundingClientRect();
			const r = img?.getBoundingClientRect();
			if (sd.scrollTop < 100 || !r || r.bottom < box.top || r.top > box.bottom) problems.push(`going to a picture's line did not show it (scrolled ${Math.round(sd.scrollTop)}px)`);
			await leaf.openFile(long);
			await sleep(80);
			await vault.delete(withPic);
			await vault.delete(pic);
		}
		leaf.detach();
		await sleep(80);
		await vault.delete(long);
		await vault.delete(short);
		return problems.length ? problems.join('; ') : true;
	});

	await check("a trove's own plugin is out of reach in restricted mode, then runs only as it was approved", async () => {
		const problems: string[] = [];
		const dir = `${app.vault.configDir}/plugins/approval-check`;
		const code = (n: number) => `import { Plugin } from '@ragstone/api';\nexport default class extends Plugin { onload() { globalThis.__ragstoneApprovalCheck = ${n}; } }\n`;
		const ran = () => (globalThis as { __ragstoneApprovalCheck?: number }).__ragstoneApprovalCheck;
		await app.vault.adapter.mkdir(dir);
		await app.vault.adapter.write(`${dir}/manifest.json`, JSON.stringify({ id: 'approval-check', name: 'Approval check', version: '1.0.0', minAppVersion: '0.1.0' }));
		await app.vault.adapter.write(`${dir}/main.js`, code(1));
		await app.vault.adapter.write(`${dir}/styles.css`, '.approval-check { color: red; }');
		const pm = app.plugins;
		const host = app.host.plugins;
		await pm.loadManifests();
		if (!pm.restricted) problems.push('restricted mode was off to begin with');
		if (pm.source('approval-check') !== null) problems.push(`listed in restricted mode (${pm.source('approval-check')})`);
		// iPhone and iPad have no way out of restricted mode: that is all there is to check.
		if (Platform.isMobileApp) {
			if (host.setRestricted) problems.push('a phone or tablet can turn restricted mode off');
			await app.vault.adapter.rmdir(dir, true);
			return problems.length === 0 || problems.join('; ');
		}
		// The main process serves its files to no one until it is approved, whatever the page asks for.
		const served = (): Promise<boolean> => new Promise((resolve) => {
			const link = document.head.createEl('link', { attr: { rel: 'stylesheet', href: `ragstone://app/plugins/approval-check/styles.css?${Date.now()}-${Math.random()}` } });
			link.onload = () => { link.remove(); resolve(true); };
			link.onerror = () => { link.remove(); resolve(false); };
		});
		const answer = (yes: boolean) => app.host.app.smokeAnswer!(yes);
		await answer(true);
		if ((await host.approve!(['approval-check'])).length) problems.push('approved in restricted mode');
		if (await served()) problems.push('served in restricted mode');
		for (const patch of [{ outsidePlugins: { [app.host.vault!.path]: true } }, { approvedPlugins: {} }]) {
			let refused = false;
			try { await app.host.app.setConfig(patch); } catch { refused = true; }
			if (!refused) problems.push(`the page could write ${Object.keys(patch)[0]}`);
		}
		await answer(false);
		if (await pm.setRestricted(false) || !pm.restricted) problems.push('restricted mode went off though the answer was no');
		await answer(true);
		if (!(await pm.setRestricted(false)) || pm.restricted) problems.push('restricted mode did not go off');
		if (pm.source('approval-check') !== 'vault' || pm.approval('approval-check') !== 'new') problems.push(`listed as ${pm.source('approval-check')}, ${pm.approval('approval-check')}`);
		if (await served()) problems.push('served before it was approved');
		await answer(false);
		if (await pm.enablePluginAndSave('approval-check') || ran()) problems.push('it ran though the answer was no');
		await answer(true);
		if (!(await pm.enablePluginAndSave('approval-check')) || ran() !== 1) problems.push(`it did not run once approved (${pm.loadError('approval-check')})`);
		if (!(await served())) problems.push('not served once approved');
		// Changed by someone else: what was approved is not what is there now.
		await app.vault.adapter.write(`${dir}/main.js`, code(2));
		await pm.loadManifests();
		if (pm.approval('approval-check') !== 'changed') problems.push(`after a change it is ${pm.approval('approval-check')}`);
		if (await served()) problems.push('served after it changed');
		await app.vault.adapter.write(`${dir}/main.js`, code(1));
		if (!(await served())) problems.push('not served with the approved files back');
		await pm.disablePluginAndSave('approval-check');
		if (pm.approval('approval-check') !== 'new' || await served()) problems.push('still approved after it was turned off');
		await pm.setRestricted(true);
		if (!pm.restricted || pm.source('approval-check') !== null) problems.push('still listed with restricted mode back on');
		await answer(false);
		await app.vault.adapter.rmdir(dir, true);
		await pm.loadManifests();
		return problems.length === 0 || problems.join('; ');
	});

	await check('arrows from a note up to its Back and Forward, its tab and the Jetty, and down again', async () => {
		const problems: string[] = [];
		const note = await vault.create('Arrows to the top.md', 'Some text\n');
		const leaf = workspace.getLeaf('tab');
		await leaf.openFile(note);
		workspace.setActiveLeaf(leaf, { focus: true });
		await sleep(200);
		const view = leaf.view as MarkdownView;
		const key = (k: string) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
		const at = () => { const a = document.activeElement as HTMLElement | null; return a ? `${a.tagName.toLowerCase()}.${[...a.classList].join('.')}${a.getAttribute('aria-label') ? `[${a.getAttribute('aria-label')}]` : ''}` : 'nothing'; };
		const nav = [...view.containerEl.querySelectorAll<HTMLElement>('.view-header-nav button')];
		const [back, forward] = nav;
		const title = view.contentEl.querySelector<HTMLTextAreaElement>('textarea.inline-title');
		const handle = document.querySelector<HTMLElement>('.jetty-handle-button');
		if (!back || !forward || !title) return `the note has no Back, Forward or title (${nav.length}, ${!!title})`;
		const steps: [string, HTMLElement | null, string][] = [
			['ArrowUp', back, 'from the title to Back (with nowhere to go back to: it still takes the keyboard)'],
			['ArrowRight', forward, 'Back → Forward'],
			['ArrowLeft', back, 'Forward → Back'],
			['ArrowUp', leaf.tabHeaderEl, 'Back ↑ the tab'],
			['ArrowUp', handle, 'the tab ↑ the Jetty handle'],
			['ArrowDown', leaf.tabHeaderEl, 'the Jetty handle ↓ the tab'],
			['ArrowDown', back, 'the tab ↓ Back'],
			['ArrowDown', title, 'Back ↓ the title'],
		];
		title.focus();
		for (const [k, want, name] of steps) {
			key(k);
			await sleep(40);
			if (document.activeElement !== want) { problems.push(`${name}: on ${at()}`); break; }
		}
		// The search field after Forward: every match marked and counted, in the editor and in reading view, and back out.
		{
			const text = '---\ntags: apple\n---\nApple one, **app**le two.\n\n' + 'Filler line.\n\n'.repeat(60) + 'An apple at the end.\n';
			const other = await vault.create('Find in here.md', text);
			await leaf.openFile(other);
			await sleep(150);
			const field = view.containerEl.querySelector<HTMLInputElement>('.note-find-input')!;
			const count = () => view.containerEl.querySelector('.note-find-count')?.textContent ?? '';
			const type = (words: string) => { field.value = words; field.dispatchEvent(new Event('input', { bubbles: true })); };
			forward.focus();
			key('ArrowRight');
			if (document.activeElement !== field) problems.push(`Forward → went to ${at()}, not the search field`);
			type('apple');
			await sleep(100);
			if (count() !== '1 of 2') problems.push(`the editor found "${count()}", not 1 of 2 (the properties are left out)`);
			if (document.activeElement !== field) problems.push('typing in the search field lost the keyboard');
			key('Enter');
			await sleep(200);
			const cm = view.editor.cm, sel = cm.state.selection.main;
			if (count() !== '2 of 2' || cm.state.sliceDoc(sel.from, sel.to) !== 'apple') problems.push(`Enter: ${count()}, on "${cm.state.sliceDoc(sel.from, sel.to)}"`);
			const lit = view.containerEl.querySelector('.cm-searchMatch-selected')?.getBoundingClientRect(), pane = cm.scrollDOM.getBoundingClientRect();
			const header = view.containerEl.querySelector('.view-header')!, nav2 = header.querySelector('.note-find')!.getBoundingClientRect(), name = header.querySelector('.view-header-title')!.getBoundingClientRect();
			if (name.width && nav2.right > name.left + 1) problems.push(`the search field lies over the note's folder (${Math.round(nav2.right - name.left)}px)`);
			if (!lit || lit.top < pane.top || lit.bottom > pane.bottom) problems.push('the match gone to is not in view and marked');
			cm.dispatch({ changes: { from: cm.state.doc.length, insert: 'apple\n' } });
			if (count() !== '2 of 3') problems.push(`after writing another: ${count()}`);
			type('no such words');
			if (count() !== 'None') problems.push(`nothing to find: ${count()}`);
			type('apple');
			await view.setMode('preview');
			await sleep(150);
			// Reading view shows "Apple" as one word where the note has **app**le.
			if (!count().endsWith('of 4')) problems.push(`reading view found "${count()}", not 4`);
			if ((CSS.highlights.get('note-find')?.size ?? 0) + (CSS.highlights.get('note-find-current')?.size ?? 0) !== 4) problems.push('reading view does not mark the matches');
			await view.setMode('source');
			field.focus();
			app.commands.executeCommandById('app:find-in-note');
			await sleep(50);
			const bar = view.containerEl.querySelector<HTMLInputElement>('.cm-search [name=search]');
			if (bar?.value !== 'apple' || !view.containerEl.querySelector('.cm-search [name=replace]')) problems.push('Find in note again did not open find and replace with the words');
			view.containerEl.querySelector<HTMLElement>('.cm-search [name=close]')?.click();
			app.commands.executeCommandById('app:find-in-note');
			type('apple');
			key('Escape');
			if (field.value || !view.editor.cm.contentDOM.contains(document.activeElement)) problems.push(`Escape left "${field.value}", the keyboard on ${at()}`);
			type('apple');
			await leaf.openFile(note);
			await sleep(100);
			if (field.value || count()) problems.push('another note kept the last one\'s search');
			await vault.delete(other);
			await sleep(80);
		}
		// A tab chosen from the keyboard is shown, and the keyboard stays on the tab bar.
		{
			const other = workspace.getLeaf('tab');
			await other.openFile(vault.getFileByPath('Welcome.md')!);
			workspace.setActiveLeaf(leaf, { focus: true });
			await sleep(80);
			leaf.tabHeaderEl.focus();
			key(leaf.tabHeaderEl.nextElementSibling === other.tabHeaderEl ? 'ArrowRight' : 'ArrowLeft');
			await sleep(40);
			if (document.activeElement !== other.tabHeaderEl) problems.push(`← → on the tabs went to ${at()}`);
			key('Enter');
			await sleep(80);
			if (workspace.activeLeaf !== other) problems.push('Enter on a tab did not show it');
			if (document.activeElement !== other.tabHeaderEl) problems.push(`Enter on a tab: the keyboard went to ${at()}, not the tab bar`);
			key('ArrowDown');
			await sleep(40);
			const otherBack = other.view.containerEl.querySelector('.view-header-nav button');
			if (document.activeElement !== otherBack) problems.push(`↓ from the chosen tab went to ${at()}`);
			other.detach();
			await sleep(80);
			workspace.setActiveLeaf(leaf, { focus: false });
		}
				// Back with nowhere to go does nothing when pressed.
		back.click();
		await sleep(80);
		if (view.file !== note) problems.push(`Back with nowhere to go opened ${view.file?.path}`);
		// With the Jetty open along the top, ↑ from the tab goes to its search field.
		leaf.tabHeaderEl.focus();
		app.commands.executeCommandById('app:jetty');
		await sleep(150);
		leaf.tabHeaderEl.focus();
		key('ArrowUp');
		await sleep(40);
		if (!document.activeElement?.classList.contains('jetty-input')) problems.push(`with the Jetty open, the tab ↑ went to ${at()}`);
		document.querySelector<HTMLElement>('.jetty-close')?.click();
		await sleep(150);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		leaf.detach();
		await sleep(80);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('properties: the arrows step over the table, never into its YAML; Edit as YAML still shows it, and arrows move in it then', async () => {
		const problems: string[] = [];
		const note = await vault.create('Arrows over properties.md', '---\ncourt: HCA\nyear: 1932\n---\nFirst line\nSecond\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		await sleep(200);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		const key = (el: EventTarget, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
		const table = () => !!view.contentEl.querySelector('.cm-properties .metadata-properties');
		const head = () => cm.state.selection.main.head;
		const body = view.editor.getValue().indexOf('First line');
		cm.focus();
		// Moves that land in the block, or on its edge, as the arrows, Home and Page Up make them.
		for (const [name, from, to] of [['← from the text', body, body - 1], ['↑ from the text', body + 3, 8], ['→ from the start', 0, body - 1], ['↓ from the start', 0, 6]] as const) {
			cm.dispatch({ selection: { anchor: from } });
			cm.dispatch({ selection: { anchor: to }, userEvent: 'select' });
			await sleep(20);
			const want = from === 0 ? body : 0;
			if (!table() || head() !== want) problems.push(`${name}: cursor at ${head()} (wanted ${want}), table drawn ${table()}`);
		}
		// The keys themselves: ← at the text's start goes to the table's Add property, → from the note's start to the text.
		cm.dispatch({ selection: { anchor: body } });
		key(cm.contentDOM, 'ArrowLeft');
		await sleep(30);
		if (!document.activeElement?.classList.contains('metadata-add-button')) problems.push(`← at the text's start went to ${document.activeElement?.className}, cursor ${head()}`);
		cm.focus();
		cm.dispatch({ selection: { anchor: 0 } });
		key(cm.contentDOM, 'ArrowRight');
		await sleep(30);
		if (head() !== body || !table()) problems.push(`→ from the note's start: cursor ${head()}, table ${table()}`);
		key(cm.contentDOM, 'ArrowDown');
		await sleep(30);
		if (cm.state.doc.lineAt(head()).text !== 'Second' || !table()) problems.push(`↓ from the first line: on ${JSON.stringify(cm.state.doc.lineAt(head()).text)}, table ${table()}`);
		// Edit as YAML: the YAML shows, and the arrows move within it.
		view.contentEl.querySelector<HTMLElement>('.metadata-yaml-button')?.click();
		await sleep(30);
		if (table()) problems.push('Edit as YAML left the table drawn');
		key(cm.contentDOM, 'ArrowDown');
		await sleep(30);
		if (table() || cm.state.doc.lineAt(head()).text !== 'year: 1932') problems.push(`↓ in the YAML: on ${JSON.stringify(cm.state.doc.lineAt(head()).text)}, table ${table()}`);
		await workspace.getLeaf(false).openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(note);
		return problems.length === 0 || problems.join('; ');
	});

	await check('properties: ↑ and ← from the line under a heading stop at the heading, then go into the table, never beside it', async () => {
		const problems: string[] = [];
		const leaf = workspace.getLeaf(false);
		const props = '---\ncourt: HCA\nyear: 1932\n---\n';
		// The second heading repeats the note's name, so it is hidden until the cursor is on it.
		for (const [name, heading, gap] of [['plain', '# Facts', ''], ['small', '### Facts', ''], ['repeated', '# Under a heading repeated', ''], ['repeated, then a blank line', '# Under a heading repeated, then a blank line', '\n'], ['blank line', '## Facts', '\n']] as const) {
			const note = await vault.create(`Under a heading ${name}.md`, `${props}${heading}\n${gap}First line\nSecond\n`);
			await leaf.openFile(note);
			const view = leaf.view as MarkdownView;
			const cm = view.editor.cm;
			await until(() => !!view.contentEl.querySelector('.cm-properties .metadata-add-button'), 2000);
			await sleep(60);
			const at = () => (document.activeElement === cm.contentDOM ? JSON.stringify(cm.state.doc.lineAt(cm.state.selection.main.head).text) + ` at ${cm.state.selection.main.head}` : (document.activeElement as HTMLElement | null)?.className ?? 'nothing');
			const first = cm.state.doc.toString().indexOf('First line');
			for (const key of ['ArrowUp', 'ArrowLeft']) {
				cm.focus();
				cm.dispatch({ selection: { anchor: first } });
				await sleep(40);
				const seen: string[] = [];
				for (let i = 0; i < 3 && document.activeElement === cm.contentDOM; i++) {
					// ← goes from the heading's end; its start is the next stop.
					if (key === 'ArrowLeft' && seen.length && cm.state.doc.lineAt(cm.state.selection.main.head).text === heading) cm.dispatch({ selection: { anchor: props.length } });
					press(key);
					await sleep(40);
					seen.push(at());
				}
				const stops = gap ? 2 : 1;
				if (!seen.slice(0, stops).some((t) => t.startsWith(JSON.stringify(heading))) || !seen[seen.length - 1]!.includes('metadata-add-button')) problems.push(`${name}, ${key}: ${seen.join(' → ')}`);
			}
			await leaf.openFile(vault.getFileByPath('Welcome.md')!);
			await sleep(80);
			await vault.delete(note);
		}
		return problems.length === 0 || problems.join('; ');
	});

	await check('properties: a long table shows its first few and "Show more"; the arrows, adding, undo, the heading, the settings and the memory; the same in reading view', async () => {
		const problems: string[] = [];
		const leaf = workspace.getLeaf(false);
		const made = async (name: string, n: number) => vault.create(`${name}.md`, `---\n${Array.from({ length: n }, (_, i) => `p${i}: ${i}\n`).join('')}---\nText\n`);
		const four = await made('Fold four', 4);
		const six = await made('Fold six', 6);
		const view = () => leaf.view as MarkdownView;
		const reading = '.markdown-reading-view .metadata-container';
		const el = (sel: string, where = '.cm-properties') => view().contentEl.querySelector<HTMLElement>(`${where} ${sel}`);
		/** "closed", or the rows that show and what the row under them says. */
		const table = (where = '.cm-properties') => {
			const box = view().contentEl.querySelector<HTMLElement>(where);
			if (!box) return 'none';
			if (box.classList.contains('is-collapsed')) return 'closed';
			const rows = [...box.querySelectorAll<HTMLElement>('.metadata-property')].filter((r) => r.getClientRects().length > 0).length;
			return `${rows} ${el('.metadata-more-button', where)?.textContent ?? ''}`.trim();
		};
		const open = async (f: typeof four) => { await leaf.openFile(f); await until(() => table() !== 'none', 2000); await sleep(40); return table(); };
		const expect = (what: string, got: unknown, want: unknown) => { if (got !== want) problems.push(`${what}: ${String(got)}, not ${String(want)}`); };
		const at = () => {
			const a = document.activeElement as HTMLElement | null;
			return a?.closest<HTMLElement>('.metadata-property')?.dataset.key ?? (['more', 'add'].find((x) => a?.matches(`.metadata-${x}-button`)) ?? (a?.matches('.metadata-toggle') ? 'heading' : a?.className));
		};
		const step = async (key: string, want: string) => { press(key); await sleep(20); expect(`${key} to ${want}`, at(), want); };
		expect('four: one would be left out, so none is', await open(four), '4');
		expect('six', await open(six), '3 Show 3 more');
		// The arrows: up from the text and down again, never onto a row left out.
		const cm = view().editor.cm;
		cm.focus();
		cm.dispatch({ selection: { anchor: cm.state.doc.toString().indexOf('Text') } });
		for (const want of ['add', 'more', 'p2', 'p1']) await step('ArrowUp', want);
		for (const want of ['p2', 'more', 'add']) await step('ArrowDown', want);
		// Removing a shown one brings the next up into the table; undo puts it back.
		await step('ArrowUp', 'more');
		await step('ArrowUp', 'p2');
		press('Delete');
		await sleep(80);
		expect('one removed', `${table()} at ${at()}`, '3 Show 2 more at p3');
		press('z', { mod: true });
		await sleep(80);
		expect('undone', `${table()} at ${at()}`, '3 Show 3 more at p2');
		// The rest, with the keyboard on the first of them; and fewer again.
		el('.metadata-more-button')?.click();
		expect('the rest shown', `${table()} at ${at()}`, '6 Show fewer at p3');
		await open(four);
		expect('six, left open', await open(six), '6 Show fewer');
		el('.metadata-more-button')?.click();
		expect('fewer again', table(), '3 Show 3 more');
		// Adding one opens the table, as it goes at the end; that is not remembered.
		el('.metadata-add-button')?.click();
		await sleep(40);
		expect('adding', `${table()}, name focused ${!!document.activeElement?.closest('.is-new')}`, '7 Show fewer, name focused true');
		press('Escape');
		await sleep(40);
		await open(four);
		expect('six, after adding was given up', await open(six), '3 Show 3 more');
		// The heading closes it whole, and opens it in part.
		el('.metadata-toggle')?.click();
		expect('closed', table(), 'closed');
		await open(four);
		expect('six, left closed', await open(six), 'closed');
		el('.metadata-toggle')?.click();
		expect('opened by its heading', table(), '3 Show 3 more');
		// Reading view shows and changes the same fold.
		await view().setMode('preview');
		expect('reading view, as the editor', table(reading), '3 Show 3 more');
		el('.metadata-more-button', reading)?.click();
		expect('the rest shown in reading view', table(reading), '6 Show fewer');
		await view().setMode('source');
		await sleep(40);
		expect('back in the editor', table(), '6 Show fewer');
		// The settings: the open note follows them.
		await app.setConfig('rememberPropertiesFold', false);
		await sleep(40);
		expect('not remembered', table(), '3 Show 3 more');
		await app.setConfig('foldedPropertiesShown', 1);
		await sleep(40);
		expect('the first one', table(), '1 Show 5 more');
		await app.setConfig('foldedPropertiesShown', 0);
		await sleep(40);
		expect('the heading alone', table(), 'closed');
		el('.metadata-toggle')?.click();
		expect('the heading alone, opened', table(), '6');
		await app.setConfig('foldPropertiesFrom', 0);
		await app.setConfig('foldedPropertiesShown', 3);
		await sleep(40);
		expect('never', table(), '6');
		await app.setConfig('foldPropertiesFrom', 7);
		await sleep(40);
		expect('from seven', table(), '6');
		await app.setConfig('foldPropertiesFrom', 3);
		await app.setConfig('rememberPropertiesFold', true);
		await leaf.openFile(vault.getFileByPath('Welcome.md')!);
		await sleep(80);
		await vault.delete(four);
		await vault.delete(six);
		return problems.length === 0 || problems.join('; ');
	});

	await check('properties: "Add property" at the top of a note, reached from the keyboard (↑ from the text or the table, ↓ from the title)', async () => {
		const problems: string[] = [];
		const note = await vault.create('Add property keys.md', 'First line\nSecond\n');
		// Another note with the same names and other values, so a field reached opens its list of suggestions.
		const other = await vault.create('Add property keys other.md', '---\ncourse: Contracts\nweek: five\nreading: Ch 3\n---\nOther\n');
		await until(() => !!app.metadataCache.getFileCache(other)?.frontmatter, 3000);
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		await sleep(200);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		const key = (el: EventTarget, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
		const add = () => view.contentEl.querySelector<HTMLElement>('.cm-add-property');
		if (!add()) problems.push('no Add property button in a note without properties');
		const titleEl = view.contentEl.querySelector('.inline-title');
		if (titleEl && add() && !(titleEl.compareDocumentPosition(add()!) & Node.DOCUMENT_POSITION_FOLLOWING)) problems.push('Add property is above the title');
		// ↑ from the first line: the button; ↑ again: the title; ↓: the button; ↓: the text.
		view.editor.setCursor({ line: 0, ch: 3 });
		cm.focus();
		key(cm.contentDOM, 'ArrowUp');
		await sleep(30);
		if (document.activeElement !== add()) problems.push(`↑ from the first line went to ${document.activeElement?.className}`);
		key(document.activeElement!, 'ArrowUp');
		await sleep(30);
		const title = view.contentEl.querySelector('textarea.inline-title');
		if (title && document.activeElement !== title) problems.push('↑ from the button did not reach the title');
		if (title) {
			key(title, 'ArrowDown');
			await sleep(30);
			if (document.activeElement !== add()) problems.push('↓ from the title did not reach the button');
		}
		key(document.activeElement!, 'ArrowDown');
		await sleep(30);
		if (document.activeElement !== cm.contentDOM) problems.push('↓ from the button did not return to the text');
		// Pressing it adds a property: the block, and a name field to type in.
		add()?.click();
		await sleep(200);
		if (!view.editor.getValue().startsWith('---\n---\n')) problems.push(`no properties block: ${JSON.stringify(view.editor.getValue().slice(0, 20))}`);
		if (!(document.activeElement instanceof HTMLInputElement && document.activeElement.closest('.cm-properties'))) problems.push('no property name field focused');
		// With properties, the "+ Add property" under the table is the control: ↑ from the line after the properties reaches it.
		view.editor.setValue('---\ncourse: Torts\n---\nBody\n');
		await until(() => view.editor.getValue().startsWith('---\ncourse') && !!view.contentEl.querySelector('.cm-properties .metadata-add-button'), 2000);
		view.editor.setCursor({ line: 3, ch: 1 });
		cm.focus();
		key(cm.contentDOM, 'ArrowUp');
		await sleep(30);
		if (!(document.activeElement as HTMLElement | null)?.matches('.cm-properties .metadata-add-button')) problems.push(`↑ below the properties went to ${(document.activeElement as HTMLElement | null)?.className} (line ${view.editor.getCursor().line}, doc ${JSON.stringify(view.editor.getValue())}, + ${!!view.contentEl.querySelector('.cm-properties .metadata-add-button')})`);
		if (add()) problems.push('the Add property button shows in a note that has properties');
		// Moving through the table: ↑ ↓ go from name to name or value to value, past the first to the title and past the
		// last to "+ Add property"; ← → between name and value. Enter edits, Enter again saves and goes back to moving.
		view.editor.setValue('---\ncourse: Torts\nweek: one\n---\nBody\n');
		view.editor.setCursor({ line: 4, ch: 1 });
		const at = () => document.activeElement as HTMLElement | null;
		const where = () => `${at()?.className} ${at()?.closest<HTMLElement>('.metadata-property')?.dataset.key ?? ''}`;
		const cellOf = (k: string, part: 'key' | 'value') => view.contentEl.querySelector<HTMLElement>(`.cm-properties .metadata-property[data-key="${k}"] .metadata-property-${part}`);
		const valueOf = (k: string) => cellOf(k, 'value')?.querySelector<HTMLInputElement>('input') ?? null;
		const plus = () => view.contentEl.querySelector<HTMLElement>('.cm-properties .metadata-add-row .metadata-add-button');
		const press = async (k: string) => { key(at()!, k); await sleep(60); };
		await until(() => !!valueOf('week'), 2000);
		// (The offscreen window has no focus, so focus() fires no focus event: it is sent here, as a click would.)
		const reach = (el: HTMLElement) => { el.focus(); el.dispatchEvent(new FocusEvent('focus')); };
		cm.focus();
		await press('ArrowUp');
		if (at() !== plus()) problems.push(`↑ from the text went to ${where()}`);
		await press('ArrowUp');
		if (at() !== cellOf('week', 'value')) problems.push(`↑ from the + went to ${where()}, not the last value`);
		await press('ArrowUp');
		if (at() !== cellOf('course', 'value')) problems.push(`↑ from a value went to ${where()}`);
		await press('ArrowUp');
		const head = () => view.contentEl.querySelector<HTMLElement>('.cm-properties .metadata-toggle');
		if (at() !== head()) problems.push(`↑ from the first property went to ${where()}, not the Properties heading`);
		// The heading folds them (Enter, as a button), and ↑ from it goes to the title.
		head()?.click();
		await sleep(60);
		if (!view.contentEl.querySelector('.cm-properties.is-collapsed')) problems.push('the heading reached with ↑ did not fold the properties');
		head()?.click();
		await sleep(60);
		head()?.focus();
		await press('ArrowUp');
		if (!at()?.matches('textarea.inline-title')) problems.push(`↑ from the Properties heading went to ${where()}`);
		await press('ArrowDown');
		if (at() !== head()) problems.push(`↓ from the title went to ${where()}, not the Properties heading`);
		await press('ArrowDown');
		if (at() !== cellOf('course', 'value')) problems.push(`↓ from the Properties heading went to ${where()}`);
		await press('ArrowLeft');
		if (at() !== cellOf('course', 'key')) problems.push(`← from a value went to ${where()}`);
		await press('ArrowDown');
		if (at() !== cellOf('week', 'key')) problems.push(`↓ from a name went to ${where()}`);
		await press('ArrowRight');
		if (at() !== cellOf('week', 'value')) problems.push(`→ from a name went to ${where()}`);
		// Enter edits; in the field ↑ ↓ belong to it (here, its suggestions, from another note); Enter saves and goes back to moving.
		await press('Enter');
		if (at() !== valueOf('week')) problems.push(`Enter on a value went to ${where()}, not its field`);
		reach(valueOf('week')!);
		valueOf('week')!.select();
		document.execCommand('insertText', false, 'two');
		await press('ArrowUp');
		if (at() !== valueOf('week')) problems.push(`↑ while editing left the field for ${where()}`);
		await press('Enter');
		if (!view.editor.getValue().includes('week: two')) problems.push(`Enter did not save the value: ${JSON.stringify(view.editor.getValue())}`);
		if (at() !== cellOf('week', 'value')) problems.push(`Enter in a value went to ${where()}, not back to moving on it`);
		await press('ArrowUp');
		if (at() !== cellOf('course', 'value')) problems.push(`↑ after saving went to ${where()}`);
		// Esc while editing puts the value back; Esc while moving goes to the text.
		await press('Enter');
		valueOf('course')!.select();
		document.execCommand('insertText', false, 'Equity');
		await press('Escape');
		if (at() !== cellOf('course', 'value') || valueOf('course')!.value !== 'Torts') problems.push(`Esc while editing: at ${where()}, value ${valueOf('course')!.value}`);
		// A name: Enter edits it, Enter renames and goes back to moving on it.
		await press('ArrowLeft');
		await press('Enter');
		if (at() !== cellOf('course', 'key')?.querySelector('input')) problems.push(`Enter on a name went to ${where()}`);
		at()!.dispatchEvent(new FocusEvent('focus'));
		(at() as HTMLInputElement).select();
		document.execCommand('insertText', false, 'module');
		await press('Enter');
		await sleep(60);
		if (!view.editor.getValue().includes('module: Torts')) problems.push(`Enter did not rename: ${JSON.stringify(view.editor.getValue())}`);
		if (at() !== cellOf('module', 'key')) problems.push(`renaming went to ${where()}, not back to moving on the name`);
		await press('Escape');
		if (at() !== cm.contentDOM) problems.push(`Esc while moving went to ${where()}, not the text`);
		// "+ Add property": a new property's name, then its value; Enter there goes on to the + for another.
		plus()?.focus();
		await press('ArrowDown');
		if (at() !== cm.contentDOM || view.editor.getCursor().line !== 4) problems.push(`↓ from the + did not reach the text's first line (line ${view.editor.getCursor().line})`);
		plus()?.click();
		await sleep(80);
		if (!at()?.matches('.cm-properties .metadata-property.is-new input')) problems.push('pressing the + did not open a new property row');
		else {
			document.execCommand('insertText', false, 'reading');
			await press('Enter');
			await sleep(80);
			if (at() !== valueOf('reading')) problems.push(`naming a new property went to ${where()}, not its value`);
			else {
				document.execCommand('insertText', false, 'Ch 4');
				await press('Enter');
				await sleep(60);
				if (!view.editor.getValue().includes('reading: Ch 4')) problems.push(`a new property's value was not saved: ${JSON.stringify(view.editor.getValue())}`);
				if (at() !== plus()) problems.push(`Enter in a new property's value went to ${where()}, not the +`);
			}
		}
		// Delete or Backspace on a property removes it and moves to the next (the one above, from the last); ⌘Z brings it back.
		await sleep(600); // (Its own undo step, apart from the edits above.)
		cellOf('week', 'key')?.focus();
		await press('Backspace');
		await sleep(60);
		if (/\nweek:/.test(view.editor.getValue())) problems.push(`Backspace did not remove the property: ${JSON.stringify(view.editor.getValue())}`);
		if (at() !== cellOf('reading', 'key')) problems.push(`removing a property went to ${where()}, not the next name`);
		at()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
		await sleep(120);
		if (!view.editor.getValue().includes('week: two')) problems.push(`Ctrl+Z did not bring the property back: ${JSON.stringify(view.editor.getValue())}`);
		if (at() !== cellOf('week', 'key')) problems.push(`Ctrl+Z went to ${where()}, not the property brought back`);
		await sleep(600);
		cellOf('reading', 'value')?.focus();
		await press('Delete');
		await sleep(60);
		if (view.editor.getValue().includes('reading:')) problems.push(`Delete did not remove the last property: ${JSON.stringify(view.editor.getValue())}`);
		if (at() !== cellOf('week', 'value')) problems.push(`removing the last property went to ${where()}, not the one above`);
		// ← from a name reaches its kind's icon; Enter (a click with no mouse) opens the menu on the kind it is, ↓ and
		// Enter choose another, and the focus comes back to the icon. Then back to Text, as the kind is kept for the name.
		const kindOf = (k: string) => cellOf(k, 'key')?.querySelector<HTMLElement>('.metadata-property-type') ?? null;
		const rowType = (k: string) => cellOf(k, 'key')?.closest<HTMLElement>('.metadata-property')?.dataset.type;
		await press('ArrowLeft');
		await press('ArrowLeft');
		if (at() !== kindOf('week')) problems.push(`← from a name went to ${where()}, not its kind`);
		for (const [move, want] of [['ArrowDown', 'list'], ['ArrowUp', 'text']] as const) {
			kindOf('week')?.click();
			await sleep(40);
			const menuOn = document.activeElement?.closest('.menu') ? document.activeElement as HTMLElement : null;
			if (!menuOn?.matches('.is-checked')) { problems.push(`the kind's menu opened from the keyboard on ${where()}, not the kind it is`); break; }
			key(menuOn, move);
			key(document.activeElement!, 'Enter');
			await until(() => rowType('week') === want && at() === kindOf('week'), 2000);
			if (rowType('week') !== want) problems.push(`choosing a kind from the keyboard left week as ${rowType('week')}, not ${want}`);
			if (at() !== kindOf('week')) problems.push(`choosing a kind went to ${where()}, not back to its icon`);
		}
		kindOf('week')?.click();
		await sleep(40);
		key(document.activeElement!, 'Escape');
		await sleep(40);
		if (document.querySelector('.menu') || at() !== kindOf('week')) problems.push(`Esc in the kind's menu: at ${where()}`);
		await press('ArrowRight');
		if (at() !== cellOf('week', 'key')) problems.push(`→ from a kind went to ${where()}, not its name`);
		// A date and a number edited from the keyboard: each key that changes them must not save (and redraw the
		// table, taking the field away) before Enter.
		view.editor.setValue('---\ndue: 2026-12-01\nweight: 3\n---\nBody\n');
		view.editor.setCursor({ line: 4, ch: 1 });
		await until(() => !!valueOf('weight'), 2000);
		for (const [k, typed, saved] of [['due', '2026-12-05', 'due: 2026-12-05'], ['weight', '4', 'weight: 4']] as const) {
			cellOf(k, 'value')!.focus();
			await press('Enter');
			const field = valueOf(k);
			if (!field || at() !== field) { problems.push(`Enter on the ${k} value went to ${where()}`); continue; }
			key(field, k === 'due' ? '5' : 'ArrowUp');
			field.value = typed;
			field.dispatchEvent(new Event('input', { bubbles: true }));
			field.dispatchEvent(new Event('change', { bubbles: true }));
			await sleep(80);
			if (!field.isConnected || at() !== field) problems.push(`a key in the ${k} field saved it and took the field away (at ${where()})`);
			await press('Enter');
			await sleep(60);
			if (!view.editor.getValue().includes(saved)) problems.push(`Enter did not save the ${k}: ${JSON.stringify(view.editor.getValue())}`);
			if (at() !== cellOf(k, 'value')) problems.push(`Enter in the ${k} field went to ${where()}, not back to moving on it`);
		}
		leaf.detach();
		await sleep(80);
		await vault.delete(note);
		await vault.delete(other);
		return problems.length === 0 || problems.join('; ');
	});

	await check('editor like reading view: properties as a table, the header says where the note is, heading rules, list styles', async () => {
		const problems: string[] = [];
		await vault.createFolder('Props smoke');
		const note = await vault.create('Props smoke/Props smoke.md', '---\ntags: [torts, exam]\ncourt: HCA\n---\n\n# Heading one\n\n- **Bold** in a list and *em*.\n\n**Bold** outside.\n\nEnd\n');
		const broken = await vault.create('Props broken.md', '---\ntags: [unclosed\n---\n\nBody\n');
		const leaf = workspace.getLeaf(false);
		await leaf.openFile(note);
		const view = leaf.view as MarkdownView;
		const cm = view.editor.cm;
		view.editor.setCursor({ line: view.editor.lineCount() - 1, ch: 0 });
		await sleep(150);
		const table = () => view.contentEl.querySelector<HTMLElement>('.cm-properties');
		const shown = () => (view.contentEl.querySelector<HTMLElement>('.cm-content')?.innerText ?? '');
		// V1: a table, no YAML.
		if (!table()) problems.push('no properties table');
		else {
			const keys = Array.from(table()!.querySelectorAll<HTMLInputElement>('.metadata-property-key input')).map((e) => e.value).join(',');
			const values = Array.from(table()!.querySelectorAll<HTMLElement>('.metadata-property-value')).map((e) => {
				const chips = [...e.querySelectorAll('.metadata-chip')].map((c) => c.firstChild?.textContent ?? '');
				return chips.length ? chips.join(', ') : e.querySelector('input')?.value ?? '';
			}).join('|');
			if (keys !== 'tags,court' || values !== 'torts, exam|HCA') problems.push(`table ${keys} = ${values}`);
		}
		if (shown().includes('tags:') || shown().includes('---')) problems.push('YAML shows beside the table');
		table()?.querySelector<HTMLElement>('.metadata-yaml-button')?.click();
		await sleep(100);
		if (table() || !shown().includes('tags: [torts, exam]')) problems.push('"Edit as YAML" did not open the YAML');
		if (cm.state.doc.lineAt(cm.state.selection.main.head).number !== 2) problems.push('the cursor is not on the first property');
		view.editor.setCursor({ line: view.editor.lineCount() - 1, ch: 0 });
		await sleep(100);
		if (!table()) problems.push('the table did not come back');
		// V3: room under the heading and no rule (Underline headings is off by default); bold in a list the colour of bold elsewhere.
		const h1 = view.contentEl.querySelector<HTMLElement>('.cm-line.cm-lp-h1');
		if (!h1) problems.push('the heading line is not marked');
		else {
			const st = getComputedStyle(h1);
			if (parseFloat(st.paddingBottom) < 6) problems.push(`no room under the heading (${st.paddingBottom})`);
			if (parseFloat(st.borderBottomWidth) > 0) problems.push('a rule under the heading, with Underline headings off');
			document.body.addClass('heading-rules');
			if (!(parseFloat(getComputedStyle(h1).borderBottomWidth) > 0)) problems.push('no rule with Underline headings on');
			document.body.removeClass('heading-rules');
		}
		const strong = Array.from(view.contentEl.querySelectorAll<HTMLElement>('.cm-strong')).filter((e) => !e.matches('.cm-formatting') && !e.closest('.cm-lp-hidden'));
		const colours = new Set(strong.map((e) => getComputedStyle(e).color));
		if (strong.length < 2 || colours.size !== 1) problems.push(`bold colours: ${[...colours].join(' / ')} (${strong.length})`);
		// V2: the header band says where the note is; clicking a part shows it in Trove › Files.
		const trail = () => Array.from(leaf.view.containerEl.querySelectorAll('.view-header-crumb')).map((e) => e.textContent).join(' › ');
		if (trail() !== 'Props smoke') problems.push(`header says "${trail()}"`);
		leaf.view.containerEl.querySelector<HTMLElement>('.view-header-crumb')?.click();
		await sleep(150);
		const troveShown = app.jettyOpen && document.querySelector('.jetty-tab[aria-selected="true"]')?.getAttribute('data-plank') === 'core:trove';
		if (!troveShown) problems.push('the header did not show the folder in Trove');
		(app as unknown as { jettyUI?: { close(hide?: boolean): void } }).jettyUI?.close(true);
		// Broken YAML stays as written, so it can be fixed.
		await leaf.openFile(broken);
		view.editor.setCursor({ line: 4, ch: 0 });
		await sleep(150);
		if (table() || !shown().includes('tags: [unclosed')) problems.push('broken YAML was hidden');
		if (trail() !== app.vault.getName()) problems.push(`a note at the top says "${trail()}"`);
		leaf.detach();
		await vault.delete(note);
		await vault.delete(broken);
		const folder = vault.getFolderByPath('Props smoke');
		if (folder) await vault.delete(folder, true);
		return problems.length === 0 || problems.join('; ');
	});
	await check('reading view embeds notes, sections and pictures', async () => {
		const pic = vault.getFiles().find((f) => f.path.startsWith('attachments/Pasted image'))!;
		const file = await vault.create('Embeds.md', `# Embeds\n\n![[Welcome]]\n\n![[Renamed note#Second]]\n\n![[${pic.name}|120]]\n\n![[Embeds]]\n`);
		await workspace.getLeaf(false).openFile(file);
		const view = workspace.getActiveViewOfType(MarkdownView)!;
		await view.setMode('preview');
		const boxes = view.previewEl.querySelectorAll('.markdown-embed');
		const welcome = boxes[0]?.textContent?.includes('A note with a') ?? false;
		const section = boxes[1]?.textContent?.includes('Back to') ?? false;
		const self = boxes[2]?.textContent?.includes('cannot embed itself') ?? false;
		// The note's own picture (Welcome, embedded above, has the earlier one without a width).
		const img = [...view.previewEl.querySelectorAll<HTMLImageElement>('img.image-embed')].find((i) => !i.closest('.markdown-embed'));
		const sized = img?.style.width === '120px';
		await view.setMode('source');
		return (boxes.length === 3 && welcome && section && self && sized) || `boxes=${boxes.length} welcome=${welcome} section=${section} self=${self} sized=${sized} img=${img?.outerHTML.slice(0, 160)} links=${[...view.previewEl.querySelectorAll('a.internal-link')].map((x) => x.outerHTML).join(' ').slice(0, 300)}`;
	});
}
