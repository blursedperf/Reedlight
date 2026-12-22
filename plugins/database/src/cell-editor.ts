/** Editing a database's cells: a field for a value or a list, written to the note's properties, and undo. */
import { InputSuggest, Notice, type PropertyType, propertyType } from '@reedlight/api';
import { linesOf, propertyId, propertyName } from './base';
import type { BodyContext } from './body-context';
import { isEmpty, text } from './expr';
import { propertyValues, troveRows } from './rows';
import { focusCell, linkText } from './table';

export class CellEditor {
	/** Undo for changes made in the table (Mod+Z in the table), newest last. */
	private undo: { path: string; key: string; had: boolean; value: unknown }[] = [];

	constructor(private readonly ctx: BodyContext) {}

	/** A note's property as it is now, from the metadata cache. */
	current(path: string, key: string): unknown {
		const f = this.ctx.app.vault.getFileByPath(path);
		return f ? this.ctx.app.metadataCache.getFileCache(f)?.frontmatter?.[key] ?? null : null;
	}

	/** The kind a property is edited as: as chosen for it, else as its value (or the trove's use of it) looks. */
	editKind(path: string, key: string, v: unknown = this.current(path, key)): PropertyType {
		const chosen = this.ctx.app.metadataCache.getPropertyKind(key);
		if (chosen) return chosen;
		if (!isEmpty(v)) return propertyType(v);
		return this.ctx.properties().find((p) => p.key === key)?.type ?? 'text';
	}

	/** Edit a cell's value in a field in place: Enter or Tab keeps it (Tab moves on), Esc puts it back. */
	edit(td: HTMLElement, typed?: string): void {
		const tr = td.parentElement!;
		const path = tr.dataset.path!;
		const pid = propertyId(td.dataset.col!);
		if (!pid.startsWith('note.')) return;
		const key = pid.slice(5);
		const value = this.current(path, key);
		const kind = this.editKind(path, key, value);
		if (kind === 'checkbox') { void this.write(path, key, value !== true); return; }
		if (kind === 'list') { this.editList(td, path, key, value, typed); return; }
		this.ctx.editing = true;
		// Text shown on more than one line is edited as it is shown: wrapped, the field growing with it.
		const wraps = kind === 'text' && linesOf(this.ctx.view) !== 1;
		const height = td.getBoundingClientRect().height;
		td.empty();
		td.addClass('is-editing');
		const label = `${propertyName(this.ctx.base!, td.dataset.col!)} for ${tr.querySelector('.database-note')?.textContent ?? path}`;
		const input: HTMLInputElement | HTMLTextAreaElement = wraps
			? td.createEl('textarea', { cls: 'database-input is-wrapped', attr: { 'aria-label': label, spellcheck: 'false', rows: '1' } })
			: td.createEl('input', { cls: 'database-input', type: kind === 'number' ? 'number' : kind === 'date' ? 'date' : 'text', attr: { 'aria-label': label, spellcheck: 'false' } });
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
			await this.finishEdit(td, path, key, keep && JSON.stringify(next) !== JSON.stringify(value ?? null), next, move);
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
	private editList(td: HTMLElement, path: string, key: string, value: unknown, typed?: string): void {
		const original = (Array.isArray(value) ? value : isEmpty(value) ? [] : [value]).map(text);
		let items = [...original];
		this.ctx.editing = true;
		td.empty();
		td.addClass('is-editing', 'is-editing-list');
		const chips = td.createDiv({ cls: 'metadata-chips database-chips-editor' });
		const input = createEl('input', {
			cls: 'metadata-chip-input database-chip-input',
			type: 'text',
			attr: { 'aria-label': `Add to ${key} for ${td.parentElement!.querySelector('.database-note')?.textContent ?? path}`, spellcheck: 'false' },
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
			return propertyValues(troveRows(this.ctx.app), key).map((v) => v.label).filter((l) => !have.has(l.toLowerCase()));
		};
		const suggest = new InputSuggest(input, { source: suggestions, onChoose: () => { add(); suggest.refresh(); }, cls: 'mod-property-suggest', anchor: td });
		let closed = false;
		const close = async (keep: boolean, move?: 1 | -1) => {
			if (closed) return;
			closed = true;
			if (keep) add();
			suggest.close();
			await this.finishEdit(td, path, key, keep && JSON.stringify(items) !== JSON.stringify(original), items, move);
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

	/** Set a note's property (only it: the rest of the note's YAML is kept as written), remembering it for undo. */
	async write(path: string, key: string, value: unknown, remember = true): Promise<void> {
		const f = this.ctx.app.vault.getFileByPath(path);
		if (!f) return;
		const before = this.ctx.app.metadataCache.getFileCache(f)?.frontmatter ?? {};
		const had = Object.prototype.hasOwnProperty.call(before, key);
		const old = before[key];
		try {
			await this.ctx.app.fileManager.processFrontMatter(f, (fm: Record<string, unknown>) => {
				if (value === undefined) delete fm[key]; else fm[key] = value;
			});
			if (remember) {
				this.undo.push({ path, key, had, value: old });
				if (this.undo.length > 100) this.undo.shift();
			}
		} catch (e) {
			new Notice(`${f.basename} was not changed: ${(e as Error).message}`);
		}
	}

	/** Put back the last change made in the table. */
	async undoLast(): Promise<void> {
		const u = this.undo.pop();
		if (!u) { new Notice('Nothing to undo in this database.'); return; }
		await this.write(u.path, u.key, u.had ? u.value : undefined, false);
	}

	/** A cell by its key, or, when its note moved to another group, the same note's cell in the same column. */
	/**
	 * The end of editing a cell, kept or not: `next` written when it `changed`, the table drawn again, and the
	 * keyboard on the cell, or on the one `move` along its row (Tab, Shift+Tab).
	 */
	private async finishEdit(td: HTMLElement, path: string, key: string, changed: boolean, next: unknown, move?: 1 | -1): Promise<void> {
		this.ctx.editing = false;
		const focusKey = td.dataset.focusKey!;
		const col = td.dataset.col!;
		this.ctx.activeKey = focusKey;
		if (changed) await this.write(path, key, next);
		this.ctx.render();
		const cell = this.findCell(focusKey, path, col);
		if (move && cell) {
			const cells = [...cell.parentElement!.querySelectorAll<HTMLElement>('td')];
			focusCell(this.ctx, cells[cells.indexOf(cell) + move] ?? cell);
		} else focusCell(this.ctx, cell);
	}

	private findCell(key: string, path: string, col: string): HTMLElement | null {
		return this.ctx.find(`[data-focus-key="${CSS.escape(key)}"]`)
			?? this.ctx.contentEl.querySelector<HTMLElement>(`tr[data-path="${CSS.escape(path)}"] td[data-col="${CSS.escape(col)}"]`);
	}
}
