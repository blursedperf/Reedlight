# The Jetty

The Jetty is a panel for search, commands and planks. Press **⌘J** to open it and **Esc** to close it. When it closes, your
cursor is where you left it.

It opens at the top of the window. You can also dock it at the left or right side.

Point at a row to see a tooltip with more about it.

![The Jetty open over an essay](/screenshots/23-jetty-search.png){.shot}

## Opening and closing

| Keys | |
|---|---|
| **⌘J** (Ctrl+P on Windows, Super+J on Linux) | Open or close the Jetty |
| **⌘1** (Alt+1 on Windows) | Go straight to the search box (and return to the first plank, Trove, from any other plank) |
| **⇧⌘J** (Ctrl+Shift+P on Windows, Super+Shift+J on Linux) | Switch between **peek** (over the note, closes when you are done) and **pinned** (stays open above the note) |
| **⌥⌘↓ / ⌥⌘↑** | Make it taller or shorter (or drag its lower edge) |
| **Esc** | Go back one step: from actions to results, then clear the search, then close |

The Jetty opens on the plank you used last. When AGLC4 or Bluebook citations are active, if the cursor is on a citation or footnote, it can open on
Authorities or Cite instead. It remembers its height, width and whether it was pinned.

When the Jetty is pinned, **Esc** moves you back to your note and leaves the Jetty open. Press **⌘J** to go to it again.

You can change the Jetty's key in **Settings → Hotkeys**. Press **⇧⌘/** anywhere to see the shortcuts for what you are using.

### Position and width

To move the Jetty, click the layout button in it, or go to **Settings → Appearance → Jetty**. Choose the **top**, the
**left sidebar** or the **right sidebar**.

- **At the top**, it is as wide as a line of a note. Choose **Window width** in the same menu to make it as wide as the
  window. To put one plank in its own sidebar, drag the plank's tab to the left or right edge of the window.
- **In a sidebar**, drag its edge to resize it, and drag plank tabs to reorder them. When the sidebar is folded away, a
  narrow strip stays at the edge of the window with a button for each plank. Click a button to open that plank.

The plank tabs run down the Jetty's left side, like the planks of a jetty. To put them along the top, choose **Plank tabs
along the top** in the same menu, or turn off **Vertical plank tabs** in Settings → Appearance → Jetty. From the empty
search box, **↓** goes to the first plank. **↑** and **↓** move between them, **→** goes into the plank, and **⌥↑** and **⌥↓** move a plank. In a sidebar they show icons alone.

**Tab** goes from the search box to the plank, its tab, then the Jetty's buttons, and round again.

The **cog** at the left of the search box opens Settings. From the empty search box, press **←** twice to reach it. **Esc** there brings you back to the Jetty.

Once you have [set up encryption](./locking), a **padlock** beside the cog locks Ragstone, as **⌘L** does, so that encrypted notes need your passphrase. Click it again to unlock.

To reach the folded strip from the keyboard, press **←** past the
first tab or spine next to it (**→** for a right sidebar). In the strip, **↑** and **↓** move between buttons, **Enter** opens
a plank, and **→** (**←** for a right sidebar) goes back to your notes.

## Searching

Results appear as you type, in groups: notes by name, text inside notes, headings, commands and settings. If you use
citations, authorities are included. Each group shows its best few results. Choose **Show all** to see the rest.

- `"project plan"` finds these words together, in this order.
- `meeting -archive` leaves out notes containing *archive*. For a phrase, use `-"some words"`.
- A setting shows what it is set to, and you can change it there (see [Changing settings](#changing-settings)).
- If no note has that name, **Create note “…”** makes one. Press **→** on it to choose its folder.

| Keys | |
|---|---|
| **↑ ↓** | Move through results (**↑** at the top goes back to the search box) |
| **Enter** | Open here |
| **⌘Enter** / **⌥Enter** | Open to the right / below |
| **Shift+Enter** | Insert a link to it at your cursor |
| **→** or **⌘.** | Show its actions |
| **Tab / Shift+Tab** | Move between the search box, the results or plank, and the plank tabs |

### Prefixes

| Type | |
|---|---|
| `>` | Commands, with their keys: `>split`, `>export` |
| `+` | A new note: `+Weekly notes`, Enter (→ to choose its folder) |
| `#` | Folders and tags |
| `/` | Headings in the note you are in |
| `~` | [Outlines](./outlines) (needs Whole-Tree Search) |
| `@` | Cited authorities (needs a citation plugin) |
| `,` | Settings: `,palette`. On its own, all of them |
| `?` | Every shortcut, as you have set them. Enter runs one |

### Changing settings

Type a setting's name, such as `live preview`. To search settings alone, start with a comma: `,preview`. Its row shows what it is set to. The Jetty stays open while you change it.

- **On or off**: press **Enter** to switch it.
- **A choice**: press **Enter** to see the choices, then **Enter** on the one you want. **Esc** goes back without changing it.
- **A number**: go to its row with **↓**, then press **←** or **→** to lower or raise it.
- **Anything else**, and everything on the Security page: **Enter** opens it in Settings. **Esc** there brings you back.

To open the setting's page instead, choose **Open in Settings** from its actions. If you would rather Enter always opened
Settings, turn off **Settings → Appearance → Jetty → Change settings from search**.

## Actions

The highlighted row shows **→ actions** when there is more you can do with it. Press **→**, click **→ actions** or
right-click the row to see the list. Press **←** or **Esc** to go back to
the row. Renaming, moving, deleting, exporting and other changes also bring you back to it, with the Jetty
still open. So does opening a note to the right, below or in a new tab, so you can open several. **Enter** opens the note and
closes the Jetty.

- **A note**: open it to the right or below, pin, rename, move, copy, archive, encrypt or delete it. You can also see the notes
  that link to it, and places that mention it without a link. Press **→** on a mention to turn it into a link. Plugins add
  their own actions, such as *Export to Word*.
- **An authority**: go to the next place it is cited, list every note that cites it, or cite it again.
- **A task**: tick it off or change its due date.

## Planks

The tabs down the left are planks. New **Generic** troves show **Trove**, **Daily**, **Tasks**, **Flashcards**, **Properties**,
**Outline** and **Layout**. Use **Arrange planks** to show others.

Press **⌘2** to **⌘9** (**Alt+2** to **Alt+9** on Windows) anywhere in the app to open the Jetty at that plank: the number is its place in the
row. **⌘1** returns to the first plank (Trove) and places the cursor in the search box, and **↓** from there enters Trove. The keyboard is then on the plank's tab, so the arrows go on from there. With the Jetty open, you can also press **↓** when the search box is empty (**←** and **→** when the plank tabs are along the top). Inside a plank, **↑ ↓** move
and **Enter** opens or runs the row.

| Plank | What it shows |
|---|---|
| **Trove** | Pinned notes, recent notes, and all your files and folders. See [Troves](./troves#the-trove-plank). |
| **Layout** | Ready-made and saved pane layouts. See [Panes](./panes). |
| **Outline** | The note's headings. Enter goes to one; **⌥↑ ↓** moves a section; **⌥← →** changes its level. To show or hide it, use Settings → Appearance → Jetty → **Outline plank**. |
| **Tasks** | Every task in the trove, by due date (Tasks plugin, on in new troves). See [Tasks](./tasks). |
| **Flashcards** | The focus timer and your flashcard decks (Pomodoro Flashcards plugin, on in new troves). See [Study](./study). |
| **Properties** | Every property your notes use, with its values and the notes that have them (Database plugin, on in new troves). See [Databases](./database#the-properties-plank). |
| **Authorities** | The cases, legislation and secondary sources cited in the note. See [AGLC4](./aglc4). |
| **Cite** | A form for building an AGLC4 citation and inserting it as a footnote. **Insert footnote** (⌥⌘F) opens it. Each source you cite is listed in *Authorities.md*. |

### Your own planks

Run **Arrange planks** (also in the Trove plank) to show, hide or reorder planks. With a mouse, you can drag them.

Choose **New plank…** to make your own. A plank can hold any mix of:

- **Commands**: the ones you use most, with their keys;
- **A file tree**: a folder and everything in it;
- **A note list**: notes in a folder, with a tag, recent, pinned, or matching a search;
- **A built-in section**: what another plank shows, such as the Outline.

## Drag and drop

Drag a file or folder onto another folder to move it. You can also drop it on the list of files under an open folder. The
folder is highlighted to show where the file will go, and links to it are updated.

Drag a note, PDF or recording from the Jetty into a note to link or embed it.
