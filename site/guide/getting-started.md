# Getting started

This page shows you how to write, find and link notes. It takes about ten minutes.

::: tip Keys on this site
**⌘** is the Command key on a Mac. On Windows and Linux, use **Ctrl** instead. The one exception is **⌘J**, which opens the
Jetty: it is **Ctrl+P** on Windows and **Super+J** (the Windows key) on Linux.

You can change any shortcut in Settings → Hotkeys. To see the current ones, open the Jetty and type `?`.
:::

## 1. Choose a trove

A **trove** is the folder your notes are kept in. The notes are Markdown (`.md`) files, which other apps can open too. The
first time you open Ragstone, it asks you to choose one:

- **Open a folder as a trove**: use a folder of Markdown notes you already have.
- **Create a new trove**: make an empty folder. It starts with a *Welcome* note that shows how to use Ragstone. You also
  choose which planks (sections of the Jetty) it starts with:
  - **Generic** *(default)*: all planks visible (Trove, Daily, Tasks, Flashcards, Properties, Outline and Layout) with every built-in plugin active except the legal citation ones (AGLC4 and Bluebook).
  - **Legal (AGLC4)**: all planks visible, all built-in plugins plus **AGLC4 Citations** active, and a starter Australian **Contract Law Assignment** open beside its live Word (`.docx`) page preview.
  - **Legal (Bluebook)**: all planks visible, all built-in plugins plus **Bluebook Citations** active, and a starter US **Contract Law Assignment** open beside its live Word (`.docx`) page preview.
- **Try the example trove**: a set of sample study notes that uses every part of Ragstone. It is copied to
  *Ragstone example* in your Documents. Open its *Start here* note first.

You can have more than one trove. Press **⇧⌘O** to open another. On a computer, each trove opens in its own window. You can
also click the trove's name at the bottom left.

::: warning Is your trove in iCloud Drive?
Set the trove folder to **Keep Downloaded** on **every device**. Right-click the folder in Finder on a Mac, or
long-press it in the Files app on iPhone and iPad, and choose **Keep Downloaded**. Otherwise iCloud may remove files from
the device to save space, and you may not be able to open or search them offline. See
[iCloud Drive syncing](./troves#your-notes-on-your-mac-and-iphone-icloud-drive).
:::

## 2. Open the Jetty

Press **⌘J** to open the **Jetty**, a panel at the top of the window. You can reach almost everything in Ragstone from
here. Press **Esc** to close it. Your cursor stays where it was in your note.

![The Jetty open over a note, searching for Mabo](/screenshots/23-jetty-search.png){.shot}

Type a few letters to search. The results are grouped into notes, headings, text and commands.

| Keys | What they do |
|---|---|
| **↑ ↓** | Move through the results |
| **Enter** | Open the result here |
| **⌘Enter** / **⌥Enter** | Open it to the right / below |
| **Shift+Enter** | Insert a link to it at your cursor |
| **→** | Show more actions for it |
| **Esc** | Go back one step, then close |

To search for an exact phrase, put it in quotes: `"project plan"`. To leave out notes containing a word, put a minus sign
before it: `meeting -archive`.

### Prefixes

Start with one of these characters to search for one kind of thing:

| Type | To |
|---|---|
| `>` | Run a command: `>split`, `>export` |
| `+` | Make a note: `+Weekly notes`, then Enter |
| `#` | Find folders and tags |
| `/` | Go to a heading in this note |
| `~` | Search inside your outlines (needs the Whole-Tree Search plugin) |
| `,` | Find a setting and change it: `,palette` |
| `?` | See every shortcut |

### Planks

The tabs down its left side are called **planks**. A new trove shows **Trove**, **Daily**, **Tasks**, **Flashcards**, **Properties**,
**Outline** and **Layout**. You can show others, such as Cite, or make your own.

Press **⌘1** (**Alt+1** on Windows) anywhere in the app to return to the first plank (Trove) with the cursor in the search box, then **↓** to enter Trove. **⌘2** to **⌘9** open the Jetty at the second plank, the third and so on. If the search box is empty, you can also press **←** and **→**. Use **↑ ↓** and
**Enter** inside a plank, as you do in the results.

To keep the Jetty open above your note while you write, press **⇧⌘J**.

## 3. Write

Notes are written in Markdown and formatted as you type. The Markdown marks appear again when the cursor is on them.

Type **`/`** at the start of a line to insert a heading, list, table, task, link, footnote, today's date or one of your
templates. It is also a calculator: try `/15% of 80`.

- **Link** to another note: type `[[` and its name.
- **Add a footnote**: type `/footnote`. For legal citations, turn on the AGLC4 or Bluebook plugin.
- **Add a tag**: type `#tag`.
- **Add properties**, such as a due date or a category: press **⌘;**.

![An essay in live preview, with its properties at the top and the printed pages beside it](/screenshots/01-main-light.png){.shot}

## 4. Arrange your screen

You can split the window into panes to see more than one note:

| Keys | What they do |
|---|---|
| **⌘\\** | Split to the right |
| **⇧⌘\\** | Split down |
| **⌥⌘ arrows** | Move between panes |
| **⇧⌘Enter** | Make one pane fill the window, and back |

The **Layout** plank has ready-made layouts (Single, Brief + Source, Revision and Exam). You can save your own there too.

## 5. Change how it looks

Click the **gear** at the bottom left to open Settings, then choose **Appearance**. You can change the colours, fonts,
icons, spacing, and the position and width of the Jetty.

![Settings, Appearance](/screenshots/10-settings-appearance.png){.shot}

## Next

- Read more about [the Jetty](./jetty), including how to make your own planks.
- Try the plugins: [tasks](./tasks), [flashcards](./study) and [outline search](./outlines). For law, turn on
  [AGLC4 citations](./aglc4) in Settings → Plugins.
- See all the [keyboard shortcuts](./shortcuts).
- Ask a question or suggest something: [open an issue on GitHub](https://github.com/blursedperf/ragstone/issues).
