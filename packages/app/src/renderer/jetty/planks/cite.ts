/**
 * Cite: the way to add a footnote (Insert footnote, ⌥⌘F, opens it). Choose the kind of source, fill in its fields,
 * and Enter inserts the citation as a footnote at the cursor: the full citation, Ibid, or a later reference with
 * "(n X)", worked out from the footnotes already in the note, as the preview shows. It is copied too, formatted for
 * pasting into a word processor, and the source is added to the trove's Authorities.md with the note citing it
 * (Copy does all but the insert). Esc goes back to the list of kinds. "Write it yourself" adds an empty footnote
 * instead (the AGLC4 plugin's numbered one, in its footnote pane, when it is on), and the plugin's tools (problems,
 * bibliography, page preview) are listed below.
 */
import { AUTHORITIES_FILE, type App, CITATION_STYLES, type CitationStyle, type JettyPlank, Notice, type Source, type SourceKind, type TFile, addToAuthorities, citationHtml, citationText, footnoteChanges, planCitation } from '@ragstone/api';
import type { Jetty } from '../jetty';
import { currentNote, empty, row, section } from './common';

const PLUGIN_TOOLS: [string, string][] = [
	['aglc-citations:show-issues', 'List citation problems'],
	['aglc-citations:fix-all', 'Fix all fixable AGLC4 problems'],
	['aglc-citations:tidy-footnotes', 'Tidy footnotes'],
	['aglc-citations:insert-bibliography', 'Insert a bibliography'],
	['aglc-citations:page-preview', 'Page preview'],
];

const BLUEBOOK_TOOLS: [string, string][] = [
	['bluebook-citations:show-issues', 'List citation problems'],
	['bluebook-citations:fix-all', 'Fix all fixable Bluebook problems'],
	['bluebook-citations:tidy-footnotes', 'Tidy footnotes'],
	['bluebook-citations:insert-table-of-authorities', 'Insert a table of authorities'],
	['bluebook-citations:page-preview', 'Page preview'],
	['bluebook-citations:toggle-mode', 'Switch between Whitepages and Bluepages'],
];

export interface CitePlank extends JettyPlank {
	prefill(s: Source): void;
	/** Open the plank at its kinds of source, the keyboard on the first: to add a footnote. */
	start(): void;
}

export function citePlank(app: App, jetty: Jetty): CitePlank {
	let kind: SourceKind | null = null;
	let values: Record<string, string> = {};
	let pin = '';
	/** Put the keyboard in the form on the next draw (after choosing a kind), not every time it is shown. */
	let focusForm = false;
	/** Put the keyboard on the first kind of source when the list is next drawn (Insert footnote). */
	let focusKinds = false;
	const style = (): CitationStyle => CITATION_STYLES[String(app.config.citationStyle)] ?? CITATION_STYLES.aglc4!;

	const plank: CitePlank = {
		id: 'core:cite', title: 'Cite', icon: 'quote', order: 4, source: 'core',
		start() {
			kind = null;
			values = {};
			pin = '';
			focusKinds = true;
			jetty.showPlank('core:cite');
		},
		prefill(s) {
			kind = s.kind;
			values = { ...s.fields };
			pin = '';
			focusForm = true;
			jetty.showPlank('core:cite');
		},
		render: async (el, { isCurrent }) => {
			const st = style();
			const note = await currentNote(app, jetty);
			if (isCurrent?.() === false) return;
			if (!kind) {
				// What it will do: a footnote at the cursor in the note being written (or a citation to copy).
				const sec = section(el, note?.cm ? `New footnote in ${note.file.basename} · ${st.name}` : `New citation to copy · ${st.name}`);
				const kindRows = st.kinds.map((k) => row(sec, jetty, k.label, () => { kind = k.id; values = {}; pin = ''; focusForm = true; void jetty.refreshPlank(); }, { icon: 'plus' }));
				if (focusKinds) { focusKinds = false; window.setTimeout(() => kindRows[0]?.focus(), 0); }
				// Any other source, or a footnote that is not a citation: an empty footnote to write in.
				if (note?.cm) {
					row(sec, jetty, 'Write it yourself', () => {
						jetty.close();
						// A citation plugin's own (numbered, in its footnote pane) when one is on; else a plain one.
						for (const id of ['aglc-citations:insert-blank-footnote', 'bluebook-citations:insert-blank-footnote']) {
							if (app.commands.executeCommandById(id)) return;
						}
						const cm = note.cm!;
						const text = cm.state.doc.toString();
						const at = cm.state.selection.main.head;
						const { label, changes } = footnoteChanges(text, at, '');
						cm.dispatch({ changes });
						// The cursor in the new footnote's text, at the end of the note.
						const end = cm.state.doc.toString().lastIndexOf(`[^${label}]: `);
						cm.dispatch({ selection: { anchor: end >= 0 ? end + `[^${label}]: `.length : at }, scrollIntoView: true });
						cm.focus();
					}, { icon: 'pencil', detail: 'An empty footnote, for any other source or a note of your own' });
				}
				const tools = PLUGIN_TOOLS.map(([id, label]) => [app.commands.findCommand(id), label] as const).filter(([c]) => c && app.commands.isAvailable(c));
				if (tools.length) {
					const ts = section(el, 'AGLC4 tools');
					for (const [c, label] of tools) row(ts, jetty, label, () => { jetty.close(); app.commands.executeCommand(c!); }, { icon: c!.icon ?? 'terminal' });
				}
				const bbTools = BLUEBOOK_TOOLS.map(([id, label]) => [app.commands.findCommand(id), label] as const).filter(([c]) => c && app.commands.isAvailable(c));
				if (bbTools.length) {
					const bs = section(el, 'Bluebook tools');
					for (const [c, label] of bbTools) row(bs, jetty, label, () => { jetty.close(); app.commands.executeCommand(c!); }, { icon: c!.icon ?? 'terminal' });
				}
				return;
			}
			const def = st.kinds.find((k) => k.id === kind)!;
			if (!note?.cm) empty(el, 'Open a note in editing view to insert a citation.');
			const form = el.createEl('form', { cls: 'jetty-form', attr: { 'data-jetty-form': '', 'aria-label': `${def.label} citation` } });
			form.createDiv({ cls: 'jetty-section-title', text: def.label });
			const grid = form.createDiv({ cls: 'jetty-form-grid' });
			// The citation as it will be, with Back and Insert beside it: kept in view at the plank's foot.
			const foot = form.createDiv({ cls: 'jetty-form-foot' });
			const preview = foot.createDiv({ cls: 'jetty-preview', attr: { 'aria-live': 'polite' } });
			const source = (): Source => ({ kind: kind!, fields: values });

			const update = () => {
				preview.empty();
				const missing = st.missing(source());
				const plan = note ? planCitation(st, note.cm ? note.cm.state.doc.toString() : note.text, note.cm ? note.cm.state.selection.main.head : note.text.length, source(), pin) : { form: 'full' as const, body: st.full(source(), pin) };
				const form = plan.form === 'ibid' ? 'Ibid (the footnote before cites the same source)' : plan.form === 'subsequent' ? `Later reference (first cited in footnote ${'n' in plan ? plan.n : ''})` : 'Full citation';
				preview.createDiv({ cls: 'jetty-preview-kind', text: form });
				const text = preview.createDiv({ cls: 'jetty-preview-text' });
				// Show the Markdown with *italics* as italics.
				for (const [i, part] of plan.body.split('*').entries()) (i % 2 ? text.createEl('em', { text: part }) : text.appendText(part));
				if (missing.length) preview.createDiv({ cls: 'jetty-preview-missing', text: `Still needed: ${missing.join(', ')}` });
			};

			const field = (id: string, label: string, opts: { placeholder?: string; options?: string[]; value: string; set: (v: string) => void }) => {
				const wrap = grid.createEl('label', { cls: 'jetty-field' });
				wrap.createSpan({ cls: 'jetty-field-label', text: label });
				let input: HTMLInputElement | HTMLSelectElement;
				if (opts.options) {
					input = wrap.createEl('select', { attr: { name: id } });
					input.createEl('option', { text: '—', attr: { value: '' } });
					for (const o of opts.options) input.createEl('option', { text: o, attr: { value: o } });
				} else {
					input = wrap.createEl('input', { attr: { type: 'text', name: id, placeholder: opts.placeholder ?? '', autocomplete: 'off', spellcheck: 'false' } });
				}
				input.value = opts.value;
				input.addEventListener('input', () => { opts.set(input.value); update(); });
				input.addEventListener('change', () => { opts.set(input.value); update(); });
				return input;
			};
			let first: HTMLElement | null = null;
			for (const f of def.fields) {
				const input = field(f.id, `${f.label}${f.required ? ' *' : ''}`, { placeholder: f.placeholder, options: f.options, value: values[f.id] ?? '', set: (v) => { values[f.id] = v; } });
				first ??= input;
			}
			field('pinpoint', `Pinpoint (${def.pinpoint})`, { value: pin, set: (v) => { pin = v; } });
			const actions = foot.createDiv({ cls: 'jetty-form-actions' });
			const backBtn = actions.createEl('button', { text: 'Back', attr: { type: 'button' } });
			const copyBtn = note?.cm ? actions.createEl('button', { text: 'Copy', attr: { type: 'button', 'aria-label': 'Copy the citation, formatted, without inserting it' } }) : null;
			const submitBtn = actions.createEl('button', { cls: 'mod-cta', text: note?.cm ? 'Insert citation' : 'Copy citation', attr: { type: 'submit' } });
			update();

			const goBack = () => {
				kind = null;
				void jetty.refreshPlank(0);
			};
			const ready = () => {
				if (!st.missing(source()).length) return true;
				const elMiss = preview.querySelector<HTMLElement>('.jetty-preview-missing');
				if (elMiss) { elMiss.removeClass('is-flash'); void elMiss.offsetWidth; elMiss.addClass('is-flash'); }
				return false;
			};
			/** Copy it as it would go in, and list the source (with the note, when it goes in one). */
			const copyAndRecord = (body: string, citing: TFile | null) => {
				copyCitation(app, body);
				void recordAuthority(app, kind!, st.full(source(), ''), citing);
			};
			const submit = () => {
				if (!ready()) return;
				const cm = note?.cm;
				if (!cm) {
					copyAndRecord(st.full(source(), pin), null);
					new Notice(`Citation copied, formatted to paste, and listed in ${AUTHORITIES_FILE.replace(/\.md$/, '')}.`);
					jetty.close();
					kind = null;
					return;
				}
				const text = cm.state.doc.toString();
				const at = cm.state.selection.main.head;
				const plan = planCitation(st, text, at, source(), pin);
				const { label, changes } = footnoteChanges(text, at, plan.body);
				copyAndRecord(plan.body, note.file);
				jetty.close();
				cm.dispatch({ changes, selection: { anchor: at + `[^${label}]`.length }, scrollIntoView: true });
				cm.focus();
				kind = null;
			};
			copyBtn?.addEventListener('click', (e) => {
				e.preventDefault();
				if (!ready()) return;
				const cm = note!.cm!;
				const plan = planCitation(st, cm.state.doc.toString(), cm.state.selection.main.head, source(), pin);
				copyAndRecord(plan.body, null);
				new Notice(`Citation copied, formatted to paste, and listed in ${AUTHORITIES_FILE.replace(/\.md$/, '')}.`);
			});

			backBtn.addEventListener('click', goBack);
			submitBtn.addEventListener('click', (e) => { e.preventDefault(); submit(); });
			form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
			form.addEventListener('keydown', (e) => {
				if (e.key === 'Escape') {
					e.preventDefault();
					e.stopPropagation();
					goBack();
					return;
				}
				if (e.key !== 'Enter' || e.isComposing) return;
				if (e.target === backBtn) return;
				e.preventDefault();
				e.stopPropagation();
				submit();
			});
			if (focusForm) { focusForm = false; window.setTimeout(() => first?.focus(), 0); }
		},
	};
	return plank;
}

/** A citation on the clipboard: formatted (italics) for a word processor, plain words for anything else. */
export function copyCitation(app: App, markdown: string): void {
	const clip = app.host.clipboard;
	if (clip.writeRich) clip.writeRich(citationHtml(markdown), citationText(markdown));
	else clip.writeText(citationText(markdown));
}

/** Add a cited source to the trove's Authorities.md (made the first time), with the note citing it. */
export async function recordAuthority(app: App, kind: SourceKind, citation: string, citing: TFile | null): Promise<void> {
	try {
		const note = citing ? app.metadataCache.fileToLinktext(citing, AUTHORITIES_FILE, true) : undefined;
		// Listed as in a bibliography: without the full stop that ends a footnote.
		citation = citation.trim().replace(/\.$/, '');
		const existing = app.vault.getFileByPath(AUTHORITIES_FILE);
		if (existing) await app.vault.process(existing, (text) => addToAuthorities(text, { kind, citation, note }));
		else await app.vault.create(AUTHORITIES_FILE, addToAuthorities('', { kind, citation, note }));
	} catch (e) {
		new Notice(`Could not add the source to ${AUTHORITIES_FILE}: ${e instanceof Error ? e.message : String(e)}`);
	}
}
