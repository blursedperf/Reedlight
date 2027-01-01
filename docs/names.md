# Names

The one place that says what each thing is called. `CLAUDE.md` and `AGENTS.md` link here instead of repeating it.

## The rule

**One name per thing, the same in what a person reads and in the code.** No aliases, fallbacks or migrations for
old names: the owner is the only user and starts fresh (decided 2026-12-16), so a stored name (a folder, a file, a
settings key, a command id, a file format, an app id) is renamed like any other.

Reedlight became Ragstone on 2026-12-29; the Jetty, planks and troves kept their names. (Planks were called slabs for
a day, in 3.0.0-beta.1, and were changed back on 2026-12-30.) Every rename
before that is done ([`REFACTOR_PLAN.md`](../REFACTOR_PLAN.md), Phases 1 to 5). What is left outside the repo
(registering the new ids with Apple, moving troves to the new iCloud folder, uninstalling the old apps) is listed in
the plan's Phase 5.

`scripts/names-lint.mjs` (part of `npm run lint`) fails on an old name in any tracked file. Each line it allows is
listed there with its reason; a new one needs a reason too.

## The map

| Thing | Visible name now | Code name now | New name (visible / code) | Earlier names, all to go | Step | Status |
|---|---|---|---|---|---|---|
| The app | Ragstone | `ragstone` (`@ragstone/*`, `window.ragstone`, `ragstone://app/`, `RAGSTONE_*`) | | Reedlight, Quire, Docketeer, Caselore, Obiterism, Fen | 2.1, 4.6, 2026-12-29 | done |
| CSS tokens | | `--rs-*` | | `--rl-*`, `--fen-*`, `--ob-*`, `--doom-*` | 2.4, 4.6, 2026-12-29 | done |
| The accent | Accent colour | `--rs-accent` and its family (`-rgb`, `-text`, `-fill`, `-wash`, `-wash-strong`, `-line`, `-line-strong`); `--interactive-accent` is Obsidian's name and stays | | `--rs-blue` and its family, from when the accent was blue | 2027-01-01 | done (a custom theme that sets the old names must be changed) |
| The look's three layers | Style (*Focus*, *Air*); palette | *structure*; *style* (`AppConfig.style`, `body.style-focus`, `style-*.css`); *palette* (`themes/palettes.ts`) | | | 2027-01-01 | done |
| Where the next key acts | the keyboard's ring | *the keyboard marker* (`keyboard.css`, `--marker-*`, `.keeps-marker`); never "focus" alone, as Focus is a style | | `--focus-line`, `--focus-wash`, `--focus-ring` | 2027-01-01 | done |
| The part of the window with the keyboard | | *keyboard region* (`data-keyboard-region`); `.mod-active` is another thing, the pane commands act on | | | 2027-01-01 | done |
| Settings folder and file | | `…/Ragstone/settings.json`, `Ragstone Dev` | | `Reedlight`, `Fen`, `Obiterism`, `Caselore`, `Docketeer`, `Quire`; `fen.json`, `obiterism.json`, `quire.json` | 2.2, 4.6, 5.1, 2026-12-29 | done |
| A folder of notes | trove | `trove` (`app.trove`, `troves.ts`, `TroveFS`, `--trove=`) | | homebase, pond | 4.4 | done (2.0.0's notes and the 2.0 website tell 1.x users) |
| Its config folder | | `.ragstone/` | | `.reedlight/`, `.fen/`, `.obiterism/`, `.quire/` | 2.2, 4.6, 2026-12-29 | done |
| The tray | Jetty | `jetty` (`Jetty`, `jetty/`, `jetty-*` CSS, `app:jetty*`) | | Docket | 4.1 | done |
| Its sections | plank | `plank` (`JettyPlank`, `registerJettyPlank`, `planks.json`) | | slab, panel | 4.2, 2026-12-30 | done |
| Top folders you mark | (removed 2026-12-18: folders are folders, in Trove › Files) | | | stash, topic (`stashes.json`, `core:stashes`, `STASH_LABELS`), subject, unit | 2.2, 4.3 | removed |
| The tasks plugin | Tasks | `tasks` (`plugins/tasks`, plank `tasks:tasks`) | | Task Docket | 4.5 | done |
| Encrypted notes, folders and attachments | *Encrypt* and *Decrypt* change the file; *Lock* and *Unlock* change only whether Ragstone can open encrypted files | `encryptNote`, `decryptNote`, `app:encrypt-*`, `app:decrypt-*`, `isEncrypted` (on disk); `lock`, `unlock`, `isLocked` (needs the passphrase now); `ragstone-locked`, `ragstone-encrypted v1`, AAD `ragstone-note-v1`; attachments `RAGSTONE-LOCKED-1`, `ragstone-attachment(s-key)-v1` | | *Lock note*, *Remove note lock* (to 3.10.0); `reedlight-*`, `fen-locked` and the earlier formats | 2.3, 4.6, 2026-12-29 | done |
| Linux package and command | | `ragstone` | | `reedlight`, `fen`, `quire`, `docketeer`, `caselore`, `obiterism` | 2.6, 5.2, 2026-12-29 | done (no replaces list: uninstall `fen` by hand) |
| Desktop app id | | `io.github.blursedperf.ragstone` | | `io.github.blursedperf.reedlight`, `io.github.blursedperf.fen` | 5.3, 2026-12-29 | done (Windows: uninstall the old app first) |
| iOS bundle id and iCloud container | | `io.github.blursedperf.ragstone`, `iCloud.io.github.blursedperf.ragstone` | | the `…reedlight` id and container, `…fen` and `…obiterism` ids and containers | 2.2, 5.4, 2026-12-29 | done (the new id and container must be registered with Apple; move troves across by hand) |
| Xcode project | | `packages/ios/Ragstone/`, `RagstoneTests/`, scheme and module `Ragstone` | | `Reedlight/`, `ReedlightTests/`, `Fen/`, `FenTests/`, `Fen.xcodeproj` | 5.5, 2026-12-29 | done (Xcode Cloud's manifest is regenerated from Xcode) |

When a step lands, set its rows to *done* and move the new name into the *now* columns.

## Names that stay

These match an old name but are not ours to rename:

- **Obsidian's API names**: `app.vault`, `Vault`, `TFile`, `TFolder`, `getAbstractFileByPath` and the rest of the
  Obsidian-shaped plugin API keep Obsidian's names, so Obsidian plugins still port by changing one import. Our own
  words around them (comments, UI, our own functions) say *trove*.
- **Bluebook's "Docket No."**: the legal term.
- **"subject"** as a note property a person names, or meaning a university subject in prose.
- **`CHANGELOG.md`'s past entries**: they are history and keep the names of their time.
