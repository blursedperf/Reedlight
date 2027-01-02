/**
 * The page's layout classes, kept current: `body.is-compact` for a narrow window (an iPhone, an iPad in Slide
 * Over, a narrow desktop window; layoutMode), `body.is-touch` for a touch screen, and `body.has-keyboard` while an
 * on-screen keyboard is up. The layout follows the window, not the device.
 */
import { layoutMode } from '@ragstone/api';

export function watchLayout(body: HTMLElement, win: Window = window): () => void {
	const touch = win.matchMedia('(pointer: coarse)');
	const update = () => {
		body.classList.toggle('is-compact', layoutMode(win.innerWidth) === 'compact');
		body.classList.toggle('is-touch', touch.matches);
	};
	update();
	win.addEventListener('resize', update);
	touch.addEventListener('change', update);
	// The on-screen keyboard covers the page rather than resizing it (WebKit): measure it from the visual viewport.
	// Measure occlusion from height alone (never subtracting vv.offsetTop, which iOS shifts during focus-panning and
	// would flip has-keyboard off/on in a layout feedback loop). Ignore pinch-zoom (scale > 1.01).
	const keyboard = () => {
		const vv = win.visualViewport;
		const zoomed = !!vv && vv.scale > 1.01;
		const inset = vv && !zoomed ? Math.max(0, win.innerHeight - vv.height) : 0;
		const visible = vv && !zoomed ? vv.height : win.innerHeight;
		const offsetTop = vv && !zoomed ? Math.max(0, vv.offsetTop) : 0;
		applyKeyboard(body, inset, visible, win, offsetTop);
	};
	keyboard();
	win.visualViewport?.addEventListener('resize', keyboard);
	win.visualViewport?.addEventListener('scroll', keyboard);
	return () => {
		win.removeEventListener('resize', update);
		touch.removeEventListener('change', update);
		win.visualViewport?.removeEventListener('resize', keyboard);
		win.visualViewport?.removeEventListener('scroll', keyboard);
	};
}

/** Below this, a smaller visual viewport is not a keyboard (a toolbar, a zoom). */
export const KEYBOARD_MIN = 120;

/**
 * How much of the window the keyboard covers (`inset`, from the bottom) and how much is left (`visible`):
 * `--keyboard-inset`, `--visible-height` and `--viewport-top` for what stands on the keyboard (the Jetty sheet, the
 * keyboard toolbar), and `body.has-keyboard`, under which a touch screen's app shrinks to what is visible
 * (styles/compact.css). Only writes CSS variables / classes when rounded values change so scrolling never thrashes.
 */
export function applyKeyboard(body: HTMLElement, inset: number, visible: number, win: Window = window, offsetTop = 0): void {
	const root = body.ownerDocument.documentElement;
	const up = inset >= KEYBOARD_MIN;
	const setVar = (name: string, value: string) => {
		if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
	};
	setVar('--keyboard-inset', `${up ? Math.round(inset) : 0}px`);
	setVar('--visible-height', `${Math.round(up ? visible : win.innerHeight)}px`);
	setVar('--viewport-top', `${Math.round(offsetTop)}px`);
	if (body.classList.contains('has-keyboard') !== up) body.classList.toggle('has-keyboard', up);
}
