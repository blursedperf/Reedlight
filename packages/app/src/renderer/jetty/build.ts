/** Making the Jetty's elements: the handle, the side strip and the Jetty itself, empty and not yet in the page. */
import { setIcon } from '@ragstone/api';

/** The Jetty's elements, for the Jetty to wire up and put in the page. */
export interface JettyParts {
	containerEl: HTMLElement;
	handleEl: HTMLElement;
	handleIconEl: HTMLElement;
	railEl: HTMLElement;
	railBtn: HTMLElement;
	railTabsEl: HTMLElement;
	el: HTMLElement;
	prefixEl: HTMLElement;
	inputEl: HTMLInputElement;
	lockBtn: HTMLElement;
	settingsBtn: HTMLElement;
	dockBtn: HTMLElement;
	modeBtn: HTMLElement;
	closeBtn: HTMLElement;
	tabsEl: HTMLElement;
	resultsEl: HTMLElement;
	plankEl: HTMLElement;
	resizeEl: HTMLElement;
	liveEl: HTMLElement;
	handleBtn: HTMLElement;
	handleKeyEl: HTMLElement;
}

/** Make the Jetty's elements, with their classes, labels and icons (the listeners are the Jetty's). */
export function buildJetty(): JettyParts {
	const containerEl = document.querySelector<HTMLElement>('.app-container')!;
	const handleEl = createDiv({ cls: 'jetty-handle' });
	const handleBtn = handleEl.createEl('button', { cls: 'jetty-handle-button', attr: { type: 'button', 'data-jetty-key': 'handle' } });
	const handleIconEl = handleBtn.createSpan({ cls: 'jetty-handle-icon' });
	setIcon(handleIconEl, 'chevron-down');
	handleBtn.createSpan({ text: 'Jetty' });
	// Its key beside the word, so it is learnt by looking (the label already says it to a screen reader).
	const handleKeyEl = handleBtn.createEl('kbd', { cls: 'jetty-handle-key keycap', attr: { 'aria-hidden': 'true' } });

	const railEl = createDiv({ cls: 'jetty-sidebar-rail', attr: { hidden: '' } });
	const railTop = railEl.createDiv({ cls: 'jetty-sidebar-rail-top' });
	const railBtn = railTop.createEl('button', { cls: 'clickable-icon jetty-sidebar-rail-btn', attr: { type: 'button', 'aria-label': 'Expand Jetty sidebar', title: 'Expand Jetty sidebar' } });
	setIcon(railBtn, 'panel-left');
	// Below it, a button for each plank: one opens the sidebar at its plank.
	const railTabsEl = railEl.createDiv({ cls: 'jetty-sidebar-rail-tabs', attr: { role: 'toolbar', 'aria-label': 'Planks', 'aria-orientation': 'vertical' } });

	const el = createDiv({ cls: 'jetty', attr: { role: 'dialog', 'aria-label': 'Jetty', hidden: '' } });
	const head = el.createDiv({ cls: 'jetty-head' });
	// Left of the search mode, so that ← goes to them from the search field.
	const lockBtn = head.createEl('button', { cls: 'clickable-icon jetty-lock', attr: { type: 'button' } });
	const settingsBtn = head.createEl('button', { cls: 'clickable-icon jetty-settings', attr: { type: 'button', 'aria-label': 'Settings', title: 'Settings' } });
	setIcon(settingsBtn, 'settings');
	const prefixEl = head.createEl('button', { cls: 'jetty-prefix', attr: { type: 'button', 'aria-label': 'Choose search mode', 'aria-haspopup': 'menu' } });
	const inputEl = head.createEl('input', {
		cls: 'jetty-input',
		attr: {
			type: 'text', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'jetty-results', 'aria-autocomplete': 'list',
			spellcheck: 'false', autocomplete: 'off',
		},
	});
	const headControls = head.createDiv({ cls: 'jetty-head-controls' });
	const dockBtn = headControls.createEl('button', { cls: 'clickable-icon jetty-dock', attr: { type: 'button', 'aria-haspopup': 'menu' } });
	const modeBtn = headControls.createEl('button', { cls: 'clickable-icon jetty-mode', attr: { type: 'button' } });
	const closeBtn = headControls.createEl('button', { cls: 'clickable-icon jetty-close', attr: { type: 'button', 'aria-label': 'Close the Jetty (Esc)' } });
	setIcon(closeBtn, 'x');

	const tabsEl = el.createDiv({ cls: 'jetty-tabs', attr: { role: 'tablist', 'aria-label': 'Planks' } });
	const body = el.createDiv({ cls: 'jetty-body' });
	const resultsEl = body.createDiv({ cls: 'jetty-results', attr: { id: 'jetty-results', role: 'listbox', 'aria-label': 'Results', tabindex: '-1', hidden: '' } });
	const plankEl = body.createDiv({ cls: 'jetty-plank', attr: { role: 'tabpanel', tabindex: '-1' } });
	const resizeEl = el.createDiv({ cls: 'jetty-resize', attr: { role: 'separator', tabindex: '0', 'aria-orientation': 'horizontal', 'aria-label': 'Jetty height', 'aria-valuemin': '20', 'aria-valuemax': '80' } });
	const liveEl = el.createDiv({ cls: 'sr-only', attr: { 'aria-live': 'polite', role: 'status' } });
	return { containerEl, handleEl, handleIconEl, railEl, railBtn, railTabsEl, el, prefixEl, inputEl, lockBtn, settingsBtn, dockBtn, modeBtn, closeBtn, tabsEl, resultsEl, plankEl, resizeEl, liveEl, handleBtn, handleKeyEl };
}
