# Writing notes

A note is a Markdown file. Ragstone shows it as you write it (**live preview**): headings, bold, lists, tables and
links take shape as you type, and their marks come back on the line the cursor is on, so you always see what you
are editing.

![An essay in live preview, with its properties and the printed pages beside it](/screenshots/01-main-light.png){.shot}

## New notes

**⌘N** asks for the name and the folder it belongs in, in one dialog, so there are no "Untitled" notes.
In the Jetty, `+` and a name does the same (`+Weekly notes`, then Enter). A note's file name is its title, shown above
its text; a first heading that only repeats it (`# Weekly notes`) is hidden under it, while staying in the file.

## The / menu

Type **`/`** at the start of a line or after a space, a few letters to narrow it, and Enter:

| Item | Inserts |
|---|---|
| Heading 1–3, lists, task, quote | Turns the line into that, keeping its text |
| Table | A table, with its first heading selected to type over |
| Callout | A coloured box with a heading (see below) |
| Code block, divider | On lines of their own |
| Link, embed | `[[` or `![[` with name completion |
| Footnote | A Markdown footnote (or an AGLC4 footnote when the optional [AGLC4](./aglc4) plugin is enabled) |
| Highlight, comment, today's date | At the cursor |
| Your templates | Any note in your templates folder (plus built-in scaffolds such as Case brief and IRAC) |

It is also a **calculator**: `/12*3.5+4` offers `46` (and the working, `12 × 3.5 + 4 = 46`). It knows brackets,
powers, percentages (`/15% of 80`), `sqrt`, `round`, `log` and more, and works it out itself: nothing you type is
run as code.

## Callouts

A quote that starts with a kind in brackets is drawn as a coloured box, headed by its title, or by its kind if it has none:

```markdown
> [!tip] Water early
> The ground holds it better before the sun is up.
```

The kinds are **note**, **tip**, **question**, **warning**, **danger**, **example** and **quote**, written as Obsidian
writes them, so a note looks the same in both. **/callout** starts one.

## Links

- Type `[[` and a note's name; add `#` for one of its headings. Enter finishes the link.
- Click a link to open its note in a new tab, or in the tab already showing it. To have it replace the note you are in,
  turn off **Open links in a new tab** in Settings › Files and links.
- Renaming or moving any file updates every link to it.
- Hold **⌘** (Super on Linux, Ctrl on Windows) with the mouse on a link for a **hover preview** of the note. To have
  it show when the mouse just rests on a link, choose *When the mouse rests on a link* for **Hover preview** in
  Settings › Editor, and set how long it waits with **Hover preview delay**. Click in its text, or
  its pencil, to **edit the note right there**: it saves as you type, stays open until you press Esc or click
  elsewhere, and moves when you drag its header. Its other button opens the note in a pane.
- In the Jetty, → on a note lists the notes linking to it, and mentions of its name that are not links yet.

## Properties

Properties (subject, due date, tags, a flashcard deck …) sit at the top of a note. In live preview each is a row with
a field to suit its value: chips for a list, a checkbox, a date picker, a number or text. The icon before a name shows
its kind; click it to choose another (text, list, number, checkbox or date). The choice holds for that name in every
note and is kept in `.ragstone/types.json`, the way Obsidian keeps it. Names you have used in other notes are suggested as you
type, and a value's field lists the values that property has elsewhere (or open the list with its ▾). **⌘;** adds one,
a name no note uses yet then asks its kind (**← →** and **Enter**, with a guess from the name chosen first);
so does **+ Add property**, under the title of a note that has none yet and under the table of one that has some. From
the keyboard, **↑** on the note's first line reaches that button; **Enter** presses it, **↓** or **Esc** returns to the
text. Move through the properties with **↑ ↓** (above the first is the Properties heading, where **Enter** folds
them, and then the title; below the last is **+ Add property**) and **← →** between a name and its value. **Enter** edits the one you're on and **Enter** again
saves it, leaving you free to move on (**Esc** puts it back as it was); on a checkbox, **Enter** ticks it. While you
edit, **↑ ↓** step a number or go through the suggestions. After you add a property, **Enter** in its value goes on to
**+ Add property**, so **Enter** again adds another. **Delete** or **Backspace** on a property (while moving, not
editing) removes it; **⌘Z** (Ctrl+Z) brings it back.
**←** from a name reaches the icon of its kind: **Enter** opens the menu, where **↑ ↓** and **Enter** choose another
kind, or remove the property.
**Edit as YAML** shows them as written. A note opens with the cursor below its properties, or under its first heading
when one comes straight after them.

## Footnotes

Write `[^1]` where the note goes and `[^1]: The note.` on a line of its own, usually at the end. While you write, a
reference shows as its number, raised, as it will print, and the note's own line starts "1." in place of `[^1]:`;
each shows as written when the cursor reaches it, so it can be edited. Numbers follow the order the references come
in, whatever their labels.

## Pictures, embeds and attachments

Paste a screenshot or drop a file into a note: it is saved in the attachments folder and embedded. `![[picture.png|300]]`
sets a width. `![[Another note]]` or `![[Another note#Heading]]` shows that note, or one section of it, inside this one,
while you write as well as in Reading view, with the footnotes it refers to; it follows that note as it changes, and a
link in it opens its note. Hover the embed and click **</>** to edit the line it is written on.
`![[Smith v Jones.pdf]]` shows a PDF's pages, and `![[Week 3.mp4]]` a player. Recordings and PDFs have
[a page of their own](./sources).

## Templates

::: v-pre
Every note in your **Templates** folder (Settings → Editor) is a template, offered in the / menu and by **Insert
template…**. **New note from template…** starts a note from one, and **Save as template…** turns a note or a selection
into one. `{{title}}`, `{{date}}` (or `{{date:D MMMM YYYY}}`), `{{time}}` and `{{cursor}}` are filled in.
Plugins add their own templates to the same lists: AGLC4 Citations adds **AGLC4 assignment**.
:::

## Spelling

Misspelt words are underlined as you write; right-click for suggestions, **Add to dictionary** or **Ignore**, or put
the cursor in the word and press **⇧F10** (or the menu key). English
(Australia) by default, or British or US English (Settings → Editor → Spelling). **Legal terms** is on by default, so
*estoppel*, *justiciable*, Latin phrases and AGLC abbreviations (*ibid*, *cf*, *sch*) are not marked. Names, links,
code and (unless you turn it on) footnotes are not checked. The dictionaries are part of the app: nothing is looked up
online.

## Reading view and exporting

The book icon at the top of a note switches to **reading view**. To share or hand in a note:

- **Export to PDF**: the note on A4 pages as it reads, saved beside it. In the note's menu and the Jetty's actions.
- **Optional citation exports**: in a note the [AGLC4](./aglc4) or [Bluebook](./bluebook) plugin is on for, export to Word (with real footnotes), HTML or PDF with footnotes and a bibliography; there the plugin's PDF export takes the place of Ragstone's own.
- **Export as Markdown or HTML…** (in the note's menu) saves a copy into *Exports/*, with comments, properties or names you list removed.

## Vim

Settings → Editor → **Vim key bindings** turns on Vim's modes, motions and operators, with `:w`, `:q` and `:wq`.
The status bar shows the mode.
