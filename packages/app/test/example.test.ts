import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error: a build script in plain JavaScript
import { buildExample, lectureWav, readingPdf, samplePng } from '../example/build.mjs';
import { parse as parseYaml } from 'yaml';
import { fillExampleDates, fillExamplePath } from '../../api/src/example-dates';
// @ts-expect-error: a build script in plain JavaScript
import { convertPage, guideNotes, headings, readSidebar, sitePath, slugify, unwrap, WEBSITE } from '../example/guide.mjs';
import { analyseDocument } from '../../../plugins/bluebook/src/bluebook/document';
import { noteEnabled as bluebookIn } from '../../../plugins/bluebook/src/scope';
import { DEFAULT_SETTINGS as BLUEBOOK_DEFAULTS } from '../../../plugins/bluebook/src/settings';
import { readBase, run } from '../../../plugins/database/src/base';
import type { Row } from '../../../plugins/database/src/expr';
import { EXAMPLE_MARKER, EXAMPLE_NAME, exampleVersion, installExample } from '../src/main/example';

const tmp = mkdtempSync(join(tmpdir(), 'reedlight-example-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

function files(dir: string, root = dir, out: string[] = []): string[] {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) files(p, root, out);
		else out.push(relative(root, p).split('\\').join('/'));
	}
	return out;
}

describe('the example trove', async () => {
	const out = join(tmp, 'built');
	await buildExample(out);
	const all = files(out);
	const notes = all.filter((f) => f.endsWith('.md'));

	it('has its notes, its sample recording and reading, and the files that mark and lay it out', () => {
		for (const f of ['Start here.md', 'Biology/Cells/Photosynthesis.md', 'Biology/Cells/Week 3 lecture.wav',
			'History/Industrial Revolution/Steam and the factory (sample reading).pdf', 'attachments/Sample picture.png', 'Tasks.md',
			'Reading list/Books.base', 'Assignments/Assignments.base', 'Law/Cases.base', 'Law/Torts/Donoghue v Stevenson.md',
			'.reedlight/example.json', '.reedlight/workspace.json', '.reedlight/plugins.json', '.reedlight/types.json']) {
			expect(all, f).toContain(f);
		}
	});

	it('links only to things that are in it', () => {
		const resolve = (target: string) => {
			const want = /\.[a-z0-9]+$/i.test(target) && !target.endsWith('.md') ? target : `${target.replace(/\.md$/, '')}.md`;
			return all.some((f) => f === want || f.endsWith(`/${want}`));
		};
		const broken: string[] = [];
		// A link to a note not written yet, on purpose: clicking it makes the note.
		const missing = new Set(['A note to write later']);
		for (const n of notes) {
			// Code is not links: blocks and inline code are left out.
			const text = readFileSync(join(out, n), 'utf8').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
			for (const m of text.matchAll(/!?\[\[([^\]|#^]+)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]/g)) if (!missing.has(m[1]!.trim()) && !resolve(m[1]!.trim())) broken.push(`${n}: ${m[0]}`);
		}
		expect(broken).toEqual([]);
	});

	// The example as it is once opened: its dates filled in from a fixed day, so the views below are the same every run.
	const today = new Date(2026, 11, 9);
	const filled = (f: string) => fillExampleDates(readFileSync(join(out, f), 'utf8'), today);
	const frontmatter = (text: string) => { const m = /^---\n([\s\S]*?)\n---\n/.exec(text); return m ? parseYaml(m[1]!) as Record<string, unknown> : {}; };

	it("fills every example date, and every note's properties are valid YAML once filled", () => {
		for (const f of all.filter((n) => n.endsWith('.md') || n.endsWith('.base'))) {
			const text = filled(f);
			expect(text, f).not.toContain('{{example-date');
			if (f.endsWith('.base')) expect(() => parseYaml(text), f).not.toThrow();
			else expect(() => frontmatter(text), f).not.toThrow();
		}
		expect(frontmatter(filled('Law/Torts/Caparo Industries v Dickman.md')).review).toBe('2026-12-09');
		expect(frontmatter(filled('Reedlight tour/Properties.md')).due).toBe('2026-12-16');
	});

	it('has databases whose views show the notes they say they do', () => {
		const rows: Row[] = notes.map((path) => {
			const props = frontmatter(filled(path));
			const name = path.replace(/^.*\//, '').replace(/\.md$/, '');
			const tags = Array.isArray(props.tags) ? props.tags.map(String) : [];
			return { path, name, folder: path.includes('/') ? path.replace(/\/[^/]*$/, '') : '', ext: 'md', mtime: 0, ctime: 0, size: 0, tags, links: [], props };
		});
		const view = (file: string, name: string) => {
			const base = readBase(parseYaml(filled(file)));
			const result = run(base, base.views.find((v) => v.name === name)!, rows);
			expect(result.error, `${file} › ${name}`).toBeFalsy();
			return result.groups.map((g) => `${g.label}: ${g.rows.map((r) => r.name).join(', ')}`);
		};
		expect(view('Reading list/Books.base', 'By status').map((g) => g.split(':')[0])).toEqual(['Finished', 'Reading', 'To read']);
		expect(view('Reading list/Books.base', 'To read')).toEqual([': On the Origin of Species, Silent Spring']);
		expect(view('Reading list/Books.base', 'Five stars')).toEqual([': Pride and Prejudice, The Left Hand of Darkness']);
		expect(view('Reading list/Books.base', 'By genre').map((g) => g.split(':')[0])).toEqual(['classic', 'non-fiction', 'novel', 'science', 'science fiction']);
		expect(view('Assignments/Assignments.base', 'Due soonest')).toEqual([': Biology lab report, Negligence essay, History essay']);
		expect(view('Law/Cases.base', 'To brief')).toEqual([': Caparo Industries v Dickman']);
		expect(view('Law/Cases.base', 'By court').map((g) => g.split(':')[0])).toEqual(['High Court of Australia', 'House of Lords']);
	});

	it('has a sample picture that is a PNG', () => {
		const png = samplePng();
		expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
		expect(png.toString('latin1', 12, 16)).toBe('IHDR');
	});

	it('has daily notes for yesterday, today and tomorrow, named for their dates once opened', () => {
		const daily = all.filter((f) => f.startsWith('Daily/')).sort();
		expect(daily).toEqual(['Daily/{{example-date+0}}.md', 'Daily/{{example-date+1}}.md', 'Daily/{{example-date-1}}.md']);
		expect(daily.map((f) => fillExamplePath(f, today)).sort()).toEqual(['Daily/2026-12-08.md', 'Daily/2026-12-09.md', 'Daily/2026-12-10.md']);
		expect(frontmatter(filled('Daily/{{example-date+0}}.md')).date).toBe('2026-12-09');
	});

	it('has a US memo that Bluebook checks, with one mistake made on purpose, which AGLC4 and Bluebook each keep to', () => {
		const path = 'Law/United States/Equal protection memo.md';
		const memo = filled(path);
		expect(frontmatter(memo).aglc).toBe(false);
		const issues = analyseDocument(memo, { mode: 'bluepages', emphasis: 'italic', checkInline: true }).issues;
		expect(issues.map((i) => [i.severity, memo.slice(i.from, i.to)])).toEqual([['error', 'v']]);
		const settings = { ...BLUEBOOK_DEFAULTS, ...JSON.parse(readFileSync(join(out, '.reedlight/plugins/bluebook-citations/data.json'), 'utf8')) };
		expect(bluebookIn(path, memo, settings)).toBe(true);
		expect(bluebookIn('Law/Negligence essay.md', filled('Law/Negligence essay.md'), settings)).toBe(false);
		const on = JSON.parse(readFileSync(join(out, '.reedlight/plugins.json'), 'utf8'));
		expect(on).toEqual(expect.arrayContaining(['aglc-citations', 'bluebook-citations', 'tasks', 'daily-planner', 'pomodoro-flashcards', 'whole-tree-search', 'database']));
	});

	it("has the website's guide, every page in the website's order, its section links pointing at headings that exist", async () => {
		const { notes: guide, pictures } = await guideNotes();
		expect(guide[0].name).toBe('Reedlight guide');
		// Reedlight shows a note's name as its title: no page repeats it as a heading.
		for (const g of guide) expect(g.text.startsWith('# '), g.name).toBe(false);
		for (const g of guide) expect(all, g.name).toContain(`Reedlight guide/${g.name}.md`);
		for (const p of pictures) expect(all, p).toContain(`Reedlight guide/pictures/${p}`);
		expect(guide.map((g: { name: string }) => g.name)).toEqual(expect.arrayContaining(['02 Getting started', '12 Daily planner', '17 Bluebook citations']));
		const byName = new Map<string, string>(guide.map((g: { name: string; text: string }) => [g.name, g.text]));
		const broken: string[] = [];
		for (const g of guide) {
			const text = g.text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
			for (const m of text.matchAll(/\[\[([^\]|#]+)#([^\]|]+)/g)) {
				const target = byName.get(m[1]);
				const found = target && [...headings(target).values()].some((h) => h.trim().toLowerCase() === m[2].trim().toLowerCase());
				if (!found) broken.push(`${g.name}: ${m[0]}`);
			}
			for (const bad of ['{.shot}', '/screenshots/', '](./', '](/guide', '<div', ':::'].filter((b) => text.includes(b) && !(b === ':::' && /Estoppel :::/.test(text)))) broken.push(`${g.name}: ${bad}`);
		}
		expect(broken).toEqual([]);
	});

	it('puts the Daily plank after Trove, then Tasks', () => {
		expect(JSON.parse(readFileSync(join(out, '.reedlight/planks.json'), 'utf8')).order.slice(0, 3)).toEqual(['core:trove', 'daily-planner:daily', 'tasks:tasks']);
	});

	it('opens on notes that exist', () => {
		const layout = readFileSync(join(out, '.reedlight/workspace.json'), 'utf8');
		for (const m of layout.matchAll(/"file": "([^"]+)"/g)) expect(all, m[1]).toContain(m[1]);
	});

	it('has a 3-page reading labelled from 101, and an 80-second recording', () => {
		const pdf = readingPdf().toString('latin1');
		expect(pdf.startsWith('%PDF-1.4')).toBe(true);
		expect(pdf).toContain('/Count 3');
		expect(pdf).toContain('/St 101');
		const xref = Number(/startxref\n(\d+)/.exec(pdf)![1]);
		expect(pdf.slice(xref, xref + 4)).toBe('xref');
		const wav = lectureWav();
		expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
		expect(wav.readUInt32LE(40)).toBe(80 * 8000);
	});
});

describe('installExample', () => {
	const source = join(tmp, 'source');
	mkdirSync(join(source, '.reedlight'), { recursive: true });
	writeFileSync(join(source, EXAMPLE_MARKER), JSON.stringify({ version: 3 }));
	writeFileSync(join(source, 'Start here.md'), 'Hello');

	it('copies the example into a folder of its own, then opens that copy again as it is', async () => {
		const docs = join(tmp, 'docs1');
		const first = await installExample(source, docs);
		expect(first).toBe(join(docs, EXAMPLE_NAME));
		writeFileSync(join(first, 'Start here.md'), 'Changed by the user');
		const again = await installExample(source, docs);
		expect(again).toBe(first);
		expect(readFileSync(join(first, 'Start here.md'), 'utf8')).toBe('Changed by the user');
	});

	it('leaves a folder of the same name that is not the example alone', async () => {
		const docs = join(tmp, 'docs2');
		mkdirSync(join(docs, EXAMPLE_NAME), { recursive: true });
		writeFileSync(join(docs, EXAMPLE_NAME, 'mine.md'), 'mine');
		const dest = await installExample(source, docs);
		expect(dest).toBe(join(docs, `${EXAMPLE_NAME} 2`));
		expect(readdirSync(join(docs, EXAMPLE_NAME))).toEqual(['mine.md']);
		expect(existsSync(join(dest, 'Start here.md'))).toBe(true);
	});

	it('leaves an older example alone and copies the new one beside it', async () => {
		expect(await exampleVersion(source)).toBeGreaterThan(1);
		const docs = join(tmp, 'docs5');
		mkdirSync(join(docs, EXAMPLE_NAME, '.reedlight'), { recursive: true });
		writeFileSync(join(docs, EXAMPLE_NAME, EXAMPLE_MARKER), '{}');
		writeFileSync(join(docs, EXAMPLE_NAME, 'Start here.md'), 'The old example');
		const dest = await installExample(source, docs);
		expect(dest).toBe(join(docs, `${EXAMPLE_NAME} 2`));
		expect(readFileSync(join(docs, EXAMPLE_NAME, 'Start here.md'), 'utf8')).toBe('The old example');
		expect(readFileSync(join(dest, 'Start here.md'), 'utf8')).not.toBe('The old example');
		expect(await installExample(source, docs)).toBe(dest);
	});

	it('refuses a source that is not the example', async () => {
		await expect(installExample(join(tmp, 'nowhere'), join(tmp, 'docs3'))).rejects.toThrow(/missing/);
	});
});

describe('the guide, from the website', () => {
	it('reads the sidebar in order, and its anchors as VitePress makes them', () => {
		const config = `sidebar: [ { text: 'Start', items: [ { text: 'Why Reedlight', link: '/why' }, ] }, { text: 'Using', items: [ { text: 'The Jetty', link: '/guide/jetty' } ] } ]`;
		expect(readSidebar(config)).toEqual([
			{ title: 'Start', pages: [{ title: 'Why Reedlight', path: '/why' }] },
			{ title: 'Using', pages: [{ title: 'The Jetty', path: '/guide/jetty' }] },
		]);
		expect(slugify('Your notes on your Mac and iPhone (iCloud Drive)')).toBe('your-notes-on-your-mac-and-iphone-icloud-drive');
		expect(slugify('The / menu')).toBe('the-menu');
		expect(sitePath('./troves#a', '/guide/jetty')).toEqual({ path: '/guide/troves', hash: 'a' });
		expect(sitePath('/why', '/guide/jetty')).toEqual({ path: '/why', hash: '' });
		expect(sitePath('../download#checking', '/guide/jetty')).toEqual({ path: '/download', hash: 'checking' });
		expect(sitePath('#here', '/guide/jetty')).toEqual({ path: '/guide/jetty', hash: 'here' });
		expect(sitePath('https://example.com', '/guide/jetty')).toBeNull();
	});

	it('joins wrapped lines, but not lists, tables, headings or code', () => {
		expect(unwrap('One\ntwo.\n\n- A\n  b\n- C\n\n| x |\n| y |\n# H\ntext\n```\na\nb\n```')).toBe('One two.\n\n- A b\n- C\n\n| x |\n| y |\n# H\ntext\n```\na\nb\n```');
	});

	it('makes links note links, pictures embeds and boxes quotes, and keeps code and pages it does not have as they are', () => {
		const pages = new Map([
			['/guide/troves', { note: '06 Troves and stashes', headings: new Map([['the-trove-plank', 'The **Trove** plank']]) }],
		]);
		const pictures = new Set<string>();
		const page = [
			'See [troves](./troves), [the plank](./troves#the-trove-plank) and [downloads](/download#checking).',
			'',
			'Type `[x](./troves)` to link.',
			'',
			'![The plank](/screenshots/32-jetty-trove.png){.shot}',
			'',
			'::: tip Try it',
			'Press **⌘J**.',
			':::',
			'',
			'::: v-pre',
			'`{{date}}` is filled in.',
			':::',
			'',
			'<div class="shots">',
			'',
			'```markdown',
			'[x](./troves)',
			'```',
		].join('\n');
		expect(convertPage(page, '/guide/jetty', pages, pictures)).toBe([
			`See [[06 Troves and stashes|troves]], [[06 Troves and stashes#The **Trove** plank|the plank]] and [downloads](${WEBSITE}/download#checking).`,
			'',
			'Type `[x](./troves)` to link.',
			'',
			'![[32-jetty-trove.png]]',
			'',
			'> **Try it**',
			'>',
			'> Press **⌘J**.',
			'',
			'`{{date}}` is filled in.',
			'',
			'```markdown',
			'[x](./troves)',
			'```',
		].join('\n'));
		expect([...pictures]).toEqual(['32-jetty-trove.png']);
		expect(() => convertPage('[x](./troves#no-such-heading)', '/guide/jetty', pages, new Set())).toThrow(/no heading/);
	});
});
