/**
 * Builds the iOS app for the simulator (macOS with Xcode only): the page first (build.mjs), then the Xcode project.
 * `--test` also runs the XCTests on a simulator (REEDLIGHT_SIMULATOR names it; default "iPhone 17"); `--unit` runs
 * them without the page's smoke checks, as CI does. `--shots`
 * runs only the iPhone screenshots, into Reedlight/build/shots/ (compare them: npm run shots:ios).
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'darwin') {
	console.error('build:xcode needs macOS with Xcode. On this computer, `npm run build -w @reedlight/ios` builds the web part only.');
	process.exit(1);
}
const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const project = join(here, 'Reedlight', 'Reedlight.xcodeproj');
if (!existsSync(project)) {
	console.error(`There is no Xcode project at ${project}.`);
	process.exit(1);
}
const run = (cmd, args, env = process.env) => {
	const r = spawnSync(cmd, args, { stdio: 'inherit', cwd: here, env });
	if (r.status !== 0) process.exit(r.status ?? 1);
};
run(process.execPath, ['build.mjs']);
// --store-shots: the App Store's screenshots (the page's store tour), for each size the store asks for, into
// Reedlight/build/store-shots/<size>/: phone-large (6.9-inch), phone-medium (6.3-inch), tablet (13-inch iPad).
const store = process.argv.includes('--store-shots');
const shots = !store && process.argv.includes('--shots');
const unit = !store && !shots && process.argv.includes('--unit');
const test = store || shots || unit || process.argv.includes('--test');
const STORE = [
	{ device: 'phone-large', simulator: 'iPhone 17 Pro Max', scale: 3 },
	{ device: 'phone-medium', simulator: 'iPhone 17 Pro', scale: 3 },
	{ device: 'tablet', simulator: 'iPad Pro 13-inch (M5)', scale: 2 },
];
const xcode = (simulator, only, env) => run('xcodebuild', [
	test ? 'test' : 'build', '-project', project, '-scheme', 'Reedlight', '-configuration', 'Debug',
	'-destination', test ? `platform=iOS Simulator,name=${simulator}` : 'generic/platform=iOS Simulator',
	'-derivedDataPath', join(here, 'Reedlight', 'build'), 'CODE_SIGNING_ALLOWED=NO', '-quiet',
	...(only ? [`-only-testing:ReedlightTests/SmokeTests/${only}`] : []),
	...(unit ? ['-skip-testing:ReedlightTests/SmokeTests'] : []),
], env);
const sim = process.env.REEDLIGHT_SIMULATOR;
if (store) {
	for (const s of STORE) {
		console.log(`Store screenshots: ${s.device} on ${s.simulator}`);
		xcode(sim ?? s.simulator, 'testStoreScreenshots', {
			...process.env,
			TEST_RUNNER_REEDLIGHT_SHOTS: join(here, 'Reedlight', 'build', 'store-shots', s.device),
			TEST_RUNNER_REEDLIGHT_STORE_SHOTS: '1',
			TEST_RUNNER_REEDLIGHT_STORE_DEVICE: s.device,
			TEST_RUNNER_REEDLIGHT_SHOT_SCALE: String(s.scale),
		});
	}
} else {
	xcode(sim ?? 'iPhone 17', shots ? 'testPhoneScreenshots' : null,
		shots ? { ...process.env, TEST_RUNNER_REEDLIGHT_SHOTS: join(here, 'Reedlight', 'build', 'shots') } : process.env);
}
console.log(test ? 'The XCTests passed.' : `Built ${join(here, 'Reedlight', 'build', 'Build', 'Products', 'Debug-iphonesimulator', 'Reedlight.app')}`);
