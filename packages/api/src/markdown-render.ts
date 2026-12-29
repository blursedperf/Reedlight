import MarkdownIt from 'markdown-it';
import type { StateInline, Token } from 'markdown-it';
type MarkdownItInstance = ReturnType<typeof MarkdownIt>;
import footnote from 'markdown-it-footnote';
import { setextMinPlugin } from './setext';
import type { App } from './app';
import { Component } from './component';
import { TFile } from './files';
import { PROPERTY_TYPES, formatPropertyDate, parseFrontMatter, parseMetadata, propertyType, splitFrontMatter } from './metadata';
import { isImage } from './attachments';
import { createPlayer, isMedia, timeFromSubpath } from './media';
import { codeBlockProcessor, embedCreator } from './code-blocks';
import { setIcon } from './icons';
import { parseCallout } from './callouts';
import { createTaskBox, taskState } from './task-states';

export interface MarkdownPostProcessorContext {
	sourcePath: string;
	frontmatter: Record<string, unknown> | undefined;
	docId: string;
	addChild(child: Component): void;
	/**
	 * Say that the processor is about to rewrite its own code block to `next` (a database saving a change to its
	 * view): the editor keeps what is drawn, with its focus, scroll and state, rather than drawing it afresh. Only
	 * in live preview; elsewhere it is not there.
	 */
	keepDrawn?(next: string): void;
}

export type MarkdownPostProcessor = (el: HTMLElement, ctx: MarkdownPostProcessorContext) => Promise<unknown> | void;

const postProcessors: MarkdownPostProcessor[] = [];

export function registerPostProcessor(p: MarkdownPostProcessor): () => void {
	postProcessors.push(p);
	return () => {
		const i = postProcessors.indexOf(p);
		if (i !== -1) postProcessors.splice(i, 1);
	};
}

/** [[target|alias]] and ![[embed]] as inline tokens. */
function wikilinks(md: MarkdownItInstance) {
	md.inline.ruler.before('link', 'wikilink', (state: StateInline, silent: boolean) => {
		const src = state.src;
		let pos = state.pos;
		const embed = src.charCodeAt(pos) === 0x21; /* ! */
		if (embed) pos++;
		if (src.charCodeAt(pos) !== 0x5b || src.charCodeAt(pos + 1) !== 0x5b) return false;
		const end = src.indexOf(']]', pos + 2);
		if (end === -1) return false;
		const inner = src.slice(pos + 2, end);
		if (!inner || inner.includes('\n') || inner.includes('[')) return false;
		if (!silent) {
			const bar = inner.indexOf('|');
			const target = (bar === -1 ? inner : inner.slice(0, bar)).trim();
			const alias = bar === -1 ? null : inner.slice(bar + 1);
			const token = state.push('wikilink', '', 0);
			token.meta = { target, alias, embed };
		}
		state.pos = end + 2;
		return true;
	});
	md.renderer.rules.wikilink = (tokens: Token[], idx: number) => {
		const { target, alias, embed } = tokens[idx]!.meta as { target: string; alias: string | null; embed: boolean };
		const esc = md.utils.escapeHtml;
		const text = alias ?? target.replace(/#\^?/, ' › ');
		const aliasAttr = alias !== null ? ` data-alias="${esc(alias)}"` : '';
		return `<a class="internal-link${embed ? ' is-embed' : ''}" data-href="${esc(target)}"${aliasAttr} href="${esc(target)}">${esc(text)}</a>`;
	};
}

/** Callouts ("> [!tip] Title"): the quote in its kind's colour, its first line a heading. */
export function callouts(md: MarkdownItInstance) {
	md.core.ruler.after('block', 'callouts', (state) => {
		const out: Token[] = [];
		state.tokens.forEach((token, i) => {
			const quote = state.tokens[i - 2];
			const found = token.type === 'inline' && state.tokens[i - 1]?.type === 'paragraph_open' && quote?.type === 'blockquote_open' ? parseCallout(token.content.split('\n', 1)[0]!) : null;
			if (!found) { out.push(token); return; }
			quote!.attrJoin('class', `callout mod-${found.kind}`);
			const [first = '', ...rest] = token.content.slice(found.length).split('\n');
			// "[!tip]" alone on its line takes the line break with it, so what follows is the text and not a title.
			const bare = /^\[![\w-]+\][-+]?[ \t]*(?:\n|$)/.test(token.content);
			const title = bare ? '' : first;
			const body = bare ? token.content.split('\n').slice(1).join('\n') : rest.join('\n');
			state.tokens[i - 1]!.attrJoin('class', 'callout-title');
			token.content = title.trim() || found.name;
			out.push(token);
			if (!body.trim()) return;
			const close = new state.Token('paragraph_close', 'p', -1);
			const open = new state.Token('paragraph_open', 'p', 1);
			const text = new state.Token('inline', '', 0);
			close.block = open.block = text.block = true;
			text.content = body;
			text.map = token.map;
			text.level = token.level;
			text.children = [];
			out.push(close, open, text);
		});
		state.tokens = out;
	});
}

let parser: MarkdownItInstance | null = null;

function getParser(): MarkdownItInstance {
	if (!parser) {
		parser = new MarkdownIt({ html: false, linkify: false, typographer: false, breaks: false });
		parser.use(footnote);
		// A footnote's number is just its number, raised, as in the editor: "1", not "[1]" (nor "[1:1]" when used again).
		parser.renderer.rules.footnote_caption = (tokens, idx) => String((tokens[idx]!.meta as { id: number }).id + 1);
		parser.use(setextMinPlugin);
		parser.use(wikilinks);
		parser.use(callouts);
		parser.enable(['table', 'strikethrough']);
		// Allow explicit <br> line breaks (e.g. inside Markdown table cells) without enabling arbitrary HTML.
		parser.inline.ruler.before('text', 'br_tag', (state: StateInline, silent: boolean) => {
			if (state.src.charCodeAt(state.pos) !== 0x3c /* < */) return false;
			const m = /^<br\s*\/?>/i.exec(state.src.slice(state.pos));
			if (!m) return false;
			if (!silent) state.push('hardbreak', 'br', 0);
			state.pos += m[0].length;
			return true;
		});
		// Omit markdown-it's default trailing "\n" after <br>, which causes double line breaks inside white-space: pre-wrap cells.
		parser.renderer.rules.hardbreak = () => '<br>';
		// Highlight ==text==.
		parser.inline.ruler.before('emphasis', 'mark', (state: StateInline, silent: boolean) => {
			const src = state.src;
			if (src.charCodeAt(state.pos) !== 0x3d || src.charCodeAt(state.pos + 1) !== 0x3d) return false;
			const end = src.indexOf('==', state.pos + 2);
			if (end === -1 || end === state.pos + 2) return false;
			if (!silent) {
				state.push('mark_open', 'mark', 1);
				const t = state.push('text', '', 0);
				t.content = src.slice(state.pos + 2, end);
				state.push('mark_close', 'mark', -1);
			}
			state.pos = end + 2;
			return true;
		});
	}
	return parser;
}

const ALLOWED_TAGS = new Set([
	'a', 'p', 'br', 'hr', 'em', 'strong', 'del', 's', 'mark', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'sup', 'sub',
	'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'section', 'span', 'div', 'input', 'img',
]);
const ALLOWED_ATTRS = new Set(['href', 'class', 'id', 'data-href', 'data-alias', 'title', 'start', 'colspan', 'rowspan', 'align', 'type', 'checked', 'disabled', 'aria-label', 'alt', 'src']);

/** Draw a line of inline Markdown (a table cell: **bold**, *italics*, `code`, [[links]]) into `el`, safely. */
export function renderInlineInto(el: HTMLElement, markdown: string): void {
	const html = getParser().renderInline(markdown);
	const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
	sanitizeInto(doc.body, el);
}

/** Copy only safe elements and attributes from parsed HTML into `target`. */
function sanitizeInto(source: Node, target: Node) {
	for (const child of Array.from(source.childNodes)) {
		if (child.nodeType === Node.TEXT_NODE) {
			target.appendChild(document.createTextNode(child.textContent ?? ''));
			continue;
		}
		if (!(child instanceof Element)) continue;
		const tag = child.tagName.toLowerCase();
		if (!ALLOWED_TAGS.has(tag)) {
			sanitizeInto(child, target);
			continue;
		}
		const el = document.createElement(tag);
		for (const attr of Array.from(child.attributes)) {
			const name = attr.name.toLowerCase();
			if (!ALLOWED_ATTRS.has(name)) continue;
			const value = attr.value;
			if ((name === 'href' || name === 'src') && /^\s*(?:javascript|vbscript|data):/i.test(value)) continue;
			if (name === 'src' && /^\s*[a-z][a-z0-9+.-]*:/i.test(value) && !value.startsWith('ragstone:')) continue;
			el.setAttribute(name, value);
		}
		sanitizeInto(child, el);
		target.appendChild(el);
	}
}

/** Turn task list items "[ ] x", "[/] x" and the rest into a box with their state's mark (read-only here). */
function taskLists(el: HTMLElement) {
	for (const li of Array.from(el.querySelectorAll('li'))) {
		const first = li.firstChild?.nodeType === Node.TEXT_NODE ? li.firstChild : li.firstElementChild?.tagName === 'P' ? li.firstElementChild.firstChild : null;
		if (!first || first.nodeType !== Node.TEXT_NODE) continue;
		const m = /^\[([^\]\n])\](?:\s|$)/.exec(first.textContent ?? '');
		if (!m) continue;
		const ch = m[1]!;
		const state = taskState(ch);
		first.textContent = (first.textContent ?? '').slice(m[0].length);
		const box = createTaskBox(ch, 'task-list-item-checkbox');
		box.setAttribute('aria-disabled', 'true');
		first.parentNode?.insertBefore(box, first);
		li.classList.add('task-list-item');
		li.dataset.task = ch;
		if (state.closed) li.classList.add('is-checked');
		if (state.cancelled) li.classList.add('is-cancelled');
	}
}

export class MarkdownRenderer {
	/** Render `markdown` into `el` (sanitised), then run post-processors. */
	static async render(app: App, markdown: string, el: HTMLElement, sourcePath: string, component: Component, depth = 0): Promise<void> {
		const { yaml, body } = splitFrontMatter(markdown);
		const frontmatter = yaml !== null ? parseFrontMatter(markdown) : undefined;
		if (frontmatter && Object.keys(frontmatter).length) {
			const entries = Object.entries(frontmatter);
			const props = el.createDiv({ cls: 'metadata-container' });
			const head = props.createDiv({ cls: 'metadata-header' });
			const toggle = head.createEl('button', {
				cls: 'metadata-toggle',
				attr: { type: 'button', 'aria-expanded': 'true', 'aria-label': 'Hide properties' },
			});
			const chevron = toggle.createSpan({ cls: 'metadata-toggle-icon' });
			setIcon(chevron, 'chevron-down');
			toggle.createSpan({ cls: 'metadata-toggle-title', text: 'Properties' });
			toggle.createSpan({ cls: 'metadata-toggle-count', text: String(entries.length) });
			const rows = props.createDiv({ cls: 'metadata-properties' });
			let collapsed = false;
			toggle.addEventListener('click', () => {
				collapsed = !collapsed;
				props.toggleClass('is-collapsed', collapsed);
				toggle.setAttribute('aria-expanded', String(!collapsed));
				toggle.setAttribute('aria-label', collapsed ? 'Show properties' : 'Hide properties');
				chevron.empty();
				setIcon(chevron, collapsed ? 'chevron-right' : 'chevron-down');
			});
			for (const [k, v] of entries) {
				const row = rows.createDiv({ cls: 'metadata-property' });
				// As in the editor: the kind's icon, then the name.
				const kind = PROPERTY_TYPES.find((t) => t.type === propertyType(v))!;
				const keyCell = row.createDiv({ cls: 'metadata-property-key', attr: { title: k } });
				setIcon(keyCell.createSpan({ cls: 'metadata-property-type', attr: { 'aria-label': kind.name } }), kind.icon);
				keyCell.createSpan({ cls: 'metadata-property-name', text: k });
				const val = row.createDiv({ cls: 'metadata-property-value' });
				if (Array.isArray(v)) {
					const chips = val.createDiv({ cls: 'metadata-chips' });
					for (const item of v) chips.createSpan({ cls: 'metadata-chip', text: String(item ?? '') });
				} else if (typeof v === 'boolean') {
					// A checkbox, as in the editor (not the word "true"); read-only here.
					val.addClass('mod-checkbox');
					// Not disabled (that greys it): it ignores clicks and the keyboard instead.
					const box = val.createEl('input', { type: 'checkbox', attr: { tabindex: '-1', 'aria-readonly': 'true', 'aria-label': k } });
					box.checked = v;
					box.addEventListener('click', (e) => e.preventDefault());
				} else if (propertyType(v) === 'date') {
					val.addClass('mod-date');
					val.setText(formatPropertyDate(v));
				} else {
					val.setText(typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? ''));
				}
			}
		}
		// %% comments %% are not shown when reading.
		const html = getParser().render(body.replace(/%%[\s\S]*?(?:%%|$)/g, ''));
		const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
		const wrap = el.createDiv({ cls: 'markdown-rendered-body' });
		sanitizeInto(doc.body, wrap);
		taskLists(wrap);
		for (const a of Array.from(wrap.querySelectorAll<HTMLAnchorElement>('a.internal-link'))) {
			const target = a.dataset.href ?? '';
			const dest = app.metadataCache.getFirstLinkpathDest(target.replace(/[#^].*$/, ''), sourcePath);
			if (!dest) a.addClass('is-unresolved');
			if (a.hasClass('is-embed') && dest instanceof TFile) await renderEmbed(app, a, dest, target, sourcePath, component, depth);
		}
		// ![alt](relative/path.png): pictures from the trove, by the app's own route; nothing else.
		for (const img of Array.from(wrap.querySelectorAll<HTMLImageElement>('img'))) {
			const src = img.getAttribute('src') ?? '';
			if (src.startsWith('ragstone:')) continue;
			let rel = src;
			try { rel = decodeURIComponent(src); } catch { /* as written */ }
			const bare = isMedia(rel) ? rel.replace(/#.*$/, '') : rel;
			const f = app.vault.getFileByPath(resolveFrom(sourcePath, bare)) ?? app.metadataCache.getFirstLinkpathDest(bare, sourcePath);
			if (f && isImage(f.name)) img.src = app.vault.getResourcePath(f);
			else if (f && isMedia(f.name)) {
				const { el, dispose } = createPlayer(app, f, { start: timeFromSubpath(/#.*$/.exec(rel)?.[0] ?? '') });
				component.register(dispose);
				img.replaceWith(el);
			} else img.replaceWith(document.createTextNode(img.alt || src));
		}
		for (const a of Array.from(wrap.querySelectorAll<HTMLAnchorElement>('a:not(.internal-link)'))) {
			const href = a.getAttribute('href') ?? '';
			if (href.startsWith('#')) continue;
			if (/^[a-z][a-z0-9+.-]*:/i.test(href)) a.addClass('external-link');
			else { a.addClass('internal-link'); a.dataset.href = decodeURIComponent(href); }
		}
		const ctx: MarkdownPostProcessorContext = { sourcePath, frontmatter, docId: String(Math.random()), addChild: (c) => component.addChild(c) };
		// Code blocks a plugin draws: the block's text to the plugin, its element in the block's place.
		for (const code of Array.from(wrap.querySelectorAll<HTMLElement>('pre > code[class*="language-"]'))) {
			const lang = /language-(\S+)/.exec(code.className)?.[1] ?? '';
			const p = codeBlockProcessor(lang);
			if (!p) continue;
			const div = document.createElement('div');
			div.className = `block-language-${lang.toLowerCase()}`;
			code.parentElement!.replaceWith(div);
			try { await p(code.textContent?.replace(/\n$/, '') ?? '', div, ctx); } catch (e) { console.error('Code block processor failed', e); }
		}
		for (const p of postProcessors) {
			try { await p(wrap, ctx); } catch (e) { console.error('Markdown post-processor failed', e); }
		}
	}

	/** Render to a fresh element (for previews and popovers). */
	static async renderMarkdown(markdown: string, el: HTMLElement, sourcePath: string, component: Component & { app?: App }): Promise<void> {
		const app = (component as { app?: App }).app ?? (globalThis as { app?: App }).app!;
		await MarkdownRenderer.render(app, markdown, el, sourcePath, component);
	}
}

/** A path relative to the note at `source`, as a trove path. */
function resolveFrom(source: string, target: string): string {
	if (target.startsWith('/')) return target.slice(1);
	const parts = source.includes('/') ? source.slice(0, source.lastIndexOf('/')).split('/') : [];
	for (const seg of target.split('/')) {
		if (seg === '..') parts.pop();
		else if (seg !== '.' && seg !== '') parts.push(seg);
	}
	return parts.join('/');
}

/** The part of a note under "#Heading", up to the next heading of the same or a higher level. */
export function sectionOf(markdown: string, heading: string): string | null {
	const want = heading.trim().toLowerCase();
	const hs = parseMetadata(markdown).headings ?? [];
	const i = hs.findIndex((h) => h.heading.trim().toLowerCase() === want);
	if (i === -1) return null;
	const h = hs[i]!;
	const next = hs.slice(i + 1).find((x) => x.level <= h.level);
	return markdown.slice(h.position.start.offset, next ? next.position.start.offset : markdown.length);
}

/**
 * A note (or a section or block of one) embedded in the editor: drawn as reading view draws it, below the embed's
 * line, and drawn again when that note changes. A link in it opens its note. Returns what to dispose.
 */
export function noteEmbed(app: App, dest: TFile, target: string, sourcePath: string): { el: HTMLElement; dispose(): void } {
	const el = document.createElement('div');
	el.className = 'cm-note-embed markdown-rendered';
	let component: Component | null = null;
	const draw = async () => {
		component?.unload();
		const c = new Component();
		c.load();
		component = c;
		const slot = el.createEl('a', { cls: 'internal-link is-embed' });
		el.replaceChildren(slot);
		await renderEmbed(app, slot, dest, target, sourcePath, c, 1);
	};
	void draw();
	let timer = 0;
	const ref = app.vault.on('modify', (f) => {
		if (f !== dest) return;
		window.clearTimeout(timer);
		timer = window.setTimeout(() => { void draw(); }, 300);
	});
	el.addEventListener('click', (e) => {
		const a = (e.target as HTMLElement).closest<HTMLElement>('a.internal-link');
		if (!a || !a.dataset.href) return;
		e.preventDefault();
		void app.workspace.openLinkText(a.dataset.href, dest.path, e.ctrlKey || e.metaKey ? 'tab' : false);
	});
	return { el, dispose: () => { window.clearTimeout(timer); app.vault.offref(ref); component?.unload(); component = null; } };
}

/** Replace an ![[embed]] link with the picture, the note (or section), or a card for other files. */
async function renderEmbed(app: App, a: HTMLAnchorElement, dest: TFile, target: string, sourcePath: string, component: Component, depth: number): Promise<void> {
	const alias = a.dataset.alias ?? '';
	if (isImage(dest.name)) {
		const img = document.createElement('img');
		img.src = app.vault.getResourcePath(dest);
		const size = /^(\d+)(?:x(\d+))?$/.exec(alias.trim());
		img.alt = size ? dest.name : alias || dest.name;
		if (size) img.style.width = `${size[1]}px`;
		img.className = 'image-embed';
		a.replaceWith(img);
		return;
	}
	if (isMedia(dest.name)) {
		const size = /^(\d+)(?:x\d+)?$/.exec(alias.trim());
		const { el, dispose } = createPlayer(app, dest, { start: timeFromSubpath(target.slice(target.search(/[#^]|$/))), width: size ? Number(size[1]) : null });
		component.register(dispose);
		a.replaceWith(el);
		return;
	}
	// A file type a plugin draws (a database).
	const create = embedCreator(dest.extension);
	if (create) {
		const size = /^(\d+)(?:x\d+)?$/.exec(alias.trim());
		const hash = target.search(/[#^]/);
		const { el, dispose } = create({ file: dest, subpath: hash === -1 ? '' : target.slice(hash), sourcePath, width: size ? Number(size[1]) : null });
		component.register(dispose);
		a.replaceWith(el);
		return;
	}
	const box = document.createElement('div');
	box.className = 'markdown-embed';
	const title = box.createDiv({ cls: 'markdown-embed-title' });
	const link = title.createEl('a', { cls: 'internal-link', text: target.replace(/#\^?/, ' › '), attr: { 'data-href': target, href: target } });
	void link;
	a.replaceWith(box);
	if (dest.extension !== 'md') {
		box.addClass('mod-file');
		box.createDiv({ cls: 'markdown-embed-file', text: `${dest.extension.toUpperCase()} · ${(dest.stat.size / 1024).toFixed(0)} KB` });
		return;
	}
	const hash = target.indexOf('#');
	if (depth >= 3 || (dest.path === sourcePath && (hash === -1 || depth > 0))) {
		box.createDiv({ cls: 'markdown-embed-content u-muted', text: depth >= 3 ? 'Embedded too deeply to show here.' : 'A note cannot embed itself.' });
		return;
	}
	// A locked note shows as locked, never its text (not even its headings).
	if (app.isLocked(dest)) {
		box.addClass('is-locked');
		box.createDiv({ cls: 'markdown-embed-content u-muted', text: `${dest.basename} is locked.` });
		return;
	}
	const whole = await app.vault.cachedRead(dest);
	let text = whole;
	if (hash !== -1 && target[hash + 1] === '^') {
		const blockId = target.slice(hash + 2).trim();
		const block = blockOf(text, blockId);
		if (block === null) { box.createDiv({ cls: 'markdown-embed-content u-muted', text: `No block "^${blockId}" in ${dest.basename}.` }); return; }
		text = block;
	} else if (hash !== -1) {
		const section = sectionOf(text, target.slice(hash + 1));
		if (section === null) { box.createDiv({ cls: 'markdown-embed-content u-muted', text: `No heading "${target.slice(hash + 1)}" in ${dest.basename}.` }); return; }
		text = section;
	}
	text = withFootnotes(text, whole);
	const content = box.createDiv({ cls: 'markdown-embed-content' });
	await MarkdownRenderer.render(app, text, content, dest.path, component, depth + 1);
}

/**
 * A part of a note (a section or a block) with the definitions of the footnotes it refers to, taken from the whole
 * note, so its footnotes show as notes rather than as "[^1]".
 */
export function withFootnotes(part: string, whole: string): string {
	if (part === whole) return part;
	const ids = new Set<string>();
	for (const m of part.matchAll(/\[\^([^\]\s]+)\](?!:)/g)) ids.add(m[1]!);
	if (ids.size === 0) return part;
	const lines = whole.split('\n');
	const defs: string[] = [];
	for (const id of ids) {
		if (part.split('\n').some((l) => l.startsWith(`[^${id}]:`))) continue;
		const i = lines.findIndex((l) => l.startsWith(`[^${id}]:`));
		if (i === -1) continue;
		let end = i + 1;
		while (end < lines.length && (/^(?: {2,}|\t)\S/.test(lines[end]!) || (lines[end]!.trim() === '' && /^(?: {2,}|\t)\S/.test(lines[end + 1] ?? '')))) end++;
		defs.push(lines.slice(i, end).join('\n'));
	}
	return defs.length ? `${part.trimEnd()}\n\n${defs.join('\n')}\n` : part;
}

/** Extract the paragraph or list item tagged with `^id` at the end of a line. */
export function blockOf(markdown: string, id: string): string | null {
	if (!id) return null;
	const lines = markdown.split('\n');
	const re = new RegExp(`(?:^|\\s)\\^${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
	const idx = lines.findIndex((l) => re.test(l));
	if (idx === -1) return null;
	let start = idx;
	while (start > 0 && lines[start - 1]!.trim() !== '' && !/^#{1,6}\s/.test(lines[start - 1]!)) start--;
	let end = idx;
	while (end + 1 < lines.length && lines[end + 1]!.trim() !== '' && !/^#{1,6}\s/.test(lines[end + 1]!)) end++;
	return lines.slice(start, end + 1).join('\n').replace(re, '').trim();
}
