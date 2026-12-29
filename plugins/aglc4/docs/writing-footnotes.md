# Writing footnotes

The plugin uses ordinary Markdown footnotes, so your notes stay plain Markdown that any app can read. Italics are `*…*` (or `_…_`).

```markdown
The High Court rejected terra nullius.[^1] It was applied again later.[^2]

[^1]: *Mabo v Queensland [No 2]* (1992) 175 CLR 1, 42 (Brennan J) ('*Mabo*').
[^2]: Ibid 29.
```

## Inserting a footnote

Press **Super+Alt+F** (⌥⌘F on a Mac), or run **Insert footnote**, with the cursor where the footnote belongs. The
Jetty opens on its **Cite** plank, at the kinds of source: a reported case, a case by its medium neutral citation,
legislation, a journal article, a book, a government, Productivity Commission or law reform report, a web page or a
treaty. Choose one, fill in its fields and press **Enter**: the citation goes in as a footnote at the cursor, in its
AGLC4 form. The plank works out whether it should be the full citation, *Ibid* or a later reference with "(n X)" from
the footnotes already in the note, and shows you which before it goes in. The source is listed in the trove's
*Authorities*, and the citation is copied too, ready to paste into a word processor.

For any other source, or a footnote that is not a citation, choose **Write it yourself** at the end of the list. The
plugin then adds an empty footnote and takes you to it:

- the footnote number goes after any punctuation at the cursor, as AGLC4 requires (r 1.1.2): `held.[^3]`, not `held[^3].`;
- the footnote goes at the bottom of the note, in reading order, and the footnotes are renumbered;
- you write it without losing your place in the text.

Where you write it depends on **Write new footnotes in** ([settings](settings.md)):

- **A pane below the note** (the default on desktop). A strip opens under the note, about a quarter of its height, showing the same note at the new footnote, with the cursor in it. The text you were writing stays where it was in the main pane. The pane is reused for later footnotes. Both panes show the same note, so underlines work in the pane too. While it is open, moving the cursor onto a footnote number in the text shows that footnote in the pane. It closes by itself when the note closes or another note opens in its place, and **Close footnote pane** closes it at any time.
- **The note.** The cursor jumps to the new footnote at the bottom of the note. This is always used on phones.

**Insert blank footnote** does the same from the Jetty's commands, and a footnote you type yourself (`[^4]`) is just
as good: the plugin checks every footnote however it was made.

## Going back to the text

When you have finished a footnote:

- press **Enter** after its closing full stop, or
- press **Escape** anywhere in it, or
- run **Return to footnote reference**,

and the cursor goes back to just after the footnote's number in the text (from the pane, back to the main pane). With **Close the footnote pane when done** on (the default), finishing with Enter also closes the pane, and so does Escape in a footnote you have not written anything in; Escape in a footnote you have written in goes back without closing it. The next **Insert footnote** opens it again.

Turn this off with **Return after a footnote**. Escape is left alone when Vim key bindings are on. **Jump between footnote and reference** moves between the two: with the footnote pane in use, from a number in the text to its footnote in the pane, and back.

## Reading a footnote from its number

Hover a footnote number in the text to read the footnote: its text, with italics, and how many AGLC4 problems it has. **Edit footnote** in the box takes you to it (in the footnote pane, if you write footnotes there).

## Footnote numbers

Footnotes are numbered the way Markdown numbers them: in the order their references appear in the text. `(n 3)` means the third footnote in the note. In the editor, labels like `[^3]` or `[^mabo]` are just names; the plugin relabels them 1, 2, 3 … to match ([keeping footnotes in order](#keeping-footnotes-in-order)).

## Keeping footnotes in order

With **Keep footnotes at the bottom** on, when you leave a note the plugin moves every footnote definition to the bottom of the note in reading order, and (with **Renumber footnotes**) relabels them 1, 2, 3 …. **Tidy and renumber footnotes** does the same at any time.

Move a footnote number (cut and paste it, or drag it) and, with **Renumber footnotes** on, the footnotes are renumbered in reading order at once and each footnote goes with its number: move footnote 3 to the start and it becomes footnote 1, with its text first among the footnotes. Cross-references `(n X)` follow too. Until the number is pasted, nothing is renumbered.

Only the footnotes are moved and relabelled: the rest of the note is untouched. Before the plugin rewrites a note it checks that the text outside the footnotes, and the text of every footnote, would be unchanged; if not, it leaves the note as it is. A note that is not open is only tidied once its text is safely in the [version history](version-history.md).

A [bibliography](bibliography.md) at the end of the note stays after the footnotes. **Convert inline footnotes** also turns `^[inline]` footnotes into numbered ones.

## Cross-references: (n X)

A later reference to a source uses its short title (or the author's surname) and the footnote where it was first cited in full: `*Mabo* (n 1) 42`. With **Keep cross-references in sync** on, when footnotes are added, removed or reordered, each `(n X)` is updated to keep pointing at the same footnote.

The checker also tells you when a cross-reference points at a footnote that does not exist, at a later footnote, or at a footnote that does not seem to cite that source ([rules](rules.md#ibid-and-later-references)).

## Ibid

"Ibid" refers to the single source in the footnote immediately before. Write `Ibid` alone for the same pinpoint, or `Ibid 45` for a new one. The checker flags Ibid used after a footnote with several sources, as the first footnote, or after a footnote that is not a citation, and suggests Ibid where you have repeated the previous footnote's citation in full.
