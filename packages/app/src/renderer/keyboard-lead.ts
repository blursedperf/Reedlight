/**
 * What the stylesheet cannot know about the mouse and the keyboard (the keyboard marker is drawn in styles/keyboard.css).
 *
 * While the keyboard is in use, hover highlights under a stationary mouse are suppressed until the mouse actually moves
 * (body.keys-lead). The keyboard's own row always keeps its ring and fill; mouse hover is a subordinate quiet grey tint.
 * A row chosen from the Jetty's search field is where Enter acts only while that field has the keyboard (body.keys-away: it does not).
 *
 * Which part of the window has the keyboard (data-keyboard-region), and whether the window does (body.window-away). A window
 * that is not in front has no :focus, so what had the keyboard is marked by a class until it is back.
 */
import type { App } from '@ragstone/api';

/** The parts of the window the keyboard can be in, the innermost first. */
const REGIONS = '.menu, .modal, .jetty, .jetty-sidebar-rail, .jetty-pinned-sidebar, .jetty-handle, .status-bar, .workspace-tabs';

/** The part of the window `el` is in; the active pane when nothing has the keyboard, as an arrow then goes to its tab. */
export function keyboardRegion(el: Element | null = document.activeElement): HTMLElement | null {
	return el?.closest<HTMLElement>(REGIONS) ?? document.querySelector<HTMLElement>('.workspace-tabs.mod-active');
}

export function followLead(app: App): void {
	const { body } = document;
	const set = (cls: string, on: boolean) => { if (body.classList.contains(cls) !== on) body.classList.toggle(cls, on); };
	const markRegion = () => {
		const now = keyboardRegion();
		for (const el of document.querySelectorAll<HTMLElement>('[data-keyboard-region]')) if (el !== now) delete el.dataset.keyboardRegion;
		if (now && now.dataset.keyboardRegion === undefined) now.dataset.keyboardRegion = '';
	};
	/** Whether what has the keyboard shows it: not after a click on a button, until the next key. */
	let shown = false;
	let held: Element | null = null;
	/** Last real screen position of the mouse, so scroll-induced events at the same spot never break keys-lead. */
	let lastX: number | null = null;
	let lastY: number | null = null;

	window.addEventListener('keydown', (e) => {
		if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
		const isNavKey = e.key === 'Tab' || e.key === 'Escape' || e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key === 'PageUp' || e.key === 'PageDown';
		if (body.classList.contains('is-touch') && !isNavKey) {
			markRegion();
			return;
		}
		shown = true;
		set('keys-lead', true);
		// What had the keyboard may have been drawn again since, which sends no event.
		markRegion();
	}, true);
	window.addEventListener('focusin', (e) => {
		const el = e.target instanceof Element ? e.target : null;
		shown = body.classList.contains('keys-lead') || !!el?.matches(':focus-visible');
		// A toolbar in a narrow pane, or a multi-line textarea partly out of view: the browser only checks the first line on focus, leaving the marker cut off.
		if ((shown && el?.closest('.view-toolbar')) || el?.matches('textarea:not(.inline-title)')) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
		set('keys-away', !!el && !el.matches('.jetty-input'));
		markRegion();
	});
	// Once it is known whether something else takes it.
	window.addEventListener('focusout', () => setTimeout(markRegion));
	app.workspace.on('active-leaf-change', markRegion);
	app.workspace.on('layout-change', markRegion);
	app.workspace.onLayoutReady(markRegion);

	window.addEventListener('blur', () => {
		set('window-away', true);
		const at = document.activeElement;
		held = shown && at !== body && !at?.matches('.cm-content') ? at : null;
		held?.classList.add('keeps-marker');
	});
	window.addEventListener('focus', () => {
		set('window-away', false);
		held?.classList.remove('keeps-marker');
		held = null;
	});
	window.addEventListener('pointerdown', (e) => {
		if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
		shown = false;
		set('keys-lead', false);
	}, { capture: true, passive: true });
	window.addEventListener('pointermove', (e) => {
		if (e.pointerType !== 'mouse') return;
		// A list moving under a mouse that lies still (or sub-pixel jitter) sends these too: require real motion.
		const hasScreen = e.screenX !== 0 || e.screenY !== 0;
		const dist = hasScreen && lastX !== null && lastY !== null
			? Math.hypot(e.screenX - lastX, e.screenY - lastY)
			: Math.hypot(e.movementX, e.movementY);
		if (hasScreen) { lastX = e.screenX; lastY = e.screenY; }
		if (dist < 2) return;
		set('keys-lead', false);
	}, { capture: true, passive: true });
}
