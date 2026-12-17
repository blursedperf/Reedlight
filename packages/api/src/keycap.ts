import type { Hotkey } from './plugin';
import { formatHotkey, parseHotkey } from './keymap';
import { Platform } from './util';

/**
 * A key as it is drawn everywhere: in the Jetty, menus, tooltips, buttons and Settings. One look, the accent's wash
 * with a firmer line below (`.keycap` in the app's stylesheet).
 */
export type KeyLike = Hotkey | string;

/** The words or symbols for a key on this system: a Hotkey, or a string such as "Mod+Shift+P" (anything else as it is). */
export function keyText(keys: KeyLike): string {
	if (typeof keys !== 'string') return formatHotkey(keys, Platform);
	return /^(?:(?:Mod|Ctrl|Meta|Shift|Alt)\+)+.+$|^F\d{1,2}$/.test(keys) ? formatHotkey(parseHotkey(keys), Platform) : keys;
}

/** A keycap (a <kbd>), added to `parent` when one is given. */
export function keycap(parent: HTMLElement | null, keys: KeyLike, cls = ''): HTMLElement {
	const el = createEl('kbd', { cls: `keycap${cls ? ` ${cls}` : ''}`, text: keyText(keys) });
	parent?.appendChild(el);
	return el;
}
