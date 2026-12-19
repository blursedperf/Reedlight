# The Jetty

The Jetty is the way out to everything in Reedlight: one tray of search, commands and planks that comes down from the top
of the window, as wide as a line of your note (or docks as a collapsible, resizable left or right sidebar). Press
**⌘J**, do what you came for, press **Esc**, and you are back in your note with the cursor where you left it.

Everything in it is named to be understood at a glance: a command is just its name ("New note", "Zoom PDF in"), and
when a row has more to say, hovering it shows a tooltip.

![The Jetty open over an essay](/screenshots/23-jetty-search.png){.shot}

## Opening and closing

| Keys | |
|---|---|
| **⌘J** (Ctrl+P on Windows, Super+J on Linux) | Open the Jetty, or close it |
| **⇧⌘J** (Ctrl+Shift+P on Windows, Super+Shift+J on Linux) | Switch between **peek** (over the note, gone when you are done) and **pinned** (docked above the note) |
| **⌥⌘↓ / ⌥⌘↑** | Make it taller or shorter (or drag its lower edge) |
| **Esc** | Back one step: actions, then results, then clear the search, then close |

Where it opens depends on where you are: it opens on the plank you used last (and in the Legal layout, with the cursor on a citation or footnote, it can open on Authorities or Cite). Its mode, height, width and last plank are remembered.

Pinned, **Esc** gives the keyboard back to your note but leaves the Jetty in view, so a plank (the outline, say)
can stay beside your writing. **⌘J** takes the keyboard again.

Pinnable sidebars and position: click the layout chooser in the Jetty bar (or **Settings → Appearance → Jetty**)
to move the Jetty between the **top tray**, **left sidebar**, or **right sidebar** (drag the sidebar edge to resize,
and drag plank tabs to reorder them). Folded away, the sidebar leaves a narrow strip at the window's edge with a
button for each plank: click one to open the sidebar at that plank. From the keyboard, ↑ from a tab (from **New tab** in
looseleaf tabs), or ← past the first tab or spine beside it (→ for a right sidebar), goes to the strip; ↑ and ↓ move along it, Enter opens a plank, and → (←) goes back to your notes. When the Jetty is at the top, drag any plank tab to the left or right edge of
the window to pin that plank as its own collapsible sidebar beside your notes.

At the top, the Jetty comes down 70% of the window's height and as wide as a line of a note, centred over your work.
For more room, choose **Window width** in the same layout chooser (or **Settings → Appearance → Jetty → Width**, or
the command "Jetty readable or window width") and it spans the window edge to edge.

You can change the Jetty key under **Settings → Hotkeys**, and press **⇧⌘/** anywhere to pop up a tooltip of the
shortcuts available for whatever is currently focused or under your cursor.

## Searching

Type and results appear at once, grouped: notes by name (ranked by what you use and where you are), the text inside
notes (with the matching line), headings in every note, commands and settings (plus cited authorities when writing with citations). Each group shows its
best few, with **Show all**.

- `"project plan"`: these words, together and in this order.
- `meeting -archive`: leave out notes containing a word (or `-"some words"`).
- No note with that name? **Create note “…”** makes one, and → chooses the folder it goes in.

| Keys | |
|---|---|
| **↑ ↓** | Move through results (↑ at the top goes back to the search box) |
| **Enter** | Open here |
| **⌘Enter** / **⌥Enter** | Open to the right / below |
| **Shift+Enter** | Insert a link to it at your cursor |
| **→** or **⌘.** | Its actions |
| **Tab / Shift+Tab** | Between the search box, the results or plank, and the plank tabs |

### Prefixes

| Type | |
|---|---|
| `>` | Commands, each with its key: `>split`, `>export` |
| `+` | A new note: `+Weekly notes`, Enter (→ to choose where it goes) |
| `#` | Folders and tags |
| `/` | Headings in the note you are in |
| `~` | [Outlines](./outlines): your words with the points around them (with Whole-Tree Search) |
| `@` | Cited authorities (optional) |
| `?` | The cheat sheet: every shortcut, as you have set them; Enter runs one |

## Actions

Press **→** on any result or row (or right-click it) for what can be done with it. For a note: open it to the right
or below, see the notes linking to it and the mentions not yet linked (→ on one turns it into a link), pin, rename,
move, copy, archive, lock or delete it, and whatever plugins add, such as *Export to Word*. An authority offers its
next place, every note citing it, and citing it again; a task offers checking it off and new due dates.

**←** or **Esc** comes back.

## Planks

The tabs under the search box are planks. New troves start with **Generic** planks (**Trove**, **Daily**, **Tasks**, **Properties** and **Layout**); **Trove** comes first in every layout. Any other built-in or plugin plank can be shown with **Arrange planks**. **⌘1** to **⌘9** jump to one; with nothing typed, **←** and **→** step
through them. Inside a plank, **↑ ↓** move and **Enter** acts, as with results.

| Plank | What it holds |
|---|---|
| **Trove** | Pinned notes, recent ones (folded), then the whole trove as a tree of files and folders; its name opens the trove menu. See [Troves](./troves#the-trove-plank). |
| **Layout** | Ready-made and saved pane layouts. See [Panes](./panes). |
| **Outline** | The note's headings. Enter jumps to one; **⌥↑ ↓** moves a section, **⌥← →** changes its level. (Hidden by default in Generic; show it anytime.) |
| **Tasks** | Every checkbox task in the trove, by when it is due (Tasks plugin, on in new troves). See [Tasks](./tasks). |
| **Flashcards** | The focus timer and your flashcard decks (optional Pomodoro Flashcards plugin). See [Study](./study). |
| **Properties** | Every property your notes use, by kind; open one for its values, a value for its notes (Database plugin, on in new troves). See [Databases](./database#the-properties-plank). |
| **Authorities** | Optional legal plank: cases, legislation and secondary sources cited in the note. See [AGLC4](./aglc4). |
| **Cite** | Optional legal plank, and where **Insert footnote** (⌥⌘F) goes: build an AGLC4 citation from a form, insert it as a footnote and copy it formatted; each source is listed in *Authorities.md*. |

### Your own planks

Planks can be hidden, put in another order, and made from scratch. Run **Arrange planks** (also in the
Trove plank) to show or hide each one and move it earlier or later. **New plank…** makes a plank of your
own from any mix of:

- **Commands**: the ones you use most, each with its key;
- **A file tree**: a folder and everything in it;
- **A note list**: notes in a folder, with a tag, recent, pinned, or matching a search;
- **A built-in section**: what another plank shows, such as the Outline.

Everything is chosen from lists, so it all works from the keyboard. With a mouse you can drag tabs, planks and
elements into a new order instead.

## Drag and drop

Drag a file or folder in a file tree onto a folder, or onto the files listed under an open folder, to move it there
(links to it are updated); the folder and its list light up to show where it will go. Drag a note, PDF or
recording from the Jetty into a note to link or embed it.
