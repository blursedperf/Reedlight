import { Menu } from './ui';

/**
 * Drop-downs in the app's own colours. A `<select>` keeps its own look while closed, but its list opens as one of the
 * app's menus (`Menu`) under it, in place of the system's: on macOS that was a grey list that matched nothing. The
 * chosen option is ticked and has the keyboard; ↑ ↓ move, Enter or Space chooses, Escape leaves it as it was. Closed,
 * Enter or Space (or Alt and ↑ ↓) opens it, and the arrows alone go to the next control (arrows-everywhere.ts). A choice
 * sets the select's value and sends `input` and `change`, as the system's list does, so code listening to a select
 * needs nothing new.
 *
 * Touch screens keep the system's picker, which is made for fingers.
 */
export function themedSelects(doc: Document = document): () => void {
	const usable = (t: EventTarget | null): HTMLSelectElement | null => {
		const el = t instanceof Element ? t.closest('select') : null;
		if (!el || el.disabled || el.multiple || el.size > 1) return null;
		if (doc.body.classList.contains('is-touch')) return null;
		return el;
	};
	const onMouseDown = (e: MouseEvent) => {
		if (e.button !== 0) return;
		const el = usable(e.target);
		if (!el) return;
		e.preventDefault();
		// Its list is open: this press closes it (the menu goes on any press outside it).
		if (el.getAttribute('aria-expanded') === 'true') return;
		el.focus();
		openSelectMenu(el);
	};
	// Bubbling, so a view that gives a select's keys a job of its own (and says so with preventDefault) keeps them.
	const onKeyDown = (e: KeyboardEvent) => {
		if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
		const el = usable(e.target);
		if (!el) return;
		const open = e.altKey ? e.key === 'ArrowDown' || e.key === 'ArrowUp' : e.key === ' ' || e.key === 'Enter' || e.key === 'F4';
		if (!open) return;
		e.preventDefault();
		openSelectMenu(el);
	};
	doc.addEventListener('mousedown', onMouseDown, true);
	doc.addEventListener('keydown', onKeyDown);
	return () => {
		doc.removeEventListener('mousedown', onMouseDown, true);
		doc.removeEventListener('keydown', onKeyDown);
	};
}

/** Open `select`'s list as one of the app's menus, under it, with the keyboard on the chosen option. */
export function openSelectMenu(select: HTMLSelectElement): Menu {
	const menu = new Menu();
	menu.dom.addClass('mod-select');
	const option = (o: HTMLOptionElement, grouped: boolean) => {
		if (o.hidden) return;
		menu.addItem((item) => {
			item.setTitle(o.text).setChecked(o.selected).setDisabled(o.disabled);
			if (grouped) item.dom.addClass('mod-grouped');
			item.onClick(() => {
				if (o.selected) return;
				o.selected = true;
				select.dispatchEvent(new Event('input', { bubbles: true }));
				select.dispatchEvent(new Event('change', { bubbles: true }));
			});
		});
	};
	for (const child of Array.from(select.children)) {
		if (child instanceof HTMLOptGroupElement) {
			menu.addItem((item) => item.setTitle(child.label).setIsLabel(true));
			for (const o of Array.from(child.children)) if (o instanceof HTMLOptionElement) option(o, true);
		} else if (child instanceof HTMLOptionElement) {
			option(child, false);
		}
	}
	const r = select.getBoundingClientRect();
	menu.dom.style.minWidth = `${Math.round(r.width)}px`;
	select.setAttribute('aria-expanded', 'true');
	menu.onHide(() => select.removeAttribute('aria-expanded'));
	menu.showAtPosition({ x: r.left, y: r.bottom + 4 });
	// Not enough room below (the menu was moved up to fit): above it instead. Measured by its place, not its box, which
	// slides in from a little above.
	const top = parseFloat(menu.dom.style.top), height = menu.dom.offsetHeight;
	if (!menu.dom.hasClass('mod-sheet') && top < r.bottom && r.top - height - 4 >= 4) menu.dom.style.top = `${r.top - height - 4}px`;
	const chosen = menu.dom.querySelector<HTMLElement>('.menu-item.is-checked') ?? menu.dom.querySelector<HTMLElement>('.menu-item:not(.is-disabled):not(.is-label)');
	chosen?.focus();
	chosen?.scrollIntoView({ block: 'nearest' });
	return menu;
}
