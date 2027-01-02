import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { applyTroveLayout, hasTroveConfigDir, openStarterAtStart, openWelcomeAtStart, writeGenericPlugins, writeLayoutPlugins, writeStarterNotes, writeWelcomeNote } from '../src/main/trove-layout';
import { AGLC4_PREVIEW_VIEW, BLUEBOOK_PREVIEW_VIEW, CONTRACT_ASSIGNMENT_NAME, aglc4ContractAssignment, bluebookContractAssignment, layoutWorkspaceFile } from '../src/renderer/starter-notes';
import { welcomeLayoutFile, welcomeNote } from '../src/renderer/welcome-note';
import { GENERIC_PLUGINS, LEGAL_AGLC4_PLUGINS, LEGAL_BLUEBOOK_PLUGINS, type PlanksConfig, describeTemplate, genericPlanks, parsePlanksConfig, parseTemplates, safeFolders, templateFolders, withTemplate } from '../src/renderer/jetty/planks-model';
import { moveTarget } from '../src/renderer/jetty/drag-paths';

const tmp = mkdtempSync(join(tmpdir(), 'ragstone-layout-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('trove layouts', () => {
	it('Generic: all planks visible with none hidden; it reads back as written', () => {
		const g = genericPlanks();
		expect(g.order).toEqual(['core:trove', 'daily-planner:daily', 'tasks:tasks', 'pomodoro-flashcards:flashcards', 'database:properties', 'core:outline', 'core:authorities', 'core:cite', 'core:layout']);
		expect(g.hidden).toEqual([]);
		expect(parsePlanksConfig(JSON.stringify(g))).toEqual(g);
	});
	it('Generic, Legal (AGLC4) and Legal (Bluebook): exact built-in plugins active', () => {
		const plugins = join(__dirname, '../../../plugins');
		const ids = readdirSync(plugins).filter((d) => existsSync(join(plugins, d, 'manifest.json')))
			.map((d) => (JSON.parse(readFileSync(join(plugins, d, 'manifest.json'), 'utf8')) as { id: string }).id);
		expect([...GENERIC_PLUGINS].sort()).toEqual(ids.filter((id) => !['aglc-citations', 'bluebook-citations'].includes(id)).sort());
		expect([...LEGAL_AGLC4_PLUGINS].sort()).toEqual(ids.filter((id) => id !== 'bluebook-citations').sort());
		expect([...LEGAL_BLUEBOOK_PLUGINS].sort()).toEqual(ids.filter((id) => id !== 'aglc-citations').sort());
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
		expect(await applyTroveLayout(legal, 'legal-aglc4')).toBe(false);
		expect(await applyTroveLayout(legal, 'legal-bluebook')).toBe(false);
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

	it('writes jurisdiction-specific contract law assignments and opens them beside their Word preview pane for Legal (AGLC4) and Legal (Bluebook)', async () => {
		for (const [layout, preview, expectedText, expectedBody] of [
			['legal-aglc4', AGLC4_PREVIEW_VIEW, aglc4ContractAssignment('2026-12-09'), 'aglc: true'],
			['legal-bluebook', BLUEBOOK_PREVIEW_VIEW, bluebookContractAssignment('2026-12-09'), 'bluebook: true'],
		] as const) {
			const dir = join(tmp, `starter-${layout}`);
			mkdirSync(dir);
			expect(await writeStarterNotes(dir, layout, '2026-12-09')).toBe(true);
			expect(readFileSync(join(dir, 'Welcome.md'), 'utf8')).toBe(welcomeNote('2026-12-09'));
			const assignment = readFileSync(join(dir, CONTRACT_ASSIGNMENT_NAME), 'utf8');
			expect(assignment).toBe(expectedText);
			expect(assignment).toContain(expectedBody);
			expect(await openStarterAtStart(dir, layout)).toBe(true);
			const ws = JSON.parse(readFileSync(join(dir, '.ragstone', 'workspace.json'), 'utf8'));
			expect(ws).toEqual(JSON.parse(layoutWorkspaceFile(layout)));
			expect(ws.main.direction).toBe('vertical');
			expect(ws.main.children).toHaveLength(2);
			expect(ws.main.children[0].children[0]).toEqual({ type: 'markdown', state: { file: CONTRACT_ASSIGNMENT_NAME }, active: true });
			expect(ws.main.children[1].children[0]).toEqual({ type: preview });
			// Existing folder with notes is left untouched.
			expect(await writeStarterNotes(dir, layout, '2026-12-09')).toBe(false);
		}
	});
});

describe('starting plugins by layout', () => {
	it('writes Generic, Legal (AGLC4) and Legal (Bluebook) plugins, and never overwrites plugins.json', async () => {
		const fresh = join(tmp, 'generic-plugins');
		mkdirSync(fresh);
		expect(await writeGenericPlugins(fresh)).toBe(true);
		expect(JSON.parse(readFileSync(join(fresh, '.ragstone', 'plugins.json'), 'utf8'))).toEqual(GENERIC_PLUGINS);
		const aglc = join(tmp, 'legal-aglc4-plugins');
		mkdirSync(aglc);
		expect(await writeLayoutPlugins(aglc, 'legal-aglc4')).toBe(true);
		expect(JSON.parse(readFileSync(join(aglc, '.ragstone', 'plugins.json'), 'utf8'))).toEqual(LEGAL_AGLC4_PLUGINS);
		const bluebook = join(tmp, 'legal-bluebook-plugins');
		mkdirSync(bluebook);
		expect(await writeLayoutPlugins(bluebook, 'legal-bluebook')).toBe(true);
		expect(JSON.parse(readFileSync(join(bluebook, '.ragstone', 'plugins.json'), 'utf8'))).toEqual(LEGAL_BLUEBOOK_PLUGINS);
		const old = join(tmp, 'old-plugins');
		mkdirSync(join(old, '.ragstone'), { recursive: true });
		writeFileSync(join(old, '.ragstone', 'plugins.json'), '[]');
		expect(await writeGenericPlugins(old)).toBe(false);
		expect(await writeLayoutPlugins(old, 'legal-aglc4')).toBe(false);
		expect(await writeLayoutPlugins(old, 'legal-bluebook')).toBe(false);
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
