/**
 * Lecture recordings from the keyboard: play and pause, skip, change speed, and drop a timestamp link
 * into the note, all without leaving the editor. They act on the player in use (`app.media.current()`):
 * the one last played or clicked, embedded in a note or open in its own tab.
 */
import { type App, MarkdownView, Notice, formatTimestamp, nextSpeed, timestampLink } from '@reedlight/api';

/** Seconds skipped back or forward. */
export const SKIP = 5;

export function registerMedia(app: App): void {
	const { workspace } = app;
	const player = () => app.media.current();
	const hasPlayer = () => player() !== null;
	const add = (c: Parameters<App['commands']['addCommand']>[0]) => app.commands.addCommand({ section: 'Recordings', when: hasPlayer, ...c });
	const alt = (key: string) => [{ modifiers: ['Alt' as const], key }];

	/** The note a timestamp goes in: the one being edited, else (from the recording's own tab) the note used last. */
	const noteForStamp = (): MarkdownView | null => {
		const active = workspace.getActiveViewOfType(MarkdownView);
		if (active) return active.getMode() === 'source' ? active : null;
		let best: { view: MarkdownView; at: number } | null = null;
		workspace.iterateAllLeaves((l) => {
			if (l.view instanceof MarkdownView && l.view.file && l.view.getMode() === 'source' && (!best || l.activeTime > best.at)) best = { view: l.view, at: l.activeTime };
		});
		return (best as { view: MarkdownView } | null)?.view ?? null;
	};
	add({
		id: 'media:insert-timestamp', name: 'Insert timestamp link', icon: 'clock', hotkeys: alt('t'),
		aliases: ['Timestamp', 'Lecture time'], keywords: ['video', 'audio', 'lecture'],
		when: () => hasPlayer() && !!noteForStamp(),
		run: () => {
			const p = player();
			const view = noteForStamp();
			if (!p || !view?.file) { new Notice('Open a note to put the timestamp in.'); return; }
			const rewind = Math.max(0, Number(app.config.mediaTimestampRewind ?? 0) || 0);
			const at = Math.max(0, p.el.currentTime - rewind);
			const cursor = view.editor.getCursor();
			const emptyLine = view.editor.getLine(cursor.line).trim() === '' && !view.editor.getSelection();
			view.editor.replaceSelection(`${emptyLine ? '- ' : ''}${timestampLink(app, p.file, view.file.path, at)} `);
		},
	});
	add({
		id: 'media:play-pause', name: 'Play or pause recording', icon: 'play', hotkeys: alt('k'), aliases: ['Pause', 'Resume'],
		run: () => {
			const el = player()?.el;
			if (!el) return;
			if (el.paused) void el.play().catch(() => {});
			else el.pause();
		},
	});
	const skip = (by: number) => () => {
		const el = player()?.el;
		if (!el) return;
		el.currentTime = Math.max(0, Math.min(Number.isFinite(el.duration) ? el.duration : Infinity, el.currentTime + by));
	};
	add({ id: 'media:back', name: `Skip back ${SKIP} seconds`, icon: 'rewind', hotkeys: alt('j'), aliases: ['Rewind'], run: skip(-SKIP) });
	add({ id: 'media:forward', name: `Skip forward ${SKIP} seconds`, icon: 'fast-forward', hotkeys: alt('l'), aliases: ['Skip'], run: skip(SKIP) });
	const speed = (dir: 1 | -1) => () => {
		const el = player()?.el;
		if (!el) return;
		el.playbackRate = nextSpeed(el.playbackRate, dir);
		new Notice(`Speed ${el.playbackRate}×`, 1200);
	};
	add({ id: 'media:faster', name: 'Play recording faster', icon: 'chevrons-right', hotkeys: alt('.'), aliases: ['Speed up'], run: speed(1) });
	add({ id: 'media:slower', name: 'Play recording slower', icon: 'chevrons-left', hotkeys: alt(','), aliases: ['Slow down'], run: speed(-1) });
	add({
		id: 'media:copy-time', name: 'Copy recording time', icon: 'copy',
		run: () => {
			const p = player();
			if (!p) return;
			const stamp = formatTimestamp(p.el.currentTime);
			app.host.clipboard.writeText(stamp);
			new Notice(`Copied ${stamp}`, 1200);
		},
	});
}
