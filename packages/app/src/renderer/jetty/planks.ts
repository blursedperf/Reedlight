/**
 * The core Jetty planks, Mod+1 to Mod+6, and the "@" search over the open note's authorities.
 */
import { type App, findAuthorities, nextOccurrence } from '@reedlight/api';
import type { Jetty } from './jetty';
import { AuthorityStore } from './authority-store';
import { registerMentionAction } from './actions';
import { authoritiesPlank } from './planks/authorities';
import { citePlank } from './planks/cite';
import { currentNote, jumpTo } from './planks/common';
import { trovePlank } from './planks/trove';
import { layoutPlank } from './planks/layout';
import { outlinePlank } from './planks/outline';

export function registerCorePlanks(app: App, jetty: Jetty): () => void {
	const store = new AuthorityStore(app);
	const cite = citePlank(app, jetty);
	const removers = [
		registerMentionAction(app, jetty),
		app.jetty.addPlank(authoritiesPlank(app, jetty, store, (s) => cite.prefill(s))),
		app.jetty.addPlank(outlinePlank(app, jetty)),
		app.jetty.addPlank(cite),
		app.jetty.addPlank(trovePlank(app, jetty)),
		app.jetty.addPlank(layoutPlank(app, jetty)),
		// The way to add a footnote: the Cite plank, at its kinds of source, for the note being written.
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
