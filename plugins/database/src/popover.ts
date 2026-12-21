/** The drop-down under a database's toolbar, for its filters or sorts: shown under its button, and closed. */
import { openSelectMenu } from '@reedlight/api';
import type { BodyContext } from './body-context';

/** Close the Filter or Sort drop-down, and give the keyboard back to its button. */
export function closePopovers(ctx: BodyContext, focus = true): void {
	const was = ctx.filtersOpen ? 'filter' : ctx.sortsOpen ? 'sort' : null;
	if (!was) return;
	ctx.filtersOpen = false;
	ctx.sortsOpen = false;
	ctx.render();
	if (focus) ctx.find(`[data-focus-key="${was}"]`)?.focus();
}

/**
 * A drop-down under the button `key` (filter, sort). Escape closes it. Its rows are a grid: ← → move between a
 * row's fields (from a text field's ends), ↑ ↓ between rows (a number, a date or a field's suggestions keep
 * them), ↑ from the first row goes back to its button and ↓ from the foot folds it and goes on into the notes.
 * Enter or Space opens a choice's list.
 */
export function popover(ctx: BodyContext, el: HTMLElement, key: string, cls: string, label: string): HTMLElement {
	const pop = el.createDiv({ cls: `database-filters database-popover ${cls}`, attr: { role: 'dialog', 'aria-label': label, 'data-for': key } });
	pop.addEventListener('keydown', (e) => {
		if (e.defaultPrevented) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			closePopovers(ctx);
			return;
		}
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		const t = e.target as HTMLElement;
		if (t instanceof HTMLSelectElement && (e.key === 'Enter' || e.key === ' ')) {
			e.preventDefault();
			// The app's own list (a touch screen keeps the system's picker, as every drop-down does there).
			if (document.body.hasClass('is-touch')) { try { t.showPicker(); } catch { /* not offered here */ } } else openSelectMenu(t);
			return;
		}
		const row = t.closest<HTMLElement>('.database-filter, .database-filter-foot');
		if (!row || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
		const fields = (r: Element) => [...r.querySelectorAll<HTMLElement>('select, input, button')].filter((x) => !(x as HTMLButtonElement).disabled && x.offsetParent !== null);
		const here = fields(row);
		const i = here.indexOf(t);
		const input = t instanceof HTMLInputElement ? t : null;
		if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
			const left = e.key === 'ArrowLeft';
			// A date's own parts, and a caret with text still to cross, keep the keys.
			if (input?.type === 'date') return;
			if (input && input.selectionStart !== null && (left ? input.selectionStart > 0 || input.selectionEnd! > 0 : input.selectionEnd! < input.value.length)) return;
			const next = here[i + (left ? -1 : 1)];
			e.preventDefault();
			next?.focus();
			return;
		}
		// ↑ ↓ step a number or a date, and open a field's suggestions.
		if (input && (input.type !== 'text' || input.hasAttribute('list'))) return;
		const rows = [...pop.querySelectorAll<HTMLElement>(':scope > .database-filter, :scope > .database-filter-foot')];
		const to = rows[rows.indexOf(row) + (e.key === 'ArrowUp' ? -1 : 1)];
		e.preventDefault();
		if (!to) {
			if (e.key === 'ArrowUp') { ctx.find(`[data-focus-key="${key}"]`)?.focus(); return; }
			// ↓ from the foot (Add filter, Then by…): done here, so folded and on into the notes.
			closePopovers(ctx, false);
			if (!ctx.focusContent()) ctx.leave(true);
			return;
		}
		const there = fields(to);
		there[Math.min(Math.max(i, 0), there.length - 1)]?.focus();
	});
	return pop;
}

/** Each drop-down just under its button, inside the database's width. */
export function placePopovers(ctx: BodyContext): void {
	const host = ctx.contentEl.getBoundingClientRect();
	for (const pop of ctx.contentEl.querySelectorAll<HTMLElement>(':scope > .database-popover')) {
		const b = ctx.find(`[data-focus-key="${pop.dataset.for}"]`);
		if (!b) continue;
		const r = b.getBoundingClientRect();
		pop.style.top = `${r.bottom - host.top + ctx.contentEl.scrollTop + 4}px`;
		pop.style.left = `${Math.max(8, Math.min(r.left - host.left, host.width - pop.offsetWidth - 8))}px`;
	}
}
