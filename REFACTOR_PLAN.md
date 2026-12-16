# Refactor plan: one name for everything, no leftovers

Audit of `master` at 395f87f (Release 1.16.1), 2026-12-16. Nothing has been changed yet: this file is the only new
file. Each step is one commit (or a short series) that leaves `npm test` and `npm run smoke` green.

## Decisions (owner, 2026-12-16)

1. The Mac App Store desktop build is no longer planned: remove it.
2. Internal names change to match the names people read.
3. There are no users besides the owner, who is happy to start fresh. **No data migration or backwards
   compatibility**: rename storage folders, settings keys, file formats and identifiers freely, and remove every
   legacy alias and fallback for old names.
4. The wax-seal icon is gone for good.
5. Delete the old design docs and unused images.
6. Plugins share one set of build and audit scripts.
7. The Linux package and command, the settings folder and everything else called Fen become Reedlight.
8. **Ponds become troves**: in the UI, the docs, the site and the code.
9. Obsidian's own API names (`app.vault`, `Vault`, `TFile`, `TFolder`, `getAbstractFileByPath`…) stay as Obsidian
   has them, so Obsidian plugins still port easily. Only our own words (homebase, pond) become trove.
10. The Task Docket plugin is renamed **Tasks** (id `tasks`).
11. The owner's troves start completely fresh: no conversion script.
12. CSS tokens use the short prefix `--rl-*`.

These reverse the rules in `CLAUDE.md` and `AGENTS.md` ("the code keeps the old names", "never remove these
compatibility shims"). Step 0.1 rewrites those files first, so no agent follows the old rules halfway through.

## The name map

The rule for the whole plan: **one name per thing, the same in the UI and in the code.** 

| Thing | Name now (visible / code) | Earlier names to remove | New name everywhere |
|---|---|---|---|
| The app | Reedlight / `fen` | Quire, Docketeer, Caselore, Obiterism, Fen | **Reedlight** / `reedlight` |
| Packages | `@fen/api`, `@fen/app`, `@fen/ios`, `@fen/plugin-*` | `@obiterism/api`, `@quire/api` | `@reedlight/*` |
| Page global, scheme | `window.fen`, `fen://app/` | `window.obiterism`, `window.quire`, `__*Modules`, `__*Native` | `window.reedlight`, `reedlight://app/` |
| CSS tokens | `--fen-*` | `--ob-*`, `--doom-*` | `--rl-*` |
| Env vars | `FEN_SMOKE_OUT`, `FEN_APP`, `FEN_SIMULATOR` | `OBITERISM_*`, `QUIRE_*` | `REEDLIGHT_*` |
| Settings folder and file | `…/Fen/fen.json`, `Fen Dev` | `Obiterism/`, `Quire/`, … and `obiterism.json`, `quire.json` | `…/Reedlight/settings.json`, `Reedlight Dev` |
| Folder of notes | pond / `homebase`, `vault`, `pond` | homebase | **trove** / `trove` (Obsidian's `vault` API names stay) |
| Trove config folder | `.fen/` | `.obiterism/`, `.quire/` | `.reedlight/` |
| The tray | Jetty / `docket` | Docket | **Jetty** / `jetty` |
| Its sections | planks / `panel` | panel | **plank** / `plank` |
| Top folders you mark | stashes / `subject`, `unit` | subject, unit | **stash** / `stash` |
| Locked notes | `fen-locked`, AAD `fen-note-v3` (v1, v2 still read) | `quire-note-v1`, `obiterism-note-v2` | `reedlight-locked`, `reedlight-note-v1` (one format) |
| App and bundle id | `io.github.blursedperf.fen` | (the Obiterism iOS id) | `io.github.blursedperf.reedlight` |
| iCloud container | `iCloud.io.github.blursedperf.fen` | `…obiterism` (Mac fallback) | `iCloud.io.github.blursedperf.reedlight` |
| Xcode project | `packages/ios/Fen/`, `FenTests/`, target `Fen` | | `Reedlight/`, `ReedlightTests/` |
| Linux package, command | `fen` | replaces `quire`, `docketeer`, `caselore`, `obiterism` | `reedlight`, with no replaces list |
| Task Docket plugin | Task Docket / `task-docket` | | **Tasks** / `tasks` |

Kept as they are, because they are not our old names: Obsidian's API names (`app.vault`, `Vault`, `TFile`,
`TFolder`, `getAbstractFileByPath` and the like), Bluebook's "Docket No." (a legal term), a note property a
person names `subject`, "subject" meaning a university subject, and `CHANGELOG.md`'s past entries (history).

## What the audit found

### Old names: 5,388 matching lines (not counting `CHANGELOG.md` and `package-lock.json`)

| Name | Lines | Files | Mostly |
|---|---:|---:|---|
| Quire | 231 | 72 | aliases, migrations, mobile docs, stale comments |
| Docketeer | 43 | 14 | settings migration, Linux package metadata, site download names |
| Caselore | 38 | 12 | same as Docketeer |
| Obiterism (and `--ob-`) | 94 | 46 | aliases, lock format v2, migrations, iCloud fallback |
| Fen (whole word) | 2,934 | ~250 | the current code name: identifiers, ids, folders |
| docket | 2,048 | 124 | identifiers, CSS classes, command ids, settings keys, file and folder names |
| homebase | 106 uses in shipped code, 53 comment lines | 12 files named for it | identifiers, ids, the `--homebase=` argument |

The full lists, with file and line, are in the step that removes or renames each group. They come from:
`rg -n -i 'quire|docketeer|caselore|obiterism|--ob-|--doom-'`, `rg -n -P '(?<![A-Za-z])(fen|Fen|FEN)(?![a-z])'`,
`rg -n -i 'docket|homebase|\bpond|\bpanel|\bsubject|\bunits?\b'`.

**Text people read is already clean.** Every visible "Docket" is intended (the Task Docket plugin, the Jetty's
"Docket" search alias, Bluebook's "Docket No."), and the old app names appear only as history (`site/why.md:50`,
`site/download.md:50`, the redirect pages `site/guide/docket.md` and `site/guide/homebases.md`).

### Stored and public names: no longer risky, but they need care

With no other users, a renamed storage name costs only the owner's own settings. The things that still need care
are those outside the repo, which no commit can fix. They are in Phase 5, last.

### The owner's own data (checked read-only on this Mac, 2026-12-16)

- **No locked notes in any format** (v1, v2 or v3) in the 11 troves in the recent list, so dropping the old lock
  formats loses nothing. Check the iPhone's *On My iPhone* troves too, if there are any.
- **Troves in the current iCloud container** (`iCloud~io~github~blursedperf~fen/Documents`): *Cosmos*, *Personal*,
  *untitled folder*, *untitled folder 2*. A new bundle id gets a new, empty container: these must be moved (step 5.4).
- **Troves still in the Obiterism-era container** (`iCloud~io~github~blursedperf~obiterism/Documents`): *Uniparty*
  (only a `.obiterism/` folder) and *refresh* (both `.obiterism/` and `.fen/`). The desktop app reaches them only
  through the fallback that step 2.2 removes. *IP law* is in the recent list but no longer exists.
- **Old settings folders** in `~/Library/Application Support/`: `Fen`, `Obiterism`, `Quire`, `Docketeer`,
  `Caselore`. Only `Fen` is used. The others can be deleted by hand.
- **Old example folders** in `~/Documents`: *Fen example*, *Fen example 2*, *Fen example 3*, *Quire example*. These
  are copies; they can be deleted by hand.

Notes are plain `.md` files and are never touched by any step. Starting fresh (decision 11) loses the app-wide settings (recent
list, app hotkeys, trusted troves) and each trove's plank layout, hotkeys, enabled plugins and plugin settings.

### Leftovers from earlier directions

- **Mac App Store build** (decision 1): `mas`/`masDev` in `packages/app/electron-builder.json`,
  `packages/app/packaging/entitlements.mas.plist` and `entitlements.mas.inherit.plist`, `packages/app/src/main/sandbox.ts`
  (49 lines), its use in `main/main.ts:12,218` (bookmarks), and the note in `main/icloud.ts:5`.
- **Dead code**: `propertyRows` (`api/src/properties-editor.ts`), `LEGACY_EXAMPLE_MARKER` (`main/example.ts`),
  `missingAliases` (`renderer/icon-packs.ts`), `DEFAULT_BLUEBOOK_OPTIONS` (`plugins/bluebook/src/bluebook/types.ts`),
  `isIsoDate` (`plugins/daily-planner/src/dates.ts`). No other unused exports or unimported files; no TODO markers.
- **Wax seal** (decision 4): `scripts/recolour-seal.swift`.
- **Unused docs and images** (decision 5): `docs/docket/phase2/`, `phase4/`, `phase6/`, `phase7/`,
  `docs/docket/locking-screens/` (13 screenshots), `docs/design/obiterism-icon.svg`, `obiterism-icon-ios.svg`,
  `docs/design/palettes.jpg`, `docs/docket/STATUS.md`, `docs/mobile/spike.md`.
- **Root `PLAN.md`** still describes *Fen* with *vaults* and `<vault>/.quire/`, and CLAUDE.md sends agents to it first.
- **Site installer names by version** (`site/.vitepress/config.mts:11-17`, `theme/DownloadButtons.vue:10`) and the
  two redirect pages exist only for old names.
- Kept: `scripts/app-icon-windows.swift` and `packages/ios/scripts/store-header.swift` are referenced nowhere but
  still make the Windows icon and the App Store header; `docs/docket/locking.md` holds the Face ID design waiting
  for sign-off.

### Duplicated logic

- The config-folder list `['.fen', '.obiterism', '.quire']`, in about 10 places (`api/src/vault.ts`,
  `main/main.ts` ×3, `main/homebase-layout.ts` ×3, `main/sync-nudge.ts`, Swift `Channels.swift` ×3,
  `HomebaseFS.swift`, `Homebases.swift`). After Phase 2 it is one name; Phase 2 puts it in one constant per language.
- 7 copies of `plugins/*/scripts/offline-audit.mjs`, in 5 versions that have drifted (aglc4's rejects base64; four
  are identical; three others differ), beside the root `scripts/offline-audit.mjs`.
- 7 `plugins/*/esbuild.config.mjs` that differ only in their banner line; each repeats the externals with the old aliases.
- `test/fen-stub.ts` in `aglc4` and `bluebook`: two slightly different copies.
- The root `package.json` lists every plugin by hand in `build`, `test` and `typecheck`.
- `CLAUDE.md` and `AGENTS.md` repeat the same rules.
- AGLC4 and Bluebook have parallel `layout/`, `export/` and `footnotes.ts` modules, but share only 3-26 identical
  lines per file: similar shape, not copies. Not merged in this plan.

### Structure

| Problem | Detail |
|---|---|
| `packages/app/src/renderer/smoke.ts`, 8,415 lines | 206 checks in two functions of about 3,400 lines each; checks depend on state earlier ones leave |
| Large modules | `renderer/app.css` 2,318; `api/src/workspace.ts` 1,866; `plugins/database/src/view.ts` 1,697; `api/src/tables-editor.ts` 1,582; `plugins/aglc4/src/main.ts` 1,465; `renderer/docket/docket.ts` 1,342 |
| Several names per concept | trove = `vault` = `homebase` = `pond`; plank = `panel`; stash = `subject` = `unit`; Jetty = `docket` (Phase 4 fixes this) |

---

## The plan

Order: changes that cannot break anything first, then deletions, then moves, then renames, then the steps outside
the repo. Each step: one commit (renames: one concept per series), `npm test` and `npm run smoke` green. Renames
that change visible text change screenshots: refresh `test/visual/` from CI's `screenshots` artifact as CLAUDE.md
describes, once per phase rather than per commit.

### Phase 0: before any code

**0.1. Rewrite the rules.** Replace the naming sections of `CLAUDE.md` and `AGENTS.md` with the name map above and
the rule "one name per thing, no aliases for old names". Move the rule text into one file (`docs/names.md`) that
both link to, so they cannot disagree again. Rewrite root `PLAN.md` in today's words (Reedlight, troves, `.reedlight/`).

**0.2. Nothing to convert or back up.** Notes are never touched, and settings start fresh (decision 11). The old
`.fen/`, `.obiterism/` and `.quire/` folders left in troves are ignored by the new app and can be deleted by hand.

### Phase 1: deletions with nothing depending on them

**1.1.** Delete the five unused exports. `npm run typecheck` proves nothing used them.
**1.2.** Delete `scripts/recolour-seal.swift`.
**1.3.** Delete the old docs and images listed in *Leftovers*. Fix any link to them (there are none in code).
**1.4.** Remove the Mac App Store build: the `mas`/`masDev` config, the two `entitlements.mas*` files,
`sandbox.ts`, and the bookmark branches in `main.ts` (`IN_SANDBOX`, `regainAccess`, `rememberBookmark`,
`forgetBookmark`, the `Bookmarks` type and wherever settings keep bookmarks). Update `icloud.ts`'s comment.
**1.5.** Mention `app-icon-windows.swift` and `store-header.swift` beside `app-icon.swift` in `packages/ios/README.md`, where the icons are documented.

### Phase 2: remove compatibility code for old names

Each item removes code and its tests together. Grouped so each commit is reviewable.

**2.1. Plugin API aliases**: the `@obiterism/api` and `@quire/api` import-map entries (`app/build.mjs:135-137`,
`renderer/main.ts:27-28`), the externals in every plugin's `esbuild.config.mjs`, the aliases in `aglc4`/`bluebook`
`vitest.config.ts`; `window.obiterism`/`window.quire` (`main/preload.ts:87-89`, `ios/src/start.ts:15-21`,
`api/src/host.ts:214-215`); `__obiterismModules`, `__quireModules`, `__obiterismNative`, `__quireNative`; WebKit
handlers `obiterism`/`quire` (`ios/src/host.ts:32-33`); `obiterismHighlight`, `quireHighlight`
(`api/src/cm-setup.ts:67-68`, `api/src/index.ts:59`); drag types `text/x-obiterism-path`, `text/x-quire-path`
(`cm-setup.ts:301`). Tests: `ios/test/start.test.ts`.

**2.2. Stored-data migrations**: the old settings folders and files (`main/user-data.ts`: `LEGACY_APP_NAMES`,
`LEGACY_CONFIG_NAMES`, `LEGACY_CONFIG_NAME`, `migrateUserData`, and its call at `main/main.ts:775-780`); the
`.obiterism/`/`.quire/` rename (`api/src/vault.ts:91-96`) and every check for those folders (`main/main.ts:207,
322-323,544`, `main/homebase-layout.ts:17-40`, `main/sync-nudge.ts:58`, `Channels.swift:305-333`,
`HomebaseFS.swift:158-162`); old example names and markers (`main/example.ts:6,17,21`, `Homebases.swift:35`);
old backup names (`main/upgrade.ts:66`); the Obiterism iCloud container (`main/icloud.ts:16`). Tests:
`user-data.test.ts` (most of it), `example.test.ts:195-227`, `layouts.test.ts:91-92`. With the old folders gone,
the duplicated lists become the single name `.fen`; step 4.6's search renames its literals, so no shared constant is
needed.

**2.3. Old lock formats**: v1 and v2 reading in `api/src/lock/crypto.ts:147-157` and its test
(`api/test/lock.test.ts:71-76`). Safe: no locked notes exist in any format (see *The owner's own data*).

**2.4. CSS token fallbacks**: `--ob-*` and `--doom-*` (`api/src/themes/manager.ts:87-108`) and their smoke checks
(`smoke.ts:2954,2961,3008`).

**2.5. Old env vars**: `OBITERISM_SMOKE_OUT`, `QUIRE_SMOKE_OUT` (`main/main.ts:474,701`), `OBITERISM_APP`
(`scripts/bench.mjs:23`), `OBITERISM_SIMULATOR` (`ios/scripts/build-xcode.mjs:42`).

**2.6. Old names in search and packaging**: command search aliases that are old names of ours: "Docket"
(`renderer/docket/index.ts:27`), "Show in Units" and "Pin in Units" (`docket/index.ts:99`, `docket/actions.ts:14`),
and the panel forms ("Arrange panels", "Save panels", "New panel", "Custom panel", "Make a panel", "Pin panel left/right",
"Sidebar panel left/right", "Show panel N": `docket/custom-panels.ts:318-319`, `docket/index.ts:41-63`,
`homebases.ts:300`). Keep "Open vault"/"New vault" (Obsidian's word, which people coming from it search for) and
"New subject"/"Lock subject" (the university word). The Linux
`--replaces`/`--conflicts` lists (`electron-builder.json:115-162`), the site's per-version installer names
(`config.mts:11-17`, `DownloadButtons.vue`), the redirect pages `site/guide/docket.md` and `homebases.md`, and the
history paragraphs in `site/why.md:50` and `site/download.md:50` (keep a sentence of history only if you want it).

**2.7. Old names in the mobile docs**: trim `docs/mobile/decisions.md` §1 (the rename-history table) and the
Quire/Caselore/Docketeer mentions in `docs/mobile/PLAN.md` and `packages/ios/README.md` to what is true now.

### Phase 3: shared scripts and structure (no behaviour change)

**3.1. One plugin build config**: `scripts/plugin-build.mjs` holds the externals and options; each plugin's
`esbuild.config.mjs` shrinks to its name and entry, or goes away if the root build can loop over `plugins/*`.
*Done:* each config is one call, `buildPlugin(import.meta.url)`; the banner's name comes from the manifest, and
`docxWithoutBase64` (aglc4, bluebook) lives there too. The seven bundles were byte-identical before and after.

**3.2. One offline audit**: the root `scripts/offline-audit.mjs` takes a plugin folder and uses the strictest rules
from the drifted copies; the seven plugin copies go. Run the old copies and the new one over every plugin first:
they must agree, except where a stricter rule now finds something (a finding to fix, not a regression).
*Done:* `scripts/plugin-audit.mjs` (aglc4's rules, with its base64 ones, for every plugin), run by each plugin's
`npm test` and by the root audit. Old and new agreed on all seven, and the stricter rules found nothing new.

**3.3. One test stub** for `@reedlight/api` shared by aglc4 and bluebook tests. *Done:* `test/api-stub.ts`.

**3.4. Workspace scripts from `workspaces`**: `build`, `test` and `typecheck` loop over the workspaces instead of
naming each plugin three times. *Done:* `plugins/*` in `workspaces`, `-w plugins` in the scripts.

**3.5. Split `smoke.ts` by area** (`smoke/editor.ts`, `smoke/jetty.ts`, `smoke/troves.ts`, `smoke/plugins.ts`,
`smoke/ios.ts`…), called in today's order from a short `smoke.ts`. Before and after, the run's list of check names
must be identical. One area per commit. Doing this before Phase 4 keeps the rename diffs small.
*Done:* `smoke.ts` is 80 lines; `smoke/` has `harness.ts` and a file for each area, named after the sections the
file already had (`notes`, `media`, `homebases`, `editor`, `spelling`, `preview`, `commands`, `aglc4`, `layout`,
`theming`, `jetty`, `tiling`, `locking`, `titles`, `conflicts`, `compact`, `shots`, `bench`); the code moved
unchanged. 212 check names, identical and in the same order. `smoke/jetty.ts` (3,478 lines) is one function still;
split it with 3.7, after 4.1.

**3.6. Split `app.css` by area** if `build.mjs` can join CSS files (check first); screenshots must not change.
*Done:* `src/renderer/styles/`, one file per section, joined in `APP_STYLES` order by `build.mjs` (which fails on
a file it does not list). The built `app.css` was byte-identical, apart from the header comment saying so.

**3.7. Split the largest modules** (`workspace.ts`, `docket.ts`, `database/src/view.ts`, `tables-editor.ts`)
along their seams. Lowest priority; can come after Phase 4. *Deferred* until after 4.1, which renames
`docket.ts` and its folder: splitting first would move the same code twice.

*Done 2026-12-17*, after Phase 5, each file in its own commit, with the same 212 smoke checks in the same order:
- `tables-editor.ts` (1,582 → 1,033): `tables-ops.ts` (commands, source-mode keys), `tables-cells.ts` (the cells'
  editing), `tables-boundary.ts` (keys at a table's edges).
- `workspace.ts` (1,866 → 1,158): a file per class, `workspace-item.ts`, `-split.ts`, `-tabs.ts`, `-leaf.ts`; the
  imports among them that only name types are `import type`, so none of them runs in a loop at load.
- `database/src/view.ts` (1,697 → 1,621): `rows.ts` and `file-view.ts`. `DatabaseBody` is one class whose
  methods share its state; splitting it further (filters, sorts, board) means new classes, not moved code.
- `jetty/jetty.ts` (1,340 → 1,288): `jetty/render.ts` (marked text, outlines, `revealInList`). The `Jetty` class
  is in the same place as `DatabaseBody`.
- `smoke/jetty.ts` (3,478 → 735): `smoke/database.ts`, `smoke/jetty-plugins.ts`, `smoke/planks.ts`, and the
  helpers in `smoke/jetty-kit.ts`.

### Phase 4: renames inside the repo

One concept per series, in this order (each is mostly independent; the order keeps later diffs smaller). In each
series: file and folder names, identifiers, CSS classes, command ids, settings keys, stored file names, UI text,
the guide and site, the example trove, the Swift shell, tests, screenshot names, docs. After each series, the
search for the old word may find only the allowed uses in the name map.

**4.1. Jetty** (`docket` → `jetty`): `packages/app/src/renderer/docket/` → `jetty/`, `api/src/docket-*.ts`,
the `Docket` class, `app.docket`, `docket-*` CSS classes (including `.docket-handle-key`), `app:docket*` command ids,
the `docket` hotkey context, settings keys (`docket`, `docketMode`, `docketDock`, `docketHeight`, `docketWidth`,
`docketPanel`, `docketHintSeen`, `docketNewTab`, `docketSidebars`, `docketSidebarWidth`, `docketSidebarOpen`),
`fen-tabs-up`-style events that name it, `docs/docket/` → `docs/jetty/`, `docs/research/docket-rows.md`,
`test/visual/*/*-docket-*.png` → `*-jetty-*.png` with every site reference (`site/index.md`, `site/guide/*.md`) in
the same commit, and the 153 comment lines.

**4.2. Plank** (`panel` → `plank`): `DocketPanel` → `JettyPlank`, `registerDocketPanel` → `registerJettyPlank`,
`docket/panels/` → `jetty/planks/`, `panels-model.ts`, `.fen/panels.json` → `planks.json`, `app:arrange-panels`,
`app:docket-panel-N`, `docket-panel` CSS, the layout templates. Only the Jetty's panels: settings *panes*, CodeMirror
panels and other unrelated uses of "panel" stay.

**4.3. Stash** (`subject`/`unit` → `stash`): `subjects-model.ts`, `subjects-store.ts`, `docket/panels/subjects.ts`,
`subjects.json` → `stashes.json` and its `"subject"` values, `core:subjects` and `core:units`, `UNIT_LABELS`,
`unitNoteCount`. Not a note property named `subject`, nor "subject" meaning a university subject.

**4.4. Trove** (pond/homebase → trove): every visible "pond" (UI, aria labels, command names, the Welcome note,
`site/guide/ponds.md` → `troves.md`, the example trove's *Start here* and tour, the website's wording); in code
`homebases.ts`, `homebase-files.ts`, `homebase-layout.ts`, `docket/panels/homebase.ts`, `HomebaseFS`,
`HomebaseWatcher`, `Homebases.swift`, `packages/ios/Fen/Homebase/`, `packages/app/example/homebase/`,
`core:homebase`, `app:*-homebase*` ids, `homebaseTemplates`, `trustedPonds`, `pondTrusted`, `setPondTrusted`,
`app.homebase` and `app.pond` → `app.trove`, `--pond=`/`--homebase=`/`--vault=` → `--trove=`, the iOS `homebases`
key, `displayLocation`. Obsidian's API names stay (decision 9): `app.vault`, `Vault`, `TFile`, `TFolder`,
`getAbstractFileByPath` and the like; `api/src/vault.ts` keeps its name, and its comments call the folder a trove. The site's *Why* page tells a wetland story
around ponds; its wording needs the owner's hand, not a find-and-replace.

**4.5. Task Docket → Tasks**: `plugins/task-docket/` → `plugins/tasks/`, manifest id `task-docket` → `tasks` and
name *Tasks*, `@reedlight/plugin-tasks`, its plank id (`task-docket:tasks` → `tasks:tasks`), its CSS classes,
notices ("Task Docket: …" → "Tasks: …"), the example trove's `plugins.json` and `planks.json`, the Welcome note,
the README, `site/guide/tasks.md`, `site/plugins.md` and the smoke check names.

**4.6. Reedlight in code** (`fen` → `reedlight`): `@fen/*` → `@reedlight/*` (four `package.json`s, the lock file,
every import, `set-version.mjs`), `fen-workspace`, `window.fen`, the `fen` WebKit handler (`Bridge.swift:10`),
`fen://app/` → `reedlight://app/` (`main.ts:51-52,515`, `PageViewController.swift:111`, `Printer.swift:35`,
`Bridge.swift:20`, `Lockdown.swift:30`, `AppFiles.swift:102`, the CSP, the offline audit), `--fen-*` → `--rl-*`
(and `scripts/css-lint.mjs`), `text/x-fen-path`, `fen-header-up`/`fen-tabs-up`/`fen-enter`/`fen-leave` events,
`FEN_*` env vars, `.fen/` → `.reedlight/`, `fen.json` → `settings.json`, `fen-smoke.png`, the lock format
(`reedlight-locked`, `reedlight-encrypted v1`, AAD `reedlight-note-v1`), `fenHighlight`, `fen-stub.ts`,
`@fen/ios`'s description, and the stale `quire://`, `.quire/`, `@quire/*` comments (about 20 lines).

**4.7. A guard against old names coming back**: add a check to `scripts/lint.mjs` that fails on
`quire|docketeer|caselore|obiterism|\bfen\b|docket|homebase|\bponds?\b` outside an allow-list (`CHANGELOG.md` and
Bluebook's "Docket No.").

**Phase 4 done (2026-12-16).** As built:
- 4.3 kept the university sense of *subject*, the note property `subject`, Bluebook's `${Subject}`, and the
  search index's `unit` field; *New subject* and *Lock subject* stay as command aliases.
- 4.4 left `site/why.md`'s story of ponds for the owner to reword; the guard allows it until then.
- 4.6 also renamed the settings backups (`settings-<version>.json`), the palette lookup (only `rl-*` keys), the
  example trove's `.reedlight/`, and the Swift `ReedlightSchemeHandler`. The Swift module, the Xcode project and
  everything else in Phase 5 still say *Fen*.
- 4.7 is its own script, `scripts/names-lint.mjs` (run by `npm run lint`), not part of `lint.mjs`: it reads every
  tracked text file, not only `.ts` and `.mjs`. Each allowed line carries its reason, and the Phase 5 entries say
  which step removes them.

### Phase 5: platform identities (outside the repo; do last, together)

These change things no commit can undo. Each needs a manual step from the owner, listed with it. Do them together
in one release, since they all affect the same install.

**5.1. Settings folder** `Fen` → `Reedlight` (`USER_DATA_NAME`, `Fen Dev` → `Reedlight Dev`). Update
`site/download.md` (`%APPDATA%\Fen`) and CLAUDE.md. *Manual:* none; the app starts with fresh settings.

**5.2. Linux package and command** `fen` → `reedlight` (`packageName`, `executableName`, `StartupWMClass` stays
Reedlight). *Manual:* on any Linux machine, uninstall `fen` first.

**5.3. Desktop app id** `io.github.blursedperf.fen` → `io.github.blursedperf.reedlight` (`electron-builder.json`).
*Manual:* on Windows, uninstall the old app first (a new id installs a second copy beside it); on macOS, replace
the app and grant any permissions again. Mac signing and notarisation are unaffected (they follow the team, not the id).

**5.4. iOS bundle id and iCloud container** → `io.github.blursedperf.reedlight` and
`iCloud.io.github.blursedperf.reedlight` (`project.pbxproj`, `Fen.entitlements`, `Info.plist`,
`Homebases.swift:27-31`, `main/icloud.ts`, the tests that spell the folder). *Manual, in this order:*
1. In the Apple Developer account, register the new app id and the new iCloud container (container ids are
   permanent and cannot be renamed or deleted).
2. In App Store Connect, the new bundle id needs a new app record; TestFlight builds go to it. The App Store name is
   still an open question in `docs/mobile/PLAN.md` §6.
3. Repoint Xcode Cloud (its workflow is still named "Obiterism"), after 5.5.
4. After installing the new build: move *Cosmos*, *Personal* (and the two *untitled folder*s, if wanted) from
   `iCloud Drive › Reedlight` of the **old** container to the new one with the Files app or Finder, and the same for
   *Uniparty* and *refresh* from the Obiterism-era container. Check that each has arrived on the iPhone before
   deleting the old app, since deleting it can remove its iCloud folder's local copy.

**5.5. Xcode project** `packages/ios/Fen/` → `Reedlight/`, `FenTests/` → `ReedlightTests/`, target and scheme,
`build-xcode.mjs`, `set-version.mjs`, the offline-audit fixture (`scripts/offline-audit-fixtures/ios/Fen/Obiterism.xcodeproj`),
and CLAUDE.md. *Manual:* Xcode Cloud's manifest is managed by Xcode: regenerate it from Xcode after the rename.

**5.6. (Optional) the local folder** `~/Work/fen` → `~/Work/reedlight`. Nothing in the repo depends on it. *Done
2026-12-17.*

**Phase 5 in the repo done (2026-12-16)**, 5.1 to 5.5; 5.6 is left to the owner. As built:
- 5.4 also removed `displayLocation`, which showed saved *Fen* places as *Reedlight*: places are written with
  *Reedlight* now, so it had nothing left to do.
- 5.5 renamed the offline-audit fixture's folders as well. Xcode Cloud's manifest moved with the project but its
  contents are untouched (it still names *Fen* and the *Obiterism* workflow): regenerate it from Xcode.
- None of it is released. The manual steps above (Apple ids and container, App Store Connect, Xcode Cloud, moving
  troves, uninstalling the old desktop and Linux apps) wait for the release that carries them.

### Afterwards, by hand

Delete `~/Library/Application Support/{Fen,Obiterism,Quire,Docketeer,Caselore}`, the old example folders in
`~/Documents`, and the emptied iCloud containers' folders.

---

## Open questions

None. All were answered on 2026-12-16 (decisions 1-12 at the top).
