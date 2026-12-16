# Reedlight (formerly Fen, Obiterism, Caselore, Docketeer and Quire): notes for coding agents

**The app is called Reedlight** in everything a person reads (since 1.11.0): window title, product name, installers
(`Reedlight-*`), the website and guide, the example pond (*Reedlight example*, *Reedlight tour*, *Reedlight guide*),
the iOS display name, the iCloud folder's name and the GitHub repo (blursedperf/Reedlight since 2026-12-14; it was
blursedperf/fen, and the local folder may still be `fen`). The rename was shallow, on purpose: the code, the bundle id, `@fen/*`, `window.fen`, `fen://`, `.fen/`, `fen.json`, `FEN_SMOKE_OUT`,
`fen-locked`, the Xcode project (`packages/ios/Fen`) and the Linux package and command (`fen`) keep the name Fen.
Two things keep "Fen" because they are stored: the user-data folder (`USER_DATA_NAME` in `user-data.ts`: settings
in `…/Fen`, `Fen Dev` from source) and the iOS pond places (`iCloud Drive/Fen/…`, `On My iPhone/Fen/…`, keys of the
saved list and the page's pond path), which the page shows as Reedlight (`displayLocation` in `homebases.ts`).
Write *Reedlight* in new UI text and docs; keep Fen in code names.


A local-first, offline Markdown notes app for law students: a folder of plain `.md` files (a *pond*), a
CodeMirror 6 editor with live preview, the **Jetty** (a keyboard-first tray of search and panels; called the Docket until 0.32.7), tiling panes,
and a plugin API shaped like Obsidian's. GitHub: **blursedperf/Reedlight** (renamed from blursedperf/quire, then
blursedperf/Docketeer, blursedperf/caselore, blursedperf/obiterism and blursedperf/fen; GitHub redirects the old URLs, but not the website's, which is
at **blursedperf.github.io/Reedlight**; the site's base path follows the repo's name, from `GITHUB_REPOSITORY`). Default branch: **`master`**. History is kept linear.

Read `PLAN.md` for the design and its *Offline guarantees*; read **`docs/mobile/PLAN.md`** before any iOS work.

## Layout

| Path | What |
|---|---|
| `packages/api` | `@fen/api`: the plugin API and the renderer's runtime (vault, metadata cache, workspace, editor, live preview, Docket registry). `src/host.ts` is the contract with the platform (`window.fen`). |
| `packages/app` | Electron app: `src/main` (main process, preload bridge, `homebase-files.ts`, `fen://app/` protocol, network lockdown), `src/renderer` (core UI, Docket, panels, `smoke.ts` end-to-end checks and screenshots), `build.mjs`; `packaging/` holds the icon and entitlements |
| `packages/ios` | `@fen/ios`: the Swift `WKWebView` shell (`Fen/`, `FenTests/`) and its web host bridge (`src/`), in progress (see *Mobile port* below) |
| `plugins/aglc4` | Built-in plugin: AGLC4 citations (footnotes, checks, Word/HTML/PDF export) |
| `plugins/bluebook` | Built-in plugin: US Bluebook citations (Whitepages and Bluepages, preview, Word export) |
| `plugins/task-docket` | Built-in plugin: the Tasks panel in the Docket |
| `plugins/pomodoro-flashcards` | Built-in plugin: flashcards in notes and case briefs, SM-2 review, a Pomodoro timer, the Study panel in the Docket |
| `plugins/whole-tree-search` | Built-in plugin: `~` in the Docket searches outlines (`src/parser.ts` is the Obsidian plugin's, as it was) |
| `plugins/database` | Built-in plugin: `.base` files (Obsidian Bases' YAML) open as tables of notes by their properties; `src/expr.ts` parses filter expressions by hand (no eval) |
| `plugins/daily-planner` | Built-in plugin: daily plain-Markdown notes, a **Daily** plank in the Jetty, and a Day/Week/Month workspace tab |
| `scripts/offline-audit.mjs` | Fails the build on any network API in shipped code |
| `test/visual/linux/` | Screenshot references compared by CI |

Internal names are Fen's (since 0.27.0): `@fen/*` workspaces, `fen://app/`, `window.fen`,
the `.fen/` folder in each homebase, `subjects.json` (formerly units), `fen.json`, `--fen-*` CSS tokens,
`core:subjects`, `FEN_SMOKE_OUT`. Use these in new code.

Keep the old names working; never remove these compatibility shims: the `@obiterism/api` and `@quire/api` import map
aliases, `window.obiterism` and `window.quire`, `--ob-*` and `--doom-*` CSS fallbacks, `core:units`, automatic
migration from `.obiterism/`/`.quire/`, `units.json`, and `obiterism.json`/`quire.json`, `OBITERISM_SMOKE_OUT` and
`QUIRE_SMOKE_OUT`, decryption of v2 (`obiterism-note-v2`) and v1 (`quire-note-v1`) locked notes (new notes are sealed
as v3), and the `aglc-citations` plugin id. `AGENTS.md` lists the same rules; `docs/mobile/decisions.md` §1 has the
history and how each old name keeps working.

Ponds were called *homebases* until 0.32.6. Every word a person reads says *pond*, and so do new APIs (`app.pond`,
`--pond=`); the code still says `homebase` (`homebases.ts`, `HomebaseFS`, `homebaseTemplates`), and these stay as
they are because they are stored or public: the `core:homebase` panel id, the `app:*-homebase*` command ids, the
`homebaseTemplates` setting, `app.homebase`, `--homebase=`, and the iOS `homebases` key. Command names are short;
Hotkeys shows a command's section beside it (the Jetty shows the bare name), and `commandLabel()` drops a "Section: " prefix (a
plugin's name) the name starts with.

The Jetty was called the *Docket* until 0.32.7. Every word a person reads (labels, tooltips, aria labels, command
names, the guide) says *Jetty*; the code still says `docket` everywhere, and it stays: the `Docket` class and
`docket/` folder, `DocketPanel`, `registerDocketPanel`, `docket-*` CSS classes, the `app:docket*` command ids, the
`docket` hotkey context and settings keys, and the screenshot names. "Docket" stays a search alias of "Open or close
the Jetty". The **Task Docket** plugin keeps its name, and Bluebook's "Docket number" is the legal term.

The Jetty's *panels* are called **planks**, and *subjects* (the top folders you mark, above topics) are called
**stashes**, since 0.33.6. Every word a person reads says *plank* and *stash*; the code still says `panel` and
`subject`/`unit` and stays that way, because much of it is stored or public: `DocketPanel`, `registerDocketPanel`,
`app.docket.*Panel*`, `docket-panel` CSS classes, `.fen/panels.json`, the `core:subjects` panel id,
`subjects.json` and its `"subject"` values, and command ids such as `app:arrange-panels` and `app:docket-panel-N`.
Old words stay as search aliases of renamed commands. A note property named `subject` is the user's own and is
not renamed; neither is "subject" meaning a university subject in prose.

## Commands

```bash
npm ci
npm test          # typecheck, CSS token lint, unit tests (api, app, every plugin), build, iOS web tests, offline audit
npm run smoke     # builds, then runs the Electron app headless through every end-to-end check (~1 min)
npm run shots     # screenshots; set FEN_SMOKE_OUT=<dir> to choose where they go
node scripts/shots-diff.mjs <dir> --platform linux   # compare with test/visual/linux/
npm run check:example   # a fresh copy of the example pond, opened in the app: checks its tour and saves screenshots
```

- `npm test` and `npm run smoke` must both be green before any commit you call done.
- **Run from source (npm start, the smoke runs), the app uses its own settings folder**, *Fen Dev*
  (`~/Library/Application Support/Fen Dev/` on macOS, `~/.config/Fen Dev/` on Linux), never the
  installed app's. Test runs still never write even that file: the run reports `settingsUntouched: false` if it
  changed. Never write a settings file from tests.
- **How the owner works on changes** (from source, test installers of a branch, betas, releases) is in
  `docs/DEVELOPING.md`. Nothing is published until a version tag is pushed; a tag with a hyphen is a beta.
- The smoke run has a 180-second guard (`packages/app/src/main/main.ts`; `--smoke-limit=<seconds>` changes it, and
  the release's packaged-app check uses 600, as GitHub's Intel Mac ran past 180); it takes about 100 s on the owner's Mac.
  Stop a dev app started with `npm start` before running it: the two together run past the guard.
- **The example pond** (`packages/app/example/homebase`) has a working example of every part of the app; its
  *Start here* note is a checklist of them. Keep it up to date when you add or change a feature, and its check in
  `packages/app/src/renderer/example-check.ts` with it. Its dates are written `{{example-date:+3}}` and filled in
  when it is first opened (`packages/api/src/example-dates.ts`); a file's name can hold one as `{{example-date+0}}`
  (no colon, which Windows refuses), as the daily notes in `Daily/` do. Its **Reedlight guide** folder is built from the
  website (`site/`, in its sidebar's order) by `packages/app/example/guide.mjs`, so a change to the website is a change
  to the guide in the app; a link to a heading that does not exist fails the build. New ponds get `Welcome.md`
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
   artifact, copy its PNGs (not `fen-smoke.png`) into `test/visual/linux/`, check each changed screen still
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

Latest release: **1.16.1**: importing a Word document asks whether it is an AGLC4 assignment (`importWord`/`writeImport` in the plugin's `main.ts`); yes adds every AGLC4 property (`withAssignmentProperties` in `src/template.ts`, which keeps properties the document already has), no adds none. 1.16.0: the AGLC4 workflow. The page preview follows the cursor and goes to the note on a click (`src/layout/sync.ts` matches footnotes by reading order, every reference counted, and other paragraphs by their opening words, through `plainWords`), is a toggle (⌥⌘P, and a **Preview** bottom-bar button while an AGLC4 note has the focus, `updatePreviewButton` in the plugin's `main.ts`), follows `file-open` as well as tab changes, and moves to the most recently used open note when its note closes (`moveOn` in `layout/view.ts`). The footnote pane is a strip (`shrinkBelow`, `FOOTNOTE_PANE_SHARE`), closes when its note leaves the main pane, and lets go of a note opened in it by the user (`checkFootnotePane`, `footnoteFile`). Hovering a footnote number shows the footnote (`renderFootnote` in `editor/extension.ts`). Word import finds parts through the package's relationships (`findParts`), keeps `w:moveTo` and `w:dir` runs, maps Symbol and Wingdings characters (`symbolChar`); export strips characters XML cannot hold (`xmlSafe`) and is en-AU. AGLC4 headings are the default (`headingScheme: 'aglc'`; saved settings keep theirs). A new plugin API, `Plugin.registerTemplate` (`packages/api/src/builtin-templates.ts`), lists plugin templates with the templates folder's (`allTemplates` in `templates.ts`); AGLC4's is `src/template.ts`. 1.15.8: moving a footnote number renumbers AGLC4 footnotes at once (`renumberInPlace` in `plugins/aglc4/src/footnotes.ts`, run from `syncSnapshot` in `editor/extension.ts` when the footnote order changed since the last consistent state, the Renumber setting is on, and the change was made in that editor, not mirrored from another pane; cross-references are then remapped against the relabelled old order). 1.15.7: AGLC4's **Count footnotes in the word count** setting (`countFootnotes`, `withoutFootnotes` in `plugins/aglc4/src/footnotes.ts`) through a new plugin API, `registerWordCountFilter` (`packages/api/src/word-count.ts`; core's word count in `core.ts` redoes the count on the workspace's `word-count-change`). Looseleaf spines drag as tabs (`dropAt`/`showDrop` in `workspace.ts`; a spine activates on click, not mousedown, so a press can start a drag and its × is not slid away). A note opens at its top: `onLoadFile` in `markdown-view.ts` resets the scroll before `setState` (after it, CodeMirror keeps the old position and a later scroll to a line does nothing). An embed-only line has no height, so CodeMirror cannot scroll to it: `scrollToEmbedLine` in `live-preview.ts` scrolls by its block (a scroll handler runs during layout and may not call `coordsAtPos`). The website has a No warranty page (`site/disclaimer.md`), also linked from the README and each release's notes. 1.15.6: the Jetty key is shown beside *Jetty* in the top bar (`.docket-handle-key`, set in `syncHandleTitle` in `docket/docket.ts`; this reverses the 2026-12-08 removal of handle keycaps, the other inline hints stay gone). The main process serves a pond's own plugin files only once the pond is trusted (`pondTrusted` in `main.ts`), and database formulas look up only the file's own names (`formulaValue` in `plugins/database/src/expr.ts`). Build tools updated by `npm audit fix`; the remaining audit findings need tar 8 or electron-builder 25 and stay. 1.15.5: picking a looseleaf tab slides it fully into view (`WorkspaceTabs.revealStacked` in `packages/api/src/workspace.ts`; the tabs are sticky, so `scrollIntoView` took a folded one for shown). 1.15.4: opening a note from a database defaults to a new tab and holding Super (⌘/Ctrl) opens it in the same tab (`openNote` callers in `plugins/database/src/view.ts`); embedded code blocks and media embeds are excluded from the `editor` hotkey context (`keyContexts` in `packages/api/src/app.ts`) so Mod+Enter inside an embedded database is not hijacked by `editor:toggle-task`. 1.15.3: the repo is blursedperf/Reedlight and the website blursedperf.github.io/Reedlight (the old address is a 404; GitHub redirects only the repo); the Welcome note, the example guide's links and the site's icons follow. The site deploys on a version tag, or by hand with `gh workflow run site.yml --ref master`. 1.15.2: a larger, brighter app icon on macOS and iOS (`scripts/app-icon.swift`, crop 191,190,640 and tone 0.45,0.85; the command is at the top of the script; Windows' icon and the website's favicons are separate files, unchanged). 1.15.1: 1.15.0 as it was, with the release's packaged-app check given 600 s (`--smoke-limit`); 1.15.0 was tagged but its macOS job ran past the 180-second guard three times, so it has no installers. 1.15.0: the arrows go up from a note's title to its Back and Forward (`navKeys`, `focusHeader`, `focusBody` in `view.ts`; the title sends `fen-header-up`), its tab, and the Jetty (the tab sends `fen-tabs-up`, which `docket.ts` answers); Back and Forward are greyed with `aria-disabled`, not `disabled`, so the arrows stop on them; Enter on a tab keeps the keyboard on the tabs. Menus give the keyboard back to what opened them however they close (`Menu.hide` in `ui.ts`). The cursor beside a drawn block is a short line along its edge (`caretBesideBlock` in `code-blocks.ts`); CodeMirror shows the caret only in a focused editor, so the smoke check adds `cm-focused` itself. 1.14.2: keyboard moves step over a note's properties table, never into its YAML (`stepOverProperties`, a transaction filter on `select` moves, in `properties-editor.ts`; ← at the text's start goes to Add property). 1.14.1: saves, deletes and renames on Windows retry for about a second while another program holds the file (`withRetry` in `packages/app/src/main/retry.ts`). 1.14.0: the keyboard everywhere. ⇧F10 or the menu key opens the right-click menu of what has the keyboard (`context-key.ts`; in the text at the cursor, with spelling fixes for the word being typed); the Daily planner's keys, calendars and hours (`keys()`, `calendarKeys()` in its `view.ts`); ⌥← ⌥→ moves a tab (`WorkspaceTabs.moveTab`) and resizes a database column (`resizeBy`); Enter and Shift+arrows choose PDF text (`textKeys`, with `Selection.modify`); `data-alt-arrows` keeps Alt+arrows from the app's hotkeys (Go back on Windows and Linux). A database block's edges are outside it (`blockEdge`, `atEdge` in `code-blocks.ts`) and a database embed's link hides off its line (`embedShows`). The offscreen smoke window fires no focus events: checks set the active leaf themselves or dispatch `focusout`. Windows can refuse a rename or delete with EPERM while another program holds the file for a moment: the main process's file writes go through `withRetry` (`retry.ts`); if CI still fails that way, re-run it. 1.13.2: a database text cell shown on more than one line (`linesOf(view) !== 1`) is edited in a growing `textarea.database-input` in `edit()`, line breaks turned to spaces. 1.13.1: /database asks for a name and makes `<name>.base` beside the note, embedded (`newDatabase` in `slash.ts`; the block is now /database written in this note), with the keyboard on its Filter button (`focusFilter`); New database asks for a name (`askName` in the plugin's `main.ts`). Filter and Sort drop-downs are a keyboard grid (`popover()` in `view.ts`) and fold on focusout; the offscreen smoke window sends no focus events, so its check dispatches `focusout` itself. 1.13.0 added New, lines and limit, the keyboard everywhere and arrows in from a note (`fen-enter`/`fen-leave`, `embedArrowKeys` in `code-blocks.ts`). The smoke run can occasionally pass the 180-second guard on the owner's Mac; run it again before looking for a hang. 0.33.2 was tagged but its release run failed, so it has no installers. Ask the owner before pushing tags or releasing.

## Mobile port (iPhone and iPad)

Follow **`docs/mobile/PLAN.md`** in order: it has the rules for agents (§0), the architecture (a thin Swift
`WKWebView` shell, an `fen://` scheme handler, a bridge with the same channel names as `preload.ts`) and the
phases with checkboxes. Record decisions in `docs/mobile/decisions.md`. Stop and ask where the plan says to.

State on 2026-12-04:

- **The owner's devices, in order: macOS, then iPhone; the iPad is a distant third** (`docs/mobile/decisions.md` §8).
  Phase 2 is the iPhone, with full editing; Phase 3 is the iPad, later and trimmed.
- **Phases 0 to 2 are built and on `master`** (`ios-scaffold` was merged at 0.22.0; don't work on it). That covers:
  - the Swift shell (`packages/ios/Fen/`);
  - homebases from the folder picker, and Fen's own folder in iCloud Drive (0.26.6, 0.26.10);
  - iCloud change watching, the conflict guard and conflict versions, and streaming media;
  - the compact layout, the Docket from the bottom, the keyboard toolbar, long-press menus, Share… and Export to
    PDF, pinch zoom, touch density and background locking.
  Checks: the page's smoke run in WebKit (`npm run test:xcode -w @fen/ios`, about 70 s) and iPhone
  screenshots (`npm run shots:ios -w @fen/ios`, baselines in `test/visual/ios/`). The owner's device exit
  checks have both passed (confirmed 2026-12-04): Phase 1, syncing with the Mac both ways and a forced conflict;
  Phase 2, a week of daily use on the iPhone.
- **Face ID unlock is designed in `docs/docket/locking.md` and waits for the owner's sign-off: do not build it
  before then.**
- **Phase 3 (iPad) hasn't started.**
- **Phase 4 (release) is partly done** (ticked in `docs/mobile/PLAN.md`):
  - done: the privacy manifest (`App/PrivacyInfo.xcprivacy`) and the `Info.plist` keys (Files app sharing,
    orientations);
  - done: export encryption, answered in App Store Connect rather than in `Info.plist`;
  - done: App Store screenshots and header images (`npm run shots:store -w @fen/ios`);
  - done: `scripts/set-version.mjs` sets the iOS `MARKETING_VERSION` and a new, higher build number
    (`CURRENT_PROJECT_VERSION`) for every version;
  - builds go to TestFlight (`docs/DEVELOPING.md`, *iPhone*). The owner is setting up Xcode Cloud; its manifest is
    `Fen.xcodeproj/xcshareddata/xcodecloud/manifest.json`, managed by Xcode. Leave it alone unless asked;
  - not done: neither `ci.yml` nor `release.yml` builds or tests the iOS app (`release.yml`'s macOS job is the
    desktop app).
- Debug builds take `-openExample` (opens the example homebase); temporary `console.warn` lines reach the system
  log through the console relay, which is how layout was measured on the simulators.
- The native tasks need **macOS with Xcode**. On Linux, do the TypeScript tasks only and list what is left.

Setting up on a Mac:

```bash
xcode-select --install            # if `xcodebuild -version` fails; also open Xcode once to install components
gh repo clone blursedperf/Reedlight fen && cd fen
npm ci && npm test
claude                            # Claude Code, started in the repo folder
```

To run on a device: connect the iPhone or iPad, trust the Mac, turn on Developer Mode (Settings → Privacy &
Security), pick a signing team in the Xcode project, then build to the device.

Open questions for the owner are listed in `docs/mobile/PLAN.md` §6. Still open: Face ID unlock, several
windows on the iPad, and the App Store name. Settled: iOS 17 minimum, iCloud Drive (not Syncthing), bundle id
`io.github.blursedperf.fen`.
