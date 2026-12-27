/**
 * Builds the page the iOS shell serves at reedlight://app/ into Reedlight/Resources/app/ (git-ignored): the desktop
 * renderer built for Safari, the iOS boot script (src/boot.ts) loaded ahead of it, and the same plugins, fonts,
 * dictionaries, PDF assets and example trove. Build the plugins first (the root `npm run build` does).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from '../app/build.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dist = await buildApp({
	dist: join(here, 'Reedlight', 'Resources', 'app'),
	target: 'safari17',
	electron: false,
	boot: join(here, 'src', 'boot.ts'),
});
// The App Store wants tips paid through Apple: a plugin's links to give money (never shown in the app) stay out of it.
for (const id of readdirSync(join(dist, 'plugins'))) {
	const file = join(dist, 'plugins', id, 'manifest.json');
	if (!existsSync(file)) continue;
	const { fundingUrl, ...manifest } = JSON.parse(readFileSync(file, 'utf8'));
	if (fundingUrl) writeFileSync(file, JSON.stringify(manifest, null, '\t') + '\n');
}
console.log(`Built Reedlight for iOS into ${dist}`);
