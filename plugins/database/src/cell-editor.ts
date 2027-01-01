/** Editing a database's cells: a field for a value or a list, written to the note's properties, and undo. */
import { InputSuggest, Menu, Notice, type PropertyType, type UndoChange, propertyType } from '@ragstone/api';
import { linesOf, propertyId, propertyName } from './base';
import type { BodyContext } from './body-context';
import { isEmpty, text } from './expr';
import { show } from './menus';
import { propertyValues } from './rows';
import { focusCell, linkText } from './table';

export class CellEditor {
	/** Undo for changes made in the table (Mod+Z in the table), newest last. */
	private undo: NonNullable<UndoChange>[] = [];

	constructor(private readonly ctx: BodyContext) {}

	/** The kind a property is edited as: as chosen for it, else as its value (or the trove's use of it) looks. */
	editKind(id: string, key: string, v: unknown = this.ctx.rows.current(id, key)): PropertyType {
		const chosen = this.ctx.rows.kind(key);
		if (chosen) return chosen;
		if (!isEmpty(v)) return propertyType(v);
		return this.ctx.properties().find((p) => p.key === key)?.type ?? 'text';
	}

	/** Edit a cell's value in a field in place: Enter or Tab keeps it (Tab moves on), Esc puts it back. */
	edit(td: HTMLElement, typed?: string): void {
		const tr = td.parentElement!;
		const id = tr.dataset.row!;
		const pid = propertyId(td.dataset.col!);
		if (!pid.startsWith('note.')) return;
		const key = pid.slice(5);
		if (!this.ctx.rows.editable(key)) return;
		const value = this.ctx.rows.current(id, key);
		const values = this.ctx.rows.values?.(key);
		if (values) { this.choose(td, id, key, value, values); return; }
		const kind = this.editKind(id, key, value);
		if (kind === 'checkbox') { void this.write(id, key, value !== true); return; }
		if (kind === 'list') { this.editList(td, id, key, value, typed); return; }
		this.ctx.editing = true;
		// Text shown on more than one line is edited as it is shown: wrapped, the field growing with it.
		const wraps = kind === 'text' && linesOf(this.ctx.view) !== 1;
		// Keep the cell's exact box while editing so columns and rows never jump when the field appears.
		const rect = td.getBoundingClientRect();
		const height = rect.height;
		td.style.width = td.style.minWidth = `${rect.width}px`;
		if (!wraps) td.style.height = `${height}px`;
		td.empty();
		td.addClass('is-editing');
		const label = `${propertyName(this.ctx.base!, td.dataset.col!)} for ${tr.querySelector('.database-note')?.textContent ?? id}`;
		const input: HTMLInputElement | HTMLTextAreaElement = wraps
			? td.createEl('textarea', { cls: 'database-input is-wrapped', attr: { 'aria-label': label, spellcheck: 'false', rows: '1' } })
			: td.createEl('input', { cls: 'database-input', type: kind === 'number' ? 'number' : kind === 'date' ? 'date' : 'text', attr: { 'aria-label': label, spellcheck: 'false', size: '1' } });
		input.value = typed ?? (kind === 'date' ? text(value).slice(0, 10) : text(value));
		if (input instanceof HTMLTextAreaElement) {
			const grow = () => { input.style.height = 'auto'; input.style.height = `${Math.max(input.scrollHeight, height)}px`; };
			// A property's value is one line: a pasted line break becomes a space.
			input.addEventListener('input', () => {
				if (/\n/.test(input.value)) { const at = input.selectionStart; input.value = input.value.replace(/\s*\n\s*/g, ' '); input.setSelectionRange(at, at); }
				grow();
			});
			requestAnimationFrame(grow);
			grow();
		}
		let closed = false;
		const close = async (keep: boolean, move?: 1 | -1) => {
			if (closed) return;
			let next: unknown;
			if (keep) {
				const raw = input.value.trim();
				if (kind === 'number') {
					if (raw !== '' && !Number.isFinite(Number(raw))) { input.addClass('is-invalid'); input.title = 'Not a number'; return; }
					next = raw === '' ? null : Number(raw);
				} else next = raw === '' ? null : raw;
			}
			closed = true;
			await this.finishEdit(td, id, key, keep && JSON.stringify(next) !== JSON.stringify(value ?? null), next, move);
		};
		(input as HTMLElement).addEventListener('keydown', (e) => {
			e.stopPropagation();
			if (e.key === 'Enter') { e.preventDefault(); void close(true); }
			else if (e.key === 'Escape') { e.preventDefault(); void close(false); }
			else if (e.key === 'Tab') { e.preventDefault(); void close(true, e.shiftKey ? -1 : 1); }
		});
		input.addEventListener('blur', () => { if (!closed) void close(true).then(() => undefined); });
		input.focus();
		if (typed === undefined) input.select();
	}

	/**
	 * Edit a list as chips, as in a note's properties: type an item and press Enter (or a comma) to add it, choose
	 * one the trove already uses from the suggestions, Backspace in the empty field removes the last chip, × removes
	 * any. Enter in the empty field (or Tab, or leaving it) keeps the list; Esc puts it back as it was.
	 */
	private editList(td: HTMLElement, id: string, key: string, value: unknown, typed?: string): void {
		const original = (Array.isArray(value) ? value : isEmpty(value) ? [] : [value]).map(text);
		let items = [...original];
		this.ctx.editing = true;
		const rect = td.getBoundingClientRect();
		td.style.minWidth = `${rect.width}px`;
		td.empty();
		td.addClass('is-editing', 'is-editing-list');
		const chips = td.createDiv({ cls: 'metadata-chips database-chips-editor' });
		const input = createEl('input', {
			cls: 'metadata-chip-input database-chip-input',
			type: 'text',
			attr: { 'aria-label': `Add to ${key} for ${td.parentElement!.querySelector('.database-note')?.textContent ?? id}`, spellcheck: 'false' },
		});
		const draw = () => {
			chips.querySelectorAll('.metadata-chip').forEach((c) => c.remove());
			items.forEach((item, i) => {
				const chip = createSpan({ cls: 'metadata-chip', text: linkText(item) });
				chip.title = item;
				const x = chip.createEl('button', { cls: 'metadata-chip-remove', text: '×', attr: { type: 'button', tabindex: '-1', 'aria-label': `Remove ${item}` } });
				// Keep the focus in the field: a click on × must not end the editing.
				x.addEventListener('mousedown', (e) => e.preventDefault());
				x.addEventListener('click', () => { items = items.filter((_, j) => j !== i); draw(); input.focus(); });
				chips.insertBefore(chip, input);
			});
			input.placeholder = items.length ? '' : 'Add…';
		};
		chips.appendChild(input);
		draw();
		const add = () => {
			const parts = input.value.split(',').map((p) => p.trim()).filter((p) => p && !items.some((i) => i.toLowerCase() === p.toLowerCase()));
			input.value = '';
			if (parts.length) { items = [...items, ...parts]; draw(); }
		};
		const suggestions = () => {
			const have = new Set(items.map((i) => i.toLowerCase()));
			return propertyValues(this.ctx.rows.rows(), key).map((v) => v.label).filter((l) => !have.has(l.toLowerCase()));
		};
		const suggest = new InputSuggest(input, { source: suggestions, onChoose: () => { add(); suggest.refresh(); }, cls: 'mod-property-suggest', anchor: td });
		let closed = false;
		const close = async (keep: boolean, move?: 1 | -1) => {
			if (closed) return;
			closed = true;
			if (keep) add();
			suggest.close();
			await this.finishEdit(td, id, key, keep && JSON.stringify(items) !== JSON.stringify(original), items, move);
		};
		input.addEventListener('keydown', (e) => {
			e.stopPropagation();
			if (e.key === 'Enter') { e.preventDefault(); if (input.value.trim()) add(); else void close(true); }
			else if (e.key === ',') { e.preventDefault(); add(); }
			else if (e.key === 'Backspace' && input.value === '' && items.length) { e.preventDefault(); items = items.slice(0, -1); draw(); }
			else if (e.key === 'Escape') { e.preventDefault(); void close(false); }
			else if (e.key === 'Tab') { e.preventDefault(); void close(true, e.shiftKey ? -1 : 1); }
		});
		input.addEventListener('blur', () => {
			// Focus stays in the cell (a chip's ×, the suggestions) or the editing ends, keeping the list.
			setTimeout(() => { if (!closed && document.activeElement !== input) void close(true); }, 0);
		});
		if (typed !== undefined) input.value = typed;
		input.focus();
	}

	/** A property with a few set values: chosen from a menu under its cell. */
	private choose(td: HTMLElement, id: string, key: string, value: unknown, values: readonly string[]): void {
		const menu = new Menu();
		for (const v of values) menu.addItem((i) => i.setTitle(v).setChecked(text(value) === v).onClick(() => { if (text(value) !== v) void this.finishEdit(td, id, key, true, v); }));
		show(this.ctx, menu, td);
	}

	/** Set a row's property, remembering it for undo. */
	async write(id: string, key: string, value: unknown): Promise<void> {
		this.ctx.letGo();
		this.remember(await this.ctx.rows.write(id, key, value));
	}

	/** Tick a row off (or what its box does), remembering it for undo. */
	async toggle(id: string): Promise<void> {
		this.ctx.hold(id);
		this.remember(await this.ctx.rows.toggle?.(id) ?? null);
	}

	private remember(undo: UndoChange): void {
		if (!undo) return;
		this.undo.push(undo);
		if (this.undo.length > 100) this.undo.shift();
	}

	/** Put back the last change made in the table. */
	async undoLast(): Promise<void> {
		const u = this.undo.pop();
		if (!u) { new Notice('Nothing to undo in this database.'); return; }
		await u();
	}

	/**
	 * The end of editing a cell, kept or not: `next` written when it `changed`, the table drawn again, and the
	 * keyboard on the cell, or on the one `move` along its row (Tab, Shift+Tab).
	 */
	private async finishEdit(td: HTMLElement, id: string, key: string, changed: boolean, next: unknown, move?: 1 | -1): Promise<void> {
		this.ctx.editing = false;
		const focusKey = td.dataset.focusKey!;
		const col = td.dataset.col!;
		this.ctx.activeKey = focusKey;
		if (changed) await this.write(id, key, next);
		this.ctx.render();
		const cell = this.findCell(focusKey, id, col);
		if (move && cell) {
			const cells = [...cell.parentElement!.querySelectorAll<HTMLElement>('td')];
			focusCell(this.ctx, cells[cells.indexOf(cell) + move] ?? cell);
		} else focusCell(this.ctx, cell);
	}

	/** A cell by its key, or, when its row moved to another group, the same row's cell in the same column. */
	private findCell(key: string, id: string, col: string): HTMLElement | null {
		return this.ctx.find(`[data-focus-key="${CSS.escape(key)}"]`)
			?? this.ctx.contentEl.querySelector<HTMLElement>(`tr[data-row="${CSS.escape(id)}"] td[data-col="${CSS.escape(col)}"]`);
	}
}
