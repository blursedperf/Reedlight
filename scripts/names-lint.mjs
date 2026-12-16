#!/usr/bin/env node
/*
 * Old names stay gone (docs/names.md): fails on Quire, Docketeer, Caselore, Obiterism, Fen, docket, homebase or pond
 * in any tracked text file, except the lines allowed below, each with its reason.
 *
 *   node scripts/names-lint.mjs
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OLD = /\b(?:quire|docketeer|caselore|obiterism|fen|docket|homebases?|ponds?)\b/i;

/** Files that tell the names' history, read whole. */
const HISTORY = new Set(['CHANGELOG.md', 'REFACTOR_PLAN.md', 'docs/names.md', 'scripts/names-lint.mjs']);

/**
 * Lines allowed to keep an old name: [file pattern, line pattern, why].
 * The platform identities keep *Fen* until Phase 5 of REFACTOR_PLAN.md; remove each entry with its step.
 */
const ALLOW = [
	[/./, /blursedperf[.~]fen\b/, 'the app, bundle and iCloud ids (5.3, 5.4)'],
	[/./, /\bFen(?:Tests)?(?:\/|`)|Fen\.(?:xcodeproj|entitlements|app|xcscheme)\b|\bFenTests\b/, 'the Xcode project and its folders (5.5)'],
	[/^packages\/ios\/Fen\/Fen\.xcodeproj\//, /./, 'the Xcode project, managed by Xcode (5.5)'],
	[/^packages\/ios\/(?:scripts\/build-xcode\.mjs|build\.mjs)$|^scripts\/offline-audit\.mjs$/, /'Fen'/, 'the Xcode project\'s folder and scheme (5.5)'],
	[/^packages\/ios\/FenTests\//, /@testable import Fen$/, 'the Swift module (5.5)'],
	[/./, /Fen Dev|USER_DATA_NAME = 'Fen'|toBe\('Fen'\)/, 'the settings folder (5.1)'],
	[/./, /iCloud Drive › Fen|(?:iCloud Drive|On My iP(?:hone|ad)|deviceStorage\)?)\/Fen\b|"iCloud Drive", "Fen"|\[deviceStorage, "Fen"\]/, 'the app\'s iCloud and device folders, named by the app id (5.4)'],
	[/^packages\/app\/src\/renderer\/troves\.ts$/, /\\\/Fen\(\?=/, 'shows those folders by the new name (5.4)'],
	[/^packages\/(?:app\/src\/main\/main\.ts|ios\/Fen\/Trove\/Troves\.swift)$/, /before the app became Reedlight/, 'says why the folders keep the old name (5.1, 5.4)'],
	[/^packages\/app\/test\/rename\.test\.ts$/, /./, 'checks the folders keep the old name (5.1, 5.4)'],
	[/^packages\/app\/electron-builder\.json$/, /"(?:executableName|packageName)": "fen"/, 'the Linux package and executable (5.2)'],
	[/^\.github\/workflows\/release\.yml$/, /unpacked \| head -1\)\/fen$/, 'the Linux executable (5.2)'],
	[/^(?:CLAUDE|AGENTS)\.md$/, /still say \*Fen\*|still be `fen`|Reedlight fen && cd fen/, 'the platform identities, and the local folder'],
	[/^(?:PLAN\.md|docs\/mobile\/PLAN\.md|packages\/ios\/README\.md)$/, /^fen\/$|^\s*\|? ?`?Fen\//, 'the repo folder and the Xcode project (5.5)'],
	[/^site\/why\.md$/, /\bponds?\b/i, 'the owner\'s own telling of why notes live in a trove'],
	[/^plugins\/bluebook\//, /\bdocket\b/i, 'a court docket number, a Bluebook citation element'],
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
