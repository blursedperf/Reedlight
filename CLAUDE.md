# Reedlight: notes for coding agents

**Names: read [`docs/names.md`](docs/names.md) first.** One name per thing, the same in the UI and the code, and no
aliases or migrations for old names (decided 2026-12-16; the owner is the only user and starts fresh). Every rename is
done: Reedlight (`reedlight`, `--rl-*` tokens, app id `io.github.blursedperf.reedlight`), the Jetty, planks,
troves. `npm run lint` fails on an old name (`scripts/names-lint.mjs`). Don't add compatibility code for old names.

A local-first, offline Markdown notes app for law students: a folder of plain `.md` files (a *trove*), a CodeMirror 6 editor with live preview, the **Jetty** (a keyboard-first tray of search and planks), tiling
panes, and a plugin API shaped like Obsidian's. GitHub: **blursedperf/Reedlight**; the website is
**blursedperf.github.io/Reedlight** (its base path follows the repo's name, from `GITHUB_REPOSITORY`). The local
folder is `reedlight`. Default branch: **`master`**. History is kept linear.

Read `PLAN.md` for the design and its *Offline guarantees*; read **`docs/mobile/PLAN.md`** before any iOS work.

## Layout

| Path | What |
|---|---|
| `packages/api` | `@reedlight/api`: the plugin API and the renderer's runtime (vault, metadata cache, workspace, editor, live preview, the Jetty's registry in `jetty-registry.ts`). `src/host.ts` is the contract with the platform (`window.reedlight`). |
| `packages/app` | Electron app: `src/main` (main process, preload bridge, `trove-files.ts`, `reedlight://app/` protocol, network lockdown), `src/renderer` (core UI, the Jetty in `jetty/` and its planks in `jetty/planks/`, `smoke.ts` end-to-end checks and screenshots, by area in `smoke/`), `build.mjs`; `packaging/` holds the icon and entitlements |
| `packages/ios` | `@reedlight/ios`: the Swift `WKWebView` shell (`Reedlight/`, `ReedlightTests/`) and its web host bridge (`src/`), in progress (see *Mobile port* below) |
| `plugins/aglc4` | Built-in plugin: AGLC4 citations (footnotes, checks, Word/HTML/PDF export) |
| `plugins/bluebook` | Built-in plugin: US Bluebook citations (Whitepages and Bluepages, preview, Word export) |
| `plugins/tasks` | Built-in plugin: the Tasks plank in the Jetty |
| `plugins/pomodoro-flashcards` | Built-in plugin: flashcards in notes and case briefs, SM-2 review, a Pomodoro timer, the Flashcards plank in the Jetty |
| `plugins/whole-tree-search` | Built-in plugin: `~` in the Jetty searches outlines (`src/parser.ts` is the Obsidian plugin's, as it was) |
| `plugins/database` | Built-in plugin: `.base` files (Obsidian Bases' YAML) open as tables of notes by their properties; `src/expr.ts` parses filter expressions by hand (no eval) |
| `plugins/daily-planner` | Built-in plugin: daily plain-Markdown notes, a **Daily** plank in the Jetty, and a Day/Week/Month workspace tab |
| `scripts/offline-audit.mjs` | Fails the build on any network API in shipped code |
| `test/visual/linux/` | Screenshot references compared by CI |

Naming, compatibility shims and what each name will become: [`docs/names.md`](docs/names.md).

Command names are short; Hotkeys shows a command's section beside it (the Jetty shows the bare name), and
`commandLabel()` drops a "Section: " prefix (a plugin's name) the name starts with.

## Commands

```bash
npm ci
npm test          # typecheck, lint (old names too: scripts/names-lint.mjs), CSS token lint, unit tests (api, app, every plugin), build, iOS web tests, offline audit
npm run smoke     # builds, then runs the Electron app headless through every end-to-end check (~1 min)
npm run shots     # screenshots; set REEDLIGHT_SMOKE_OUT=<dir> to choose where they go
node scripts/shots-diff.mjs <dir> --platform linux   # compare with test/visual/linux/
npm run check:example   # a fresh copy of the example trove, opened in the app: checks its tour and saves screenshots
```

- `npm test` and `npm run smoke` must both be green before any commit you call done.
- **Run from source (npm start, the smoke runs), the app uses its own settings folder**, *Reedlight Dev*
  (`~/Library/Application Support/Reedlight Dev/` on macOS, `~/.config/Reedlight Dev/` on Linux), never the
  installed app's. Test runs still never write even that file: the run reports `settingsUntouched: false` if it
  changed. Never write a settings file from tests.
- **How the owner works on changes** (from source, test installers of a branch, betas, releases) is in
  `docs/DEVELOPING.md`. Nothing is published until a version tag is pushed; a tag with a hyphen is a beta.
- The smoke run has a 300-second guard (`packages/app/src/main/main.ts`; `--smoke-limit=<seconds>` changes it, and
  the release's packaged-app check uses 600, as GitHub's Intel Mac ran past 180); it takes about 3 minutes on the
  owner's Mac (180 s was raised on 2026-12-21, when the checks for SPLIT_PLAN.md took the run past it).
  Stop a dev app started with `npm start` before running it: the two together run past the guard.
- **The example trove** (`packages/app/example/trove`) has a working example of every part of the app; its
  *Start here* note is a checklist of them. Keep it up to date when you add or change a feature, and its check in
  `packages/app/src/renderer/example-check.ts` with it. Its dates are written `{{example-date:+3}}` and filled in
  when it is first opened (`packages/api/src/example-dates.ts`); a file's name can hold one as `{{example-date+0}}`
  (no colon, which Windows refuses), as the daily notes in `Daily/` do. Its **Reedlight guide** folder is built from the
  website (`site/`, in its sidebar's order) by `packages/app/example/guide.mjs`, so a change to the website is a change
  to the guide in the app; a link to a heading that does not exist fails the build. New troves get `Welcome.md`
  (`packages/app/src/renderer/welcome-note.ts`), written by the main process on desktop and by native on iOS.
- In smoke checks, closing a tab (`leaf.detach()`) is asynchronous: wait (`await sleep(80)`) before counting.
  Reopen `Welcome.md` before deleting a note that is open, or later checks break.

## House style

- Tabs, TypeScript strict, Australian/British spelling in UI text and docs ("colour", "licence").
- Short, plain doc comments that say what something is for; names a user would recognise in UI text.
- `CHANGELOG.md`: an `## Unreleased` section at the top; one bold lead per change, written for users (what it does,
  where to find it), then a short "For plugins:" note when the API changed.
- One commit per change, with a message saying what changed. End commit messages with the
  `Co-Authored-By:` line your harness gives you.
- **Offline is absolute.** No network APIs, analytics, crash reporting or dependencies that reach the network.
  New code paths must pass `scripts/offline-audit.mjs`; extend it when you add a new kind of code.

## Releasing (desktop)

1. Work on a feature branch. Push it and run CI on it: `gh workflow run ci.yml --ref <branch>` (CI only runs by
   itself on `master` and pull requests).
2. If the **screenshots** job fails because screens changed on purpose, download the run's `screenshots`
   artifact, copy its PNGs (not `reedlight-smoke.png`) into `test/visual/linux/`, check each changed screen still
   shows what it is for, and commit "Screenshot references: … (from CI run N)". Run CI again until it is green.
   Screens must not depend on the date (use dates relative to today in what they show).
3. Release commit "Release X.Y.Z: <summary>": `node scripts/set-version.mjs X.Y.Z` sets the version everywhere it
   is written (the four `package.json`s, `package-lock.json`, `apiVersion` in `packages/api/src/index.ts`, both
   `MARKETING_VERSION`s in the iOS project); turn `## Unreleased` into `## vX.Y.Z`. A beta (`X.Y.Z-beta.N`, tag
   `vX.Y.Z-beta.N`) becomes a GitHub pre-release and leaves the website alone; its notes are *Unreleased*.
4. Fast-forward `master` to the branch. If `master` moved (the owner sometimes edits files on GitHub), rebase the
   branch onto it and `git push --force-with-lease` first.
5. Tag `vX.Y.Z` (annotated, "Reedlight X.Y.Z: <summary>") and push `master` and the tag. The tag runs
   `.github/workflows/release.yml`: tests, installers for Linux (x64, arm64), macOS and Windows (x64, arm64), and the
   GitHub release.

Latest release: **2.9.0**: Daily Planner's *Open when the trove opens* (`openAtStart`: today's note, the planner, or both; `openAtStart()` in the plugin's `main.ts`); the first three *After the moves* items of `SPLIT_PLAN.md`: one `insertBeside` for splitting, dropping and moving a tab, `LayoutTree.idOf` and `Workspace.layoutChanged` (in `workspace-panes.ts` and `workspace.ts`); `tidyEmpty` folds a split into a parent running the same way and gives a lone pane weight 1; the database's `OpenPopover`, `propertiesByKind()` and `CellEditor.finishEdit`. A smoke run that times out names the check it stopped in (`smokeCheck` in `main.ts`); on the owner's Mac smoke runs hung in different checks (CI passed): the cause was Chromium lowering the never-shown smoke window's priority while the Mac was busy, fixed after 2.9.0 by `backgroundThrottling: false` and the `disable-renderer-backgrounding` switches for test runs in `main.ts`. 2.8.1: the five largest files split into parts, one move at a time with no change in behaviour (`SPLIT_PLAN.md`, done; its *After the moves* list is next): AGLC4's `main.ts` (`status-bar.ts`, `commands.ts`, `editor/footnote-pane.ts`, `editor/tidy-on-leave.ts`, `export/export-file.ts`, `history/actions.ts`, `prompts/library.ts`, `import/word.ts`, `layout/preview-pane.ts`), the Daily Planner's `view.ts` (`planner-context.ts` and a file per card or view: `schedule.ts`, `tasks-card.ts`, `notes-card.ts`, `month-view.ts`, `week-view.ts`, `mini-calendar.ts`, `task-row.ts`), the database's `view.ts` (`body-context.ts`, `table.ts`, `columns.ts`, `toolbar.ts`, `popover.ts`, `menus.ts`, `board.ts`, `sort-editor.ts`, `filter-editor.ts`, `cell-editor.ts`, `save-guard.ts`), `workspace.ts` (`workspace-layout.ts`, `workspace-open.ts`, `workspace-panes.ts`, `workspace-drag.ts`) and the Jetty's `jetty.ts` (`build.ts`, `focus-memory.ts`, `sizing.ts`, `tabs.ts`, `docking.ts`, `results.ts`, `keys.ts`); a docked plank's tab bar shows its line again (`.jetty-pinned-tabs` is transparent over the head's line). 2.8.0: Plain Light and Plain Dark are the default palettes (`plain-light`, `plain-dark` in `themes/palettes.ts`; white and very dark grey, high contrast, green accent; Plain Light's chrome `#f8f8f8` is exempt from `CHROME_STEP`; `--rl-strong`/`--rl-em` colour bold and italic); the Jetty and popups follow the mode by default (`chromeColours` defaults to `'theme'`; `chromeColoursDark: 'light'` gives light surfaces in dark mode through `body.light-chrome-in-dark`, whose derived variables tokens.css works out again); one keycap style everywhere (`.keycap` in `base.css`); list rows are inset (`--row-inset`) and every row highlight ends `padding-box`, held by a test in `core.test.ts`; `#` and `>` show only with the caret beside them (`lineStart` in `live-preview.ts`). 2.7.0: the keyboard reaches everything a click does (an audit; `smoke/keyboard.ts` fails on any button, tab or resize edge the keyboard cannot reach): ⌥ and the arrows move Daily Planner items (`keyMoves`, a block's own keys for its times; Month items stay previews), pane dividers (`resizeKeys` in `workspace-split.ts`), the Jetty's edge and pinned edges resize by the arrows, status bar items are Tab stops (`statusBarKeys` in `app.ts`), ⌥← ⌥→ move plank tabs and looseleaf spines, and `editor:preview-link` previews the link at the cursor (`previewAtCursor`); bolder, brighter reeds on the icon; an Xcode Cloud script (`packages/ios/Reedlight/ci_scripts/ci_post_clone.sh`). 2.6.0: the Daily Planner takes drags (tasks and time blocks onto the hours, between tasks, to another day, week or month: `plugins/daily-planner/src/drag.ts`, `PlannerStore.moveItem`; hold over ‹ › to turn the page), draws a time block down the hours and resizes one by its edges (`retimeBlock`, `setLineTime`), is white like note pages, and draws every task state as notes do with a click cycling them (`createTaskBox`, `cycleTask`, `setLineState`); AGLC4 and Bluebook number headings in the editor only in assignments (`headingsNumbered` in each plugin's `scope.ts`); Reedlight Day's chrome is lighter (`#c4ecae`); the icon's reeds are larger; looseleaf's sideways scrollbar lies over the foot of the pages (`.workspace-stack-scrollbar`); the folded Jetty sidebar's strip has a button per plank; the keyboard: ← → along the tab bar reach New tab and the tab list (`WorkspaceTabs.stepStrip`, which sends `reedlight-tabs-edge` past its ends), looseleaf spines are the tabs (↑ from Back to the spine, ↑ from a spine to New tab), and a folded sidebar's strip (the Jetty's or a pinned plank's) is reached by ← past the nearest pane's first stop or ↑ from the tabs. 2.5.0: Reedlight Day redone (white notes, spring-green chrome, deep green top bar, walnut and gold Jetty; the old one kept as Reedlight Young), a new icon (`docs/design/app-icon.svg`, two green reeds on black) and the website in Reedlight Day; **footnotes are written in the Cite plank**: `app:insert-footnote` (Super+Alt+F, in `jetty/planks.ts`) opens it at the kinds of source, its "Write it yourself" runs a citation plugin's `insert-blank-footnote`, and AGLC4's and Bluebook's inline next-element hints, suggestions as you type, kinds lists and snippets are removed (the owner found them broken and unpredictable; paragraph prompts stay); the Daily Planner and Pomodoro Flashcards (Study plank renamed **Flashcards**) are navigable by arrows everywhere (`moveByArrows`/`ItemView.useArrowKeys` in `packages/api/src/arrow-keys.ts`, `plank-keys.ts`, `data-jetty-key`); the Daily Planner opens tasks at the end of their line in a looseleaf pane of their own, draws every task state, has plain text fields and a calm task hover with no press shrink; no native drop-downs (`themedSelects`); toolbars sit 4px under the tab bar. 2.4.1: the Trove plank tidied: Recent is one folded row (`.jetty-fold`), the trove name shows a "Menu" button (`.jetty-trove-menu-hint`), folders in Files no longer open by themselves to follow the open note (Show in Trove and header crumbs still reveal), and an open folder's contents are a `.jetty-tree-group` that takes drops (`dropIntoFolder(el, app, folder, also?)`: the innermost target wins). 2.4.0: the polish audit and the Trove plank. Shared parts for plugins (`ItemView.addToolbar`, Segments, keycaps, `setTooltip`, `ask`; popups in the Jetty's colours, `CHROME_SURFACES`; a CSS token lint); Bluebook mirrors AGLC4 (commands, preview split, `registerPdfExport`/`pdfExportClaimed` so a citation plugin's PDF export replaces core's); footnotes are numbers everywhere; a first heading that repeats the note's name is hidden (`inline-title.ts`; a note opens below it, in `makeState`); embeds and pictures in AGLC4/Bluebook pages and exports (`expandEmbeds`, `pagePicture` in `packages/api/src/expand-embeds.ts`); the iPhone Jetty bar is timber; CI takes iPhone screenshots on a macOS runner (`ios-screenshots` job; its runner sometimes never starts: rerun with `gh run rerun <id> --failed`), and both `test/visual/linux/` and `test/visual/ios/` come from CI. The marked-folder plank is removed (`names-lint` fails on its old name): the Trove plank is Pinned, Recent and Files; its name and the status bar's trove name open the trove menu (`showTroveMenu` in `troves.ts`); the status bar's lock has a right-click menu; Export as Markdown or HTML is `app:export-note` (`export-note.ts`). 2.3.0: new troves (the Generic layout, `genericPlanks()` in `jetty/planks-model.ts`) start with Trove, Daily, Tasks, Properties and Layout, and `GENERIC_PLUGINS` adds Database; Database's manifest sets `defaultEnabled: true`, so every new trove has it on (the first smoke check expects only Database on at start); the Welcome note suggests the plugins that start off; the website's home page features Tasks and the Daily Planner, with a fixed-week screenshot, `61-daily-planner-week` (taken with the planner alone in the window, `setMainLayout`, the panes put back afterwards). 2.2.0: Reedlight Day and Reedlight Night are the default palettes (`DEFAULT_CONFIG` in `packages/api/src/app.ts`); a palette may carry `chrome` (its own Jetty and dialog colours, in light or dark mode, with its own accent: gold on Reedlight's timber, applied by `ThemeManager.apply` in `themes/manager.ts`), its own `rl-chrome` (kept by `surfaceVars`), and Jetty button colours (`rl-jetty-button`, `-fg`, `-line`, `-hover`, `-key`, `-key-rgb`); Crisp's chrome has a hint of teal; the main screenshots are `01-main-light`/`01-main-dark`. Also: line commands keep the cursor after a new marker (`caretAfterEdit` in `line-edits.ts`), a note opens after the marker under its heading (`bodyStart`), Indent and Outdent commands and keyboard-bar buttons, tidier iPhone plank tabs (`updateTabsOverflow` in `jetty.ts`, sticky fades in `compact.css`), a tidier daily planner (week titles wrap, `minmax(0, 1fr)` columns), and a narrow frameless window keeps the top bar as a drag strip. Palettes still carry a dozen unused `reedlight-*` tokens left from the rename; the complete-palettes test requires them. 2.1.2: the Jetty button closes an open Jetty (`onFocusOut` in `jetty/jetty.ts` leaves a focus move onto the handle to the button's click); a tab's hover keeps clear of the strip's line; the looseleaf tab strip is a setting, `looseleafTabStrip`, off by default (`body.looseleaf-tab-strip`; on, `WorkspaceTabs.updateStackInsets` keeps it over the pages' bodies); database group labels cover the strip left of the table like the names column; `--rl-chrome-hover` is worked out again in the dark Jetty and dialogs (a var() mixed on body keeps body's value). 2.1.1: no WebKit tap highlight (`-webkit-tap-highlight-color: transparent` on `html` in `base.css`; iOS laid a pale box over tapped controls that washed out their text), held by a smoke check in `smoke/compact.ts`. 2.1.0: the crisp look (`docs/design/crisp.md`): `surfaceVars` in `packages/api/src/themes/contrast.ts` works out `--rl-chrome`, `--rl-line` and `--rl-hairline` for every palette (lines 3:1, chrome a 6 L* step, lighter in dark palettes), connected tabs of one width, unfocused panes step back, chrome bars and controls, small corners; looseleaf tabs keep their tab strip. 2.0.0: the full rework of names (`REFACTOR_PLAN.md`, Phases 0 to 5): one name per thing, no aliases, new app ids, settings folder, `.reedlight/` trove folder and lock format, so 2.0 reads nothing 1.x kept; people coming from 1.x follow the website's *Moving to Reedlight 2* (`site/upgrading.md`). 1.16.1: importing a Word document asks whether it is an AGLC4 assignment (`importWord`/`writeImport` in the plugin's `main.ts`); yes adds every AGLC4 property (`withAssignmentProperties` in `src/template.ts`, which keeps properties the document already has), no adds none. 1.16.0: the AGLC4 workflow. The page preview follows the cursor and goes to the note on a click (`src/layout/sync.ts` matches footnotes by reading order, every reference counted, and other paragraphs by their opening words, through `plainWords`), is a toggle (⌥⌘P, and a **Preview** bottom-bar button while an AGLC4 note has the focus, `updatePreviewButton` in the plugin's `main.ts`), follows `file-open` as well as tab changes, and moves to the most recently used open note when its note closes (`moveOn` in `layout/view.ts`). The footnote pane is a strip (`shrinkBelow`, `FOOTNOTE_PANE_SHARE`), closes when its note leaves the main pane, and lets go of a note opened in it by the user (`checkFootnotePane`, `footnoteFile`). Hovering a footnote number shows the footnote (`renderFootnote` in `editor/extension.ts`). Word import finds parts through the package's relationships (`findParts`), keeps `w:moveTo` and `w:dir` runs, maps Symbol and Wingdings characters (`symbolChar`); export strips characters XML cannot hold (`xmlSafe`) and is en-AU. AGLC4 headings are the default (`headingScheme: 'aglc'`; saved settings keep theirs). A new plugin API, `Plugin.registerTemplate` (`packages/api/src/builtin-templates.ts`), lists plugin templates with the templates folder's (`allTemplates` in `templates.ts`); AGLC4's is `src/template.ts`. 1.15.8: moving a footnote number renumbers AGLC4 footnotes at once (`renumberInPlace` in `plugins/aglc4/src/footnotes.ts`, run from `syncSnapshot` in `editor/extension.ts` when the footnote order changed since the last consistent state, the Renumber setting is on, and the change was made in that editor, not mirrored from another pane; cross-references are then remapped against the relabelled old order). 1.15.7: AGLC4's **Count footnotes in the word count** setting (`countFootnotes`, `withoutFootnotes` in `plugins/aglc4/src/footnotes.ts`) through a new plugin API, `registerWordCountFilter` (`packages/api/src/word-count.ts`; core's word count in `core.ts` redoes the count on the workspace's `word-count-change`). Looseleaf spines drag as tabs (`dropAt`/`showDrop` in `workspace.ts`; a spine activates on click, not mousedown, so a press can start a drag and its × is not slid away). A note opens at its top: `onLoadFile` in `markdown-view.ts` resets the scroll before `setState` (after it, CodeMirror keeps the old position and a later scroll to a line does nothing). An embed-only line has no height, so CodeMirror cannot scroll to it: `scrollToEmbedLine` in `live-preview.ts` scrolls by its block (a scroll handler runs during layout and may not call `coordsAtPos`). The website has a No warranty page (`site/disclaimer.md`), also linked from the README and each release's notes. 1.15.6: the Jetty key is shown beside *Jetty* in the top bar (`.jetty-handle-key`, set in `syncHandleTitle` in `jetty/jetty.ts`; this reverses the 2026-12-08 removal of handle keycaps, the other inline hints stay gone). The main process serves a trove's own plugin files only once the trove is trusted (`troveTrusted` in `main.ts`), and database formulas look up only the file's own names (`formulaValue` in `plugins/database/src/expr.ts`). Build tools updated by `npm audit fix`; the remaining audit findings need tar 8 or electron-builder 25 and stay. 1.15.5: picking a looseleaf tab slides it fully into view (`WorkspaceTabs.revealStacked` in `packages/api/src/workspace-tabs.ts`; the tabs are sticky, so `scrollIntoView` took a folded one for shown). 1.15.4: opening a note from a database defaults to a new tab and holding Super (⌘/Ctrl) opens it in the same tab (`openNote` callers in `plugins/database/src/view.ts`); embedded code blocks and media embeds are excluded from the `editor` hotkey context (`keyContexts` in `packages/api/src/app.ts`) so Mod+Enter inside an embedded database is not hijacked by `editor:toggle-task`. 1.15.3: the repo is blursedperf/Reedlight and the website blursedperf.github.io/Reedlight (the old address is a 404; GitHub redirects only the repo); the Welcome note, the example guide's links and the site's icons follow. The site deploys on a version tag, or by hand with `gh workflow run site.yml --ref master`. 1.15.2: a larger, brighter app icon on macOS and iOS (since replaced: the icon is now `docs/design/app-icon.svg`, two bright green reeds on black, and every icon, the website's too, comes from it; the commands are at the top of `scripts/app-icon.swift`). 1.15.1: 1.15.0 as it was, with the release's packaged-app check given 600 s (`--smoke-limit`); 1.15.0 was tagged but its macOS job ran past the 180-second guard three times, so it has no installers. 1.15.0: the arrows go up from a note's title to its Back and Forward (`navKeys`, `focusHeader`, `focusBody` in `view.ts`; the title sends `reedlight-header-up`), its tab, and the Jetty (the tab sends `reedlight-tabs-up`, which `jetty.ts` answers); Back and Forward are greyed with `aria-disabled`, not `disabled`, so the arrows stop on them; Enter on a tab keeps the keyboard on the tabs. Menus give the keyboard back to what opened them however they close (`Menu.hide` in `ui.ts`). The cursor beside a drawn block is a short line along its edge (`caretBesideBlock` in `code-blocks.ts`); CodeMirror shows the caret only in a focused editor, so the smoke check adds `cm-focused` itself. 1.14.2: keyboard moves step over a note's properties table, never into its YAML (`stepOverProperties`, a transaction filter on `select` moves, in `properties-editor.ts`; ← at the text's start goes to Add property). 1.14.1: saves, deletes and renames on Windows retry for about a second while another program holds the file (`withRetry` in `packages/app/src/main/retry.ts`). 1.14.0: the keyboard everywhere. ⇧F10 or the menu key opens the right-click menu of what has the keyboard (`context-key.ts`; in the text at the cursor, with spelling fixes for the word being typed); the Daily planner's keys, calendars and hours (`keys()`, `calendarKeys()` in its `view.ts`); ⌥← ⌥→ moves a tab (`WorkspaceTabs.moveTab`) and resizes a database column (`resizeBy`); Enter and Shift+arrows choose PDF text (`textKeys`, with `Selection.modify`); `data-alt-arrows` keeps Alt+arrows from the app's hotkeys (Go back on Windows and Linux). A database block's edges are outside it (`blockEdge`, `atEdge` in `code-blocks.ts`) and a database embed's link hides off its line (`embedShows`). The offscreen smoke window fires no focus events: checks set the active leaf themselves or dispatch `focusout`. Windows can refuse a rename or delete with EPERM while another program holds the file for a moment: the main process's file writes go through `withRetry` (`retry.ts`); if CI still fails that way, re-run it. 1.13.2: a database text cell shown on more than one line (`linesOf(view) !== 1`) is edited in a growing `textarea.database-input` in `edit()`, line breaks turned to spaces. 1.13.1: /database asks for a name and makes `<name>.base` beside the note, embedded (`newDatabase` in `slash.ts`; the block is now /database written in this note), with the keyboard on its Filter button (`focusFilter`); New database asks for a name (`askName` in the plugin's `main.ts`). Filter and Sort drop-downs are a keyboard grid (`popover()` in `view.ts`) and fold on focusout; the offscreen smoke window sends no focus events, so its check dispatches `focusout` itself. 1.13.0 added New, lines and limit, the keyboard everywhere and arrows in from a note (`reedlight-enter`/`reedlight-leave`, `embedArrowKeys` in `code-blocks.ts`). The smoke run can occasionally pass the 180-second guard on the owner's Mac; run it again before looking for a hang. 0.33.2 was tagged but its release run failed, so it has no installers. Ask the owner before pushing tags or releasing.

## Mobile port (iPhone and iPad)

Follow **`docs/mobile/PLAN.md`** in order: it has the rules for agents (§0), the architecture (a thin Swift
`WKWebView` shell, an `reedlight://` scheme handler, a bridge with the same channel names as `preload.ts`) and the
phases with checkboxes. Record decisions in `docs/mobile/decisions.md`. Stop and ask where the plan says to.

State on 2026-12-04:

- **The owner's devices, in order: macOS, then iPhone; the iPad is a distant third** (`docs/mobile/decisions.md` §8).
  Phase 2 is the iPhone, with full editing; Phase 3 is the iPad, later and trimmed.
- **Phases 0 to 2 are built and on `master`** (`ios-scaffold` was merged at 0.22.0; don't work on it). That covers:
  - the Swift shell (`packages/ios/Reedlight/`);
  - troves from the folder picker, and Reedlight's own folder in iCloud Drive (0.26.6, 0.26.10);
  - iCloud change watching, the conflict guard and conflict versions, and streaming media;
  - the compact layout, the Jetty from the bottom, the keyboard toolbar, long-press menus, Share… and Export to
    PDF, pinch zoom, touch density and background locking.
  Checks: the page's smoke run in WebKit (`npm run test:xcode -w @reedlight/ios`, about 70 s) and iPhone
  screenshots (`npm run shots:ios -w @reedlight/ios`, baselines in `test/visual/ios/`). The owner's device exit
  checks have both passed (confirmed 2026-12-04): Phase 1, syncing with the Mac both ways and a forced conflict;
  Phase 2, a week of daily use on the iPhone.
- **Face ID unlock is designed in `docs/jetty/locking.md` and waits for the owner's sign-off: do not build it
  before then.**
- **Phase 3 (iPad) hasn't started.**
- **Phase 4 (release) is partly done** (ticked in `docs/mobile/PLAN.md`):
  - done: the privacy manifest (`App/PrivacyInfo.xcprivacy`) and the `Info.plist` keys (Files app sharing,
    orientations);
  - done: export encryption, answered in App Store Connect rather than in `Info.plist`;
  - done: App Store screenshots and header images (`npm run shots:store -w @reedlight/ios`);
  - done: `scripts/set-version.mjs` sets the iOS `MARKETING_VERSION` and a new, higher build number
    (`CURRENT_PROJECT_VERSION`) for every version;
  - builds go to TestFlight (`docs/DEVELOPING.md`, *iPhone*). The owner is setting up Xcode Cloud; its manifest is
    `Reedlight.xcodeproj/xcshareddata/xcodecloud/manifest.json`, managed by Xcode. Leave it alone unless asked;
  - not done: neither `ci.yml` nor `release.yml` builds or tests the iOS app (`release.yml`'s macOS job is the
    desktop app).
- Debug builds take `-openExample` (opens the example trove); temporary `console.warn` lines reach the system
  log through the console relay, which is how layout was measured on the simulators.
- The native tasks need **macOS with Xcode**. On Linux, do the TypeScript tasks only and list what is left.

Setting up on a Mac:

```bash
xcode-select --install            # if `xcodebuild -version` fails; also open Xcode once to install components
gh repo clone blursedperf/Reedlight reedlight && cd reedlight
npm ci && npm test
claude                            # Claude Code, started in the repo folder
```

To run on a device: connect the iPhone or iPad, trust the Mac, turn on Developer Mode (Settings → Privacy &
Security), pick a signing team in the Xcode project, then build to the device.

Open questions for the owner are listed in `docs/mobile/PLAN.md` §6. Still open: Face ID unlock, several
windows on the iPad, and the App Store name. Settled: iOS 17 minimum, iCloud Drive (not Syncthing), bundle id
`io.github.blursedperf.reedlight` (iCloud container `iCloud.io.github.blursedperf.reedlight`).
