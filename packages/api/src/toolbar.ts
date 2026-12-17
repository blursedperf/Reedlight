import { setIcon } from './icons';
import type { KeyLike } from './keycap';
import { setTooltip } from './tooltip';

/**
 * A view's toolbar: on the line under the tabs, where a note shows its folder (`ItemView.addToolbar`), so a view has
 * no title repeating its tab and no second row. Framed buttons with an icon and a label; when the pane is narrow only
 * the icons show, each named in its tooltip.
 */
export interface ToolbarButtonOptions {
	label: string;
	icon?: string;
	onClick: (evt: MouseEvent) => unknown;
	/** Only the icon, at every width (its label is the tooltip). */
	iconOnly?: boolean;
	/** The key that does the same, shown in the tooltip. */
	hotkey?: KeyLike | null;
	/** The view's main action, in the accent. */
	cta?: boolean;
	cls?: string;
}

export class Toolbar {
	el: HTMLElement;

	constructor(parent: HTMLElement | null, label: string) {
		this.el = createDiv({ cls: 'view-toolbar', attr: { role: 'toolbar', 'aria-label': label } });
		parent?.appendChild(this.el);
	}

	addButton(o: ToolbarButtonOptions): HTMLButtonElement {
		const b = this.el.createEl('button', { cls: `toolbar-button${o.cta ? ' mod-cta' : ''}${o.cls ? ` ${o.cls}` : ''}`, attr: { type: 'button' } });
		if (o.icon) setIcon(b.createSpan({ cls: 'toolbar-button-icon' }), o.icon);
		if (o.iconOnly || !o.icon) b.toggleClass('is-icon-only', !!o.iconOnly);
		if (!o.iconOnly) b.createSpan({ cls: 'toolbar-button-label', text: o.label });
		setTooltip(b, o.label, { hotkey: o.hotkey });
		b.addEventListener('click', (e) => { if (b.getAttribute('aria-disabled') !== 'true') void o.onClick(e); });
		return b;
	}

	/** A button that stays pressed while something is on (aria-pressed). */
	static setPressed(button: HTMLElement, pressed: boolean): void {
		button.setAttribute('aria-pressed', String(pressed));
		button.toggleClass('is-active', pressed);
	}

	/** Greyed out but still reachable by the arrows and Tab (aria-disabled, not disabled). */
	static setDisabled(button: HTMLElement, disabled: boolean): void {
		button.setAttribute('aria-disabled', String(disabled));
		button.toggleClass('is-disabled', disabled);
	}

	addSegments<T extends string>(o: SegmentsOptions<T>): Segments<T> {
		return new Segments(this.el, o);
	}

	/** Muted text: a count, a date, where the view is. */
	addText(text = '', cls = ''): HTMLElement {
		return this.el.createSpan({ cls: `toolbar-text${cls ? ` ${cls}` : ''}`, text });
	}

	/** Pushes what follows to the right. */
	addSpacer(): HTMLElement {
		return this.el.createDiv({ cls: 'toolbar-spacer' });
	}

	/** A place for a view's own controls (a drop-down, a field), laid out with the rest. */
	addGroup(cls = ''): HTMLElement {
		return this.el.createDiv({ cls: `toolbar-group${cls ? ` ${cls}` : ''}` });
	}
}

/** One choice of several, side by side (Day, Week, Month): ← → move between them. */
export interface SegmentOption<T extends string> { value: T; label: string; icon?: string }
export interface SegmentsOptions<T extends string> {
	/** What is being chosen, for screen readers ("Planner view"). */
	label: string;
	options: SegmentOption<T>[];
	value: T;
	onChange: (value: T) => unknown;
	cls?: string;
}

export class Segments<T extends string> {
	el: HTMLElement;
	value: T;
	private buttons = new Map<T, HTMLButtonElement>();

	constructor(parent: HTMLElement, private o: SegmentsOptions<T>) {
		this.value = o.value;
		this.el = parent.createDiv({ cls: `segments${o.cls ? ` ${o.cls}` : ''}`, attr: { role: 'radiogroup', 'aria-label': o.label } });
		for (const opt of o.options) {
			const b = this.el.createEl('button', { cls: 'segment', attr: { type: 'button', role: 'radio', 'data-value': opt.value } });
			if (opt.icon) setIcon(b.createSpan({ cls: 'segment-icon' }), opt.icon);
			b.createSpan({ cls: 'segment-label', text: opt.label });
			b.addEventListener('click', () => this.choose(opt.value));
			b.addEventListener('keydown', (e) => this.keys(e, opt.value));
			this.buttons.set(opt.value, b);
		}
		this.paint();
	}

	/** Show a value as chosen, without calling onChange. */
	setValue(value: T): this {
		this.value = value;
		this.paint();
		return this;
	}

	private choose(value: T): void {
		const changed = value !== this.value;
		this.setValue(value);
		if (changed) void this.o.onChange(value);
	}

	private paint(): void {
		for (const [v, b] of this.buttons) {
			const on = v === this.value;
			b.setAttribute('aria-checked', String(on));
			b.toggleClass('is-active', on);
			// One stop for Tab, on the chosen one; the arrows move along.
			b.tabIndex = on ? 0 : -1;
		}
	}

	private keys(e: KeyboardEvent, from: T): void {
		if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
		const values = [...this.buttons.keys()];
		const i = values.indexOf(from);
		const to = e.key === 'ArrowRight' ? values[(i + 1) % values.length]
			: e.key === 'ArrowLeft' ? values[(i - 1 + values.length) % values.length]
			: e.key === 'Home' ? values[0] : e.key === 'End' ? values[values.length - 1] : undefined;
		if (to === undefined) return;
		e.preventDefault();
		this.choose(to);
		this.buttons.get(to)?.focus();
	}
}
