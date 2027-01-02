/**
 * The bridge the desktop shell gives the renderer (window.ragstone). Every path is relative to the vault
 * root, with forward slashes; the shell refuses any path outside the vault.
 */
export interface HostStat {
	type: 'file' | 'folder';
	size: number;
	mtime: number;
	ctime: number;
	/** Not downloaded to this device yet (iCloud): its contents arrive later, with an fs event. Desktop leaves it out. */
	pending?: true;
}

export interface HostEntry extends HostStat {
	path: string;
}

export interface HostFs {
	/** Every file and folder under `path` (the whole trove for ""), skipping names that start with ".". */
	tree(path: string): Promise<HostEntry[]>;
	stat(path: string): Promise<HostStat | null>;
	exists(path: string): Promise<boolean>;
	/** `read` and `readBinary` open a locked attachment while the host has the key (setLockKey); without it they reject (see isLockedFile). */
	read(path: string): Promise<string>;
	readBinary(path: string): Promise<ArrayBuffer>;
	/** Atomic write; creates missing parent folders. Returns the new stat. */
	write(path: string, data: string): Promise<HostStat>;
	/** `locked`: written as a locked attachment (setLockKey first). */
	writeBinary(path: string, data: ArrayBuffer, locked?: boolean): Promise<HostStat>;
	append(path: string, data: string): Promise<HostStat>;
	mkdir(path: string): Promise<void>;
	/** Direct children of a folder, as vault paths (includes hidden names). */
	list(path: string): Promise<{ files: string[]; folders: string[] }>;
	remove(path: string): Promise<void>;
	rmdir(path: string, recursive: boolean): Promise<void>;
	rename(from: string, to: string): Promise<void>;
	copy(from: string, to: string): Promise<void>;
	/** Move to the system trash. */
	trash(path: string): Promise<boolean>;
	/**
	 * Locked attachments (docs/jetty/locking.md): the key that opens them, kept by the host in memory only, for as long
	 * as the trove is unlocked; null forgets it. The host locks, unlocks and serves the files, so one of any size works.
	 */
	setLockKey(key: ArrayBuffer | null): Promise<void>;
	/** Lock an attachment on disk. With `settled`, null (and nothing done) if it changed so lately that it may still be being copied in. */
	lockFile(path: string, settled?: boolean): Promise<HostStat | null>;
	/** Take an attachment's lock off on disk. */
	unlockFile(path: string): Promise<HostStat>;
	/** Which of these files are locked on disk (works without the key). */
	lockedFiles(paths: string[]): Promise<string[]>;
	/**
	 * The host refuses to overwrite a file that changed on disk since Ragstone last read or wrote it (iOS, where
	 * iCloud brings changes from other devices): `write` and `writeBinary` then reject with an error whose `code`
	 * is 'conflict' (see isConflict). Desktop leaves it out.
	 */
	guardsConflicts?: boolean;
	/**
	 * Notes that have another version from another device, kept by the sync service (iCloud's conflict versions,
	 * Syncthing's `.sync-conflict-` files) until you choose. Desktop leaves these out.
	 */
	conflicts?(): Promise<HostConflict[]>;
	/** The text of the other version, to compare. */
	readConflict?(id: string): Promise<string>;
	/**
	 * Settle a conflict: keep the version on this device ('mine'), the other one ('theirs'), or both ('both': the
	 * other is saved at `copyPath`, a conflict copy beside the note). The version not kept is removed.
	 */
	resolveConflict?(id: string, keep: 'mine' | 'theirs' | 'both', copyPath?: string): Promise<void>;
}

/** Another version of a note, from another device (HostFs.conflicts). */
export interface HostConflict {
	/** Identifies this version for readConflict and resolveConflict. */
	id: string;
	/** The note it is a version of. */
	path: string;
	/** Where it came from, in words: the other device's name, or "Syncthing". */
	from: string;
	/** When it was saved, in milliseconds since 1970. */
	mtime: number;
}

/** A write the host refused because the file changed on disk meanwhile (HostFs.guardsConflicts). */
export function isConflict(e: unknown): boolean {
	return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'conflict';
}

/** A read or write the host refused because the attachment is locked and it does not have the key. */
export function isLockedFile(e: unknown): boolean {
	return typeof e === 'object' && e !== null && ((e as { code?: unknown }).code === 'locked' || /(^|: )locked: /.test(String((e as { message?: unknown }).message ?? '')));
}

export interface HostFsEvent {
	path: string;
	stat: HostStat | null;
}

export interface HostPluginInfo {
	manifest: PluginManifestData;
	/** Where it was found. */
	source: 'builtin' | 'vault';
	hasStyles: boolean;
	/** For one kept in the trove: whether the person approved it on this device as its files are now ('changed': as they were before). */
	approval?: 'approved' | 'new' | 'changed';
}

export interface PluginManifestData {
	id: string;
	name: string;
	version: string;
	minAppVersion?: string;
	description?: string;
	author?: string;
	authorUrl?: string;
	isDesktopOnly?: boolean;
	/** Built-in plugins are opt-in by default unless this is explicitly true. */
	defaultEnabled?: boolean;
	[key: string]: unknown;
}

/** What the app runs on: desktop (left out), an iPad, or an iPhone. The layout follows the window's width, not this. */
export type FormFactor = 'desktop' | 'tablet' | 'phone';

/** Result of nudging cloud sync and hydrating text/config files for a trove (HostBridge.app.refreshVault). */
export interface HostRefreshResult {
	ok: boolean;
	/** True when a Windows sync-nudge marker was written to wake iCloud Drive / Cloud Files. */
	nudged: boolean;
	/** Number of text and config files checked/hydrated. */
	filesChecked: number;
	/** Number of files that could not be read (for example, offline placeholders). */
	failed: number;
}

/** How a new trove's Jetty and starting plugins begin (see HostBridge.app.chooseVault). */
export type NewTroveLayout = 'generic' | 'legal-aglc4' | 'legal-bluebook' | { planks: string; folders?: string[] };

export interface HostBridge {
	platform: string;
	appVersion: string;
	/** The store this copy was installed from, which brings new versions by itself; null or left out for a download. */
	store?: 'Mac App Store' | 'Microsoft Store' | null;
	/** Desktop leaves it out ('desktop'). Each kind of device keeps its own pane layout (layoutFiles). */
	formFactor?: FormFactor;
	vault: { path: string; name: string } | null;
	fs: HostFs;
	onFsEvents(cb: (events: HostFsEvent[]) => void): void;
	plugins: {
		/** The plugins that can be turned on: in restricted mode, only the built-in ones. */
		list(): Promise<HostPluginInfo[]>;
		/** Whether only built-in plugins run in the open trove, on this device. A host that leaves these out (iPhone, iPad) runs no others, ever. */
		restricted?(): Promise<boolean>;
		/**
		 * Turn restricted mode in the open trove on (forgets its approvals and reloads the window) or off (the host asks first, in a dialog of
		 * the system's). Resolves to whether it was done.
		 */
		setRestricted?(on: boolean): Promise<boolean>;
		/** Ask, in a dialog of the system's, whether these plugins kept in the open trove may run; resolves to those that may. */
		approve?(ids: string[]): Promise<string[]>;
		/** Take back the approval of a plugin kept in the open trove. */
		forget?(id: string): Promise<void>;
	};
	app: {
		getConfig(): Promise<Record<string, unknown>>;
		/** Change app-wide settings: only hotkeys, troveTemplates and windowFrame; the host refuses other keys. */
		setConfig(patch: Record<string, unknown>): Promise<void>;
		/** Called when another trove's window has changed an app-wide setting. Hosts with one window leave it out. */
		onConfigChanged?(cb: () => void): void;
		/**
		 * Recent troves, newest first: `missing` when the folder is gone, `current` for this window's, `open` for one that
		 * has a window (desktop).
		 */
		recentVaults(): Promise<{ path: string; name: string; time: number; missing?: boolean; current?: boolean; open?: boolean }[]>;
		/** Take a trove off the recent list (the folder is not touched). */
		forgetVault?(path: string): Promise<void>;
		/** Copy the example trove into Documents (once) and open it; resolves to its folder. */
		openExample?(): Promise<string>;
		/**
		 * Ask for a folder and open it as a trove (as openVault does). Creating one, `layout` is how its Jetty and
		 * starting plugins begin: 'generic' (all planks and all built-in plugins except AGLC4 and Bluebook),
		 * 'legal-aglc4' (all planks, all built-in plugins and AGLC4, with an Australian contract law assignment and
		 * Word preview), 'legal-bluebook' (all planks, all built-in plugins and Bluebook, with a US contract law
		 * assignment and Word preview), or a saved template: `planks`, the text of its `.ragstone/planks.json`,
		 * and `folders` to make (trove paths).
		 */
		chooseVault(create?: boolean, layout?: NewTroveLayout): Promise<boolean>;
		/**
		 * Open a trove chosen before; false when its folder is gone. On desktop it gets a window of its own, or its window
		 * comes forward if it is open; on iPhone and iPad it takes the place of the open one.
		 */
		openVault(path: string): Promise<boolean>;
		/**
		 * Nudge cloud sync (on Windows, writes a hidden marker in `.ragstone/`) and touch-read text/config files
		 * to hydrate placeholders in the open trove, or in a known trove at `path`. Desktop only.
		 */
		refreshVault?(path?: string): Promise<HostRefreshResult>;
		showItemInFolder(path: string): Promise<void>;
		/** Offer a trove file to other apps: the share sheet (iPhone, iPad). Desktop leaves it out. */
		shareFile?(path: string): Promise<void>;
		/** A whole HTML page printed to PDF (pictures and fonts from ragstone:// only; no scripts run). */
		printToPdf?(html: string, options?: { landscape?: boolean; pageSize?: string }): Promise<ArrayBuffer>;
		/** Smoke-test mode: report results and exit. */
		smokeReport?(report: unknown): void;
		isSmoke: boolean;
		/** Screenshot mode (--shots), and a capture of the window in smoke modes. */
		isShots?: boolean;
		/** A screenshot run of every palette in both styles (npm run looks). */
		isLooks?: boolean;
		/** The App Store's screenshots (iOS, npm run shots:store): runShots takes its store tour instead. */
		isStoreShots?: boolean;
		/** The system title bar is hidden: the window buttons are drawn over the top bar, which moves the window. */
		frameless?: boolean;
		/** Colour the window buttons drawn over the top bar (Windows and Linux). */
		setTitleBarColors?(color: string, symbol: string): Promise<void>;
		/** Colour the native window background and status bar to match the active surface (iPhone, iPad). */
		setThemeChrome?(bg: string, darkTop: boolean): void;
		/** Restart Ragstone. */
		relaunch?(): Promise<void>;
		/**
		 * Set on the first launch of a version that replaced another by hand: `upgrade` (newer than the last one
		 * run) or `downgrade` (older). `from` is the last version run, left out when it predates the record;
		 * `backup` is the copy of the app-wide settings made before anything changed.
		 */
		launch?: { kind: 'upgrade' | 'downgrade'; from?: string; backup?: string };
		/** Benchmark mode (--bench): time the Jetty on the open trove and report. */
		isBench?: boolean;
		capture?(name: string): Promise<string | null>;
		/** Test runs: the window, never shown, behaves as if it were in front, so :focus applies. */
		pretendFocus?(on: boolean): Promise<void>;
		/** Test runs: move the real pointer to (x, y) in the window, so :hover applies as it does for a person. */
		pointerAt?(x: number, y: number): Promise<void>;
		/** A spelling dictionary shipped with the app (Hunspell .aff and .dic), or null. */
		dictionary(lang: string): Promise<{ aff: string; dic: string } | null>;
		/** A font or character map shipped for the PDF viewer, by name. */
		pdfAsset?(kind: 'standard_fonts' | 'cmaps', name: string): Promise<Uint8Array>;
		/** The font families installed on this computer, A–Z (`mono`: monospaced). */
		fonts?(): Promise<{ family: string; mono: boolean }[]>;
		/** Licences of the libraries and dictionaries the app ships. */
		notices(): Promise<string>;
		/** The computer is going to sleep or its screen locked (for locking the trove). */
		onSystemLock?(cb: () => void): void;
		/**
		 * Whether to cover the window as the app goes to the background (iPhone, iPad), so the app switcher's picture
		 * of it shows no unlocked note: on while locked notes are open and locking on leaving is on.
		 */
		setCoverInBackground?(on: boolean): void;
		/** Smoke test only: how the host's own dialogs are answered from now on. */
		smokeAnswer?(yes: boolean): Promise<void>;
		/** Smoke test only: as if the computer went to sleep. */
		smokeSystemLock?(): void;
		/** Called before the window closes; it waits for the promise (to save open notes). */
		onBeforeQuit(cb: () => Promise<void>): void;
		/**
		 * The app is leaving the screen but may well come back (iOS: inactive, or in the background, where it can be
		 * ended without warning): save open notes and close nothing. The host waits for the promise. Desktop leaves it out.
		 */
		onBackground?(cb: () => Promise<void>): void;
	};
	clipboard: {
		writeText(text: string): void;
		readText(): Promise<string>;
		/** Formatted text and its plain words together, for pasting into a word processor. A host without it gets writeText. */
		writeRich?(html: string, text: string): void;
	};
}

export function getHost(): HostBridge {
	const h = (globalThis as { ragstone?: HostBridge }).ragstone;
	if (!h) throw new Error('Ragstone host bridge is not available');
	return h;
}
