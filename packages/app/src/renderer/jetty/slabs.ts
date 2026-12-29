/**
 * The core Jetty slabs, Mod+1 to Mod+6, and the "@" search over the open note's authorities.
 */
import { type App, findAuthorities, nextOccurrence } from '@ragstone/api';
import type { Jetty } from './jetty';
import { AuthorityStore } from './authority-store';
import { registerMentionAction } from './actions';
import { authoritiesSlab } from './slabs/authorities';
import { citeSlab } from './slabs/cite';
import { currentNote, jumpTo } from './slabs/common';
import { troveSlab } from './slabs/trove';
import { layoutSlab } from './slabs/layout';
import { outlineSlab } from './slabs/outline';

export function registerCoreSlabs(app: App, jetty: Jetty): () => void {
	const store = new AuthorityStore(app);
	const cite = citeSlab(app, jetty);
	const removers = [
		registerMentionAction(app, jetty),
		app.jetty.addSlab(authoritiesSlab(app, jetty, store, (s) => cite.prefill(s))),
		app.jetty.addSlab(outlineSlab(app, jetty)),
		app.jetty.addSlab(cite),
		app.jetty.addSlab(troveSlab(app, jetty)),
		app.jetty.addSlab(layoutSlab(app, jetty)),
		// The way to add a footnote: the Cite slab, at its kinds of source, for the note being written.
		(() => {
			app.commands.addCommand({
				id: 'app:insert-footnote', name: 'Insert footnote', icon: 'superscript', section: 'Notes',
				aliases: ['Cite', 'Citation', 'Footnote', 'AGLC4'],
				// Super+Alt+F (⌥⌘F on macOS).
				hotkeys: [{ modifiers: ['Meta', 'Alt'], key: 'f' }],
				run: () => cite.start(),
			});
			return () => app.commands.removeCommand('app:insert-footnote');
		})(),
		app.jetty.addSearchProvider({
			id: 'core:authorities', title: 'Authorities in this note', prefixes: ['@', ''], source: 'core',
			search: async ({ text, prefix }) => {
				if (!prefix && text.length < 3) return [];
				const note = await currentNote(app, jetty);
				if (!note || app.isLocked(note.file)) return [];
				const words = text.toLowerCase().split(/\s+/).filter(Boolean);
				return findAuthorities(note.text, await store.load())
					.filter((a) => words.every((w) => `${a.name} ${a.citations.join(' ')} ${a.author ?? ''}`.toLowerCase().includes(w)))
					.map((a, i) => ({
						id: a.key, type: 'Authorities', title: a.name, icon: a.kind === 'case' ? 'gavel' : a.kind === 'legislation' ? 'scroll-text' : 'book-open',
						detail: [a.kind === 'case' ? 'Case' : a.kind === 'legislation' ? 'Legislation' : 'Secondary', ...a.citations, `${a.occurrences.length}×`, a.confirmed ? '' : 'unconfirmed'].filter(Boolean).join(' · '),
						score: 100 - i,
						open: () => { const cm = note.cm; const o = cm && nextOccurrence(a, cm.state.selection.main.head); if (cm && o) jumpTo(cm, o.from, o.to); },
						insert: () => (a.kind === 'secondary' ? a.name : `*${a.aliases[0] ?? a.name}*`),
					}));
			},
		}),
	];
	return () => { for (const r of removers) r(); };
}
