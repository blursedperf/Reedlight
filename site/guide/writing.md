# Writing notes

A note is a Markdown file. Ragstone formats it as you write, which is called **live preview**. The Markdown marks appear
again on the line the cursor is on, so you can edit them.

![An essay in live preview, with its properties and the printed pages beside it](/screenshots/01-main-light.png){.shot}

## New notes

Press **⌘N**, then enter a name and choose a folder. You can also type `+` and a name in the Jetty (`+Weekly notes`, then
Enter).

A note's file name is its title, shown above its text. If the first heading is the same as the title (`# Weekly notes`),
Ragstone hides the heading so that it is not shown twice. The heading stays in the file.

## Finding words in a note

The search field beside **Back** and **Forward** finds words in the note you are in. Press **⌘F** (Ctrl+F on Windows and
Linux) to go to it. It marks every match and shows how many there are. It works while you edit and in reading view, and leaves
out the note's properties. In a narrow pane it is a magnifying glass until you use it.

- **Enter** goes to the next match, and **⇧Enter** to the one before.
- **Esc** clears the search and goes back to the note, at the match.
- **⌘F** again opens **find and replace** while you are editing.

To search all your notes, use [the Jetty](./jetty#searching).

## The / menu

Type **`/`** at the start of a line or after a space. Type a few letters to find what you want, then press Enter.

| Item | What it inserts |
|---|---|
| Heading 1–3, lists, task, quote | Changes the line to that, and keeps its text |
| Table | A table, with its first heading selected |
| Callout | A coloured box with a heading (see below) |
| Code block, divider | On lines of their own |
| Link, embed | `[[` or `![[`, with suggestions for the name |
| Footnote | A Markdown footnote, or an AGLC4 footnote if the [AGLC4](./aglc4) plugin is on |
| Highlight, comment, today's date | At the cursor |
| Your templates | Any note in your templates folder, and built-in ones such as Case brief and IRAC |

It is also a **calculator**. `/12*3.5+4` offers `46`, or the full working, `12 × 3.5 + 4 = 46`. You can use brackets,
powers, percentages (`/15% of 80`), `sqrt`, `round`, `log` and more.

## Callouts

A callout is a coloured box with a heading. Start a quote with a kind in brackets:

```markdown
> [!tip] Water early
> The ground holds it better before the sun is up.
```

The kinds are **note**, **tip**, **question**, **warning**, **danger**, **example** and **quote**. If you leave out the
title, the kind is used as the heading. Obsidian uses the same format. Type **/callout** to insert one.

## Links

- **To add a link**, type `[[` and a note's name, then Enter. Add `#` to link to one of its headings.
- **To open a link**, click it. The note opens in a new tab, or in the tab already showing it. To open links in the same tab
  instead, turn off **Open links in a new tab** in Settings › Files and links.
- **If you rename or move a file**, the links to it are updated.
- **To see which notes link to a note**, press **→** on it in the Jetty. This also lists places that mention its name
  without a link.

### Previewing a link

Hold **⌘** (Super on Linux, Ctrl on Windows) and point at a link — or at a note's name inside a [database](./database) — to see a **hover preview** of the note. To see it without
holding a key, go to Settings › Editor and set **Hover preview** to *When the mouse rests on a link*. **Hover preview
delay** sets how long it waits.

You can edit the note in the preview: click its text or the pencil. It saves as you type, and stays open until you press
Esc or click elsewhere. Drag its header to move it. The other button opens the note in a pane.

## Properties

Properties are details about a note, such as its subject, due date or tags. They are shown in a table at the top of the
note.

- **To add a property**, press **⌘;** or choose **+ Add property**. Ragstone suggests names and values you have used in other
  notes. If the name is new, choose its kind with **← →** and press **Enter**.
- **To change its kind** (text, list, number, checkbox or date), click the icon before its name. This changes it in every
  note. The kinds are stored in `.ragstone/types.json`.
- **To see the values used in other notes**, click the ▾ in its field.
- **To see the properties as text**, choose **Edit as YAML**.
- **To see the rest of a long table**, choose **Show more** under it. **Show fewer** folds them away again.
- **To fold the whole table**, click its **Properties** heading.

A note with five properties or more opens with the first three. The first three are the ones written first in the note.
Once you fold or show a note's properties, that note opens the same way next time. You can change this in **Settings →
Editor**:

- **Fold properties** is how many properties a note needs before they fold. Choose **Never** to always show them all.
- **When folded, show** is how many stay in view, or only the heading. Ragstone never hides just one property, because the
  **Show more** row would take its place.
- **Remember folded properties** is whether each note opens as you left it.

### Using the keyboard

| Keys | |
|---|---|
| **↑** on the note's first line | Go to **+ Add property** |
| **↑ ↓** | Move between properties. Above the first is the Properties heading, then the note's title. Below the last is **Show more**, in a long table, then **+ Add property** |
| **← →** | Move between a name and its value. **←** from a name goes to its kind |
| **Enter** | Edit, and **Enter** again to save. On a checkbox, tick it. On the Properties heading, fold the table. On the kind, open its menu |
| **Esc** | Cancel the edit, or go back to the text |
| **↑ ↓** while editing | Change a number, or move through the suggestions |
| **Delete** or **Backspace** | Remove the property (when you are not editing it) |
| **⌘Z** (Ctrl+Z) | Undo |

After you add a property, **Enter** in its value goes to **+ Add property**, so you can add another.

## Footnotes

Write `[^1]` where the footnote number goes, and `[^1]: The note.` on a line of its own, usually at the end of the note.
Ragstone shows the reference as a raised number. Move the cursor to it to edit it.

Footnotes are numbered in the order they appear in the text, whatever labels you use.

## Pictures, embeds and attachments

To add a picture, paste it or drop it into a note. It is saved in your attachments folder.

| Write | To show |
|---|---|
| `![[picture.png\|300]]` | A picture, 300 pixels wide |
| `![[Another note]]` | Another note |
| `![[Another note#Heading]]` | One section of a note |
| `![[Smith v Jones.pdf]]` | The pages of a PDF |
| `![[Week 3.mp4]]` | A player for a recording |

An embedded note includes its footnotes, and is updated when that note changes. Every embed — notes, PDFs, recordings and databases — shares the same **</>** button when you point at it to edit the Markdown line or YAML block directly.

## Tables

Type `/table` (or `/table 4x5`) to insert a Markdown table. **Tab** and **⇧Tab** move between cells, and **Tab** in the last cell adds a row. Hover near the top or left edge of a table (or focus a cell on a touch screen) to reveal row and column handles for dragging, reordering, or adding rows and columns. Wide tables scroll sideways cleanly.

See [PDFs and lecture recordings](./sources) for more.

## Templates

::: v-pre
Every note in your **Templates** folder is a template. Choose the folder in Settings → Editor. Templates are listed in the
/ menu.

- **Insert template…** adds one to the note you are in.
- **New note from template…** starts a note from one.
- **Save as template…** makes a template from a note or a selection.

Ragstone fills in `{{title}}`, `{{date}}` (or `{{date:D MMMM YYYY}}`), `{{time}}` and `{{cursor}}`. Plugins can add
templates too: AGLC4 Citations adds **AGLC4 assignment**.
:::

## Spelling

Misspelt words are underlined. Right-click one for suggestions, **Add to dictionary** or **Ignore**. From the keyboard, put
the cursor in the word and press **⇧F10** or the menu key.

Choose Australian, British or US English in Settings → Editor → Spelling. Australian is the default. **Legal terms** is on
by default, so words such as *estoppel*, *ibid* and *cf* are not marked. Names, links and code are not checked, and nor are
footnotes unless you turn that on. The dictionaries are part of the app, so checking works offline.

## Reading view and exporting

Click the book icon at the top of a note to switch to **reading view**, which shows it without any Markdown marks.

To share a note, choose one of these from its menu or its actions in the Jetty:

- **Export to PDF** saves the note as A4 pages, in the same folder.
- **Export as Markdown or HTML…** saves a copy in *Exports/*. You can leave out comments, properties or names you list. If the note
  has pictures, PDFs or other attachments, the export is a folder with copies of them, and the links work in other apps. Turn off any
  you do not want to include. Names are not blacked out inside attachments.
- **Citation exports** are available in notes that use the [AGLC4](./aglc4) or [Bluebook](./bluebook) plugin. They export to
  Word, HTML or PDF with footnotes and a bibliography. In those notes, the plugin's PDF export replaces the usual one.

## Vim

To use Vim's modes, motions and operators, turn on **Vim key bindings** in Settings → Editor. `:w`, `:q` and `:wq` work too.
The status bar shows the mode.
