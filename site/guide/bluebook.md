# Bluebook citations

The built-in **Bluebook Citations** plugin helps you write and check footnotes that follow *The Bluebook: A Uniform System of
Citation* (21st ed). Create a **Legal (Bluebook)** trove to start with it active alongside a starter **Contract Law Assignment** and its live Word preview, or turn it on in any trove under **Settings → Plugins**. If you also use [AGLC4](./aglc4), see
[Which notes it checks](#which-notes-it-checks).

Turning it on adds the **Cite** and **Authorities** planks to the Jetty. To hide either, use the settings at the top of
**Settings → Bluebook Citations**.

::: tip Try the example
Run **Create Bluebook example paper** (`>bluebook example` in the Jetty). It adds a paper on equal protection with a Table of
Authorities, and a practice part with deliberate mistakes for you to fix.
:::

::: warning Check your citations
The plugin can be wrong or out of date. Check anything you submit against the Bluebook itself.
:::

## Two rule sets

- **Whitepages** (Rules 1–21) are for law reviews and academic writing. In footnotes, full case names are in roman type. When
  you export, book authors, journal names and constitutions are in Large and Small Caps.
- **Bluepages** (Rules B1–B21) are for court documents and memoranda. Case names, signals and *Id.* are in italics, or
  underlined if you prefer. Citations can be in the text as well as in footnotes.

**Switch between Whitepages and Bluepages** changes the rules for the note. You can also set them in a note's properties:
`bluebook-mode: bluepages`, `bluebook-emphasis: underline`.

## Writing a footnote

**Insert blank footnote** adds an empty footnote at the cursor for you to write. You can also type one yourself (`[^4]`), and it
is checked in the same way.

**Insert footnote** (⌥⌘F) opens the Cite plank in the Jetty, which writes AGLC4 citations. If AGLC4 is off, its **Write it
yourself** row adds a blank Bluebook footnote.

- **Return to footnote reference** goes back to your sentence.
- **Jump between footnote and reference** moves between the two.
- **Tidy and renumber footnotes** puts footnotes in reading order and updates *supra* and *infra* cross-references.

## Checking

Citations that do not follow the rules are **underlined** as you write. Point at one to see what is wrong, the rule it breaks,
and a **Fix** button if it can be fixed automatically.

**List Bluebook problems** lists them all. **Fix all fixable Bluebook problems** fixes every one it can.

The checks are fixed rules. They don't use AI, and nothing leaves your computer.

## Table of Authorities

**Insert table of authorities** lists every case, statute, constitutional provision and secondary source the note cites, in the
groups courts expect, with the footnotes or pages each is on. Run it again to update it after you edit the note.

## Page preview and exporting

**Show or hide Bluebook page preview**, or **Preview** in the bottom bar, shows the note as it will print. It uses US Letter
pages with one-inch margins, numbered headings (I., A., 1., a.) and footnotes at the foot of each page. Embedded notes and
pictures are included, in the preview and in exports.

To export, choose one of these from the note's menu or the Jetty:

- **Export to Word with Bluebook footnotes**: Word footnotes, the Table of Authorities, and Small Caps in Whitepages.
- **Export to HTML with Bluebook footnotes** or **Export to PDF with Bluebook footnotes**: the same footnotes and table. In a
  Bluebook note, this replaces Ragstone's usual PDF export.

**Import Word document** imports a Word document with its footnotes.

Set the paper size, font, text size and line spacing in **Settings → Bluebook Citations**. A note can have its own settings in
its properties (`bluebook-paper: a4`, `bluebook-spacing: 1.5`, `bluebook-toa: false`).

## Which notes it checks

At first, the plugin checks every note. To limit it, choose **Selected folders only** under **Active notes** in its settings,
and list the folders.

To turn it on or off for one note, use **Turn Bluebook on for this note** or **Turn Bluebook off for this note**, or set the
property `bluebook: true` or `bluebook: false`.

AGLC4 works in the same way, with the property `aglc`. If you use both plugins, set `aglc: false` in your US notes and
`bluebook: false` in your Australian ones.
