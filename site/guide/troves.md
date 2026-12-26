# Troves

## What a trove is

A **trove** is a folder of notes: ordinary `.md` files and their attachments, which any other app can open. Keep
one for everything, or one per year or subject. Reedlight keeps its own settings for a trove in a hidden `.reedlight`
folder inside it, so a trove can be copied, backed up or synced (iCloud, Syncthing, a USB stick) as one folder.

A folder of Markdown notes you already have opens as a trove as it is.

| | |
|---|---|
| **⇧⌘O**, or the trove's name at the bottom left | Switch trove: your recent ones, *Open a folder*, *Create a new trove*, *Open the example trove*. Each opens in a window of its own |
| *Remove a trove from this list* | Takes it off the list; the folder is not touched |

### Several troves at once

On a computer each trove has its own window: open a second with **⇧⌘O** and the first stays as it is. One that is open
already comes to the front instead. When you quit, Reedlight remembers which troves were open and opens them again. A
window can reach only its own trove, and [restricted mode](/plugins#restricted-mode) is set for each. On iPhone and iPad
one trove is open at a time.

### Starting a new trove

**Create a new trove** asks which planks it should start with:

- **Generic** *(default)*: Trove, Daily, Tasks, Properties and Layout (the Tasks, Daily Planner and Database plugins start turned on). Other built-in planks (such as Outline or Cite) are hidden, not gone, and can be shown anytime in *Arrange the Jetty's planks*.
- **Legal**: Trove, Authorities, Outline, Cite and Layout — an optional preset for law notes and legal citations.
- **Your own templates**: set up a trove's planks the way you like them, then run **Save this trove's planks as
  a template…**. Every new trove can then start the same way, with the folders its planks show already made.

Every new trove starts with a **Welcome** note: how to use Reedlight, with working examples of headings, text, lists, tasks,
tables, links, properties and a database to edit and try. It is an ordinary note, so change it or delete it. A
folder that already has notes in it is left as it is.

### The example trove

**Open example trove** copies a term of sample study notes into *Reedlight example* in your Documents, with a working
example of every part of Reedlight: Biology and History folders of topic notes, a lecture recording with timestamps, a
PDF reading with page links and quotes, and a revision outline; a reading list and assignments, each gathered in a
database; tasks, flashcards and templates. A **Law** section has case briefs, a database of cases and an essay with
AGLC4 citations, for Reedlight's legal tools. Its **Start here** note is a tour, and a checklist: a row for each part of
Reedlight, saying what to open and what should happen. Its tasks and deadlines are dated from the day you first open it.

Change anything; opening it again opens your copy. When an update brings a new version of the example, your copy is
left as it is and the new one is copied beside it. To start again from a fresh copy, rename or delete your *Reedlight
example* folder, then open the example trove again.

## Your notes on your Mac and iPhone (iCloud Drive)

::: warning Set your trove folder to Keep Downloaded on every device
When your trove is saved in iCloud Drive, you **should set the trove folder to Keep Downloaded on every Mac,
iPhone and iPad** that uses it:

- **macOS (Finder):** right-click your trove folder → **Keep Downloaded**.
- **iPhone and iPad (Files app):** long-press your trove folder → **Keep Downloaded**.

Otherwise, macOS and iOS may offload files to the cloud to save space, which can cause slow opening, incomplete search
indexing, or unavailable notes when you are offline (such as on a plane or without signal).
:::

To have the same notes on your Mac, iPhone and iPad, keep the trove in Reedlight's own folder in **iCloud Drive**
(*iCloud Drive › Reedlight*, with the app's icon in Files and Finder). Apple's iCloud does the syncing, as it does for
any file there; Reedlight itself never goes online.

1. **On your iPhone or iPad:** *Create a new trove*, give it a name, and choose **Create**. It is made in
   *iCloud Drive › Reedlight*. (*Choose Another Folder…* puts it anywhere else instead.)
2. **On your Mac:** it appears in the list on the welcome screen, and in *Switch trove* (⇧⌘O), by itself:
   open it. A trove made on the Mac goes in the same folder: *Create a new trove* opens it first.
3. **Another iPhone or iPad** signed in to the same iCloud lists it in the same way.
4. **On every device:** mark that trove folder as **Keep Downloaded** in Finder (Mac) and Files (iPhone/iPad).

iCloud Drive must be on (Settings → your name → iCloud → iCloud Drive; on the Mac, System Settings). Notes you
already keep elsewhere in iCloud Drive work too: *Open a folder as a trove* and choose them (and set that folder to
**Keep Downloaded** on each device as well).

What to expect:

- **Changes arrive by themselves.** A note changed on one device appears on the other once iCloud has carried it
  across, usually within seconds when both are online. Reedlight notices while it is open, and when you come back
  to it.
- **Keep files downloaded locally.** iCloud may otherwise keep some files only in the cloud to save space. Setting the
  trove folder to **Keep Downloaded** on each device ensures every note, attachment and setting stays ready offline;
  if any file was still offloaded, Reedlight asks iCloud for it when it sees it and indexes it once it arrives.
- **Nothing is lost when a note changes in two places at once.** On iPhone and iPad, if a note changed on another
  device while you were editing it, Reedlight saves yours beside it as *Note (conflict date)*; when iCloud has kept
  two versions of a note, it shows you both and lets you choose which to keep. On the Mac, iCloud itself keeps the
  other version as a separate file beside the note.
- **Locked notes stay locked.** They are encrypted before they are saved, so iCloud only ever stores the encrypted
  file. File and folder names are not encrypted.
- **Settings travel with the trove**: its planks, templates and themes live in its hidden `.reedlight` folder, which
  syncs with the notes. Each kind of device keeps its own arrangement of panes.

Other sync services that keep a folder in step (Syncthing, Dropbox, OneDrive) work the same way on the Mac.

## The Trove plank

The **Trove** plank (**⌘1**, the first plank in every layout) is your notes and files:

- **The trove's name** at the top, with how many notes and folders it holds and a **Menu** button. Click it, or
  press **Enter** on it, for the **trove menu**: switch trove, a new trove, open the trove folder, refresh, locking, arranging the planks,
  and settings. The trove's name at the bottom left of the window opens the same menu.
- **Pinned** notes (pin one with **→** on it, or *Pin in Trove*).
- **Recent**: the few notes you opened last, folded away. Click it, or press **Enter** on it, to show them; again
  to fold them.
- **Files**: every file and folder, below.

![The Trove plank, opened to the folder of a locked note](/screenshots/37-trove-locked-note.png){.shot}

The header of each note shows the folders it is in; clicking one opens Trove › Files there.

## Trove › Files

The **Trove** plank shows every file and folder as a tree, with an icon for each kind (note, PDF, recording,
picture). Folders open and close only when you open or close them (click, or **Enter**), so the tree is where you
left it each time you come back; *Show in Trove* and a note's header open the way to a note. **N** and **F** make a
note or folder where you are. Drag a file or folder onto a folder, or anywhere on an open folder's list of files, to
move it there, and every link to it is updated.
