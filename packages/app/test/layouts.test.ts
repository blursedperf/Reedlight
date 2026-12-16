import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { applyHomebaseLayout, hasHomebaseConfigDir, openWelcomeAtStart, writeGenericPlugins, writeWelcomeNote } from '../src/main/homebase-layout';
import { welcomeLayoutFile, welcomeNote } from '../src/renderer/welcome-note';
import { type PanelsConfig, describeTemplate, genericPanels, parsePanelsConfig, parseTemplates, safeFolders, templateFolders, withTemplate } from '../src/renderer/docket/panels-model';
import { moveTarget } from '../src/renderer/docket/drag-paths';

const tmp = mkdtempSync(join(tmpdir(), 'fen-layout-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('homebase layouts', () => {
	it('Generic: Pond first, then Files and Folders and Layout, the rest hidden; it reads back as written', () => {
		const g = genericPanels();
		expect(g.order).toEqual(['core:homebase', 'custom:files-and-folders', 'core:layout']);
		expect(g.hidden.sort()).toEqual(['core:authorities', 'core:cite', 'core:outline', 'core:subjects']);
		expect(parsePanelsConfig(JSON.stringify(g))).toEqual(g);
	});
	it('a pond still in the old Generic order gets Pond first; an order chosen by hand is kept', () => {
		const old = { ...genericPanels(), order: ['custom:files-and-folders', 'core:homebase', 'core:layout'] };
		expect(parsePanelsConfig(JSON.stringify(old)).order).toEqual(['core:homebase', 'custom:files-and-folders', 'core:layout']);
		const mine = { ...genericPanels(), order: ['core:layout', 'custom:files-and-folders', 'core:homebase'] };
		expect(parsePanelsConfig(JSON.stringify(mine)).order).toEqual(['core:layout', 'custom:files-and-folders', 'core:homebase']);
	});
	it('writes the Generic panels into a new homebase, never over panels already there; Legal writes nothing', async () => {
		const generic = join(tmp, 'generic');
		mkdirSync(generic);
		expect(await applyHomebaseLayout(generic, 'generic')).toBe(true);
		expect(parsePanelsConfig(readFileSync(join(generic, '.fen', 'panels.json'), 'utf8'))).toEqual(genericPanels());
		const own = join(tmp, 'own');
		mkdirSync(join(own, '.fen'), { recursive: true });
		writeFileSync(join(own, '.fen', 'panels.json'), '{"hidden":["core:cite"]}');
		expect(await applyHomebaseLayout(own, 'generic')).toBe(false);
		expect(readFileSync(join(own, '.fen', 'panels.json'), 'utf8')).toBe('{"hidden":["core:cite"]}');
		const legal = join(tmp, 'legal');
		mkdirSync(legal);
		expect(await applyHomebaseLayout(legal, 'legal')).toBe(false);
		expect(existsSync(join(legal, '.fen'))).toBe(false);
		expect(hasHomebaseConfigDir(legal)).toBe(false);
		expect(hasHomebaseConfigDir(generic)).toBe(true);
	});
});

const week: PanelsConfig = {
	panels: [
		{ id: 'week', title: 'My week', elements: [{ type: 'files', folder: 'Torts/Cases' }, { type: 'notes', rule: { kind: 'folder', folder: 'Contracts' } }, { type: 'notes', rule: { kind: 'tag', tag: 'week' } }] },
		{ id: 'all', title: 'Everything', elements: [{ type: 'files', folder: '' }, { type: 'files', folder: 'Torts/Cases' }] },
	],
	order: ['custom:week', 'core:outline'],
	hidden: ['core:cite', 'core:subjects'],
};

describe('the welcome note', () => {
	it('is written into a new pond with no notes, with its date, and never over a note or into a folder of notes', async () => {
		const fresh = join(tmp, 'fresh');
		mkdirSync(join(fresh, '.fen'), { recursive: true });
		expect(await writeWelcomeNote(fresh, '2026-12-09')).toBe(true);
		const text = readFileSync(join(fresh, 'Welcome.md'), 'utf8');
		expect(text).toBe(welcomeNote('2026-12-09'));
		expect(text).toMatch(/^---\ntags:\n {2}- getting-started\n[\s\S]*started: 2026-12-09\n---\n\nThis pond is a folder of plain Markdown notes/);
		expect(text).toContain('```base\nviews:');
		expect(await writeWelcomeNote(fresh)).toBe(false);
		const used = join(tmp, 'used');
		mkdirSync(used);
		writeFileSync(join(used, 'Lecture 1.md'), 'mine');
		expect(await writeWelcomeNote(used)).toBe(false);
		expect(existsSync(join(used, 'Welcome.md'))).toBe(false);
	});

	it('is what a new pond opens at, never over a saved layout', async () => {
		const fresh = join(tmp, 'opens');
		mkdirSync(fresh);
		expect(await openWelcomeAtStart(fresh)).toBe(true);
		const layout = JSON.parse(readFileSync(join(fresh, '.fen', 'workspace.json'), 'utf8'));
		expect(layout.main.children[0].children[0]).toEqual({ type: 'markdown', state: { file: 'Welcome.md' }, active: true });
		writeFileSync(join(fresh, '.fen', 'workspace.json'), '{}');
		expect(await openWelcomeAtStart(fresh)).toBe(false);
		expect(readFileSync(join(fresh, '.fen', 'workspace.json'), 'utf8')).toBe('{}');
		expect(JSON.parse(welcomeLayoutFile()).main.type).toBe('split');
	});
});

describe('a new Generic pond', () => {
	it('starts with Tasks and Daily Planner turned on, never over a plugins file', async () => {
		const fresh = join(tmp, 'generic-plugins');
		mkdirSync(fresh);
		expect(await writeGenericPlugins(fresh)).toBe(true);
		expect(JSON.parse(readFileSync(join(fresh, '.fen', 'plugins.json'), 'utf8'))).toEqual(['task-docket', 'daily-planner']);
		const old = join(tmp, 'old-plugins');
		mkdirSync(join(old, '.fen'), { recursive: true });
		writeFileSync(join(old, '.fen', 'plugins.json'), '[]');
		expect(await writeGenericPlugins(old)).toBe(false);
		expect(readFileSync(join(old, '.fen', 'plugins.json'), 'utf8')).toBe('[]');
	});
});

describe('homebase templates', () => {
	it('reads the setting, leaving out what it does not understand and later names that repeat', () => {
		const list = parseTemplates([{ name: ' Semester ', panels: week }, { name: 'semester', panels: {} }, { name: '' }, null, 'x', { name: 'Bare' }]);
		expect(list.map((t) => t.name)).toEqual(['Semester', 'Bare']);
		expect(list[0]!.panels).toEqual(week);
		expect(list[1]!.panels).toEqual({ panels: [], order: [], hidden: [] });
		expect(parseTemplates(undefined)).toEqual([]);
	});
	it('replaces a template of the same name where it was, or adds one at the end', () => {
		const a = { name: 'A', panels: genericPanels() };
		const b = { name: 'B', panels: week };
		expect(withTemplate([a, b], { name: 'a', panels: week }).map((t) => [t.name, t.panels === week])).toEqual([['a', true], ['B', true]]);
		expect(withTemplate([a], b).map((t) => t.name)).toEqual(['A', 'B']);
	});
	it("makes the folders its panels show, once each, and only safe ones", () => {
		expect(templateFolders(week)).toEqual(['Torts/Cases', 'Contracts']);
		expect(templateFolders(genericPanels())).toEqual([]);
		expect(safeFolders(['Torts', '/abs', '../up', 'a/../b', '.fen', 'a/.hidden', 'C:\\x', 'a\\b', ' ', 'Torts', 'Week/', 3])).toEqual(['Torts', 'Week']);
	});
	it('says what a template holds', () => {
		expect(describeTemplate({ name: 'S', panels: week })).toBe('Your planks: My week, Everything · 2 hidden · makes 2 folders');
		expect(describeTemplate({ name: 'L', panels: { panels: [], order: [], hidden: [] } })).toBe('The built-in planks');
	});
	it("writes a template's panels and folders into a new homebase, never over panels already there", async () => {
		const dir = join(tmp, 'template');
		mkdirSync(dir);
		expect(await applyHomebaseLayout(dir, { panels: JSON.stringify({ ...week, extra: 1 }), folders: ['Torts/Cases', 'Contracts', '../outside', '.fen/x'] })).toBe(true);
		expect(parsePanelsConfig(readFileSync(join(dir, '.fen', 'panels.json'), 'utf8'))).toEqual(week);
		expect(existsSync(join(dir, 'Torts', 'Cases')) && existsSync(join(dir, 'Contracts'))).toBe(true);
		expect(existsSync(join(tmp, 'outside')) || existsSync(join(dir, '.fen', 'x'))).toBe(false);
		const own = join(tmp, 'own-template');
		mkdirSync(join(own, '.fen'), { recursive: true });
		writeFileSync(join(own, '.fen', 'panels.json'), '{}');
		expect(await applyHomebaseLayout(own, { panels: JSON.stringify(week), folders: ['Torts'] })).toBe(false);
		expect(existsSync(join(own, 'Torts'))).toBe(false);
		expect(await applyHomebaseLayout(join(tmp, 'none'), null as never)).toBe(false);
	});
});

describe('dropping files and folders', () => {
	it('moves into the folder dropped on, or to the top', () => {
		expect(moveTarget('Week 3.md', false, 'Torts')).toEqual({ to: 'Torts/Week 3.md' });
		expect(moveTarget('Torts/Week 3.md', false, '')).toEqual({ to: 'Week 3.md' });
		expect(moveTarget('Torts/Negligence', true, 'Contracts')).toEqual({ to: 'Contracts/Negligence' });
	});
	it('does nothing where it already is, and refuses a folder into itself', () => {
		expect(moveTarget('Torts/Week 3.md', false, 'Torts')).toBeNull();
		expect(moveTarget('Torts', true, 'Torts')).toEqual({ refuse: 'A folder cannot go inside itself.' });
		expect(moveTarget('Torts', true, 'Torts/Negligence')).toEqual({ refuse: 'A folder cannot go inside itself.' });
		expect(moveTarget('Torts', true, 'Torts two')).toEqual({ to: 'Torts two/Torts' });
	});
});
