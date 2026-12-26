# Getting started

This page takes you from a fresh install to writing, finding and linking notes without touching the mouse. It takes
about ten minutes.

::: tip Keys on this site
**⌘** is the Command key on a Mac. On Windows and Linux, read **⌘** as **Ctrl**, except in **⌘J**, the Jetty's
key, which is **Ctrl+P** on Windows and **Super+J** (the Windows key) on Linux. Every shortcut can be changed in Settings → Hotkeys, and the Jetty always shows the current ones:
type `?` in it.
:::

## 1. Choose a trove

A **trove** is the folder your notes live in: plain Markdown (`.md`) files you can open in any other app, back up
or sync however you like. The first time Reedlight opens, it asks for one:

- **Open a folder as a trove**: use a folder of Markdown notes you already have (brand-new folders start with Generic planks).
- **Create a new trove**: make an empty folder, starting with the planks you choose, and a *Welcome* note on how to use Reedlight, open and ready to read:
  - **Generic** *(default)*: Trove, Daily, Tasks, Properties and Layout, with the Tasks, Daily Planner and Database
    plugins on; any other plank can be shown or built later.
  - **Legal**: Trove, Authorities, Outline, Cite and Layout, an optional preset for law notes and legal citations.
- **Try the example trove**: a term of study notes with a working example of every part of Reedlight (a recording, a reading, tasks, flashcards, databases, and a law section with AGLC4 citations), copied into *Reedlight example* in your Documents. Its *Start here* note is a tour.

You can have as many troves as you like, one per subject or one for everything. **⇧⌘O** opens another, on a
computer in a window of its own; the trove's name at the bottom left opens the trove menu, which can too.

::: warning Storing your trove in iCloud Drive?
Set your trove folder to **Keep Downloaded** on **every device** — right-click the folder in Finder on macOS, or
long-press it in the Files app on iPhone and iPad, and choose **Keep Downloaded**. This stops iCloud from offloading
your notes and settings to the cloud so everything stays fast, indexed, and available offline. See
[iCloud Drive syncing](./troves#your-notes-on-your-mac-and-iphone-icloud-drive).
:::

## 2. Open the Jetty

Press **⌘J**. The **Jetty** comes down from the top of the window, as wide as a line of your note, with the cursor
in its search box. Press **Esc** and it goes, leaving your cursor where it was. Almost everything in Reedlight is in here.

![The Jetty open over a note, searching for Mabo](/screenshots/23-jetty-search.png){.shot}

Type a few letters and results appear, grouped into notes, headings, text matches and commands:

| Keys | What they do |
|---|---|
| **↑ ↓** | Move through the results |
| **Enter** | Open it here |
| **⌘Enter** / **⌥Enter** | Open it to the right / below |
| **Shift+Enter** | Insert a link to it at your cursor |
| **→** | More actions for it: open beside, insert a link, lock, and what plugins add |
| **Esc** | Back one step, then close |

Words in `"quotes"` must appear as written, and `-word` leaves out notes containing it:
`meeting -archive`, `"project plan"`.

### Prefixes

Start with one of these to search for one kind of thing:

| Type | To |
|---|---|
| `>` | Run a command: `>split`, `>export` |
| `+` | Make a note: `+Weekly notes`, then Enter |
| `#` | Find folders and tags |
| `/` | Jump to a heading in this note |
| `~` | Search inside your outlines, with the points around each match (with the Whole-Tree Search plugin) |
| `?` | See every shortcut |

### Planks

Under the search box are the **planks**: by default **Trove**, **Daily**, **Tasks**, **Properties** and **Layout** —
plus any other built-in planks (such as Outline or Cite), custom planks you build, or plugin planks (Study) you turn
on. **⌘1** to **⌘9** jump to one, or press **←** and **→** with nothing typed. **↑ ↓** and
**Enter** work in a plank as they do in the results.

**⇧⌘J** pins the Jetty open above your note, for when you want a plank in view while you write.

## 3. Write

Notes are Markdown, shown as you write it: headings, lists, bold and links take shape as you type, and the marks
show again when the cursor is on them.

Type **`/`** at the start of a line for blocks: headings, lists, tables, tasks, links, footnotes, today's date, or your
own templates (plus a built-in calculator like `/15% of 80`).

- **Link** to another note with `[[` and its name (or Shift+Enter in the Jetty).
- **Footnote** with `/footnote`, or enable the optional AGLC4 / Bluebook plugin for legal citation checking.
- **Tag** with `#tag`, and add properties (tags, due date, category …) at the top of the note.

![An essay in live preview, with its properties at the top and the printed pages beside it](/screenshots/01-main-light.png){.shot}

## 4. Arrange your screen

Notes tile into panes from the keyboard: **⌘\\** splits to the right, **⇧⌘\\** splits down, **⌥⌘ arrows** move
between panes, and **⇧⌘Enter** zooms one pane to fill the window. The **Layout** plank has ready-made layouts
(Single, Brief + Source, Revision, Exam) and saves your own.

## 5. Make it look right

The **gear** at the bottom left, beside the trove's name, opens Settings. Under **Appearance**: eighteen colour
palettes in light and dark, an accent colour, fonts, the **density** (Compact, Comfortable or Spacious), Jetty
position (top tray or left/right sidebar), its width (readable or the whole window) and the icon set.

![Settings, Appearance](/screenshots/10-settings-appearance.png){.shot}

## Next

- [The Jetty](./jetty) in depth: actions, every plank, and making planks of your own.
- Optional built-in plugins (turn on in Settings → Plugins): [tasks](./tasks), [flashcards](./study),
  [searching outlines](./outlines), and [AGLC4 citations](./aglc4).
- [Keyboard shortcuts](./shortcuts), all on one page.
- Questions or ideas: [open an issue on GitHub](https://github.com/blursedperf/Reedlight/issues).
