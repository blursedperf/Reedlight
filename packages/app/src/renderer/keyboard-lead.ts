/**
 * What the stylesheet cannot know about the mouse and the keyboard (the keyboard marker is drawn in styles/keyboard.css).
 *
 * Which was used last: from a key until the mouse next moves, the row it lies on is not highlighted (body.keys-lead); with
 * the mouse on another row, the keyboard's keeps its ring and loses its fill (body.mouse-leads). A row chosen from the
 * Jetty's search field is where Enter acts only while that field has the keyboard (body.keys-away: it does not).
 *
 * Which part of the window has the keyboard (data-keyboard-region), and whether the window does (body.window-away). A window
 * that is not in front has no :focus, so what had the keyboard is marked by a class until it is back.
 */
import type { App } from '@ragstone/api';

const ROWS = '.jetty-option, .jetty-item:not(.jetty-chip), .suggestion-item, .menu-item, .new-tab-item, .aglc-hist-row';
const CURRENT = '.is-selected, :focus-visible, .menu-item:focus, .new-tab-item:focus';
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

	window.addEventListener('keydown', (e) => {
		if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
		shown = true;
		set('keys-lead', true);
		set('mouse-leads', false);
		// What had the keyboard may have been drawn again since, which sends no event.
		markRegion();
	}, true);
	window.addEventListener('focusin', (e) => {
		const el = e.target instanceof Element ? e.target : null;
		shown = body.classList.contains('keys-lead') || !!el?.matches(':focus-visible');
		// A toolbar in a narrow pane scrolls: the browser leaves a button that is partly in view as it is, and its marker cut off.
		if (shown && el?.closest('.view-toolbar')) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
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
	window.addEventListener('pointermove', (e) => {
		// A list moving under a mouse that lies still sends these too.
		if (e.pointerType !== 'mouse' || (!e.movementX && !e.movementY)) return;
		set('keys-lead', false);
		const row = e.target instanceof Element ? e.target.closest(ROWS) : null;
		set('mouse-leads', !!row && !row.matches(CURRENT));
	}, { capture: true, passive: true });
}
