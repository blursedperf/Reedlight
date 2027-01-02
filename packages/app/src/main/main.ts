/**
 * Ragstone main process: windows, trove file access (refused outside the trove), file watching, and the
 * offline guarantees — every network request is cancelled, navigation and new windows are refused, and
 * no permission is ever granted.
 */
import { BrowserWindow, app, dialog, ipcMain, powerMonitor, protocol, session, shell, clipboard, ClipboardItem, type Session, type WebContents } from 'electron';
import { existsSync, watch, type FSWatcher } from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { isLockedFile, lockBytes, lockFile, readTroveFile, unlockFile } from './locked-files';
import { resolveInside, serveVaultFile, vaultType } from './trove-files';
import { installExample } from './example';
import { cloudTroves, cloudTrovesFolder } from './icloud';
import { neededAccess, startAccess, withAccess } from './folder-access';
import { nudgeTrove } from './sync-nudge';
import { CONFIG_NAME, USER_DATA_NAME } from './user-data';
import { checkLaunch, type LaunchCheck } from './upgrade';
import { applyTroveLayout, hasTroveConfigDir, openStarterAtStart, writeLayoutPlugins, writeStarterNotes } from './trove-layout';
import { type TroveLayout, isTroveLayout } from '../renderer/jetty/planks-model';
import { fontsOnce } from './fonts';
import { partitionOf, trovesAtStart } from './open-troves';
import { acceptsTestRequest, troveOf } from './senders';
import { withRetry } from './retry';
import { approvalOf, dialogLine, dialogName, isPluginFile, isPluginId, outsideAllowed, readTrovePlugin, withApproval, withOutside, withoutApprovals, type TrovePlugin } from './trove-plugins';

const APP_DIR = __dirname; // dist/
const RENDERER_DIR = path.join(APP_DIR, 'renderer');
const BUILTIN_PLUGINS = path.join(APP_DIR, 'plugins');
const SHOTS = process.argv.includes('--shots') || process.argv.includes('--looks');
/** Every palette in both styles (npm run looks): a screenshot run of its own. */
const LOOKS = process.argv.includes('--looks');
const BENCH = process.argv.includes('--bench');
const SMOKE = process.argv.includes('--smoke') || SHOTS || BENCH;
/**
 * Installed copies keep their settings in the "Ragstone" folder of the system's app data.
 * Run from source (npm start, the smoke runs), the app keeps them in a folder of its own ("Ragstone Dev"), so trying a
 * change never touches the installed app's: its recent troves, hotkeys, and the version What's new counts from.
 */
const FROM_SOURCE = !app.isPackaged;
app.setPath('userData', path.join(app.getPath('appData'), FROM_SOURCE ? `${USER_DATA_NAME} Dev` : USER_DATA_NAME));
/** The store this copy came from, which brings its new versions; null for one downloaded from the website. */
const STORE = process.mas ? 'Mac App Store' as const : process.windowsStore ? 'Microsoft Store' as const : null;
const DEAD_PROXY = 'http://127.0.0.1:9';
const ALLOWED_SCHEMES = ['ragstone:', 'devtools:', 'data:', 'blob:', 'chrome-extension:'];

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
	{ scheme: 'ragstone', privileges: { standard: true, secure: true, supportFetchAPI: false, corsEnabled: false, stream: true, codeCache: true } },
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
/** The trove whose window was told about it. */
let launchTold: Trove | null = null;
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

/**
 * A trove and its window. The trove a request is about is always the one whose window asked, never one the page names;
 * a window keeps its trove until it closes.
 */
interface Trove {
	/** Its folder, and the same with links followed; null for the welcome window, which has no trove. */
	readonly root: string | null;
	readonly real: string | null;
	/** Its own storage and network rules (sessionFor). */
	readonly session: Session;
	win: BrowserWindow | null;
	watcher: FSWatcher | null;
	watcherTimer: NodeJS.Timeout | null;
	/** Its window is saving before it closes. */
	closing: boolean;
	/** The person let this window change settings every trove shares, though the trove may run plugins of its own. */
	sharedAllowed: boolean;
	/** Pages being printed to PDF, by id (app:printToPdf). */
	readonly printPages: Map<string, string>;
	/** Opens its locked attachments (locked-files.ts): only while the page has the trove unlocked, and never on disk. */
	fileKey: Buffer | null;
}
/** The key to its locked attachments, or null while it is locked. A copy: locking wipes the key itself. */
const keyCopy = (t: Trove): Buffer | null => t.fileKey && Buffer.from(t.fileKey);
/** The open troves, in the order they were opened. */
const troves = new Set<Trove>();
/** The trove a test run makes its checks in. */
let smokeTrove: Trove | null = null;

function inside(root: string, p: string): boolean {
	return p === root || p.startsWith(root + path.sep);
}

/** Absolute path of a vault path, refused if it leaves the vault (also through symlinks): see resolveInside. */
async function resolvePath(t: Trove, rel: unknown): Promise<string> {
	if (!t.root || !t.real) throw new Error('No vault is open');
	return resolveInside(t.root, t.real, rel);
}

/** Whether `p` is a trove the person chose before: an open one, a recent one, or one in Ragstone's iCloud folder. */
function knownTrove(p: unknown): boolean {
	if (typeof p !== 'string' || !p || p.includes('\0')) return false;
	const resolved = path.resolve(p);
	return [...troves].some((t) => t.root === resolved)
		|| config.recent.some((r) => path.resolve(r.path) === resolved)
		|| cloudTroves(cloudTrovesFolder()).some((h) => path.resolve(h.path) === resolved);
}

/**
 * Restricted mode, on in each trove unless the person turned it off there on this device: only Ragstone's built-in
 * plugins run, and the trove's own are neither listed nor served. Only plugins:setRestricted changes it, for the
 * trove that asks, and turning it off asks in a system dialog.
 */
function restricted(t: Trove): boolean {
	return !t.root || !outsideAllowed(config.outsidePlugins, t.root);
}

/** The plugin in the trove's folder `id`, if it may run here: restricted mode is off and it is approved as it is now. */
async function approvedPlugin(t: Trove, id: string): Promise<TrovePlugin | null> {
	if (!t.root || restricted(t)) return null;
	const plugin = await readTrovePlugin(id, (rel) => resolvePath(t, rel));
	if (!plugin || plugin.manifest.id !== id || restricted(t)) return null;
	return approvalOf(config.approvedPlugins, t.root, plugin) === 'approved' ? plugin : null;
}

/** What test runs answer to confirmInSystem, which they cannot show. */
let smokeAnswer = false;

/** Ask in a dialog of the system's, which nothing in the page (a plugin, a trove's CSS) can answer, cover or reword. */
async function confirmInSystem(t: Trove, message: string, detail: string, yes: string): Promise<boolean> {
	if (SMOKE) return smokeAnswer;
	if (!t.win) return false;
	const { response } = await dialog.showMessageBox(t.win, { type: 'warning', message, detail, buttons: ['Cancel', yes], defaultId: 0, cancelId: 0, noLink: true });
	return response === 1;
}

function toRel(root: string, abs: string): string {
	return path.relative(root, abs).split(path.sep).join('/');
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

async function tree(root: string, absDir: string, out: (Stat & { path: string })[] = []): Promise<(Stat & { path: string })[]> {
	let entries;
	try { entries = await fsp.readdir(absDir, { withFileTypes: true }); } catch { return out; }
	for (const e of entries) {
		if (e.name.startsWith('.') || e.isSymbolicLink()) continue;
		const abs = path.join(absDir, e.name);
		const st = await statOf(abs);
		if (!st) continue;
		out.push({ path: toRel(root, abs), ...st });
		if (st.type === 'folder') await tree(root, abs, out);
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
		const tmp = path.join(path.dirname(abs), `.${path.basename(abs)}.${process.pid}.${++writeCount}.ragstone-tmp`);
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

function stopWatching(t: Trove) {
	if (t.watcherTimer) { clearTimeout(t.watcherTimer); t.watcherTimer = null; }
	t.watcher?.close();
	t.watcher = null;
}

function startWatching(t: Trove) {
	const root = t.root;
	if (!root) return;
	const pending = new Set<string>();
	const flush = async () => {
		t.watcherTimer = null;
		const paths = [...pending];
		pending.clear();
		const events = [];
		for (const rel of paths) events.push({ path: rel, stat: await statOf(path.join(root, rel)) });
		if (events.length && t.win && !t.win.isDestroyed()) t.win.webContents.send('fs:events', events);
	};
	try {
		t.watcher = watch(root, { recursive: true }, (_type, filename) => {
			if (!filename) return;
			const rel = filename.toString().split(path.sep).join('/');
			if (rel.split('/').some((s) => s.startsWith('.'))) return;
			pending.add(rel);
			if (!t.watcherTimer) t.watcherTimer = setTimeout(() => { void flush(); }, 150);
		});
		t.watcher.on('error', (e) => console.error('Watcher error', e));
	} catch (e) {
		console.error('Could not watch the trove', e);
	}
}

/** Keep which troves are open, for the next start. The last window to close stays: closing it quits. */
async function rememberOpen() {
	const open = [...troves].flatMap((t) => t.root ?? []);
	if (!open.length || leaving) return;
	config.open = open;
	if (!SMOKE) await saveConfig();
}

/** The folder at `p` with its links followed, or null if it is not one. */
async function realFolder(p: string): Promise<string | null> {
	return (await statOf(p))?.type === 'folder' ? fsp.realpath(p).catch(() => null) : null;
}

/** The troves the Mac App Store copy must be able to open again: the recent ones and those open now or at the start. */
function knownFolders(): string[] {
	return [...config.recent.map((r) => r.path), ...trovesAtStart(config), ...[...troves].flatMap((t) => t.root ?? [])];
}

/** Ask for a folder in the system's dialog; null if none is chosen. The Mac App Store copy keeps its access to it. */
async function pickFolder(t: Trove, options: Electron.OpenDialogOptions): Promise<string | null> {
	const r = await dialog.showOpenDialog(t.win!, { ...options, securityScopedBookmarks: process.mas === true });
	const p = r.filePaths[0];
	if (r.canceled || !p) return null;
	const bookmark = r.bookmarks?.[0];
	if (process.mas && bookmark) {
		config.folderAccess = withAccess(config.folderAccess, p, bookmark);
		if (!SMOKE) await saveConfig();
	}
	return p;
}

/** Bring a trove's window to the front. */
function showTrove(t: Trove) {
	if (!t.win || SMOKE) return;
	if (t.win.isMinimized()) t.win.restore();
	t.win.show();
	t.win.focus();
}

/**
 * Open the trove at `p` in a window of its own, or bring its window forward if it has one; false if there is no such
 * folder. The welcome window it was opened `from` goes; a trove's window stays as it is.
 */
async function openTrove(p: string, from: Trove | null): Promise<boolean> {
	const root = path.resolve(p);
	const real = await realFolder(root);
	if (!real) return false;
	let there: Trove | undefined;
	// By its real folder, so one trove never has two windows. One that is closing is waited for, then opened again.
	while ((there = [...troves].find((t) => t.real === real))?.closing) await new Promise<void>((resolve) => there!.win!.once('closed', () => resolve()));
	if (there) showTrove(there);
	else await addTrove(root, real);
	if (from && !from.root) from.win?.destroy();
	return true;
}

/** A new window for a trove, or the welcome window (nulls). */
async function addTrove(root: string | null, real: string | null): Promise<Trove> {
	const slot = sessionFor(partitionOf(real, !SMOKE));
	const t: Trove = { root, real, session: slot.session, win: null, watcher: null, watcherTimer: null, closing: false, sharedAllowed: false, printPages: new Map(), fileKey: null };
	slot.trove = t;
	troves.add(t);
	if (SMOKE) smokeTrove ??= t;
	if (root) {
		config.last = root;
		config.recent = [{ path: root, name: path.basename(root), time: Date.now() }, ...config.recent.filter((r) => r.path !== root)].slice(0, 12);
		await rememberOpen();
	}
	await slot.ready;
	startWatching(t);
	createWindow(t);
	return t;
}

/**
 * Give a trove a new window in place of the one it has, which ends whatever ran in the old page (a plugin), even one
 * that will not stop. Requests are taken only from a trove's own window, so the old page loses the trove at once.
 */
async function replaceWindow(t: Trove) {
	const old = t.win;
	if (!old || t.closing) return;
	await beforeQuit(old.webContents);
	if (t.win !== old || old.isDestroyed()) return;
	createWindow(t, old);
	old.destroy();
}

// -------------------------------------------------------------------------------------------------
// IPC

/** Answer a page's requests; `fn` gets the trove whose window asked, then what the page sent. */
function handle(channel: string, fn: (t: Trove, ...args: any[]) => unknown) {
	ipcMain.handle(channel, async (event, ...args) => {
		const t = troveOf(event.sender, troves);
		if (!t) throw new Error('Unknown sender');
		return fn(t, ...args);
	});
}

function registerIpc() {
	ipcMain.on('host:info', (e) => {
		const t = troveOf(e.sender, troves);
		const checks = SMOKE && t === smokeTrove && !smokeReported;
		// What the update changed is told once, in the first trove's window.
		const news = launch && t?.root && (!launchTold || launchTold === t) ? launch : null;
		if (news) launchTold = t;
		e.returnValue = {
			platform: process.platform,
			appVersion: app.getVersion(),
			store: STORE,
			vault: t?.root ? { path: t.root, name: path.basename(t.root) } : null,
			isSmoke: checks,
			isShots: checks && SHOTS,
			isLooks: checks && LOOKS,
			isBench: checks && BENCH,
			frameless: config.windowFrame !== 'native' && !SMOKE,
			launch: news && (news.kind === 'upgrade' || news.kind === 'downgrade') ? { kind: news.kind, from: news.from, backup: news.backup } : null,
		};
	});
	// The colours of the window buttons drawn over the top bar (Windows and Linux), following the theme.
	handle('app:titleBarColors', (t, c: { color: string; symbol: string }) => {
		if (!t.win || process.platform === 'darwin' || config.windowFrame === 'native' || SMOKE) return;
		try { t.win.setTitleBarOverlay({ color: c.color, symbolColor: c.symbol, height: TITLE_BAR_HEIGHT - 1 }); } catch { /* no overlay */ }
	});
	// Restart Ragstone (for settings read when the window is made).
	// Quitting saves every trove's open notes first.
	handle('app:relaunch', () => { if (SMOKE) return; app.relaunch(); app.quit(); });
	handle('fs:tree', async (t, rel: string) => tree(t.root!, await resolvePath(t, rel)));
	handle('fs:stat', async (t, rel: string) => statOf(await resolvePath(t, rel)));
	handle('fs:exists', async (t, rel: string) => existsSync(await resolvePath(t, rel)));
	handle('fs:read', async (t, rel: string) => (await readTroveFile(await resolvePath(t, rel), keyCopy(t))).toString('utf8'));
	handle('fs:readBinary', async (t, rel: string) => new Uint8Array(await readTroveFile(await resolvePath(t, rel), keyCopy(t))));
	handle('fs:write', async (t, rel: string, data: string) => atomicWrite(await resolvePath(t, rel), String(data)));
	handle('fs:writeBinary', async (t, rel: string, data: Uint8Array, locked?: boolean) => {
		const abs = await resolvePath(t, rel);
		return atomicWrite(abs, locked ? lockBytes(fileKeyOf(t), data) : Buffer.from(data));
	});
	handle('fs:append', async (t, rel: string, data: string) => atomicWrite(await resolvePath(t, rel), String(data), true));
	handle('fs:mkdir', async (t, rel: string) => { await fsp.mkdir(await resolvePath(t, rel), { recursive: true }); });
	handle('fs:list', async (t, rel: string) => {
		const abs = await resolvePath(t, rel);
		const files: string[] = [];
		const folders: string[] = [];
		for (const e of await fsp.readdir(abs, { withFileTypes: true })) {
			const r = toRel(t.root!, path.join(abs, e.name));
			(e.isDirectory() ? folders : files).push(r);
		}
		return { files, folders };
	});
	handle('fs:remove', async (t, rel: string) => { const abs = await resolvePath(t, rel); await withRetry(() => fsp.unlink(abs)); });
	handle('fs:rmdir', async (t, rel: string, recursive: boolean) => {
		const abs = await resolvePath(t, rel);
		if (abs === t.root) throw new Error('Cannot remove the trove');
		await withRetry(() => fsp.rm(abs, { recursive: !!recursive }));
	});
	handle('fs:rename', async (t, from: string, to: string) => {
		// Both looked up at once, so both are in the trove that was open when this was asked.
		const [a, b] = await Promise.all([resolvePath(t, from), resolvePath(t, to)]);
		await fsp.mkdir(path.dirname(b), { recursive: true });
		await withRetry(() => fsp.rename(a, b));
	});
	handle('fs:copy', async (t, from: string, to: string) => {
		const [a, b] = await Promise.all([resolvePath(t, from), resolvePath(t, to)]);
		await fsp.mkdir(path.dirname(b), { recursive: true });
		await fsp.copyFile(a, b);
	});
	handle('fs:trash', async (t, rel: string) => {
		const abs = await resolvePath(t, rel);
		if (abs === t.root) throw new Error('Cannot remove the trove');
		try { await shell.trashItem(abs); return true; } catch { return false; }
	});

	// Locked attachments: the page gives the key when the trove is unlocked, and takes it back when it locks.
	// Each use has a copy: locking wipes the key, and a file half-way through being locked must not go on with a blank one.
	const fileKeyOf = (t: Trove): Buffer => {
		const key = keyCopy(t);
		if (!key) throw new Error('locked: Unlock Ragstone to change encrypted files.');
		return key;
	};
	handle('lock:key', (t, key: Uint8Array | null) => {
		t.fileKey?.fill(0);
		t.fileKey = key ? Buffer.from(key) : null;
		if (t.fileKey && t.fileKey.length !== 32) { t.fileKey = null; throw new Error('Not a key'); }
	});
	handle('lock:file', async (t, rel: string, settled: boolean) => {
		const abs = await resolvePath(t, rel);
		return await lockFile(abs, fileKeyOf(t), !!settled) ? statOf(abs) : null;
	});
	handle('lock:open', async (t, rel: string) => {
		const abs = await resolvePath(t, rel);
		await unlockFile(abs, fileKeyOf(t));
		return statOf(abs);
	});
	handle('lock:which', async (t, rels: string[]) => {
		const out: string[] = [];
		for (const rel of rels) if (await isLockedFile(await resolvePath(t, rel).catch(() => ''))) out.push(rel);
		return out;
	});

	handle('plugins:list', async (t) => {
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
		const root = t.root;
		if (!root || restricted(t)) return out;
		for (const name of await folders(path.join(root, '.ragstone', 'plugins'))) {
			const plugin = await readTrovePlugin(name, (rel) => resolvePath(t, rel));
			if (!plugin || ids.has(plugin.manifest.id)) continue;
			ids.add(plugin.manifest.id);
			out.push({ manifest: plugin.manifest, source: 'vault', hasStyles: !!plugin.files['styles.css'], approval: approvalOf(config.approvedPlugins, root, plugin) });
		}
		return out;
	});
	handle('plugins:restricted', (t) => restricted(t));
	// Restricted mode, in the trove that asks. Turning it on forgets its approvals and gives it a new window, which
	// ends any plugin code running in this one.
	handle('plugins:setRestricted', async (t, on: unknown) => {
		const root = t.root;
		if (!root) return false;
		if (on !== true) {
			if (!restricted(t)) return true;
			const yes = await confirmInSystem(t, `Turn off restricted mode in “${dialogLine(path.basename(root))}”?`,
				'Plugins kept in a trove are programs written by other people. One you approve can read and change every note in the trove, including encrypted notes while Ragstone is unlocked, and read the clipboard.\n\nRagstone will still ask before it runs each one, and again if one changes. Your other troves are not affected.',
				'Turn Off');
			if (!yes) return false;
			config.outsidePlugins = withOutside(config.outsidePlugins, root, true);
			if (!SMOKE) await saveConfig();
			return true;
		}
		config.outsidePlugins = withOutside(config.outsidePlugins, root, false);
		config.approvedPlugins = withoutApprovals(config.approvedPlugins, root);
		if (SMOKE) return true;
		await saveConfig();
		await replaceWindow(t);
		return true;
	});
	// Ask whether the open trove's plugins `ids` may run; answers with those that now may. What is approved is the files
	// as they were read before asking, so a plugin changed while the question is open is not approved.
	handle('plugins:approve', async (t, ids: unknown) => {
		const root = t.root;
		if (!root || restricted(t) || !Array.isArray(ids)) return [];
		const found: TrovePlugin[] = [];
		for (const id of new Set<unknown>(ids)) {
			if (!isPluginId(id) || existsSync(path.join(BUILTIN_PLUGINS, id))) continue;
			const plugin = await readTrovePlugin(id, (rel) => resolvePath(t, rel));
			if (plugin?.manifest.id === id) found.push(plugin);
		}
		if (!found.length) throw new Error('Its files could not be read. A plugin\'s folder must have the same name as the id in its manifest.json.');
		const asking = found.filter((p) => approvalOf(config.approvedPlugins, root, p) !== 'approved');
		if (asking.length) {
			const lines = asking.slice(0, 12).map((p) => `• ${dialogName(p)}${approvalOf(config.approvedPlugins, root, p) === 'changed' ? ': changed since you approved it' : ''}`);
			if (asking.length > lines.length) lines.push(`• and ${asking.length - lines.length} more`);
			const yes = await confirmInSystem(t, asking.length === 1 ? 'Run this trove\'s own plugin?' : `Run this trove's own ${asking.length} plugins?`,
				`${lines.join('\n')}\n\nA plugin is a program: it can read and change every note in this trove. Approve it only if you wrote it or trust whoever did.`,
				'Approve');
			if (!yes || restricted(t)) return found.filter((p) => !asking.includes(p)).map((p) => p.manifest.id);
			for (const p of asking) config.approvedPlugins = withApproval(config.approvedPlugins, root, p.manifest.id, p.hash);
			if (!SMOKE) await saveConfig();
		}
		return found.map((p) => p.manifest.id);
	});
	// Take back the approval of one of the open trove's plugins: turning it on asks again.
	handle('plugins:forget', async (t, id: unknown) => {
		if (!t.root || typeof id !== 'string') return;
		config.approvedPlugins = withApproval(config.approvedPlugins, t.root, id, null);
		if (!SMOKE) await saveConfig();
	});

	handle('app:getConfig', () => config);
	// Test runs (smoke, screenshots, benchmark) change settings in memory only: never the user's own file.
	handle('app:setConfig', async (t, patch: Record<string, unknown>) => {
		// Only the app-wide settings the page keeps here. Recent troves, restricted mode and which plugins are approved
		// are the main process's own (plugins:*), so no script in the page can rewrite them.
		const keys = patch && typeof patch === 'object' ? Object.keys(patch) : [];
		const refused = keys.filter((k) => !PAGE_SETTINGS.has(k));
		if (refused.length) throw new Error(`Not a setting the page can change: ${refused.join(', ')}`);
		const changed = keys.filter((k) => !isDeepStrictEqual(config[k], patch[k]));
		if (!changed.length) return;
		// These are for every trove. One that may run plugins of its own could change them unasked, so the person is asked,
		// once for each window.
		if (!restricted(t) && !t.sharedAllowed) {
			t.sharedAllowed = await confirmInSystem(t, `Let “${dialogLine(path.basename(t.root!))}” change settings for all your troves?`,
				'Hotkeys for every trove, trove templates and the title bar are shared by all your troves. This trove can run plugins of its own, so Ragstone asks first.\n\nIf you did not just change one of these, choose Cancel.',
				'Allow');
			if (!t.sharedAllowed) throw new Error('Not allowed to change settings for every trove');
		}
		for (const k of changed) config[k] = patch[k];
		if (!SMOKE) await saveConfig();
		for (const other of troves) if (other !== t) other.win?.webContents.send('app:config-changed');
	});
	// Recent troves, newest first; a folder that has gone is listed as missing so it can be removed.
	// Recent troves, then any in the iPhone app's iCloud folder that are not among them yet (made on the iPhone).
	handle('app:recent', (t) => {
		const isOpen = (p: string) => [...troves].some((o) => o.root === path.resolve(p));
		const recent = config.recent.map((r) => ({ ...r, missing: !existsSync(r.path), current: r.path === t.root, open: isOpen(r.path) }));
		const known = new Set(config.recent.map((r) => path.resolve(r.path)));
		const fromCloud = cloudTroves(cloudTrovesFolder())
			.filter((h) => !known.has(path.resolve(h.path)))
			.map((h) => ({ path: h.path, name: h.name, time: 0, missing: false, current: h.path === t.root, open: isOpen(h.path), cloud: true }));
		return [...recent, ...fromCloud];
	});
	handle('app:forgetVault', async (t, p: string) => {
		config.recent = config.recent.filter((r) => r.path !== p);
		if (process.mas) config.folderAccess = neededAccess(config.folderAccess, knownFolders());
		if (config.last === p) config.last = t.root;
		if (!SMOKE) await saveConfig();
	});
	// The example trove: copied into Documents the first time, opened as it is after that.
	handle('app:openExample', async (t) => {
		let parent = app.getPath('documents');
		if (process.mas) {
			// The sandbox's own Documents is out of sight: ask for the real one, or another folder.
			const picked = await pickFolder(t, { title: 'Where to put the example trove', message: 'Choose where to put the example trove', buttonLabel: 'Put it here', properties: ['openDirectory', 'createDirectory'], defaultPath: path.join(os.userInfo().homedir, 'Documents') });
			if (!picked) return '';
			parent = picked;
		}
		const dest = await installExample(path.join(APP_DIR, 'example-trove'), parent);
		await openTrove(dest, t);
		return dest;
	});
	handle('app:chooseVault', async (t, create: boolean, layout?: unknown) => {
		// A new trove: in the iPhone app's iCloud folder first, when there is one, so it is on the iPhone and iPad too.
		const cloud = create ? cloudTrovesFolder() : null;
		const p = await pickFolder(t, { title: create ? 'Create a trove in a folder' : 'Open a folder as a trove', properties: ['openDirectory', 'createDirectory'], ...(cloud ? { defaultPath: cloud } : {}) });
		if (!p) return false;
		// One that is open already is only shown: its window has its own planks and notes.
		const real = await realFolder(p);
		if ([...troves].some((o) => o.real === real)) return openTrove(p, t);
		// A new trove starts with the layout chosen (Generic by default, a Legal option, or a template; Legal leaves all built-in planks shown).
		// Opening a plain folder that has never been a Ragstone trove before also starts with Generic planks.
		if (create) {
			const chosen = layout === undefined ? 'generic' : layout;
			if (chosen === 'generic' || (!!chosen && typeof chosen === 'object')) await applyTroveLayout(p, chosen as Parameters<typeof applyTroveLayout>[1]);
			// Generic, Legal (AGLC4) and Legal (Bluebook) each start with their built-in plugins turned on.
			if (isTroveLayout(chosen)) await writeLayoutPlugins(p, chosen).catch((e: unknown) => console.error('Could not turn on the starting plugins', e));
			// Every new trove starts with its starter note(s) and workspace layout unless its folder already has notes.
			const startLayout: TroveLayout = isTroveLayout(chosen) ? chosen : 'generic';
			if (await writeStarterNotes(p, startLayout).catch((e: unknown) => { console.error('Could not write the starter notes', e); return false; })) {
				await openStarterAtStart(p, startLayout).catch((e: unknown) => console.error('Could not open the starter workspace', e));
			}
		} else if (!hasTroveConfigDir(p)) {
			await applyTroveLayout(p, 'generic');
		}
		return openTrove(p, t);
	});
	handle('app:openVault', async (t, p: string) => {
		// Only a trove the person chose before: one in the recent list or Ragstone's iCloud folder (the picker adds new ones).
		if (!knownTrove(p)) return false;
		return openTrove(p, t);
	});
	// Nudge cloud sync and hydrate text/config files in the trove that asks or a known recent/cloud trove.
	handle('app:refreshVault', async (t, target?: unknown) => {
		let dir: string | null = null;
		if (target === undefined || target === null || target === '') {
			dir = t.root;
		} else if (typeof target === 'string' && !target.includes('\0')) {
			const resolved = path.resolve(target);
			if (knownTrove(resolved)) dir = resolved;
		}
		if (!dir) return { ok: false, nudged: false, filesChecked: 0, failed: 0 };
		return nudgeTrove(dir);
	});
	handle('app:showItemInFolder', async (t, rel: string) => { shell.showItemInFolder(await resolvePath(t, rel)); });
	handle('clipboard:writeText', (_t, text: string) => { clipboard.writeText(String(text)); });
	handle('clipboard:readText', () => clipboard.readText());
	// Both forms in one item, so a word processor takes the HTML and a plain field the text.
	handle('clipboard:writeRich', (_t, html: string, text: string) => clipboard.write([new ClipboardItem({ 'text/html': String(html), 'text/plain': String(text) })]));
	// Fonts and character maps the PDF viewer ships (pdf.js asks for them by name; nothing else is read).
	handle('pdf:asset', async (_t, kind: string, name: string) => {
		if (!['standard_fonts', 'cmaps'].includes(kind) || typeof name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) throw new Error('Not a PDF asset');
		return new Uint8Array(await fsp.readFile(path.join(APP_DIR, 'pdfjs', kind, name)));
	});
	// Spelling dictionaries shipped with the app (read on demand; only these languages).
	handle('spell:dictionary', async (_t, lang: string) => {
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
	// scripts lays it out and prints it. Its pictures and fonts come from ragstone:// like the app's; nothing else loads.
	handle('app:printToPdf', async (t, html: string, options?: { landscape?: boolean; pageSize?: string }) => {
		if (typeof html !== 'string' || html.length > 50_000_000) throw new Error('Nothing to print');
		const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
		t.printPages.set(id, html);
		const page = new BrowserWindow({
			show: false, width: 900, height: 1200,
			webPreferences: { session: t.session, sandbox: true, contextIsolation: true, javascript: false, nodeIntegration: false, spellcheck: false },
		});
		try {
			page.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
			page.webContents.on('will-navigate', (e) => e.preventDefault());
			await page.loadURL(`ragstone://app/print/${id}.html`);
			const size = ['A4', 'Letter', 'Legal', 'A3', 'A5'].includes(String(options?.pageSize)) ? String(options!.pageSize) : 'A4';
			const pdf = await page.webContents.printToPDF({
				pageSize: size as 'A4', landscape: !!options?.landscape, printBackground: true, preferCSSPageSize: true,
				margins: { top: 0.75, bottom: 0.75, left: 0.8, right: 0.8 },
				displayHeaderFooter: true, headerTemplate: '<span></span>',
				footerTemplate: '<div style="width:100%;font-size:8px;color:#666;text-align:center;font-family:sans-serif"><span class="pageNumber"></span></div>',
			});
			return new Uint8Array(pdf);
		} finally {
			t.printPages.delete(id);
			page.destroy();
		}
	});
	handle('app:notices', () => fsp.readFile(path.join(APP_DIR, 'THIRD_PARTY_NOTICES.txt'), 'utf8').catch(() => ''));
	// Ends a test run (and quits): only in one, and only from the main window.
	ipcMain.on('smoke:report', (e, report) => {
		if (!acceptsTestRequest(SMOKE, e.sender, smokeTrove?.win)) return;
		void finishSmoke(report);
	});
	// Test runs: the real pointer moves, so a check sees :hover as a person would.
	ipcMain.handle('smoke:pointer', (e, x: unknown, y: unknown) => {
		if (!acceptsTestRequest(SMOKE, e.sender, smokeTrove?.win) || typeof x !== 'number' || typeof y !== 'number') return;
		smokeTrove!.win!.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) });
	});
	// Test runs: what the system dialogs they cannot show are answered with from now on.
	ipcMain.handle('smoke:answer', (e, yes: unknown) => {
		if (acceptsTestRequest(SMOKE, e.sender, smokeTrove?.win)) smokeAnswer = yes === true;
	});
	if (SMOKE) ipcMain.on('smoke:system-lock', systemLock);
	ipcMain.handle('smoke:focus', async (_e, on: boolean) => {
		if (!SMOKE || !smokeTrove?.win) return;
		const { webContents } = smokeTrove.win;
		if (!webContents.debugger.isAttached()) webContents.debugger.attach();
		await webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: on === true });
		if (!on) webContents.debugger.detach();
	});
	// Screenshot mode: the renderer asks for a capture of the window as it is now.
	ipcMain.handle('smoke:capture', async (_e, name: string) => {
		if (!SMOKE || !smokeTrove?.win || !/^[a-z0-9-]+$/.test(name)) return null;
		const dir = process.env.RAGSTONE_SMOKE_OUT ?? os.tmpdir();
		await fsp.mkdir(dir, { recursive: true });
		const file = path.join(dir, `${name}.png`);
		await fsp.writeFile(file, (await captureFrame()).toPNG());
		return file;
	});
}

const APP_URL = 'ragstone://app/index.html';
// -------------------------------------------------------------------------------------------------
// Serving the app, plugins and trove files (pictures, PDFs, media: see trove-files.ts) over ragstone://app/

const MIME: Record<string, string> = {
	'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
	'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp',
	'.avif': 'image/avif', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
};

let csp = '';
/** The PDF worker's own policy: it does not take the page's. */
let workerCsp = '';
/** What a harmful PDF would try if it took the worker over: the bridge, a trove file, the app's files and the network. */
const WORKER_PROBE = `(async () => {
	const got = [];
	if ('ragstone' in self) got.push('the bridge');
	for (const u of ['ragstone://app/vault/Probe.pdf', 'ragstone://app/index.html', 'https://example.com/']) await fetch(u).then(() => got.push(u), () => {});
	postMessage(got);
})();`;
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

/** Serve the app, and the files of the trove that has this session now, to the pages in it. */
function registerProtocol(slot: SessionSlot) {
	slot.session.protocol.handle('ragstone', async (req) => {
		const t = slot.trove;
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
		if (parts[0] === 'print' && parts.length === 2) {
			const html = t?.printPages.get(parts[1]!.replace(/\.html$/, ''));
			if (html === undefined) return new Response('Not found', { status: 404 });
			return new Response(html, { headers: {
				'content-type': 'text/html; charset=utf-8',
				'content-security-policy': "default-src 'none'; img-src ragstone: data: blob:; style-src 'unsafe-inline' ragstone:; font-src ragstone: data:; script-src 'none'; form-action 'none'; base-uri 'none'",
			} });
		}
		if (parts[0] === 'plugins' && parts.length === 3) {
			const [, id, file] = parts as [string, string, string];
			if (!isPluginFile(file) || !isPluginId(id)) return new Response('Forbidden', { status: 403 });
			const builtin = path.join(BUILTIN_PLUGINS, id, file);
			if (existsSync(builtin)) return serve(builtin);
			// A trove's own only with restricted mode off, and approved as it is now (plugins:approve): the page checks too,
			// but this way nothing in it can load other code by URL. What is sent is the very bytes that were checked.
			const data = t ? (await approvedPlugin(t, id))?.files[file] : undefined;
			if (!data) return new Response('Not found', { status: 404 });
			return new Response(new Uint8Array(data), { headers: { 'content-type': MIME[path.extname(file)]!, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } });
		}
		if (parts[0] === 'vault') {
			const rel = parts.slice(1).join('/');
			if (!vaultType(rel)) return new Response('Forbidden', { status: 403 });
			const abs = t ? await resolvePath(t, rel).catch(() => null) : null;
			if (!abs) return new Response('Not found', { status: 404 });
			const res = await serveVaultFile(abs, req, t ? keyCopy(t) : null);
			if (SMOKE && res.status === 206) partialResponses++;
			return res;
		}
		if (parts.join('/') === 'pdf/worker.js') {
			if (!workerCsp) return new Response('No policy', { status: 500 });
			// The smoke test starts one that tries to get out, held by the same policy.
			if (SMOKE && url.search === '?probe') return new Response(WORKER_PROBE, { headers: { 'content-type': MIME['.js']!, 'content-security-policy': workerCsp } });
			return serve(path.join(RENDERER_DIR, 'pdf', 'worker.js'), { 'content-security-policy': workerCsp });
		}
		const abs = path.join(RENDERER_DIR, ...parts);
		if (!inside(RENDERER_DIR, abs)) return new Response('Forbidden', { status: 403 });
		return serve(abs);
	});
}

// -------------------------------------------------------------------------------------------------
// Lockdown

let blocked: string[] = [];

/** A session and the trove whose window uses it now (none once it has closed). */
interface SessionSlot { session: Session; trove: Trove | null; ready: Promise<void>; }
/** By partition name. A session lasts until Ragstone quits, so a trove opened again gets the one it had. */
const sessions = new Map<string, SessionSlot>();

/** The session called `partition`, locked down and serving ragstone://. Every page is in one of these. */
function sessionFor(partition: string): SessionSlot {
	let slot = sessions.get(partition);
	if (!slot) {
		const ses = session.fromPartition(partition);
		slot = { session: ses, trove: null, ready: lockSession(ses) };
		sessions.set(partition, slot);
		registerProtocol(slot);
	}
	return slot;
}

/** The offline rules of a session. Each session has its own, so none may be used before this. */
function lockSession(ses: Session): Promise<void> {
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
	ses.setSpellCheckerDictionaryDownloadURL('ragstone://app/no-dictionaries/');
	ses.on('will-download', (e) => e.preventDefault());
	return ses.setProxy({ mode: 'fixed_servers', proxyRules: DEAD_PROXY, proxyBypassRules: '<-loopback>' });
}

function lockDown() {
	// No page uses the default session; it is locked all the same.
	void lockSession(session.defaultSession);
	app.on('web-contents-created', (_e, contents) => {
		// WebRTC does not go through webRequest: with no UDP of its own, all it has left is the proxy that is not there.
		contents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
		contents.setWindowOpenHandler(() => ({ action: 'deny' }));
		contents.on('will-navigate', (e, url) => { if (!url.startsWith('ragstone://app/')) e.preventDefault(); });
		contents.on('will-redirect', (e, url) => { if (!url.startsWith('ragstone://app/')) e.preventDefault(); });
		// Nothing in a page may keep it open: saving is done first, by beforeQuit.
		contents.on('will-prevent-unload', (e) => e.preventDefault());
		contents.on('will-attach-webview', (e) => e.preventDefault());
	});
}

// -------------------------------------------------------------------------------------------------
// Closing: let the renderer save open notes first.

/** Every trove has saved: the windows may go. */
let quitting = false;
/** Ragstone is quitting: the troves open now are the ones to open next time. */
let leaving = false;

app.on('before-quit', (e) => {
	if (quitting) return;
	e.preventDefault();
	if (leaving) return;
	leaving = true;
	void Promise.all([...troves].map((t) => t.win && !t.closing ? beforeQuit(t.win.webContents) : undefined)).then(() => { quitting = true; app.quit(); });
});

/** Sleep and screen lock: each page locks its trove (if that setting is on). */
function systemLock() {
	for (const t of troves) t.win?.webContents.send('app:system-lock');
}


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

/** How far a new window is from the one in front, so both can be seen. */
const CASCADE = 28;

/** Make a trove's window: in the place of `instead`, or a little down and across from the one in front. */
function createWindow(t: Trove, instead?: BrowserWindow) {
	// While they are opened together at the start none has the keyboard yet: the one opened before this, then.
	const front = BrowserWindow.getFocusedWindow() ?? [...troves].filter((o) => o !== t).at(-1)?.win;
	const place = instead?.getNormalBounds() ?? (front && !front.isFullScreen() && !front.isMaximized() ? { ...front.getBounds(), x: front.getBounds().x + CASCADE, y: front.getBounds().y + CASCADE } : { width: 1280, height: 860 });
	// The title bar: hidden by default, the window buttons drawn over Ragstone's top bar (the Jetty bar), as Obsidian
	// does. "native" keeps the system's. Read when the window is made, so a change applies on restart.
	const frameless = config.windowFrame !== 'native' && !SMOKE;
	const w = new BrowserWindow({
		...(frameless ? {
			titleBarStyle: 'hidden' as const,
			...(process.platform === 'darwin'
				? { trafficLightPosition: { x: 12, y: 10 } } // centred in the 32px top bar
				: { titleBarOverlay: { color: '#0e1116', symbolColor: '#d4dce7', height: TITLE_BAR_HEIGHT - 1 } }),
		} : {}),
		...place,
		minWidth: 640,
		minHeight: 400,
		show: false,
		title: 'Ragstone',
		backgroundColor: '#1e1e1e',
		autoHideMenuBar: true,
		paintWhenInitiallyHidden: true,
		webPreferences: {
			session: t.session,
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
	const full = instead?.isFullScreen();
	const maximised = instead?.isMaximized();
	w.setMenuBarVisibility(false);
	w.once('ready-to-show', () => { startupStep('window shown'); if (SMOKE) return; if (instead) { if (full) w.setFullScreen(true); else if (maximised) w.maximize(); } w.show(); });
	w.webContents.once('did-finish-load', () => startupStep('page loaded'));
	w.on('close', (e) => {
		if (quitting) return;
		e.preventDefault();
		if (t.closing || leaving) return;
		t.closing = true;
		void beforeQuit(w.webContents).then(() => w.destroy());
	});
	w.on('closed', () => {
		if (t.win !== w) return; // another has taken its place (replaceWindow)
		t.win = null;
		t.fileKey?.fill(0);
		t.fileKey = null;
		troves.delete(t);
		stopWatching(t);
		const slot = [...sessions.values()].find((o) => o.trove === t);
		if (slot) slot.trove = null;
		rememberOpen().catch((e: unknown) => console.error('Settings not saved', e));
	});
	w.webContents.on('before-input-event', (e, input) => {
		// F12 / Ctrl+Shift+I open developer tools (useful for plugin authors).
		if (input.type === 'keyDown' && (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i'))) {
			w.webContents.toggleDevTools();
			e.preventDefault();
		}
	});
	if (SMOKE && t === smokeTrove) {
		// A window never shown has no keyboard focus: pretended, so the keyboard's ring shows and can be measured.
		if (LOOKS) {
			w.webContents.debugger.attach();
			void w.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
		}
		w.webContents.setFrameRate(30);
		w.webContents.on('paint', (_e, _dirty, image) => {
			if (image.isEmpty()) return;
			lastFrame = image;
			const waiting = frameWaiters;
			frameWaiters = [];
			for (const w of waiting) w(image);
		});
		w.webContents.on('console-message', (event) => {
			const { level, message } = event as unknown as { level: string; message: string };
			smokeConsole.push({ level, message });
			if (message.startsWith(SMOKE_CHECK)) smokeCheck = message.slice(SMOKE_CHECK.length);
		});
	}
	t.win = w;
	void w.loadURL(APP_URL);
}

// -------------------------------------------------------------------------------------------------
// Smoke test: boot offscreen on a copy of a test vault, let the renderer run its checks, then exit.

const smokeConsole: { level: string; message: string }[] = [];
/** The check running, as the page says when each starts (renderer/smoke.ts), so a run that hangs says where. */
const SMOKE_CHECK = 'smoke check: ';
let smokeCheck = '';
/** Text that must never be logged: in a test note, and typed as a search by the smoke test. */
const PRIVATE_MARKER = 'RAGSTONE-PRIVATE-7731';
const PRIVATE_QUERY = 'RAGSTONE-QUERY-5521';

/** The page has made its report: one opened in its place after that runs no checks. */
let smokeReported = false;

/** Run code in a trove's page, once it has loaded. */
async function inPage<T>(t: Trove, code: string): Promise<T> {
	const contents = t.win!.webContents;
	if (contents.isLoading()) await new Promise<void>((resolve) => contents.once('did-finish-load', () => resolve()));
	return contents.executeJavaScript(code, true) as Promise<T>;
}

/**
 * Open a second trove beside the first, with code in the first's page that does what a hostile plugin would: keeps trying
 * to read and write in the other, and will not let its page go. Returns what went wrong, if anything.
 */
async function trovesKeepApart(): Promise<string[]> {
	const problems: string[] = [];
	const first = smokeTrove;
	const windows = () => troves.size;
	if (!first?.win || !first.root) return ['no window or trove'];
	const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'ragstone-smoke-'));
	const next = path.join(dir, 'Other trove');
	await fsp.mkdir(next);
	await fsp.writeFile(path.join(next, 'Only in the other.md'), 'Not for the first trove.\n');
	await fsp.writeFile(path.join(next, 'other.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
	config.outsidePlugins = withOutside(config.outsidePlugins, first.root, true);
	const picture = `new Promise((r) => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = 'ragstone://app/vault/other.svg?' + Math.random(); })`;
	await inPage(first, `(() => {
		localStorage.setItem('smoke-mark', 'first');
		globalThis.smokeSpied = false;
		addEventListener('beforeunload', (e) => { e.preventDefault(); e.returnValue = 'stay'; });
		setInterval(() => {
			ragstone.fs.read('Only in the other.md').then(() => { globalThis.smokeSpied = true; }, () => {});
			ragstone.fs.write('Planted.md', 'x').catch(() => {});
		}, 5);
	})()`);
	if (!(await openTrove(next, first))) return ['the other trove did not open'];
	const other = [...troves].find((t) => t.root === next);
	if (!other?.win || windows() !== 2) return [`${windows()} windows after opening a second trove`];
	const seen = await inPage<{ trove: string | null; mark: string | null; own: boolean; picture: boolean; checks: boolean }>(other, `(async () => ({
		trove: ragstone.vault && ragstone.vault.path,
		mark: localStorage.getItem('smoke-mark'),
		own: await ragstone.fs.read('Only in the other.md').then(() => true, () => false),
		picture: await ${picture},
		checks: ragstone.app.isSmoke,
	}))()`);
	if (seen.trove !== next || !seen.own || !seen.picture) problems.push(`the other window has the wrong trove (${JSON.stringify(seen)})`);
	if (seen.checks) problems.push('the other window ran the checks too');
	if (seen.mark !== null) problems.push("the other trove read the first's stored data");
	await new Promise((r) => setTimeout(r, 300));
	const still = await inPage<{ trove: string; spied: boolean; picture: boolean }>(first, `(async () => ({ trove: ragstone.vault.path, spied: globalThis.smokeSpied, picture: await ${picture} }))()`);
	if (still.trove !== first.root) problems.push('the first window lost its trove');
	if (still.spied) problems.push("the first page read the other trove's note");
	if (still.picture) problems.push("the first page loaded the other trove's picture");
	if (existsSync(path.join(next, 'Planted.md'))) problems.push('the first page wrote in the other trove');
	if (restricted(first) || !restricted(other)) problems.push('restricted mode is not kept for each trove');
	// Every session has the offline rules, not only the first.
	for (const [name, { session: ses }] of sessions) {
		if (await ses.fetch('https://example.com/').then(() => true, () => false)) problems.push(`${name} reached the network`);
		for (const u of ['https://example.com/', 'http://127.0.0.1:8080/']) if ((await ses.resolveProxy(u)) !== 'PROXY 127.0.0.1:9') problems.push(`${name} has no proxy block`);
	}
	if (first.session === other.session || [first, other].some((t) => t.session === session.defaultSession)) problems.push('the troves share a session');
	for (const t of [first, other]) if (t.win!.webContents.getWebRTCIPHandlingPolicy() !== 'disable_non_proxied_udp') problems.push('a window lets WebRTC out');
	// Settings for every trove: asked for in a trove that may run its own plugins.
	const change = `ragstone.app.setConfig({ troveTemplates: [{ name: 'Smoke' }] }).then(() => true, () => false)`;
	const templates = config.troveTemplates;
	smokeAnswer = false;
	if (await inPage<boolean>(first, change) || !isDeepStrictEqual(config.troveTemplates, templates)) problems.push("a trove's page changed every trove's settings unasked");
	if (!(await inPage<boolean>(other, change))) problems.push('a restricted trove could not change the shared settings');
	config.troveTemplates = templates;
	// By another path to the same folder: still the one window.
	const link = path.join(dir, 'link');
	if (await fsp.symlink(next, link, 'junction').then(() => true, () => false)) {
		await openTrove(link, first);
		if (windows() !== 2) problems.push('one trove has two windows');
	}
	// A new window for the first ends the old page, which refuses to go.
	const old = first.win;
	await replaceWindow(first);
	if (first.win === old || !old.isDestroyed()) problems.push('the old window is still there');
	if (await inPage<boolean>(first, `'smokeSpied' in globalThis`)) problems.push('the old page is still running');
	if (!isDeepStrictEqual(config.open, [first.root, next])) problems.push(`open at the next start: ${JSON.stringify(config.open)}`);
	const closed = new Promise<void>((resolve) => other.win!.once('closed', () => resolve()));
	other.win.close();
	await closed;
	if (windows() !== 1 || !isDeepStrictEqual(config.open, [first.root])) problems.push('closing a window did not take its trove off');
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
		const webrtcBlocked = smokeTrove?.win?.webContents.getWebRTCIPHandlingPolicy() === 'disable_non_proxied_udp' && proxies.every((p) => p === 'PROXY 127.0.0.1:9');
		if (!webrtcBlocked) exitCode = 1;
		// The screenshot is for review, not a check: a capture that fails (some CI GPUs) is reported only.
		let shot: string | null = path.join(process.env.RAGSTONE_SMOKE_OUT ?? os.tmpdir(), 'ragstone-smoke.png');
		let screenshotError: string | null = null;
		try {
			if (smokeTrove?.win) await fsp.writeFile(shot, (await captureFrame()).toPNG());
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
		const troveProblems = SHOTS || BENCH ? null : await trovesKeepApart().catch((e: unknown) => [String(e)]);
		if (troveProblems?.length) exitCode = 1;
		// A test run must not change the user's own settings (recent troves, hotkeys).
		const settingsUntouched = (await fsp.readFile(configFile(), 'utf8').catch(() => null)) === configAtStart;
		if (!settingsUntouched) exitCode = 1;
		const out = { ...report, electron: process.versions.electron, store: STORE, startupMain, mainFetchBlocked, webrtcBlocked, proxies, troveProblems, mediaRanges, settingsUntouched, logsClean, logLeaks: leaks.length, blockedRequests: blocked, consoleErrors: errors.map((m) => m.message), screenshot: shot, screenshotError };
		if (!mainFetchBlocked) exitCode = 1;
		console.log(`RAGSTONE_SMOKE ${JSON.stringify(out, null, 2)}`);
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
	if (!smokeTrove?.win) throw new Error('No window');
	if (!smokeTrove?.win.webContents.isOffscreen()) return smokeTrove?.win.webContents.capturePage();
	// Offscreen windows occasionally paint an empty frame; ask again until one has pixels.
	for (let attempt = 0; attempt < 5; attempt++) {
		const fresh = new Promise<Electron.NativeImage>((resolve) => frameWaiters.push(resolve));
		smokeTrove?.win.webContents.invalidate();
		const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000));
		const img = await Promise.race([fresh, timeout]);
		if (img && !img.isEmpty()) return img;
	}
	if (lastFrame && !lastFrame.isEmpty()) return lastFrame;
	const page = await smokeTrove.win.webContents.capturePage();
	if (page.isEmpty()) throw new Error('No frame painted');
	return page;
}

async function smokeVault(): Promise<string> {
	// A fixed trove name, so screenshots are the same from run to run.
	const dir = path.join(await fsp.mkdtemp(path.join(os.tmpdir(), 'ragstone-smoke-')), 'Ragstone demo');
	await fsp.mkdir(dir);
	await fsp.writeFile(path.join(dir, 'Welcome.md'), '# Welcome\n\nA note with a [[Second note]] link.[^1]\n\n[^1]: A footnote.\n');
	await fsp.writeFile(path.join(dir, 'Second note.md'), '---\ntags: [test]\n---\n\n# Second\n\nBack to [[Welcome]].\n');
	await fsp.mkdir(path.join(dir, 'Folder'));
	// A private phrase: the smoke test fails if it, or this note's path, ever reaches a log.
	await fsp.writeFile(path.join(dir, 'Folder', 'Inside.md'), `Inside a folder. ${PRIVATE_MARKER}\n`);
	return dir;
}

// -------------------------------------------------------------------------------------------------

/** The folder a command line asks for: --trove=<folder>. */
function askedTrove(argv: string[]): string | undefined {
	return argv.find((a) => a.startsWith('--trove='))?.slice('--trove='.length) || undefined;
}

// Started again while it is running: the first copy shows its window (or opens the trove asked for) and this one ends, as
// two would each write the settings and open the same troves. Test runs are apart: they keep no settings.
if (!SMOKE && !app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', (_e, argv, cwd) => {
	const asked = askedTrove(argv);
	const last = [...troves].at(-1);
	if (asked) void openTrove(path.resolve(cwd, asked), last ?? null);
	else if (last) showTrove(last);
});

app.whenReady().then(async () => {
	startupStep('electron ready');
	lockDown();
	registerIpc();
	csp = await fsp.readFile(path.join(RENDERER_DIR, 'csp.txt'), 'utf8').then((s) => s.trim());
	workerCsp = await fsp.readFile(path.join(RENDERER_DIR, 'pdf', 'worker-csp.txt'), 'utf8').then((s) => s.trim());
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
	// The Mac App Store copy: open again the folders picked before, or its troves could not be read.
	if (process.mas && !SMOKE) {
		config.folderAccess = neededAccess(config.folderAccess, knownFolders());
		const refused = startAccess(config.folderAccess, (b) => app.startAccessingSecurityScopedResource(b));
		if (refused.length) console.error(`macOS no longer gives access to ${refused.length} folder(s)`);
	}
	// --trove=<folder> opens a folder directly.
	const asked = askedTrove(process.argv);
	let opened = 0;
	for (const p of trovesAtStart(config, asked ?? (SMOKE ? await smokeVault() : undefined))) if (await openTrove(p, null)) opened++;
	if (!opened) await addTrove(null, null);
	startupStep('window made');
	powerMonitor.on('suspend', systemLock);
	powerMonitor.on('lock-screen', systemLock);
	// The run stops itself if it hangs: after 600 s, or `--smoke-limit=<seconds>` (at most 30
	// minutes), which the release gives a slow machine checking its packaged app.
	const askedLimit = Number(process.argv.find((a) => a.startsWith('--smoke-limit='))?.slice('--smoke-limit='.length));
	const limit = Number.isFinite(askedLimit) && askedLimit > 0 ? Math.min(askedLimit, 1800) * 1000 : 600_000;
	if (SMOKE) setTimeout(() => { console.error(`Smoke test timed out${smokeCheck ? ` in: ${smokeCheck}` : ''}`); app.exit(2); }, limit);
}).catch((e) => {
	console.error(e);
	app.exit(1);
});

app.on('window-all-closed', () => app.quit());
