# Troves

## What a trove is

A **trove** is a folder of notes. It holds ordinary `.md` files and their attachments, which other apps can open. You can
have one trove for everything, or one for each year or subject. You can open a folder of Markdown notes you already have as
a trove.

Ragstone keeps its settings for a trove in a hidden `.ragstone` folder inside it. To copy, back up or sync a trove, copy the
whole folder.

To switch trove, press **⇧⌘O** or click the trove's name at the bottom left. You can open a recent trove, open a folder,
create a new trove or open the example trove. *Remove a trove from this list* takes a trove off the list, but does not
delete the folder.

### Several troves at once

On a computer, each trove opens in its own window. Ragstone remembers which troves were open when you quit, and opens them
again next time.

Each window can use only its own trove, and each trove has its own [restricted mode](/plugins#restricted-mode) setting. On
iPhone and iPad, only one trove is open at a time.

### Starting a new trove

**Create a new trove** asks which planks to start with:

- **Generic** *(default)*: all planks visible (Trove, Daily, Tasks, Flashcards, Properties, Outline and Layout) and every built-in plugin active except the legal citation ones (AGLC4 and Bluebook).
- **Legal (AGLC4)**: all planks visible, all built-in plugins plus **AGLC4 Citations** active, starting with an Australian **Contract Law Assignment** open beside its live Word page preview.
- **Legal (Bluebook)**: all planks visible, all built-in plugins plus **Bluebook Citations** active, starting with a US **Contract Law Assignment** open beside its live Word page preview.
- **Your own templates**: set up a trove's planks as you like them, then run **Save this trove's planks as a template…**. New
  troves can then start with the same planks, and with the folders those planks show.

A new trove has a **Welcome** note with examples of headings, lists, tasks, tables, links, properties and a database. You
can change it or delete it. If the folder already has notes in it, nothing is added.

### The example trove

**Open example trove** copies a set of sample study notes to *Ragstone example* in your Documents. It uses every part of
Ragstone:

- a **Ragstone tour** folder covering every core feature — formatting, callouts, typing shortcuts, properties, tables, hover previews, embeds, databases with *Show more* pagination, Focus and Air styles, flashcards and encryption;
- Biology and History study notes, a lecture recording with timestamps, a PDF reading with quotes, and a revision outline;
- daily notes for yesterday, today and tomorrow, a reading list and assignments in tables and kanban boards, tasks and templates;
- a **Law** section with case briefs, a database of cases, an Australian AGLC4 essay and a US Bluebook memorandum;
- the complete **Ragstone guide** from this website, built in so you can learn offline.

The **Start here** note is a checklist of things to try, and says what should happen for each. Tasks and deadlines are dated
from the day you first open the trove.

You can change anything in it. If an update brings a new version of the example, it is copied beside yours and yours is not
changed. To start again, rename or delete the *Ragstone example* folder, then open the example trove again.

## Your notes on your Mac and iPhone (iCloud Drive)

::: warning Set your trove folder to Keep Downloaded on every device
If your trove is in iCloud Drive, set its folder to **Keep Downloaded** on **every Mac, iPhone and iPad** that uses it:

- **Mac (Finder):** right-click the trove folder → **Keep Downloaded**.
- **iPhone and iPad (Files app):** long-press the trove folder → **Keep Downloaded**.

Otherwise, the device may remove files to save space. Notes may then open slowly, be missing from search, or not open at
all when you are offline.
:::

To have the same notes on your Mac, iPhone and iPad, keep the trove in the *Ragstone* folder in **iCloud Drive**. Apple's
iCloud does the syncing. Ragstone itself never goes online.

1. **Turn on iCloud Drive** on each device: Settings → your name → iCloud → iCloud Drive (System Settings on a Mac).
2. **On your iPhone or iPad**, choose *Create a new trove*, enter a name, and choose **Create**. The trove is made in
   *iCloud Drive › Ragstone*. To put it somewhere else, choose *Choose Another Folder…*.
3. **On your Mac**, open the trove from the welcome screen or *Switch trove* (⇧⌘O). It is listed there automatically. If you
   create a trove on the Mac, *Create a new trove* opens the same folder.
4. **On other iPhones and iPads** signed in to the same iCloud account, the trove is listed in the same way.
5. **On every device**, set the trove folder to **Keep Downloaded**.

You can also use notes that are already elsewhere in iCloud Drive. Choose *Open a folder as a trove* and pick the folder.
Set that folder to **Keep Downloaded** too.

How syncing works:

- **Changes appear automatically.** When you change a note on one device, it changes on the others, usually within seconds
  if both are online.
- **If you change a note on two devices at once, both versions are kept.** On iPhone and iPad, Ragstone saves yours beside
  the other as *Note (conflict date)*. If iCloud has kept two versions, Ragstone shows you both and you choose which to
  keep. On a Mac, iCloud saves the other version as a separate file beside the note.
- **Encrypted notes stay encrypted.** iCloud stores only the encrypted file. File and folder names are not encrypted.
- **A trove's settings sync with it**, including its planks, templates and themes. Each kind of device keeps its own
  arrangement of panes.
- **If a file is not on the device**, Ragstone asks iCloud for it, and adds it to search when it arrives.

On a Mac, you can use other sync services in the same way, such as Syncthing, Dropbox or OneDrive.

## The Trove plank

The **Trove** plank (**⌘1** then **↓**, or **Alt+1** then **↓** on Windows) shows your notes and files:

- **The trove's name**, and how many notes and folders it has. Click it, or press **Enter** on it, to open the **trove
  menu**: switch trove, make a new one, open the folder, refresh, encryption, arrange the planks, and settings. The trove's name at the
  bottom left of the window opens the same menu.
- **Pinned**: notes you have pinned. To pin a note, press **→** on it, or choose *Pin in Trove*.
- **Recent**: the notes you opened last. Click it, or press **Enter** on it, to show or hide them.
- **Files**: every file and folder.

![The Trove plank, opened to the folder of an encrypted note](/screenshots/37-trove-locked-note.png){.shot}

Each note's header shows the folders it is in. Click one to see it in Trove › Files.

## Trove › Files

**Files** shows every file and folder, with an icon for each kind (note, PDF, recording or picture).
The list starts with the trove's own folder. A folder has a solid icon, and lines join it to what is in it; a line that ends
in a dot leads to a file.

- **Open or close a folder** by clicking it or pressing **Enter**. Folders stay as you left them. *Show in Trove*, and the
  folders in a note's header, open the folders needed to show that note.
- **Make a note or folder** with **N** or **F** (shown alongside the **→** actions hint at the top right of Files).
- **Move a file or folder** by dragging it onto a folder, or onto the list of files under an open folder. Links to it are
  updated.
