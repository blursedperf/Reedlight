# Jetty: decisions log

Where the plan (`docs/jetty/PLAN.md`) meets the real codebase, and what was decided. Newest last.

## Phase 0

1. **"Vault" is "trove" in the interface.** The plan's generic "vault" maps onto Ragstone's trove (the
   folder of notes). The API keeps `app.vault` for plugin compatibility. Whether the Jetty's Mod+5 plank is
   called "Vault" or "Trove" is an open question for Checkpoint 0.
2. **The command registry extends the existing `Command` interface rather than replacing it.** Plugins use
   the Obsidian-shaped `addCommand` (`callback`, `checkCallback`, `editorCallback`, `hotkeys`). The plan's
   fields (`when`, `run`, `section`, `aliases`, `keywords`, `requiresUnlocked`, `confirm`, `source`) will be
   added as optional fields, with `when`/`run` derived from the existing callbacks where absent, so existing
   plugins keep working.
3. **The no-network test already exists** (`scripts/offline-audit.mjs`, run by `npm test` and CI, plus the
   run-time checks in the smoke test). It has an explicit allow-list. The plan's requirement is met by keeping
   it and extending its rules if new risky APIs appear, rather than adding a second test.
4. **Tests use the existing tools**: Vitest for pure logic (registry, layout tree, ranking, AGLC formatting),
   the Electron smoke test for keyboard-only end-to-end journeys, and the screenshot comparison for the UI.
   No new test runner is needed.

## Checkpoint 0 (answers)

5. **The Jetty opens with Mod+P**, taking over the command palette's key; the palette lives on as the `>`
   prefix. Peek/Pinned switching moves from Mod+Shift+K to **Mod+Shift+P**. "Insert internal link" keeps Mod+K.
6. **Peek is the default mode.**
7. **Stashes are folders**: stashes and topics are folders in the trove (a frontmatter override may come
   later). Ready to become clients and matters.
8. **The "Classic sidebars" fallback stays**, as a setting, as long as it does not add much overhead.
9. **Plugins may add Jetty planks, and views in tabs or splits** (existing `registerView`). Whether plugins
   may search locked content once unlocked was not decided: until then, plugin search providers never receive
   locked notes, and this is revisited in the locking phase.
10. **Locking and encryption get their own phase**, before the Trove plank's lock features (new
    Phase 4b; see below). Phase 4's Trove plank ships without lock actions until then.
11. **Authorities and Cite are built into the app**, not provided by the AGLC4 plugin. The AGLC formatting
    code they need moves (or is shared) into a core module.
12. **The Mod+5 plank is "Trove"**, matching the rest of the app.

## Phase 1

13. **Command ids keep Ragstone's existing form** (`app:new-note`, `editor:toggle-bold`, `<pluginId>:<name>`)
    rather than the plan's `core.note.new` / `plugin.<id>.<name>`. Renaming would break saved hotkeys in
    `.ragstone/hotkeys.json` and any plugin calling `executeCommandById`. `source` ("core" or "plugin:<id>") and
    `section` carry the grouping the dotted names were for.
14. **`title` is `name`, `defaultShortcut` is `hotkeys`** (the existing field names, kept for plugins). The plan's
    other fields are new optional fields on `Command`: `aliases`, `keywords`, `section`, `context`, `when`,
    `run(ctx, args)`, `requiresUnlocked`, `confirm`, `source`. Commands without `when`/`run` behave as before.
15. **Shortcut contexts are `global`, `editor` and `jetty`.** "Pane focused" from the plan is not a separate
    context yet: pane commands act on the active pane, which is always the focused one. Revisit in Phase 5.
16. **Menus pass arguments to commands**: the file menu runs `app:rename-file` etc. with `{ file }`, the tab
    menu runs `app:close-tab`/`app:split-*` with `{ leaf }`, the explorer buttons run `app:new-note`/`app:new-folder`
    with `{ folder }`. Plugin items added through the `file-menu` event are unchanged (they are the plugins'
    own commands' business).
17. **`app.isLocked()` exists and always returns false** until the locking phase, so `requiresUnlocked` is
    already enforced and search can already ask.
18. **The command palette keeps Mod+P until the Jetty ships (Phase 2)**, then the Jetty takes Mod+P and the
    palette becomes the `>` prefix.
19. **Logs never carry error messages from file operations**, since Node puts the path in them: `errorSummary(e)`
    logs only the error's name and code. The two path-logging places from the inventory are fixed, and the
    main process logs only the scheme of a blocked request.

## Phase 2

20. **Feature flag**: Settings → Appearance → Jetty → "Use the Jetty (preview)" (`jetty` in `.ragstone/app.json`,
    off by default). Off, nothing of the Jetty is built and Mod+P opens the command palette as before. On,
    Mod+P opens the Jetty and the palette's default shortcut is removed (its commands are the `>` prefix).
21. **Esc in steps**: actions → results; plank or tabs → input; text in the input → cleared (back to the plank);
    empty input → closes. This is the plan's "back one level", with clearing the query counted as a level.
22. **Pinned mode and focus**: pinned stays docked. Esc (or choosing a result) gives the keyboard back to the
    editor without hiding it; Mod+P then moves the keyboard into it, and Mod+P from inside hides it.
    Peek closes when chosen from, on Esc, or when focus leaves it (a click elsewhere); dialogs it opens (a
    delete confirmation) do not close it.
23. **Shortcut changes from the plan**, following Checkpoint 0: open/close is Mod+P; peek/pinned is
    Mod+Shift+P (which also opens it). The handle's hint shows whatever key is set.
24. **Mod+1 … Mod+9** are commands with the `jetty` context, so they only act while the Jetty has the
    keyboard and never clash with anything in the editor.
25. **Plank content is Phase 4.** Phase 2 ships the six planks in their final order; Outline already works
    (headings, arrows, Enter to jump, Mod+Enter / Alt+Enter to open in a split). The others describe what
    they will hold and list today's commands for the same job, so no plank is a dead end. Authorities shows
    the case name it was opened on.
26. **Search is Phase 2 grade**: fuzzy matching on note names and paths, headings of the open note, commands
    (by name, alias, keyword, section; recently used first), folders and tags, shortcuts. Full text, the
    index, ranking by use and "show all" are Phase 3. The Jetty drops any result whose note is locked,
    whatever provider returned it.
27. **Context-aware opening** reads the line at the cursor: a footnote definition or inline footnote opens Cite;
    a case name ("X v Y", with leading words such as "In" or "See" dropped) opens Authorities with it
    selected. Detection is deliberately simple until the Authorities parser (Phase 4).
28. **Budget check**: the smoke test opens the Jetty five times and requires each open under 50 ms (with the
    small test trove; the 10,000-note fixture comes in Phase 3).

## Phase 3

29. **The index lives in memory only** (`SearchIndex`, `packages/api/src/search-index.ts`): an inverted index of
    words for full text, plus names and headings. Nothing with note text is written to disk, so the rule
    "stored with the same encryption as the notes" never arises. It is built from the notes' text, which
    the vault already holds in memory, in batches after the window appears (about 0.7 s for 10,000 notes),
    and follows every create, change, rename and delete. Locked notes are never added (`app.isLocked`).
30. **Full text matches every word as a prefix** (the last word is usually half typed). Results show the line
    of the first match with the words marked. Ranking: a cheap score for every match (use, same folder or
    stash, name matching), then the costly checks (whole phrase present, match near the top) for the best
    300 only, which keeps keystrokes inside the budget when thousands of notes match.
31. **Use is recorded in `.ragstone/usage.json`**: note paths and command ids with a count and the last time,
    no note text. Frecency halves every week. This is on disk like `workspace.json` (which already lists
    open notes); the locking phase must decide whether locked notes' paths may appear there.
32. **Context**: notes in the same folder as the open note rank higher than notes in the same stash (top
    folder), which rank higher than the rest, per decision 7 (stashes are folders).
33. **Groups**: Notes (names), Headings (all notes), Commands, In notes (full text), Settings; `/` still
    searches only the open note's headings. The unprefixed search shows up to five of each group, with a
    "Show all N" row; choosing it lists that group alone (up to 200) and Esc returns. Providers may return
    only their best results with `totals`, so counts are right without building every result.
34. **Settings search** draws each settings page off screen once per session, when the Jetty first opens,
    and matches names (descriptions only for close matches).
35. **Benchmark**: `scripts/fixture.mjs` generates a deterministic trove (10,000 notes, 22 MB, stash
    and topic folders). `npm test` includes an index benchmark (90% of keystrokes under 16 ms); `npm run
    bench` runs the app on the fixture and checks all three budgets. CI runs it and reports, without failing
    the build, since shared machines vary.
36. **Found by the benchmark and fixed**: opening any note took about 10 s with 10,000 notes because the
    Backlinks pane resolved every link in every note, and each resolution scanned the whole file list.
    Links are now resolved through a name map, backlinks start from `resolvedLinks` (now re-resolved when
    a note is created), and unlinked mentions only check the notes the index says contain the name's
    words, a few at a time, stopping when a newer render starts. A split now takes about 11 ms.
37. **Speed-ups after the first CI benchmark** (CI's shared machine put 10 % of keystrokes at 20 ms):
    typing that extends the query only rechecks the previous name and heading matches; names are matched
    without copying them to lowercase again; built icons are reused; the first result is selected without
    forcing a layout; tag counts are cached until a note changes; and full text starts at **three
    characters** (two match nearly every note). Locally: median 5 ms, worst 11.5 ms a keystroke.

## Phase 4

38. **Authorities detection is in core** (`packages/api/src/authorities.ts`), pattern-based and original
    rather than a port of the AGLC4 plugin's grammar (that grammar classifies footnote text as you type; this
    finds names in running text and footnotes). Cases: "X v Y" with any medium neutral or report citation
    after it; legislation: a title ending in Act, Regulations, Rules, Code, Ordinance or Constitution, with year,
    jurisdiction and sections; secondary sources: journal articles and books in footnotes. Short titles
    defined with ('…') count later uses as occurrences. Jurisdiction comes from the court or report series.
    A case or Act found without a citation (or year and jurisdiction) is **unconfirmed**.
39. **Confirm and merge decisions** are kept in `.ragstone/authorities.json` by authority key (kind and name),
    not by note, so they apply in every note. No note text or paths are stored.
40. **"Every note citing this"** uses the index's candidates (notes containing all words of the name), then
    detects authorities in just those, a hundred at a time so the window stays responsive.
41. **Citation formatting is a core module per edition** (`packages/api/src/cite/`): a `CitationStyle`
    interface and `AGLC4`. Kinds so far: reported case, medium neutral citation, legislation, journal article,
    book. Ibid / "(n X)" / full is decided from the note's footnotes (Ibid when the previous footnote cites only
    this source, following earlier Ibids back; "(n X)" when cited earlier). Legislation's later references use
    the (short) title without "(n X)". All test expectations are marked `// VERIFY against AGLC`; nothing is
    copied from the guide. The AGLC4 plugin keeps its own grammar and as-you-type suggestions; the Cite plank
    lists its tools.
42. **New footnotes** take the next free number, the reference at the cursor and the definition after the
    note's last footnote. The plugin's "Tidy footnotes" renumbers when references are out of order.
43. **Outline edits** move or re-level whole sections (with their subheadings) as one undo step. A note is a
    case brief when `type: case-brief`, a `case-brief` tag, or three of the five field headings.
44. **Stashes**: pinned notes are `pinnedNotes` in app.json (paths, followed on rename, dropped on delete);
    "Archive note" moves a note to `Archive/<its path>` (`archiveFolder` setting), listed last in Stashes. The
    words "Stash" and "Topic" live in one place (`STASH_LABELS`) for clients and matters later.
45. **Export** (Trove plank) writes Markdown or HTML to `Exports/` in the trove after a dialog that says
    exactly what will be written, with options to drop comments and properties and to black out listed names
    or phrases (█). Nothing leaves the computer. Since 2027-01-01 a note with attachments is exported as a folder,
    `Exports/<note>/`, with readable copies of them and links that work outside Ragstone; each can be left out.
46. **Plank items have actions**: → or Mod+. on a row opens its actions in the Jetty (Esc or ← returns);
    planks can show a list of results ("Notes citing …", "Links to …") the same way. Note actions everywhere
    include the plugins' `file-menu` items, read through a new `Menu.listItems()`.
47. **Inside plank forms** (Cite), Tab moves between fields and arrows edit text; Esc goes back a step.

## Checkpoint 4 (answers)

48. **Unlinked mentions move to a "Mentions" action** on notes in the Jetty: each mention with its line,
    Enter opens it there, → "Turn into a link".
49. **No Classic sidebars.** The sidebars are replaced entirely by the Jetty in Phase 6; no fallback setting
    (this replaces decision 8). The AGLC4 plugin's views that live in the right sidebar today, the page
    (Word export) preview and version history, must open in a normal tab instead; done in Phase 6 with the
    sidebar removal.
50. **The AGLC4 fixture formats are confirmed** by the user (the `// VERIFY against AGLC` expectations in
    `test/cite.test.ts` and `test/authorities.test.ts`); the markers stay so later editions get the same check.

## Phase 5

51. **Layout geometry is pure** (`packages/api/src/layout-tree.ts`): the main area as a tree of row/column
    splits with weights and panes; neighbours by rectangle (nearest edge, most overlap, nearest centre),
    resize within the nearest split of the right orientation, equalise, zoom chain, presets. The workspace
    builds the tree from its real splits and applies the results (`Workspace.layoutTree`, `focusPane`,
    `moveLeafToPane`, `resizeActivePane`, `equalisePanes`, `toggleZoom`, `reopenClosed`, `mergeAllPanes`,
    `getMainLayout`/`setMainLayout`).
52. **Resize keys differ off macOS.** The plan's Mod+Ctrl+arrows is ⌃⌘arrows on macOS, but elsewhere Mod is
    Ctrl, so it would be plain Ctrl+arrows (move by word in the editor). Off macOS: **Mod+Alt+[ / ]**
    narrower / wider and **Mod+Alt+- / =** shorter / taller. All remappable.
53. **Keys with Shift match by the physical key** (Shift+\ types "|"; Shift+= types "+"), so Mod+Shift+\ and
    Mod+Shift+= work as written.
54. **A command for one place wins over a global one on the same keys, and is not reported as a clash**:
    Mod+Alt+↑/↓ resizes the Jetty while it has the keyboard and moves between panes elsewhere.
55. **Same note, two panes**: an edit in one is applied to the other at once (each keeps its own cursor,
    mapped through the change); the pane typed in saves, the other follows.
56. **Presets** are columns over the current note: Single (every tab in one pane), Brief + Source (current
    and the previously used note), Revision (the same, with the Jetty pinned on Authorities: outline and
    authorities are Jetty planks, not panes), Exam (current note wider, an empty pane for scratch notes).
    Saved layouts are kept by name in app.json (`savedLayouts`).
57. **Reopen closed tab** remembers the last 30 notes closed in the main area (in memory).
58. **Fixed on the way**: a style rule gave the 1px divider between side-by-side panes a 120px minimum width,
    so every side-by-side split showed an empty band.
59. **Dragging tabs to dock them is not added** (optional in the plan, keyboard first): tabs can already be
    moved with Mod+Alt+Shift+arrows and from the Layout plank.
60. **Commands and settings match word-wise** (`wordMatch`): typed letters must run on from the last match or start a word, so "mabo" no longer brings up "Move tab to the pane left" while "ntab" still finds "New tab". Notes keep the looser fuzzy match (names are short).

## Phase 6 (before Checkpoint 6)

61. **The Jetty is always on**; its setting is gone (Settings → Appearance → Jetty now chooses Peek or Pinned).
    The `jetty` flag remains only so tests (and a future plugin reload) can take it down and build it again.
62. **The sidebars and the ribbon are switched off, not yet deleted** (`Workspace.setSidebarsEnabled(false)`):
    hidden, their saved panes not restored, and the code kept until Checkpoint 6 approves deleting it.
63. **Views plugins open "in a sidebar" open as normal tabs** in the active pane (`getRightLeaf` / `getLeftLeaf`
    / `ensureSideLeaf`). This is how the AGLC4 page preview (Word export preview) and version history now open,
    with no change to the plugin (decision 49). Mod+Alt+Shift+→ puts one beside the note.
64. **Ribbon buttons become commands** (`Plugin.addRibbonIcon` also adds "<Plugin>: <title>" unless the plugin
    already has a command of that name), so anything a plugin put on the ribbon is in the Jetty.
65. **Old shortcuts, mapped** (same command ids, so remapped keys keep working):

    | Old | Now |
    |---|---|
    | Mod+P command palette | Jetty (Mod+P); `>` lists commands |
    | Mod+O quick switcher | Jetty |
    | Mod+Shift+F search pane | Jetty (full text under "In notes") |
    | Show outline | Jetty, Outline plank (Mod+2) |
    | Show tags | Jetty with `#` |
    | Show backlinks / outgoing links | Jetty list "Links to …" / "Links from …" for the open note |
    | Reveal current file in navigation | Jetty, Stashes plank (opens the way to the note) |
    | Toggle left / right sidebar, Collapse all folders | Unavailable (no sidebars); removed with the code |
    | Status bar sidebar button | Status bar Jetty button |

66. **Screenshots**: the sidebar screens (file menu, search, outline, backlinks and tags panes, palette and
    switcher) are replaced by "07-jetty-commands" and "09-jetty-note-actions"; the others cover the Jetty.

## Phase 6 (after Checkpoint 6: deletion approved)

67. **Deleted**: the Files tree (`explorer.ts`), the Search, Backlinks, Outgoing links, Tags and Outline panes
    (`panes/*`), the command palette and quick switcher, sidebar seeding, the sidebar toggle and "collapse
    folders" commands, the docks, the ribbon and their styles (about 1,000 lines). The name, rename and confirm
    dialogs moved to `renderer/dialogs.ts`; `[[` completion to `renderer/link-suggest.ts`.
68. **Plugin compatibility stays**: `workspace.leftSplit` / `rightSplit` are stubs that are always collapsed,
    `leftRibbon.addRibbonItemButton` returns a detached element (the button is a command instead),
    `getRightLeaf` / `getLeftLeaf` / `ensureSideLeaf` give a tab in the active pane, `isSidebar()` is always
    false. A saved `workspace.json` with sidebar panes still loads (they are ignored).
69. **The old commands keep their ids** and open the Jetty (palette, switcher, search, outline, tags,
    backlinks, outgoing links, reveal file), plus a new "Show mentions of this note"; names now say what they do
    ("Find a note", "Show links to this note"). Mod+O and Mod+Shift+F keep working.
70. **The quick switcher could create a note**; the Jetty now offers "Create note “…”" when no note has exactly
    that name. "#" folder results open Stashes at that folder; tag results list the notes with that tag
    (including nested tags).

## Phase 7

71. **Cheat sheet**: the `?` prefix lists "In the Jetty" keys, the prefixes, then every command with a shortcut
    grouped by its section, from the live keymap (remapped keys included).
72. **First-run hint**: "Press Mod+P for everything …" under the Jetty handle, shown until dismissed or the
    Jetty is first opened (`jettyHintSeen` in app.json), then never again.
73. **Keyboard-only journeys** are one smoke check: create a case brief from the Jetty, add a missing brief
    field from the Outline plank, create an essay and cite the case with an AGLC footnote from the Cite plank,
    split and show the brief beside the essay, and list every note citing the case from Authorities.
    **Locking the trove** (the plan's fifth journey) waits for the locking phase.
74. **Security checks**: the smoke trove holds a private phrase, and the test types a private search; the
    main process fails the run if any console message contains either, or the note's path (`logsClean`). A
    check locks a note (through `app.isLocked`, as the locking phase will) and confirms it is absent from name,
    full-text, heading, `@` and `#` results and from Stashes, and that its own planks say it is locked. The
    no-network audit and the run-time request blocking are unchanged.
75. **Accessibility checks** (automated): the Jetty is a labelled dialog; the input a combobox controlling a
    listbox with a valid active option; options have the option role; tabs are a tablist with one selected; a
    live region announces counts; every control has a name; a reduced-motion rule covers the Jetty's animation.
    **A screen-reader pass by a person is still to do** (the plan asks for it; it cannot be automated here).
76. **Budgets with 10,000 notes** (`npm run bench`, this machine): the Jetty opens in about 2 ms, keystrokes
    take a median of 6 ms (90 % under 12 ms, worst 14 ms), a split about 9 ms; CI reports the same checks.

## After 0.5.0: Stashes and note creation (user feedback)

78. **Names first.** "New note" (Mod+N, Stashes, N on a row) opens one dialog: the name, then the place (a
    stash or topic; the open note's folder unless another was chosen). Enter creates it. No "Untitled" note
    to rename afterwards. A note that already exists by that name is opened instead.
79. **Creating in a chosen place**: N on any Stashes row makes a note in that folder (a note row: its folder),
    T a topic there (at the top: a stash); every opened folder ends with "+ New note in …"; "+ New stash"
    closes the list. "Create note “X”" in search says where it will go, and → lists every other place.
80. **Stashes and topics are explained once** at the top of Stashes (with the keys); folder rows show an arrow
    (open or closed) and their note count instead of a "Stash"/"Topic" label on every row. The attachments
    folder is not listed (it holds pasted files, not notes).
81. **Sorting stays A–Z** (the user's choice), now ignoring case and with numbers in order ("Week 2" before
    "Week 10"); folders before notes.
82. **Fixed: two saves of the same file at once** (two settings changed together) shared a temporary file
    name, so one failed and could lose a change. Each write now has its own.
77. **Mouse clicks inside the Jetty keep it open** (fixed after 0.5.0): clicking a plank tab or a row that redraws the plank removed the clicked element, focus fell to the page, and peek mode took that for leaving. Focus dropping to the page now returns to the Jetty's input; a click outside (on anything, focusable or not) still dismisses it in peek mode.
83. **"Create note" is its own group, last** (caught by the 0.5.1 screenshot check): in the Notes group it could be the first, selected row when no note name matched but headings or text did, so Enter made a note instead of opening the best match. It now comes first only when nothing else matches.
84. **The index benchmark in `npm test` keeps each keystroke's best of three runs**: CI's shared machine once put the 90th percentile at 17 ms (8 ms locally) and failed the build on noise. Best of three measures the code (now about 1–5 ms); `npm run bench` still measures the whole app under real conditions.

## Locking phase

85. **Decided with the user**: notes and folders can be locked; a passphrase plus a recovery key shown once;
    PBKDF2-SHA-256 (600,000 iterations, built in, no new dependency); auto-lock after idle time (15 minutes)
    and on sleep or screen lock, each can be turned off; always locked after Ragstone closes (turning that off
    would need the key on disk, through the system keychain, which was not chosen). Design: `locking.md`.
86. **A locked note keeps its file name and `.md`**, with a readable header for other apps and the ciphertext
    in a comment (AES-256-GCM, fresh IV per write). Links, folders and Stashes keep working; names stay visible.
87. **Encryption sits under the vault** (`Vault.crypt`): reads of a sealed note decrypt or throw `LockedError`;
    writes to a locked note (or a note in a locked folder) are sealed. Plugins using the vault get the same.
    Writing straight through `vault.adapter` bypasses it (documented).
88. **Locking clears memory**: tabs of locked notes are saved and closed, then their text, links, search index
    entries and usage are dropped. **Unlocking** reads them again. Ragstone starts locked and does not reopen
    locked notes' tabs at start.
89. **While locked**, Stashes lists locked notes by name with a lock (Enter asks for the passphrase, no actions);
    search, Authorities, links, mentions, embeds and the usage record show nothing of them. Opening one asks
    for the passphrase; without it nothing opens.
90. **Plugins may read unlocked notes** through the vault (that is how they work on them); `app.isEncrypted`
    tells them a note is locked. The AGLC4 plugin keeps no version history of locked notes and erases a note's
    history when it is locked; its Word/HTML export of a locked note asks first (the file is not encrypted).
    The Trove export says the same.
91. **Fixed while testing**: choosing "Use the recovery key…" reported "not unlocked" to whatever was waiting
    (a note being opened) before the recovery key was typed.

## Dragging tabs (after the locking phase; user request)

92. **Tabs can be dragged** (the plan's optional item, now asked for): along a tab bar to reorder (a marker
    shows where), onto another pane's tab bar or middle to move there, onto a pane's outer quarter to split it
    on that side, or to within 24 px of the main area's edge to add a pane along that whole side (the main
    area becomes a column for top and bottom). A shaded area previews the result. The editor never receives
    the drop as text. Mod+Alt+Shift+arrows remain the keyboard way; the layout, including the main area's
    direction, is saved and restored.

## Jetty review (before 0.6.0)

93. **Walking through the Jetty as a new user** found: typing a stash's name ("torts") offered only to
    create a note (stashes were only under `#`); notes matched by name were listed again under "In notes"
    with a blank line; the full command list was one A–Z jumble with plugin commands first; a plugin's ribbon
    buttons duplicated its own commands; headings said "# in …"; places read "Torts/Negligence".
94. **Now**: the plain search lists stashes and topics (a name containing what was typed, with their note
    count including topics; Enter shows them in Stashes) right after notes; a note appears once; ">" alone
    shows "Recently used" then commands by section; authorities and note text come before commands (which
    are a ">" away); ribbon-made commands are dropped when the plugin has the same command (compared without
    the plugin's name); headings read "in <note>" and places "Torts / Negligence".

## Arrow keys and deleting from the Jetty (user request, before 0.7.0)

95. **↑ at the top goes back to the search**: from the first result (with the results list focused) and from
    the first row of a plank. Results no longer wrap from the top to the bottom.
96. **← and → switch planks** when nothing is typed (with text, they move the caret as usual); in the plank
    tabs they did already.
97. **Delete (⌘⌫ on macOS) and F2 on a Stashes row** delete or rename that note or folder. They are Jetty-only
    commands, so they never act while typing in the search. Deleting a folder says how many notes it holds;
    locked notes are only deleted with the trove unlocked. After a confirmation closes, the keyboard goes
    to the row where the deleted one was.
98. **The Jetty follows the trove**: notes and folders made, renamed, moved or deleted while it is open
    show at once (results and planks redraw, keeping the keyboard where it was). Before, Stashes stayed as it
    was until reopened.
99. **Checked, no change needed**: after creating a note (search, Mod+N or Stashes) or opening one, the keyboard
    is in that note's editor.

## The note's name as its title (user request, 0.7.1)

100. **Decided with the user**: the note's name shows as a title above its text (not saved in the file; the
     note's own headings are unchanged). Editing it and pressing Enter or ↓ (or moving away) renames the file,
     and links follow; Esc puts the name back; ↑ on the first line of the text goes up into it. Names with
     / \ or : and names already taken in the folder are refused. Reading view shows it too. Settings →
     Editor → "Note name as title" turns it off.
101. **The title is a text field** in a block widget at the top of the editor: an editable block inside the
     editor cannot take the keyboard (the editor is itself editable), and the editor measures it at once so
     clicks just after opening a note land on the right line.

## A plank's number opens the Jetty (user request, 2026-12-31)

102. **⌘1 … ⌘9 work anywhere** (Alt+1 … Alt+9 on Windows, Ctrl+1 … Ctrl+9 on Linux): closed, the Jetty opens at that plank.
     This replaces decision 24. On Windows, Alt+1 … Alt+6 were the heading keys, so headings are Ctrl+1 … Ctrl+6 there.

## Settings from the Jetty (user request, 2026-12-31)

103. **A cog, not a plank**: Settings is too wide for a sidebar. The cog opens the dialog over the Jetty, and Esc comes back to it.
     It is left of the search mode (“All”), so ← reaches it from the search field. Left of it, once locking is set up, is the
     lock (user request, 2027-01-01): it locks as ⌘L does, or asks to unlock.
104. **Settings are changed from the search** (`jettyChangesSettings`, on by default): Enter switches one or shows its choices,
     ← and → step a slider, and the Jetty stays at the row. Each change goes through the setting's own control
     (`listed-settings.ts`). The Security page's settings always open the dialog, where their warnings are.
105. **⌘2 … ⌘9 put the keyboard on the plank's tab**, as stepping to it with the arrows does (it was in the search field).
106. **`,` searches settings alone** (as in ⌘,); on its own it lists every setting, without the Hotkeys page's rows.
107. **⌘1 goes to the search field** (`app:jetty-search`), not to the first plank, which is ↓ from there; ⌘2 … ⌘9 are as they were.
     Not ⌥Space, which systems and launchers take, nor ⌘`, which macOS keeps for switching windows and Chromium never passes on.
108. **The Outline plank has a setting** (Appearance › Jetty) and is on in new Generic troves (owner's request, 2026-12-31). It edits the trove's
     `planks.json`, as Arrange planks does, so there is one record of what is shown. Existing troves are not changed. The Cite and
     Authorities planks have the same at the top of AGLC4's and Bluebook's settings, and are hidden in new Generic troves until
     either plugin is turned on, which shows both (`onUserEnable`); turning it off leaves them.
