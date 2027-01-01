/**
 * Properties (YAML frontmatter) in live preview, edited in place: each property is a row with its name and a
 * field for its value, chosen by what the value is (a list of chips, a checkbox, a number, a date or text).
 * Names and values are suggested from the ones used in the trove's other notes (a value's field lists them when
 * focused, or from its ▾). "+ Add property" adds a row; a new property's field is the kind that name usually has
 * elsewhere. The icon before a name shows its kind and changes it: text, list, number, checkbox or date.
 *
 * Every change is written into the note's YAML at once (comments and order kept). "Edit as YAML", or moving the
 * cursor into the block, shows the YAML as written; YAML that does not parse is always shown as written, so the
 * mistake can be seen.
 */
import { redo, undo } from '@codemirror/commands';
import { EditorSelection, EditorState, type Extension, Prec, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType, keymap } from '@codemirror/view';
import { type Document, isMap, isScalar, parseDocument } from 'yaml';
import { setIcon } from './icons';
import { type PropertiesFolding, foldTable, plainFolding } from './properties-fold';
import { InputSuggest } from './input-suggest';
import { Menu } from './ui';
import { PROPERTY_TYPES, type PropertyType, formatPropertyDate, parseFrontMatter, propertyType, splitFrontMatter } from './metadata';

/** Where suggestions come from: the trove's notes. */
export interface PropertySource {
	keys(): { key: string; type: PropertyType }[];
	values(key: string): string[];
	/** The kind chosen for a property with the type menu, if one was (saved for the trove). */
	kind?(key: string): PropertyType | undefined;
	/** Remember the kind chosen for a property. */
	setKind?(key: string, kind: PropertyType): void;
	/** Whether this note's table is folded. */
	folding?: PropertiesFolding;
}

/** The frontmatter block's range in the document, fences included, or null. */
export function frontmatterRange(state: EditorState): { from: number; to: number; firstValue: number } | null {
	const doc = state.doc;
	if (doc.lines < 2 || doc.line(1).text !== '---') return null;
	const { yaml, end } = splitFrontMatter(doc.sliceString(0, Math.min(doc.length, 20000)));
	if (yaml === null || end === 0) return null;
	// `end` is after the closing fence's line break, if any: the block ends with the fence itself.
	const closing = doc.lineAt(Math.max(0, end - 1));
	const to = closing.text.startsWith('---') ? closing.to : doc.lineAt(end).to;
	return { from: 0, to, firstValue: doc.line(2).from };
}

/**
 * Where the cursor goes when a note opens: the line after its properties, or, when a heading comes next (blank lines
 * between are fine), the line under that heading (the end of the heading when nothing follows it). A note without
 * properties starts the same way at its first line. 0 for an empty note.
 */
export function bodyStart(state: EditorState): number {
	const range = frontmatterRange(state);
	if (range && range.to >= state.doc.length) return 0;
	const doc = state.doc;
	const first = range ? doc.lineAt(range.to).number + 1 : 1;
	let n = first;
	while (n < doc.lines && doc.line(n).text.trim() === '') n++;
	if (!/^#{1,6}\s/.test(doc.line(n).text)) return afterMarker(doc.line(first));
	return n < doc.lines ? afterMarker(doc.line(n + 1)) : doc.line(n).to;
}

/** A line's start, past a list bullet, number, task box or quote mark: where its text is typed ("- [ ] |Brief it"). */
function afterMarker(line: { from: number; text: string }): number {
	return line.from + (/^\s*(?:(?:[-*+]|\d+[.)]) (?:\[[ xX]\] )?|> )?/.exec(line.text)?.[0].length ?? 0);
}

// -------------------------------------------------------------------------------------------------
// Changing the YAML

export type PropertyEdit =
	| { op: 'set'; key: string; value: unknown }
	| { op: 'rename'; from: string; to: string }
	| { op: 'delete'; key: string };

/** A value for the YAML: a date field's "2026-11-26" stays a plain string, as it was typed. */
function emptyValue(type: PropertyType): unknown {
	return type === 'list' ? [] : type === 'checkbox' ? false : null;
}

/** `value` as a value of kind `to`, keeping what it can: "a, b" becomes a list of two, a list becomes "a, b". */
export function convertValue(value: unknown, to: PropertyType): unknown {
	const text = (v: unknown): string => (v instanceof Date ? v.toISOString().slice(0, 10) : v === null || v === undefined ? '' : String(v));
	const items = Array.isArray(value) ? value.map(text).filter(Boolean) : text(value).split(',').map((p) => p.trim()).filter(Boolean);
	switch (to) {
		case 'list': return items;
		case 'text': return items.length ? items.join(', ') : null;
		case 'checkbox': return value === true || /^(true|yes|y|1|x|done)$/i.test(items[0] ?? '');
		case 'number': { const n = Number(items[0]); return items.length === 1 && Number.isFinite(n) ? n : null; }
		case 'date': { const d = /^\d{4}-\d{2}-\d{2}/.exec(items[0] ?? ''); return d ? d[0] : null; }
	}
}

/** The kind a new property's name suggests: dates for "due", "date", "deadline"…, lists for "tags", "aliases"…, numbers for counts. */
export function guessKind(name: string): PropertyType {
	const n = name.toLowerCase().replace(/[\s_-]+/g, ' ').trim();
	if (/\b(date|due|deadline|created|modified|updated|day|when|start|end)\b/.test(n)) return 'date';
	if (/\b(tags|aliases|topics|authors|cases|categories|keywords|links|related|people|sources)\b/.test(n)) return 'list';
	if (/\b(count|number|pages|words|weight|score|mark|marks|grade|rating|year|priority|week)\b/.test(n)) return 'number';
	if (/^(done|draft|complete|completed|published|archived|read|reviewed|is |has )/.test(n)) return 'checkbox';
	return 'text';
}

/**
 * Kinds chosen with the type menu, by property name, where the source does not keep them (it saves them for the
 * trove): an empty value shows the chosen kind (an empty date stays a date field), and so does a value that fits
 * it unchanged; any other value shows its own kind.
 */
const chosenTypes = new Map<string, PropertyType>();
/** Counts kind changes that left the YAML as it was, so the table is drawn again for them. */
let typesChanged = 0;
const redrawProperties = StateEffect.define<null>();

/** `yaml` (the frontmatter, without its fences) with `edit` made; comments, order and the other values kept. */
export function editFrontmatter(yaml: string, edit: PropertyEdit): string {
	const doc: Document = parseDocument(yaml);
	if (doc.errors.length) throw new Error('The properties are not valid YAML.');
	if (!isMap(doc.contents)) doc.contents = doc.createNode({}) as typeof doc.contents;
	const map = doc.contents as unknown as { items: { key: unknown; value: unknown }[] };
	switch (edit.op) {
		case 'set': doc.set(edit.key, edit.value); break;
		case 'delete': doc.delete(edit.key); break;
		case 'rename': {
			if (edit.to === edit.from) break;
			if (doc.has(edit.to)) throw new Error(`There is already a property called “${edit.to}”.`);
			const pair = map.items.find((p) => (isScalar(p.key) ? p.key.value : p.key) === edit.from);
			if (pair) pair.key = doc.createNode(edit.to);
			break;
		}
	}
	if (map.items.length === 0) return '';
	return doc.toString({ lineWidth: 0, nullStr: '' });
}

/** Make `edit` in the note shown in `view`, as one undoable change. Returns false when it could not be made. */
function apply(view: EditorView, edit: PropertyEdit): boolean {
	const range = frontmatterRange(view.state);
	if (!range) return false;
	const text = view.state.sliceDoc(range.from, range.to);
	const yaml = splitFrontMatter(`${text}\n`).yaml ?? '';
	let next: string;
	try { next = editFrontmatter(yaml, edit); } catch { return false; }
	const block = `---\n${next}${next && !next.endsWith('\n') ? '\n' : ''}---`;
	if (block === text) return true;
	view.dispatch({ changes: { from: range.from, to: range.to, insert: block }, userEvent: 'input.property' });
	return true;
}

// -------------------------------------------------------------------------------------------------
// The table

/**
 * Where the focus goes once the table is drawn again after a change (each change redraws it): a property's name or
 * value, to edit it (its field) or to move on from it (its cell, with `nav`), a new row, or "+ Add property".
 */
let pendingFocus: { key: string; part: 'key' | 'value' | 'type'; nav?: boolean } | { part: 'add' } | { part: 'plus' } | null = null;
/** The property last removed with the keyboard, for ⌘Z on a property to go back to. */
let lastRemoved: string | null = null;
/** The property added last, until its value is first left: Enter in that value goes on to "+ Add property". */
let justAdded: string | null = null;

class PropertiesWidget extends WidgetType {
	readonly stamp = typesChanged;
	constructor(readonly entries: [string, unknown][], readonly source: PropertySource | undefined) { super(); }

	override eq(other: WidgetType): boolean {
		return other instanceof PropertiesWidget && other.stamp === this.stamp && JSON.stringify(other.entries) === JSON.stringify(this.entries);
	}

	toDOM(view: EditorView): HTMLElement {
		const folding = this.source?.folding ?? plainFolding();
		// An empty block (---, ---), as removing the last property leaves, looks like a note without properties: the
		// button that adds the first, until it is pressed (newRow shows the table).
		const empty = this.entries.length === 0 && pendingFocus?.part !== 'add';
		const box = createDiv({ cls: `metadata-container cm-properties${empty ? ' is-empty' : ''}`, attr: { role: 'group', 'aria-label': 'Properties' } });
		if (this.entries.length === 0) box.appendChild(firstPropertyButton(view));
		const head = box.createDiv({ cls: 'metadata-header' });
		const toggle = head.createEl('button', {
			cls: 'metadata-toggle',
			attr: { type: 'button' },
		});
		const chevron = toggle.createSpan({ cls: 'metadata-toggle-icon' });
		toggle.createSpan({ cls: 'metadata-toggle-title', text: 'Properties' });
		if (this.entries.length) toggle.createSpan({ cls: 'metadata-toggle-count', text: String(this.entries.length) });

		const actions = head.createDiv({ cls: 'metadata-header-actions' });
		const yamlBtn = actions.createEl('button', {
			cls: 'metadata-yaml-button clickable-icon',
			attr: { type: 'button', 'aria-label': 'Edit as YAML', title: 'Edit as YAML' },
		});
		setIcon(yamlBtn, 'code');

		const rows = box.createDiv({ cls: 'metadata-properties' });
		for (const [key, value] of this.entries) this.row(view, rows, key, value);
		// "Show 5 more", when some are left out: Enter there goes on to the first of them.
		const setFold = foldTable({ box, toggle, chevron, rows, count: this.entries.length }, folding, (first) => first.querySelector<HTMLElement>('.metadata-property-value')?.focus());
		const more = moreButton(box);
		if (more) moreButtonKeys(view, more, rows);

		// Under the rows, "+ Add property": Enter in a value comes here, so Enter again adds another and ↓ goes to the text.
		const add = box.createDiv({ cls: 'metadata-add-row' }).createEl('button', {
			cls: 'metadata-add-button',
			attr: { type: 'button', title: 'Add a property to this note' },
		});
		setIcon(add.createSpan({ cls: 'metadata-add-icon' }), 'plus');
		add.createSpan({ text: 'Add property' });
		addButtonKeys(view, add, rows);
		toggle.addEventListener('keydown', (e) => {
			if (e.key === 'ArrowUp') { if (toTitle(view)) e.preventDefault(); }
			else if (e.key === 'ArrowDown') {
				e.preventDefault();
				if (folding.get() === 'closed') toBody(view);
				else (firstField(rows) ?? add).focus();
			}
		});

		add.addEventListener('click', () => {
			// It goes at the end, so all of them show.
			if (folding.get() !== 'open') setFold('open');
			this.newRow(view, rows);
		});
		yamlBtn.addEventListener('click', () => {
			const range = frontmatterRange(view.state);
			view.dispatch({ selection: { anchor: range && range.to > 4 ? view.state.doc.line(2).from : 0 } });
			view.focus();
		});
		box.addEventListener('mousedown', (e) => { if (e.target === box) e.preventDefault(); });

		const focus = pendingFocus;
		if (focus) {
			pendingFocus = null;
			// A property left out (one brought back by undo, say) is shown; one that shows leaves the table as it is.
			const beyond = 'key' in focus && !!rows.querySelector(`.is-beyond[data-key="${CSS.escape(focus.key)}"]`);
			if (folding.get() === 'closed' || (folding.get() === 'part' && (focus.part === 'add' || beyond))) setFold('open');
			requestAnimationFrame(() => {
				// Something in this table has the keyboard already (a new row asked for meanwhile): it stays there.
				if (box.contains(document.activeElement)) return;
				if (focus.part === 'add') { this.newRow(view, rows); return; }
				if (focus.part === 'plus') { add.focus(); return; }
				const row = [...rows.querySelectorAll<HTMLElement>('.metadata-property')].find((r) => r.dataset.key === focus.key);
				const cell = row?.querySelector<HTMLElement>(PART_SELECTOR[focus.part]);
				if (focus.nav) cell?.focus();
				else cell?.querySelector<HTMLElement>('input')?.focus();
			});
		}
		return box;
	}

	/** A property's row: its name (renamed by editing it), its value's field, and a button that removes it. */
	private row(view: EditorView, parent: HTMLElement, key: string, value: unknown) {
		const row = parent.createDiv({ cls: 'metadata-property', attr: { 'data-key': key } });
		const empty = value === null || value === undefined || value === '';
		// The kind chosen for this name, while the value fits it unchanged ("2026-01-01" chosen as text stays text).
		const chosen = this.source?.kind?.(key) ?? chosenTypes.get(key);
		const type = chosen && (empty || JSON.stringify(convertValue(value, chosen)) === JSON.stringify(value)) ? chosen
			: empty ? this.source?.keys().find((k) => k.key === key)?.type ?? 'text' : propertyType(value);
		row.dataset.type = type;
		const keyCell = row.createDiv({ cls: 'metadata-property-key', attr: { tabindex: '-1' } });
		const kind = PROPERTY_TYPES.find((t) => t.type === type)!;
		const typeBtn = keyCell.createEl('button', {
			cls: 'metadata-property-type clickable-icon',
			attr: { type: 'button', 'aria-label': `${kind.name}: change the kind of value, or remove ${key}`, title: `${kind.name}: click to change the kind or remove`, 'aria-haspopup': 'menu' },
		});
		setIcon(typeBtn, kind.icon);
		typeBtn.addEventListener('click', (e) => {
			// Pressed from the keyboard (Enter or Space on it, after ← from the name): the menu works by keys, and
			// the focus comes back to this icon, to carry on moving.
			const keys = e.detail === 0;
			const menu = new Menu();
			menu.addItem((i) => i.setTitle('Kind of value').setIsLabel(true));
			for (const t of PROPERTY_TYPES) {
				menu.addItem((i) => i.setTitle(t.name).setIcon(t.icon).setChecked(t.type === type).onClick(() => {
					if (t.type === type) { if (keys) typeBtn.focus(); return; }
					chosenTypes.set(key, t.type);
					this.source?.setKind?.(key, t.type);
					pendingFocus = keys ? { key, part: 'type', nav: true } : { key, part: 'value' };
					const next = convertValue(value, t.type);
					// An empty value keeps its YAML as it is: only the field changes, so draw the table again.
					if (JSON.stringify(next) === JSON.stringify(value ?? null) || !apply(view, { op: 'set', key, value: next })) {
						typesChanged++;
						view.dispatch({ effects: redrawProperties.of(null) });
					}
				}));
			}
			menu.addSeparator();
			menu.addItem((i) => i.setTitle('Remove property').setIcon('trash-2').setWarning(true).onClick(() => {
				if (keys) { removeProperty(view, row, 'type'); return; }
				apply(view, { op: 'delete', key });
				view.focus();
			}));
			const r = typeBtn.getBoundingClientRect();
			menu.showAtPosition({ x: r.left, y: r.bottom + 2 });
			if (keys) menu.dom.querySelector<HTMLElement>('.menu-item.is-checked')?.focus();
		});
		const keyInput = keyCell.createEl('input', { type: 'text', cls: 'metadata-property-key-input', value: key, attr: { 'aria-label': 'Property name', spellcheck: 'false', title: key } });
		// Enter (or a name chosen from the suggestions) renames it and goes back to moving, on the name.
		const accept = () => {
			const to = keyInput.value.trim();
			settle(keyCell, () => commitKey(), to && to !== key ? { key: to, part: 'key', nav: true } : undefined);
		};
		this.suggestKeys(keyInput, accept);
		const commitKey = () => {
			const to = keyInput.value.trim();
			if (!to || to === key) { keyInput.value = key; return; }
			const moving = pendingFocus;
			pendingFocus ??= { key: to, part: 'value' };
			if (!apply(view, { op: 'rename', from: key, to })) { pendingFocus = moving; keyInput.value = key; keyInput.addClass('is-invalid'); }
		};
		keyInput.addEventListener('change', commitKey);
		keyInput.addEventListener('keydown', (e) => {
			if (e.key === 'Enter') { e.preventDefault(); accept(); }
			else if (e.key === 'Escape') { e.preventDefault(); keyInput.value = key; keyInput.removeClass('is-invalid'); keyCell.focus(); }
		});
		const cell = row.createDiv({ cls: `metadata-property-value mod-${type}`, attr: { tabindex: '-1' } });
		this.valueField(view, cell, key, value, type);
		cellKeys(view, typeBtn, 'type');
		cellKeys(view, keyCell, 'key');
		cellKeys(view, cell, 'value');
	}

	/** The field for a value, by its kind. Each commits when it is left or Enter is pressed. */
	private valueField(view: EditorView, cell: HTMLElement, key: string, value: unknown, type: PropertyType) {
		const set = (v: unknown, refocus = false) => {
			// Not over a field ↑ is moving to (a list's typed item is committed as it is left).
			if (refocus) pendingFocus ??= { key, part: 'value' };
			apply(view, { op: 'set', key, value: v });
		};
		// Enter saves and goes back to moving (on to "+ Add property" from a property just added); Esc puts the value back.
		const done = (commit: () => void) => {
			if (justAdded === key) { justAdded = null; toAdd(cell, commit); }
			else settle(cell, commit, { key, part: 'value', nav: true });
		};
		const leave = (input: HTMLInputElement, e: KeyboardEvent, commit: () => void, was: string) => {
			if (e.key === 'Enter') { e.preventDefault(); done(commit); }
			else if (e.key === 'Escape') { e.preventDefault(); input.value = was; if (justAdded === key) justAdded = null; cell.focus(); }
		};
		switch (type) {
			case 'checkbox': {
				const box = cell.createEl('input', { type: 'checkbox', attr: { 'aria-label': key } });
				box.checked = value === true;
				box.addEventListener('change', () => set(box.checked));
				box.addEventListener('keydown', (e) => {
					if (e.key === 'Enter') { e.preventDefault(); done(() => {}); }
					else if (e.key === 'Escape') { e.preventDefault(); cell.focus(); }
				});
				return;
			}
			case 'number': {
				const input = cell.createEl('input', { type: 'number', value: String(value ?? ''), attr: { 'aria-label': key } });
				const was = String(value ?? '');
				const commit = () => { if (input.value === was) return; const n = input.value.trim() === '' ? null : Number(input.value); if (n === null || Number.isFinite(n)) set(n); };
				const save = keyedField(input, commit);
				input.addEventListener('keydown', (e) => leave(input, e, save, was));
				return;
			}
			case 'date': {
				// Shown as people read it ("1 Dec 2026"); the date field takes its place while it is being edited.
				if (value !== null && value !== undefined && value !== '') cell.createSpan({ cls: 'metadata-date-text', text: formatPropertyDate(value) });
				const input = cell.createEl('input', { type: 'date', value: value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? ''), attr: { 'aria-label': key } });
				const was = input.value;
				const commit = () => { if (input.value !== was) set(input.value || null); };
				const save = keyedField(input, commit);
				input.addEventListener('keydown', (e) => leave(input, e, save, was));
				return;
			}
			case 'list': {
				const items = (Array.isArray(value) ? value : []).map((v) => String(v ?? ''));
				const chips = cell.createDiv({ cls: 'metadata-chips' });
				items.forEach((item, i) => {
					const chip = chips.createSpan({ cls: 'metadata-chip', text: item });
					const x = chip.createEl('button', { cls: 'metadata-chip-remove', text: '×', attr: { 'aria-label': `Remove ${item}` } });
					x.addEventListener('click', () => set(items.filter((_, j) => j !== i), true));
				});
				const input = chips.createEl('input', { type: 'text', cls: 'metadata-chip-input', attr: { 'aria-label': `Add to ${key}`, placeholder: items.length ? '' : 'Add…', spellcheck: 'false' } });
				const addItem = () => {
					const parts = input.value.split(',').map((p) => p.trim()).filter((p) => p && !items.includes(p));
					if (parts.length) set([...items, ...parts], true);
					input.value = '';
				};
				const suggest = new InputSuggest(input, { source: () => (this.source?.values(key) ?? []).filter((v) => !items.includes(v)), onChoose: addItem, cls: 'mod-property-suggest', anchor: cell });
				this.dropdown(cell, suggest, () => (this.source?.values(key) ?? []).some((v) => !items.includes(v)));
				input.addEventListener('keydown', (e) => {
					// Enter adds what is typed and stays, for the next; with nothing typed, it is done.
					if (e.key === 'Enter' && !input.value.trim()) { e.preventDefault(); done(() => {}); }
					else if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addItem(); }
					else if (e.key === 'Backspace' && input.value === '' && items.length) set(items.slice(0, -1), true);
					else if (e.key === 'Escape') { e.preventDefault(); input.value = ''; if (justAdded === key) justAdded = null; cell.focus(); }
				});
				input.addEventListener('blur', () => { if (input.value.trim()) addItem(); });
				return;
			}
			default: {
				const text = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
				const input = cell.createEl('input', { type: 'text', value: text, attr: { 'aria-label': key } });
				if (typeof value === 'object' && value !== null) { input.readOnly = true; input.title = 'Edit as YAML to change this value'; return; }
				const commit = () => { if (input.value !== text) set(input.value === '' ? null : input.value); };
				const suggest = new InputSuggest(input, { source: () => this.source?.values(key) ?? [], onChoose: () => done(commit), cls: 'mod-property-suggest', anchor: cell });
				this.dropdown(cell, suggest, () => (this.source?.values(key) ?? []).some((v) => v !== text));
				input.addEventListener('change', commit);
				input.addEventListener('keydown', (e) => leave(input, e, commit, text));
			}
		}
	}

	/** A ▾ after a value's field that lists the values this property has in other notes (shown when there are some). */
	private dropdown(cell: HTMLElement, suggest: InputSuggest, any: () => boolean) {
		if (!any()) return;
		const btn = cell.createEl('button', {
			cls: 'metadata-property-dropdown clickable-icon',
			attr: { type: 'button', tabindex: '-1', 'aria-label': 'Values used before', title: 'Values used before' },
		});
		setIcon(btn, 'chevron-down');
		// Keep the field's focus (and its value uncommitted) while the button is pressed.
		btn.addEventListener('mousedown', (e) => e.preventDefault());
		btn.addEventListener('click', () => (suggest.isOpen ? suggest.close() : suggest.showAll()));
	}

	private suggestKeys(input: HTMLInputElement, onChoose: () => void) {
		new InputSuggest(input, {
			cls: 'mod-property-suggest',
			anchor: input.parentElement ?? undefined,
			source: () => {
				const have = new Set(this.entries.map(([k]) => k));
				return (this.source?.keys() ?? []).map((k) => k.key).filter((k) => !have.has(k));
			},
			onChoose,
		});
	}

	/** A row for a new property: its name first; its value's field comes once it has one. */
	/**
	 * A new property: its name, then, for a name no note uses yet, the kind of value it holds (chosen from a row of
	 * kinds: ← → and Enter, or a click; Esc goes back to the name). A name already in use keeps the kind it has.
	 */
	private newRow(view: EditorView, rows: HTMLElement) {
		rows.closest('.cm-properties')?.removeClass('is-empty');
		const existing = rows.querySelector<HTMLElement>('.metadata-property.is-new input:not([readonly]), .metadata-property.is-new .metadata-kind[aria-checked="true"]');
		if (existing) { existing.focus(); return; }
		const row = rows.createDiv({ cls: 'metadata-property is-new' });
		const keyCell = row.createDiv({ cls: 'metadata-property-key' });
		setIcon(keyCell.createSpan({ cls: 'metadata-property-type', attr: { 'aria-hidden': 'true' } }), 'plus');
		const keyInput = keyCell.createEl('input', { type: 'text', attr: { 'aria-label': 'New property name', placeholder: 'Name', spellcheck: 'false' } });
		const valueCell = row.createDiv({ cls: 'metadata-property-value' });
		let done = false;
		let choosing = false;
		/** Nothing was named: the row goes, and a note still without properties shows its first button again. */
		const cancel = () => {
			done = true;
			const box = rows.closest('.cm-properties');
			row.remove();
			if (this.entries.length === 0) box?.addClass('is-empty');
		};
		const add = (key: string, type: PropertyType) => {
			done = true;
			pendingFocus = { key, part: 'value' };
			justAdded = key;
			if (!apply(view, { op: 'set', key, value: emptyValue(type) })) { pendingFocus = null; justAdded = null; row.remove(); }
		};
		const chooseKind = (key: string) => {
			choosing = true;
			keyInput.readOnly = true;
			const group = valueCell.createDiv({ cls: 'metadata-kind-choice', attr: { role: 'radiogroup', 'aria-label': `Kind of value for ${key}` } });
			const guess = guessKind(key);
			const buttons = PROPERTY_TYPES.map((t) => {
				const b = group.createEl('button', { cls: 'metadata-kind', attr: { type: 'button', role: 'radio', 'aria-checked': String(t.type === guess), tabindex: t.type === guess ? '0' : '-1', title: t.name, 'aria-label': t.name } });
				setIcon(b.createSpan({ cls: 'metadata-kind-icon' }), t.icon);
				b.createSpan({ text: t.name });
				return b;
			});
			const pick = (t: PropertyType) => {
				chosenTypes.set(key, t);
				this.source?.setKind?.(key, t);
				add(key, t);
			};
			const back = () => {
				choosing = false;
				group.remove();
				keyInput.readOnly = false;
				keyInput.focus();
			};
			buttons.forEach((b, i) => {
				const t = PROPERTY_TYPES[i]!.type;
				b.addEventListener('click', () => pick(t));
				b.addEventListener('keydown', (e) => {
					const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
					if (step) {
						e.preventDefault();
						const next = buttons[(i + step + buttons.length) % buttons.length]!;
						for (const x of buttons) { x.setAttribute('aria-checked', String(x === next)); x.tabIndex = x === next ? 0 : -1; }
						next.focus();
					} else if (e.key === 'Escape') { e.preventDefault(); back(); }
				});
			});
			// Leaving the row while choosing takes the kind shown as chosen, so the name typed is not lost.
			row.addEventListener('focusout', (e) => {
				if (!choosing || done || row.contains(e.relatedTarget as Node | null)) return;
				const at = buttons.findIndex((b) => b.getAttribute('aria-checked') === 'true');
				pick(PROPERTY_TYPES[Math.max(0, at)]!.type);
			});
			buttons[PROPERTY_TYPES.findIndex((t) => t.type === guess)]?.focus();
		};
		const commit = () => {
			if (done || choosing) return;
			const key = keyInput.value.trim();
			if (!key) { cancel(); return; }
			if (this.entries.some(([k]) => k === key)) { keyInput.addClass('is-invalid'); return; }
			// A name other notes use keeps its kind; a new one asks.
			const known = this.source?.kind?.(key) ?? chosenTypes.get(key) ?? this.source?.keys().find((k) => k.key === key)?.type;
			if (known) add(key, known);
			else chooseKind(key);
		};
		this.suggestKeys(keyInput, commit);
		keyInput.addEventListener('keydown', (e) => {
			if (choosing) return;
			if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); commit(); }
			else if (e.key === 'Escape') { cancel(); view.focus(); }
		});
		keyInput.addEventListener('blur', (e) => {
			if (choosing || row.contains(e.relatedTarget as Node | null)) return;
			if (!keyInput.value.trim()) cancel(); else commit();
		});
		keyInput.focus();
	}

	/** The fields handle their own clicks and keys. */
	override ignoreEvent(): boolean { return true; }

	/** A suggestion popup of a field that goes with the table. */
	override destroy(): void {
		document.querySelectorAll('.mod-input-suggest').forEach((el) => el.remove());
	}
}

/**
 * Saving a number or date field. Its change event comes with each key that changes it (a digit typed into a date,
 * ↑ ↓ stepping either), and saving draws the table again, which would take the field away mid-edit: changes made
 * from the keyboard are saved on Enter or on leaving the field; one picked with the mouse (the calendar, the
 * arrows) is saved at once.
 */
function keyedField(input: HTMLInputElement, commit: () => void): () => void {
	let keyed = false;
	input.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== 'Escape' && e.key !== 'Tab') keyed = true; });
	input.addEventListener('change', () => { if (!keyed) commit(); });
	input.addEventListener('blur', () => { if (keyed) { keyed = false; commit(); } });
	// Saved by Enter (or put back by Esc): leaving afterwards has nothing more to save.
	return () => { keyed = false; commit(); };
}

/** The first property's value, to move on from (not to edit). */
function firstField(rows: HTMLElement): HTMLElement | null {
	return rows.querySelector<HTMLElement>('.metadata-property[data-key] .metadata-property-value');
}

/** "Show 5 more" or "Show fewer", in a table with properties to leave out. */
function moreButton(box: HTMLElement | null | undefined): HTMLElement | null {
	return box?.querySelector<HTMLElement>('.metadata-more-button') ?? null;
}

/** Whether a property's row is left out for now, under "Show 5 more". */
function isLeftOut(row: HTMLElement): boolean {
	return row.hasClass('is-beyond') && !!row.closest('.is-part');
}

/** The value of the last property shown, to move on from. */
function lastField(rows: HTMLElement): HTMLElement | null {
	return [...rows.querySelectorAll<HTMLElement>('.metadata-property[data-key]')].filter((r) => !isLeftOut(r)).pop()?.querySelector<HTMLElement>('.metadata-property-value') ?? null;
}

/**
 * Save a field (which draws the table again when it changed) and put the focus where `want` says, in the table as
 * drawn again, or on `cell` itself when nothing changed.
 */
function settle(cell: HTMLElement, commit: () => void, want?: { key: string; part: 'key' | 'value'; nav: true }): void {
	const target = want ?? { key: '', part: 'value', nav: true } as const;
	pendingFocus = target;
	commit();
	if (pendingFocus !== target) return;
	pendingFocus = null;
	cell.focus();
}

/**
 * Keys on a property's name or value while moving (the cell has the focus, not its field): ↑ ↓ the same cell in the
 * row above or below, past the first row to the Properties heading (Enter folds them) and past the last to "Show 5
 * more", where there is one, and "+ Add property"; ← → between the kind's icon (Enter opens its menu, to choose another kind), the name and the
 * value; Enter edits it (a checkbox is ticked or cleared); Delete or Backspace removes the property (⌘Z or
 * Ctrl+Z brings it back); Esc goes back to the text.
 */
function cellKeys(view: EditorView, cell: HTMLElement, part: 'key' | 'value' | 'type'): void {
	cell.addEventListener('keydown', (e) => {
		if (e.target !== cell) return;
		const row = cell.closest<HTMLElement>('.metadata-property')!;
		const box = row.closest<HTMLElement>('.cm-properties');
		const sel = PART_SELECTOR[part];
		if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')) {
			e.preventDefault();
			// Back on the property just removed, or on this one.
			pendingFocus = { key: lastRemoved ?? row.dataset.key!, part, nav: true };
			if (e.key.toLowerCase() === 'y' || e.shiftKey) redo(view); else undo(view);
			lastRemoved = null;
			return;
		}
		if (e.altKey || e.ctrlKey || e.metaKey) return;
		switch (e.key) {
			case 'Delete':
			case 'Backspace':
				e.preventDefault();
				removeProperty(view, row, part);
				return;
			case 'ArrowUp':
			case 'ArrowDown': {
				e.preventDefault();
				const up = e.key === 'ArrowUp';
				const sibling = (up ? row.previousElementSibling : row.nextElementSibling) as HTMLElement | null;
				if (sibling?.dataset.key && !isLeftOut(sibling)) sibling.querySelector<HTMLElement>(sel)?.focus();
				else if (up) { const head = box?.querySelector<HTMLElement>('.metadata-toggle'); if (head) head.focus(); else toTitle(view); }
				else (moreButton(box) ?? box?.querySelector<HTMLElement>('.metadata-add-button'))?.focus();
				return;
			}
			case 'ArrowLeft':
			case 'ArrowRight': {
				e.preventDefault();
				const order = ['type', 'key', 'value'] as const;
				const to = order[Math.max(0, Math.min(2, order.indexOf(part) + (e.key === 'ArrowLeft' ? -1 : 1)))]!;
				row.querySelector<HTMLElement>(PART_SELECTOR[to])?.focus();
				return;
			}
			case 'Enter':
			case 'F2': {
				if (part === 'type') return; // A button: Enter (and Space) press it, opening its menu.
				e.preventDefault();
				const field = cell.querySelector<HTMLInputElement>('input');
				if (!field || field.readOnly) return;
				if (field.type === 'checkbox') { settle(cell, () => field.click(), { key: row.dataset.key!, part, nav: true }); return; }
				field.focus();
				if (field.type === 'text') field.setSelectionRange(field.value.length, field.value.length);
				return;
			}
			case 'Escape':
				e.preventDefault();
				toBody(view);
				return;
		}
	});
}

/** Where each part of a property's row has the focus while moving: its kind's icon, its name, its value. */
const PART_SELECTOR = { type: '.metadata-property-type', key: '.metadata-property-key', value: '.metadata-property-value' } as const;

/**
 * Remove a property from the keyboard, then move to the same part of the row below (above, from the last one), or to
 * the text when none is left. ⌘Z on a property brings it back.
 */
function removeProperty(view: EditorView, row: HTMLElement, part: 'key' | 'value' | 'type'): void {
	const key = row.dataset.key!;
	const next = ((row.nextElementSibling as HTMLElement | null)?.dataset.key ? row.nextElementSibling : row.previousElementSibling) as HTMLElement | null;
	const to = next?.dataset.key;
	pendingFocus = to ? { key: to, part, nav: true } : null;
	if (!apply(view, { op: 'delete', key })) { pendingFocus = null; return; }
	lastRemoved = key;
	if (!to) toBody(view);
}

/**
 * Enter in a value: save it and go to the "+ Add property" under the table, so Enter again adds another property and
 * ↓ goes to the text. Saving draws the table again; the new table focuses its own +.
 */
function toAdd(cell: HTMLElement, commit: () => void): void {
	const want = { part: 'plus' } as const;
	pendingFocus = want;
	commit();
	if (pendingFocus !== want) return;
	pendingFocus = null;
	cell.closest('.cm-properties')?.querySelector<HTMLElement>('.metadata-add-button')?.focus();
}

/** ↑ to the note's title, with the caret at its end; false when the note shows none. */
function toTitle(view: EditorView): boolean {
	const title = view.dom.querySelector<HTMLTextAreaElement>('textarea.inline-title');
	if (!title) return false;
	title.focus();
	title.setSelectionRange(title.value.length, title.value.length);
	return true;
}

function isEditingFrontmatter(state: EditorState, range: { from: number; to: number }): boolean {
	return state.selection.ranges.some((r) => !(r.empty && r.head === 0) && r.from <= range.to && r.to >= range.from);
}

/**
 * The arrows (and Home, End, Page Up and the like) step over the properties table rather than into its YAML: a cursor
 * moved from the text to inside the block, or to its edge, goes on past it (to the text below, or to the note's start
 * above it). Only keyboard moves are kept out (CodeMirror marks them "select"); "Edit as YAML", a click in the YAML,
 * a search and a move within the YAML once it shows are left alone, and so is a selection made with Shift.
 */
const stepOverProperties = EditorState.transactionFilter.of((tr) => {
	if (tr.docChanged || !tr.selection || !tr.isUserEvent('select') || tr.isUserEvent('select.pointer')) return tr;
	const range = frontmatterRange(tr.startState);
	if (!range || isEditingFrontmatter(tr.startState, range)) return tr;
	const before = tr.startState.selection.main;
	const after = tr.newSelection.main;
	if (!after.empty || after.head === 0 || after.head > range.to) return tr;
	const body = bodyStart(tr.startState);
	// Back from the text: to the note's start, above the table (where a note opens); on from its start: to the text.
	const to = after.head < before.head ? 0 : body;
	if (to === before.head) return [];
	return { selection: EditorSelection.cursor(to), scrollIntoView: true, effects: tr.effects, userEvent: 'select' };
});

/** "+ Add property", for a note that has none. */
function firstPropertyButton(view: EditorView): HTMLElement {
	const button = createEl('button', { cls: 'cm-add-property', attr: { type: 'button', title: 'Add a property to this note' } });
	setIcon(button.createSpan({ cls: 'cm-add-property-icon' }), 'plus');
	button.createSpan({ text: 'Add property' });
	button.addEventListener('click', () => addProperty(view));
	topControlKeys(view, button);
	return button;
}

/** The button that adds a note's first property, under its title. */
class AddPropertyWidget extends WidgetType {
	override eq(other: WidgetType): boolean { return other instanceof AddPropertyWidget; }
	toDOM(view: EditorView): HTMLElement {
		const wrap = createDiv({ cls: 'cm-add-property-wrap' });
		wrap.appendChild(firstPropertyButton(view));
		return wrap;
	}
	override get estimatedHeight(): number { return 28; }
	override ignoreEvent(): boolean { return true; }
}

/** The line ↑ leaves for the top of the note: the first line after the properties, or the note's first line. */
function firstBodyLine(state: EditorState): number {
	const range = frontmatterRange(state);
	return range ? state.doc.lineAt(Math.min(state.doc.length, range.to + 1)).number : 1;
}

/** Back to the text, at its start. */
function toBody(view: EditorView): void {
	view.dispatch({ selection: { anchor: bodyStart(view.state) }, scrollIntoView: true });
	view.focus();
}

/**
 * The control ↑ reaches from the text's first line: the "+ Add property" under the table of a note with properties
 * (its header, when the table is folded), or the button under the title.
 */
function topControl(view: EditorView): HTMLElement | null {
	return view.dom.querySelector<HTMLElement>('.cm-properties:not(.is-empty):not(.is-collapsed) .metadata-add-button, .cm-properties.is-collapsed:not(.is-empty) .metadata-toggle, .cm-add-property');
}

/** Keys on "Show 5 more" (or "Show fewer"): ↑ the last property shown, ↓ "+ Add property", Esc the text. Enter and Space press it. */
function moreButtonKeys(view: EditorView, el: HTMLElement, rows: HTMLElement): void {
	el.addEventListener('keydown', (e) => {
		const to = e.key === 'ArrowUp' ? lastField(rows) : e.key === 'ArrowDown' ? el.closest('.cm-properties')?.querySelector<HTMLElement>('.metadata-add-button') : null;
		if (to) { e.preventDefault(); to.focus(); }
		else if (e.key === 'Escape') { e.preventDefault(); toBody(view); }
	});
}

/** Keys on the "+ Add property" under the table: ↑ "Show 5 more" or the last property, ↓ or Esc the text. Enter and Space press it. */
function addButtonKeys(view: EditorView, el: HTMLElement, rows: HTMLElement): void {
	el.addEventListener('keydown', (e) => {
		if (e.key === 'ArrowUp') {
			const last = moreButton(rows.closest<HTMLElement>('.cm-properties')) ?? lastField(rows);
			if (last) { e.preventDefault(); last.focus(); }
			else if (toTitle(view)) e.preventDefault();
		} else if (e.key === 'ArrowDown' || e.key === 'Escape') {
			e.preventDefault();
			toBody(view);
		}
	});
}

/** Keys on the add-property control: ↑ the title, ↓ or Esc the text. Enter and Space press it, as any button. */
function topControlKeys(view: EditorView, el: HTMLElement): void {
	el.addEventListener('keydown', (e) => {
		if (e.key === 'ArrowUp') {
			const title = view.dom.querySelector<HTMLTextAreaElement>('textarea.inline-title');
			if (!title) return;
			e.preventDefault();
			title.focus();
			title.setSelectionRange(title.value.length, title.value.length);
		} else if (e.key === 'ArrowDown' || e.key === 'Escape') {
			e.preventDefault();
			toBody(view);
		}
	});
}

/**
 * ↑ from a line further down that would jump into the properties, over the lines between (CodeMirror measures the move
 * by eye, and misses a heading under the table): to the line above instead, so each is a stop.
 */
function upOneLine(view: EditorView): boolean {
	const { state } = view;
	const range = frontmatterRange(state);
	const sel = state.selection.main;
	const line = state.doc.lineAt(sel.head);
	if (!range || line.number <= firstBodyLine(state) || view.moveVertically(sel, false).head > range.to) return false;
	const above = state.doc.line(line.number - 1);
	view.dispatch({ selection: { anchor: Math.min(above.to, above.from + sel.head - line.from) }, scrollIntoView: true, userEvent: 'select' });
	return true;
}

/** ↑ on the first line of the text (or ← at its very start) goes to the add-property control, and from there to the title. */
const upToTopControl = Prec.highest(keymap.of([{
	key: 'ArrowUp',
	run: (view) => {
		const sel = view.state.selection.main;
		if (!sel.empty) return false;
		if (view.state.doc.lineAt(sel.head).number !== firstBodyLine(view.state)) return upOneLine(view);
		const el = topControl(view);
		if (!el) return false;
		el.focus();
		return true;
	},
}, {
	key: 'ArrowLeft',
	run: (view) => {
		const sel = view.state.selection.main;
		if (!sel.empty || !frontmatterRange(view.state)) return false;
		const first = view.state.doc.line(firstBodyLine(view.state));
		if (sel.head !== first.from && sel.head !== afterMarker(first)) return false;
		const el = topControl(view);
		if (!el) return false;
		el.focus();
		return true;
	},
}]));

/** Draw the properties again: whether they are folded was changed elsewhere (the settings, reading view). */
export function drawPropertiesAgain(view: EditorView): void {
	typesChanged++;
	view.dispatch({ effects: redrawProperties.of(null) });
}

function build(state: EditorState, source: PropertySource | undefined): DecorationSet {
	const range = frontmatterRange(state);
	// A note without properties: a button under the title to add the first (in the editor, not in reading view).
	// Side 0: still above the first line, but after the note's title (side -1).
	if (!range) return Decoration.set([Decoration.widget({ widget: new AddPropertyWidget(), block: true, side: 0 }).range(0)]);
	// Being edited: the YAML as written. A cursor at the very start is where a note opens, not editing.
	if (isEditingFrontmatter(state, range)) return Decoration.none;
	const fm = parseFrontMatter(state.doc.sliceString(0, Math.min(state.doc.length, 20000)));
	if (!fm) return Decoration.none;
	return Decoration.set([Decoration.replace({ widget: new PropertiesWidget(Object.entries(fm), source), block: true }).range(range.from, range.to)]);
}

/** Show a note's properties as a table to edit, except while the YAML is being edited. */
export function propertiesPreview(source?: PropertySource): Extension {
	return StateField.define<DecorationSet>({
		create: (state) => build(state, source),
		update(deco, tr) {
			if (tr.docChanged || tr.effects.some((e) => e.is(redrawProperties))) return build(tr.state, source);
			if (!tr.selection) return deco;
			const range = frontmatterRange(tr.state);
			if (!range) return deco;
			// Skip YAML re-parsing when the cursor moves entirely inside the body (or stays inside frontmatter).
			if (isEditingFrontmatter(tr.startState, range) === isEditingFrontmatter(tr.state, range)) return deco;
			return build(tr.state, source);
		},
		provide: (f) => [EditorView.decorations.from(f), upToTopControl, stepOverProperties],
	});
}

/**
 * Add a property to the note in `view`: a new row in its table, the name field focused. A note without
 * properties gets an empty block first.
 */
export function addProperty(view: EditorView): void {
	const button = view.dom.querySelector<HTMLElement>('.cm-properties .metadata-add-button');
	if (button) { button.click(); return; }
	const range = frontmatterRange(view.state);
	pendingFocus = { part: 'add' };
	// The cursor goes below the block, so the table (not the YAML) shows. From far down a note the table is not drawn
	// until it is scrolled to.
	const effects = EditorView.scrollIntoView(0);
	if (!range) {
		view.dispatch({ changes: { from: 0, insert: '---\n---\n' }, selection: { anchor: view.state.selection.main.head + 8 }, effects, userEvent: 'input.property' });
	} else {
		view.dispatch({ selection: { anchor: Math.min(view.state.doc.length, range.to + 1) }, effects });
	}
}
