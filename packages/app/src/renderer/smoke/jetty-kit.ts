/** Smoke check helpers for the Jetty: typing into it, reading its rows, and the parts that need the app. */
import { type App, MarkdownView } from '@ragstone/api';
import { sleep } from './harness';

/** What the checks use of the Jetty's UI object. */
export type JettyUI = { isOpen: boolean; mode: string; el: HTMLElement; open(o?: object): number; close(hide?: boolean): void };

export const input = () => document.querySelector<HTMLInputElement>('.jetty-input')!;
/** Whether the plank tabs run down the side (not on a phone): the keys between them and the plank differ. */
export const sideTabs = () => !!document.querySelector('.jetty.has-side-tabs');
/** The key from the empty search field into the plank. */
export const intoPlank = () => (sideTabs() ? 'ArrowRight' : 'ArrowDown');
export const type = async (text: string) => { input().value = text; input().dispatchEvent(new Event('input')); await sleep(50); };
export const titles = () => [...document.querySelectorAll('.jetty-option-title')].map((e) => e.textContent);
// A row's full name: its label when the title leans on its indent ("New note" in Torts is "New note in Torts").
export const rowName = (x: Element) => x.getAttribute('aria-label') ?? x.querySelector('.jetty-option-title')?.textContent ?? '';
export const rowsText = () => [...document.querySelectorAll('.jetty-plank .jetty-item')].map(rowName);
export const focusRow = (title: string) => { const r = [...document.querySelectorAll<HTMLElement>('.jetty-plank .jetty-item')].find((x) => rowName(x) === title || x.querySelector('.jetty-option-title')?.textContent === title); r?.focus(); return r; };

/** The helpers that need the app: its Jetty, how many panes it has, and putting the keyboard back in the note. */
export function jettyKit(app: App) {
	const { workspace } = app;
	return {
		ui: () => (app as unknown as { jettyUI?: JettyUI }).jettyUI,
		rootLeaves: () => { let n = 0; workspace.iterateRootLeaves(() => { n++; }); return n; },
		focusEditorOrBody: () => { const v = workspace.getActiveViewOfType(MarkdownView); if (v) v.editor.cm.focus(); else (document.activeElement as HTMLElement | null)?.blur(); },
	};
}
