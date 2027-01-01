/**
 * Audio and video from the trove: lecture recordings above all. Players are embedded in notes
 * (`![[Week 3.mp4]]`) or open in a tab of their own; timestamps link into them (`[[Week 3.mp4#t=12:34|12:34]]`).
 * Every player registers with `app.media`, which knows the one in use, so commands (play, skip, speed,
 * insert a timestamp) work from the note being written.
 */
import type { App } from './app';
import { setIcon } from './icons';
import { formatHotkey } from './keymap';
import { Platform } from './util';
import { resumeTime } from './positions';
import { Menu } from './ui';
import type { TFile } from './files';
import { FileView, type ViewStateResult } from './view';

export const VIDEO_EXTENSIONS: ReadonlySet<string> = new Set(['mp4', 'm4v', 'webm', 'ogv', 'mov']);
export const AUDIO_EXTENSIONS: ReadonlySet<string> = new Set(['mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wav', 'flac']);

/** 'video', 'audio' or null, from a file name or link path (a #subpath is ignored). */
export function mediaKind(name: string): 'video' | 'audio' | null {
	const bare = name.replace(/[#?].*$/, '');
	const ext = bare.slice(bare.lastIndexOf('.') + 1).toLowerCase();
	if (bare.lastIndexOf('.') === -1) return null;
	return VIDEO_EXTENSIONS.has(ext) ? 'video' : AUDIO_EXTENSIONS.has(ext) ? 'audio' : null;
}

export function isMedia(name: string): boolean {
	return mediaKind(name) !== null;
}

/** Seconds from "12:34", "1:02:03", "754" or "754.5"; null if it is not a time. */
export function parseTimestamp(text: string): number | null {
	const s = text.trim();
	if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(s)) return null;
	const parts = s.split(':').map(Number);
	// Minutes and seconds after the first part stay under 60 ("1:75" is not a time).
	if (parts.slice(1).some((n) => n >= 60)) return null;
	return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/** "m:ss", or "h:mm:ss" from an hour on; whole seconds. */
export function formatTimestamp(seconds: number): string {
	const t = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
	const h = Math.floor(t / 3600);
	const m = Math.floor((t % 3600) / 60);
	const s = String(t % 60).padStart(2, '0');
	return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** The time in a link's subpath ("#t=12:34", "#t=754"), or null. */
export function timeFromSubpath(subpath: string): number | null {
	const m = /^#t=([^&#]+)/.exec(subpath.trim());
	return m ? parseTimestamp(m[1]!) : null;
}

/** Playback speeds, slowest first. */
export const SPEEDS: readonly number[] = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];

/** The next speed up (1) or down (-1) from `rate`, staying within SPEEDS. */
export function nextSpeed(rate: number, dir: 1 | -1): number {
	if (dir === 1) return SPEEDS.find((s) => s > rate + 1e-9) ?? SPEEDS[SPEEDS.length - 1]!;
	return [...SPEEDS].reverse().find((s) => s < rate - 1e-9) ?? SPEEDS[0]!;
}

/** The link that jumps to `seconds` in `file`, written from the note at `sourcePath`. */
export function timestampLink(app: App, file: TFile, sourcePath: string, seconds: number): string {
	const stamp = formatTimestamp(seconds);
	return `[[${app.metadataCache.fileToLinktext(file, sourcePath, false)}#t=${stamp}|${stamp}]]`;
}

/** A sidecar caption file for `file`: the same name with .vtt, in the same folder. */
export function captionsFor(app: App, file: TFile): TFile | null {
	const dir = file.parent && !file.parent.isRoot() ? `${file.parent.path}/` : '';
	return app.vault.getFileByPath(`${dir}${file.basename}.vtt`);
}

/**
 * Make the player for `file`: <video> or <audio> with Ragstone's controls (play, skip, a time bar, speed, captions from a
 * sidecar .vtt, and a button that puts a timestamp link in your note), starting at `start` seconds, or where it was
 * left. `el` is the whole player, to put in the page; `media` the element playing. It is registered with
 * `app.media`; call `dispose` when it goes away.
 */
export function createPlayer(app: App, file: TFile, opts: { start?: number | null; width?: number | null } = {}): { el: HTMLElement; media: HTMLMediaElement; dispose: () => void } {
	const kind = mediaKind(file.name) ?? 'audio';
	const el = document.createElement(kind);
	el.className = `media-embed media-embed-${kind}`;
	el.controls = false;
	el.preload = 'metadata';
	el.dataset.path = file.path;
	const root = document.createElement('div');
	root.className = `ragstone-player ragstone-player-${kind}`;
	root.dataset.path = file.path;
	if (opts.width) root.style.width = `${opts.width}px`;
	// Nothing plays while it is locked (App.redrawLocked follows the lock).
	root.toggleClass('is-locked', app.isLocked(file));
	root.appendChild(el);
	const captions = captionsFor(app, file);
	if (captions) {
		const track = document.createElement('track');
		track.kind = 'captions';
		track.label = 'Captions';
		track.src = app.vault.getResourcePath(captions);
		track.default = true;
		el.appendChild(track);
	}
	// Opened without a time: where it was left, at the speed it was played (app.positions).
	const saved = opts.start == null ? app.positions.get(file.path) : undefined;
	const start = opts.start ?? (saved?.time && saved.time >= 5 ? saved.time : null);
	// A media fragment starts it there without loading anything first.
	el.src = app.vault.getResourcePath(file) + (start ? `#t=${start}` : '');
	const listening = new AbortController();
	const on = (type: string, fn: () => void) => el.addEventListener(type, fn, { signal: listening.signal });
	on('loadedmetadata', () => {
		if (saved?.speed && saved.speed !== 1) { el.defaultPlaybackRate = saved.speed; el.playbackRate = saved.speed; }
		// Left by the end: from the start this time.
		if (opts.start == null && saved?.time && resumeTime(saved.time, el.duration) === 0 && el.currentTime > 0) el.currentTime = 0;
	});
	let lastKept = start ?? 0;
	const remember = () => {
		if (el.readyState === 0) return;
		app.positions.set(file.path, { time: Math.floor(el.currentTime), speed: el.playbackRate });
	};
	on('timeupdate', () => { if (Math.abs(el.currentTime - lastKept) >= 5) { lastKept = el.currentTime; remember(); } });
	on('pause', remember);
	on('ratechange', remember);
	on('seeked', remember);
	const unregister = app.media.register(el, file);
	playerControls(app, root, el, file, on);
	return {
		el: root,
		media: el,
		dispose: () => {
			remember();
			listening.abort();
			unregister();
			el.pause();
			el.removeAttribute('src');
			el.load();
		},
	};
}

/**
 * Ragstone's controls under a player: one row of plain buttons, the time bar between the times. A click on a video plays
 * or pauses it; Space does too while the player has the keyboard.
 */
function playerControls(app: App, root: HTMLElement, el: HTMLMediaElement, file: TFile, on: (type: string, fn: () => void) => void): void {
	const alt = (key: string) => formatHotkey({ modifiers: ['Alt'], key }, Platform);
	if (el instanceof HTMLAudioElement) {
		const head = root.createDiv({ cls: 'ragstone-player-head' });
		setIcon(head.createSpan({ cls: 'ragstone-player-head-icon' }), 'music');
		head.createSpan({ cls: 'ragstone-player-head-name', text: file.basename });
		if (file.extension) head.createSpan({ cls: 'ragstone-player-head-ext', text: file.extension.toUpperCase() });
	}
	const bar = root.createDiv({ cls: 'ragstone-player-bar' });
	const button = (icon: string, label: string, cls: string, run: (e: MouseEvent) => void) => {
		const b = bar.createEl('button', { cls: `clickable-icon ragstone-player-button ${cls}`, attr: { type: 'button', 'aria-label': label, title: label } });
		setIcon(b, icon);
		b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); app.media.use(el); run(e); });
		return b;
	};
	const play = button('play', `Play (${alt('k')})`, 'ragstone-player-play', () => { if (el.paused) void el.play().catch(() => {}); else el.pause(); });
	button('rewind', `Back 5 seconds (${alt('j')})`, 'ragstone-player-back', () => { el.currentTime = Math.max(0, el.currentTime - 5); });
	button('fast-forward', `Forward 5 seconds (${alt('l')})`, 'ragstone-player-forward', () => { el.currentTime = Math.min(el.duration || Infinity, el.currentTime + 5); });
	const now = bar.createSpan({ cls: 'ragstone-player-time', text: '0:00' });
	const track = bar.createEl('input', { cls: 'ragstone-player-track', attr: { type: 'range', min: '0', max: '0', step: '0.1', value: '0', 'aria-label': 'Position' } });
	const total = bar.createSpan({ cls: 'ragstone-player-time ragstone-player-total', text: '–:––' });
	const speed = bar.createEl('button', { cls: 'ragstone-player-speed', text: '1×', attr: { type: 'button', 'aria-label': 'Speed', title: `Speed (${alt(',')} slower, ${alt('.')} faster)` } });
	speed.addEventListener('click', (e) => {
		e.preventDefault();
		e.stopPropagation();
		const menu = new Menu();
		for (const s of SPEEDS) menu.addItem((i) => i.setTitle(`${s}×`).setChecked(Math.abs(el.playbackRate - s) < 1e-9).onClick(() => { el.playbackRate = s; }));
		const r = speed.getBoundingClientRect();
		menu.showAtPosition({ x: r.left, y: r.bottom + 4 });
	});
	if (el.querySelector('track')) {
		const cc = button('captions', 'Captions', 'ragstone-player-captions', () => {
			const t = el.textTracks[0];
			if (!t) return;
			t.mode = t.mode === 'showing' ? 'hidden' : 'showing';
			cc.toggleClass('is-active', t.mode === 'showing');
		});
		cc.addClass('is-active');
	}
	button('clock', `Timestamp in your note (${alt('t')})`, 'ragstone-player-stamp', () => { app.commands.executeCommandById('media:insert-timestamp'); });
	if (el instanceof HTMLVideoElement) {
		button('maximize', 'Full screen', 'ragstone-player-full', () => { void (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(() => {}); });
		el.addEventListener('click', () => { app.media.use(el); if (el.paused) void el.play().catch(() => {}); else el.pause(); });
	}
	let dragging = false;
	const showTime = () => {
		now.setText(formatTimestamp(el.currentTime));
		if (!dragging) track.value = String(el.currentTime);
		const pct = el.duration ? (el.currentTime / el.duration) * 100 : 0;
		track.style.setProperty('--rs-player-done', `${pct}%`);
	};
	const showState = () => {
		play.empty();
		setIcon(play, el.paused ? 'play' : 'pause');
		const label = `${el.paused ? 'Play' : 'Pause'} (${alt('k')})`;
		play.setAttribute('aria-label', label);
		play.title = label;
		root.toggleClass('is-playing', !el.paused);
	};
	on('loadedmetadata', () => { track.max = String(el.duration || 0); total.setText(formatTimestamp(el.duration)); showTime(); });
	on('durationchange', () => { track.max = String(el.duration || 0); total.setText(formatTimestamp(el.duration)); });
	on('timeupdate', showTime);
	on('seeked', showTime);
	on('play', showState);
	on('pause', showState);
	on('ended', showState);
	on('ratechange', () => speed.setText(`${el.playbackRate}×`));
	track.addEventListener('input', () => { dragging = true; el.currentTime = Number(track.value); showTime(); });
	track.addEventListener('change', () => { dragging = false; app.media.use(el); });
	root.tabIndex = -1;
	root.addEventListener('keydown', (e) => {
		if (e.key !== ' ' || (e.target as HTMLElement).closest('input, button')) return;
		e.preventDefault();
		if (el.paused) void el.play().catch(() => {}); else el.pause();
	});
	root.addEventListener('pointerdown', () => app.media.use(el));
	showState();
	void file;
}

interface Player { el: HTMLMediaElement; file: TFile; }

/** Every player on screen, and the one in use. */
export class MediaPlayers {
	private players: Player[] = [];
	private activePlayer: Player | null = null;

	register(el: HTMLMediaElement, file: TFile): () => void {
		const p: Player = { el, file };
		this.players.push(p);
		const use = () => { this.activePlayer = p; };
		el.addEventListener('play', use);
		el.addEventListener('pointerdown', use);
		el.addEventListener('focus', use);
		return () => {
			el.removeEventListener('play', use);
			el.removeEventListener('pointerdown', use);
			el.removeEventListener('focus', use);
			this.players = this.players.filter((x) => x !== p);
			if (this.activePlayer === p) this.activePlayer = null;
		};
	}

	/** Make `el` the player in use (its own controls were touched). */
	use(el: HTMLMediaElement): void {
		const p = this.players.find((x) => x.el === el);
		if (p) this.activePlayer = p;
	}

	/** The player in use: the last one played or touched, else the only one still on screen. */
	current(): { el: HTMLMediaElement; file: TFile } | null {
		if (this.activePlayer?.el.isConnected) return this.activePlayer;
		const live = this.players.filter((p) => p.el.isConnected);
		return live.length === 1 ? live[0]! : null;
	}

	/** Players showing `file`, the one in use first, then visible ones. */
	forFile(file: TFile): HTMLMediaElement[] {
		const live = this.players.filter((p) => p.file === file && p.el.isConnected);
		const visible = (p: Player) => p.el.getClientRects().length > 0;
		live.sort((a, b) => Number(b === this.activePlayer) - Number(a === this.activePlayer) || Number(visible(b)) - Number(visible(a)));
		return live.map((p) => p.el);
	}

	/** Seek a player of `file` to `seconds` and play it; false if none is open. */
	seek(file: TFile, seconds: number, play = true): HTMLMediaElement | null {
		const el = this.forFile(file)[0];
		if (!el) return null;
		this.activePlayer = this.players.find((p) => p.el === el) ?? null;
		el.currentTime = seconds;
		if (play) void el.play().catch(() => { /* not playable: the controls say why */ });
		return el;
	}
}

/** A tab with one recording: video or audio, with captions from a sidecar .vtt. */
export class MediaView extends FileView {
	private player: { el: HTMLElement; media: HTMLMediaElement; dispose: () => void } | null = null;
	private pendingTime: number | null = null;

	getViewType(): string { return 'media'; }
	override getIcon(): string { return this.file && mediaKind(this.file.name) === 'audio' ? 'music' : 'video'; }

	get mediaEl(): HTMLMediaElement | null { return this.player?.media ?? null; }

	override async onLoadFile(file: TFile): Promise<void> {
		this.player?.dispose();
		this.contentEl.empty();
		this.contentEl.addClass('media-view');
		this.player = createPlayer(this.app, file, { start: this.pendingTime });
		this.pendingTime = null;
		// Where it was paused is kept with the layout, for the next time the tab is shown.
		this.player.media.addEventListener('pause', () => this.app.workspace.requestSaveLayout());
		// The recording's name above its player, and the keys that work from the note beside it.
		this.contentEl.createDiv({ cls: 'media-view-title', text: file.basename });
		this.contentEl.appendChild(this.player.el);
		const alt = (key: string) => formatHotkey({ modifiers: ['Alt'], key }, Platform);
		this.contentEl.createDiv({ cls: 'media-view-keys', text: `Works from your note too: ${alt('k')} play · ${alt('j')} ${alt('l')} skip 5 s · ${alt(',')} ${alt('.')} speed · ${alt('t')} timestamp` });
	}

	override async onUnloadFile(_file: TFile): Promise<void> {
		this.player?.dispose();
		this.player = null;
	}

	override async onClose(): Promise<void> {
		this.player?.dispose();
		this.player = null;
	}

	override getState(): Record<string, unknown> {
		const time = this.player?.media.currentTime;
		return { ...super.getState(), ...(time ? { time: Math.floor(time) } : {}) };
	}

	override async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const time = (state as { time?: unknown } | null)?.time;
		if (typeof time === 'number' && !this.player) this.pendingTime = time;
		await super.setState(state, result);
	}

	override setEphemeralState(state: unknown): void {
		const subpath = (state as { subpath?: unknown } | null)?.subpath;
		const t = typeof subpath === 'string' ? timeFromSubpath(subpath) : null;
		if (t === null || !this.player) return;
		this.player.media.currentTime = t;
		void this.player.media.play().catch(() => {});
	}

	override canAcceptExtension(extension: string): boolean { return isMedia(`x.${extension}`); }
}
