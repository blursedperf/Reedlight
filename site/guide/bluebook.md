# Bluebook citations

Reedlight comes with **Bluebook Citations**, which writes and checks footnotes to *The Bluebook: A Uniform System of
Citation* (21st ed). It is off in a new trove: turn it on in **Settings → Plugins**. If you also use
[AGLC4](./aglc4), keep each to its own notes (see [Which notes it checks](#which-notes-it-checks)).

::: tip Try it in two minutes
Run **Create example Bluebook paper** (`>bluebook example` in the Jetty). It adds a paper on equal protection cited
to the Bluebook, with a Table of Authorities, and a practice part with mistakes made on purpose to fix.
:::

## Two rule sets

- **Whitepages** (Rules 1–21): law review and academic writing. Full case names in roman type in footnotes, and
  Large and Small Caps for book authors, journal names and constitutions when you export.
- **Bluepages** (Rules B1–B21): court documents and memoranda. Case names, signals and *Id.* in italics (or
  underlined, if you prefer), and citations written in the text as well as in footnotes.

**Switch Whitepages / Bluepages mode** changes the rule set for the note, and the checking changes with it. A
note's properties can choose its own: `bluebook-mode: bluepages`, `bluebook-emphasis: underline`.

## Writing a footnote

**Insert Bluebook footnote** adds a footnote and opens it below. As you type a citation, the plugin **suggests the
next element** (the reporter, the pinpoint, the court and year) as a faint hint; **Suggest next Bluebook citation
element** asks for it outright. **Insert Bluebook citation template…** starts a citation from a pattern for each
kind of source: cases, statutes, constitutions, rules, books, articles, and more.

**Return from footnote to text** goes back to your sentence, and **Jump between footnote reference and definition**
moves between the two. **Tidy and renumber footnotes (Bluebook)** puts them back in reading order and keeps *supra*
and *infra* cross-references pointing at the right footnote.

## Checking

Citations that do not follow the rules are **underlined** as you write. Rest the mouse on one to see what is wrong
and the rule it breaks, with a **Fix** button where there is one. **List Bluebook citation problems** lists them all,
and **Fix all fixable Bluebook problems** fixes every one it can at once.

The checks are fixed rules. No AI is involved and nothing leaves your computer: the same text always gets the same
answer.

## Table of Authorities

**Insert or update Table of Authorities** lists every case, statute, constitutional provision and secondary
source the note cites, grouped as a court expects, with the footnotes or pages each appears on. Run it again after
editing and it is brought up to date.

## Page preview and exporting

**Open Bluebook page preview** shows the note as it will print: US
Letter pages with one-inch margins, numbered headings (I., A., 1., a.) and each footnote at the foot of its page.
From the note's menu or the Jetty:

- **Export to Word (.docx) with Bluebook formatting**: real Word footnotes, the Table of Authorities, and Small Caps
  in Whitepages.
- **Export to HTML** or **PDF**, with the same footnotes and table.

**Import Word (.docx) file as Bluebook note** brings a Word document in, footnotes and all. Paper size, font, text
size and line spacing are in **Settings → Bluebook Citations**, and a note's properties can set its own
(`bluebook-paper: a4`, `bluebook-spacing: 1.5`, `bluebook-toa: false`).

## Which notes it checks

At first, every note. To keep the plugin to your US work, choose **Selected folders only** under **Active notes** in
its settings and list the folders. A note can always choose for itself with the property `bluebook: true` or
`bluebook: false`. **Enable Bluebook checking for this note** and **Disable Bluebook checking for this note** set it
for you.

AGLC4 works the same way, with the property `aglc`: give a US note `aglc: false`, and an Australian one
`bluebook: false`, and each plugin leaves the other's notes alone.
