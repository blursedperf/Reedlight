/** The Jetty's keys: which zone has the keyboard (the search field, the results, the plank, the tabs), and every key in it. */
import { isColumn, Platform } from '@ragstone/api';
import type { Jetty } from './jetty';
import { plankItems, plankStep } from './plank-keys';
import { revealInList } from './render';

export type Zone = 'input' | 'results' | 'plank' | 'tabs';

function currentZone(jetty: Jetty): Zone {
	const a = document.activeElement;
	if (a === jetty.inputEl) return 'input';
	if (a && jetty.tabsEl.contains(a)) return 'tabs';
	if (a && jetty.resultsEl.contains(a)) return 'results';
	return 'plank';
}

function zones(jetty: Jetty): Zone[] {
	const showingResults = !jetty.resultsEl.hasAttribute('hidden');
	return showingResults ? ['input', 'results', 'tabs'] : ['input', 'plank', 'tabs'];
}

export function focusZone(jetty: Jetty, z: Zone): void {
	if (z === 'input') jetty.inputEl.focus();
	else if (z === 'results') jetty.resultsEl.focus();
	else if (z === 'tabs') jetty.tabsEl.querySelector<HTMLElement>('.jetty-tab.is-active')?.focus();
	else (jetty.plankEl.querySelector<HTMLElement>('[data-jetty-item]') ?? jetty.plankEl).focus();
}

/** From the plank tabs into what they show: the results, or the plank's first item or field. */
function enterPlank(jetty: Jetty): void {
	if (!jetty.resultsEl.hasAttribute('hidden')) {
		focusZone(jetty, 'results');
		jetty.results.select(Math.max(0, jetty.results.selected));
	} else if (!jetty.plankEl.hasAttribute('hidden')) {
		const first = jetty.plankEl.querySelector<HTMLElement>('[data-jetty-item], [data-jetty-form] input, [data-jetty-form] select, [data-jetty-form] textarea, [data-jetty-form] button');
		if (!first) { jetty.plankEl.focus(); return; }
		first.focus({ preventScroll: true });
		if (first.dataset.jettyItem !== undefined) revealInList(jetty.plankEl, first);
	}
}

/** The plank tab `by` places along from the one with the keyboard: shown, or (`move`) changing places with it. */
function stepTabs(jetty: Jetty, by: 1 | -1, move: boolean): void {
	const tabs = Array.from(jetty.tabsEl.querySelectorAll<HTMLElement>('.jetty-tab'));
	const at = tabs.indexOf(document.activeElement as HTMLElement);
	if (move) {
		// As dragging its tab would.
		const id = tabs[at]?.dataset.plank, beside = tabs[at + by]?.dataset.plank;
		if (!id || !beside) return;
		jetty.app.workspace.trigger('jetty-move-plank', id, beside);
		window.setTimeout(() => jetty.tabsEl.querySelector<HTMLElement>(`.jetty-tab[data-plank="${CSS.escape(id)}"]`)?.focus(), 50);
		return;
	}
	const column = isColumn(jetty.tabsEl);
	// A column's first has the search field above it.
	if (column && at + by < 0) { focusZone(jetty, 'input'); return; }
	const next = column ? tabs[at + by] : tabs[(at + by + tabs.length) % tabs.length];
	if (next) { jetty.showPlank(next.dataset.plank!); focusZone(jetty, 'tabs'); }
}

export function onKey(jetty: Jetty, e: KeyboardEvent): void {
	if (e.isComposing) return;
	const mod = Platform.isMacOS ? e.metaKey : e.ctrlKey;
	const zone = currentZone(jetty);
	const listy = zone === 'input' || zone === 'results';
	const handled = () => { e.preventDefault(); e.stopPropagation(); };
	if (zone === 'tabs' && isColumn(jetty.tabsEl) && /^Arrow/.test(e.key) && !mod && !e.shiftKey) {
		// Tabs down the side: ↑ ↓ along them (⌥ moves one), → into the plank.
		handled();
		if (e.key === 'ArrowUp' || e.key === 'ArrowDown') stepTabs(jetty, e.key === 'ArrowDown' ? 1 : -1, e.altKey);
		else if (e.key === 'ArrowRight' && !e.altKey) enterPlank(jetty);
		return;
	}
	if (zone === 'input' && isColumn(jetty.tabsEl) && (e.key === 'ArrowDown' || e.key === 'ArrowRight') && !jetty.inputEl.value && !jetty.custom && !jetty.results.actions
		&& jetty.resultsEl.hasAttribute('hidden') && !jetty.plankEl.hasAttribute('hidden') && !mod && !e.altKey && !e.shiftKey) {
		// Tabs down the side, nothing typed: ↓ to the first of them, → into the plank that shows.
		handled();
		if (e.key === 'ArrowRight') { enterPlank(jetty); return; }
		const first = jetty.tabsEl.querySelector<HTMLElement>('.jetty-tab');
		if (first) { jetty.showPlank(first.dataset.plank!); focusZone(jetty, 'tabs'); }
		return;
	}
	switch (e.key) {
		case 'Escape':
			handled();
			if (jetty.results.actions) jetty.results.leaveActions();
			else if (zone !== 'input') focusZone(jetty, 'input');
			else if (jetty.only) { jetty.only = null; void jetty.results.update(); }
			else if (jetty.custom && jetty.inputEl.value) { jetty.inputEl.value = ''; void jetty.results.update(); }
			else if (jetty.custom?.onBack) { const back = jetty.custom.onBack; jetty.custom = null; jetty.inputEl.value = ''; back(); }
			else if (jetty.custom) { jetty.custom = null; jetty.inputEl.value = ''; void jetty.results.update(); }
			else if (jetty.inputEl.value) { jetty.inputEl.value = ''; void jetty.results.update(); }
			else jetty.close();
			return;
		case 'Tab': {
			// In a plank form, Tab moves between its fields; only past the first or last does it leave.
			if (zone === 'plank') {
				const fields = Array.from(jetty.plankEl.querySelectorAll<HTMLElement>('input, select, textarea, button, [tabindex="0"]')).filter((x) => x.offsetParent !== null);
				const at = fields.indexOf(document.activeElement as HTMLElement);
				if (at >= 0 && fields.length > 1 && (e.shiftKey ? at > 0 : at < fields.length - 1) && document.activeElement?.closest('[data-jetty-form]')) return;
			}
			handled();
			const zs = zones(jetty);
			const i = zs.indexOf(zone === 'results' || zone === 'plank' ? zs[1]! : zone);
			focusZone(jetty, zs[(i + (e.shiftKey ? -1 : 1) + zs.length) % zs.length]!);
			return;
		}
		case 'ArrowDown':
		case 'ArrowUp': {
			const step = e.key === 'ArrowDown' ? 1 : -1;
			if (zone === 'plank' && /^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement as HTMLElement | null)?.tagName ?? '')) return;
			if (zone === 'plank' && e.altKey) return; // planks use Alt+arrows (moving sections)
			if (e.altKey && mod) return; // resize: a command
			if (zone === 'tabs') {
				handled();
				if (step === -1) focusZone(jetty, 'input');
				else enterPlank(jetty);
				return;
			}
			if (listy && !jetty.resultsEl.hasAttribute('hidden')) {
				handled();
				// Up from the first result goes back to the search input (no wrapping round to the bottom).
				if (step === -1 && jetty.results.selected === 0) { if (zone === 'results') focusZone(jetty, 'input'); return; }
				jetty.results.select(Math.min(jetty.results.selected + step, (jetty.results.actions ? jetty.results.actions.length : jetty.results.items.length) - 1));
				return;
			}
			if (zone === 'plank' || (zone === 'input' && step === 1 && !jetty.plankEl.hasAttribute('hidden'))) {
				if (!plankItems(jetty.plankEl).length) return;
				handled();
				// The item below or above, by where items are drawn (plank-keys.ts); up from the top row, the search input.
				const next = plankStep(jetty.plankEl, zone === 'plank' ? document.activeElement as HTMLElement : null, e.key);
				if (!next) { if (step === -1) focusZone(jetty, 'input'); return; }
				next.focus({ preventScroll: true });
				revealInList(jetty.plankEl, next);
			}
			return;
		}
		case 'ArrowRight':
		case 'ArrowLeft':
			if (zone === 'plank') {
				const el = document.activeElement as HTMLElement | null;
				if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
				if (e.key === 'ArrowRight' && !e.altKey && el?.dataset.jettyActions !== undefined) { handled(); el.dispatchEvent(new CustomEvent('jetty-actions')); return; }
				if (e.key === 'ArrowLeft' && !e.altKey && el) {
					if (el.getAttribute('aria-expanded') === 'true') { handled(); el.click(); return; }
					const path = el.dataset.path;
					const slash = path ? path.lastIndexOf('/') : -1;
					if (slash > 0) {
						const parentPath = path!.slice(0, slash);
						const parentRow = Array.from(jetty.plankEl.querySelectorAll<HTMLElement>('[data-jetty-item][data-path]')).find((row) => row.dataset.path === parentPath);
						if (parentRow) { handled(); parentRow.focus({ preventScroll: true }); revealInList(jetty.plankEl, parentRow); return; }
					}
				}
				// Otherwise the item beside it: along a row of chips, across a calendar's days, or into the next column.
				if (!e.altKey && !e.shiftKey && !mod && el?.dataset.jettyItem !== undefined) {
					const beside = plankStep(jetty.plankEl, el, e.key);
					if (beside) { handled(); beside.focus({ preventScroll: true }); revealInList(jetty.plankEl, beside); }
					// Nothing further left: the plank tabs, when they are there.
					else if (e.key === 'ArrowLeft' && isColumn(jetty.tabsEl)) { handled(); focusZone(jetty, 'tabs'); }
				}
				return;
			}
			if (zone === 'tabs' && e.altKey && !mod && !e.shiftKey) {
				// ⌥← ⌥→: the plank one place along, as dragging its tab would.
				handled();
				stepTabs(jetty, e.key === 'ArrowRight' ? 1 : -1, true);
				return;
			}
			if (zone === 'tabs') {
				handled();
				stepTabs(jetty, e.key === 'ArrowRight' ? 1 : -1, false);
				return;
			}
			if (e.key === 'ArrowLeft' && jetty.results.actions && (zone !== 'input' || jetty.inputEl.selectionStart === 0)) { handled(); jetty.results.leaveActions(); return; }
			// Tabs along the top, nothing typed: ← and → move to the previous or next plank.
			if (zone === 'input' && !isColumn(jetty.tabsEl) && !jetty.inputEl.value && !jetty.results.actions && !jetty.custom && !jetty.plankEl.hasAttribute('hidden') && !e.shiftKey && !mod && !e.altKey) {
				handled();
				const planks = jetty.app.jetty.orderedPlanks();
				const at = planks.findIndex((p) => p.id === jetty.plankId);
				const next = planks[(at + (e.key === 'ArrowRight' ? 1 : -1) + planks.length) % planks.length];
				if (next) jetty.showPlank(next.id);
				return;
			}
			if (e.key === 'ArrowRight' && listy && !jetty.results.actions && !jetty.resultsEl.hasAttribute('hidden')) {
				const atEnd = zone === 'results' || (jetty.inputEl.selectionStart === jetty.inputEl.value.length && jetty.inputEl.selectionEnd === jetty.inputEl.value.length);
				if (atEnd && jetty.results.showActions()) handled();
			}
			return;
		case '.':
			if (mod && listy) { handled(); jetty.results.showActions(); }
			else if (mod && zone === 'plank' && (document.activeElement as HTMLElement | null)?.dataset.jettyActions !== undefined) { handled(); document.activeElement!.dispatchEvent(new CustomEvent('jetty-actions')); }
			return;
		case 'Enter':
			if (listy && !jetty.resultsEl.hasAttribute('hidden')) { handled(); jetty.results.choose(jetty.results.whereFor(e)); return; }
			if (zone === 'plank' && document.activeElement instanceof HTMLElement && document.activeElement.dataset.jettyItem !== undefined) {
				handled();
				document.activeElement.dispatchEvent(new CustomEvent('jetty-choose', { detail: jetty.results.whereFor(e) }));
			}
			return;
	}
}
