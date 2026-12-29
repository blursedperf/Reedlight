# Moving from Reedlight to Ragstone

Reedlight is now called **Ragstone**. It is the same app with a new name, a new icon and new default colours, and what
were called planks are now **slabs**. Your notes are untouched: they are the same Markdown files in the same folders.

But your computer sees Ragstone as a new app, and Ragstone **does not read anything Reedlight kept about your notes**:
the app's settings, each trove's layout and plugins, and locked notes. It starts fresh. Moving takes a few minutes by
hand. Do it in this order.

## 1. Before anything else: unlock your locked notes

::: danger Ragstone cannot open notes locked by Reedlight
While you still have Reedlight, open each locked note or folder and run **Remove note lock** or **Remove folder lock**
from the Jetty, so that it is plain text again. You can lock them again in Ragstone.
:::

## 2. Install Ragstone

Download it from the [download page](/download). It is installed beside Reedlight, so you can keep both until you have
moved.

## 3. Open your troves

In Ragstone, press **⌘J** (**Super+J** on Linux, **Ctrl+P** on Windows), choose **Open folder as trove…** and pick the
folder you used in Reedlight. Every note is there. Do the same for each of your troves, then set up again what Reedlight
kept for that folder:

- **Slabs:** show and order the ones you want with **Arrange the Jetty's slabs** (see [Troves](/guide/troves)).
- **Plugins:** turn on the built-in plugins you use (Settings → Plugins). If the folder has plugins of its own, turn off
  *Restricted mode* there first, then approve each one.
- **Locked notes:** lock again what you unlocked in step 1 ([Locking notes](/guide/locking)).
- **Themes and snippets:** move the `themes` and `snippets` folders from the trove's hidden `.reedlight` folder into its
  new `.ragstone` folder, and in each CSS file replace `--rl-` with `--rs-`.

When everything is as you want it, you can delete the old hidden `.reedlight` folder in each trove.

## 4. The app's own settings

Your hotkeys, recent troves and other app-wide settings start fresh too. Set them again in Settings.

## 5. Remove Reedlight

- **macOS:** delete Reedlight from Applications, and `~/Library/Application Support/Reedlight`.
- **Windows:** Settings → Apps → Installed apps → Reedlight → Uninstall, then delete `%APPDATA%\Reedlight`.
- **Linux:** `sudo apt remove reedlight` or `sudo pacman -R reedlight`, or delete the AppImage; then delete
  `~/.config/Reedlight`.

## iPhone

The iPhone app, still in testing, is a new app with a new iCloud folder. Install the new build, then move your troves
from the **Reedlight** folder in iCloud Drive into the new **Ragstone** folder with the Files app (or Finder on a Mac).
Check that they have arrived on every device before deleting the old app: deleting it can remove its folder's copy on
that device.

## Coming from version 1

Do the same. Version 1 called troves *ponds*, and kept its settings in `.fen` folders, with `--fen-` in CSS files. Its
settings folder and Linux package were also named `Fen` and `fen`.

## For plugin authors

Plugins built for Reedlight need rebuilding:

- import from `@ragstone/api` (it was `@reedlight/api`);
- the Jetty's API is named for its slabs: `registerJettySlab` and `JettySlab` (they were `registerJettyPlank` and
  `JettyPlank`);
- the page's bridge is `window.ragstone` (it was `window.reedlight`);
- CSS tokens are `--rs-*` (they were `--rl-*`);
- a plugin's files and data are in `<trove>/.ragstone/plugins/<id>/`.

The Obsidian-shaped names (`app.vault`, `Vault`, `TFile`, `TFolder` and the rest) are unchanged. See
[Writing plugins](/plugins).
