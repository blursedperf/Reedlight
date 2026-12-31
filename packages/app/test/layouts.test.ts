import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { applyTroveLayout, hasTroveConfigDir, openWelcomeAtStart, writeGenericPlugins, writeWelcomeNote } from '../src/main/trove-layout';
import { welcomeLayoutFile, welcomeNote } from '../src/renderer/welcome-note';
import { GENERIC_PLUGINS, type PlanksConfig, describeTemplate, genericPlanks, parsePlanksConfig, parseTemplates, safeFolders, templateFolders, withTemplate } from '../src/renderer/jetty/planks-model';
import { moveTarget } from '../src/renderer/jetty/drag-paths';

const tmp = mkdtempSync(join(tmpdir(), 'ragstone-layout-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('trove layouts', () => {
	it('Generic: Trove, Daily, Tasks, Flashcards, Properties, Outline and Layout, the rest hidden; it reads back as written', () => {
		const g = genericPlanks();
		expect(g.order).toEqual(['core:trove', 'daily-planner:daily', 'tasks:tasks', 'pomodoro-flashcards:flashcards', 'database:properties', 'core:outline', 'core:layout']);
		expect(g.hidden.sort()).toEqual(['core:authorities', 'core:cite']);
		expect(parsePlanksConfig(JSON.stringify(g))).toEqual(g);
	});
	it('Generic: every built-in plugin is on but the citation ones', () => {
		const plugins = join(__dirname, '../../../plugins');
		const ids = readdirSync(plugins).filter((d) => existsSync(join(plugins, d, 'manifest.json')))
			.map((d) => (JSON.parse(readFileSync(join(plugins, d, 'manifest.json'), 'utf8')) as { id: string }).id);
		expect([...GENERIC_PLUGINS].sort()).toEqual(ids.filter((id) => !['aglc-citations', 'bluebook-citations'].includes(id)).sort());
	});
	it('an order chosen by hand is kept', () => {
		const mine = { ...genericPlanks(), order: ['core:layout', 'custom:files-and-folders', 'core:trove'] };
		expect(parsePlanksConfig(JSON.stringify(mine)).order).toEqual(['core:layout', 'custom:files-and-folders', 'core:trove']);
	});
	it('writes the Generic planks into a new trove, never over planks already there; Legal writes nothing', async () => {
		const generic = join(tmp, 'generic');
		mkdirSync(generic);
		expect(await applyTroveLayout(generic, 'generic')).toBe(true);
		expect(parsePlanksConfig(readFileSync(join(generic, '.ragstone', 'planks.json'), 'utf8'))).toEqual(genericPlanks());
		const own = join(tmp, 'own');
		mkdirSync(join(own, '.ragstone'), { recursive: true });
		writeFileSync(join(own, '.ragstone', 'planks.json'), '{"hidden":["core:cite"]}');
		expect(await applyTroveLayout(own, 'generic')).toBe(false);
		expect(readFileSync(join(own, '.ragstone', 'planks.json'), 'utf8')).toBe('{"hidden":["core:cite"]}');
		const legal = join(tmp, 'legal');
		mkdirSync(legal);
		expect(await applyTroveLayout(legal, 'legal')).toBe(false);
		expect(existsSync(join(legal, '.ragstone'))).toBe(false);
		expect(hasTroveConfigDir(legal)).toBe(false);
		expect(hasTroveConfigDir(generic)).toBe(true);
	});
});

const week: PlanksConfig = {
	planks: [
		{ id: 'week', title: 'My week', elements: [{ type: 'files', folder: 'Torts/Cases' }, { type: 'notes', rule: { kind: 'folder', folder: 'Contracts' } }, { type: 'notes', rule: { kind: 'tag', tag: 'week' } }] },
		{ id: 'all', title: 'Everything', elements: [{ type: 'files', folder: '' }, { type: 'files', folder: 'Torts/Cases' }] },
	],
	order: ['custom:week', 'core:outline'],
	hidden: ['core:cite', 'core:authorities'],
};

describe('the welcome note', () => {
	it('is written into a new trove with no notes, with its date, and never over a note or into a folder of notes', async () => {
		const fresh = join(tmp, 'fresh');
		mkdirSync(join(fresh, '.ragstone'), { recursive: true });
		expect(await writeWelcomeNote(fresh, '2026-12-09')).toBe(true);
		const text = readFileSync(join(fresh, 'Welcome.md'), 'utf8');
		expect(text).toBe(welcomeNote('2026-12-09'));
		expect(text).toMatch(/^---\ntags:\n {2}- getting-started\n[\s\S]*started: 2026-12-09\n---\n\nThis trove is a folder of plain Markdown notes/);
		expect(text).toContain('```base\nviews:');
		expect(await writeWelcomeNote(fresh)).toBe(false);
		const used = join(tmp, 'used');
		mkdirSync(used);
		writeFileSync(join(used, 'Lecture 1.md'), 'mine');
		expect(await writeWelcomeNote(used)).toBe(false);
		expect(existsSync(join(used, 'Welcome.md'))).toBe(false);
	});

	it('is what a new trove opens at, never over a saved layout', async () => {
		const fresh = join(tmp, 'opens');
		mkdirSync(fresh);
		expect(await openWelcomeAtStart(fresh)).toBe(true);
		const layout = JSON.parse(readFileSync(join(fresh, '.ragstone', 'workspace.json'), 'utf8'));
		expect(layout.main.children[0].children[0]).toEqual({ type: 'markdown', state: { file: 'Welcome.md' }, active: true });
		writeFileSync(join(fresh, '.ragstone', 'workspace.json'), '{}');
		expect(await openWelcomeAtStart(fresh)).toBe(false);
		expect(readFileSync(join(fresh, '.ragstone', 'workspace.json'), 'utf8')).toBe('{}');
		expect(JSON.parse(welcomeLayoutFile()).main.type).toBe('split');
	});
});

describe('a new Generic trove', () => {
	it('starts with its plugins turned on, never over a plugins file', async () => {
		const fresh = join(tmp, 'generic-plugins');
		mkdirSync(fresh);
		expect(await writeGenericPlugins(fresh)).toBe(true);
		expect(JSON.parse(readFileSync(join(fresh, '.ragstone', 'plugins.json'), 'utf8'))).toEqual(GENERIC_PLUGINS);
		const old = join(tmp, 'old-plugins');
		mkdirSync(join(old, '.ragstone'), { recursive: true });
		writeFileSync(join(old, '.ragstone', 'plugins.json'), '[]');
		expect(await writeGenericPlugins(old)).toBe(false);
		expect(readFileSync(join(old, '.ragstone', 'plugins.json'), 'utf8')).toBe('[]');
	});
});

describe('trove templates', () => {
	it('reads the setting, leaving out what it does not understand and later names that repeat', () => {
		const list = parseTemplates([{ name: ' Semester ', planks: week }, { name: 'semester', planks: {} }, { name: '' }, null, 'x', { name: 'Bare' }]);
		expect(list.map((t) => t.name)).toEqual(['Semester', 'Bare']);
		expect(list[0]!.planks).toEqual(week);
		expect(list[1]!.planks).toEqual({ planks: [], order: [], hidden: [] });
		expect(parseTemplates(undefined)).toEqual([]);
	});
	it('replaces a template of the same name where it was, or adds one at the end', () => {
		const a = { name: 'A', planks: genericPlanks() };
		const b = { name: 'B', planks: week };
		expect(withTemplate([a, b], { name: 'a', planks: week }).map((t) => [t.name, t.planks === week])).toEqual([['a', true], ['B', true]]);
		expect(withTemplate([a], b).map((t) => t.name)).toEqual(['A', 'B']);
	});
	it("makes the folders its planks show, once each, and only safe ones", () => {
		expect(templateFolders(week)).toEqual(['Torts/Cases', 'Contracts']);
		expect(templateFolders(genericPlanks())).toEqual([]);
		expect(safeFolders(['Torts', '/abs', '../up', 'a/../b', '.ragstone', 'a/.hidden', 'C:\\x', 'a\\b', ' ', 'Torts', 'Week/', 3])).toEqual(['Torts', 'Week']);
	});
	it('says what a template holds', () => {
		expect(describeTemplate({ name: 'S', planks: week })).toBe('Your planks: My week, Everything · 2 hidden · makes 2 folders');
		expect(describeTemplate({ name: 'L', planks: { planks: [], order: [], hidden: [] } })).toBe('The built-in planks');
	});
	it("writes a template's planks and folders into a new trove, never over planks already there", async () => {
		const dir = join(tmp, 'template');
		mkdirSync(dir);
		expect(await applyTroveLayout(dir, { planks: JSON.stringify({ ...week, extra: 1 }), folders: ['Torts/Cases', 'Contracts', '../outside', '.ragstone/x'] })).toBe(true);
		expect(parsePlanksConfig(readFileSync(join(dir, '.ragstone', 'planks.json'), 'utf8'))).toEqual(week);
		expect(existsSync(join(dir, 'Torts', 'Cases')) && existsSync(join(dir, 'Contracts'))).toBe(true);
		expect(existsSync(join(tmp, 'outside')) || existsSync(join(dir, '.ragstone', 'x'))).toBe(false);
		const own = join(tmp, 'own-template');
		mkdirSync(join(own, '.ragstone'), { recursive: true });
		writeFileSync(join(own, '.ragstone', 'planks.json'), '{}');
		expect(await applyTroveLayout(own, { planks: JSON.stringify(week), folders: ['Torts'] })).toBe(false);
		expect(existsSync(join(own, 'Torts'))).toBe(false);
		expect(await applyTroveLayout(join(tmp, 'none'), null as never)).toBe(false);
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
