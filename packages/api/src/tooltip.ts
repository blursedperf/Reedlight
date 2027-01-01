import { type KeyLike, keyText, keycap } from './keycap';

/**
 * Ragstone's own tooltip, in the Jetty's colours, for every button that shows only an icon (and anything else with a
 * `title`): its name after a short wait under the pointer or when the keyboard reaches it, with its key when it has
 * one. The system's tooltip never shows: a `title` is taken over when the pointer first comes to it.
 *
 * A control gets one from its `aria-label` (when it has no text of its own) or `title`; `setTooltip` sets the text and
 * key outright.
 */

/** Give an element a tooltip: its accessible name, and the key that does the same (shown as a keycap). */
export function setTooltip(el: HTMLElement, text: string, options: { hotkey?: KeyLike | null } = {}): void {
	el.setAttribute('aria-label', text);
	el.removeAttribute('title');
	el.dataset.tooltip = text;
	if (options.hotkey) el.dataset.tooltipKey = keyText(options.hotkey);
	else delete el.dataset.tooltipKey;
}

/** How long the pointer rests before the tooltip shows, and how soon the next one does while moving along a toolbar. */
const WAIT = 500;
const NEXT_WAIT = 80;
const GAP = 6;

const CONTROL = 'button, [role="button"], [role="tab"], [role="radio"], .clickable-icon, a';

/** Whether an element already shows `text` itself, all of it: not hidden (a tab with its icon alone) or cut short. */
function showsInFull(el: HTMLElement, text: string): boolean {
	const label = [el, ...el.querySelectorAll<HTMLElement>('*')].filter((e) => e.textContent?.trim() === text).pop();
	if (!label || !label.offsetWidth) return false;
	for (let e: HTMLElement = label; ; e = e.parentElement!) {
		if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') return false;
		if (e === el) return true;
	}
}

/** The text a tooltip would show for an element, or null for none: a name it shows anyway is not said twice. */
function tipFor(el: HTMLElement): string | null {
	const text = nameFor(el);
	return text && !el.dataset.tooltipKey && showsInFull(el, text) ? null : text;
}

/** An element's tooltip text, whether or not it is needed. */
function nameFor(el: HTMLElement): string | null {
	// A button showing its label needs no tooltip, unless there is a key to show (a toolbar button with its label hidden when narrow).
	const shown = el.querySelector<HTMLElement>(':scope > .toolbar-button-label');
	if (shown && shown.offsetWidth > 0 && !el.dataset.tooltipKey) return null;
	if (el.dataset.tooltip) return el.dataset.tooltip;
	const title = el.getAttribute('title');
	if (title) {
		// Taken over: the system's own would show as well.
		el.dataset.tooltip = title;
		el.removeAttribute('title');
		if (!el.hasAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', title);
		return title;
	}
	const label = el.getAttribute('aria-label');
	if (label && el.matches(CONTROL) && !el.textContent?.trim()) return label;
	return null;
}

function target(node: EventTarget | null): HTMLElement | null {
	let el = node instanceof Element ? node as HTMLElement : null;
	while (el && el !== document.body) {
		if (el.dataset?.tooltip || el.hasAttribute('title') || (el.hasAttribute('aria-label') && el.matches(CONTROL))) {
			return tipFor(el) ? el : null;
		}
		el = el.parentElement;
	}
	return null;
}

/** Shows tooltips across the document; returns a function that stops. */
export function installTooltips(doc: Document = document): () => void {
	let tip: HTMLElement | null = null;
	let shownFor: HTMLElement | null = null;
	let pending: HTMLElement | null = null;
	let timer = 0;
	let lastHidden = 0;

	const hide = () => {
		window.clearTimeout(timer);
		pending = null;
		if (tip) { tip.remove(); tip = null; lastHidden = Date.now(); }
		shownFor = null;
	};
	const show = (el: HTMLElement) => {
		const text = tipFor(el);
		if (!text || !el.isConnected || doc.querySelector('.hover-popover')) return;
		tip?.remove();
		tip = doc.body.createDiv({ cls: 'tooltip', attr: { 'aria-hidden': 'true' } });
		tip.createSpan({ cls: 'tooltip-text', text });
		if (el.dataset.tooltipKey) keycap(tip, el.dataset.tooltipKey);
		shownFor = el;
		const r = el.getBoundingClientRect();
		const t = tip.getBoundingClientRect();
		const vw = doc.documentElement.clientWidth;
		const vh = doc.documentElement.clientHeight;
		let top = r.bottom + GAP;
		if (top + t.height > vh - 4) top = r.top - GAP - t.height;
		const left = Math.min(Math.max(4, r.left + r.width / 2 - t.width / 2), vw - t.width - 4);
		tip.style.top = `${Math.max(4, top)}px`;
		tip.style.left = `${left}px`;
	};
	const schedule = (el: HTMLElement) => {
		if (el === shownFor || el === pending) return;
		hide();
		pending = el;
		// Moving from one control to the next soon after: the next shows almost at once.
		timer = window.setTimeout(() => { pending = null; show(el); }, Date.now() - lastHidden < 600 ? NEXT_WAIT : WAIT);
	};

	const over = (e: PointerEvent) => {
		if (e.pointerType === 'touch') return;
		const el = target(e.target);
		if (el) schedule(el);
		else if (shownFor || pending) hide();
	};
	const focusIn = (e: FocusEvent) => {
		const el = target(e.target);
		if (el && (el as HTMLElement).matches(':focus-visible')) schedule(el);
		else hide();
	};
	const leaveDoc = (e: PointerEvent) => { if (!e.relatedTarget) hide(); };
	doc.addEventListener('pointerover', over, true);
	doc.addEventListener('pointerout', leaveDoc, true);
	doc.addEventListener('focusin', focusIn, true);
	doc.addEventListener('focusout', hide, true);
	doc.addEventListener('pointerdown', hide, true);
	doc.addEventListener('keydown', hide, true);
	doc.addEventListener('scroll', hide, true);
	doc.addEventListener('wheel', hide, { capture: true, passive: true });
	window.addEventListener('blur', hide);
	return () => {
		hide();
		doc.removeEventListener('pointerover', over, true);
		doc.removeEventListener('pointerout', leaveDoc, true);
		doc.removeEventListener('focusin', focusIn, true);
		doc.removeEventListener('focusout', hide, true);
		doc.removeEventListener('pointerdown', hide, true);
		doc.removeEventListener('keydown', hide, true);
		doc.removeEventListener('scroll', hide, true);
		doc.removeEventListener('wheel', hide, true);
		window.removeEventListener('blur', hide);
	};
}
