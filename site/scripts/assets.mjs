// Copies the app's screenshots into the site, so its pictures are the ones CI keeps up to date (test/visual/linux and test/visual/ios).
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(site, '..', 'test', 'visual', 'linux');
const to = join(site, 'public', 'screenshots');
rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
const shots = readdirSync(from).filter((f) => f.endsWith('.png'));
for (const f of shots) cpSync(join(from, f), join(to, f));

const iosFrom = join(site, '..', 'test', 'visual', 'ios');
let iosCount = 0;
if (existsSync(iosFrom)) {
	const iosTo = join(to, 'ios');
	mkdirSync(iosTo, { recursive: true });
	const iosShots = readdirSync(iosFrom).filter((f) => f.endsWith('.png'));
	for (const f of iosShots) cpSync(join(iosFrom, f), join(iosTo, f));
	iosCount = iosShots.length;
}
console.log(`Copied ${shots.length} desktop and ${iosCount} iOS screenshots into public/screenshots`);
