# Names

The one place that says what each thing is called. `CLAUDE.md` and `AGENTS.md` link here instead of repeating it.

## The rule

**One name per thing, the same in what a person reads and in the code.** No aliases, fallbacks or migrations for
old names: the owner is the only user and starts fresh (decided 2026-12-16), so a stored name (a folder, a file, a
settings key, a command id, a file format, an app id) is renamed like any other.

Every rename inside the repo is done. Only the platform identities (Phase 5 of
[`REFACTOR_PLAN.md`](../REFACTOR_PLAN.md): the app and bundle ids, the iCloud container and its folder, the Xcode
project, the settings folder, the Linux package) still say *Fen*; until their step lands, code keeps them as they are.

`scripts/names-lint.mjs` (part of `npm run lint`) fails on an old name in any tracked file. Each line it allows is
listed there with its reason; a new one needs a reason too, and the Phase 5 entries go with their steps.

## The map

| Thing | Visible name now | Code name now | New name (visible / code) | Earlier names, all to go | Step | Status |
|---|---|---|---|---|---|---|
| The app | Reedlight | `reedlight` (`@reedlight/*`, `window.reedlight`, `reedlight://app/`, `REEDLIGHT_*`) | | Quire, Docketeer, Caselore, Obiterism, Fen | 2.1, 4.6 | done in the repo; the platform ids below are Phase 5 |
| CSS tokens | | `--rl-*` | | `--fen-*`, `--ob-*`, `--doom-*` | 2.4, 4.6 | done |
| Settings folder and file | | `…/Fen/settings.json`, `Fen Dev` | `…/Reedlight/settings.json`, `Reedlight Dev` | `Obiterism`, `Caselore`, `Docketeer`, `Quire`; `fen.json`, `obiterism.json`, `quire.json` | 2.2, 4.6, 5.1 | the file is done (4.6); the folder is 5.1 |
| A folder of notes | trove | `trove` (`app.trove`, `troves.ts`, `TroveFS`, `--trove=`) | | homebase, pond | 4.4 | done (the website's *Why* page still tells its story with ponds) |
| Its config folder | | `.reedlight/` | | `.fen/`, `.obiterism/`, `.quire/` | 2.2, 4.6 | done |
| The tray | Jetty | `jetty` (`Jetty`, `jetty/`, `jetty-*` CSS, `app:jetty*`) | | Docket | 4.1 | done |
| Its sections | plank | `plank` (`JettyPlank`, `registerJettyPlank`, `planks.json`) | | panel | 4.2 | done |
| Top folders you mark | stash | `stash` (`stashes.json`, `core:stashes`, `STASH_LABELS`) | | subject, unit | 2.2, 4.3 | done |
| The tasks plugin | Tasks | `tasks` (`plugins/tasks`, plank `tasks:tasks`) | | Task Docket | 4.5 | done |
| Locked notes | | `reedlight-locked`, `reedlight-encrypted v1`, AAD `reedlight-note-v1` | | `fen-locked` and the earlier formats | 2.3, 4.6 | done |
| Linux package and command | | `fen` | `reedlight` | `quire`, `docketeer`, `caselore`, `obiterism` | 2.6, 5.2 | 2.6 done (no replaces list) |
| Desktop app id | | `io.github.blursedperf.fen` | `io.github.blursedperf.reedlight` | | 5.3 | to do |
| iOS bundle id and iCloud container | | `io.github.blursedperf.fen`, `iCloud.io.github.blursedperf.fen` | `io.github.blursedperf.reedlight`, `iCloud.io.github.blursedperf.reedlight` | `…obiterism` container | 2.2, 5.4 | 2.2 done (the Mac no longer looks there) |
| Xcode project | | `packages/ios/Fen/`, `FenTests/` | `packages/ios/Reedlight/`, `ReedlightTests/` | | 5.5 | to do |

When a step lands, set its rows to *done* and move the new name into the *now* columns.

## Names that stay

These match an old name but are not ours to rename:

- **Obsidian's API names**: `app.vault`, `Vault`, `TFile`, `TFolder`, `getAbstractFileByPath` and the rest of the
  Obsidian-shaped plugin API keep Obsidian's names, so Obsidian plugins still port by changing one import. Our own
  words around them (comments, UI, our own functions) say *trove*.
- **Bluebook's "Docket No."**: the legal term.
- **"subject"** as a note property a person names, or meaning a university subject in prose.
- **`CHANGELOG.md`'s past entries**: they are history and keep the names of their time.
