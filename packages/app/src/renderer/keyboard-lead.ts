/**
 * The mouse and the keyboard, whichever was used last, lead the highlight in lists (styles/styles.css). From a key until
 * the mouse next moves, the row it lies on is not highlighted (body.keys-lead); with the mouse on another row, the
 * keyboard's is only outlined (body.mouse-leads), so it keeps its place.
 */
const ROWS = '.jetty-option, .jetty-item:not(.jetty-chip), .suggestion-item, .menu-item, .new-tab-item, .aglc-hist-row';
const CURRENT = '.is-selected, :focus-visible, .menu-item:focus, .new-tab-item:focus';

export function followLead(): void {
	const { classList } = document.body;
	const set = (cls: string, on: boolean) => { if (classList.contains(cls) !== on) classList.toggle(cls, on); };
	window.addEventListener('keydown', (e) => {
		if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
		set('keys-lead', true);
		set('mouse-leads', false);
	}, true);
	window.addEventListener('pointermove', (e) => {
		// A list moving under a mouse that lies still sends these too.
		if (e.pointerType !== 'mouse' || (!e.movementX && !e.movementY)) return;
		set('keys-lead', false);
		const row = e.target instanceof Element ? e.target.closest(ROWS) : null;
		set('mouse-leads', !!row && !row.matches(CURRENT));
	}, { capture: true, passive: true });
}
