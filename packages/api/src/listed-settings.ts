/**
 * Settings as the Jetty's search lists them: each one's name, what it is set to, and how it can be changed without
 * opening its page. A change goes through the setting's own control, so it does just what it does on the page.
 */
import { DropdownComponent, ExtraButtonComponent, type Setting, SliderComponent, ToggleComponent } from './ui';

/** How a setting can be changed from a list, and what it is set to now. */
export type SettingState =
	| { kind: 'switch'; value: boolean }
	| { kind: 'choice'; value: string; options: { value: string; label: string }[] }
	| { kind: 'number'; value: number; min: number; max: number; step: number };

export interface ListedSetting {
	tabId: string;
	tabName: string;
	name: string;
	desc: string;
	/** Which of the page's settings with this name it is, from 0. */
	at: number;
	/** Not there for a setting with text to type, buttons, or more than one control: those are changed on their page. */
	state?: SettingState;
}

type Changeable = ToggleComponent | DropdownComponent | SliderComponent;

/** The one control of a setting that a list can change, if that is all it has (a reset button beside it aside). */
function controlOf(setting: Setting | undefined): Changeable | null {
	const controls = (setting?.components ?? []).filter((c) => !(c instanceof ExtraButtonComponent));
	const c = controls[0];
	if (controls.length !== 1 || !(c instanceof ToggleComponent || c instanceof DropdownComponent || c instanceof SliderComponent) || c.disabled) return null;
	// "Other… (type a name)": a choice that goes on to ask for more needs its page.
	if (c instanceof DropdownComponent && [...c.selectEl.options].some((o) => o.text.includes('…'))) return null;
	return c;
}

/** What a setting is set to, if a list can change it. */
export function settingState(setting: Setting | undefined): SettingState | undefined {
	const c = controlOf(setting);
	if (c instanceof ToggleComponent) return { kind: 'switch', value: c.getValue() };
	if (c instanceof DropdownComponent) return { kind: 'choice', value: c.getValue(), options: [...c.selectEl.options].map((o) => ({ value: o.value, label: o.text })) };
	if (c instanceof SliderComponent) return { kind: 'number', value: c.getValue(), min: Number(c.sliderEl.min), max: Number(c.sliderEl.max), step: Number(c.sliderEl.step) || 1 };
	return undefined;
}

/** Change a setting to `value` with its own control. */
export function changeSetting(setting: Setting | undefined, value: SettingState['value']): void {
	const c = controlOf(setting);
	if (c instanceof ToggleComponent && typeof value === 'boolean') c.change(value);
	else if (c instanceof DropdownComponent && typeof value === 'string') c.change(value);
	else if (c instanceof SliderComponent && typeof value === 'number') c.change(value);
}

/** A number setting one step (`by` 1 or -1) along, kept between its ends. */
export function stepNumber(s: Extract<SettingState, { kind: 'number' }>, by: 1 | -1): number {
	return Number(Math.min(s.max, Math.max(s.min, s.value + by * s.step)).toFixed(6));
}

/** What a setting is set to, in words: "On", "Ragstone Light", "250". */
export function settingText(s: SettingState): string {
	if (s.kind === 'switch') return s.value ? 'On' : 'Off';
	if (s.kind === 'choice') return s.options.find((o) => o.value === s.value)?.label ?? s.value;
	return String(s.value);
}
