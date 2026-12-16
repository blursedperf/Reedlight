/**
 * Check the example trove in the app (npm run check:example): a fresh copy of it is built in a temporary folder and
 * opened in a test run of the app, which goes through its tour notes and planks (example-check.ts), and saves a
 * screenshot of each. Screenshots go to REEDLIGHT_SMOKE_OUT, or node_modules/.cache/example-check.
 *
 * Run `npm run build` first (check:example does).
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildExample } from '../packages/app/example/build.mjs';

const root = resolve(fileURLToPath(import.meta.url), '../..');
const out = process.env.REEDLIGHT_SMOKE_OUT ?? join(root, 'node_modules', '.cache', 'example-check');
const parent = mkdtempSync(join(tmpdir(), 'reedlight-example-check-'));
const trove = join(parent, 'Reedlight example');
await buildExample(trove);

const electron = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');
const child = spawn(electron, ['.', '--shots', `--trove=${trove}`], { cwd: join(root, 'packages', 'app'), env: { ...process.env, REEDLIGHT_SMOKE_OUT: out } });
let text = '';
child.stdout.on('data', (d) => { text += d; });
child.stderr.on('data', (d) => process.stderr.write(d));
const code = await new Promise((r) => child.on('close', r));
rmSync(parent, { recursive: true, force: true });

const at = text.indexOf('{\n  "ok"');
if (at < 0) { console.error(`The app gave no report (exit ${code}).`); process.exit(1); }
const report = JSON.parse(text.slice(at, text.lastIndexOf('}') + 1));
for (const c of report.checks) console.log(`${c.ok ? '✓' : '✗'} ${c.name}${c.ok ? '' : `: ${c.detail}`}`);
const failed = report.checks.filter((c) => !c.ok).length;
console.log(`\n${report.checks.length - failed} of ${report.checks.length} passed. Screenshots in ${out}`);
process.exit(failed ? 1 : 0);
