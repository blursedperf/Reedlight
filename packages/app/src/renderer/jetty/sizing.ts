/** The Jetty's size: its height along the top or width as a sidebar, changed by dragging its edge or by the keys, and the fades at the ends of its scrolling lists. */
import { DEFAULT_CONFIG, clampHeight } from '@reedlight/api';
import type { Jetty } from './jetty';
import { DEFAULT_JETTY_SIDEBAR_WIDTH, clampSidebarWidth } from './sidebars-model';

/** Change the height by `delta` (top tray) or width by `delta * 600` px (sidebar). */
export function resize(jetty: Jetty, delta: number): void {
	if (jetty.isSidebar) {
		const w = clampSidebarWidth(Number(jetty.app.config.jettySidebarWidth || DEFAULT_JETTY_SIDEBAR_WIDTH) + delta * 600, DEFAULT_JETTY_SIDEBAR_WIDTH);
		void jetty.app.setConfig('jettySidebarWidth', w);
		applySidebarWidth(jetty, w);
		return;
	}
	const h = clampHeight(Number(jetty.app.config.jettyHeight || DEFAULT_CONFIG.jettyHeight) + delta);
	void jetty.app.setConfig('jettyHeight', h);
	applyHeight(jetty, h);
}

export function applyHeight(jetty: Jetty, h = clampHeight(Number(jetty.app.config.jettyHeight || DEFAULT_CONFIG.jettyHeight))): void {
	jetty.el.style.setProperty('--jetty-height', `${Math.round(h * 100)}vh`);
	if (!jetty.isSidebar) jetty.resizeEl.setAttribute('aria-valuenow', String(Math.round(h * 100)));
	syncScrollFades(jetty);
}

export function applySidebarWidth(jetty: Jetty, w = clampSidebarWidth(jetty.app.config.jettySidebarWidth, DEFAULT_JETTY_SIDEBAR_WIDTH)): void {
	jetty.el.style.setProperty('--jetty-sidebar-width', `${w}px`);
	if (jetty.isSidebar) jetty.resizeEl.setAttribute('aria-valuenow', String(w));
	syncScrollFades(jetty);
}

export function updateScrollFade(_jetty: Jetty, el: HTMLElement): void {
	const more = !el.hasAttribute('hidden') && el.scrollHeight - el.scrollTop - el.clientHeight > 4;
	el.toggleClass('has-more-below', more);
}

export function syncScrollFades(jetty: Jetty): void {
	requestAnimationFrame(() => {
		updateScrollFade(jetty, jetty.resultsEl);
		updateScrollFade(jetty, jetty.plankEl);
	});
}

/**
 * The keyboard on the resize edge: the arrows across it make the Jetty bigger or smaller (Shift, in bigger steps);
 * the height at the top, the width as a sidebar.
 */
export function resizeKeys(jetty: Jetty, e: KeyboardEvent): void {
	if (e.altKey || e.ctrlKey || e.metaKey) return;
	if (jetty.isSidebar) {
		const grow = jetty.dock === 'left' ? 'ArrowRight' : 'ArrowLeft', shrink = jetty.dock === 'left' ? 'ArrowLeft' : 'ArrowRight';
		if (e.key !== grow && e.key !== shrink) return;
		e.preventDefault();
		const step = (e.shiftKey ? 64 : 16) * (e.key === grow ? 1 : -1);
		const w = clampSidebarWidth((jetty.el.getBoundingClientRect().width || jetty.app.config.jettySidebarWidth) + step, DEFAULT_JETTY_SIDEBAR_WIDTH);
		applySidebarWidth(jetty, w);
		void jetty.app.setConfig('jettySidebarWidth', w);
		jetty.app.workspace.trigger('resize');
		return;
	}
	if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
	e.preventDefault();
	const h = clampHeight(Number(jetty.app.config.jettyHeight || DEFAULT_CONFIG.jettyHeight) + (e.shiftKey ? 0.1 : 0.03) * (e.key === 'ArrowDown' ? 1 : -1));
	applyHeight(jetty, h);
	void jetty.app.setConfig('jettyHeight', h);
}

export function startResize(jetty: Jetty, e: PointerEvent): void {
	if (e.pointerType === 'mouse' && e.button !== 0) return;
	e.preventDefault();
	e.stopPropagation();
	try { jetty.resizeEl.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
	const rect = jetty.el.getBoundingClientRect();
	if (jetty.isSidebar) {
		const dock = jetty.dock;
		let w = clampSidebarWidth(rect.width || jetty.app.config.jettySidebarWidth, DEFAULT_JETTY_SIDEBAR_WIDTH);
		const move = (ev: PointerEvent) => {
			w = clampSidebarWidth(dock === 'left' ? ev.clientX - rect.left : rect.right - ev.clientX, DEFAULT_JETTY_SIDEBAR_WIDTH);
			applySidebarWidth(jetty, w);
			jetty.app.workspace.trigger('resize');
		};
		const up = () => {
			try { jetty.resizeEl.releasePointerCapture(e.pointerId); } catch { /* synthetic event */ }
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('pointercancel', up);
			jetty.resizeEl.removeClass('is-dragging');
			document.body.removeClass('is-resizing');
			void jetty.app.setConfig('jettySidebarWidth', w);
			jetty.app.workspace.trigger('resize');
		};
		jetty.resizeEl.addClass('is-dragging');
		document.body.addClass('is-resizing');
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('pointercancel', up);
		return;
	}
	const top = rect.top;
	let h = Number(jetty.app.config.jettyHeight || DEFAULT_CONFIG.jettyHeight);
	const move = (ev: PointerEvent) => { h = clampHeight((ev.clientY - top) / window.innerHeight); applyHeight(jetty, h); };
	const up = () => {
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', up);
		window.removeEventListener('pointercancel', up);
		document.body.removeClass('is-resizing-jetty');
		void jetty.app.setConfig('jettyHeight', h);
	};
	document.body.addClass('is-resizing-jetty');
	window.addEventListener('pointermove', move);
	window.addEventListener('pointerup', up);
	window.addEventListener('pointercancel', up);
}
