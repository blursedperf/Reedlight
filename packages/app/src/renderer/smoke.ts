/**
 * Smoke test, run by `npm run smoke` (Electron offscreen, on a throwaway vault). Exercises the core app
 * and the AGLC4 plugin end to end, and checks that network access is refused. Not part of the normal
 * app flow: it only runs when the main process was started with --smoke.
 *
 * The checks are in smoke/, one file for each area, run in this order: later checks depend on what earlier ones
 * leave behind.
 */
import { type App, Platform, type TFile } from '@ragstone/api';
import { type Check, type CheckResult, sleep, startupTimes, until, watchFrames, WIDE_ONLY } from './smoke/harness';
import { noteChecks } from './smoke/notes';
import { mediaChecks } from './smoke/media';
import { troveChecks } from './smoke/troves';
import { editorChecks } from './smoke/editor';
import { spellingChecks } from './smoke/spelling';
import { previewChecks } from './smoke/preview';
import { commandChecks } from './smoke/commands';
import { aglc4Checks } from './smoke/aglc4';
import { layoutChecks } from './smoke/layout';
import { themingChecks } from './smoke/theming';
import { jettyChecks } from './smoke/jetty';
import { jettySettingsChecks } from './smoke/jetty-settings';
import { tilingChecks } from './smoke/tiling';
import { lockingChecks } from './smoke/locking';
import { titleChecks } from './smoke/titles';
import { conflictChecks } from './smoke/conflicts';
import { compactChecks } from './smoke/compact';
import { keyboardChecks } from './smoke/keyboard';
import { markerChecks } from './smoke/marker';
import { plannerChecks } from './smoke/daily-planner';
export { runBench } from './smoke/bench';
export { runShots } from './smoke/shots';

export async function runSmoke(app: App): Promise<void> {
	const checks: Check[] = [];
	const notices: string[] = [];
	(globalThis as { __ragstoneNotices?: string[] }).__ragstoneNotices = notices;
	const frames = watchFrames();
	const check = async (name: string, fn: () => Promise<CheckResult> | CheckResult) => {
		// On a narrow window (an iPhone) what needs a wide one is not offered: those checks say so and are skipped.
		const wide = document.body.classList.contains('is-compact') ? WIDE_ONLY.find(([prefix]) => name.startsWith(prefix)) : undefined;
		if (wide) { checks.push({ name, ok: true, skipped: `needs a wide window: ${wide[1]}` }); return; }
		const t0 = performance.now();
		frames.take();
		// The main process keeps the name, to say which check a run that hangs stopped in.
		console.debug(`smoke check: ${name}`);
		const ms = () => Math.round(performance.now() - t0);
		// Said of a failure when the page was behind: the check may have looked too soon.
		const late = () => { const gap = frames.take(); return gap > 100 ? `(frames came up to ${gap} ms late) ` : ''; };
		try {
			const r = await fn();
			if (typeof r === 'object') { checks.push({ name, ok: true, skipped: r.skip, ms: ms() }); return; }
			checks.push({ name, ok: r === true, detail: typeof r === 'string' ? `${late()}${r}` : undefined, ms: ms() });
		} catch (e) {
			checks.push({ name, ok: false, detail: `${late()}${e instanceof Error ? `${e.message}\n${e.stack}` : String(e)}`, ms: ms() });
		}
	};
	const { vault } = app;
	await noteChecks(app, check);
	await mediaChecks(app, check);
	await troveChecks(app, check);
	await editorChecks(app, check);
	await spellingChecks(app, check);
	await previewChecks(app, check);
	await commandChecks(app, check);
	await aglc4Checks(app, check, notices);
	await layoutChecks(app, check);
	await themingChecks(app, check);

	await jettyChecks(app, check);
	await jettySettingsChecks(app, check);
	await plannerChecks(app, check);
	await tilingChecks(app, check);
	await lockingChecks(app, check);
	await titleChecks(app, check);
	await conflictChecks(app, check);
	await keyboardChecks(app, check);
	await compactChecks(app, check);
	// Last: the window has no focus at all once it stops pretending to be in front, which checks of fields rely on.
	await markerChecks(app, check);

	// Offline: the page itself must not be able to reach the network.
	await check('network blocked in the page', async () => {
		try {
			await fetch('https://example.com/');
			return 'request succeeded';
		} catch {
			return true;
		}
	});
	// WebRTC does not go through the request block. With UDP refused it finds no address to connect from; that it has no
	// way out over TCP either is checked in the main process (finishSmoke).
	if (!Platform.isMobileApp) await check('WebRTC has no way out of the page', async () => {
		const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:3478' }] });
		const found: string[] = [];
		pc.onicecandidate = (e) => { if (e.candidate?.candidate) found.push(e.candidate.candidate); };
		pc.createDataChannel('out');
		await pc.setLocalDescription(await pc.createOffer());
		await until(() => pc.iceGatheringState === 'complete', 3000);
		pc.close();
		const udp = found.filter((c) => / udp /i.test(c));
		return udp.length === 0 || `it can use UDP: ${udp.join('; ')}`;
	});
	await check('no new files outside the vault', () => vault.getFiles().every((f: TFile) => !f.path.startsWith('..')));

	await sleep(800);
	frames.stop();
	const ok = checks.every((c) => c.ok);
	app.host.app.smokeReport?.({ ok, checks, notices, startup: startupTimes() });
}
