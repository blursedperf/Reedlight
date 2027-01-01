#!/usr/bin/env node
/*
 * Old names stay gone (docs/names.md): fails on Reedlight, slab, Quire, Docketeer, Caselore, Obiterism, Fen, docket,
 * homebase, pond, stash or rs-blue (the accent, which is seldom blue) in any tracked text file, except the lines allowed below, each with its reason.
 *
 *   node scripts/names-lint.mjs
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// (?<!i): setIsLabel, Obsidian's, is not a slab.
const OLD = /reedlight|(?<!i)slab|--rl-|(?<![-\w])rl-[a-z]|rs-blue|\b(?:quire|docketeer|caselore|obiterism|fen|docket|homebases?|ponds?|stash(?:es)?)\b/i;

/** Files that tell the names' history, read whole. */
const HISTORY = new Set(['CHANGELOG.md', 'REFACTOR_PLAN.md', 'SPLIT_PLAN.md', 'docs/names.md', 'scripts/names-lint.mjs']);

/** Lines allowed to keep an old name: [file pattern, line pattern, why]. */
const ALLOW = [
	[/^site\/upgrading\.md$/, /./, 'tells people coming from Reedlight what each old name became'],
	[/^(?:README\.md|site\/(?:download|index)\.md|site\/\.vitepress\/config\.mts)$/, /reedlight/i, 'the notice to people coming from Reedlight'],
	[/^\.github\/workflows\/release\.yml$/, /Coming from Reedlight\?/, 'the same notice, in a beta\'s release notes'],
	[/^packages\/ios\/Ragstone\/Ragstone\.xcodeproj\/xcshareddata\/xcodecloud\/manifest\.json$/, /./, 'Xcode Cloud\'s manifest, written by Xcode: the owner regenerates it'],
	[/^plugins\/bluebook\//, /\bdocket\b/i, 'a court docket number, a Bluebook citation element'],
	[/^docs\/design\/style-framework\.md$/, /rs-blue/, 'says what the accent\'s tokens were called, and became'],
	[/^docs\/(?:jetty|research)\//, /\bstash(?:es)?\b/i, 'design notes and research written while stashes existed (removed 2026-12-18)'],
];

const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);
const problems = [];
for (const file of files) {
	if (HISTORY.has(file) || /\.(?:png|jpe?g|icns|ico|pdf|docx|woff2?|ttf|mp3|m4a|mp4|webm)$/i.test(file)) continue;
	let text;
	try { text = readFileSync(join(ROOT, file), 'utf8'); } catch { continue; }
	if (text.includes('\0')) continue;
	text.split('\n').forEach((line, i) => {
		if (!OLD.test(line)) return;
		if (ALLOW.some(([f, l]) => f.test(file) && l.test(line))) return;
		problems.push(`${file}:${i + 1}: an old name (docs/names.md): ${line.trim().slice(0, 120)}`);
	});
}
if (problems.length) {
	console.error(problems.join('\n'));
	console.error(`\n${problems.length} line(s) use an old name. Use the name in docs/names.md, or allow the line in scripts/names-lint.mjs with its reason.`);
	process.exit(1);
}
console.log(`Names lint passed: ${files.length} files.`);
