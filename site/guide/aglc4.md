# AGLC4 citations

The built-in **AGLC4 Citations** plugin helps you write and check footnotes that follow the *Australian Guide to Legal
Citation* (4th ed). Create a **Legal (AGLC4)** trove to start with it active alongside a starter **Contract Law Assignment** and its live Word preview, or turn it on in any trove under **Settings → Plugins**.

Turning it on adds the **Cite** and **Authorities** planks to the Jetty. To hide either, use the settings at the top of
**Settings → AGLC4 Citations**.

::: tip Try the example
Run **Create AGLC4 example essay** (`>example essay` in the Jetty). It adds a five-page essay with every kind of source. One
part has deliberate mistakes for you to fix, and there is a list of things to try.
:::

::: warning Check your citations
The plugin can be wrong or out of date. Check anything you submit against the guide itself.
:::

## Writing a footnote

1. Put the cursor at the end of a sentence.
2. Press **⌥⌘F** (Win+Alt+F on Windows, Super+Alt+F on Linux), or choose *Footnote* in the [/ menu](./writing#the-menu). The
   Jetty opens on its **Cite** plank.
3. Choose the kind of source and fill in its parts. **Tab** moves between them.
4. Check the preview, then press **Enter**.

Ragstone uses the footnotes already in the note to work out whether to write a full citation, *Ibid*, or a short title with
"(n X)".

For any other footnote, choose **Write it yourself** at the end of the list. An empty footnote opens for you to write. Press
**Enter** after its closing full stop to go back to your sentence. You can also type a footnote yourself (`[^4]`), and it is
checked in the same way.

Footnotes are renumbered when you move text, and `(n 3)` cross-references are updated.

### The Cite plank

Cite covers cases, legislation, journal articles, books, treaties, web pages, and reports by governments, the Productivity
Commission and law reform bodies.

![The Cite plank, building a citation for a reported case](/screenshots/30-jetty-cite.png){.shot}

Each citation is also **copied** when you insert it, so you can paste it into Word, Pages or Google Docs with its italics.
**Copy**, beside Insert, copies it without changing the note.

Every source you cite this way is listed in a note called **Authorities.md** at the top of the trove. It has sections for
cases, legislation, treaties and secondary sources, in alphabetical order, with the notes that cite each one. You can edit
this note. Cite only adds to it.

### Word limits without footnotes

If your word limit leaves out footnotes, turn off **Count footnotes in the word count** in Settings › AGLC4 › Footnotes.

## Checking

Citations that do not follow AGLC4 are **underlined** in red or orange. Point at one to see what is wrong, the rule it breaks,
and a **Fix** button if it can be fixed automatically.

**Fix all automatically fixable problems** fixes every one it can in the note. Undo once to reverse them all.

The checks are fixed rules based on the guide. They don't use AI, and nothing leaves your computer.

## Authorities

The **Authorities** plank in the Jetty lists every case, statute and secondary source the note cites, and how many times each
appears. You can filter it by jurisdiction.

- **Enter** goes to the next place the source is cited.
- **→** offers every note that cites it, or cites it again.
- `@` in the Jetty searches authorities.

If the cursor is on a case name when you open the Jetty, it opens at that case.

![The Authorities plank](/screenshots/26-jetty-authorities.png){.shot}

## Page preview and exporting

**Show or hide AGLC4 page preview** shows the note as it will print, on A4 pages with footnotes at the foot of each page.
Press ⌥⌘P (Win+Alt+P on Windows, Super+Alt+P on Linux), or click **Preview** in the bottom bar. Embedded notes and pictures
are included, in the preview and in exports.

To export, choose one of these from the note's menu or its actions in the Jetty:

- **Export to Word with AGLC4 footnotes**: a `.docx` with Word footnotes, AGLC4 headings, and a bibliography on a new page.
- **Export to HTML with AGLC4 footnotes** or **Export to PDF with AGLC4 footnotes**: the same footnotes and bibliography. In an
  AGLC4 note, this replaces Ragstone's usual PDF export.

You can also **import** a Word document with its footnotes.

## Version history

The plugin keeps earlier versions of your notes, so you can get back an old draft, a deleted note or an overwritten export.

Run **Show version history** to list them. **↑ ↓** shows what changed in each. **Enter** offers *Restore*, *Restore as a copy*
and *Name*. Encrypted notes are not kept in the history.

## Paragraph guides

Paragraph guides are optional. They appear above each paragraph and suggest what each sentence should do. There are guides for
IRAC, ILAC, HIRAC and MIRAT answers, critical analysis and "discuss" essays, based on writing guides from Australian law
schools. You can also write your own.

## Only for assignments

You can set the plugin to work only in notes you mark as assignments, so that it leaves your lecture notes alone. Each
assignment can have its own headings, bibliography and prompts, set in its properties. Headings follow the AGLC4 levels (I,
A, 1, (a), (i)) by default.

To start an assignment, use the **AGLC4 assignment** template (**New note from template…**, or `/` in a note). It includes all
of these properties, with the values each can have.

## The full guide

The [plugin's documentation](https://github.com/blursedperf/ragstone/tree/master/plugins/aglc4/docs) covers every rule it
checks, headings, the bibliography, settings and troubleshooting.
