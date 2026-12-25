# Moving to Reedlight 2

Reedlight 2 is a full rework of the app's insides: every part now has one name, the same in the app and in its files,
and the names left over from earlier versions are gone. Your notes are untouched: they are the same Markdown files in
the same folders. But Reedlight 2 **does not read anything Reedlight 1 kept about them**: the app's settings, each
folder's layout, planks, stashes and plugins, and notes locked by Reedlight 1. It starts fresh.

So moving from 1.x takes a few minutes by hand. Do it in this order.

## 1. Before you upgrade: unlock your locked notes

::: danger Reedlight 2 cannot open notes locked by Reedlight 1
Locked notes are stored in a new format, and Reedlight 2 reads only that. While you still have Reedlight 1, open each
locked note or folder and run **Remove note lock** or **Remove folder lock** from the Jetty, so that it is plain text
again. You can lock them again in Reedlight 2.
:::

## 2. Install Reedlight 2

Download it from the [download page](/download).

- **macOS:** drag it into Applications and choose **Replace**. macOS may ask again for access to folders such as
  Documents: say yes, as you did before.
- **Windows:** first uninstall Reedlight 1 (Settings → Apps → Installed apps → Reedlight → Uninstall), then run the
  new installer. Reedlight 2 is a new app to Windows, so without this you would have both.
- **Linux:** Reedlight 1's package was called `fen`. Remove it first (`sudo apt remove fen`, or
  `sudo pacman -R fen`), then install the new package, now called `reedlight`. For an AppImage, delete the old file.

## 3. Your ponds are now troves

What Reedlight 1 called a **pond** is now a **trove**: the same thing, an ordinary folder of Markdown notes. Nothing
needs to move. In Reedlight 2, press **⌘J** (**Super+J** on Linux, **Ctrl+P** on Windows), choose **Open folder as
trove…** and pick the folder you used as a pond. Every note is there. Do the same for each of your ponds.

Then set up again what Reedlight 1 kept for that folder:

- **Planks:** the trove starts with the Generic planks; show and order the ones you want with **Arrange the Jetty's
  planks** (see [Troves and stashes](/guide/troves)).
- **Stashes:** mark the top folders you want as stashes again.
- **Plugins:** Tasks and the Daily Planner start turned on; turn on the other built-in plugins you use (Settings →
  Plugins). *Task Docket* is now called **Tasks**. If the
  folder has plugins of its own, turn off *Restricted mode* there first, then approve each one.
- **Locked notes:** lock again what you unlocked in step 1 ([Locking notes](/guide/locking)).
- **Themes and snippets:** move the `themes` and `snippets` folders from the folder's hidden `.fen` folder into its
  new `.reedlight` folder, and in each CSS file replace `--fen-` (or the older `--ob-` and `--doom-`) with `--rl-`.

When everything is as you want it, you can delete the old hidden `.fen` folder in each trove.

## 4. The app's own settings

Your hotkeys, recent troves and other app-wide settings start fresh too. Set them again in Settings. Reedlight 1's
settings folder can then be deleted:

- macOS: `~/Library/Application Support/Fen`
- Windows: `%APPDATA%\Fen`
- Linux: `~/.config/Fen`

## iPhone and iPad

The iPhone and iPad app, still in testing, is a new app with a new iCloud folder. Install the new build, then move
your troves from the old app's folder in iCloud Drive into the new **Reedlight** folder with the Files app (or Finder on
a Mac). Check that they have arrived on every device before deleting the old app: deleting it can remove its
folder's copy on that device.

## For plugin authors

Plugins built for Reedlight 1 need rebuilding:

- import from `@reedlight/api` (it was `@fen/api`; the older `@obiterism/api` and `@quire/api` are gone too);
- the Jetty's API is named for the Jetty and its planks: `app.jetty`, `registerJettyPlank`, `JettyPlank` and
  `JettyRegistry` (they were `app.docket`, `registerDocketPanel`, `DocketPanel` and `DocketRegistry`), and a folder
  of notes is `app.trove` (it was `app.pond`);
- the page's bridge is `window.reedlight` (it was `window.fen`);
- CSS tokens are `--rl-*` (they were `--fen-*`);
- a plugin's files and data are in `<trove>/.reedlight/plugins/<id>/`.

The Obsidian-shaped names (`app.vault`, `Vault`, `TFile`, `TFolder` and the rest) are unchanged. See
[Writing plugins](/plugins).
