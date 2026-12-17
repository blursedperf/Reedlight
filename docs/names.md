# Names

The one place that says what each thing is called. `CLAUDE.md` and `AGENTS.md` link here instead of repeating it.

## The rule

**One name per thing, the same in what a person reads and in the code.** No aliases, fallbacks or migrations for
old names: the owner is the only user and starts fresh (decided 2026-12-16), so a stored name (a folder, a file, a
settings key, a command id, a file format, an app id) is renamed like any other.

Every rename is done ([`REFACTOR_PLAN.md`](../REFACTOR_PLAN.md), Phases 1 to 5). What is left outside the repo
(registering the new ids with Apple, moving troves to the new iCloud folder, uninstalling the old apps) is listed in
the plan's Phase 5.

`scripts/names-lint.mjs` (part of `npm run lint`) fails on an old name in any tracked file. Each line it allows is
listed there with its reason; a new one needs a reason too.

## The map

| Thing | Visible name now | Code name now | New name (visible / code) | Earlier names, all to go | Step | Status |
|---|---|---|---|---|---|---|
| The app | Reedlight | `reedlight` (`@reedlight/*`, `window.reedlight`, `reedlight://app/`, `REEDLIGHT_*`) | | Quire, Docketeer, Caselore, Obiterism, Fen | 2.1, 4.6 | done |
| CSS tokens | | `--rl-*` | | `--fen-*`, `--ob-*`, `--doom-*` | 2.4, 4.6 | done |
| Settings folder and file | | `…/Reedlight/settings.json`, `Reedlight Dev` | | `Fen`, `Obiterism`, `Caselore`, `Docketeer`, `Quire`; `fen.json`, `obiterism.json`, `quire.json` | 2.2, 4.6, 5.1 | done |
| A folder of notes | trove | `trove` (`app.trove`, `troves.ts`, `TroveFS`, `--trove=`) | | homebase, pond | 4.4 | done (2.0.0's notes and *Moving to Reedlight 2* tell 1.x users) |
| Its config folder | | `.reedlight/` | | `.fen/`, `.obiterism/`, `.quire/` | 2.2, 4.6 | done |
| The tray | Jetty | `jetty` (`Jetty`, `jetty/`, `jetty-*` CSS, `app:jetty*`) | | Docket | 4.1 | done |
| Its sections | plank | `plank` (`JettyPlank`, `registerJettyPlank`, `planks.json`) | | panel | 4.2 | done |
| Top folders you mark | (removed 2026-12-18: folders are folders, in Trove › Files) | | | stash, topic (`stashes.json`, `core:stashes`, `STASH_LABELS`), subject, unit | 2.2, 4.3 | removed |
| The tasks plugin | Tasks | `tasks` (`plugins/tasks`, plank `tasks:tasks`) | | Task Docket | 4.5 | done |
| Locked notes | | `reedlight-locked`, `reedlight-encrypted v1`, AAD `reedlight-note-v1` | | `fen-locked` and the earlier formats | 2.3, 4.6 | done |
| Linux package and command | | `reedlight` | | `fen`, `quire`, `docketeer`, `caselore`, `obiterism` | 2.6, 5.2 | done (no replaces list: uninstall `fen` by hand) |
| Desktop app id | | `io.github.blursedperf.reedlight` | | `io.github.blursedperf.fen` | 5.3 | done (Windows: uninstall the old app first) |
| iOS bundle id and iCloud container | | `io.github.blursedperf.reedlight`, `iCloud.io.github.blursedperf.reedlight` | | `…fen` and `…obiterism` ids and containers | 2.2, 5.4 | done (the new id and container must be registered with Apple; move troves across by hand) |
| Xcode project | | `packages/ios/Reedlight/`, `ReedlightTests/`, scheme and module `Reedlight` | | `Fen/`, `FenTests/`, `Fen.xcodeproj` | 5.5 | done (Xcode Cloud's manifest is regenerated from Xcode) |

When a step lands, set its rows to *done* and move the new name into the *now* columns.

## Names that stay

These match an old name but are not ours to rename:

- **Obsidian's API names**: `app.vault`, `Vault`, `TFile`, `TFolder`, `getAbstractFileByPath` and the rest of the
  Obsidian-shaped plugin API keep Obsidian's names, so Obsidian plugins still port by changing one import. Our own
  words around them (comments, UI, our own functions) say *trove*.
- **Bluebook's "Docket No."**: the legal term.
- **"subject"** as a note property a person names, or meaning a university subject in prose.
- **`CHANGELOG.md`'s past entries**: they are history and keep the names of their time.
