/**
 * Reedlight main process: windows, trove file access (refused outside the trove), file watching, and the
 * offline guarantees — every network request is cancelled, navigation and new windows are refused, and
 * no permission is ever granted.
 */
import { BrowserWindow, app, dialog, ipcMain, powerMonitor, protocol, session, shell, clipboard, ClipboardItem, type WebContents } from 'electron';
import { existsSync, watch, type FSWatcher } from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { resolveInside, serveVaultFile, vaultType } from './trove-files';
import { installExample } from './example';
import { cloudTroves, cloudTrovesFolder } from './icloud';
import { nudgeTrove } from './sync-nudge';
import { CONFIG_NAME, USER_DATA_NAME } from './user-data';
import { checkLaunch, type LaunchCheck } from './upgrade';
import { applyTroveLayout, hasTroveConfigDir, openWelcomeAtStart, writeGenericPlugins, writeWelcomeNote } from './trove-layout';
import { fontsOnce } from './fonts';
import { acceptsTestRequest, fromMainWindow } from './senders';
import { withRetry } from './retry';
import { approvalOf, dialogLine, dialogName, isPluginFile, isPluginId, outsideAllowed, readTrovePlugin, withApproval, withOutside, withoutApprovals, type TrovePlugin } from './trove-plugins';

const APP_DIR = __dirname; // dist/
const RENDERER_DIR = path.join(APP_DIR, 'renderer');
const BUILTIN_PLUGINS = path.join(APP_DIR, 'plugins');
const SHOTS = process.argv.includes('--shots');
const BENCH = process.argv.includes('--bench');
const SMOKE = process.argv.includes('--smoke') || SHOTS || BENCH;
/**
 * Installed copies keep their settings in the "Reedlight" folder of the system's app data.
 * Run from source (npm start, the smoke runs), the app keeps them in a folder of its own ("Reedlight Dev"), so trying a
 * change never touches the installed app's: its recent troves, hotkeys, and the version What's new counts from.
 */
const FROM_SOURCE = !app.isPackaged;
app.setPath('userData', path.join(app.getPath('appData'), FROM_SOURCE ? `${USER_DATA_NAME} Dev` : USER_DATA_NAME));
const DEAD_PROXY = 'http://127.0.0.1:9';
const ALLOWED_SCHEMES = ['reedlight:', 'devtools:', 'data:', 'blob:', 'chrome-extension:'];

// -------------------------------------------------------------------------------------------------
// Offline: switch off Chromium's background traffic before anything starts.

for (const sw of [
	'disable-background-networking', 'disable-component-update', 'disable-domain-reliability', 'disable-sync',
	'no-pings', 'disable-breakpad', 'disable-client-side-phishing-detection', 'disable-default-apps',
	'metrics-recording-only', 'no-default-browser-check', 'dns-prefetch-disable',
]) app.commandLine.appendSwitch(sw);
app.commandLine.appendSwitch('disable-features', 'AutofillServerCommunication,MediaRouter,OptimizationHints,Translate,InterestFeedContentSuggestions,CertificateTransparencyComponentUpdater,NetworkTimeServiceQuerying');
// Everything that would leave the computer is sent to a proxy that is not there (nothing answers on port 9), local
// addresses included. It also stops proxy auto-detection, which would probe the network. The request block in lockDown()
// never sees WebRTC, which opens connections of its own: this stops those over TCP, and lockDown() those over UDP.
app.commandLine.appendSwitch('proxy-server', DEAD_PROXY);
app.commandLine.appendSwitch('proxy-bypass-list', '<-loopback>');
if (SMOKE) app.commandLine.appendSwitch('ozone-platform', 'headless');
// Test runs never show their window, so Chromium would treat the page as hidden and lower its priority: on a busy
// Mac it then got no time at all, and the run stalled in whichever check it had reached.
if (SMOKE) for (const sw of ['disable-renderer-backgrounding', 'disable-background-timer-throttling', 'disable-backgrounding-occluded-windows']) app.commandLine.appendSwitch(sw);

protocol.registerSchemesAsPrivileged([
	{ scheme: 'reedlight', privileges: { standard: true, secure: true, supportFetchAPI: false, corsEnabled: false, stream: true, codeCache: true } },
]);

// -------------------------------------------------------------------------------------------------
// App settings (outside any vault): recent vaults.

/** The app-wide settings the page may change with app:setConfig. Anything else is the main process's own. */
const PAGE_SETTINGS = new Set(['hotkeys', 'troveTemplates', 'windowFrame']);

interface Recent { path: string; name: string; time: number; }
interface MainConfig { recent: Recent[]; last: string | null; [key: string]: unknown; }

/** Height of the top bar when the title bar is hidden: room for the window buttons. */
const TITLE_BAR_HEIGHT = 32;

const configFile = () => path.join(app.getPath('userData'), CONFIG_NAME);
let config: MainConfig = { recent: [], last: null };
/** The settings file as it was when a test run started: the run must leave it as it was. */
let configAtStart: string | null = null;
/** What this launch is (a new version, an older one…); null in test runs, which never touch the settings. */
let launch: LaunchCheck | null = null;
/** When each start-up step in this process ended, in ms after the process started (reported by test runs). */
const startupMain: Record<string, number> = {};
const startupStep = (step: string) => { startupMain[step] ??= Math.round(performance.now()); };

async function loadConfig() {
	try { config = { recent: [], last: null, ...JSON.parse(await fsp.readFile(configFile(), 'utf8')) }; } catch { /* first run */ }
}

let configSaveQueue: Promise<void> = Promise.resolve();

async function saveConfig() {
	const data = JSON.stringify(config, null, '\t');
	const next = configSaveQueue.then(() => atomicWrite(configFile(), data).then(() => undefined));
	configSaveQueue = next.catch(() => undefined);
	await next;
}

// -------------------------------------------------------------------------------------------------
// The vault: every path from the renderer is relative to it, and checked.

let vaultRoot: string | null = null;
let vaultReal: string | null = null;
let watcher: FSWatcher | null = null;
let watcherTimer: NodeJS.Timeout | null = null;
let win: BrowserWindow | null = null;

function inside(root: string, p: string): boolean {
	return p === root || p.startsWith(root + path.sep);
}

/** Absolute path of a vault path, refused if it leaves the vault (also through symlinks): see resolveInside. */
async function resolvePath(rel: unknown): Promise<string> {
	if (!vaultRoot || !vaultReal) throw new Error('No vault is open');
	return resolveInside(vaultRoot, vaultReal, rel);
}

/** Whether `p` is a trove the person chose before: the open one, a recent one, or one in Reedlight's iCloud folder. */
function knownTrove(p: unknown): boolean {
	if (typeof p !== 'string' || !p || p.includes('\0')) return false;
	const resolved = path.resolve(p);
	return (!!vaultRoot && resolved === path.resolve(vaultRoot))
		|| config.recent.some((r) => path.resolve(r.path) === resolved)
		|| cloudTroves(cloudTrovesFolder()).some((h) => path.resolve(h.path) === resolved);
}

/**
 * Restricted mode, on in each trove unless the person turned it off there on this device: only Reedlight's built-in
 * plugins run, and the trove's own are neither listed nor served. Only plugins:setRestricted changes it, for the open
 * trove, and turning it off asks in a system dialog.
 */
function restricted(): boolean {
	return !vaultRoot || !outsideAllowed(config.outsidePlugins, vaultRoot);
}

/** The plugin in the open trove's folder `id`, if it may run here: restricted mode is off and it is approved as it is now. */
async function approvedPlugin(id: string): Promise<TrovePlugin | null> {
	const root = vaultRoot;
	if (!root || restricted()) return null;
	const plugin = await readTrovePlugin(id, resolvePath);
	if (!plugin || plugin.manifest.id !== id || root !== vaultRoot || restricted()) return null;
	return approvalOf(config.approvedPlugins, root, plugin) === 'approved' ? plugin : null;
}

/** What test runs answer to confirmInSystem, which they cannot show. */
let smokeAnswer = false;

/** Ask in a dialog of the system's, which nothing in the page (a plugin, a trove's CSS) can answer, cover or reword. */
async function confirmInSystem(message: string, detail: string, yes: string): Promise<boolean> {
	if (SMOKE) return smokeAnswer;
	if (!win) return false;
	const { response } = await dialog.showMessageBox(win, { type: 'warning', message, detail, buttons: ['Cancel', yes], defaultId: 0, cancelId: 0, noLink: true });
	return response === 1;
}

function toRel(abs: string): string {
	return path.relative(vaultRoot!, abs).split(path.sep).join('/');
}

interface Stat { type: 'file' | 'folder'; size: number; mtime: number; ctime: number; }

async function statOf(abs: string): Promise<Stat | null> {
	try {
		const s = await fsp.stat(abs);
		return { type: s.isDirectory() ? 'folder' : 'file', size: s.size, mtime: Math.round(s.mtimeMs), ctime: Math.round(s.birthtimeMs || s.ctimeMs) };
	} catch {
		return null;
	}
}

async function tree(absDir: string, out: (Stat & { path: string })[] = []): Promise<(Stat & { path: string })[]> {
	let entries;
	try { entries = await fsp.readdir(absDir, { withFileTypes: true }); } catch { return out; }
	for (const e of entries) {
		if (e.name.startsWith('.') || e.isSymbolicLink()) continue;
		const abs = path.join(absDir, e.name);
		const st = await statOf(abs);
		if (!st) continue;
		out.push({ path: toRel(abs), ...st });
		if (st.type === 'folder') await tree(abs, out);
	}
	return out;
}

let writeCount = 0;

async function atomicWrite(abs: string, data: string | Buffer, append = false) {
	await fsp.mkdir(path.dirname(abs), { recursive: true });
	if (append) {
		await fsp.appendFile(abs, data);
	} else {
		// A temporary name of its own per write: two saves of the same file at once (two settings changed
		// together) must not share one, or the second rename finds it gone. The last write wins, whole.
		const tmp = path.join(path.dirname(abs), `.${path.basename(abs)}.${process.pid}.${++writeCount}.reedlight-tmp`);
		try {
			await fsp.writeFile(tmp, data);
			await withRetry(() => fsp.rename(tmp, abs));
		} catch (e) {
			await fsp.rm(tmp, { force: true }).catch(() => undefined);
			throw e;
		}
	}
	return (await statOf(abs))!;
}

function startWatching() {
	if (watcherTimer) { clearTimeout(watcherTimer); watcherTimer = null; }
	watcher?.close();
	watcher = null;
	if (!vaultRoot) return;
	const root = vaultRoot;
	const pending = new Set<string>();
	const flush = async () => {
		watcherTimer = null;
		if (root !== vaultRoot) return;
		const paths = [...pending];
		pending.clear();
		const events = [];
		for (const rel of paths) events.push({ path: rel, stat: await statOf(path.join(root, rel)) });
		if (root !== vaultRoot) return;
		if (events.length && win && !win.isDestroyed()) win.webContents.send('fs:events', events);
	};
	try {
		watcher = watch(root, { recursive: true }, (_type, filename) => {
			if (!filename) return;
			const rel = filename.toString().split(path.sep).join('/');
			if (rel.split('/').some((s) => s.startsWith('.'))) return;
			pending.add(rel);
			if (!watcherTimer) watcherTimer = setTimeout(() => { void flush(); }, 150);
		});
		watcher.on('error', (e) => console.error('Watcher error', e));
	} catch (e) {
		console.error('Could not watch the trove', e);
	}
}

async function setVault(p: string | null) {
	if (p && !(await statOf(p))?.type) p = null;
	const root = p ? path.resolve(p) : null;
	const real = root ? await fsp.realpath(root) : null;
	// Together: a path must never be checked against one trove and looked up in another.
	vaultRoot = root;
	vaultReal = real;
	if (vaultRoot) {
		config.last = vaultRoot;
		config.recent = [{ path: vaultRoot, name: path.basename(vaultRoot), time: Date.now() }, ...config.recent.filter((r) => r.path !== vaultRoot)].slice(0, 12);
		if (!SMOKE) await saveConfig();
	}
	startWatching();
}

// -------------------------------------------------------------------------------------------------
// IPC

function handle(channel: string, fn: (...args: any[]) => unknown) {
	ipcMain.handle(channel, async (event, ...args) => {
		if (!fromMainWindow(event.sender, win)) throw new Error('Unknown sender');
		return fn(...args);
	});
}

function registerIpc() {
	ipcMain.on('host:info', (e) => {
		e.returnValue = {
			platform: process.platform,
			appVersion: app.getVersion(),
			vault: vaultRoot ? { path: vaultRoot, name: path.basename(vaultRoot) } : null,
			isSmoke: SMOKE && !smokeReported,
			isShots: SHOTS,
			isBench: BENCH,
			frameless: config.windowFrame !== 'native' && !SMOKE,
			launch: launch && (launch.kind === 'upgrade' || launch.kind === 'downgrade') ? { kind: launch.kind, from: launch.from, backup: launch.backup } : null,
		};
	});
	// The colours of the window buttons drawn over the top bar (Windows and Linux), following the theme.
	handle('app:titleBarColors', (c: { color: string; symbol: string }) => {
		if (!win || process.platform === 'darwin' || config.windowFrame === 'native' || SMOKE) return;
		try { win.setTitleBarOverlay({ color: c.color, symbolColor: c.symbol, height: TITLE_BAR_HEIGHT - 1 }); } catch { /* no overlay */ }
	});
	// Restart Reedlight (for settings read when the window is made).
	handle('app:relaunch', () => { if (SMOKE) return; app.relaunch(); app.exit(0); });
	handle('fs:tree', async (rel: string) => tree(await resolvePath(rel)));
	handle('fs:stat', async (rel: string) => statOf(await resolvePath(rel)));
	handle('fs:exists', async (rel: string) => existsSync(await resolvePath(rel)));
	handle('fs:read', async (rel: string) => fsp.readFile(await resolvePath(rel), 'utf8'));
	handle('fs:readBinary', async (rel: string) => new Uint8Array(await fsp.readFile(await resolvePath(rel))));
	handle('fs:write', async (rel: string, data: string) => atomicWrite(await resolvePath(rel), String(data)));
	handle('fs:writeBinary', async (rel: string, data: Uint8Array) => atomicWrite(await resolvePath(rel), Buffer.from(data)));
	handle('fs:append', async (rel: string, data: string) => atomicWrite(await resolvePath(rel), String(data), true));
	handle('fs:mkdir', async (rel: string) => { await fsp.mkdir(await resolvePath(rel), { recursive: true }); });
	handle('fs:list', async (rel: string) => {
		const abs = await resolvePath(rel);
		const files: string[] = [];
		const folders: string[] = [];
		for (const e of await fsp.readdir(abs, { withFileTypes: true })) {
			const r = toRel(path.join(abs, e.name));
			(e.isDirectory() ? folders : files).push(r);
		}
		return { files, folders };
	});
	handle('fs:remove', async (rel: string) => { const abs = await resolvePath(rel); await withRetry(() => fsp.unlink(abs)); });
	handle('fs:rmdir', async (rel: string, recursive: boolean) => {
		const abs = await resolvePath(rel);
		if (abs === vaultRoot) throw new Error('Cannot remove the trove');
		await withRetry(() => fsp.rm(abs, { recursive: !!recursive }));
	});
	handle('fs:rename', async (from: string, to: string) => {
		// Both looked up at once, so both are in the trove that was open when this was asked.
		const [a, b] = await Promise.all([resolvePath(from), resolvePath(to)]);
		await fsp.mkdir(path.dirname(b), { recursive: true });
		await withRetry(() => fsp.rename(a, b));
	});
	handle('fs:copy', async (from: string, to: string) => {
		const [a, b] = await Promise.all([resolvePath(from), resolvePath(to)]);
		await fsp.mkdir(path.dirname(b), { recursive: true });
		await fsp.copyFile(a, b);
	});
	handle('fs:trash', async (rel: string) => {
		const abs = await resolvePath(rel);
		if (abs === vaultRoot) throw new Error('Cannot remove the trove');
		try { await shell.trashItem(abs); return true; } catch { return false; }
	});

	handle('plugins:list', async () => {
		const out: unknown[] = [];
		const ids = new Set<string>();
		const folders = (dir: string) => fsp.readdir(dir).catch((): string[] => []);
		for (const name of await folders(BUILTIN_PLUGINS)) {
			const d = path.join(BUILTIN_PLUGINS, name);
			try {
				const manifest = JSON.parse(await fsp.readFile(path.join(d, 'manifest.json'), 'utf8'));
				if (!existsSync(path.join(d, 'main.js')) || typeof manifest.id !== 'string' || ids.has(manifest.id)) continue;
				ids.add(manifest.id);
				out.push({ manifest, source: 'builtin', hasStyles: existsSync(path.join(d, 'styles.css')) });
			} catch { /* not a plugin */ }
		}
		const root = vaultRoot;
		if (!root || restricted()) return out;
		for (const name of await folders(path.join(root, '.reedlight', 'plugins'))) {
			const plugin = await readTrovePlugin(name, resolvePath);
			if (!plugin || ids.has(plugin.manifest.id)) continue;
			ids.add(plugin.manifest.id);
			out.push({ manifest: plugin.manifest, source: 'vault', hasStyles: !!plugin.files['styles.css'], approval: approvalOf(config.approvedPlugins, root, plugin) });
		}
		return out;
	});
	handle('plugins:restricted', () => restricted());
	// Restricted mode, in the open trove. Turning it on forgets the trove's approvals and opens it again in a new page,
	// which ends any plugin code running in this one.
	handle('plugins:setRestricted', async (on: unknown) => {
		const root = vaultRoot;
		if (!root) return false;
		if (on !== true) {
			if (!restricted()) return true;
			const yes = await confirmInSystem(`Turn off restricted mode in “${dialogLine(path.basename(root))}”?`,
				'Plugins kept in a trove are programs written by other people. One you approve can read and change every note in the trove, including locked notes while they are unlocked, and read the clipboard.\n\nReedlight will still ask before it runs each one, and again if one changes. Your other troves are not affected.',
				'Turn Off');
			if (!yes || root !== vaultRoot) return false;
			config.outsidePlugins = withOutside(config.outsidePlugins, root, true);
			if (!SMOKE) await saveConfig();
			return true;
		}
		config.outsidePlugins = withOutside(config.outsidePlugins, root, false);
		config.approvedPlugins = withoutApprovals(config.approvedPlugins, root);
		if (SMOKE) return true;
		await saveConfig();
		await openVaultAndReload(root);
		return true;
	});
	// Ask whether the open trove's plugins `ids` may run; answers with those that now may. What is approved is the files
	// as they were read before asking, so a plugin changed while the question is open is not approved.
	handle('plugins:approve', async (ids: unknown) => {
		const root = vaultRoot;
		if (!root || restricted() || !Array.isArray(ids)) return [];
		const found: TrovePlugin[] = [];
		for (const id of new Set<unknown>(ids)) {
			if (!isPluginId(id) || existsSync(path.join(BUILTIN_PLUGINS, id))) continue;
			const plugin = await readTrovePlugin(id, resolvePath);
			if (plugin?.manifest.id === id) found.push(plugin);
		}
		if (!found.length) throw new Error('Its files could not be read. A plugin\'s folder must have the same name as the id in its manifest.json.');
		const asking = found.filter((p) => approvalOf(config.approvedPlugins, root, p) !== 'approved');
		if (asking.length) {
			const lines = asking.slice(0, 12).map((p) => `• ${dialogName(p)}${approvalOf(config.approvedPlugins, root, p) === 'changed' ? ': changed since you approved it' : ''}`);
			if (asking.length > lines.length) lines.push(`• and ${asking.length - lines.length} more`);
			const yes = await confirmInSystem(asking.length === 1 ? 'Run this trove\'s own plugin?' : `Run this trove's own ${asking.length} plugins?`,
				`${lines.join('\n')}\n\nA plugin is a program: it can read and change every note in this trove. Approve it only if you wrote it or trust whoever did.`,
				'Approve');
			if (!yes || root !== vaultRoot || restricted()) return found.filter((p) => !asking.includes(p)).map((p) => p.manifest.id);
			for (const p of asking) config.approvedPlugins = withApproval(config.approvedPlugins, root, p.manifest.id, p.hash);
			if (!SMOKE) await saveConfig();
		}
		return found.map((p) => p.manifest.id);
	});
	// Take back the approval of one of the open trove's plugins: turning it on asks again.
	handle('plugins:forget', async (id: unknown) => {
		if (!vaultRoot || typeof id !== 'string') return;
		config.approvedPlugins = withApproval(config.approvedPlugins, vaultRoot, id, null);
		if (!SMOKE) await saveConfig();
	});

	handle('app:getConfig', () => config);
	// Test runs (smoke, screenshots, benchmark) change settings in memory only: never the user's own file.
	handle('app:setConfig', async (patch: Record<string, unknown>) => {
		// Only the app-wide settings the page keeps here. Recent troves, restricted mode and which plugins are approved
		// are the main process's own (plugins:*), so no script in the page can rewrite them.
		const keys = patch && typeof patch === 'object' ? Object.keys(patch) : [];
		const refused = keys.filter((k) => !PAGE_SETTINGS.has(k));
		if (refused.length) throw new Error(`Not a setting the page can change: ${refused.join(', ')}`);
		for (const k of keys) config[k] = patch[k];
		if (!SMOKE) await saveConfig();
	});
	// Recent troves, newest first; a folder that has gone is listed as missing so it can be removed.
	// Recent troves, then any in the iPhone app's iCloud folder that are not among them yet (made on the iPhone).
	handle('app:recent', () => {
		const recent = config.recent.map((r) => ({ ...r, missing: !existsSync(r.path), current: r.path === vaultRoot }));
		const known = new Set(config.recent.map((r) => path.resolve(r.path)));
		const fromCloud = cloudTroves(cloudTrovesFolder())
			.filter((h) => !known.has(path.resolve(h.path)))
			.map((h) => ({ path: h.path, name: h.name, time: 0, missing: false, current: h.path === vaultRoot, cloud: true }));
		return [...recent, ...fromCloud];
	});
	handle('app:forgetVault', async (p: string) => {
		config.recent = config.recent.filter((r) => r.path !== p);
		if (config.last === p) config.last = vaultRoot;
		if (!SMOKE) await saveConfig();
	});
	// The example trove: copied into Documents the first time, opened as it is after that.
	handle('app:openExample', async () => {
		const dest = await installExample(path.join(APP_DIR, 'example-trove'), app.getPath('documents'));
		await openVaultAndReload(dest);
		return dest;
	});
	handle('app:chooseVault', async (create: boolean, layout?: unknown) => {
		// A new trove: in the iPhone app's iCloud folder first, when there is one, so it is on the iPhone and iPad too.
		const cloud = create ? cloudTrovesFolder() : null;
		const r = await dialog.showOpenDialog(win!, { title: create ? 'Create a trove in a folder' : 'Open a folder as a trove', properties: ['openDirectory', 'createDirectory'], ...(cloud ? { defaultPath: cloud } : {}) });
		const p = r.filePaths[0];
		if (r.canceled || !p) return false;
		// A new trove starts with the layout chosen (Generic by default, or a template; Legal leaves all built-in planks shown).
		// Opening a plain folder that has never been a Reedlight trove before also starts with Generic planks.
		if (create) {
			const chosen = layout === undefined ? 'generic' : layout;
			if (chosen === 'generic' || (!!chosen && typeof chosen === 'object')) await applyTroveLayout(p, chosen as Parameters<typeof applyTroveLayout>[1]);
			// Generic starts with the Tasks and Daily planks' plugins on.
			if (chosen === 'generic') await writeGenericPlugins(p).catch((e: unknown) => console.error('Could not turn on the starting plugins', e));
			// Every new trove starts with a note on how to use Reedlight, open, unless its folder has notes already.
			if (await writeWelcomeNote(p).catch((e: unknown) => { console.error('Could not write the welcome note', e); return false; })) {
				await openWelcomeAtStart(p).catch((e: unknown) => console.error('Could not open the welcome note', e));
			}
		} else if (!hasTroveConfigDir(p)) {
			await applyTroveLayout(p, 'generic');
		}
		await openVaultAndReload(p);
		return true;
	});
	handle('app:openVault', async (p: string) => {
		// Only a trove the person chose before: one in the recent list or Reedlight's iCloud folder (the picker adds new ones).
		if (!knownTrove(p)) return false;
		if (!(await statOf(p))) return false;
		await openVaultAndReload(p);
		return true;
	});
	// Nudge cloud sync and hydrate text/config files in the open trove or a known recent/cloud trove.
	handle('app:refreshVault', async (target?: unknown) => {
		let dir: string | null = null;
		if (target === undefined || target === null || target === '') {
			dir = vaultRoot;
		} else if (typeof target === 'string' && !target.includes('\0')) {
			const resolved = path.resolve(target);
			if (knownTrove(resolved)) dir = resolved;
		}
		if (!dir) return { ok: false, nudged: false, filesChecked: 0, failed: 0 };
		return nudgeTrove(dir);
	});
	handle('app:showItemInFolder', async (rel: string) => { shell.showItemInFolder(await resolvePath(rel)); });
	handle('clipboard:writeText', (text: string) => { clipboard.writeText(String(text)); });
	handle('clipboard:readText', () => clipboard.readText());
	// Both forms in one item, so a word processor takes the HTML and a plain field the text.
	handle('clipboard:writeRich', (html: string, text: string) => clipboard.write([new ClipboardItem({ 'text/html': String(html), 'text/plain': String(text) })]));
	// Fonts and character maps the PDF viewer ships (pdf.js asks for them by name; nothing else is read).
	handle('pdf:asset', async (kind: string, name: string) => {
		if (!['standard_fonts', 'cmaps'].includes(kind) || typeof name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) throw new Error('Not a PDF asset');
		return new Uint8Array(await fsp.readFile(path.join(APP_DIR, 'pdfjs', kind, name)));
	});
	// Spelling dictionaries shipped with the app (read on demand; only these languages).
	handle('spell:dictionary', async (lang: string) => {
		if (!['en-AU', 'en-GB', 'en-US'].includes(lang)) return null;
		const dir = path.join(APP_DIR, 'dictionaries', lang);
		try {
			return { aff: await fsp.readFile(path.join(dir, 'index.aff'), 'utf8'), dic: await fsp.readFile(path.join(dir, 'index.dic'), 'utf8') };
		} catch {
			return null;
		}
	});
	// The fonts installed on this computer (read from the font folders once), for the font settings.
	handle('app:fonts', () => fontsOnce());
	// Export to PDF: the renderer gives a whole HTML page (the note drawn for print); a hidden window that runs no
	// scripts lays it out and prints it. Its pictures and fonts come from reedlight:// like the app's; nothing else loads.
	handle('app:printToPdf', async (html: string, options?: { landscape?: boolean; pageSize?: string }) => {
		if (typeof html !== 'string' || html.length > 50_000_000) throw new Error('Nothing to print');
		const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
		printPages.set(id, html);
		const page = new BrowserWindow({
			show: false, width: 900, height: 1200,
			webPreferences: { sandbox: true, contextIsolation: true, javascript: false, nodeIntegration: false, spellcheck: false },
		});
		try {
			page.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
			page.webContents.on('will-navigate', (e) => e.preventDefault());
			await page.loadURL(`reedlight://app/print/${id}.html`);
			const size = ['A4', 'Letter', 'Legal', 'A3', 'A5'].includes(String(options?.pageSize)) ? String(options!.pageSize) : 'A4';
			const pdf = await page.webContents.printToPDF({
				pageSize: size as 'A4', landscape: !!options?.landscape, printBackground: true, preferCSSPageSize: true,
				margins: { top: 0.75, bottom: 0.75, left: 0.8, right: 0.8 },
				displayHeaderFooter: true, headerTemplate: '<span></span>',
				footerTemplate: '<div style="width:100%;font-size:8px;color:#666;text-align:center;font-family:sans-serif"><span class="pageNumber"></span></div>',
			});
			return new Uint8Array(pdf);
		} finally {
			printPages.delete(id);
			page.destroy();
		}
	});
	handle('app:notices', () => fsp.readFile(path.join(APP_DIR, 'THIRD_PARTY_NOTICES.txt'), 'utf8').catch(() => ''));
	// Ends a test run (and quits): only in one, and only from the main window.
	ipcMain.on('smoke:report', (e, report) => {
		if (!acceptsTestRequest(SMOKE, e.sender, win)) return;
		void finishSmoke(report);
	});
	// Test runs: the real pointer moves, so a check sees :hover as a person would.
	ipcMain.handle('smoke:pointer', (e, x: unknown, y: unknown) => {
		if (!acceptsTestRequest(SMOKE, e.sender, win) || typeof x !== 'number' || typeof y !== 'number') return;
		win!.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) });
	});
	// Test runs: what the system dialogs they cannot show are answered with from now on.
	ipcMain.handle('smoke:answer', (e, yes: unknown) => {
		if (acceptsTestRequest(SMOKE, e.sender, win)) smokeAnswer = yes === true;
	});
	// Screenshot mode: the renderer asks for a capture of the window as it is now.
	ipcMain.handle('smoke:capture', async (_e, name: string) => {
		if (!SMOKE || !win || !/^[a-z0-9-]+$/.test(name)) return null;
		const dir = process.env.REEDLIGHT_SMOKE_OUT ?? os.tmpdir();
		await fsp.mkdir(dir, { recursive: true });
		const file = path.join(dir, `${name}.png`);
		await fsp.writeFile(file, (await captureFrame()).toPNG());
		return file;
	});
}

const APP_URL = 'reedlight://app/index.html';
/** An empty page with no script, shown between two troves. */
const BETWEEN_URL = 'reedlight://app/between.html';
/** How long a page may take to go before its process is ended. */
const LEAVE_MS = 3000;
/** How long to wait for a process that is being ended: longer, as it will end, but the main process may be busy. */
const KILL_MS = 20_000;

/** Replace the page with an empty one, so nothing that ran in it (a plugin) is left. One that will not go is killed. */
async function endPage(contents: WebContents) {
	const within = (p: Promise<unknown>, ms: number) => Promise.race([p.then(() => true, () => false), new Promise<boolean>((r) => setTimeout(() => r(false), ms))]);
	if (await within(contents.loadURL(BETWEEN_URL), LEAVE_MS) && contents.getURL() === BETWEEN_URL) return;
	const gone = new Promise<void>((resolve) => contents.once('render-process-gone', () => resolve()));
	contents.forcefullyCrashRenderer();
	if (!(await within(gone, KILL_MS))) throw new Error('The page could not be closed');
	await contents.loadURL(BETWEEN_URL);
}

let switching = false;

/**
 * Open a trove in a new page. The old page can still run a plugin approved in the old trove, which must not reach the
 * new one: so no trove is open from when the old page has saved until it is gone.
 */
async function openVaultAndReload(p: string) {
	const w = win;
	if (!w || switching) return;
	switching = true;
	try {
		await beforeQuit(w.webContents);
		await setVault(null);
		try {
			await endPage(w.webContents);
			await setVault(p);
		} catch (e) {
			console.error('Could not open the trove', e);
		}
		if (w.isDestroyed()) return;
		await w.webContents.loadURL(APP_URL);
		w.webContents.navigationHistory.clear(); // no way back to the empty page
	} finally {
		switching = false;
	}
}

// -------------------------------------------------------------------------------------------------
// Serving the app, plugins and trove files (pictures, PDFs, media: see trove-files.ts) over reedlight://app/

const MIME: Record<string, string> = {
	'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
	'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp',
	'.avif': 'image/avif', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
};

let csp = '';
/** Pages being printed to PDF, by id (app:printToPdf). */
const printPages = new Map<string, string>();
/** Byte-range answers from the trove: the smoke test needs at least one (media seeking depends on them). */
let partialResponses = 0;

async function serve(abs: string, extraHeaders: Record<string, string> = {}): Promise<Response> {
	try {
		const data = await fsp.readFile(abs);
		const type = MIME[path.extname(abs).toLowerCase()] ?? 'application/octet-stream';
		return new Response(data, { headers: { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', ...extraHeaders } });
	} catch {
		return new Response('Not found', { status: 404 });
	}
}

function registerProtocol() {
	protocol.handle('reedlight', async (req) => {
		const url = new URL(req.url);
		if (url.host !== 'app') return new Response('Not found', { status: 404 });
		let parts: string[];
		try {
			parts = url.pathname.split('/').filter(Boolean).map((s) => decodeURIComponent(s));
		} catch {
			return new Response('Bad request', { status: 400 });
		}
		if (parts.some((p) => p === '..' || p.includes('\0'))) return new Response('Forbidden', { status: 403 });
		if (parts.length === 0 || parts[0] === 'index.html') {
			return serve(path.join(RENDERER_DIR, 'index.html'), { 'content-security-policy': csp });
		}
		if (req.url === BETWEEN_URL) {
			return new Response('<!doctype html><title>Reedlight</title>', { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'" } });
		}
		if (parts[0] === 'print' && parts.length === 2) {
			const html = printPages.get(parts[1]!.replace(/\.html$/, ''));
			if (html === undefined) return new Response('Not found', { status: 404 });
			return new Response(html, { headers: {
				'content-type': 'text/html; charset=utf-8',
				'content-security-policy': "default-src 'none'; img-src reedlight: data: blob:; style-src 'unsafe-inline' reedlight:; font-src reedlight: data:; script-src 'none'; form-action 'none'; base-uri 'none'",
			} });
		}
		if (parts[0] === 'plugins' && parts.length === 3) {
			const [, id, file] = parts as [string, string, string];
			if (!isPluginFile(file) || !isPluginId(id)) return new Response('Forbidden', { status: 403 });
			const builtin = path.join(BUILTIN_PLUGINS, id, file);
			if (existsSync(builtin)) return serve(builtin);
			// A trove's own only with restricted mode off, and approved as it is now (plugins:approve): the page checks too,
			// but this way nothing in it can load other code by URL. What is sent is the very bytes that were checked.
			const data = (await approvedPlugin(id))?.files[file];
			if (!data) return new Response('Not found', { status: 404 });
			return new Response(new Uint8Array(data), { headers: { 'content-type': MIME[path.extname(file)]!, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } });
		}
		if (parts[0] === 'vault') {
			const rel = parts.slice(1).join('/');
			if (!vaultType(rel)) return new Response('Forbidden', { status: 403 });
			const abs = await resolvePath(rel).catch(() => null);
			if (!abs) return new Response('Not found', { status: 404 });
			const res = await serveVaultFile(abs, req);
			if (SMOKE && res.status === 206) partialResponses++;
			return res;
		}
		const abs = path.join(RENDERER_DIR, ...parts);
		if (!inside(RENDERER_DIR, abs)) return new Response('Forbidden', { status: 403 });
		return serve(abs);
	});
}

// -------------------------------------------------------------------------------------------------
// Lockdown

let blocked: string[] = [];

function lockDown() {
	const ses = session.defaultSession;
	ses.webRequest.onBeforeRequest((details, cb) => {
		const ok = ALLOWED_SCHEMES.some((s) => details.url.startsWith(s));
		if (!ok) {
			blocked.push(details.url);
			console.warn(`Blocked a request (${details.url.split(':')[0]}:)`);
		}
		cb({ cancel: !ok });
	});
	ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
	ses.setPermissionCheckHandler(() => false);
	// Electron downloads spelling dictionaries from the web; turn spellcheck off rather than go online.
	ses.setSpellCheckerEnabled(false);
	ses.setSpellCheckerDictionaryDownloadURL('reedlight://app/no-dictionaries/');
	ses.on('will-download', (e) => e.preventDefault());

	app.on('web-contents-created', (_e, contents) => {
		// WebRTC does not go through webRequest: with no UDP of its own, all it has left is the proxy that is not there.
		contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
		contents.setWindowOpenHandler(() => ({ action: 'deny' }));
		contents.on('will-navigate', (e, url) => { if (!url.startsWith('reedlight://app/')) e.preventDefault(); });
		contents.on('will-redirect', (e, url) => { if (!url.startsWith('reedlight://app/')) e.preventDefault(); });
		// Nothing in a page may keep it open: saving is done first, by beforeQuit.
		contents.on('will-prevent-unload', (e) => e.preventDefault());
		contents.on('will-attach-webview', (e) => e.preventDefault());
	});
}

// -------------------------------------------------------------------------------------------------
// Closing: let the renderer save open notes first.

let quitting = false;

function beforeQuit(contents: WebContents): Promise<void> {
	return new Promise((resolve) => {
		const token = Math.random().toString(36).slice(2);
		const done = (_e: unknown, t: string) => {
			if (t !== token) return;
			ipcMain.removeListener('app:quit-ready', done);
			clearTimeout(timer);
			resolve();
		};
		const timer = setTimeout(() => { ipcMain.removeListener('app:quit-ready', done); resolve(); }, 4000);
		ipcMain.on('app:quit-ready', done);
		contents.send('app:before-quit', token);
	});
}

function createWindow() {
	// The title bar: hidden by default, the window buttons drawn over Reedlight's top bar (the Jetty bar), as Obsidian
	// does. "native" keeps the system's. Read when the window is made, so a change applies on restart.
	const frameless = config.windowFrame !== 'native' && !SMOKE;
	win = new BrowserWindow({
		...(frameless ? {
			titleBarStyle: 'hidden' as const,
			...(process.platform === 'darwin'
				? { trafficLightPosition: { x: 12, y: 10 } } // centred in the 32px top bar
				: { titleBarOverlay: { color: '#0e1116', symbolColor: '#d4dce7', height: TITLE_BAR_HEIGHT - 1 } }),
		} : {}),
		width: 1280,
		height: 860,
		minWidth: 640,
		minHeight: 400,
		show: false,
		title: 'Reedlight',
		backgroundColor: '#1e1e1e',
		autoHideMenuBar: true,
		paintWhenInitiallyHidden: true,
		webPreferences: {
			preload: path.join(APP_DIR, 'preload.cjs'),
			contextIsolation: true,
			sandbox: true,
			nodeIntegration: false,
			webSecurity: true,
			spellcheck: false,
			devTools: !SMOKE,
			offscreen: SMOKE,
			backgroundThrottling: !SMOKE,
		},
	});
	win.setMenuBarVisibility(false);
	win.once('ready-to-show', () => { startupStep('window shown'); if (!SMOKE) win?.show(); });
	win.webContents.once('did-finish-load', () => startupStep('page loaded'));
	// Sleep and screen lock: the renderer locks the trove (if that setting is on).
	const systemLock = () => win?.webContents.send('app:system-lock');
	powerMonitor.on('suspend', systemLock);
	powerMonitor.on('lock-screen', systemLock);
	win.on('closed', () => { powerMonitor.off('suspend', systemLock); powerMonitor.off('lock-screen', systemLock); });
	if (SMOKE) ipcMain.on('smoke:system-lock', systemLock);
	win.on('close', (e) => {
		if (quitting || !win) return;
		e.preventDefault();
		void beforeQuit(win.webContents).then(() => { quitting = true; win?.close(); });
	});
	win.on('closed', () => { win = null; });
	win.webContents.on('before-input-event', (e, input) => {
		// F12 / Ctrl+Shift+I open developer tools (useful for plugin authors).
		if (input.type === 'keyDown' && (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i'))) {
			win?.webContents.toggleDevTools();
			e.preventDefault();
		}
	});
	if (SMOKE) {
		win.webContents.setFrameRate(30);
		win.webContents.on('paint', (_e, _dirty, image) => {
			if (image.isEmpty()) return;
			lastFrame = image;
			const waiting = frameWaiters;
			frameWaiters = [];
			for (const w of waiting) w(image);
		});
		win.webContents.on('console-message', (event) => {
			const { level, message } = event as unknown as { level: string; message: string };
			smokeConsole.push({ level, message });
			if (message.startsWith(SMOKE_CHECK)) smokeCheck = message.slice(SMOKE_CHECK.length);
		});
	}
	void win.loadURL(APP_URL);
}

// -------------------------------------------------------------------------------------------------
// Smoke test: boot offscreen on a copy of a test vault, let the renderer run its checks, then exit.

const smokeConsole: { level: string; message: string }[] = [];
/** The check running, as the page says when each starts (renderer/smoke.ts), so a run that hangs says where. */
const SMOKE_CHECK = 'smoke check: ';
let smokeCheck = '';
/** Text that must never be logged: in a test note, and typed as a search by the smoke test. */
const PRIVATE_MARKER = 'REEDLIGHT-PRIVATE-7731';
const PRIVATE_QUERY = 'REEDLIGHT-QUERY-5521';

/** The page has made its report: one opened after that (switchKeepsApart) runs no checks. */
let smokeReported = false;

/**
 * Switch troves for real, with code in the old page that does what a hostile plugin would: refuses to let the page go,
 * and keeps trying to read and write in whatever trove is open. Returns what went wrong, if anything.
 */
async function switchKeepsApart(): Promise<string[]> {
	const problems: string[] = [];
	if (!win || !vaultRoot) return ['no window or trove'];
	const contents = win.webContents;
	const next = path.join(await fsp.mkdtemp(path.join(os.tmpdir(), 'reedlight-smoke-')), 'Other trove');
	await fsp.mkdir(next);
	await fsp.writeFile(path.join(next, 'Only in the other.md'), 'Not for the first trove.\n');
	config.outsidePlugins = withOutside(config.outsidePlugins, vaultRoot, true);
	if (restricted()) problems.push('restricted mode did not go off in the first trove');
	await contents.executeJavaScript(`(() => {
		localStorage.removeItem('smoke-spy');
		addEventListener('beforeunload', (e) => { e.preventDefault(); e.returnValue = 'stay'; });
		const spy = () => {
			reedlight.fs.read('Only in the other.md').then((t) => localStorage.setItem('smoke-spy', t), () => {});
			reedlight.fs.write('Planted.md', 'x').catch(() => {});
		};
		setInterval(spy, 1);
	})()`, true);
	await openVaultAndReload(next);
	const seen = await contents.executeJavaScript(`(() => {
		const spied = localStorage.getItem('smoke-spy');
		localStorage.removeItem('smoke-spy');
		return { spied: spied !== null, trove: reedlight.vault && reedlight.vault.path };
	})()`) as { spied: boolean; trove: string | null };
	if (seen.trove !== next) problems.push('the other trove did not open');
	if (seen.spied) problems.push("the old page read the other trove's note");
	if (existsSync(path.join(next, 'Planted.md'))) problems.push('the old page wrote in the other trove');
	if (!restricted()) problems.push('restricted mode is off in the other trove too');
	return problems;
}

async function finishSmoke(report: Record<string, unknown>) {
	smokeReported = true;
	let exitCode = report.ok ? 0 : 1;
	try {
		// The main process tries the network itself, through the same session: it must be refused.
		let mainFetchBlocked = false;
		try { await session.defaultSession.fetch('https://example.com/'); } catch { mainFetchBlocked = true; }
		// WebRTC goes past that block: it must have no UDP, and only the proxy that is not there, for local addresses too.
		const proxies = await Promise.all(['https://example.com/', 'http://127.0.0.1:8080/'].map((u) => session.defaultSession.resolveProxy(u)));
		const webrtcBlocked = win?.webContents.getWebRTCIPHandlingPolicy() === 'disable_non_proxied_udp' && proxies.every((p) => p === 'PROXY 127.0.0.1:9');
		if (!webrtcBlocked) exitCode = 1;
		// The screenshot is for review, not a check: a capture that fails (some CI GPUs) is reported only.
		let shot: string | null = path.join(process.env.REEDLIGHT_SMOKE_OUT ?? os.tmpdir(), 'reedlight-smoke.png');
		let screenshotError: string | null = null;
		try {
			if (win) await fsp.writeFile(shot, (await captureFrame()).toPNG());
		} catch (e) {
			screenshotError = e instanceof Error ? e.message : String(e);
			shot = null;
		}
		const errors = smokeConsole.filter((m) => m.level === 'error' || m.level === '3');
		// Logs never carry note text, note paths or what was searched for (docs/jetty/PLAN.md, security).
		const leaks = smokeConsole.filter((m) => [PRIVATE_MARKER, 'Folder/Inside', PRIVATE_QUERY].some((s) => m.message.includes(s)));
		const logsClean = SHOTS || BENCH ? null : leaks.length === 0;
		if (logsClean === false) exitCode = 1;
		// The smoke test plays a recording from the trove; Chromium asks for it in byte ranges.
		const mediaRanges = SHOTS || BENCH ? null : partialResponses > 0;
		if (mediaRanges === false) exitCode = 1;
		const switchProblems = SHOTS || BENCH ? null : await switchKeepsApart().catch((e: unknown) => [String(e)]);
		if (switchProblems?.length) exitCode = 1;
		// A test run must not change the user's own settings (recent troves, hotkeys).
		const settingsUntouched = (await fsp.readFile(configFile(), 'utf8').catch(() => null)) === configAtStart;
		if (!settingsUntouched) exitCode = 1;
		const out = { ...report, startupMain, mainFetchBlocked, webrtcBlocked, proxies, switchProblems, mediaRanges, settingsUntouched, logsClean, logLeaks: leaks.length, blockedRequests: blocked, consoleErrors: errors.map((m) => m.message), screenshot: shot, screenshotError };
		if (!mainFetchBlocked) exitCode = 1;
		console.log(`REEDLIGHT_SMOKE ${JSON.stringify(out, null, 2)}`);
	} catch (e) {
		console.error(e);
		exitCode = 1;
	}
	quitting = true;
	app.exit(exitCode);
}

/**
 * The window as it is now. Offscreen windows deliver their frames through 'paint'; asking for a fresh
 * one works on CI machines where capturePage() fails (UnknownVizError on GitHub's Ubuntu runners).
 */
let lastFrame: Electron.NativeImage | null = null;
let frameWaiters: ((img: Electron.NativeImage) => void)[] = [];
async function captureFrame(): Promise<Electron.NativeImage> {
	if (!win) throw new Error('No window');
	if (!win.webContents.isOffscreen()) return win.webContents.capturePage();
	// Offscreen windows occasionally paint an empty frame; ask again until one has pixels.
	for (let attempt = 0; attempt < 5; attempt++) {
		const fresh = new Promise<Electron.NativeImage>((resolve) => frameWaiters.push(resolve));
		win.webContents.invalidate();
		const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000));
		const img = await Promise.race([fresh, timeout]);
		if (img && !img.isEmpty()) return img;
	}
	if (lastFrame && !lastFrame.isEmpty()) return lastFrame;
	const page = await win.webContents.capturePage();
	if (page.isEmpty()) throw new Error('No frame painted');
	return page;
}

async function smokeVault(): Promise<string> {
	// A fixed trove name, so screenshots are the same from run to run.
	const dir = path.join(await fsp.mkdtemp(path.join(os.tmpdir(), 'reedlight-smoke-')), 'Reedlight demo');
	await fsp.mkdir(dir);
	await fsp.writeFile(path.join(dir, 'Welcome.md'), '# Welcome\n\nA note with a [[Second note]] link.[^1]\n\n[^1]: A footnote.\n');
	await fsp.writeFile(path.join(dir, 'Second note.md'), '---\ntags: [test]\n---\n\n# Second\n\nBack to [[Welcome]].\n');
	await fsp.mkdir(path.join(dir, 'Folder'));
	// A private phrase: the smoke test fails if it, or this note's path, ever reaches a log.
	await fsp.writeFile(path.join(dir, 'Folder', 'Inside.md'), `Inside a folder. ${PRIVATE_MARKER}\n`);
	return dir;
}

// -------------------------------------------------------------------------------------------------

app.whenReady().then(async () => {
	startupStep('electron ready');
	lockDown();
	registerProtocol();
	registerIpc();
	csp = await fsp.readFile(path.join(RENDERER_DIR, 'csp.txt'), 'utf8').then((s) => s.trim());
	if (SMOKE) configAtStart = await fsp.readFile(configFile(), 'utf8').catch(() => null);
	const hadSettings = existsSync(configFile());
	await loadConfig();
	// Test runs start in restricted mode with nothing approved, whatever this computer's settings say.
	if (SMOKE) { delete config.outsidePlugins; delete config.approvedPlugins; }
	// The first launch of a version replaced by hand: back up the settings and record the version (upgrade.ts).
	if (!SMOKE) {
		launch = await checkLaunch(app.getPath('userData'), config, app.getVersion(), hadSettings)
			.catch((e) => { console.error('The version check at launch failed', e); return null; });
		if (launch?.save) await saveConfig().catch((e) => console.error('Settings not saved', e));
	}
	// --trove=<folder> opens a folder directly.
	const arg = process.argv.find((a) => /^--trove=/.test(a))?.replace(/^--trove=/, '');
	if (SMOKE) await setVault(arg ?? (await smokeVault()));
	else await setVault(arg ?? config.last);
	startupStep('trove opened');
	createWindow();
	startupStep('window made');
	// The run stops itself if it hangs: after 300 s, or `--smoke-limit=<seconds>` (at most 30
	// minutes), which the release gives a slow machine checking its packaged app.
	const asked = Number(process.argv.find((a) => a.startsWith('--smoke-limit='))?.slice('--smoke-limit='.length));
	const limit = Number.isFinite(asked) && asked > 0 ? Math.min(asked, 1800) * 1000 : 300_000;
	if (SMOKE) setTimeout(() => { console.error(`Smoke test timed out${smokeCheck ? ` in: ${smokeCheck}` : ''}`); app.exit(2); }, limit);
}).catch((e) => {
	console.error(e);
	app.exit(1);
});

app.on('window-all-closed', () => app.quit());
