# AGLC4 citations

Reedlight comes with **AGLC4 Citations**, which writes and checks footnotes to the *Australian Guide to Legal
Citation* (4th ed). It is off in a new trove: turn it on in **Settings → Plugins**.

::: tip Try it in two minutes
Run **Create AGLC4 example essay** (`>example essay` in the Jetty). It adds a five-page essay on native title, correctly
cited to AGLC4 with every kind of source, plus a part with deliberate mistakes to fix and a list of things to try.
:::

## Writing a footnote

Put the cursor at the end of a sentence and press **⌥⌘F** (Win+Alt+F on Windows, Super+Alt+F on Linux), or choose
*Footnote* in the [/ menu](./writing#the-menu). The Jetty opens on its **Cite** plank, with the keyboard on the kinds
of source: choose one, fill in its parts (Tab moves between them) and press **Enter**. The footnote goes in at your
sentence, worked out as a full citation, *Ibid* or a short title with "(n X)" from the footnotes already there; the
preview shows which before it goes in.

For any other source, or a footnote that is not a citation, choose **Write it yourself** at the end of the list: an
empty footnote opens below for you to write, and **Enter** after its closing full stop takes you back to your
sentence. A footnote you type yourself, `[^4]`, is just as good: it is checked like the rest.

Footnotes are kept in reading order at the bottom of the note and renumbered as you move text around, and `(n 3)`
cross-references keep pointing at the right footnote.

### The Cite plank

Each citation is also **copied, formatted**: paste it into Word, Pages or Google Docs and the case names and titles
are in italics; paste it into a plain field and you get the words without Markdown's asterisks. **Copy** (beside
Insert) copies it without touching the note.

Every source you cite this way is listed in **Authorities.md** at the top of the trove, made the first time you
cite: Cases, Legislation, Treaties and Secondary sources, each in alphabetical order, with the notes that cite it.
A source is listed once, however often you cite it; citing it from another note adds that note to its line. It is
an ordinary note, so add to it or rearrange it as you like: Cite only adds lines.

![The Cite plank, building a citation for a reported case](/screenshots/30-jetty-cite.png){.shot}

It covers cases, legislation, journal articles, books, treaties, government, Productivity Commission and law reform
reports, and web pages.

### Word limits without footnotes

Many word limits leave footnotes out. Turn off **Count footnotes in the word count** (Settings › AGLC4 › Footnotes)
and the word count in the status bar counts the text without its footnotes.

## Checking

As you write, citations that do not follow AGLC4 are **underlined** in red or orange. Rest the mouse on one to see what is wrong and the rule it breaks, with a **Fix** button. **Fix all
automatically fixable problems** fixes every one in the note at once (one undo puts them back).

The checks are fixed rules written from the guide itself. No AI is involved and nothing leaves your computer: the
same text always gets the same answer.

## Authorities

The Jetty's **Authorities** plank lists every case, statute and secondary source the note cites, with its citation
and how many times it appears, filtered by jurisdiction if you like. Enter jumps to the next place it is cited; →
finds every note that cites it, or cites it again. Opening the Jetty with the cursor on a case name goes straight
to it, and `@` in the Jetty searches authorities.

![The Authorities plank](/screenshots/26-jetty-authorities.png){.shot}

## Page preview and exporting

**Show or hide AGLC4 page preview** (⌥⌘P; Win+Alt+P on Windows, Super+Alt+P on Linux; or **Preview** in the bottom bar) shows the note as it will print: A4 pages, AGLC4 headings, each footnote at the foot of its
page. A note or section embedded on a line of its own is set in its place, with its footnotes, and a picture is drawn
at its size; the exports have them too. From an AGLC4 note's menu (or the Jetty's actions):

- **Export to Word with AGLC4 footnotes**: a `.docx` with real Word footnotes, AGLC4 headings and a bibliography on
  a new page, ready to hand in.
- **Export to HTML with AGLC4 footnotes** or **Export to PDF with AGLC4 footnotes**, with the same footnotes and
  bibliography. In an AGLC4 note this PDF export takes the place of Reedlight's own, so the menu has one.

Word documents can be **imported** too, footnotes and all.

## Version history

The plugin keeps earlier versions of your notes, so any earlier draft, a deleted note or an overwritten export can be
brought back. **Show version history** lists them: ↑ ↓ shows what changed in each, Enter offers *Restore*, *Restore as
a copy* and *Name*. Locked notes are never copied into the history.

## Paragraph guides

If you want them, guides above each paragraph show what it should do, sentence by sentence, for IRAC, ILAC, HIRAC or
MIRAT problem answers, critical analysis and "discuss" essays, or your own structure. They are written from
Australian law schools' writing guides.

## Only for assignments

The plugin can be kept to the notes you mark as assignments, leaving lecture notes alone, with each assignment's own
style (headings, bibliography, prompts) in its properties. Headings follow the AGLC4 hierarchy (I, A, 1, (a), (i)) by
default. The **AGLC4 assignment** template (**New note from template…**, or `/` in a note) starts an assignment with
every one of these properties, each with the values it takes beside it.

## The full guide

AGLC4 Citations has its own detailed guide: workflows from first draft to submission, every rule it checks, headings,
the bibliography, settings and troubleshooting. It is in the
[plugin's documentation](https://github.com/blursedperf/Reedlight/tree/master/plugins/aglc4/docs).
