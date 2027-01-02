# Changelog

## v4.5.0

- **Smooth, reliable iPhone & iPad experience.** Opening a note on touch devices keeps the software keyboard down and the Jetty button visible until you tap into text, eliminating scroll jitter, viewport jumping, and disappearing chrome. The compact Jetty now opens full screen so it stays steady when the keyboard appears.
- **Native horizontal scrolling on embedded databases.** Wide `![[….base]]` embeds and ```` ```base ```` blocks now scroll smoothly sideways across all columns on iPhone and iPad in both Live Preview and Reading View, with touch-friendly table handles, generous touch targets, and no stray hover highlights on touch screens.
- **Streamlined Appearance settings.** Removed the redundant *Jetty and popups in dark mode* and *Depth (Flat / Raised)* options and their underlying code; the Jetty and popups now follow the chosen palette cleanly across both Focus and Air styles.
- **Refreshed website and offline guide.** Updated every page of the website (and the in-app offline guide built from it) to reflect Focus & Air styles, all 23 palettes including *Azure* and dynamic *Accent Tint*, the retro block caret, embedded database *Show more* pagination and hover previews, **Legal (AGLC4)** and **Legal (Bluebook)** starter troves, and the iPhone TestFlight app.
- **Redone example trove (v11).** Overhauled *Start here*, all tour notes, the new *Appearance and styles* tour note, and *Databases* (with a live multi-row inline database demonstrating *Show more* pagination and hover previews), alongside updated *Welcome* starter notes.

## v4.0.0

- **Two new legal trove options: Legal (AGLC4) and Legal (Bluebook).** Creating a new trove now offers **Legal (AGLC4)** and **Legal (Bluebook)** (replacing the old minimal Legal option). Each starts with all Jetty planks visible, all built-in plugins plus its citation plugin active, and a jurisdiction-appropriate example **Contract Law Assignment** open beside its live Word (`.docx`) page preview pane.
- **Generic troves now start with all planks visible.** Creating a **Generic** trove enables all Jetty planks (none hidden) along with all built-in plugins except AGLC4 and Bluebook.

## v3.12.0

- **You can always see where the keyboard is.** One thing at a time has a clear ring in the accent colour: the button, tab, row, field,
  switch, date/time segment or table cell where the next key acts (conforming to cell corners in properties and databases). In a list, Focus
  fills the row with a clean solid accent, and Air pairs a soft wash with a lighter accent ring.
- **While you search in the Jetty**, the row Enter will take has the ring, and the search field a quiet indicator. Move the keyboard to a tab or
  button, and the row steps back. Pressing ⌘1 from any plank returns to the first plank with the cursor in search.
- **Settings tabs follow keyboard focus** just like the Jetty's plank tabs: stepping with the arrow keys switches pages immediately, → enters the
  page, and ← returns to the active tab.
- **The part of the window you are in** has a thin accent line on its edge: a pane, the Jetty, a sidebar, a dialog, the top or bottom bar.
- **With another app in front**, the ring stays where it was, and is fainter.
- **Four new palettes: Azure and Accent Tint.** *Azure Dark* and *Azure Light* pair crisp alabaster and midnight-slate pages with modern azure
  chrome and accents. *Accent Tint Dark* and *Accent Tint Light* dynamically shade chrome, surfaces, borders and headings from your chosen
  **Settings › Appearance › Accent colour**.
- **A new, stylised app icon** in Ragstone's deep forest-green and limestone colours across desktop, iOS and the website.
- **Air and Focus are each more themselves.** In Air, tabs, text fields, drop-downs, cards, tables and the properties box use clean rounded pills
  and light outlines with soft shadows; in Focus, tags have small square corners and crisp outlined controls. Off-state switches are clear in both
  styles, the retro block caret is available in *Settings › Appearance › Caret*, and hover previews, tables (edge handles and wider cells),
  media embeds and uniform embed edit buttons have all been tidied.
- **Embedded databases show a configurable number of rows** with a *Show more* bar and quick row-count options (*Settings › Plugin options › Database*)
  instead of scrolling inside a fixed box, support hover previews on entry names, and edit cells in place without shifting layout.
- **The Daily Planner's calendars** show the chosen day with a light tint in Day, Week and Month alike, place the month above tasks, and mark
  today cleanly without an underline.
- **In a narrow pane**, a toolbar scrolls to show the whole of the button the keyboard is on, and the Flashcards drop-downs no longer run under
  the buttons beside them.
- **If you click something and then use the keyboard**, its ring appears at the first key.
- **Pointing and pressing**: what you point at has a grey tint, never the accent, and what you press is a step darker. Buttons no longer shrink,
  and keyboard focus never flashes when hovering elsewhere.
- **The Daily Planner keeps what you are typing** when it is drawn again, as when a note changes on another device: the words, the cursor and
  the keyboard stay in the field.
- **Streamlined palette list: twenty-three palettes** (including the four new *Azure* and *Accent Tint* ones). Those nearly the same as another
  are gone: Ragstone Dark and Light, Crisp Dark and Light, One Dark and Light, Suit and Tie and its light one, Chambers Dark and Light, Reeds Day
  and Reeds Young. If you used one, Ragstone shows the default, Focus.
- **Higher contrast in every palette that is left.** Note text is at least 10:1 against the page, and accent text and the keyboard's ring at least
  5:1 on the page, popups, bars and buttons.
- **Each palette has one accent colour.** Focus's bars had a leaf green of their own, Reeds Night's Jetty a gold, Gruvbox Light's bottom bar an
  orange and Cyberpunk's a yellow. They now take the palette's accent, made lighter or darker where it needs to be, and always the same hue.
- **Your own accent** (Settings › Appearance › Accent colour) now replaces the palette's everywhere, by the same rules. A very pale or very dark one
  keeps its hue where it has to change to be read.
- **The Jetty and popups are always light in light mode.** The option to make them dark there (Settings › Appearance › Jetty and popups in
  light mode) is gone. In dark mode they can still be light.
- **Air: pointing at a row in the Jetty** no longer draws a line above and below it.
- **Dragging in the Jetty and the Daily Planner**: where something would go has a dashed line, as a solid ring now means the keyboard.

**If you wrote a CSS theme**: the accent's variables are now `--rs-accent`, `--rs-accent-rgb`, `--rs-accent-text` and `--rs-accent-fill`. They were
`--rs-blue` and so on, and a theme that sets the old names must be changed. Set all four together. A theme can also change the shape of cards, tags and controls (`docs/theming.md`),
and **Create theme** explains the new tokens.

For plugins: draw no focus ring of your own: the app draws it (`keyboard.css`), and `--marker-inset` moves it in or out. `--focus-line`, `--focus-wash` and `--focus-ring` are gone. A palette gives one accent, `rs-accent`;
what else it gives in the accent is not used. `accentVars` is replaced by `accentColours`. `--color-blue` is now blue in every palette, never the accent.

## v3.11.0

- **Two styles, Focus and Air** (Settings › Appearance › Style). *Focus*, the default, has joined tabs, outlined buttons and fields, and a
  solid highlight on the row the keyboard is on. *Air* has floating tabs, soft buttons and fields with only a touch of a line round them, dark tooltips,
  and a light highlight with a bar at its left. Each works with any palette.
- **Four new palettes for them.** *Focus Light* and *Focus Dark*, now the defaults, have deep green bars round the page. *Air Light* and *Air
  Dark* have fresh green ones. A palette you have chosen stays yours; Ragstone Light and Ragstone Dark are still in the list.
- **Every palette tidied, for both styles.** The bars are now in each palette's own colour, where many were grey: Dracula's are purple, Nord's
  blue. *Nord Dark* and *Solarized Dark* are new. *Doom One* is now *One Dark*, *Doom One Light* is *One Light* and *Gruvbox* is *Gruvbox Dark*. *Doom
  Vibrant* and *Tomorrow Day*, which were nearly the same as One Dark and One Light, are gone: if you used one, Ragstone shows the default.
- **Switches that are off** are easier to see, in every palette.
- **The mouse and keyboard no longer highlight two rows alike.** Whichever you used last leads: use a key, and the row under a still
  mouse is not highlighted; move the mouse to another row, and the keyboard's becomes a thin outline.
- **The status bar runs from the left**, with the word count alone at the far right, so nothing moves as you type.
- **Buttons, fields and drop-downs match**: one height, one corner, one ring for the keyboard. A button that deletes something is outlined
  in red in Focus and filled in Air.
- **Clearer words for encryption.** *Lock* used to mean two things. Now you **encrypt** and **decrypt** files, and you **lock** and **unlock**
  Ragstone. An encrypted file stays encrypted on disk, and only Ragstone can open it, until you decrypt it: unlocking does not change
  that. *Lock note* is now *Encrypt note*, *Remove note lock* is *Decrypt note*, and the same for folders and attachments. ⌘L and the
  padlock still lock Ragstone. What you have already locked is encrypted as before. If you set your own shortcut for one of the renamed
  commands, set it again in Settings.
- **Enter on *All* in the Jetty** opens its list once, with the keyboard in it. Each press used to open another list on top.

For plugins: the commands are now `app:encrypt-note`, `app:decrypt-note` and so on, and `app.lock` has `encryptNote`, `decryptNote`,
`encryptFolder`, `decryptFolder`, `encryptAttachment` and `decryptAttachment` in place of the `lock…` and `remove…Lock` ones.

## v3.10.0

- **Attachments can be locked.** Lock a note, and the pictures, PDFs, recordings and other files it uses are encrypted with it. One that
  a note you have not locked also uses stays readable, and Ragstone says which. Lock a folder, and everything in it is encrypted, with
  anything you move there later. *Lock attachment*, in a file's actions in Trove › Files, locks just that file. Update Ragstone on all your
  devices first: earlier versions show locked attachments as damaged.
- **Folders you have already locked:** their attachments are encrypted soon after you next unlock. For a note you locked by itself, lock its
  attachments from Trove › Files.
- **A note moved into a locked folder is encrypted straight away.** It used to stay readable on disk until it was next changed.
- **Locking something locks it straight away.** *Lock note*, *Lock folder* and *Lock attachment* now lock Ragstone too, so opening what you
  locked asks for your passphrase. It used to stay open to you until you pressed ⌘L. Other locked notes you have open close as well.
- **A padlock in the Jetty**, left of the cog, locks your notes as ⌘L does, and unlocks them. It shows once you have set up locking.
- **Attachments go with their notes.** Move a note into a locked folder, or lock a folder, and the attachments that only its notes use move
  in too, with their links kept right. Move the note out and they come with it. Everything stays encrypted until you choose *Remove note lock*.
- **Export as Markdown or HTML includes attachments.** A note with pictures, PDFs or recordings is exported as a folder with copies of them,
  and links that work in other apps. You can leave out any you choose. From a locked note, the copies are not encrypted, and Ragstone says
  so first. On iPhone and iPad, *Share…* sends the folder as a zip.
- **Redact covers embedded notes too.** The text of a note embedded in the one you export is now in a Markdown export, and has comments
  removed and names blacked out as well. An HTML export used to leave both in it.
- **A link by name leads to your own file before an exported copy of it.**
- **Exports from a locked folder are saved outside it**, as everything inside is encrypted and other apps could not open them.

For plugins: `app.fileManager.renameFile` takes a note's attachments with it into and out of locked folders. `vault.read`, `readBinary` and
`getResourcePath` open locked attachments while the trove is unlocked, and `app.isEncrypted(file)` and `app.isLocked(file)` answer for
them too. `app.lock.readableFolder(path)` says where to put a file that other apps should open.

## v3.9.0

- **The Outline plank is a setting, and new troves show it.** Settings › Appearance › Jetty › *Outline plank* shows or hides the plank with
  your note's headings, for the trove you are in. New Generic troves start with it, between Properties and Layout. Troves you already have
  stay as they are: turn it on there.
- **Turning on AGLC4 or Bluebook shows the Cite and Authorities planks** in the Jetty. *Cite plank* and *Authorities plank*, at the top of
  each plugin's settings, hide or show them for the trove you are in. If a citation plugin is already on, look there to add them.

For plugins: `app.jetty.setPlankShown(id, shown)` shows a plank as a tab or hides it, and `plankSetting()` draws a setting for it.
`onUserEnable()` is called when someone turns the plugin on, not each time the app starts (as in Obsidian).

## v3.8.0

- **Two High Contrast palettes.** *High Contrast Dark* is bright white on black, and *High Contrast Light* black on white, both with strong
  lines and an azure blue accent. Choose them in Settings › Appearance, or type `palette` in the Jetty.
- **Settings from the Jetty.** A cog at the left of the Jetty's search opens Settings (← twice from the empty search field), and Esc there brings you back to the Jetty.
- **Change settings from the Jetty's search.** A setting's row shows what it is set to. Enter switches it, or shows its choices, and
  ← and → move a slider, with the Jetty staying open. The Security page's settings still open in Settings. To have Enter always open
  Settings, turn off Settings › Appearance › Jetty › *Change settings from search*.
- **`,` in the Jetty searches settings alone.** `,palette` finds the palettes, and `,` by itself lists every setting.
- **A plank's number puts the keyboard on its tab.** After ⌘2 to ⌘9 (Alt on Windows) the arrows go on from that plank, as they do when
  you step along the tabs. Esc goes to the search field, and Esc again closes the Jetty.
- **⌘1 goes straight to the Jetty's search** (Alt+1 on Windows), from a note, a plank or its tab, ready to type. It used to open the first
  plank, Trove, which is now ⌘1 then ↓. ⌘2 to ⌘9 open the other planks, as before.
- **The Jetty's search finds a plugin's settings as soon as it is turned on**, not only after a restart.
- **Smoother and tidier.** The Jetty opens without a hitch in its slide, its Outline, Authorities and Cite planks no longer show their
  contents twice when they are drawn twice in quick succession, and a list of choices says when nothing matches what you type.

For plugins: a search result can have a value that is changed from its row (`SearchResult.edit`), its own actions (`actions`), and
can leave the Jetty open (`stay`). A setting with one switch, drop-down or slider can be changed from the search with nothing to add. A plank
that waits for something before it draws can ask `isCurrent()` whether it is still wanted.

## v3.7.1

- **No tooltip that only repeats a name.** Moving along the planks' tabs with the arrows no longer brings up a tooltip with the name
  already on the tab. A tab with its icon alone, or with its name cut short, still has one, and so do buttons without words.
- **Typing in a very long note is quick again.** In a note of about 150,000 words with many footnotes and code spans, the AGLC4 and
  Bluebook checks held up every letter for more than half a second. They now take a few hundredths of one, with the same results.
- **The Flashcards plank no longer uses more memory each time it is opened.**
- **Properties in an exported PDF read properly.** Each value is beside its name, and the items of a list are set apart by
  commas. They used to be stacked down the page, with list items run together.
- **Tidier details.** The icons in the status bar line up with their words, and the Daily Planner's dates with the names of the days. The
  Properties plank has an icon of its own (it had Outline's), and About is the last page of Ragstone's own in Settings.

## v3.7.0

- **Rows in the Jetty show that they have actions.** The highlighted note, folder, task or authority, or the one you point at,
  now shows **→ actions**. Press **→** or click it to rename, move, delete and so on. A narrow sidebar shows the arrow alone.
- **Going back from a row's actions returns to that row.** **←** and **Esc** used to go to the top of the plank. **→** also
  works in a plank pinned to a sidebar while the Jetty is closed.
- **The Jetty stays open after you rename, move, delete or change something in it.** You go back to the same row, so you can
  rename several notes one after another. The same goes for exporting a note, adding a task or a card, linking a mention, closing
  or moving a tab, and cancelling a dialog. Opening a note to the right, below or in a new tab keeps it open too, so you can open
  several. **Enter** still opens the note and closes the Jetty, and **Esc** goes to the note you opened last.
- **The arrows go from one pane's tabs to the next pane's**, with tabs along the top, down the side, looseleaf or mixed. **←** and
  **→** carry on past the last tab, from the last looseleaf page straight to the next pane's first, and **↑** goes to the pane
  above. **⌥⌘ arrows** (Ctrl+Alt on Windows and Linux) pressed on a tab go to the tabs of the pane that way, and the opposite
  arrow takes you back to the pane you came from.
- **A shortcut for looseleaf tabs:** **⌥⌘L** (Ctrl+Alt+L on Windows, Ctrl+Shift+L on Linux) turns them on or off in the pane you are
  in. Change it in Settings → Hotkeys.
- **Looseleaf pages slide evenly and stay in their pane.** In a small window, a page with a wide table in it slid over the tabs
  before it and out of the window; the table now scrolls inside its page. Pages fit between the spines, stop in the same place
  going left and right, and the last one ends flush with the pane. Turning round while they are still sliding brings you back
  to the right one.
- For plugins: a Jetty action with `stay: true` leaves the Jetty open and returns to its row; `setStay()` does the same for an
  item in a file's menu.

## v3.6.0

- **Work through the Tasker from the keyboard.** **Space** now changes a task's state from any column: done, under way,
  cancelled, then to do again. The task stays put, with the keyboard on it, until you move to another. Before, a task left the
  list at the first press. **Enter** opens the task's note with its line highlighted until the cursor leaves it.
- **Settings search keeps the keyboard.** Typing in it no longer jumps to the box that filters commands.
- **Electron 45.8.3**, the browser engine Ragstone runs on, with its latest fixes from Chromium.
- **Ready for the Mac App Store.** Ragstone can now run in Apple's sandbox, with no permission to use the network, and keeps
  access to the folders you choose. It isn't in the store yet; the download from the website works as before.
- For plugins: `app.host.store` names the store a copy came from (`Mac App Store` or `Microsoft Store`), in place of
  `app.host.fromStore`.

## v3.5.1

- **A plank's number opens the Jetty at it.** **⌘1** to **⌘9** (**Alt+1** to **Alt+9** on Windows) now work anywhere: with the Jetty closed,
  it opens at that plank. Before, they only changed planks once it was open. On Windows, **Alt+1** to **Alt+6** made headings, so those
  are now **Ctrl+1** to **Ctrl+6**. You can change any of them in Settings › Hotkeys.
- **Long properties start folded.** A note with five properties or more opens with its first three and a **Show more** row under them for
  the rest; the **Properties** heading folds the whole table. Each note remembers how you left it. In Settings › Editor, **Fold
  properties** says how many a note needs (or **Never**), **When folded, show** how many stay in view (or only the heading), and
  **Remember folded properties** turns the memory off.
- **The arrows go past drop-downs.** **↑** and **↓** on a drop-down, in Settings and everywhere else, go to the next control. **Enter** or
  **Space** opens its list. They used to open it, so moving down Settings stopped at each one.
  In the New note box, **Enter** on a drop-down opens it too, rather than making the note. **Esc** with a list open closes the list, not
  the whole dialog.
- **↑ no longer skips a heading under the properties.** From the line below it, **↑** stops at the heading, then goes into the
  properties table, one row at a time. It used to jump past both and leave a tall cursor beside the table. **←** stops there too.
- **A note made again just after it was deleted is kept.** If the app looked at the folder in between, it could forget the new
  note for up to 20 seconds, and opening today's note again in that time could put the empty template over what you had written. This was
  rare, and most likely on an iPhone.
- **A note deleted or renamed while it is being read** no longer logs an error.

## v3.5.0

- **The arrow keys go everywhere.** From any button, tab, list or setting, an arrow goes to the nearest one that way, in the
  same pane first and then in what is beside it. Before, many stopped the keyboard dead: the buttons at the end of a note's
  header, the page preview's toolbar, the Jetty's buttons, the settings on a page of Settings. They no longer jump from one
  end of a row to the other. **↑** from a tab always goes up to the Jetty, folded sidebar or not, and **↑** from the status bar goes to
  your notes.
  For plugins: arrows a control doesn't take (`preventDefault`) now move the keyboard, and `Segments` stops at its ends.
- **The Jetty rolls up when it closes.** It vanished at once and left its shadow under the top bar for a moment. Opened
  again part-way, it turns round where it is.
- **The tab with the keyboard has an outline**, the current one too, in panes, planks and pinned sidebars.
- **Outlines that fit.** They no longer cut through a folder's name, a footnote's number or a day of the week, or
  disappear on a green button. A long plank heading no longer runs into the first row, and the tab list button keeps
  its width in a narrow pane.
- **A database takes the arrow keys as soon as it opens**, a new one too: the keyboard starts on its first note, or on the
  toolbar when it has none. If nothing has the keyboard, an arrow now goes to the tab you have open.
- **Steadier tabs.** Every tab in a pane has the same width, whatever its title. They stay at that width while there is
  room, then narrow together as you open more. When they are narrow, only the current tab shows its close button, which leaves
  room for the titles. Vertical tabs take more or less room with the width of the pane, and planks along the top of the Jetty share its width.

## v3.4.0

- **Find in this note.** A search field beside Back and Forward finds words in the note you are in, while editing or in
  reading view. It marks every match and counts them. **⌘F** (Ctrl+F) goes to it, **Enter** and **⇧Enter** move between
  matches, and **Esc** goes back to the note at the match. Press **⌘F** again for find and replace. Properties are left out.
- **Vertical tabs**, if you want them. Turn on *Vertical tabs* in Settings › Files and links to put each pane's tabs in a column down its left
  side. You can also right-click the empty part of a tab bar, or run *Toggle vertical tabs*. A narrow pane shows icons alone,
  and looseleaf tabs stay as they are. **↑** and **↓** move along the tabs, and **→** goes into the page.
- **The planks run down the side of the Jetty**, laid like the planks of a jetty. To put them back along the top, use the
  Jetty's layout button, Settings › Appearance › Jetty, or *Toggle vertical plank tabs*. On a phone they stay along the top.
  **↓** from the empty search box goes to the first plank, **↑** and **↓** move along them, and **→** goes into one.
- **New Generic troves start with more plugins on**: every built-in one but the legal citation plugins, AGLC4 and Bluebook.
  Pomodoro Flashcards and Whole-Tree Search join Tasks, Daily Planner and Database, and the Flashcards plank shows. Troves
  you already have don't change.
- **The Jetty closes as smoothly as it opens.** It slides back up at the same pace; before, it was gone almost at once.
  For plugins: `slotAt` takes a point, `landTab` and `TabGhost.place` use one, and `isColumn` says whether a row of tabs runs
  down the side.

## v3.3.0

- **A new icon**: the # is cut deep into a wall of ragstone, on every device and on the website.
- **Flat is the default look.** Buttons and text fields are drawn with lines alone; boxes, cards and popups keep their
  shadows. For raised buttons, choose *Raised* in Settings › Appearance › **Depth**. For plugins: Flat no longer
  changes `--rs-shadow-card`.
- **Dragging a tab is smoother.** The tab slides along the bar with the pointer and the others move aside for it, in
  another pane's bar too. Over a page, the area it would fill goes to the nearest edge. The Jetty's planks and pinned
  planks drag the same way.
- **The tab list button shows when it is useful**: in a pane with three tabs or more, looseleaf tabs too, whether or not
  they all fit.
- **New looseleaf tabs slide all the way open.** A second one could stop part-way, cut off at the right, and later ones
  jumped into place.
- **A tab left alone in its pane is no longer shaded at its right.** After you moved the other tab to a new pane, the one left
  could fade out as if more tabs were hidden, with a tab list button beside it.
- **The Jetty opens like a blind.** It comes down from under the top bar, and rolls back up when you close it. With Reduce
  Motion on it still opens and closes at once.
- **Open Tasker** is the first button in the Tasks plank, in the accent colour like the Daily plank's *Open planner*. It opens
  every task in a tab, and was called *Open in tab*.
- **Open Flashcards** is the first button in the Flashcards plank, in the same style. It opens the study view. The timer is
  beside it, as a plain button.
- **A clearer file tree** in Trove › Files. It starts with the trove's own folder, and lines join each folder to what is in
  it, with a dot at each file. Folders have solid icons, which open with them, and bolder names, and each level is further in.
  Recent, outlines and properties have the same lines.
- **A code signing policy** is on the website: who signs Ragstone, and what a signature tells you.
  For plugins: `app.host.fromStore` is true in a copy from the Microsoft Store.

## v3.2.0

- **A new tab is a list of things to open or make**: New note, New database, Today's note, Planner, Tasks and Find a note, in
  the middle of the page, each with its shortcut. The keyboard is on the first: ↑ ↓ move through the list and Enter opens a
  choice. The list keeps up when you change a shortcut or turn a plugin on or off. Close and Open the Jetty are no longer
  there: use the tab's × or ⌘W, and the Jetty's button at the top of the window.
  For plugins: `app.on('commands-changed')` tells you that a command was added or removed.

## v3.1.0

- **Ragstone Light is greener.** Its bars, buttons and settings list are a soft moss green in place of grey stone. Notes
  stay near-white, and text is still at high contrast.
- **Choose raised or flat.** Settings › Appearance › **Depth**: *Raised* (as in 3.0.0) lifts buttons, sets text fields in
  and gives boxes a soft shadow; *Flat* draws them with lines alone, as before. It works with every palette.
  For plugins: Flat sets `--rs-shadow-raised`, `--rs-shadow-sunken` and `--rs-shadow-card` to `none`, so use each as a
  whole `box-shadow`, not in a list with others.

## v3.0.0

- **Reedlight is now Ragstone.** The app has a new name, a new icon (a `#` carved in stone) and a new website. The
  Jetty, planks and troves keep their names. Ragstone starts fresh, as a new app: it does not read Reedlight's
  settings, a trove's `.reedlight` folder, or notes Reedlight locked. **Unlock your locked notes in Reedlight before you
  move**, then follow *Moving from Reedlight* on the website.
  For plugins: import from `@ragstone/api`; the bridge is `window.ragstone`; CSS tokens are `--rs-*`; a trove's settings are in `.ragstone/`.
- **Planks are planks again.** The first beta called them slabs. If you used it, arrange your planks again: that beta kept
  them in a file Ragstone no longer reads (`.ragstone/slabs.json`).
- **New default colours, Ragstone Light and Ragstone Dark**: near-white limestone or deep slate, with moss green for links
  and the accent. Text has high contrast (over 15:1), and the bars stand clearly apart from the notes. Plain Light and Plain Dark are still there, under Settings › Appearance. Reedlight Day, Night and Young are now
  Reeds Day, Reeds Night and Reeds Young.
- **Buttons look like buttons.** Things you press are slightly raised, things you type in are slightly set in, and the
  properties table, database tables and popups stand out from the page behind them. This is the same in every palette.
  For plugins: `--rs-shadow-raised`, `--rs-shadow-sunken` and `--rs-shadow-card`; a button drawn flat needs
  `box-shadow: none`.
- **An old copy says so.** Ragstone never goes online, so it can't tell you about a new version. On a computer, a copy
  more than 45 days old now says when it starts, and under Settings › About, that a newer one may have security fixes.
- **Links open in a new tab.** Following a link no longer replaces the note you were reading: the note opens in a new tab,
  or in the tab already showing it. Turn off **Open links in a new tab** in Settings › Files and links to have it as
  before. On a phone nothing changes: links open in the same tab, and Back returns.
- **Callouts.** A quote that starts `> [!tip] Water early` is drawn as a coloured box with a heading, as you write and in
  reading view. The kinds are note, tip, question, warning, danger, example and quote, written as in Obsidian.
  Type **/callout** to start one.
- **A new tab offers more.** Beside New note and Go to file are New database, Today, Planner and Tasks, for the plugins
  that are on.
- **AGLC4: the pages and the note scroll together.** Scroll either one and the other keeps to the same paragraph.
- **AGLC4: adding a footnote can no longer spoil another.** With the cursor in a footnote, or beside code or a `%%`
  comment that is not closed, it could split that footnote or leave a stray number behind. It now says why it can't.
- **AGLC4: two fixes no longer take out a letter or a comma.** Fixing “et al.,” also removed the comma, and spacing out
  “word…” also removed the letter before the dots.
- **AGLC4: numbered lists in Word start from the number you wrote.** A list with blank lines between its items was
  numbered 1, 1, 1.
- **AGLC4: importing Word text that looks like Markdown** (`[[`, `^[`, a line with only `#` or `---`) keeps it as text.
  For plugins: `parseCallout` and `CALLOUT_KINDS`; `openLinkText` without `newLeaf` now follows the new setting.
- **The guide is in plainer language**, on the website and in the example trove, with shorter sentences and more tables.
- **How to report a security problem**, and which versions get fixes, are in `SECURITY.md`.
- **PDFs are read apart from your notes.** The part of Ragstone that reads a PDF now runs on its own, with no way to your
  notes, the clipboard or the network, so a harmful PDF has much less to reach. One that never finishes loading no longer
  stops the app: close its tab.
- **Word documents are checked before they are imported.** One that is damaged, or built to fill the computer's memory, is
  refused with a message. Both citation plugins now read Word files the same way.
  For plugins: `readWordPackage` and `parseWordXml` open a `.docx` file with these limits (`WORD_LIMITS`).
- **A note made to be slow no longer holds up opening a trove.** Text such as thousands of open brackets in a row could
  freeze the app for minutes each time.
- **A tab closed while its file is still opening stays closed.** It used to become the active one, which on iPhone left the
  note blank.
- **AGLC4: the explanation of a citation problem is easy to read again.** Since 2.5 its text and buttons had run together,
  with no space around them.
- **AGLC4: the paragraph guide and heading numbers look like themselves again.** The guide above the paragraph you are
  writing has its line, spacing and quieter text back, and heading numbers in the editor are faint, as they were before 2.5.

## v2.13.2

- **The installers now carry Electron 45.8.2.** Since 2.12.1 they were meant to, but were still packaged with 45.7.0, so
  they missed the security fixes that version announced. A test now keeps the two the same.

## v2.13.1

- **The privacy policy is in the app**, under Settings › About. It says what it always has: Reedlight collects no data.
- **Add property straight after changing another keeps its new row.** The keyboard could jump back to the property just
  changed, and the new row was lost, mostly just after the app had started.
- **The iPhone app is for the iPhone only**, for its first public version. An iPad can still run it, as an iPhone app; one
  made for the iPad comes later.
- **Reedlight now calls itself an alpha**, not a beta, on its website and in its README. It is an early version and changes
  quickly, so keep a backup of your notes. Nothing about the app or its version numbers changes with this.

## v2.13.0

- **Every task in a tab, as a list or a board.** Open it with **Open in tab** in the Tasks plank, `/tasks` in a note, or
  ⌥⌘K (Ctrl+Alt+K on Windows and Linux). **List** groups open tasks by when they are due; **Board** has a column each for To
  do, Under way, Done and Cancelled, and dragging a card (or ⌥← ⌥→) changes the task's box in its note. Due dates and
  priorities are changed in place, ⌘Z takes a change back, and Filter, Group and Sort work as in a database. The board
  shows tasks done in the last 14 days; take its filter off to see every finished and cancelled one. The Database plugin
  draws the tab, so it has to be on.
- **Databases: the keyboard stays with its row.** When a change moved the row to another group or out of the view, the
  keyboard was left nowhere; it now goes with the row, or to the one that took its place.
  For plugins: `createDataView` draws another plugin's rows as a database's table or board (`DataViewSource`).

## v2.12.6

- **Smoother tabs.** Switching tabs, the frame around the open tab glides to the one you chose, and closing, opening and
  dragging tabs all move at one speed. Corners are a little rounder and the lines lighter, the line under the tabs softens
  away from the open tab, long titles fade out instead of ending in "…", and the × is fainter on tabs that are not open.
  The Jetty's planks match. With Reduce Motion on, nothing glides.
  For plugins: a tab's frame is now its `.tab-frame` element, not the tab's own border and background.
- **Dragging a tab along its bar no longer tiles by mistake.** Most of the tab bar's height counted as the window's top
  edge. Now the whole bar moves the tab, and so does straying a little below it; drag clearly down into a note to tile.
- **The Daily plank's calendar carries on past the end of a week.** ← and → go to the day before or after, on into the
  last or next week or month, as in the Daily Planner's own calendar. They used to stop, or leave the calendar.
  The one-week strip in a narrow sidebar is no longer empty after changing month.

## v2.12.5

- **The website and the example trove say that each trove opens in its own window** on a computer, as it has since 2.12.0.
  The app itself is the same as 2.12.4.

## v2.12.4

- **Daily Planner: moving a task quickly no longer copies it.** Pressing ⌥ and an arrow (Alt on Windows and Linux) twice in
  quick succession, or double-clicking the arrow that moves a task to the next day, could leave copies on other days.

## v2.12.3

- **iPhone and iPad: WebRTC is blocked.** WebRTC, which web pages use for calls, went round the rules that keep the
  app offline. Reedlight never used it. It is now removed from every page in the app; on computers it has been blocked since
  2.11.0. Nothing else has changed, so the version for computers is the same as 2.12.2.

## v2.12.2

- **A note can no longer be written to make Reedlight hang.** Some unusual text, such as very deeply nested brackets or
  pictures, could take a very long time to show in reading view. This is a security fix in the Markdown library
  (markdown-it 15.2.1), which also reads some rare cases of links and headings more correctly.
- **Fixes in the editor.** A change at the very end of a note no longer sometimes adds a blank line. On the iPhone and iPad,
  scrolling holds its place better, and the selection handles are hidden while the editor is not in use.

## v2.12.1

- **Security fixes from Electron and Chromium.** Reedlight now runs on Electron 45.8.2, which brings fixes to the parts
  that draw pages, run code and show PDFs and pictures. Nothing in Reedlight itself has changed, but update if you open
  files that come from other people.

## v2.12.0

- **Each trove opens in its own window.** Choose one with **⇧⌘O** and it opens beside the one you have, so you can work in
  both; choosing one that is open brings its window forward. Reedlight opens the troves you had open when you quit.
- **Troves are kept apart.** Each window can reach only its own trove's files, and what a plugin stores in one trove cannot
  be read in another. In a trove with restricted mode off, Reedlight asks before anything there changes a setting that
  all your troves share, such as the Jetty's key or your trove templates.
- **Opening Reedlight again shows the window you have**, where on Windows and Linux it started a second copy.
- **Restarting for a new title bar saves first.** *Restart* in the settings now waits for open notes to be saved.
- **Any column can come first in a database.** Drag a column's heading to the front of a table (or choose *Move left*
  from its menu) and it becomes the column that stays in view as the table scrolls sideways; the notes' names were
  fixed there before, and can now be moved too. It works the same in a database shown in a note.

## v2.11.0

- **Restricted mode: only the built-in plugins run.** It is on by default, in every trove on every device. To use a plugin
  kept in a trove, turn it off in **Settings → Plugins** with that trove open; your other troves stay restricted. If you
  use plugins of your own, they are off after this update until you do.
- **Plugins are approved one at a time.** With restricted mode off, Reedlight asks before it runs each plugin kept in a
  trove, and asks again if the plugin's files change. Before, trusting a trove let any plugin in it run, including one
  added or changed later.
- **A plugin can no longer get online through WebRTC.** Ordinary requests were always blocked, but these connections took
  another way out. They are now blocked too.
- **A plugin cannot follow you into another trove.** When you switched troves, the old page, with any plugin running in
  it, could reach the new trove's notes until it had closed, and could hold itself open. Now no trove is open until the
  old page is gone.

## v2.10.1

- **Add property stays when the last property is removed.** Deleting every property of a note took **+ Add property**
  away with them. It now shows under the title again, as in a note that never had any.
- **Add property in the / menu.** Type **/property** anywhere in a note to add a property to it: the name is ready to
  type, at the top of the note.

## v2.10.0

- **Drawing time blocks on the iPhone.** In the Daily Planner, a swipe down the hours now scrolls them, and holding a
  finger still for a moment, then dragging, draws a time block, as in a calendar. A touch the system takes over part
  way draws nothing, where it used to leave a block. Tapping an hour or drawing a block fills in the times without
  bringing up the keyboard over them; tap the title to type it. The new-block form stays in sight at the top of the
  Schedule while the hours scroll. A mouse draws by dragging as before.
- **Carry over finds yesterday's tasks.** Carrying over unfinished tasks could find none when yesterday's note had
  only just been written, as the planner had not looked at it yet; it now catches up first.
- **The Flashcards keys work on the iPhone.** A key pressed while nothing in particular had the keyboard (the
  iPhone's hardware keyboard, or a key just after a tap) raised an error and did nothing in a study session.
- **No error for a note deleted at once.** A note made and removed straight away (by a plugin, or by iCloud) no longer
  logs "Could not index a note".
- **Settings fill the iPhone's screen when they open.** They opened with the search box chosen, which brought up the
  keyboard over half of them. On a touch screen they now open on the current section's tab, with no keyboard; tap the
  search box to search. A computer still opens on the search box.
- **The / menu stays above the iPhone keyboard.** At the foot of a note, the slash menu opened partly under the
  on-screen keyboard, so its last commands could not be reached until the keyboard was put away. It now fits in what
  the keyboard leaves, on whichever side of the cursor has more room, and follows the keyboard as it comes and goes.
  The same goes for every list that pops up as you type, such as [[ links.
- **The smoke test no longer stalls on a busy Mac.** Its window is never shown, so Chromium treated the page as
  hidden and gave it less time; with other work running it got none and the run stopped part-way. Test runs now keep
  the page at full priority. Nothing changes in the app itself.

## v2.9.0

- **Start the day in the planner.** Daily Planner's new *Open when the trove opens* setting opens today's daily note,
  the planner, or both, beside the tabs you had open; with both, the note has the keyboard.
- **A pane left alone takes the whole room again.** When the panes beside it close, the pane left keeps no share
  of the old row, so the next pane made beside it gets half the window rather than most of it.
- **No row inside a row after dropping along the window's edge.** A tab dropped along the top or side of the
  window no longer leaves a column inside a column (or a row inside a row) when the panes it wrapped fold away,
  and with one pane open it simply turns the main area rather than wrapping the pane.
- **A tab moved into a new pane takes half the room, as splitting does.** Moving a tab with the keys to a side
  with no pane makes one there from half the pane it left, rather than an even share of the whole row; a tab
  dropped on a pane's edge, across its split, is drawn at its proper size at once.

## v2.8.1

- **Docked planks' tab bar has its line again.** A plank docked at the side of the window shows the line along the
  foot of its tabs, as the Jetty does.

## v2.8.0

- **New default look: Plain Light and Plain Dark.** A white page with near-black text, and a very dark grey with
  near-white text, both at high contrast with a green accent; bold, italic and headings stay in the text's colour.
  Plain Light's tab strips and bars are all but white. Your palette is kept if you chose one.
- **The Jetty and popups follow the mode.** They are light in light mode and dark in dark mode. Settings →
  Appearance → *Jetty and popups in light mode* and *in dark mode* change either.
- **Shortcut keys look the same everywhere**: one quiet keycap in the Jetty, menus, suggestions, prompts and on the
  Jetty button, easy to read on a highlighted row too. The Jetty's counts and badges are clearer.
- **Highlighted rows no longer touch.** A row's hover and selection stop a little short of its top and bottom, in the
  Jetty, menus, suggestion lists and AGLC4's history.
- **Headings and quotes hide their marks until the caret reaches them.** `#` and `>` now show only with the caret
  beside them, as `**`, `*`, `~~`, `` ` ``, `==` and `[[ ]]` already did, so a heading reads as a heading while you
  write it.

## v2.7.0

- **The keyboard reaches everything a click does.** The Daily Planner's drags have keys: ⌥ and the arrows move a
  time block a quarter hour (⇧ for its end) or a day, a task up and down its list or to another day, and in Week a
  day or a week. Pane dividers and the Jetty's edge resize with the arrows. The status bar's buttons take the keyboard
  (Tab, ← →, Enter). ⌥← ⌥→ move a plank's tab and a looseleaf page. **Preview the link at the cursor** shows a link's
  preview without the mouse. A new check fails the build if a button, tab or resize edge appears that the keyboard
  cannot reach.
- **The icon's reeds are bolder and brighter**: heavier stems and seed heads, a little larger, in a brighter green,
  their stems apart at the foot; on macOS, Windows, Linux, the iPhone and the website.

## v2.6.0

- **The arrows reach the tab bar's buttons.** ← → go along the tabs and on to New tab and the tab list. In looseleaf
  tabs the spines are the tabs: ↑ from a page's Back goes to its spine, ← → move along the spines and on to New tab,
  ↑ from any spine goes to New tab, and ↓ goes into the spine's page.
- **The Jetty sidebar, folded away, shows its planks.** The narrow strip at the window's edge has a button for each
  plank under the expand button; click one to open the sidebar at that plank. From the keyboard, ↑ from a tab, or ← past
  the first tab or spine beside it (→ for a right sidebar), goes to the strip, ↑ ↓ move along it, Enter opens a plank and → goes back.
- **Reedlight Day's chrome is lighter**: the tab strips, the bottom bar and the settings list are a paler spring green,
  in the app and on the website.
- **Headings in ordinary notes no longer have letters beside them.** AGLC4's faint I, A, 1 and Bluebook's I. A. 1.
  show only in assignments (the note's "aglc" or "bluebook" property ticked) or notes that choose their heading style
  themselves; a daily note's "Schedule" and "Tasks" stay bare. Export and the page preview are unchanged.
- **The Daily Planner shows every task state.** Under way, cancelled, moved on and the rest are drawn as notes draw
  them, in the planner and the Daily plank, and a click moves a task on as it does in a note: to do, done, under way,
  cancelled, and round again.
- **The icon's reeds are larger**, filling the tile, with heavier stems and heads: on macOS, Windows, Linux, the
  iPhone and the website.
- **Draw and resize time blocks in the Daily Planner.** Drag down the hours to draw a block (the form takes its times,
  ready for a title), and drag a block's top or bottom edge to change when it starts or ends, to the quarter hour.
- **The Daily Planner is white, as note pages are**, rather than tinted; its cards stand out by their lines.
- **Drag tasks and time blocks in the Daily Planner.** Onto the hours in Day to schedule them, to the quarter hour
  (a faint box shows the time); into the tasks to take a block off the schedule or to put tasks in order; to another
  day in Week or Month; and to next week or another month by holding over ‹ or › until the page turns. Tasks kept in
  other notes have their date changed where they are.
- **Looseleaf's sideways scrollbar lies over the foot of the pages.** The spines and pages now reach the bottom of
  the pane, with a thin scrollbar drawn over them (drag it, or click beside it to move a page), rather than a strip
  that cut off the bottom of every spine.

## v2.5.0

- **Pointing at a task in the Daily Planner is calm.** Its row lights up once, quietly; the text no longer gets a
  box of its own inside the row or turns blue, and clicking it no longer slides the text to the right before its
  note opens. Tasks in the Week view light up the same way.
- **Footnotes are written in the Cite plank.** **Insert footnote** (⌥⌘F; Win+Alt+F on Windows, Super+Alt+F on
  Linux), the / menu's *Footnote*, the iPhone keyboard bar's Footnote button and a PDF's *Quote with footnote* now
  open the Jetty's Cite plank with the keyboard on the kinds of source: choose one, fill it in, press Enter, and the
  footnote goes in at your sentence as the full citation, *Ibid* or a later reference with "(n X)". **Write it
  yourself**, at the end of the list, adds an empty footnote to write in. The AGLC4 and Bluebook plugins' faint hint
  after the cursor, the list that popped up as you typed, their list of kinds after Insert footnote and the
  status bar's "next:" are gone, with their settings: a footnote you type yourself stays plain and is checked as
  before. Paragraph prompts are unchanged.
  For plugins: `app:insert-footnote` is the command to run; AGLC4's and Bluebook's `insert-footnote` are now
  `insert-blank-footnote` (no hotkey), and `cite-kind-of-source` and `suggest-next-element` are removed.
- **The Daily Planner's text fields are plain.** "Add a time block…", "+ Add task…" and the others are white like the
  page, with a quiet line that darkens a little when you click in, instead of a green fill and a green ring.
- **The Daily Planner and Pomodoro Flashcards are in reach of the arrow keys, everywhere.** In the planner and the
  study view the arrows move to the button, task, day or drop-down above, below or beside, the toolbar's too, and ↑
  from the toolbar goes to the tab; the planner's ← → still change the day while the planner itself is chosen. In the
  Jetty and pinned sidebars, a plank's arrows go by where things are: ← → along a row of chips, across the Daily
  plank's calendar (its buttons and days are now in reach), and into the column beside; ↑ ↓ down a list or a week.
  A pinned plank keeps the keyboard where it was when it is drawn again, and Space or Enter on a study button reached
  by the keyboard presses that button rather than showing the answer.
  For plugins: `ItemView.useArrowKeys()` turns this on for a view (`moveByArrows` and `nearestInDirection` do it by
  hand); in a plank, any element marked `data-jetty-item` is an item (Enter sends it `jetty-choose`), and
  `data-jetty-key` finds it again after the plank is drawn again.
- **A new icon: two bright green reeds on black.** On macOS, Windows, Linux, the iPhone and the website. Its source
  is a drawing, `docs/design/app-icon.svg`, so it stays sharp at every size.
- **The website wears Reedlight Day.** A deep leaf-green top bar, a spring-green sidebar, green links and buttons, and
  the search button in the Jetty's walnut and gold; dark mode is Reedlight Night with the icon's green.
- **Toolbars under the tab bar have room to breathe.** The Daily Planner's, Pomodoro Flashcards' and a new tab's
  buttons stand as far below the tab bar as the tabs stand below the top bar, and the docked Jetty's plank tabs line up
  with them.
- **The Study plank is now called Flashcards**, after what it lists: your decks and what is due in each, with the
  focus timer. For plugins: its id is `pomodoro-flashcards:flashcards`.
- **Clicking a task in the Daily Planner puts the cursor at the end of its text**, ready to add to it, rather than
  before its "- [ ]" (as the Tasks plank already did). Time blocks open the same way.
- **The Daily Planner opens notes in a looseleaf pane of their own.** The first task or time block you click opens in
  a new looseleaf pane beside the planner; the next ones open as tabs in that pane, and a note already open there comes
  to the front, rather than each click splitting off another pane.
- **Pointing at a tab shows a rounded shape just inside it**, the size of the open tab's frame less a little and with the tabs' own corners, rather than shading the whole tab, in every palette.
- **Hints in empty fields take the theme's colours.** The Jetty's "Search, or type …" and every other placeholder are in the palette's faint text (warm cream on Reedlight's walnut) instead of the system's plain grey.
- **The Jetty's plank tabs look like the tab bar's.** The chosen plank's tab curves out into the plank at its foot, a plank under the pointer shows a rounded shape inside its tab, and a short divider stands between the others: in the Jetty along the top, docked at a side or pinned.
- **The Study view and plank look like the Daily Planner.** The timer's Start, Skip and collapse buttons are the same buttons as Reset beside them and the planner's; Start, Show answer and the other main actions are the theme's accent button in every phase (a break turned them teal); the timer and card boxes are white with the planner's corners and no side stripe, and a running timer's box looks the same as a stopped one; Again, Hard, Good and Easy are filled and framed as the app's buttons, with their hover. In the Jetty, the Study plank's timer is its main action in the accent, as the Daily plank's Open planner is.
  For plugins: `.jetty-chip.mod-cta` marks a plank's main action; a key shown on a `mod-cta` button takes the button's colours.
- **Drop-down lists in the app's own colours.** A drop-down (in Settings, the Study view, a database's filters, the New card dialog and everywhere else) opens its list as one of the app's menus, under it, instead of the Mac's grey one: the chosen option is ticked, ↑ ↓ move, Enter or Space chooses, Escape leaves it as it was. Touch screens keep the system's picker.
  For plugins: nothing to change; a `<select>` opens this list by itself. `openSelectMenu(select)` opens it from code.
- **A new tab is ready to choose from.** Its choices (New note, Go to file, Open the Jetty, Close) are a row on the line under the tabs, and the keyboard is on the first when the tab opens: ← → move between them, Enter runs one, ↑ goes to the tab.
- **The new tab button (+) looks like a tab**: the same height, corners, divider and hover shape as a tab that is not shown.
- **The open tab flows into its note**: its bottom corners curve outward with the same radius as its top ones.
- **A new Reedlight Day.** The default light palette is fresh and green: white notes, spring-green tab strips and
  bottom bar under a deep, vivid leaf-green window header, a green accent (links, headings, bullets, ticked boxes; italics
  are teal, to stand apart from links), the note's name above its text in dark green, and a Jetty of rich walnut
  with a sharp gold. Every pairing of text and surface in it meets the app's contrast minimums as written. The palette it replaces
  is kept as **Reedlight Young** (Settings › Appearance). Reedlight Night is unchanged.
- **Every task state shows as a box in live preview and reading view.** `- [/]` (under way), `- [-]` (cancelled),
  `- [>]`, `- [<]`, `- [!]`, `- [?]`, `- [*]` and the rest were left as raw text, as only `[ ]` and `[x]` were read as
  tasks. Each now has a box with its own mark (any other character is drawn as itself), and cancelled tasks are struck
  through like done ones. Every state uses the same box, so it no longer shifts up or down as a task is ticked.
  **A click on a box cycles its state**: to do, done, under way, cancelled, and back to to do (any other state goes
  to done). AGLC4 pages and exports show ◧ for under way and ⊟ for
  cancelled. In reading view, task text now lines up exactly whatever the box. The Tasks guide lists them.
  For plugins: `taskState(ch)`, `nextTaskState(ch)`, `TASK_CYCLE` and `createTaskBox(ch, cls)` from `@reedlight/api`; the
  editor's Markdown parser reads any one-character state as a `Task` with a `TaskMarker`.

## v2.4.1

- **The Trove plank is quicker to find your way around.** Recent notes are folded into one row (Enter or a click shows
  them); the trove's name shows a **Menu** button, so it is clear it opens the trove menu; and folders in Files stay
  open or closed as you left them, rather than opening to follow the note you are in (*Show in Trove* still opens the
  way to it).
- **Drop a file anywhere in an open folder to move it there.** Dragging a file or folder over the files listed under
  an open folder moves it into that folder, as dropping on the folder's own row does; the folder and its list light
  up, and only the innermost one.

## v2.4.0

- **The Trove plank is your notes and files.** Pinned and recent notes, then every file and folder. The trove's name at
  the top (and at the bottom left of the window) opens the **trove menu**: switch trove, a new trove, the trove folder,
  refresh, locking, arranging the planks and settings. Locking and the trove's tools are no longer rows in the plank.
- **Stashes are gone.** Folders are folders: the Stashes plank and its stash and topic marks are removed, and Trove ›
  Files shows every folder. A note's header opens its folders there; notes are pinned in Trove; the Tasks plank filters
  by folder. The Legal layout is Trove, Authorities, Outline, Cite and Layout. A trove's `.reedlight/stashes.json` is
  no longer read and can be deleted.
- **The lock in the status bar does more.** A click locks or unlocks; a right-click locks or unlocks the open note,
  changes the passphrase or opens the locking settings.
- **Export as Markdown or HTML…** (with comments, properties or names you list left out) is in the note's menu and the
  Jetty's commands, rather than in the Trove plank. A folder's actions in Trove › Files lock it.
- **The AGLC4 and Bluebook status is only there for a note, and always there in one.** It shows while a note or its
  page preview has the focus, never another note's counts beside a planner, database or PDF, and in a note it always
  shows, with a tick when there is nothing to fix. Bluebook's is drawn like AGLC4's (icons and figures, not "2E 1W"),
  and both answer Enter and Space.
- **Only the pane you are working in shows Markdown at the cursor.** Notes in other panes are fully formatted, wherever
  their cursor was left.
- **One way of asking before acting.** Every confirmation has Cancel first and draws a choice that deletes, replaces or
  trusts in red; Enter gives the safe answer (Cancel when a choice is red, otherwise the main choice). Cancelling
  Bluebook's question about an edited Word file no longer leaves the export waiting.
- **The accent colour picker is one swatch everywhere**, framed like the other controls (on iPhone it was a ringed blob).
- **Each palette says where it comes from** in Settings › Appearance, in light and dark mode alike.
- **Tidier words and empty states.** Messages quote with curly quotes; Study's phases are in sentence case; a narrow
  database still says "6 notes"; the Trove plank's line is "11 notes · 4 folders" (with "Indexing…" only while it
  is); empty lists show one muted line and empty views a centred title and sentence, the same in every plugin.
- **The Daily Planner's times are in the app's font**, and timed and untimed items in Week are one size.
- **Menus, suggestions, notices, link previews and citation tooltips look like the Jetty.** Everything that pops up
  over a note takes the Jetty's colours (dark, or timber in Reedlight Day), as dialogs already did; Settings ›
  Appearance › **Jetty and popups** (was *Jetty and dialogs*) still sets them in the theme's light colours instead.
- **Keys look the same everywhere**, and menus show them: the editor's right-click menu lists ⌘B, ⌘Z, ⌘C and the
  rest beside each item, the tab bar's menu the keys for its commands, and Settings › Hotkeys shows keys as the Jetty does.
- **Reedlight's own tooltips.** Pointing at an icon button, or reaching it with the keyboard, shows its name in the
  Jetty's colours after a moment, with its key when it has one, in place of the system's plain tooltip.
- **Toolbars are on the line under the tab.** The PDF viewer, databases, the Daily Planner, Study, the AGLC4 and
  Bluebook page previews and AGLC4's version history put their buttons on the header line in one look (framed, an
  icon and a word, icons alone when the pane is narrow), in place of a title that repeated the tab and a second row,
  so what they show starts higher. Database views, the planner's Day, Week and Month, and Study's phases are one
  segmented control (←/→ move between them); Study's Reset sits beside its phases rather than among them.
- **Study shows its keys as keycaps** (Space, 1–4), and its deck badge has the app's small corners.
- **Pomodoro's right-click shows a menu** (Start or Pause, Skip, Start this phase again, Open study) instead of
  quietly starting or pausing the timer.
- **One PDF export in a citation note's menus.** In a note AGLC4 or Bluebook is on for, the plugin's PDF export
  takes the place of Reedlight's own, in the tab's menu and the editor's; their exports are offered only in their
  own notes.
- **Bluebook works as AGLC4 does**: commands named alike, a page preview that opens beside the note and closes
  again (with a **Preview** button in the bottom bar), and the same toolbar, menus and icons.
- **Plugins' colours follow every palette.** The built-in plugins take their colours only from Reedlight's own
  tokens, which the stylesheet check now insists on.
- **Footnotes are numbers everywhere.** Reading view, hover previews and embeds show a raised number, not "[1]", and
  in the editor a footnote's own line starts "1." in place of `[^1]:`, which shows only while the cursor is on it.
- **A first heading that repeats the note's name is hidden** under the title above the text, in the editor (until the
  cursor is on it) and in reading view; it stays in the file and in exports.
- **Properties and tables look alike.** Reading view's properties have the editor's kind icons, name column and
  spacing, and tables in notes have the properties box's corners.
- **The page previews show embeds, and so do their exports.** In AGLC4 and Bluebook notes, a note or section embedded
  on a line of its own is set in its place with its footnotes, and a picture is drawn at its size, in the preview and
  in Word, HTML and PDF.
- **Planks say each thing once:** no due-count badge after "9 due" in Study, and no "overdue" tag under Tasks'
  Overdue heading.
- **On iPhone the Jetty bar is timber**, as the Jetty button is on the desktop, so the sheet rises from a bar of its
  own colour.
- **For plugins:** `ask(app, { title, message, choices, cancel?, onCancel? })` (with `AskModal` and `addChoices`) for
  confirmations; a palette's `about` line; `.empty-message` and `.empty-state-container` / `-title` / `-text` for
  empty states; `ItemView.addToolbar()` with `Toolbar` and `Segments`; `keycap()`, `keyText()`,
  `MenuItem.setHotkey()`, `setTooltip()` and `app.commands.hotkeyFor(id)`; tint tokens `--rl-blue-wash`,
  `-wash-strong`, `-line`, `-line-strong`, `--rl-red-wash`, `--rl-green-wash`, and `--rl-field`; every palette has
  `--rl-blue-fill`; `Plugin.registerPdfExport(file => boolean)` for notes a plugin exports to PDF itself; `expandEmbeds()` and
  `pagePicture()` for page layouts; `PROPERTY_TYPES` now lives in `metadata`.

## v2.3.0

- **New troves start with Trove, Daily, Tasks, Properties and Layout.** The Generic layout's planks, in that order,
  with the Tasks, Daily Planner and Database plugins turned on. Files and Folders is no longer one of them (the Trove
  plank shows the same tree).
- **Database is on by default**, in new troves of either layout.
- **The Welcome note suggests the other plugins** near its top: AGLC4 or Bluebook citations, Pomodoro Flashcards and
  Whole-Tree Search, each turned on in Settings › Plugins.
- **The website features Tasks and the Daily Planner**, each with a picture.

## v2.2.0

- **A narrow window with the title bar hidden keeps clear of the window buttons.** At its narrowest the window shows the
  phone layout, which has no top bar, so a note's arrows and title sat under the macOS window buttons; a strip at the top
  now keeps them clear and moves the window.
- **A tidier daily planner.** In **Week**, titles wrap inside their day instead of spilling over the next, the seven
  days fit the pane without scrolling sideways, and a narrow pane lists the days one under another. In **Day**, time
  blocks are solid (the hour lines no longer show through them) and an hour's label gives way to the time-now label.
- **New palettes, Reedlight Day and Reedlight Night.** The app's own story: very light, crisp blue notes by day and deep
  blue water by night, blue bars and accents, and a Jetty, sidebars and dialogs of brown timber, with gold for what the
  trove holds; the Jetty button is timber too. They are the default; Crisp Light and Crisp Dark are still in Settings →
  Appearance (Light palette, Dark palette).
- **Crisp's bars have a hint of teal.** The tab strips, the top bar and the bottom bar of Crisp Light and Crisp Dark take a hint of
  teal in place of plain grey, as far from the page as before, so text on them reads as well.
- **For themes:** a palette can bring its own colours for the Jetty and dialogs (`chrome` beside `vars`, with an
  accent of its own), its own `rl-chrome`, and the Jetty button's (`rl-jetty-button`, `-fg`, `-line`, `-hover`, `-key`, `-key-rgb`); lines are
  still worked out for it.
- **A new task's text is typed after its box.** **Make or tick task** (⌘Enter, or the keyboard bar on iPhone) leaves
  the cursor after "- [ ] ", not before the dash; a cursor in the text keeps its place.
- **A note opens with the cursor after the bullet or task box under its heading.** When the line under a note's first
  heading is a list item, a task or a quote, the cursor starts where its text is typed, not before its marker.
- **Indent and Outdent on iPhone and iPad.** The bar above the keyboard has both, beside **Make or tick task**; they are
  also commands (**Indent**, **Outdent**) in the Jetty.
- **Tidier plank tabs on iPhone.** The plank row's line runs its full width, only an end that hides planks fades, and
  the tabs are taller for a finger; the chosen plank scrolls into view.

## v2.1.2

- **The Jetty button closes the Jetty when it is open.** Clicking it closed the Jetty and opened it again at once.
- **Pointing at a tab is steady.** A tab under the pointer no longer covers the tab strip's line (it looked for a moment
  like the shown tab) and lightens like everything else on the chrome; the dividers beside it give way.
- **Looseleaf tabs: the tab strip is a choice, off unless you turn it on.** The pages' spines are their tabs again;
  **Tab strip in looseleaf tabs** (Settings → Files and links) keeps a tab for each page above them. Kept, the strip
  sits over the pages, not the spines: it starts after the spines folded at the left and follows them as pages slide.
- **Light mode: controls in the dark Jetty and dialogs stay readable when tapped or pointed at.** Their hover colour was
  the light page's pale grey, under light text; on iPhone and iPad a tapped drop-down kept it.
- **Databases: group rows stop at the table's edge.** Scrolled sideways, a group's row no longer runs past the
  table's left edge into the margin.

## v2.1.1

- **iPhone and iPad: tapping no longer washes out what you tap.** Drop-downs in Settings, buttons and list items
  flashed a pale blue box when tapped that made their text hard to read; it is gone.

## v2.1.0

- **A crisper look.** Every part of the window is set apart by a clear step in colour and a firm line: the tab strips,
  the top bar and the bottom bar are a band of their own (lighter than the note in dark palettes, darker in light
  ones), and lines between panes, around boxes and around popups are easy to see. Corners are small and square-ish,
  shadows short, and secondary text and small icons are stronger. Every palette gets the same structure, worked out
  from its own colours.
- **Redesigned tabs.** The shown tab is the note's own colour and joins it, like a folder tab; every tab is the same
  width and has its close button; the panes you are not working in step back, their tabs and header in fainter text.
  The Jetty's plank row has the same tabs, and the Jetty button in the top bar is drawn as a button.
- **Looseleaf tabs keep their tab strip.** With a pane's tabs side by side (**Toggle looseleaf tabs**), the strip above
  still has a tab for each page: click one to slide that page into view.
- **Settings**: the page list and title bar are a band of their own, the page you are on has an accent bar beside it,
  and buttons and menus are filled and framed alike.
- For themes and snippets: `--rl-chrome` (the band colour), `--rl-line` (structural lines, 3:1 against the note) and
  `--rl-chrome-hover` are new; `--rl-hairline` and `--rl-border-subtle` are now worked out for every palette.

## v2.0.0

> **Upgrading from 1.x? Read [Moving to Reedlight 2](https://blursedperf.github.io/Reedlight/upgrading) first, and unlock your locked notes in 1.x before you
> install this version: Reedlight 2 cannot open notes locked by Reedlight 1.**

Reedlight 2 is a full rework of the app's insides: every part now has one name, the same in the app and in its files,
and the names left over from earlier versions are gone. Your notes are untouched, but Reedlight 2 starts fresh and
reads nothing Reedlight 1 kept about them.

- **Ponds are now troves.** A trove is the same thing, an ordinary folder of Markdown notes, so nothing needs to move:
  open each of your old ponds with **Open folder as trove…** and every note is there.
- **A fresh start for settings.** Each trove keeps its planks, stashes, plugins, themes and snippets in a new
  `.reedlight` folder, and the app keeps its own settings in a new place; Reedlight 2 does not read Reedlight 1's.
  Set them up again (themes and snippets can be moved across: see the guide), then delete the old `.fen` folders.
- **Locked notes have one new format.** Unlock notes in Reedlight 1 before upgrading, then lock them again.
- **Task Docket is now Tasks.** The plugin, its plank and its settings have the new name. Commands and search
  answer only to today's names: the Jetty, planks, stashes, troves and Tasks.
- **A new app to your system.** On Windows, uninstall Reedlight 1 before installing (otherwise you have both); on
  Linux the package is now `reedlight` (remove the old `fen` package first). On macOS, replace the app as usual.
- **Why Reedlight** on the website tells why a folder of notes is a trove: a hoard kept among the reeds.
- For plugins: import from `@reedlight/api`. The Jetty's API is `app.jetty`, `registerJettyPlank`, `JettyPlank` and
  `JettyRegistry` (were `app.docket`, `registerDocketPanel`, `DocketPanel`, `DocketRegistry`), a folder of notes is
  `app.trove`, the bridge is `window.reedlight`, CSS tokens are `--rl-*`, and a plugin's files are in
  `<trove>/.reedlight/plugins/<id>/`. The old names have no aliases: rebuild plugins made for 1.x.

## v1.16.1

- **Importing a Word document asks whether it is an AGLC4 assignment.** Say yes and the new note gets every AGLC4 property, as the AGLC4 assignment template has them (headings, bibliography, font and sizes, line spacing, page numbers, keeping footnotes together, paragraph prompts), set to the defaults with AGLC4 headings and ready to change for that assignment. Say no and it gets none, following **Use AGLC4 in** like any other note; Cancel imports nothing. Before, every import was marked as an assignment.

## v1.16.0

- **AGLC4 headings by default.** AGLC4 notes now number and format their headings in the AGLC4 hierarchy (I, A, 1, (a), (i)) unless you choose otherwise: new setups start with **Heading style** set to **AGLC4 hierarchy**, and `aglc-headings: plain` keeps one note's headings as written. If you have changed AGLC4 settings before, your saved heading style is kept.
- **AGLC4 assignment template.** A built-in template with every AGLC4 property a note can have (headings, level one, bibliography, font and sizes, line spacing, page numbers, title, keeping footnotes together, paragraph prompts), each set to the default with a comment listing the values it takes. Find it in **New note from template…**, **Insert template…**, the New note dialog and the **/** menu.
  For plugins: `Plugin.registerTemplate({ id, name, description?, content })` provides a template, offered beside the notes in the templates folder; its text uses {{title}}, {{date}}, {{time}} and {{cursor}} as a template note does. `builtinTemplates()` lists them.
- **Word documents are in Australian English.** Exported documents are marked Australian English, so Word checks spelling as an Australian essay is written ("colour", "judgement") instead of underlining it as US English.
- **Apostrophes where letters or digits are left out.** Export now writes the ’90s and ’tis with an apostrophe rather than an opening quotation mark.
- **Word import keeps more, and fails less.** Text moved with tracked changes is kept where it was moved to (it was lost), and right-to-left text is kept. Documents that keep their text somewhere other than Word's usual place now import. Symbols inserted from the Symbol or Wingdings fonts come in as the characters themselves; lists in footnotes stay lists. A password-protected or old `.doc` file gets an explanation of what to do instead of "damaged", and the notice now mentions comments and footnote tables it left out.
- **Word export always opens in Word.** Characters a Word document cannot hold, which can come in with pasted text, are left out instead of making Word refuse the file, and the notice says when embedded notes and pictures were left out.
- **A Preview button in the bottom bar.** While an AGLC4 note has the focus, **Preview** in the bottom bar shows the note's pages beside it, and hides them again; it stays highlighted while the preview is open. Following a link in the footnote pane no longer closes the note you opened there: the pane just stops being the footnote pane. The page preview follows a note opened in the same tab (a link followed, say), and when the note it shows closes it moves to another open note instead of going blank.
- **The Charter of the United Nations in the bibliography.** The Charter and the Statute of the International Court of Justice, cited by their names alone, are now listed under Treaties; before, they were left out.
- **Better first suggestion.** After an author and a title, the next-element list now leads with what that kind of source needs next (a journal article's year, a book's publication details) rather than a cross-reference to an earlier footnote.
- **The AGLC4 page preview keeps your place.** As you move through a note, the paragraph or footnote the cursor is in is marked in the margin of its page and scrolled into view; click a paragraph, a footnote number or a footnote on a page to go to it in the note. **Show or hide AGLC4 page preview** (⌥⌘P; Win+Alt+P on Windows, Super+Alt+P on Linux) now hides it too, and it always opens in a pane of its own beside the note, never over another note or beside the footnote pane. It no longer shows a note that has closed or been deleted, or one AGLC4 is off for.
- **The footnote pane is a strip, and follows its note.** It takes about a quarter of the note's height instead of half. Moving the cursor onto a footnote number in the text shows that footnote in the pane; **Jump between footnote and reference** goes to the pane and back. The pane closes when its note closes or another note opens in its place, and on Escape in a footnote you have not written anything in; **Close footnote pane** closes it at any time.
- **Read a footnote from its number.** Hovering a footnote number in an AGLC4 note shows the footnote's text and how many problems it has, with **Edit footnote** to go to it.
- **Insert footnote offers the kinds of source.** In new setups, inserting a footnote opens the list of kinds of source (a case, an Act, a report …) to fill in; Escape leaves the footnote empty. Turn it off with **Choose a kind of source for new footnotes**.
- **AGLC4 knows CCH reports.** A case in a CCH series numbered by decision rather than page (the *Aust Torts Reports*, *ATPR*, *FLC*, *EOC*, the conveyancing reports and others) is checked as AGLC4 writes it, `(1992) Aust Torts Reports ¶81-161`: a reference written as `81–161` or without its ¶ is flagged with a one-click fix, the year goes in round brackets, and the hyphen is no longer called a mistake. **Cite a kind of source** has a template for them, so there is no need to type the ¶.
- **Fewer false alarms in AGLC4 checks.** The Federal Circuit and Family Court's medium neutral citations (`[2022] FedCFamC1F 12`), the *Charter of the United Nations* cited by its title, and page numbers such as `21,195` are now accepted; a case name followed by a comma is no longer taken for a treaty.
- **Clearer AGLC4 problems, with fixes.** Mistakes that were only "unexpected text" now say what is wrong and, where they can, fix it: a comma before the year or the publication details, a missing comma before a paragraph pinpoint (`HCA 3 [81]`), `[3-5]`, `44 (2)`, a starting page given as a range, `Pt 2`, `(Justice Brennan)` and `(Brennan J.)`, `ff` and `et seq`, a short title without inverted commas, "accessed" dates after a URL, `C.L.R.`, `Cf.` and `Eg,`. When a fix explains a problem, it is no longer reported twice.
- **The AGLC4 hover box names its rule and its fix.** It shows the rule's identifier (to look up in the rules reference, or to turn off), and its button says what it will do, such as **Remove “,”** or **Fix: “¶81-161”**, instead of "Fix: remove".

## v1.15.8

- **Moving a footnote number takes its footnote with it.** In AGLC4 notes, cut and paste a footnote number, drag it, or move its line, and the footnotes are renumbered 1, 2, 3 … in reading order at once: the footnote text moves with its number, and cross-references such as (n 1) follow. Nothing changes until the number is pasted. It follows the **Renumber footnotes** setting, on by default.

## v1.15.7

- **Word limits without footnotes.** A new AGLC4 setting, **Count footnotes in the word count** (Settings › AGLC4 › Footnotes), is on by default. Turn it off and the word count in the status bar counts the text without its footnotes, in notes where AGLC4 is on; a selection is counted the same way.
- **Looseleaf tabs drag by their spines.** Drag a spine onto another to reorder the tabs, onto another pane or its edges, or to the edges of the window, as you would a tab. A tab dragged into looseleaf tabs gets a spine, and one dragged out loses it. Clicking a spine still brings its tab forward.
- **Closing a folded looseleaf tab takes one click.** Its × no longer slides the tab into view first, so the click closes it.
- **A note opens at its top.** Opening a note in a tab no longer keeps the scroll of the note that was there before.
- **Going to a picture, recording, PDF or database in a note scrolls to it.** A line holding only an embed is drawn under it, and going there (from a search result, say) did not scroll at all.
- **No warranty.** The website has a *No warranty* page, linked from every page and from the README and release notes: Reedlight is free software, provided as is.
- For plugins: `registerWordCountFilter` leaves text out of the status bar's word count; trigger `word-count-change` on the workspace when what it leaves out changes.

## v1.15.6

- **The Jetty's key is shown in the top bar.** Beside the word *Jetty* at the top of the window is the key that opens it (⌘J on a Mac, Super+J on Linux, Ctrl+P on Windows, or the one you chose in Settings → Hotkeys); it changes as soon as you choose another.
- **A pond's own plugins stay shut until you trust the pond.** Reedlight already waited for you to trust a pond before turning its plugins on; now the app also refuses to hand out their files until then, so nothing in a pond can load them another way.
- **A database formula with an unusual name no longer stops the database.** Formula names such as `constructor` or `toString` are now reported as missing formulas instead of causing an error.
- Updated the tools that build the installers.

## v1.15.5

- **Picking a looseleaf tab shows all of it.** Clicking a tab's spine, or anywhere in a tab that is partly folded away, now slides it fully into view between the spines on either side, instead of moving it only a little.

## v1.15.4

- **Opening a note from a database opens it in a new tab.** Clicking a note's name or pressing **Enter** on a row or Kanban card now leaves the database open and opens the note in a new tab; hold **⌘** (Super on Linux, Ctrl on Windows) while clicking or pressing **Enter** to open it in the same tab instead.

## v1.15.3

- **The website and GitHub project are called Reedlight.** The project is now at github.com/blursedperf/Reedlight and the website and guide at **blursedperf.github.io/Reedlight**. Links to the old GitHub address still work; bookmarks of the old website (blursedperf.github.io/fen) need updating. The Welcome note and the example pond's guide point to the new address.

## v1.15.2

- **A larger, brighter app icon on macOS and iOS.** The reeds and water now fill about 85% of the tile (they filled 70%, and looked small beside other apps in the Dock and on the Home Screen), and the icon is brighter: a lighter teal ground and glowing reeds.

## v1.15.1

- **1.15.0, with installers.** 1.15.0 was tagged but its macOS build did not finish its checks in time, so it was never published; 1.15.1 is the same app, with more time for those checks. Its changes are listed under 1.15.0.

## v1.15.0

- **The arrows reach a note's Back and Forward, its tab and the Jetty.** **↑** from a note's title goes to its **Back** button (**←** **→** to **Forward**), **↑** again to its tab, and **↑** again to the Jetty: its search field when it is open along the top, else its handle. **↓** comes back down the same way. Back and Forward take the keyboard even when greyed out with nowhere to go. A tab chosen with **Enter** or **Space** is shown with the keyboard still on the tabs, so **←** **→** go on along them and **↓** goes into the note.
- **The keyboard stays on a database's button after a menu choice.** Choosing Table or Kanban, the lines in a cell or the notes shown from Layout, a property from Group, or a column from Columns (Fields on a board) left the keyboard nowhere, so the next key did nothing. It now goes back to the button, as it did after **Esc**; the same is true of every menu in the app.
- **No more tall caret beside a database block.** A note that begins with a ```` ```base ```` block opened with a caret as tall as the whole table beside it. With the cursor just before or after a drawn block, there is now a short blinking line along the block's top or bottom edge, where typing will start a new line.

## v1.14.2

- **The arrows no longer open a note's properties as YAML.** **←** at the start of the text, or **→** and **↓** from the very top of a note, moved the cursor into the properties block and showed its raw YAML. The arrows (and Home, Page Up and the like) now step over the table: **←** at the start of the text goes to its *Add property*, as **↑** does, and **→** or **↓** from the top goes to the text. *Edit as YAML* still shows it, and the arrows move within it then.

## v1.14.1

- **Saves on Windows wait for a file another program holds.** When an antivirus scan, the search indexer or OneDrive had a note or database open for a moment, saving it (or deleting, moving or renaming it) failed with "operation not permitted" and the change was not written. Reedlight now tries again for up to about a second before giving up.

## v1.14.0

- **A database embed hides its link.** `![[Cases.base]]` stayed written above the table it shows; like a picture's, its text now shows only while the cursor is on its line. **↓** from the line above goes straight into the table, and **↑** out of it comes back to that line.
- **A database block at the start or end of a note is drawn.** A note that began with a ```` ```base ```` block (or had only properties above it) opened with the cursor at its first character, which showed the block's text, and a note that was only a block could never show the table. Just before or just after a block now counts as outside it: typing or **Enter** there starts a line of its own, **Backspace** just after it (or **Delete** just before) opens its text, and **↑** from just after it goes into the table.
- **Open any right-click menu from the keyboard.** **⇧F10** (or the menu key) opens the menu of what you're on, its first item ready: in the text, at the cursor, with spelling fixes for the word you're in; on a tab, a plank's row, a PDF or an embed, their own. A Mac keyboard had no way to these menus before, so spelling fixes and *Copy link to this page* needed a mouse.
- **The Daily planner from the keyboard.** **← →** step a day, week or month, **T** goes to today, **D W M** switch the view. The calendars are one Tab stop with the arrows moving a day or a week (into the next month as you go), **Enter** to show a day and **⌘Enter** to open its note. The hours are one Tab stop: **↑ ↓** and **Enter** to start a time block there.
- **Move a tab along its pane from the keyboard.** **⌥←** / **⌥→** on a tab moves it one place, as dragging it does; also *Move tab one place left* and *right* in the commands.
- **Resize a database column from the keyboard.** **⌥←** / **⌥→** on a heading makes it narrower or wider (with **⇧**, a smaller step); *Wider* and *Narrower* are in the heading's menu.
- **Choose PDF text from the keyboard.** **Enter** on a PDF's pages chooses the first word on the page; **⇧** and the arrows choose more (**⌥⇧** by words, **⇧↑ ⇧↓** by lines), the arrows alone move on a word, **Esc** lets go. **⌥Q** quotes it with its page, as with text chosen by the mouse.
- **A database block's text from the keyboard again.** Since the arrows went into a database in a note, its **</>** button (to show the block's text) was out of reach; it is now the toolbar's last stop for **← →**.
- **⌥← ⌥→ on a database card works on Windows and Linux.** There, Alt and the arrows are Go back and Go forward, which took them first; a card (or a tab, or a column heading) now keeps them. For plugins: an element with `data-alt-arrows` (or inside one) keeps Alt+arrow keys from the app's hotkeys.

## v1.13.2

- **A database cell shown on several lines is edited on several lines.** With **Lines in a cell** set above 1, editing a text value wraps it as it is shown, the field growing as you type, rather than squeezing it onto one line that scrolls sideways. **Enter** still saves it; a line break pasted in becomes a space, as a property's value is one line.

## v1.13.1

- **Database Filter and Sort drop-downs from the keyboard.** They close once the keyboard leaves them (Tab past, or a move into the table), as a click elsewhere already did. Inside, **← →** move along a row and **↑ ↓** between rows, as in the table, with **↑** from the top row back to the button, **↓** from the button back in, and **↓** from **Add filter** or **Then by…** closing it and going on into the notes. A choice's list opens with **Enter** or **Space**, instead of the arrows opening it on a Mac, or changing it and saving each step on Windows.
- **/database makes a database you can find.** Typing **/database** in a note asks for a name, saves `<name>.base` beside the note (in the pond like any other file) and embeds it, with the keyboard on its **Filter** button rather than below every row. **New database** in the Jetty asks for a name too, instead of making *Untitled database*. The old block written into the note is still there as **/database written in this note**, and starts on **Filter** as well.

## v1.13.0

- **Arrow into a database in a note.** **↓** on the line above a database in a note (a `![[…base]]` embed or a ```` ```base ```` block) goes to its toolbar, and **↑** on the line below goes to its last row; **↑** from the toolbar or **↓** from the last row brings you back to the text. Before, the arrows went past an embed, or opened the block's YAML. For plugins: ↑ and ↓ send a cancellable `fen-enter` event (`detail.from`: `above` or `below`) to the element a code block processor or `registerEmbed` drew into; cancel it to take the keyboard, and dispatch a bubbling, cancellable `fen-leave` event (`detail.down`) to give it back.
- **Databases from the keyboard, all the way round.** On a kanban board the arrow keys move between cards (**↑ ↓** in a column, **← →** across columns) and **⌥← ⌥→** move a card to the next column, keeping you on it; the board is one Tab stop. **↑** from a table's headings or a board's top cards reaches the toolbar, where **← →** move between buttons and **↓** goes back to the notes. **⌘N** in a database adds a note to it, as its **New** button does. For plugins: plain `app:new-note` first sends a cancellable `fen-new-note` event from the focused element, so a view can make the note its own way.
- **Choose how many lines a database cell shows, and how many notes.** **Layout** in a database's toolbar now sets *Lines in a cell* (1, 2, 3 or all: long values and names wrap, ending in … after that many) and *Notes shown* (all, or the first 10, 25, 50 or 100, with the count reading *10 of 42 notes*). Both are saved in the view (`lines`, and Obsidian Bases' own `limit`).
- **Add a note from a database.** **New** in a database's toolbar opens the New note box (name, template). The note goes in the folder the database's filters name, starts with the values they ask for (*court is HCA* gives it `court: HCA`, whether or not *court* is a column) and an empty property for each column, and appears as a row with its first empty value ready to fill in, without opening the note. For plugins: the `app:new-note` command takes a `note` argument (`title`, `properties`, `open: false`, `onCreate(file, isNew)`).
- **Databases leave room for their other columns.** Long note names took most of the table, leaving a narrow strip to scroll the other columns through. Names now take at most about a third of the width, cut short with …, until you resize their column.
- **Resize database columns by touch.** On an iPhone, iPad or touch screen, each column's edge shows a short bar, and the area that catches your finger is three times wider.

## v1.12.1

- **Remove a property from the keyboard.** Move to a property's name or value with the arrow keys and press **Delete** or **Backspace** to remove it; you land on the next property (or the one above, from the last). **⌘Z** (Ctrl+Z on Windows and Linux) brings it back, and puts you on it again. Removing it from its kind's menu still works.
- **Change a property's kind from the keyboard.** **←** from a property's name moves to the icon of its kind (text, list, number, checkbox, date). **Enter** opens its menu on the kind it is now; **↑ ↓** and **Enter** choose another, and you're back on the icon to carry on. **Esc** closes the menu, and **→** goes back to the name.

## v1.12.0

- **Move through properties with the arrow keys, and Enter to edit.** **↑ ↓** go from property to property (above the first to the Properties heading, where **Enter** folds them, then the title; below the last to **+ Add property**) and **← →** between a name and its value, without editing. **Enter** edits the one you're on; **Enter** again saves it and you can carry on moving (**Esc** puts it back). While editing, **↑ ↓** step a number or go through the suggestions. A new property's **Enter** still goes on to **+ Add property**, for adding several. A date or a number edited from the keyboard is saved on **Enter** (or on leaving it), so typing a date no longer loses the field after its first digit. The heading, each name and value, and **+ Add property** show where you are with one look: an accent ring and tint across the full width.

## v1.11.4

- **↑ moves up through properties again.** Reaching a property's name or value opens the names or values used in other notes, and that list took ↑ for itself, so ↑ stayed in the field. Until you type or choose with ↓, ↑ now closes the list and moves up a row (or to the title from the first).

## v1.11.3

- **+ Add property sits under the properties.** It moved from the Properties heading to a row under the table. **Enter** in a value saves it and moves there, so **Enter** again adds another property and **↓** goes on to the note's first line. **↑** and **↓** move between the rows; from the first row, **↑** goes to the title.

## v1.11.2

- **AGLC4's explanations are readable in dark mode.** Pointing at an underlined citation showed a pale grey card whose text was nearly invisible; editor popups now take the theme's colours in light and dark mode.

## v1.11.1

- **Databases: the table's left edge shows again.** The names column, which stays put as a table scrolls sideways, covered the table's left border; the border is drawn again over it.
- **Databases in narrow panes: a view menu instead of squeezed tabs.** When a pane is too narrow for a base's view tabs, one button shows the view's name and lists the others, so no tab is cut to a sliver. The note count there shows just the number (the tooltip says "notes").
- **The Properties heading lines up with its rows**, at the left, rather than in the middle of the box.
- **Notices have a neater accent**: a short rounded bar inside the left edge, rather than a thick border bent round the corner.
- **Pages: code blocks look as they will in Word**, in Courier New with their indentation, and a table's last line is no longer cut off at the bottom.
- **Tasks keep their boxes in Pages, Word and HTML.** A task shows ☐, or ☒ once done, where a bullet would be, rather than as a plain bullet point.
- **Settings' switches follow your accent in light mode.** The dark Jetty, sidebars and dialogs had a teal accent of their own; they now take your accent colour (or the light palette's), lightened only as far as it needs to be read on the dark background.
- **Checkboxes stay in the accent colour.** Ticking or unticking a box no longer flashes the system's blue: boxes are drawn in the accent, with a tick in the colour that reads on it.

## v1.11.0

- **Fen is now Reedlight.** Another Markdown app for Apple devices is already called Fen, so the app has a new name: the light among the reeds of still water, where people once hid what they valued and the water kept it safe. Your notes, ponds, settings, locked notes and recovery key are untouched: settings stay in the same folder, and ponds in iCloud Drive stay where they are (the folder now shows as *iCloud Drive › Reedlight*). On a Mac, the new version installs as **Reedlight** in Applications: once it opens, you can delete the old **Fen** app. On Windows and Linux it replaces Fen. The installers are now named `Reedlight-…`, and the example pond is copied afresh as *Reedlight example*.
- **A larger app icon on macOS and iOS.** The reeds now fill the icon about as much as other apps' artwork fills theirs, so it no longer looks smaller than its neighbours in the Dock and on the Home Screen.
- **Kanban boards in databases.** Choose **Kanban** from the new **Layout** button in a database's toolbar to show its notes as cards, in a column for each value of a property (its *status*, if it has one; **Group** chooses another). Drag a card to another column, or right-click it and choose **Move to…**, and the note's property changes to match; ⌘Z (Ctrl+Z) undoes it. The example pond's *Assignments* database has a **Board** view.
- **Filter and Sort open as drop-downs.** In a database's toolbar, **Filter** and **Sort** now open their rows in a drop-down under the button, over the table, rather than pushing it down; the button shows how many are set. Escape, the button again, or a click elsewhere closes it. (In a database embedded in a note, they still open under the toolbar.)

## v1.10.0

- **Hover previews show while ⌘ is held, by default** (Super on Linux, Ctrl on Windows). To have them show when the mouse just rests on a link, choose *When the mouse rests on a link* for **Hover preview** in Settings › Editor; the new **Hover preview delay** sets how long it waits, from a tenth of a second to two seconds (0.45 s as before).
- **No stray preview after clicking a link to a note not made yet.** Clicking such a link while resting on it could leave a popup in the window's top-left corner saying the note "cannot embed itself". A click now cancels a preview that has not shown yet, and none shows for a link that is no longer there.

## v1.9.0

- **Databases: resize and move columns.** Drag the edge at the right of a column's heading to make it wider or narrower (a value too long for it ends in …); double-click the edge to fit the column to its values again. Drag a heading onto another to move its column, or choose **Move left** or **Move right** from the heading's menu. The names stay first. Widths are kept in the database's file as `columnSize`, as Obsidian Bases keeps them, and the order as before.

## v1.8.0

- **Databases: sort by more than one property.** A **Sort** button in a database's toolbar shows a row for each sort: *Sort by* a property and which way (A to Z, smallest or oldest first, or the reverse), *then by* another for the notes the first leaves equal. Move a sort up or down, remove it, or add another with **Then by…**. **Shift**-click a column's heading to sort by it as well; a plain click still sorts by that column alone. With more than one sort, each sorted heading shows its place. The example pond's **Books** sorts by rating, then year.

## v1.7.1

- **Outline: a heading you choose is at the top of the editor**, with its section below it. Going down a note, it used to stop at the bottom.
- **PDFs in notes: the button that shows an embed's text no longer covers the PDF's open button.** Both sit side by side in the PDF's title bar.

## v1.7.0

- **PDFs in notes.** `![[Smith v Jones.pdf]]` now shows the PDF's pages in a box in your note, while you write and in Reading view, instead of a card with its size. `#page=12` starts it at that page and `|400` sets its width; you can scroll and select text in it, and drag its corner to make it taller. Click a page, or the PDF's name above it, to open the PDF beside the note at that page (⌘-click for a new tab). The example pond's *Links and embeds* note has one.
  - For plugins: `addEmbedCreator` is exported, as `Plugin.registerEmbed` is.

## v1.6.2

- **Daily Planner: the Today button stays inside the calendar.** With another day chosen, the month's name shortens ("Dec 2026") to leave room for Today, and the button that opens the week strip shows only in narrow sidebars, where there is a strip to open.
- **The welcome note in a new pond is up to date.** It now explains templates (the Templates folder, Insert template…, New note from template…, Save as template… and `{{title}}`, `{{date}}`, `{{time}}` and `{{cursor}}`), the Jetty's `@` prefix, which plugins a Generic pond starts with (Task Docket and Daily Planner), and pond templates, and says the guide is in the example pond's Fen guide folder, which works offline.
- **The example pond's Daily plank comes second**, after Pond and before Tasks. Example ponds you have opened before are copied again with the new arrangement.
- **Databases: the notes' names stay clear while a table scrolls sideways.** The column of names stays put as the rest of the table scrolls, but a thin strip at its left let the other cells show through as they passed, and the row under the pointer let them show through the names themselves. Now the strip is covered, and a hovered or selected name keeps its background, with the row's tint laid over it. This applies in a database's own tab and in one shown in a note.

## v1.6.1

- **A test-run message that only works in test runs.** The message that ends one of Fen's own test runs (it saves a picture of the window, prints a report and quits) was taken at any time, from anything in the page, such as a plugin you have turned on. Now Fen ignores it unless it is in a test run and the message comes from its own window, so nothing can use it to quit Fen without saving or to save a picture of your notes.

## v1.6.0

- **Learn Fen offline.** The example pond (**Open example pond** in the Jetty) now has a **Fen guide** folder: the whole guide from Fen's website as notes, with its pictures, in the website's order, from *Getting started* to *Writing plugins*. Links between pages are note links, so it reads like the website without going online. Start at **Fen guide** in that folder.
- **The example pond has every plugin on.** It now shows the **Daily Planner** (daily notes for yesterday, today and tomorrow, with a schedule, tasks and an unfinished task to carry over) and **Bluebook Citations** (a US memo in *Law › United States*, with a mistake made on purpose). Bluebook is kept to that folder and AGLC4 to the rest, so each checks only its own notes. An example pond you already have is kept; opening the example again makes the new one beside it.
- **The guide covers the Daily Planner and Bluebook**, which had no pages of their own, and says correctly that AGLC4 starts off in a new pond.

## v1.5.1

- **The Title bar setting works again.** **Settings → Appearance → Title bar** was saved in the pond, where the app never looked, so choosing **System** had no effect after restarting. It's now a setting of the computer, kept in Fen's own settings for every pond, as the window is made before any pond opens. If you chose System in a pond before, Fen carries that choice across once, the next time that pond opens: restart Fen to see the system title bar.

## v1.5.0

- **The question about a pond's own plugins can't be disguised.** While Fen asks whether to trust a pond's plugins, that pond's theme and CSS snippets are switched off, so they can't hide or relabel the buttons. Only Fen itself changes which ponds are trusted, and only for the pond that is open. **Settings → Plugins** now has **Stop trusting** for a trusted pond: its own plugins turn off until you say yes again.
- **Hotkeys files can't take keys away from typing.** Hotkeys saved in a pond (or for every pond) are read back only if the Hotkeys settings could have recorded them: no plain letters, no unknown keys. A command whose saved keys are all refused keeps its default, so the Jetty key can't be removed this way.
- **Locked notes: a weakened lock file is refused.** If a pond's lock file asks for a weaker key than Fen ever makes, Fen says so and doesn't use it, rather than unlocking with it.
- **A sturdier app.** Electron 45.7.0, with Chromium's latest security fixes. Fen's app can no longer be run as a plain Node program or with injected Node options, and it loads only its own checked app files. On macOS it asks for one fewer exception to the hardened runtime.
- **Privacy page:** what syncing and plugins you trust can still carry away, though Fen itself never goes online.

## v1.4.1

- **A pond's own plugins ask before they run.** Plugins kept inside a pond (in its `.fen/plugins` folder) no longer run just because the pond is opened. The first time a pond opens with plugins of its own turned on, Fen lists them and asks; **Keep them off** is the default and Fen asks again next time. Saying yes, or turning one on in **Settings → Plugins**, trusts that pond on this device. Fen's built-in plugins are not affected. Trust is kept in Fen's settings, never in the pond.
- **Files outside a pond can no longer be written through a link inside it.** On the desktop, a symbolic link in a pond pointing at a file that doesn't exist yet could be used to create that file outside the pond. Such links are now refused, as they already were on iPhone and iPad.

## v1.4.0

- **New Generic ponds start with Tasks and Daily Planner on, and open at their Welcome note.** A pond made with **New pond… › Generic** now has the Task Docket and Daily Planner plugins turned on, so its Jetty shows the **Tasks** and **Daily** planks from the start. Every new pond that gets a Welcome note opens with it showing, rather than an empty tab. Ponds you already have are unchanged.
- **A line between each property's name and its value.** The properties table now has a divider between the name and value columns, as it already had between rows.
- **↑ in Properties reaches the + button.** In a note's properties, ↑ moves to the same field in the property above, and from the first property to the header's **+**, so you can add another property without first leaving the table with Return. Number and date fields keep ↑ for stepping their value, and an open suggestion list keeps it for its choices.

## v1.3.0

- **Daily Planner visual polish.** The **Daily** plank now shows a two-column layout in the wide Jetty (sticky month calendar beside today's agenda above the fold) and a collapsible week strip in narrow sidebars; the **Daily Planner** tab trims duplicate header controls, scales its timeline with the Density setting, adds half-hour guide lines and a live current-time gutter label, distinguishes short and long time blocks with durations, tints weekends in Week and Month views, collapses Month cells cleanly in narrow panes, and updates `QuickAddModal` fields live.
- **Whole-app visual, contrast, focus and touch polish.**
  - **Dark Jetty in light mode** now resolves its own hover, selection, focus, surface, highlight and shadow tokens rather than inheriting light-mode values.
  - **Keyboard focus & overlays:** focus rings work again on widgets inside Live Preview and Find/Replace; autocomplete popups now open above Hover Preview and modals; `date` and `time` inputs match other fields; menu labels and iconless menus render cleanly; the active pane's tab shows a crisp top accent bar.
  - **Media, PDF, Properties & Tables:** fullscreen video controls stay legible in light mode and wrap cleanly in narrow panes; the PDF quote button stays opaque on hover; inverted PDF pages use the dark canvas; Reading-view tables scroll sideways when wide; Properties date pickers follow Fen's theme rather than the OS scheme.
  - **Touch, compact & dialogs:** touch view-header buttons fit without clipping, notices clear the status bar, compact Settings keeps its close button unclipped and adds edge fades on scrollable tab strips, Unlock separates *Use the recovery key…* on the left, and Welcome recent ponds truncate cleanly.
  - **Built-in plugins:** Database fixes the sticky Note Name focus highlight, follows *Table density*, and adds row hover and touch targets; Task Docket styles `@` / priority suggestion rows horizontally; AGLC4 removes the double tooltip frame, switches to contrast-safe text tokens, aligns its preview toolbar and fixes clipped table bottom borders; Pomodoro Flashcards fixes light-mode contrast and uses container queries so narrow split panes stay tidy; status bar controls gain consistent hover, touch and keyboard activation.

## v1.2.0

- **Daily Planner plugin: a Daily plank in the Jetty and a planner tab.** Turn on **Daily Planner** in **Settings → Plugins** for daily plain-Markdown notes (default `Daily/YYYY-MM-DD.md`), a **Daily** plank in the Jetty with a compact month calendar, today's note, schedule blocks, tasks and recent daily notes, and a **Daily Planner** workspace tab with **Day** (hour-by-hour time-block timeline, tasks with progress and carry-over, quick note capture and Markdown preview), **Week**, and **Month** views. Includes tasks due or scheduled across the pond and commands for navigating daily notes and carrying over unfinished tasks.

## v1.1.0

- **Notes embedded in a note show while you write.** `![[Another note]]` and `![[Another note#Heading]]` now show
  that note, or that section, below their line in the editor as they do in Reading view, and follow it as it changes;
  a link in it opens its note. An embedded section brings the footnotes it refers to, which used to show as `[^1]`.
- **Footnote references show as numbers while you write.** `[^1]` shows as a raised number, in the order the
  references come, until the cursor reaches it.
- **Bold and italics in a heading keep the heading's colour.** A case name in a heading (*Mabo*) was drawn in the
  text's colour, or green on the iPhone; it now takes the heading's.
- **Light Jetty and dialogs, if you like.** Settings → Appearance → **Jetty and dialogs** keeps them dark in light
  mode (as before), or draws them in the light palette's own colours.
- **Clearer search results and hotkeys.** A note's matching line in the Jetty reads as text, without Markdown's
  marks (`[^1]:`, `**`, `[[`); hotkeys show ↑ ↓ ← → ↩ ⌫ rather than *ArrowUp* or *Enter*, with macOS's modifiers in
  Apple's order (⌥⇧⌘↑); and while you search, the plank below is no longer shown as chosen.
- **Tidier status bar, Hotkeys and properties.** The flashcards' count says *9 cards due* (and the tasks' has an
  icon), so the two counts are told apart; Hotkeys lists its commands in shorter rows without the word *Blank*; a
  note's properties give their names the room they need (up to half the width) rather than cutting them short in a
  narrow pane; and `%%` comments are smaller and quieter, so they no longer outweigh the note.
- **Study and databases fit better.** The Study view puts the question near the top of the card, its menus read
  *All decks · 9 of 9 due* and *Due cards*, and a card's source button shows the note's name. In a narrow pane a
  database's toolbar keeps to one row (its buttons as icons, with the number of filters as a badge) and long names
  give way to the other columns.
- **Unlock names what it opens.** The dialog is now *Unlock locked notes*, says the passphrase opens every locked note
  in the pond, and has a passphrase field as wide as the dialog.
- **Words.** The AGLC4 and flashcards settings say *pond* rather than *vault*, and the Cite plank's examples say *eg*
  as AGLC4 does.

  For plugins: `formatHotkey` shows keys as symbols on macOS (↑ ↩ ⌫ ⎋ ⇥) and as words elsewhere (Up, Esc), with
  modifiers in the platform's order; the app's settings have `chromeColours` (`'dark'` or `'theme'`).

## v1.0.0

- **One click edits a database cell.** Clicking a value in a database's table opens it for editing straight away (a
  double-click is no longer needed); clicking a note's name still opens the note, and a checkbox still ticks itself.
- **Selected text in a note's fields takes the theme's colour.** Text selected while editing a database cell in a note
  (or any other field drawn in a note) was the system's blue; it is now the theme's selection colour, as everywhere
  else.

## v0.33.6

- **Databases in notes stay put while you change them.** Sorting, grouping or filtering a database written in a note
  (a ```` ```base ```` block) used to draw it afresh, losing your place and the keyboard; it now stays as it is while
  the change is saved into the block, so you can keep working in it as in a database in a pane: filter, sort, group
  and edit values.
- **Filters you build as sentences, as many as you like.** **Filter** adds a row, *Where [property] [test]
  [value]*, with tests for what the property holds: text *contains*, *starts with* or *is not*; numbers *>*, *≥*,
  *<*; dates *before*, *after*, *in the last 7 days*, *in the next 14 days* or *before today*; lists *has* or *does
  not have*; checkboxes *ticked*; a note's folder, tags and links; and *is empty* for any of them. Add more rows and
  switch **and** to **or** to show notes matching any of them. Values offer what your notes hold, and the table
  follows as you type. Filters are saved as Bases expressions, so `.base` files still read the same in Obsidian.

  For plugins: a code block processor's context has `keepDrawn(next)` in live preview: call it before rewriting
  your own block to `next`, and the editor keeps what you drew rather than drawing it afresh.

- **The Jetty's panels are now called planks, and subjects are called stashes.** Every label, menu, tooltip and
  page of the guide uses the new words: the Stashes plank lists the folders you mark as stashes and the topics
  inside them; *Arrange planks*, *New plank…* and *Show plank 1–9* replace the panel commands, and *Pin in
  Stashes* and *Show in Stashes* the Subjects ones. Searching for the old names still finds the commands, and
  nothing in your pond changes.

  For plugins: nothing changes in the API (`registerDocketPanel`, `core:subjects` and the rest keep their names);
  use *plank* and *stash* in text people read.

## v0.33.5

- **Readings and recordings open beside your note, not on top of it.** A link to a PDF or lecture recording opens
  it as a tab in the pane next to your note (or a new pane, if the note is on its own), so the note keeps its full
  width while you read or listen.
- **PDFs and recordings open where you left them.** A PDF goes back to its page and zoom, a recording to its time
  and speed, even after Fen is closed (kept per pond in `.fen/positions.json`). A link to a page or time still goes
  there, and a recording finished or barely started begins again from the start.
- **A cleaner player for lectures.** Recordings have Fen's own controls on one quiet row: play, back and forward
  5 seconds, a time bar, the speed (click to pick from 0.5× to 3×), captions, and a clock button that puts a
  timestamp link in your note, even from the recording's own tab. A recording in its own tab shows its name and the
  keys that work from your note.
- **Quote into note, right by the selection.** Select text in a PDF and a *Quote into note* button appears just
  above it; it does what ⌥Q does, quoting into your note with a link to the printed page.

  For plugins: `app.positions` (`get`, `set`) keeps where each file was left. `createPlayer()` now returns the whole
  player as `el` and the `<audio>`/`<video>` element as `media`; `app.media.use(el)` marks a player as the one in use.

- **Pond is the Jetty's first panel, in every layout.** It comes before Files and Folders in the Generic layout and
  before Authorities in the Legal one, so ⌘1 opens it (the other panels' numbers move up one). A pond whose tabs were
  never rearranged gets the new order; tabs you arranged yourself stay where you put them.
- **The Properties heading lights evenly on hover.** Pointing at it tints the whole heading, edge to edge with its
  + and </> buttons, where a grey box used to stop short of them on the right.

## v0.33.4

- **A roomier Jetty.** Its lists no longer read as one block of text: rows are taller (30 px, or 26 and 34 in
  the compact and spacious densities), with more space between a row's icon, name and details; groups stand
  further apart under taller titles; counts such as "12×" sit in their own quiet pill; and the tabs, filters and
  panels have more room around them.
- **The Jetty comes down further: 70% of the window's height**, so its roomier lists show more at once. A height
  you chose by dragging or with Ctrl+Alt+↑/↓ is kept.

- **Cite copies each citation formatted, and lists every source in Authorities.md.** A citation built in the
  Jetty's Cite panel is copied as well as inserted: pasted into a word processor its case names and titles are in
  italics, and into a plain field it is the words without asterisks. **Copy** beside Insert copies it without
  changing the note. Every source cited goes in *Authorities.md* at the top of the pond: Cases, Legislation,
  Treaties and Secondary sources, alphabetical, each once, with the notes citing it. Lines you add yourself are
  kept. (On iPhone and iPad the citation is copied as plain words for now.)

  For plugins: `addToAuthorities`, `authorityGroup`, `citationHtml`, `citationText` and `AUTHORITIES_FILE` from
  `@fen/api`; the host's clipboard has an optional `writeRich(html, text)`.

## v0.33.3

0.33.2 was tagged but never built: its changes are here, with a fix found while releasing it.

- **A database keeps a change made straight after another.** Grouping a table and then adding a filter (or any two
  changes in quick succession) could lose the second: reading back the first save while the second was still being
  written undid it. The view now knows its own saves and ignores them.

- **Edit a note in its hover preview.** Click in a hover preview's text, or its pencil, and the note itself opens
  there, with everything a note's pane has: properties, the / menu, spelling, footnotes. It saves as you type,
  stays in step with the note if it is open in a pane, and stays open until Esc or a click elsewhere; then the pane
  you were in is active again. Drag its header to move it, drag its corner to resize it, or open the note in a pane.
  A link's section is named in the header.

  For plugins: `workspace.createFloatingLeaf()` makes a pane outside the layout (the caller puts its `containerEl`
  in the page; it goes when detached). `workspace.floatingLeaves` lists them; `iterateAllLeaves` and
  `getLeavesOfType` include them after the layout's own, and they are never saved in the layout or chosen to open
  a note in.

- **A database's names stay put from the first pixel.** Scrolling a table sideways no longer nudges the Name column
  to the left before it holds still: it stays exactly where it starts, and the cells pass under it.

## v0.33.1

- **AGLC4 checks the New South Wales Law Reports' brackets by year.** The NSWLR ran by year until 1981 and by
  volume from 1982, so `[1976] 2 NSWLR 72` and `(1987) 13 NSWLR 162` are right, and `[1987] 13 NSWLR 162` is now
  marked, with a fix to round brackets (and the other way for a volume before 1982).
- **A welcome note in every new pond.** A new pond starts with *Welcome*, a note on how to use Fen with working
  examples to edit and try: the Jetty and its prefixes, headings, text, lists, tasks, tables, links, footnotes, the
  / menu, properties of every kind, and a database. A folder that already has notes is left as it is.
- **A new example pond.** **Open example pond** now has a working example of every part of Fen, in a term of study
  notes rather than law alone: Biology and History subjects with topic notes, a lecture recording, a PDF reading and
  a revision outline; a reading list of books; assignments; tasks; flashcards; templates; a note to try locking; and
  databases of books and assignments, also embedded in notes. A **Law** section shows the legal tools: case briefs
  that make their own flashcards, a database of cases, and an essay whose AGLC4 citations are checked. Its **Start
  here** note is a tour and a checklist, a row for each part of Fen with what should happen, for trying it out or
  checking it after an update. Its dates are set from the day you first open it. An example you already have (such
  as a *Quire example* from before the rename) is left as it is, and the new one is copied beside it.
- **Database tables keep list chips whole**, wrapping whole chips rather than the words inside one, and show dates
  the same way everywhere (9 Dec 2026).
- **Databases from the slash menu.** With the Database plugin on, type **/database** in a note to insert a
  ```` ```base ```` block showing the notes in the note's folder, or **/embed a database** to choose one of your
  `.base` files and embed it.

## v0.33.0

- **Databases in notes.** `![[Cases.base]]` shows a database in a note (`![[Cases.base#View]]` a view of it, with an
  Open button), and a ```` ```base ```` block holds a database written in the note itself, as in Obsidian. Both
  filter, group, sort and edit values as a database in a pane does, in live preview and the reading view; a change to
  the view is saved to the file, or into the block.
  For plugins: `registerMarkdownCodeBlockProcessor(language, handler)` draws fenced blocks in a language of yours (in
  the reading view, and in live preview while the cursor is outside the block), and `registerEmbed(extensions,
  create)` draws `![[file]]` embeds of your file types in both views.
- **The Properties panel in the Jetty.** With the Database plugin on, a **Properties** panel lists every property your
  notes use, by kind, with how many notes use each. Open a property for its values and their counts, a value for its
  notes and their folders; → on a property makes a database of it, grouped by its values.
- **Lists edited as chips in a database.** A list cell edits as a note's properties do: Enter or a comma adds an item,
  suggestions offer the ones your notes already use, Backspace or × removes one, Esc puts the list back.
- **Edit properties in a database's table.** Arrow keys move between cells; **Enter** edits one in place (or just
  start typing), **Tab** keeps it and moves on, **Esc** puts it back. Lists are edited as comma-separated items, dates
  with a picker; **Space** ticks a checkbox, **Delete** clears a value, **⌘Z** undoes the last change in the table, and
  **Enter** on a name opens the note. Only the property changed is rewritten in the note.
  For plugins: `fileManager.processFrontMatter` now rewrites only the properties your function changed (the rest keep
  their order, quoting and comments) and throws, changing nothing, when a note's properties are not valid YAML (it
  used to replace them). `updateFrontMatter(text, fn)` does the same to text.
- **Databases: your notes in a table, by their properties.** The new built-in **Database** plugin (turn it on in
  Settings › Plugins) opens `.base` files as a table of notes, a column per property. **Filter** to a folder or to a
  property's value, **Group** by folder or by any property (a list's items each get a group), choose **Columns** by
  kind, and choose a heading to sort. Every change is saved to the file, which is the same format as Obsidian's
  Bases; filters can be written by hand (`court == "HCA"`, `topics.contains("duty")`, `due < today()`). **New
  database** in the Jetty makes one, and databases are found in the Jetty's search.
  For plugins: `propertyType`, `formatPropertyDate`, `PropertyType` and `PROPERTY_TYPES` are exported from `@fen/api`.
- **Choose a new property's kind as you add it.** After naming a property no note uses yet, a row of kinds (text,
  list, number, checkbox, date) follows the name, with a guess from the name already chosen ("due" a date, "tags" a
  list, "word count" a number). **← →** move, **Enter** or a click takes it, **Esc** returns to the name. A name other
  notes already use keeps its kind and skips the step.
- **Add property, at the top of every note, from the keyboard.** A note without properties shows a quiet
  **+ Add property** under its title. **↑** on a note's first line reaches it (or the **+** in the Properties heading,
  when the note has some), as does **↓** from the title; **Enter** adds a property, **↓** or **Esc** goes back to the
  text. Both now show clearly when focused.
- **Table handles stay on the table's edge while you drag.** Pressing a row or column handle used to nudge it into
  the cell beside it; it now stays put on the border.

## v0.32.8

- **Better handles for moving table rows and columns.** The handles on a table's top and left edges are clear grip
  icons, square like the tables, and easier to catch. Dragging one dims the row or column that is moving and shows
  a line with square ends where it will go (none where dropping would change nothing); it now lands exactly at the
  line, where a row dragged downwards used to land one place too low. **Esc** cancels a drag, and a wide table
  scrolls sideways when a column is dragged to its edge.
- **Square tables, with a bold heading row.** Tables have square corners, and the heading row is shown by bold text
  alone: the heavier line under it is gone, so every row is divided the same way. In the editor and reading view.
- **Softer second-level headings.** In Crisp Light and Crisp Dark, H2 is a muted slate-blue beside the teal of H1
  rather than a bright royal blue, with as much contrast as before (6.4:1 and 8.4:1).
- **Sixth-level headings are no longer in capitals**, so they read smaller than fifth-level ones, as they should.
- **Smaller text and headings by default.** Notes start at 15 px (from 16), and headings step up more gently, so a
  page holds more and reads calmer. Change it under Settings → Appearance → Font size.
- **New defaults reach you.** A pond's settings file now keeps only what you changed, so later default changes
  (like this one, or 0.32.7's taller Jetty) apply where you never chose otherwise. A pond still holding the old text
  size (16) or Jetty height (35%) from before moves to the new default once.
- **The page stays put as a note grows.** When a note became long enough to scroll (pressing Enter for another list
  item, say), its scrollbar appeared and the text moved a little to the left. The scrollbar's room is now kept from
  the start, in the editor and reading view.
- **A dash under a line no longer makes it a heading.** Starting a list on the line under some text (typing `-`)
  turned that text into a big heading until you typed a space. A line of `-` or `=` now underlines a heading only
  when it is at least three long, in the editor and in reading view; `Title` over `---` is still a heading.
- **More room under headings, and no underline unless you want one.** The larger headings have more space below
  them, so a section reads as starting there. The rule under first- and second-level headings is now off; turn on
  **Underline headings** in Settings → Appearance to bring it back.
- **The Jetty's key is now ⌘J** (Super+J on Linux). J for Jetty, and Super+Shift+J (⌘⇧J) switches it between peek
  and pinned. Windows keeps Ctrl+P, as Windows holds on to the Win key's letters. A key you chose yourself in
  Settings → Hotkeys is kept.
- **A refreshed website.** The home page and a new [Why Fen](https://blursedperf.github.io/fen/why) page say what Fen
  is for: a quiet place to keep your notes, in plain files of your own, with everything one key away and nothing
  online. The guide follows the Jetty's new key, width and names.
- **Customising panels no longer flashes.** Choosing an option while arranging or customising panels used to close
  the Jetty and drop it down again; it now stays put and shows the next list, and saving redraws its tabs once.
- **Names only, in more lists.** What an option does is its tooltip in Arrange panels, Customise this panel, Switch
  pond and the new-pond templates, as it already was in the panels. A panel's tab number, a tag's note count and a
  pond's folder still show beside them.

## v0.32.7

- **The Docket is now the Jetty.** The tray of search, commands and panels is called *the Jetty* everywhere you
  read it: its handle, the status bar, settings, commands ("Open or close the Jetty", "Jetty on left"), shortcuts
  and the guide. It works exactly as before and keeps its key (⌘D); searching "Docket" still finds it. Plugins'
  panels need no change.
- **A taller, narrower Jetty.** At the top, the Jetty now comes down half the window's height (drag it up to 80%)
  and is as wide as a line of a note, centred, rather than spanning the window. **Window width** in its layout
  chooser, in Settings → Appearance → Jetty, or the command "Jetty readable or window width" spreads it edge to edge
  again. A height you've already set is kept.
- **Command rows explain themselves in a tooltip.** In the Jetty's panels, what a command does ("Markdown or HTML,
  with redaction; asks first", a layout's description, how many notes are locked) now shows when you hover the row,
  and is read out by screen readers, instead of sitting beside its name. Notes, folders and authorities still show
  their details. A saved panel's command that can't run here is greyed, with the reason in its tooltip.

## v0.32.6

- **Homebases are now ponds.** The folder of notes Fen opens is called a *pond* everywhere you read it: the Pond panel
  in the Docket, the status bar, the welcome screen, commands, settings and the guide. Nothing about your notes
  changes; shortcuts, saved panels and templates carry on as they were. Plugins can use `app.pond` (and still
  `app.homebase`), and `--pond=` opens a folder from the command line (`--homebase=` still works).
- **Shorter command names.** Every command now says what it does in as few words as stay clear: "New note" for
  "Create new note", "Close other tabs" for "Close the other tabs in this pane", "Add row above" for "Table: add a
  row above", "Zoom PDF in" for "Zoom in on the PDF". A command in the Docket is just its name, with nothing after
  it: a plugin's commands read "Insert footnote", not "AGLC4 Citations: Insert footnote · AGLC4 Citations", and a
  name says what it acts on where that is not plain ("Play or pause recording", "Sort column A→Z"). Settings ›
  Hotkeys shows each command's section beside it.
  Two plugin commands that appeared twice (Show tasks, and Pomodoro's study view) now appear once. Searching
  for a section ("table", "pdf") still finds its commands.
- **Calmer editing of properties and tables.** Editing a property no longer outlines the properties box or draws a
  ring round the field: the row you are editing is lightly tinted. Properties are simpler to
  read, with no shaded name column or heading band. A property's dropdown of earlier values (and names) now looks
  like part of the properties box: the same edges, type and row height, lined up under the field. A list's chips
  and the place to type the next one stay on one line where they fit.
- **Tables keep words whole.** No cell or row of a table is highlighted any more, pointed at or typed in (the caret
  shows where you are; a block of selected cells looks like selected text), a new table's headings start blank
  instead of "Column 1", "Column 2"…, columns are as wide as their
  text (up to a limit, then wrapping between words, never inside one: "1932" no longer splits), and a table wider than
  its pane scrolls sideways, fading at the edge it is cut at. Table headings are bold over a firmer line, without a
  shaded band, in the editor and Reading view; a table no longer adds its own gap to the blank line before it.
- **Tidier properties.** Dates read "1 Dec 2026" (click to change them with the date picker), and Reading view shows a
  checkbox, not "true". The + and </> by the Properties heading show only while you point at or edit the box. To
  remove a property, choose **Remove property** from the menu on its kind icon (the × at the end of each row is gone).
  An empty properties block (`---` then `---`) takes no room.
- **Calmer, tidier Docket panels.** Section titles are in sentence case ("Cases", "Recently used"), quieter, with
  their count beside them and a little more room above, instead of uppercase with the count at the window's far edge.
  A row's badge ("12×", "current") follows its text, details are easier to read, and titles, icons and fields line
  up at one left edge in every panel. On a wide window the lists keep a readable width. Filters and actions at the
  top of a panel ("All / Cth / Qld", "Open / Done", "Focus session") take the same shape and highlight as the
  panel tabs, and Homebase opens with the homebase's name on one plain line.
- **Selected text is the accent colour everywhere**, in notes, tables, fields, the Docket and PDFs, following an
  accent chosen in Appearance.
- **One kind of highlight for pointing, one for choosing.** Pointing at a row or tab anywhere in Fen gives the same
  light tint, and the chosen one (the keyboard's row, the open tab, the selected setting) the same stronger tint
  with an accent edge. The note you have open is no longer highlighted in the Docket's lists, only its icon; a row
  clicked with the mouse (a folder opened or closed) no longer stays highlighted, though ↑/↓ carry on from it; and
  pointing at a property chip's × no longer draws a button box around it.
- **Cite's buttons are always in view.** The citation preview and **Back** / **Insert citation** now sit together
  at the foot of the Cite panel, where they stay while the fields scroll, instead of below the panel's edge.

## v0.32.5

- **Roomier properties, with a kind for each.** Property rows are taller with larger text, and a field's focus ring
  is now drawn whole inside the box instead of half under its edge. The icon before each name shows what kind of
  value it holds (text, list, number, checkbox or date); click it to change the kind, keeping what it can ("duty,
  breach" as text becomes a list of two, and back). The kind you choose holds for that name in every note and is
  kept in `.fen/types.json`, written the way Obsidian writes its own, so the two agree.
- **Earlier values in a dropdown.** Clicking into a text or list property lists every value that property has in
  your other notes (typing narrows the list), and the ▾ at the end of the field opens the same list.
- **The cursor starts below the properties.** Opening a note, or making one from a template, puts the cursor on
  the line after its properties, or under the note's heading when one comes straight after them, so typing goes
  into the note rather than its YAML.

## v0.32.4

- **New note and new folder hints in the file tree.** The "+ New note" and "+ New folder" rows are gone from the
  Files tree (in Homebase and in custom panels). Beside the tree's heading, small **N note** and **F folder** hints
  show the keys; press them on a row, or click a hint, to make one where the highlight is (in a highlighted folder,
  beside a highlighted note, or at the top when nothing is highlighted). Drop a file on the heading to move it to the top.
- **Tidier Docket rows and properties.** Search results, commands and panel rows in the Docket are now one height, with
  their icons and names lined up, so switching between the list and a panel no longer jumps; rows end at the same
  edge whether or not the list scrolls. The Shortcuts list drops its repeated keyboard icon. Long property names are
  cut short with "…" (hover for the full name), and the properties box has the same space below it while editing as
  in Reading view.

## v0.32.3

- **Generic panels by default & general-purpose notes framing.** New homebases and freshly opened plain Markdown
  folders now start with the **Generic** panel layout (*Files and Folders*, *Homebase* and *Layout*), with **Legal**
  available as an optional preset and legal citation tools tucked away as opt-in built-in plugins. Updated app copy,
  packaging metadata, README and website accordingly.
- **More compact file tree, panel items & indentation guides.** Reduced default sidebar widths (Docket sidebar `240px`,
  pinned panel sidebar `220px`), tightened Docket panel rows to `20px` default with crisp `12px` typography and `13px`
  icons, increased hierarchy indent to `20px`, and added subtle vertical indentation guides under parent folders.
- **Compact defaults for screen real estate.** Made **Compact** the default table density, widened readable line width
  to `78ch`, and trimmed default chrome band heights and editor outer padding.
- **Compact, collapsible YAML properties.** Redesigned YAML frontmatter and live-preview/reading-view properties into a
  compact bordered card matching Fen's refresh, with each property on its own `20px` row, uniform row hover highlights,
  compact pill chips, and a hide/unhide toggle header strip.

## v0.32.2

- **Refreshed item highlights and Docket-matched modals.** Replaced the old left-border highlight stripes across Docket
  rows, sidebars, suggestions, context menus, Settings navigation, and Open Tabs with smooth rounded luminous-teal pill
  highlights (keeping text weight steady so rows never shift), highlighted the active note in the Homebase and Subjects
  panels, and unified all modals (Settings, Command Palette, Prompts, Unlock, Homebase Switcher, and more) with the
  Docket's dark slate-teal surface in light mode.

## v0.32.1

- **Appearance palette swatches and accent colour picker fix.** Fixed the colour chips under **Settings → Appearance**
  for Dark and Light palettes and the default Accent colour picker swatch so they read the new `--fen-*` palette tokens
  (with backwards-compatible `--ob-*` and `--doom-*` fallbacks for third-party palettes).
- **Updated repository links and screenshots.** Updated GitHub repository and Pages URLs to `blursedperf/fen` and
  refreshed all reference screenshots for the new Fen look.

## v0.32.0

- **Renamed to Fen, with a new app icon.** Obiterism is now **Fen**, with a glowing aqua-teal reeds icon across macOS,
  Windows, Linux, iOS, and the website. Upgrading carries your existing settings and homebases across automatically
  (`.obiterism/` and `.quire/` migrate to `.fen/`, `obiterism.json` and `quire.json` migrate to `fen.json`, and
  existing locked notes in v1/v2 formats continue opening seamlessly while new locks seal in v3). Existing plugins built
  against `@obiterism/api` or `@quire/api` and themes using `--ob-*` or `--doom-*` tokens continue working via
  compatibility shims.
- **Visual refresh: striking teal accent, dark light-mode sidebars and smooth tabs.** Refreshed **Crisp Light** and
  **Crisp Dark** with a vivid ocean / luminous aqua teal accent while keeping ultra-high-contrast editor prose (18.7:1
  light, 16.7:1 dark), gave light mode a rich deep slate-teal Docket and sidebar beside the pure-white editor, revamped
  editor and sidebar tabs into smooth floating pills in Inter, and softened chrome radii, dividers and status bar styling.
- **Cleaner chrome with a context-aware shortcuts tooltip.** Removed inline shortcut hint bars, tab number badges,
  handle keycaps and first-run banners from the chrome, and added **Show shortcuts for here** (`⌘⇧/` / `Ctrl+Shift+/`)
  to display a floating tooltip of available shortcuts tailored to what is open and where the caret or mouse sits.
- **Collapsible Docket sidebar and drag-to-pin panel sidebars.** Dock the Docket itself as a collapsible, resizable
  left or right sidebar (from the position button in the Docket header, **Settings → Appearance → Docket → Position**,
  or the *Docket: dock as left/right sidebar* commands), collapsing down to a slim edge rail when tucked away, with
  drag-and-drop panel tab reordering. While the Docket is docked at the top, you can also drag any Docket panel tab
  (such as Outline, Subjects, Authorities or Cite) to the left or right edge of the window—or right-click its tab—to pin
  it as an independent, collapsible, resizable sidebar beside your notes.
- **Refreshed website.** Updated the GitHub Pages site to match Fen's Crisp Light and Crisp Dark teal look, dark
  slate-teal docs sidebar, new icon, and updated guides.

## v0.31.1

- **Refreshed default themes (Crisp Light and Crisp Dark).** Cleaner, brighter surfaces with higher text, comment,
  border and accent contrast: Crisp Light pairs pure white and airy near-white chrome with deeper ink text (19:1),
  brighter vermilion accents and a clean sunlit highlight; Crisp Dark lifts its murky charcoal chrome into crisp
  slate with brighter text (16.4:1), clearer comments (6.4:1+) and more vivid headings and accents.

## v0.31.0

- **Built-in plugins are now opt-in by default.** New homebases start lean with no built-in plugins loaded (zero
  extra Docket tabs, plugin commands or background scanners); turn on AGLC4 Citations, Bluebook Citations, Task
  Docket, Pomodoro Flashcards or Whole-Tree Search per homebase in **Settings → Plugins**. Existing homebases keep
  the plugins you already enabled, and new built-in plugins are no longer turned on automatically.
- **Consolidated Docket note results.** Unprefixed searches now combine note title matches, heading matches and
  full-text matches into a single **Notes** group with at most one row per note (ordered direct title matches,
  then heading matches jumping straight to the heading, then full-text snippets, then weak fuzzy title matches),
  eliminating duplicate rows across separate *Notes*, *Headings* and *In notes* groups. Typing `/` still searches
  headings in the open note.
- **Refresh and nudge sync for a homebase.** New **Refresh this homebase** and **Refresh a homebase…** commands
  (also in the homebase switcher, and in the Homebase panel on Windows) let you refresh the open homebase or any
  chosen homebase without switching to it. On Windows, refreshing writes a small Windows-only marker inside
  `.obiterism/` to wake iCloud Drive's sync engine, touch-reads notes and config files to hydrate cloud placeholders,
  and rescans the open homebase for changes the file watcher missed (with one quiet follow-up rescan a few seconds
  later).

## v0.30.1

- **Windows: the arrow keys keep their place in the Docket.** With the mouse resting over the Docket, moving down
  a list with the arrow keys could jump the selection back to the row under the mouse, as the list scrolled under
  it. Lists now follow the mouse only when it moves; the same goes for the editor's suggestions, the command
  palette and suggestions in dialogs.
- **Windows: crisper note text.** Notes are now in Segoe UI on Windows, which Windows draws crisply; Inter, the
  default elsewhere, looked thin and uneven there. To keep Inter, choose it in Settings → Appearance → Text font (a
  font you had already chosen is kept).
- **Windows: a bigger icon.** The icon now fills its square on Windows, with a larger seal, so it reads in the
  taskbar and the Start menu.

## v0.30.0

- **Obiterism for Windows.** An installer for Windows 10 and 11, on most PCs (x64) and on ARM, from the
  [download page](https://blursedperf.github.io/obiterism/download) and the release. It installs for your Windows
  account, with no administrator needed, and adds Obiterism to the Start menu. The Docket is **Ctrl+P** on Windows
  (Win+D belongs to Windows), an AGLC4 footnote is **Win+Alt+F**, and other shortcuts use **Ctrl** where a Mac uses
  ⌘. The installer isn't code-signed yet, so the first time Windows may say it protected your PC: choose **More
  info**, then **Run anyway**.
- **iPhone and iPad, in testing.** The iPhone app is on TestFlight for invited testers, and is coming to the App
  Store; it needs iOS 17 or later. It opens the same homebases as your Mac, through *iCloud Drive › Obiterism*, and
  Obiterism itself still never goes online. The README has a new *iPhone and iPad* section: how to get it, choosing a
  homebase, what is made for touch and what stays on the computer.
- **The README uses the app's current names**: `@obiterism/api` and `<homebase>/.obiterism/` for themes, snippets
  and plugins, and it lists the Bluebook Citations plugin. For plugins: `@quire/api` still loads.

## v0.29.2

- **Redesigned wax-seal app icon.** Replaced the glossy red-on-tan seal with a crisp matte-satin vermilion charter seal featuring twin crimson ribbons and a high-contrast warm-gold serif **O** on clean cotton-ivory envelope paper so the icon stays sharp and unmistakable from 24 px to 1024 px across macOS, Linux, iOS, and the website.

## v0.29.1

- **Obsidian-style Live Preview tables & boundary caret fixes.**
  - **Crisp multi-line table headings & inline styles:** Removed the spurious trailing newline after `<br>` in rendered inline Markdown so multi-line headings and cells with `<br>` no longer double-space, tightened `th` line height to match headings, and styled bold, italics, inline code, links, highlights and strikethrough consistently inside Live Preview table cells.
  - **Clean caret interaction above & below tables:** Moving above a table at the very top of a note (via `↑` from the header, `←` from the top-left cell, `Enter`/`↓` from the inline title, or clicking the gap above the table) now keeps a crisp single-line caret above the table instead of trapping focus inside cell 1—pressing **Return** pushes the table down a line, and typing creates a new line above it without corrupting `|` syntax. `Backspace` directly below a table and `Delete` directly above it no longer merge prose into table pipes, `↑`/`↓` into a table preserve column position, and clicking empty padding around a table places the caret cleanly above or below it.
  - **Row & column drag handles and link/paste parity:** Hovering or editing a table reveals quiet Obsidian-style row (`⋮`) and column (`⋯`) grip handles outside the table border—click or right-click to select the whole row or column, or drag to reorder with a live drop indicator. Plain-clicking links in unfocused cells opens them directly (⌘/Ctrl+click for a new tab), pasting a Markdown table fills cells cleanly, and single-line pastes strip stray trailing newlines.
- **Tab-switching & interface polish.** Fixed the dark flash on the breadcrumb header bar when switching tabs, kept the active tab selected when closing a background tab, prevented full-width row/tab buttons from scaling down on press, kept focus rings off checkboxes/sliders, fixed the first-run Docket hint position, layered suggestion/hover popovers cleanly under peek Docket, kept keyboard-focused tab close buttons visible, stopped mouse hover from unexpectedly scrolling Docket results, eliminated drag-over flicker on folder rows, and returned focus cleanly after search result context menus.

## v0.29.0

- **Built-in Bluebook Citations plugin (21st ed.).** Enable **Bluebook Citations** in **Settings → Plugins** for full US legal citation authoring offline:
  - **Whitepages & Bluepages rule sets:** Switch globally or per-note (`bluebook-mode: whitepages | bluepages`) between academic/law review rules (roman full case names in footnotes, italicised short forms, Large & Small Caps) and practitioner court-filing/memorandum rules (italicised or underlined case names and signals, inline citation checking, and court-document citations).
  - **Live checking, auto-fixes & suggestions:** Underlines and one-click fixes for `v.`, `2d`/`3d` ordinals (`T16`), `*Id.*` (replacing `Ibid.` and removing commas), `supra` restrictions (`R 4.2`), reporter/court spacing (`R 6.1(a)`), `§`/`¶` spacing (`R 6.2(c)`), two-digit page spans (`R 3.2(a)`), Table `T6` case-name abbreviations, Table `T12` months, introductory signals, next-element suggestions, footnote tidying with `supra`/`infra` remapping, and automatic US **Table of Authorities**.
  - **Paginated preview & Word / HTML / PDF export:** Live US Letter (8.5 × 11 in, 1 in margins) and A4 paginated preview with Whitepages Small Caps and footnote carry-over, plus Word (`.docx`) export with real Word footnotes, 0.5-inch block quotes, Bluebook `I. / A. / 1. / a.` headings, optional Table of Authorities, overwrite protection, HTML/PDF export, and `.docx` import.

## v0.28.0

- **Table density setting.** Choose **Compact**, **Comfortable**, or **Spacious** under **Settings → Appearance → Type and spacing → Table density** to adjust cell padding, row height, line height and type scale in both Live Preview and Reading View tables.

## v0.27.3

- **Cleaner, simpler Markdown tables.**
  - **Refined table styling:** Rounded 1px outer borders with quiet inner hairlines in both Live Preview and Reading View, removed the dash in empty cells, replaced stacked hover tints and noisy selection borders with subtle single-layer washes, and inset the focused cell's accent ring by 1px so the outer grey border stays crisp.
  - **Removed the floating table toolbar:** Table actions stay cleanly in the right-click menu, command palette, `+` edge buttons and keyboard shortcuts, with no extra chrome above tables.
  - **Fixed trailing spaces while typing in cells:** Pressing Space at the end of a cell no longer redraws the table or strips the space.

## v0.27.2

- **Intuitive, smoother Markdown tables.**
  - **Floating table toolbar:** Editing or selecting a table shows a compact bar above it with one-click controls to align columns, move rows up/down (`Alt+↑/↓`), move columns left/right (`Alt+←/→`), sort a column naturally (`A→Z` / `Z→A`), duplicate a row, or delete rows and columns (also added to the right-click menu and command palette).
  - **Cell editing fixes:** Column alignment now updates visibly in Live Preview immediately; `/table` focuses and selects `Column 1` right inside the table; `⌘B`, `⌘I`, `⌘⇧H`, `⌘⇧X`, ``⌘` `` and mobile toolbar buttons format the selected text inside cells cleanly; `Shift+Enter` inserts `<br>` line breaks rendered in both Live Preview and Reading View; `↑`/`↓` navigate within wrapped/multi-line cells before crossing rows; clicking `+` focuses the new row or column automatically and stays visible on touch screens; pressing `Enter` on an empty trailing row cleans it up and exits below the table; and tables inside fenced code blocks or frontmatter are left untouched.
  - **Custom table sizes:** Type `/table 4x5` or `/table 4 3` in the slash menu to insert any grid size on the fly.
- **Docket panel-tab arrow navigation.** After clicking a panel tab with the mouse, `↑` now jumps up to the search input and `↓` moves down into the active panel or search results while `←`/`→` continue switching panels.

## v0.27.1

- **Polished interface across all 18 palettes.** Floating overlays (Docket in peek mode, menus, suggestions, hover
  previews, notices and the first-run hint) now have layered elevation shadows, softer hairline borders and subtle
  frosted depth; scrollbars are slimmer and theme-tinted; toggle switches, keycaps, buttons, code blocks, tables,
  frontmatter cards, empty states and welcome cards are sharper; and every animation and transition now respects
  *Reduce motion*. Fixed a hover styling bug on red warning buttons.
- **Faster typing, navigation and startup.** Cached table ranges (with an instant fast path on prose lines), skipped
  frontmatter YAML re-parsing when the cursor moves in the body, debounced spellcheck authority scans while typing,
  pre-indexed command hotkeys for O(1) lookup, made Docket row selection O(1), and debounced PDF resize re-layouts.
  Production bundles are minified and no longer load the test harness at startup.
- **Reliability and memory cleanup.** Settings saves are now atomic and serialised; file-watcher timers and stale link
  entries are cleaned up on homebase switch and rename; sibling panes no longer flash on autosave; and `ResizeObserver`
  instances, hover references and off-screen PDF page canvases are released cleanly.
- **Stricter linting and cleaner codebase.** Enabled `noUnusedLocals` and `noUnusedParameters` across all workspaces,
  unified plugin `tsconfig.json` inheritance, removed unused code and dead CSS, and added `npm run lint`.

## v0.27.0

- **PDF Find, dark pages and pinpoint quoting.** Press Ctrl/⌘F in a PDF to search across pages, toggle dark/inverted
  page colours for night reading, and quote selections with paragraph breaks preserved and judgment `[para]` pinpoints
  detected (preferring the note open beside the PDF, plus **Quote with AGLC4 footnote** in the right-click menu).
  Unlocked PDFs and `.vtt` lecture transcripts are indexed in memory for full-text search.
- **Stronger locked-note privacy.** Locked notes stay completely out of Task Docket and `[[` link suggestions, conflict
  comparisons decrypt locked copies cleanly with line-level diff highlighting, folder locking warns about unencrypted
  attachments, PDF export warns before embedding a locked note, and AGLC4 skips version-history snapshots for encrypted
  notes.
- **Keyboard, mouse and accessibility parity throughout the app.** Modals trap Tab focus and use proper dialog/combobox
  ARIA; context menus support arrow/Home/End/Enter navigation and scroll cleanly in short windows; tabs, spines,
  settings sections and icon buttons work from the keyboard. In the Docket, click the prefix pill to pick a mode, filter
  `→` actions by typing, press `Shift+Enter` or `Mod/Alt/Shift+Click` on panel rows to insert links or open in splits,
  press `←` to collapse or jump to parent folders, use `Mod+1..9` while a pinned Docket is visible, and use the Cite
  panel's visible **Insert** / **Back** buttons.
- **Everyday writing, templates and plugin workflows.** `Ctrl/⌘N` now offers built-in law scaffolds (Case brief, Statute
  section, Principle, Lecture note, Exam issue) alongside your templates; added formatting hotkeys (`Mod+Enter` tasks,
  `Mod+Shift+H` highlight, `Alt+1..6` headings), frontmatter essay word-limit budgets (`words: 3000`), `#^block` embeds
  and scroll-to-block, `Tab` completion for `[[` and `/`, `.vtt` captions on audio players, and `Mod+Click` links inside
  live-preview tables. Footnotes and case-brief fields now insert before `## Bibliography`, and AGLC4 exports read from
  open editor buffers. Task Docket adds Subject grouping/filtering and "Active note" capture; Pomodoro Flashcards
  defaults decks from Subject folders and adds Undo rating (`Z`); Whole-Tree Search matches nested heading ancestry and
  inserts `[[Note#Heading]]`.
- **Mobile & touch polish.** The keyboard toolbar keeps its dismiss button pinned on the right edge; Settings and the
  Docket sheet clear safe areas and the on-screen keyboard cleanly; split and Docket resize handles use Pointer Events
  for iPad.
- **Complete Obiterism internal rename & performance.** Internal packages (`@obiterism/*`), protocol (`obiterism://`),
  theme tokens (`--ob-*`), and config folders (`.obiterism/`, `subjects.json`, `obiterism.json`) now use the Obiterism
  name (with automatic migration from legacy config/locks and backwards-compatible `--doom-*` / `@quire/api` shims).
  Live preview comments and AGLC4 analysis are cached across prose cursor moves, and quoted phrases support 1-character
  legal tokens such as `"s 5"`.
- **For plugins:** `@obiterism/api` is the canonical API package (`@quire/api` remains aliased), `apiVersion` is
  `0.27.0`, and `obiterism-note-v2` replaces `quire-note-v1` (legacy v1 locked notes are decrypted on open).

## v0.26.14

- **Nested lists indented with Tab export correctly.** In the AGLC4 page preview, Word and HTML exports, a list item
  nested with a tab lost its bullet and became plain text, a nested number showed as ". text", and a third level
  came out one level too shallow. They now keep their markers and levels, as items nested with spaces did.
- **Menus, dialogs and the Docket move smoothly.** Menus and dialogs fade in rather than appearing in a blink, and the
  Docket lifts away when it closes as it drops in when it opens. Buttons, menu items, Docket rows and status bar items
  ease between colours on hover; a row you move to with ↑/↓ still lights at once. None of this moves with *Reduce
  motion* on.
- **Tidier Docket lists.** A list that scrolls further fades at its foot, so a row cut short reads as "more below". A
  command's keyboard shortcut now follows its name rather than sitting at the far edge of the window. While the
  Docket shows search results or commands, the panel's tab is only outlined, since the list is not that panel.
- **A clearer status bar.** AGLC4's count shows errors and warnings each with its own icon and colour (and a tick when
  there are none), and the Pomodoro timer and cards due are spaced apart instead of joined by a dot.
- **Tabs in other panes match their page.** In a pane you are not working in, the shown tab takes the colour of the band
  under it, so tab and page still read as one sheet.

## v0.26.13

- **Tabs and panes move smoothly.** A closed tab's place closes up instead of the tabs after it jumping across, a new
  tab rises into place, and a tab dragged along its bar sends the others sliding to their new places. The tab being
  dragged dims, and the drop marker and highlighted area glide from place to place and fade in and out instead of
  flickering. The tab bar glides when you switch to a tab out of view or turn a mouse wheel over it, its faded ends
  ease in and out, and looseleaf tabs slide across when you pick a spine. Dragging the divider between panes follows
  the pointer without stutter, stays lit while you drag, and shows the right cursor for panes above and below each
  other; it lights up only when the pointer rests on it. Tabs ease between colours on hover. None of this moves with
  *Reduce motion* on.
- **The shown tab opens into its page.** A thin line ran under the shown tab, cutting it off from the page below; it
  is gone, so tab and page read as one sheet.

## v0.26.12

- **Tables highlight in your accent colour, and more clearly.** The row under the pointer is tinted in the accent with
  an accent edge on its first cell, in reading view and live preview alike, and a block of selected cells (drag
  across, Shift+click, Shift+arrows) is a stronger accent tint with a thin accent outline, instead of the faint
  text-selection blue. The cell being edited keeps its accent ring, the + buttons for a new row or column light up in
  the accent on hover, and highlights fade in briefly (not with *Reduce motion* on). On a touch screen a tapped row no
  longer stays lit.

## v0.26.11

- **More tabs than fit in a pane are easier to reach.** When a pane's tabs overflow its tab bar, the mouse wheel
  scrolls the bar, the tab you switch to always scrolls fully into view, and the ends of the bar fade where tabs are
  hidden. A **tab list** button (the down arrow beside *New tab*) appears then too: it lists every tab in the pane,
  with the shown one ticked, and picking one goes to it.
- For plugins: `WorkspaceTabs` has `revealTab(leaf)`, `updateOverflow()` and `showTabList(anchor)`.

## v0.26.10

- **Delete a whole table.** With every cell of a table selected (⌘A twice in a cell, or *Select the whole table* from its
  right-click menu), Delete or ⌘X takes the table out of the note; it used to empty the cells and leave the header row.
  The table's right-click menu has *Delete table*, and the command palette has *Table: delete this table*.
- **iPhone and iPad: the Obiterism folder shows in iCloud Drive.** It was hidden, so homebases in it could only be
  reached by the folder picker or the Library folder on a Mac; it now appears in Files and Finder as *iCloud Drive ›
  Obiterism*, with the app's icon, once this version has been opened on an iPhone or iPad. (Each version now has its
  own build number, which is when iCloud picks up the folder's settings.)
- For plugins: `TableOp` has `'delete-table'`.

## v0.26.9

- **Fixed: editing a long table no longer jumps the page.** Typing in, or clearing, a cell of a table that ran past the
  top of the window could scroll the note down by the table's height.

## v0.26.8

- **Select several table cells at once.** In a table in live preview, drag across cells, Shift+click, or hold Shift
  and use the arrow keys from the edge of a cell (⌘A twice selects the whole table). Delete clears the cells; copying
  gives them as tab-separated text, which spreadsheets and other tables paste as cells; pasting cells from a
  spreadsheet fills the selection from its top left corner, adding rows and columns when it runs past the table.
  Typing replaces the first cell, and Escape goes back to editing it.
- **A right-click menu for tables.** Right-click a cell, or a selection of cells, in live preview to cut, copy, paste or
  clear them; add rows and columns around them or delete theirs; align their columns left, centre or right; or select
  the whole table.
- For plugins: `tableCellsAt(view, element)` gives the cells a right-click in a table acts on.

## v0.26.7

- **Start a new note from a template.** The New note dialog (⌘N) has a *Template* menu when your templates folder has
  any: choose one and the note starts from it, its title, date and cursor filled in. *New note from template…* opens
  the same dialog with its template chosen.

## v0.26.6

- **Obiterism's own folder in iCloud Drive.** On iPhone and iPad, *Create a new homebase* asks for a name and makes it
  in *iCloud Drive › Obiterism*, with the app's icon in Files and Finder, so it is on your Mac and your other devices
  without choosing a folder (*Choose Another Folder…* is still there). Homebases in that folder are listed on every
  iPhone, iPad and Mac signed in to the same iCloud, and the Mac offers it first for a new homebase. iCloud does the
  syncing; Obiterism itself still never goes online. The welcome screen and the website say how it works.
- **iPhone: the welcome screen fits the screen.** Its three buttons ran off both sides of a phone; they now stand one
  above the other, full width, and the screen scrolls when there is more than fits. It says notes are kept on your
  device, not your computer.

## v0.26.5

- **Fixed: a tab moved to another pane is highlighted at once.** Tiling the active tab into a new pane (from the
  keyboard, its menu or a drag) left the highlight on the old pane until another tab was chosen.
- For contributors: run from source, Obiterism keeps its settings in a separate *Obiterism Dev* folder, never the
  installed app's. `docs/DEVELOPING.md` sets out how to try changes without publishing them: from source, test
  installers of a branch, and betas (a tag such as `v0.27.0-beta.1` makes a GitHub pre-release and leaves the website
  alone). `scripts/set-version.mjs` sets the version everywhere it is written.

## v0.26.4

- **The Mac app opens without a warning.** It is now signed with a Developer ID and notarised by Apple, so there is
  no "could not verify" message and no need for Open Anyway or Terminal. The download page says so.
- **Ways to support Obiterism**, which stays free: a Support page on the website, a link on the home page and in the
  README, and a Sponsor button on GitHub, through Buy Me a Coffee and Patreon. The app itself has no such links and
  still never goes online.

## v0.26.3

- **The wax seal in the icon is orange-red**, the same colour as the app's accent, on the Mac, Linux, the iPhone and
  the website.

## v0.26.2

- **Tidier colours with the orange-red accent.** Property names, the edge of the properties and of raw YAML, the
  settings sidebar's group titles, the homebase's name over the file tree, the welcome screen, quotations and
  embedded notes now take the accent instead of pink or violet. Hovering a link or a main button deepens its colour
  instead of turning it cyan. In the default palettes, plugins' blue is blue again: AGLC4's info notes and the
  flashcards' Easy rating and long break are no longer orange-red beside the warnings, errors and other ratings.
- For plugins and themes: a palette can set `color-blue` (and `color-blue-rgb`) apart from its accent.

## v0.26.1

- **Orange-red by default.** The default palettes, Crisp Light and Crisp Dark, use an orange-red accent instead of
  blue: links, the first heading, the active tab, selections, buttons and the status bar. The other palettes keep
  their colours, and an accent colour you have chosen still wins. Checkboxes now take the accent too.
- **Warm heading colours in the default palettes**: orange-red, amber, rose, orchid, sage and stone, each level its
  own. **Coloured headings** (Settings → Appearance) turns them off, for headings in the colour of the text.
- **The website in the same colours**, on a warm paper tint.
- For plugins and themes: a palette can set its own heading colours (`h1-color` … `h6-color`); the body has the class
  `plain-headings` when coloured headings are off.

## v0.26.0

- **A new app icon**: a red wax seal stamped with an O, on an envelope, on the Mac, Linux, the iPhone and the website.
- **Upgrading by hand is now safe and tells you what changed.** Download the new version and replace the old
  one, as before. The first time the new version opens, it keeps a copy of your settings from before (the newest
  five, in a *Backups* folder beside the settings) and shows *What's new* since the version you last used. Opening
  an older copy after a newer one says so and leaves the newer version's settings as they are. *What's new* is
  also under Settings → About, with a note on how to upgrade. All of it works offline: the changelog is part of
  the app.
- **Docketeer is now called Obiterism**, because other products already use the name Docketeer (and Caselore,
  the name chosen first). An obiterism is a remark made in passing, like an *obiter dictum*. The first time
  Obiterism starts it brings across your settings (recent homebases, the last one open, app-wide hotkeys) and keeps
  using your "Docketeer example" folder. Your homebases and notes are untouched, and notes locked in Docketeer
  open as before. Installers are now named `Obiterism-…`; on Linux the package and command are `obiterism`, and
  installing it replaces the old package. On macOS, Obiterism is a new app: drag Docketeer from Applications to
  the Bin once Obiterism has opened.
  For plugins: nothing changes; the API is still `@quire/api`.

## v0.25.4

- **Stacked tabs are now called looseleaf tabs**: *Toggle looseleaf tabs* in the commands, and *Looseleaf tabs* in a
  tab's menu. Searching for "stack" still finds them, and panes set up before keep their tabs as they were.

## v0.25.3

- **AGLC4: the next element is suggested after every element, space or not.** The suggestions now open as soon as an
  element is finished, and again after the space you type next: after the case name, the year, the report series
  (`AC `), a court (`HCA `) and the comma before a pinpoint. Before, they only appeared before the space, and never
  after a series or a court.
- **AGLC4: the right elements after the year.** After a year in square brackets (`[2020]`), the suggestions offer a
  court identifier for a medium neutral citation as well as a report series and a volume; after a year in round
  brackets (`(1992)`), the volume and the report series.

## v0.25.2

- **A new app icon**: a white pen nib flying like a rocket, on a bright blue square, on the Mac, Linux, the iPhone and
  the website.

## v0.25.1

- **Pomodoro Flashcards follows your density setting.** The study view and the New card dialog now use the app's
  sizes, so Compact, Comfortable and Spacious (Settings → Appearance) tighten or open up their padding, buttons and
  line spacing like the rest of the app, and they match its corners and type. On iPhone and iPad they now use the
  phone layout as intended: the view scrolls as one page, and New card fills the screen with a Cancel / Save bar.

## v0.25.0

- **Pomodoro Flashcards, a fourth built-in plugin: flashcards from your notes, studied beside a focus timer.** Write
  cards in any note (`Question :: Answer`, `Term ::: Definition` both ways, `Q:`/`A:` blocks, `{{c1::cloze}}`
  deletions) and review them with spaced repetition: Again, Hard, Good or Easy after each card, each showing when you
  will see it next. **Your case briefs become cards too**: the text under a brief's *Facts*, *Issues*, *Held* and
  *Ratio* asks "What is the ratio of *Donoghue v Stevenson*?" and so on (and which case established a ratio). The new
  **Study panel** in the Docket starts and pauses the focus timer, lists every deck with how many cards are due
  (Enter studies it; → to cram every card), and keeps your streak; the status bar shows the timer and what is due.
  Cards in a locked note are never read: they go when it locks and come back when you unlock. In
  homebases made before this version it is turned on once.
- **Fixed: closing and deleting a note at once no longer logs an error.** AGLC4 tidies a note's footnotes as you
  leave it, and tried to read one that had just been deleted.
- For plugins: the DOM helpers `el.doc`, `el.win`, `createSvg`, `activeDocument` and `activeWindow`; the
  declarative settings types `SettingDefinition`, `SettingDefinitionGroup` and `SettingDefinitionControl`
  (`SettingDefinitionItem` is now generic over the settings key); `editorCallback` may take `view: MarkdownView`. The
  icon names `layers`, `party-popper` and `plus-with-circle` draw in Phosphor.

## v0.24.2

- **A settings gear in the status bar**, just after the homebase's name at the bottom left: click it (or press Enter
  on it) to open settings, as ⌘, does.
- **Whole-Tree Search shows its outlines in full**: each `~` result grows to fit its heading, parents, the line found
  and what is nested under it (they were cut to one row). Lines wrap instead of being cut short, and a long line is
  trimmed around the word found so there is text either side of it.

## v0.24.1

- **The Docket's empty search suggests `~`**: its hint reads “Search, or type > # / @ + ~ ?”, listing the prefixes
  plugins add (Whole-Tree Search's `~`) as well as the Docket's own.

## v0.24.0

- **Whole-Tree Search, a third built-in plugin: type `~` in the Docket to search your outlines.** Each match shows the
  heading above it, its parent item and everything nested under it, with the words marked; Enter opens the note at
  that line (Ctrl+Enter to the right, Shift+Enter inserts a link). Words can be spread down one branch: `~causation
  breach` finds "breach" under a heading or item that says "causation". Only notes containing every word are read,
  so it stays quick in a big homebase, and locked notes are never searched. *Whole-tree search…* in the commands
  opens it; *Settings → Whole-Tree Search* sets how many parent and nested levels show, excluded folders and more. In
  homebases made before this version it is turned on once.
- **Search: `-word` leaves notes out, and `"quoted words"` must appear as written.** A word with a minus in front was
  treated as one that must appear, the opposite of what it means, and quotes stopped the whole phrase being found.
  Now `negligence -contract` leaves out notes mentioning contracts, and `"duty of care"` finds only those words in
  that order. `-"some words"` leaves out a phrase.
- For plugins: a search provider can answer its own prefix (one character such as `~`; it is listed in the cheat
  sheet), say what to show when nothing matches (`empty`), and give results an outline of lines under the title
  (`SearchResult.tree`). `app.docket.search(text)` opens the Docket with text typed. `parseTextQuery` reads a
  full-text query.

## v0.23.0

- **Save a homebase's panels as a template, and start new homebases from it**: *Save this homebase's panels as a
  template…* (in the Docket's commands, or at the end of *Arrange the Docket's panels*) keeps your own panels, their
  order and which are hidden, under a name. *Create a new homebase…* and the welcome screen then offer it after Legal
  and Generic, and the new homebase also gets the folders its panels show (a *Torts* file tree makes a *Torts*
  folder). Saving under a name already used asks before replacing it; *Remove a homebase template…* takes one off the
  list, and homebases made from it keep their panels. Templates are kept with the app's settings, not in a homebase.
  For plugins: `host.app.chooseVault(true, layout)` also takes `{ panels, folders }` (`NewHomebaseLayout`).
- **The status bar says “docketeer”, not “quire”**, at the bottom left when no note is open (the app's old name).

## v0.22.1

- **A new app icon**, on the Mac and the iPhone: a copper pen nib taking off like a rocket, on deep navy, drawn
  large so it stays clear at small sizes in the Dock and Finder.

## v0.22.0

- **A narrow window, such as an iPhone, shows one pane at a time**: the note fills the screen, its tabs are behind
  *Open tabs* (the stacked-layers button at the top right: go to a tab, close one, or open a new one), and a swipe
  in from the left edge goes back. Splitting, moving between panes and layouts are not offered there; whatever
  would open beside the note (a PDF, a recording) opens as a new tab. Panes already open stay, and show again
  when the window is wider. For plugins: `workspace.singlePane`.
- **On a narrow window the Docket opens from a button at the bottom**, in reach of your thumb and away from the
  iPhone's Dynamic Island, and rises as a sheet: above the keyboard while you type, its panel tabs scrolling within
  it. Swipe down on its top, or press Escape, to close it. The small handle at the top shows on wider windows.
- **A row of buttons above the on-screen keyboard** while you write a note on the iPhone or iPad: a link, bold, a
  task (tap again to tick it off), the heading level, a footnote and an AGLC4 citation, the slash menu, undo, and a
  button to put the keyboard away. They take the place of the status bar, and the note keeps the keyboard. The app
  fits the part of the screen the keyboard leaves, so the line you are writing stays in view.
- **New commands**, in the Docket anywhere: *Make a task, or tick it off*, *Heading level: none, 1, 2, 3*, *Undo*,
  *Redo* and *Open the slash menu*.
- **iPhone and iPad: touch and hold for a menu**, the one a right-click opens on a computer: on a tab, a view's
  header, a Docket result or panel row, a PDF, and in a note on a link, a picture or a misspelt word. Elsewhere in
  a note, holding still moves the cursor and selects words as usual. On the iPhone a menu is a sheet along the
  bottom of the screen, every item in reach and scrolling if it is long; rows are a finger tall on a touch screen.
  Holding no longer selects the text under the menu, and lifting your finger no longer closes it.
- **iPhone and iPad: Export to PDF**, from a note's menus or the Docket, as on a computer: A4 pages, numbered,
  with the note's pictures, and AGLC4's footnoted PDF too.
- **iPhone and iPad: Share… after an export**: the notice that says a Word, HTML, PDF or Markdown export is done
  has a Share… button, which opens the system's share sheet (Mail, Messages, AirDrop, Save to Files). Every file's
  menu has Share… too. For plugins: `exportedNotice(app, path, message)` shows an export's notice with the
  button where the system can share; `canShare(app)` and `shareFile(app, path)`; `host.app.shareFile?`.
- **iPhone and iPad: pinch to zoom a PDF**: the pages follow your fingers, and are drawn sharp again at the new
  size when you let go.
- **iPhone and iPad: roomier by default.** A touch screen has a Density of its own, Spacious until you choose
  another in Settings → Appearance; a computer opening the same homebase keeps its own.
- **On the iPhone, what needs a computer is put away**: splitting panes, arranging and making Docket panels,
  AGLC4's page preview, the Hotkeys page, Vim key bindings, the Docket's peek/pinned mode and hover preview. The
  title bar setting is gone from iPhone and iPad. For plugins: `app.commands.hidden`, `SettingTab.shown()`.
- **iPhone and iPad: leaving Docketeer locks it** (Settings → Security, "When you leave Docketeer or the screen
  locks", on unless you turn it off), and while locked notes are open the app switcher shows a plain screen
  instead of the note.
- **iPhone: the note's title opens its tab's menu** (hold it, or right-click): close, Share…, the exports and
  version history, now the tab bar is put away. It no longer offers splitting panes.
- **iPhone: Settings fill the screen**, with the pages as tabs along the top and each menu or field below its
  description, full width. The Subjects panel's keyboard keys are left out on a phone.
- **iPhone and iPad: several versions of one note from other devices can each be settled.** Leaving more than one
  unsettled made the older ones impossible to keep or discard.
- **A long note name wraps** in the title above the note, as a heading does, instead of running off the side. It
  still renames the note when you edit it and press Enter.
- **iPhone: the Docket button opens the Docket without the keyboard**, so its panels have the whole sheet and
  scroll; tap the search field to type. A long name in *Open tabs* is cut short instead of scrolling sideways.
- **iPhone and iPad: Docketeer has its icon**, the gold pen-rocket of the desktop app, on the Home Screen.
- **iPhone and iPad: the app keeps clear of the home indicator and the screen's rounded corners** itself.
- **iPhone and iPad: tapping a field no longer zooms the page in** (the Docket's search, a note's title), which
  left it panning sideways. Text size is set in Settings.

## v0.21.0

- **Quire is now Docketeer**, because another app already uses the name Quire. It has a new icon. The first time
  Docketeer starts, it brings across Quire's recent homebases and app-wide settings, and an example homebase
  already in "Quire example" in your Documents keeps opening. Homebases are unchanged: their settings stay in
  `.quire/`, and locked notes, themes and plugins work as before. On Arch and Debian/Ubuntu the `docketeer`
  package replaces `quire`; on macOS, delete the old Quire.app.
- **On a narrow window, such as an iPhone, the page no longer scrolls sideways**: the first-run hint wraps to fit
  and its × can be tapped, and the status bar scrolls within itself.
- **Editing a table cell no longer logs an error** after the table is redrawn in some browsers (it showed in WebKit,
  which the iPhone and iPad app uses): the cell keeps its place in the note as before.
- **AGLC4 version history no longer warns that it could not save** when a note is closed and deleted at once:
  a note deleted while its version was being taken has nothing to keep.
- **Nothing is lost when a note changes on two devices at once** (in the iPhone and iPad app, which is in progress):
  if a note changed on another device while you were editing it, both versions are kept. Yours is saved beside it
  as "Note (conflict 2026-11-27 09.05).md", the editor shows the other device's version, and a notice says so.
  The desktop app works as before. For plugins: a host can set `HostFs.guardsConflicts`; its writes may then
  reject with an error that `isConflict()` recognises, and `vault.saveConflictCopy(file, text)` keeps a version
  beside the note.
- **Notes iCloud has not downloaded yet** (in the iPhone and iPad app) are listed by name and downloaded at once;
  search and links take them in as they arrive. Opening one waits for it. Pictures, PDFs and recordings download
  when you open them, so a homebase of recordings does not fill the device. For plugins: such a file has
  `TFile.pending` set (and `HostStat.pending` from the host) until it arrives, which counts as a change.
- **Versions from other devices** (in the iPhone and iPad app): when iCloud or Syncthing keeps two versions of a
  note, a notice says so and *Versions from other devices* at the top of Homebase in the Docket lists them. Compare
  shows both side by side; keep this device's, the other one, or both (the other saved beside the note as a
  conflict copy). Nothing is removed until you choose. For plugins: a host can list them with
  `HostFs.conflicts()`, `readConflict()` and `resolveConflict()`.
- **Each kind of device keeps its own pane layout** (in the iPhone and iPad app): an iPad saves its panes in
  `.quire/workspace.ipad.json` and an iPhone in `workspace.iphone.json`, starting from the desktop's layout the first
  time, so opening a homebase on the iPad no longer rearranges your panes on the laptop. Settings, units, hotkeys
  and panels stay shared. For plugins: `HostBridge.formFactor`, and `layoutFiles()` says where the layout is kept.
- **For plugins: `Platform` knows iPhone and iPad.** Its device flags (`isMobile`, `isPhone`, `isTablet`,
  `isIosApp`…) now come from the host; on iOS `isMacOS` stays true, so Mod is ⌘. The page has `body.is-compact`
  when the window is narrower than 700 pixels (an iPhone, an iPad in Slide Over, or a narrow desktop window;
  `layoutMode()`) and `body.is-touch` on a touch screen. Nothing looks different yet. A plugin whose manifest says
  `isDesktopOnly: true` is not loaded on iPhone and iPad; its settings say why. A host can call
  `app.onBackground()` when the app leaves the screen but may come back: open notes are saved and nothing closes.

## v0.20.0

- **Export to PDF**: a note on white A4 pages as it reads in reading view (its properties, headings, lists and tasks,
  tables, pictures, embedded notes and footnotes), numbered at the foot, saved beside the note as "Note.pdf"; if one
  is there already, Quire asks whether to replace it or save a new one. Offered in a tab's right-click menu, the
  editor's, a note's actions and right-click menu in the Docket, and as the command *Export to PDF*. An open note is
  exported as it is now; a locked one only after a warning that the PDF is not encrypted. The page is printed by a
  hidden window that runs no scripts and loads nothing from outside Quire.
- **AGLC4: Export to PDF with AGLC4 footnotes**, beside the Word and HTML exports (in the same menus, and a command):
  the HTML export's page, with its footnotes and bibliography, printed to PDF and kept in the version history like
  the others.

## v0.19.1

- **Tasks are checked off in the Tasks panel**: click a task's box, or press Space on its row; the Docket stays open
  and the next task is selected, so a list can be worked through from the keyboard. Space or a click again (in
  *Done* or *All*) reopens one.
- **Opening a task puts the caret at the end of its line**, ready to add to it, instead of at its start. (For
  plugins: a note's ephemeral state takes `ch` with `line`.)

## v0.19.0

- **A calculator in the / menu**: type arithmetic after the slash (`/12*3.5+4`, `/(1200-300)/3`, `/15% of 80`,
  `/2^10`, `/sqrt(2)`) and the menu offers the answer first (`= 46`, which inserts 46), then the working with its
  answer (`12 × 3.5 + 4 = 46`). It knows + − × ÷ (and * / x), powers, brackets, percentages, thousands separators,
  sqrt, abs, round, floor, ceil, ln, log, pi and e. Worked out by Quire's own parser: nothing typed is run as code.
- **Right-click in the Docket**: a row or a search result has a menu of what → offers for it: a note's Open, Open to
  the right, Open below, rename, move, copy a link …; an authority's next place, cite or merge; a task's check off,
  due dates and priorities. The Docket stays open while the menu is.
- **Fuller tab menus**: right-clicking a tab now also offers *Close the other tabs*, *Close tabs to the right*
  (pinned tabs stay), *Pin*, *Duplicate tab*, *Split left* and *Split up*, and *Move to the pane right / below /
  left / above*, as well as its note's actions. Right-clicking the empty part of a tab bar offers a new tab,
  reopening a closed one, splitting, stacking, and the pane's own: zoom, same sizes, turn the split, every tab in one
  pane, close the other panes, close this pane.
- **Stacked tabs fill the pane**: when closing tabs leaves fewer than fill the pane, the ones left grow to share its
  width, so a single stacked tab takes the whole pane, instead of keeping their reading width with empty space beside.
- **More tiling commands**, each of which can be given a hotkey in Settings → Hotkeys: *Split left*, *Split up*,
  *Swap this pane with the one left/right/above/below*, *Go to the next/previous pane*, *Go to pane 1–9*, *Turn the
  split* (side by side ↔ one above the other), *Close this pane*, *Close the other panes*, *Close the other tabs in
  this pane* and *Put every tab in one pane*. Each saved layout is now a command too (*Layout: name (saved)*), so a
  layout can have a key of its own.

## v0.18.0

- **Renaming any file updates the links to it**: renaming a recording, picture or PDF (from the Docket, the Outline's
  links, a tab or the title) now rewrites `![[clip.mp4]]`, `![[media/clip.mp4|400]]` and `![](media/My%20clip.mp4)`
  in every note, as it already did for notes. Moving a file or a folder updates links written as paths, relative
  ones included, and each link keeps the form it was written in (name or path, ".md" or not, alias, size, heading).
- **Enter finishes a link**: with the cursor just before a link's `]]` (or between the two brackets), Enter steps out
  of the link instead of breaking the line, also after an alias (`[[Note|text]]`) where no suggestions are shown.
- **Selected text has one highlight**: the browser's own selection was painted over the editor's, so selected text
  showed two overlapping highlights.
- **Live preview keeps the cursor's line formatted**: only what the cursor touches shows its Markdown (one **bold**
  word, one link, one highlight, a list marker), and the rest of the line stays formatted. A heading's `#` and a
  quote's `>` still show on the cursor's line.
- **Lists in live preview look as they do in reading view**: each level indented the same amount, bullets by level
  (•, ◦, ▪), numbers and task boxes in the space before the text, and wrapped lines starting under the text rather than
  under the marker. A marker shows as written while the cursor is on it, in the same place, so the text does not move.
  Reading view's markers take the accent colour.
- **A hidden embed is easy to get back to**: a picture or player has a button (on hover) that shows its `![[…]]` with
  the cursor in it, and a right-click menu: open, open in a new tab or to the right, rename the file, copy, show the
  text, remove the embed.
- **A fuller right-click menu in the editor**: on a link, Open link (or Create note), Open in new tab, Open to the right,
  Rename, Copy link; on a selection, Bold, Italics, Highlight, Strikethrough, Inline code and Make a link; Insert link
  with nothing selected; and Undo and Redo. Menus no longer end in a separator.
- **Properties are edited in place** (live preview): each property is a row with its name and a field for its value,
  chosen by the value: chips for a list, a checkbox, a number, a date picker, or text. Names and values are suggested
  from the homebase's other notes as you type (tags include the ones written in notes), ↑↓ and Enter choose one, and
  a new property gets the kind of field its name has elsewhere. "+ Add property" (or **Mod+;**, *Add a property*,
  which also starts a note's first property) adds a row; × removes one; editing a name renames it. Changes go straight
  into the YAML with its comments and order kept, and "Edit as YAML" shows it as written.
- **Hover preview**: resting the mouse on a link to a note, in the editor or in reading view, shows the note (or the
  section or block the link points to) in a popup beside it. Holding Ctrl (⌘) shows it at once. The popup can be
  scrolled and its links followed; it goes when the mouse leaves it, on Escape or on a click elsewhere. *Settings →
  Editor → Hover preview*: on a pause, only with Ctrl/⌘, or off. Plugins hear of it through the "hover-link" event.
- **Quick templates**: every note in the templates folder (*Settings → Editor → Templates folder*, "Templates" by
  default) is a template, offered in the / menu and by *Insert template…*; *New note from template…* makes a note
  from one, and *Save as template…* turns the selection (or the note) into one. `{{title}}`, `{{date}}`, `{{time}}`
  (or a format: `{{date:D MMMM YYYY}}`) are filled in, `{{cursor}}` is where the cursor goes, and a template's
  properties join the note's own.
- **Task Docket, a second built-in plugin**: every checkbox task in the homebase in a **Tasks** panel in the Docket,
  grouped by when it is due (overdue, today, tomorrow, the next 7 days, later) and sorted by urgency; or by
  priority, note or tag. Enter opens a task in its note; → checks it off, makes it due today, tomorrow or in a
  week, sets a date or a priority. Due dates and priorities are read in the Tasks plugin's emoji and Dataview's
  fields; typing @ on a task line suggests them (@tomorrow, @fri 9am, @high). The status bar counts what is overdue
  and due today. In homebases made before this version it is turned on once; *Settings → Plugins* turns it off.
- For plugins: a Docket panel's `render` gets `ui` (rows, sections and action lists like the Docket's own),
  `app.docket.showPanel(id)` and `refreshPanel(id)`; the metadata cache has `listItems` (tasks among them) and
  `getPropertyKeys()` / `getPropertyValues(key)`; `InputSuggest` puts suggestions under any text field.

## v0.17.3

- **Stacked tabs can be closed one by one**: stacking hides the tab strip, and its close buttons went with it. Each
  tab's spine now has its own ×, shown on hover and on the current tab, and a middle-click on a spine closes it too,
  as on a tab. Renaming a note no longer clears its spine.

## v0.17.2

- **The "+" rows say only what they make**: *New note*, *New topic* and *New folder*, not "New note in Constitutional
  Law and Human Rights Week 3", which crowded the list when folders have long names. Their indent shows the
  folder they belong to, and screen readers and the row's tooltip still say it in full.

## v0.17.1

- **Panels start at the top**: opening the Docket on a panel, choosing a panel or clearing the search shows it from
  its first row, and ↓ goes to that row. Before, a panel could open scrolled to where another one was left.
- **Moving through short sections is smooth**: the selected row keeps a margin of one row above and below it, so it
  stays at the same place on screen while the list moves under it, by exactly what lies between two rows (a title
  and its gap included). Before, the room kept below it depended on whether the next row was in the same section,
  so the list lurched at sections of a title and one or two rows.
- The mouse's row only lightens, and a panel's "current" row (the active pane in Layout, the authority at the
  cursor) is marked by its name in the accent colour, so neither looks like the keyboard's row.
- A panel drawn again after a change (a folder opened, a note renamed) keeps its scroll and its row, without the
  browser scrolling the row to an edge.

## v0.17.0

- **Tables stay tables while you type in them** (live preview). Click a cell, or arrow into the table from the line
  above or below, and edit it in place: the cell shows its Markdown while it has the cursor, and every keystroke goes
  into the note with the columns lined up. Tab / Shift+Tab and the arrow keys move between cells, Enter goes down a
  row (adding one at the foot), Escape leaves the table, and undo works from a cell. The table commands (Alt+Enter …)
  act on the cell you are in. Source mode still shows the Markdown.
- **Empty table cells keep their shape**: every cell is at least 5em wide and a row tall, and an empty one shows a
  faint dash, so new rows and columns read as a grid instead of a squashed line. Short words no longer break inside
  a narrow cell.
- **Moving through the Docket is even** (see docs/research/docket-rows.md): every row is one height, with its
  detail on the same line; full-text matches keep their matching line, every row of that group the same two-line
  height. Group and section titles stay at the top of the list while their rows scroll, so you can always see which
  group you are in. The list keeps a row of context above and below the selection and never scrolls the rest of
  the window. Moving onto a group's first row brings its title into view, rather than lurching past it.
- **Fixed**: the focus ring of a full-width text box in a dialog (Rename, New note, Unlock …) was cut off at the left
  and right, so only its top and bottom showed. The dialog now leaves room for it; nothing moves.

## v0.16.2

- **Units is now called Subjects**: the Docket panel, its help, the "Mark as subject" and "Remove from Subjects"
  actions, *Pin to Subjects*, *Show this note in Subjects*, the cheat sheet and the docs. Nothing to redo: the same
  folders stay marked (they are still kept in `.quire/units.json`), and searching "Units" still finds the commands.
- **"+ New topic" under each opened subject**, after "+ New note": Enter asks for the name, then makes the folder
  and marks it as a topic (T on any row still does the same).

## v0.16.1

- **The Docket key is now Super+D** (⌘D on macOS), and switching it between peek and pinned is Super+Shift+D.
  Windows keeps Ctrl+P and Ctrl+Shift+P, because Windows uses Win+D to show the desktop and never passes it to apps.
  A key you chose under *Settings › Hotkeys* stays as it is.
- **Insert footnote (AGLC4) has a key: Super+Alt+F** (⌘⌥F on macOS).
- Shortcuts call the Super key *Super* on Linux and *Win* on Windows, and list modifiers in the usual order
  (Super+Alt+F, Ctrl+Alt+Shift+K). The empty-tab links, the Docket mode setting, the README, the example homebase and
  the AGLC4 guide show the keys as they are.
- The empty Docket search shows `+` (create a note) among the prefixes.
- **More kinds of source in the Cite panel** (Docket › Cite), each formatted to AGLC4, with Ibid and "(n X)" worked
  out as before:
  - **Government report**: a department, inquiry or royal commission (*Final Report, vol 1*, and the date).
  - **Productivity Commission report**: inquiry and draft reports.
  - **Law reform commission report or paper**, with paragraph pinpoints ([5.12]).
  - **Web page**: the page's title, the site, the date and the URL.
  - **Treaty**: opened for signature, the treaty series, entry into force, and article pinpoints.

## v0.16.0

- **Quire ships its own fonts**, so it looks the same on every computer: **Inter** for the interface and notes,
  **JetBrains Mono** for code and the chrome (tabs, file tree, status bar), and **Source Serif 4** as a serif for note
  text (*Appearance › Text font*). Latin and Latin Extended (accents, macrons), regular to bold and italic: 588 KB in
  all, loaded from the app, offline. The system's own fonts remain a choice in each font dropdown.
- **Chambers Dark and Chambers Light**: muted, formal palettes. Warm charcoal or ivory paper, ink blue, oxblood, brass
  and sage, every pairing meeting WCAG AA.
- **Title bar hidden by default**: the window buttons sit in Quire's top bar (the Docket bar), which moves the
  window. *Appearance › Window › Title bar* switches back to the system's, with a Restart button.
- **Dropdowns draw their own arrow**, in the theme's colour and set in from the right edge (the system arrow sat
  against it).

## v0.15.2

Buttons, spacing and settings (see docs/research/ui-review.md):

- **Fonts are chosen from a list.** Interface, text and monospace font are dropdowns of the fonts installed on this
  computer (read from the font folders, offline), monospaced fonts first for the monospace font, with a line of sample
  text in the chosen font. *Other…* still lets you type a name.
- **Dialog buttons** are laid out one way everywhere: at the right, spaced, the main action last. Delete and Export
  had them touching at the left.
- **Deleting asks with a red *Move to trash*** rather than a blue *Continue*; removing a lock says *Remove lock*.
- *After idle time* (Security) is a styled number box with "minutes" after it, and the passphrase boxes in the
  lock dialogs match the other fields.
- Settings controls end at the same place on every page, whether it scrolls or not.
- Shorter *Default location for new notes* options, so none are cut off.
- Ordinary settings buttons are no longer in the accent colour; the snippets buttons sit in a named row at the right.
- Text-box rows (*Your dictionary*, AGLC4 *Folders*) put their name at the top beside the box.
- The PDF toolbar stays on one line in a narrow pane.

## v0.15.1

0.15.0 was tagged but not published (its release build failed a test); 0.15.1 is everything listed under 0.15.0,
and:

- **Fixed**: *Every note citing this* (Authorities) missed a note whose citation was typed but not yet saved (notes
  save half a second after typing stops). Notes open in an editor are now searched as they are on screen.

## v0.15.0

- **Back and Forward.** Each pane remembers what it showed: when a note is replaced by another (a link followed, a
  note chosen), **Back** brings it back, with the cursor where it was, and **Forward** returns. ← and → at the left
  of the header band, **Alt+←** and **Alt+→** (**⌘[** and **⌘]** on a Mac, where ⌥← moves by word), and the mouse's
  back and forward buttons. Notes deleted since are skipped.
- **The Docket opens notes in a new tab.** A note chosen in the Docket no longer replaces the one you are in: it opens
  in a new tab, or goes to the tab already showing it (an empty tab is reused). Settings → Files and links → *Open
  notes from the Docket in a new tab* turns this off.
- **Stacked tabs.** *Toggle stacked tabs* (a command, and *Stack tabs* in a tab's right-click menu) lays a pane's
  tabs side by side at a reading width, scrolling sideways; each has a spine with its title, and tabs fold into
  spines at the edges as you scroll. Click a spine to bring its tab into view. Kept with the layout.
- **Tables while you write.** In live preview a table is drawn as a table (with its bold, italics and links) until you
  click into it; clicking a cell puts the cursor in that cell of the Markdown. Hover it for **+** at the right edge (a
  column) and the foot (a row). Editing a table, **Tab** and **Shift+Tab** go to the next and previous cell and line
  the columns up; Tab in the last cell adds a row. **Alt+Enter** adds a row below, **Alt+Shift+Enter** a column to
  the right; *Table:* commands add rows above and columns to the left, delete rows and columns, and line the columns
  up, and they are in the right-click menu in a table. Tab outside a table indents as before.
- **"+" in the Docket makes a note.** Type `+` and a name (`+Smith v Jones brief`), Enter: the note is made in the
  usual place and opened; → chooses another place. If a note of that name exists, it is offered first.
- **AGLC4's page preview and version history open beside the note**, in the pane to the right or a new one, as PDFs
  and recordings do, instead of over it. (Plugins' "right sidebar" views all open this way now.)
- **Fixed**: after splitting right and closing the new pane, the pane left filled only half the window. Panes now
  always share the whole window; a tab dragged onto a pane's edge takes half that pane, as splitting does.

## v0.14.0

- **Drag and drop in the Docket.** Drag a file or folder in Homebase › Files, Units, or a panel's file tree onto a
  folder (or onto a folder's *+ New* rows, or the top's) to move it there; links to it follow. A folder will not go
  inside itself. Drag a note, PDF or recording from the Docket into a note to link or embed it. Drag a Docket tab
  onto another tab to reorder the panels, and in panel editing, drag a panel onto another in *Arrange the Docket's
  panels*, or an element onto another in a panel's list of what it shows.
- **Legal or Generic, for a new homebase.** Creating a homebase now asks which panels it starts with: **Legal**, as
  Quire comes, or **Generic**: *Files and Folders* (the whole homebase as a tree), Homebase and Layout, with the law
  panels hidden (they can be shown again). On the welcome screen, and in *Switch homebase* › *Create a new homebase*.
- **Plugin API**: a search result can be dragged into another order (`reorder` on `SearchResult`).

## v0.13.0

- **Your own Docket panels.** Build panels from **commands** (any command, a plugin's too, with its key), **file
  trees** (any folder, or the whole homebase), **note lists** (in a folder, with a tag, recent, pinned, or matching
  words) and **built-in sections** (Units, Outline, Authorities, Layout …), in any order, each under its own heading.
  *New Docket panel…* asks for a name and shows what it holds, with ways to add each kind; *Customise this panel…* at
  the end of one changes it. All from lists in the Docket, so from the keyboard.
- **Arrange the panels.** *Arrange the Docket's panels* (a command, and in Homebase) lists every panel, yours and the
  built-in ones: hide one (Authorities and Cite, say, for notes that are not legal), or move it earlier or later; the
  Mod+number keys follow. *Show every panel in its usual order* undoes it.
- Panels and their arrangement are kept in `.quire/panels.json`, which can also be edited by hand
  ([docs/docket/panels.md](docs/docket/panels.md)).
- **Plugin API**: `app.docket.allPanels()`, `setArrangement()` and `arrangePanels()`; `orderedPanels()` leaves out hidden
  panels.

## v0.12.1

- **New notes and folders from Homebase › Files.** Each opened folder, and the top of the homebase, ends with
  *+ New note* and *+ New folder*; on any row, **N** makes a new note and **F** a new folder there (in a folder's
  row, that folder; on a file, beside it). Both are also in a folder's actions (→). The note gets the usual name
  dialog with the place already chosen, and opens; a new folder shows, opened, in the tree. Folders made here are
  not marked as units: mark them with → when they should be.

## v0.12.0

- **Units shows what you mark.** Only folders marked as a **subject (unit)** or **topic** appear in Units, with
  their notes; attachments, readings folders and scratch folders no longer crowd it. Mark a folder with → on it
  (*Mark as subject (unit)*, *Mark as topic*, *Remove from Units*), in Units or in Homebase › Files. New subjects
  and topics made in Units are marked as they are made, and marks follow a folder that is renamed or moved. For a
  homebase with nothing marked yet, Units offers to mark the folders as it showed them before (top folders as
  subjects, the folders inside them as topics) in one go. Marks are kept in `.quire/units.json`; the folders are
  not changed. The example homebase comes marked.
- **Homebase › Files: the whole homebase as a tree.** Every folder and file, folders first, with an icon for each
  kind (note, PDF, recording, picture) and each folder's mark and file count. Enter opens a file (Ctrl+Enter to the
  right) or opens and closes a folder; → for its actions, F2 renames and Delete deletes. It opens the way to the
  note you are in.
- **Version history from the keyboard.** In the AGLC4 plugin's version history, ↑ and ↓ (and Home, End, Page Up,
  Page Down) choose a version and show its changes at once; Enter goes to its actions (Restore, Restore as a copy,
  Name, Show full text) and Esc comes back. The list has the keyboard as soon as the tab opens, and choosing a
  version no longer reloads the whole list.

## v0.11.0

- **Slash commands.** Type `/` at the start of a line or after a space for a menu of things to insert: headings,
  bulleted and numbered lists, tasks, quotes, tables, code blocks, dividers, links and embeds, footnotes (through the
  AGLC4 plugin when it is on), highlights, comments, today's date, a timestamp in the recording, and two law
  scaffolds: a case brief (Facts, Issues, Held, Ratio, Obiter) and an IRAC answer. Type to filter (`/tab`, `/h2`,
  `/brief`). Headings, lists and quotes turn the current line into one, keeping its text; a table or scaffold goes on
  lines of its own, and a new table has "Column 1" selected so you can type its name. The menu stays out of prose
  (`and/or`, `this / that`) and code.

## v0.10.0

- **Properties as a table while you write.** A note's properties (the YAML at the top) show as the same small
  table as in reading view, instead of `---` and raw YAML. Click the table, or move into it from the text below,
  to edit the YAML; move away and the table is back. YAML with a mistake in it stays as written so it can be fixed.
- **The header says where the note is.** Since the note's name is the title above its text, the band above it
  now shows its subject and topic (*Torts › Negligence*); click one to see it in Units. A note at the top of the
  homebase shows the homebase's name. With *Note name as title* off, the band shows the name as before.
- **Writing and reading look alike.** Bold and italics inside lists now have the same colours as elsewhere (they
  were plain in the editor), and top-level headings have the same rule under them in both views.
- **Citations no longer look like links.** In the editor, `[1932]`, pinpoints such as `[78]` and `[2002] HCA 14`
  were drawn as links, because Markdown can read any `[text]` as one. Only links with an address, or with a
  reference defined in the note, look like links now.
- **A full stop stays with its link.** A full stop or comma straight after a link or bold text could wrap onto
  a line of its own.
- **Recordings and pictures sit right under the text.** A line holding only `![[…]]` no longer leaves an empty
  line above the player or picture; it comes back when you move onto it to edit it. An embed of a file that is
  not in the homebase now stays visible as written, so it can be fixed, instead of disappearing.
- **"café", "naïve", "rôle" are not marked as misspelt** when the dictionary has the plain spelling.
- **Names are not marked as misspelt.** Words in your notes' names ("Donoghue v Stevenson" teaches Donoghue and
  Stevenson) and in the authorities you cite in a note (*Wyong Shire Council v Shirt*) are accepted, with their
  possessives (Donoghue's). And a new setting, **Skip names** (Settings → Editor → Spelling, on by default), leaves
  capitalised words in the middle of a sentence alone: judges, parties, places. Words that start a sentence are
  still checked.

## v0.9.0

- **Change the Docket key.** Settings → Hotkeys starts with *Docket key*: click *Change…* and press the keys. It is
  the same in every homebase (it is kept with Quire's own settings, not in the homebase), and the handle at the top
  and the first-run hint show the new key at once. Keys that would type text, or that the system keeps for itself,
  are refused; a key another command uses is shown as a clash. The arrow puts back Ctrl+P (⌘P). The Docket command
  *Change the Docket key* opens the setting.
- **Switch homebases quickly.** *Switch homebase…* (Mod+Shift+O), or the homebase's name now at the left of the
  status bar, lists your recent homebases in the Docket, then *Open a folder*, *Create a new homebase* and *Open
  the example homebase*. A homebase whose folder has gone is marked *Not found*; opening it says so and takes it off
  the list. *Remove a homebase from this list* takes entries off without touching their folders. The welcome screen
  does the same, with × on each recent homebase.
- **An example homebase.** *Try the example homebase* (on the welcome screen, or in the switcher) copies a set of
  sample law notes into "Quire example" in your Documents and opens it: a topic summary, a case brief, a lecture
  note with a recording and timestamps, a reading with page links and quotes, and an exam checklist. Opening it
  again opens the same folder, with your changes. Its recording and reading are samples made for it.
- **Fixed**: recording a hotkey with ⌥ on macOS stored the symbol ⌥ types (˚ for ⌥K) instead of the key.
- Spellcheck no longer marks "homebase" or key names such as "Ctrl".
- **Plugin API**: `commands.setAppHotkeys` and `isAppCustomised` (hotkeys for every homebase), the
  `hotkeys-changed` event, and `physicalKey(event)`.

## v0.8.0

- **PDFs open in Quire.** Judgments, readings and slides open in a tab: pages appear as you scroll, with text you
  can select and copy, zoom and *Fit the width*, and a page box that takes the printed page (`iv`, `112`) as well
  as the page number. The tab remembers the page and zoom.
  - **Page links**: `[[Smith v Jones.pdf#page=12]]` opens the PDF beside the note at that page, or turns an open
    one to it.
  - **Quote with the page**: select text in a PDF and press Alt+Q (or right-click → *Quote in note*). It goes into
    the note you were writing as a quotation with a link back to its page, named by the printed page, for
    example `> The duty of care is owed … ([[Smith v Jones.pdf#page=12|p 112]])`. Words broken across lines
    are joined.
  - **Offline like the rest**: the PDF is read from the homebase and handed to the viewer as bytes; fonts come
    with the app; PDF scripts and forms do not run, and links inside a PDF are not followed. The viewer loads
    only when a PDF is first opened. The offline audit checks that it stays set up this way.
  - Not yet: PDFs protected by a password, search inside a PDF, and following links inside a PDF.
- **Lecture recordings in your notes.** Embed a recording with `![[Week 3.mp4]]` (or drop the file in) and it
  plays below the line, in the editor and in reading view, and keeps playing while you type. Video, and audio
  such as M4A, MP3 and WAV, are supported. Add `#t=12:34` to start there, or `|480` for a width.
  - **Timestamps.** Alt+T inserts a link to the moment you are at, like `[[Week 3.mp4#t=12:34|12:34]]`.
    Clicking it jumps the player there. If the recording is not on screen it opens in a tab beside the note,
    so the note stays in view.
  - **Keys that work while you type**: Alt+K play or pause, Alt+J / Alt+L back or forward 5 seconds,
    Alt+, / Alt+. slower or faster. They act on the recording you last played or clicked.
  - **Captions**: a `.vtt` file with the same name beside a video is shown as its captions.
  - Opening a recording on its own shows it in a tab, which remembers where you were.
  - Links to a recording that is not in the homebase say so instead of making an empty note.
- **Fixed**: on macOS, shortcuts with ⌥ and a letter never matched, because ⌥ types a symbol (⌥K is ˚).
- Leaving reading view stops what it was playing; closing a note releases its editor.
- **Recordings stream from disk.** Video and audio in the homebase are read as they are needed rather
  than all at once, so a long lecture recording opens at once and can be skipped through. Notes, HTML and
  scripts are never served as files.
- **Plugin API**: `app.media` (the players on screen and the one in use), `MediaView`, `createPlayer`,
  `timestampLink` and the timestamp helpers; `workspace.openBeside` opens a source beside the note.

## v0.7.1

- **The note's name is its title.** Each note shows its name as a title above its text. Click it (or press ↑
  on the first line), type a new name and press Enter, ↓ or click away: the note is renamed and links to it
  follow. Esc puts the old name back. Names with / \ or : and names already used in the folder are refused.
  The title is not part of the note's text, so your own headings stay as they are. Reading view shows it
  too; Settings → Editor → "Note name as title" turns it off.

## v0.7.0

- **Arrow keys in the Docket**: ↑ from the first result or panel row goes back to the search; with nothing
  typed, ← and → move to the previous or next panel.
- **Delete and rename from the Docket**: in Units, Delete (⌘⌫ on macOS) deletes the selected note or folder,
  and F2 renames it. Deleting a folder says how many notes it holds and asks first; the keyboard then goes to
  the next row. Locked notes are only deleted with the homebase unlocked.
- **The Docket keeps up**: notes and folders you create, rename, move or delete while it is open show at once.
- The `?` cheat sheet lists the new keys, and the keys for Units.

## v0.6.0

- **Locking.** Lock a note, or a folder (a subject or topic), and it is encrypted on disk: other apps see
  only "This note is encrypted by Quire". Set it up once (Settings → Security, or "Set up locking"): a
  passphrase, and a recovery key shown once to keep somewhere safe. One passphrase unlocks every locked note.
  - **Lock now** with Ctrl+L (⌘L) or the lock in the status bar. Open locked notes are saved and closed and
    nothing of them stays in memory. Quire also locks after 15 idle minutes and when the computer sleeps or
    the screen locks (both can be turned off), and always starts locked.
  - While locked, locked notes show only as names with a lock in Units; search, Authorities, links, embeds
    and previews show nothing of them. Opening one asks for the passphrase.
  - Forgot the passphrase? "Use the recovery key…" lets you set a new one.
  - New notes in a locked folder are encrypted too. Remove a lock from a note's or folder's actions.
  - File and folder names, and attachments, are not encrypted. Exporting a locked note warns first.
  - The AGLC4 plugin keeps no version history of locked notes.
- **Drag tabs**: along the tab bar to reorder, onto another pane to move (its edges split it), or to an edge
  of the window for a pane along that whole side. A preview shows where it will land.
- **Search finds subjects and topics** by name; Enter shows them in Units.
- A note found by its name is not listed again under "In notes".
- Typing **>** alone lists recently used commands first, then commands by section.
- Authorities and note text come before commands in search.
- Plugin buttons no longer duplicate the plugin's own commands.
- Clearer labels: "in <note>" for headings, "Torts / Negligence" for places.

## v0.5.1

- **New notes: the name first, and where it goes.** Ctrl+N (⌘N), or "New note" in Units, asks for the name
  and the subject or topic in one dialog (the open note's folder unless you choose another). No more
  "Untitled" notes to rename.
- **Units is easier to follow.** A line at the top explains subjects (your top folders) and topics (folders
  inside them), with the keys. On any row, **N** makes a new note there and **T** a new topic; each opened
  folder ends with "+ New note in …", and "+ New subject" closes the list. Folders show an arrow (open or
  closed) and a note count instead of a label on every row. The attachments folder is no longer listed.
- **Sorting** is still A–Z, now ignoring capitals and with numbers in order ("Week 2" before "Week 10").
- **Create a note from search, where you want it**: "Create note “…”" says which folder it goes in, and →
  lists every other subject and topic. It comes after the other results, so Enter opens the best match.
- **Fixed**: clicking a panel tab, or a row that redraws the panel, closed the Docket in peek mode. Clicking
  outside it still closes it, now also on the status bar.
- **Fixed**: saving the same file twice at the same moment (two settings changed together) could fail and
  lose one of the changes.

## v0.5.0

**The Docket replaces the sidebars.** Everything is now reached from the keyboard through one tray that drops
from the top of the window: **Ctrl+P** (⌘P on macOS). The first time Quire opens, a hint says so.

- **Search everything** from the Docket: notes by name (ranked by what you use and where you are), the text
  inside notes (from three letters, with the matching line and words marked), headings in every note,
  commands, settings and authorities. Each group shows its best few, with "Show all". If no note has the name
  you typed, "Create note" makes it. Prefixes: `>` commands, `#` folders and tags, `/` headings in this note,
  `@` authorities in this note, `?` the cheat sheet of every shortcut.
- **Keys in the Docket**: ↑↓ to move, Enter to open, Ctrl+Enter to the right, Alt+Enter below, Shift+Enter to
  insert a link at the cursor, → (or Ctrl+.) for more actions, Esc to step back. Peek (over the note) or
  pinned (above it): Ctrl+Shift+P. Resize with Ctrl+Alt+↑/↓.
- **Panels**, Ctrl+1 to Ctrl+6:
  - **Authorities**: the cases (with their citations), legislation (with sections) and secondary sources in
    the note, how often each appears, a jurisdiction filter; Enter goes to the next place; → finds every note
    citing it, cites it again, or confirms or merges an unsure find. Opening the Docket with the cursor on a
    case name goes straight to it.
  - **Outline**: jump to a heading; Alt+↑/↓ moves a section, Alt+←/→ changes its level; case briefs list
    Facts, Issues, Held, Ratio and Obiter and add a missing one.
  - **Units**: pinned and recent notes, then subjects and topics (your folders); create, rename, move, pin,
    archive and delete from the keyboard.
  - **Cite**: build an AGLC4 citation (cases, legislation, articles, books) and insert it as a footnote; it
    works out the full citation, Ibid or "(n X)" from the footnotes already there.
  - **Homebase**: what is in it, and export a note to Markdown or HTML after a confirmation, with comments,
    properties or names you list removed or blacked out.
  - **Layout**: presets (Single, Brief + Source, Revision, Exam), saved layouts and the open panes.
- **Actions on any note** (→): open beside, links to and from it, mentions not yet linked (→ turns one into
  a link), pin, rename, move, copy, archive, delete, and every action plugins add (Export to Word …).
- **Tiling from the keyboard**: Ctrl+\ split right, Ctrl+Shift+\ split down, Ctrl+Alt+arrows move between
  panes, Ctrl+Alt+Shift+arrows move the tab, Ctrl+Alt+[ ] - = resize (⌘⌃arrows on macOS), Ctrl+Shift+=
  even sizes, Ctrl+Shift+Enter zoom, Ctrl+Shift+T reopen a closed tab. The same note in two panes stays in
  step as you type.
- **Gone**: the sidebars (Files, Search, Tags, Backlinks, Outgoing links, Outline), the icon strip, the command
  palette and quick switcher. Their shortcuts open the Docket where each feature now lives. The AGLC4 page
  preview and version history open as normal tabs.
- **Faster with big homebases**: opening a note took seconds with thousands of notes (links were resolved
  by scanning every file); now milliseconds. Searching 10,000 notes takes a few milliseconds a keystroke.
- **Fixed**: a wide empty band between side-by-side panes; shortcuts with Shift and punctuation (Ctrl+Shift+\)
  never matched.
- **Privacy**: logs never contain note text, note paths or searches (checked on every build). The search
  index is kept in memory only.
- **Plugin API**: `registerCommand`, `registerDocketPanel`, `registerSearchProvider`, `registerResultAction`;
  commands gain `when`, `run(ctx, args)`, `section`, `aliases`, `keywords`, `context`, `confirm`,
  `requiresUnlocked`. Plugins written for sidebars still load: their views open as tabs and ribbon buttons
  become commands.

## v0.4.0

- **Search.** A search pane (Ctrl/Cmd+Shift+F, or the search tab in the left sidebar) finds text in every
  note: all the words, `"exact phrases"`, `-excluded` words, `path:` and `tag:` filters, match case. Results
  show each matching line; click to go there.
- **Backlinks and outgoing links.** The right sidebar shows which notes link to the open note, with the
  line each link is on, and notes that mention it without a link (one click makes it a link); and where the
  open note links to, including links to notes not written yet.
- **Tags and outline.** Every tag with its count, nested by `/` (click to search for it); the open note's
  headings, with the one the cursor is under marked.
- **Link completion.** Type `[[` for notes and files by name, then `#` for headings.
- Suggestions open when you type, not when a plugin or a command changes the text.
- **Hotkeys.** Settings → Hotkeys lists every command: add a hotkey by pressing it, remove one, or go back
  to the default. Clashes are flagged. Saved per homebase in `.quire/hotkeys.json`.
- **Vim mode.** Settings → Editor → Vim key bindings (codemirror-vim, MIT): modes, motions, operators,
  `:w` to save, `:q` to close the tab, `:wq`. The modeline badge shows NORMAL, INSERT, VISUAL.
- Auto-pair brackets now applies to open notes straight away.
- **Attachments.** Paste a picture (a screenshot, say) or drop files into a note: they are saved in the
  attachments folder (Settings → Files and links; the homebase's `attachments/` by default, or beside the
  note) and embedded (`![[picture.png]]`) or linked. A note dragged from the file tree becomes a link.
- **Embeds.** Pictures show under their `![[…]]` (or `![](…)`) line in the editor, at a width with
  `![[picture.png|300]]`. In the reading view `![[Note]]` and `![[Note#Heading]]` show the note or section
  in a framed box; other files show as a card. API: `fileManager.getAvailablePathForAttachment`.
- **Live preview**, on by default: Markdown is shown formatted while you write — headings without `#`,
  bold and italics without their marks, links as their text (click to open), bullets, task boxes you can
  tick, quotes and rules. The lines holding the cursor or a selection, and `%% comments %%`, show the
  Markdown as written. Footnotes are left as written. Turn it off in Settings → Editor, or with "Toggle
  live preview / source mode".
- **Spellcheck, offline.** Misspelled words are marked as you write; right-click for suggestions, "Add to
  dictionary" (saved in `.quire/dictionary.txt`) or "Ignore". English (Australia) by default, or British or
  US English (Settings → Editor → Spelling). Code, links, web addresses, frontmatter and — unless turned on
  — footnotes are not checked. The dictionaries ship with Quire; the browser's own spellchecker, which
  downloads dictionaries, stays off. **Legal terms** (on by default) accepts Latin legal terms, AGLC
  abbreviations (eg, ie, cf, ibid, sch, reg) and legal words general dictionaries lack (extinguishment,
  justiciable, estoppel …).
- **Editor menu.** Right-click in a note for spelling, cut, copy, paste and select all; plugins can add
  items through the `editor-menu` event.
- **Licences.** Settings → About → Licences shows the licences of every library, icon set and dictionary
  Quire includes.

## v0.3.0

- **Settings search.** A search box above the settings pages finds settings on every page, plugins'
  included; the results are the settings themselves, ready to change.
- **Contrast guard.** Every text colour is checked against the surface it is shown on (WCAG AA) whatever
  the palette or accent, and adjusted only where it falls short (modeline badge and key labels in some
  light palettes).
- **Ribbon.** App actions and plugin actions are separate groups.
- **Screenshot checks.** `npm run shots` is repeatable, `npm run shots:diff` compares with reference
  images, and a CI workflow runs tests, the smoke test and the comparison on every push.

## v0.2.0

- **Homebase.** The folder of notes is now called a homebase everywhere in the app (welcome screen,
  commands, settings, dialogs). `--homebase=<folder>` opens one directly. The plugin API keeps
  `app.vault`, with `app.homebase` as an alias.
- **Theming.** Settings → Appearance: 16 palettes for dark and light mode (from DoomEsque), accent colour,
  interface/text/monospace fonts, text size, density (compact, comfortable, spacious), icon set and
  weight, installed CSS themes (`.quire/themes/`) with a starter template, and CSS snippets
  (`.quire/snippets/`). Themes and snippets that would load anything from outside the app are refused.
  Plugin API: `app.customCss`, `Plugin.registerPalette`, `ColorComponent` / `Setting.addColorPicker`.
- **Icons.** Phosphor (MIT) replaces Lucide as the default icon set, in four weights; Lucide stays as an
  option and as the fallback. Plugins still use Lucide names. See docs/design/icons.md.
- **Design.** A polish plan for spacing and alignment (docs/design/polish-plan.md), and `npm run shots`
  to capture every surface for review.
- **Polish.** The stylesheet is rebuilt on design tokens (4px spacing grid, four UI text sizes, fixed row,
  control and band heights), enforced by a lint in `npm test`. Tab strips and header lines line up across
  all three columns; file and folder names share a column; one row style for menus, palette and
  switcher; settings controls in one column with a title bar; a focus ring everywhere; notices at the
  bottom right; the modeline badge shows the mode. An empty tab is reused instead of left behind.

## v0.1.0

First release of Quire: Markdown notes in plain files, entirely offline, extensible with plugins.

- **Offline by construction.** Every network request from the app or a plugin is cancelled by the app
  itself; the page's security policy blocks connections and `eval`; no updates, telemetry or crash
  reports. An offline audit runs on every build.
- **Notes.** Vaults are ordinary folders. File explorer, tabs and splits, Markdown editor with
  `[[links]]`, footnotes and frontmatter, reading view, command palette, quick switcher, link updates on
  rename.
- **Plugins.** A plugin API (`@quire/api`) for commands, views, settings and editor extensions. Vault plugins go in `<vault>/.quire/plugins/`.
- **AGLC4 Citations** built in (1.16.0): live checking with fixes, next-element
  suggestions, footnote pane, Word and HTML export with real footnotes, page preview, Word import,
  version history and paragraph guides.
- **DoomEsque look**: doom-crisp dark and light palettes, modeline, Treemacs file tree, Org-style headings.

Known limitations: spellcheck is off (Electron's dictionaries are downloaded from the web); the macOS
build is not notarised (see the release notes to open it).
