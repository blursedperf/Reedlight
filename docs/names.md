# Names

The one place that says what each thing is called. `CLAUDE.md` and `AGENTS.md` link here instead of repeating it.

## The rule

**One name per thing, the same in what a person reads and in the code.** No aliases, fallbacks or migrations for
old names: the owner is the only user and starts fresh (decided 2026-12-16), so a stored name (a folder, a file, a
settings key, a command id, a file format, an app id) is renamed like any other.

The renames are under way, in the order set out in [`REFACTOR_PLAN.md`](../REFACTOR_PLAN.md). Until a row's rename
has landed (its *Status* says *done*):

- **Code keeps the current code name**, in new code too, so the rename stays one mechanical step and the code never
  mixes two names for one thing.
- **Text people read uses the visible name in the table.** For troves this is still *pond* until step 4.4, so the
  app never says both.
- **Don't add new aliases or compatibility code** for any old name, and don't remove existing ones outside the
  plan's steps (Phase 2 removes them in reviewed groups).

## The map

| Thing | Visible name now | Code name now | New name (visible / code) | Earlier names, all to go | Step | Status |
|---|---|---|---|---|---|---|
| The app | Reedlight | `fen` (`@fen/*`, `window.fen`, `fen://app/`, `FEN_*`) | Reedlight / `reedlight` (`@reedlight/*`, `window.reedlight`, `reedlight://app/`, `REEDLIGHT_*`) | Quire, Docketeer, Caselore, Obiterism, Fen | 2.1, 4.6 | 2.1 done (no aliases for the old names) |
| CSS tokens | | `--fen-*` | `--rl-*` | `--ob-*`, `--doom-*` | 2.4, 4.6 | 2.4 done (no fallbacks) |
| Settings folder and file | | `…/Fen/fen.json`, `Fen Dev` | `…/Reedlight/settings.json`, `Reedlight Dev` | `Obiterism`, `Caselore`, `Docketeer`, `Quire`; `obiterism.json`, `quire.json` | 2.2, 4.6, 5.1 | 2.2 done (nothing copied from old folders) |
| A folder of notes | pond | `homebase`, `pond` (and `vault` in our own words) | trove / `trove` | homebase | 4.4 | to do |
| Its config folder | | `.fen/` | `.reedlight/` | `.obiterism/`, `.quire/` | 2.2, 4.6 | 2.2 done (old folders ignored) |
| The tray | Jetty | `docket` (`Docket`, `docket/`, `docket-*` CSS, `app:docket*`) | Jetty / `jetty` | Docket | 4.1 | to do |
| Its sections | plank | `panel` (`DocketPanel`, `registerDocketPanel`, `panels.json`) | plank / `plank` (`JettyPlank`, `registerJettyPlank`, `planks.json`) | panel | 4.2 | to do |
| Top folders you mark | stash | `subject`, `unit` (`subjects.json`, `core:subjects`) | stash / `stash` (`stashes.json`, `core:stashes`) | subject, unit | 2.2, 4.3 | 2.2 done (`units.json`, `core:units` gone) |
| The tasks plugin | Task Docket | `task-docket` | Tasks / `tasks` | | 4.5 | to do |
| Locked notes | | `fen-locked`, AAD `fen-note-v3` | `reedlight-locked`, AAD `reedlight-note-v1` (one format) | the v1 and v2 formats | 2.3, 4.6 | 2.3 done (only the current format is read) |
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
