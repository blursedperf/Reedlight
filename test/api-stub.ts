/**
 * A stand-in for the parts of @ragstone/api that plugin code under test touches (the package needs the app to run).
 * The AGLC4 and Bluebook plugins' Vitest configs point @ragstone/api here.
 */
import { StateField } from '@codemirror/state';

/** The real things: they need no app. */
export * from '../packages/api/src/covered';
export * from '../packages/api/src/word-package';

export class TAbstractFile { constructor(public path: string) {} }
export class TFile extends TAbstractFile {
	get extension() { return this.path.split('.').pop()!; }
	get basename() { return this.path.split('/').pop()!.replace(/\.[^.]+$/, ''); }
	get name() { return this.path.split('/').pop()!; }
}
/** Every notice shown, in order, so tests can check them. */
export const notices: string[] = [];
export class Notice { constructor(public message: string) { notices.push(message); } }
export function normalizePath(p: string): string { return p.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/|\/$/g, ''); }
export type App = unknown;
export type SettingDefinitionItem = unknown;
export class Plugin {}
export class PluginSettingTab { constructor(..._args: unknown[]) {} }
export class Setting { constructor(..._args: unknown[]) {} }
export class ItemView {}
export class MarkdownView {}
export class Modal {}
export class SuggestModal<T> { getSuggestions(_q: string): T[] { return []; } }
export class EditorSuggest<T> { getSuggestions(): T[] { return []; } }
export const debounce = <T extends (...args: unknown[]) => void>(fn: T) => fn;
export const setIcon = () => undefined;
export const exportedNotice = () => undefined;

/** The editor's note: tests open every editor on "note.md". */
export const editorInfoField = StateField.define<{ file: { path: string } | null }>({ create: () => ({ file: { path: 'note.md' } }), update: (v) => v });
