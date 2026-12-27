# Reedlight

**[Website and guide](https://blursedperf.github.io/Reedlight/)** ·
**[Download](https://blursedperf.github.io/Reedlight/download)** ·
[Getting started](https://blursedperf.github.io/Reedlight/guide/getting-started) ·
[Privacy](https://blursedperf.github.io/Reedlight/privacy) ·
[Support](https://blursedperf.github.io/Reedlight/support)

> **Beta**: Reedlight is in active development, with new features and fixes arriving often. Keep a backup of your notes, as
> with any app, and please [report problems](../../issues).

> [!CAUTION]
> **Reedlight 2 is a full rework and starts fresh.** Coming from 1.x? Read
> **[Moving to Reedlight 2](https://blursedperf.github.io/Reedlight/upgrading)** before you upgrade, and unlock your locked notes in 1.x first: Reedlight 2
> cannot open them. Your ponds are now troves: open the same folders again, and set up their planks, stashes and
> plugins anew.

> [!IMPORTANT]
> **Using iCloud Drive for your trove?** Set your trove folder to **Keep Downloaded** on **every device** so
> iCloud never offloads your notes or settings to the cloud:
> - **macOS (Finder):** right-click your trove folder → **Keep Downloaded**
> - **iPhone & iPad (Files app):** long-press your trove folder → **Keep Downloaded**
>
> See the [iCloud Drive guide](https://blursedperf.github.io/Reedlight/guide/troves#your-notes-on-your-mac-and-iphone-icloud-drive) for details.

Reedlight is free and open source. If it helps you, you can [buy me a coffee](https://buymeacoffee.com/lawfair) or
support it on [Patreon](https://patreon.com/Blursedperf).

A quiet, keyboard-first Markdown notes app that runs **entirely offline**: notes are plain
`.md` files in a folder of your own (a **trove**), and the app cannot reach the network. Every request is blocked
by the app itself, whatever a plugin tries. By default only the built-in plugins run; plugins you add yourself can read
your notes, including locked ones while they are unlocked. Free for macOS, Windows and Linux.

![Reedlight: Markdown notes in live preview with tiling panes](test/visual/linux/01-main-light.png)

I'm always on my laptop, where sidebars take up too much room, and I wanted a keyboard-first notes app
that lets me barely take my hands off the keyboard while creating and placing notes, editing and searching.
Everything is reached through **the Jetty**, a tray that drops from the top of the window — or docks as a collapsible
left or right sidebar (**⌘J** on macOS, **Ctrl+P** on Windows, **Super+J** on Linux): search across notes, commands,
and planks. New troves start with **Generic** planks (*Files and Folders*, *Trove* and *Layout*), and planks can
be hidden, reordered, pinned to either window edge, and built from commands, file trees, note lists and built-in
sections. Notes tile into panes from the keyboard.

## What is in it

- **The Jetty**: search, commands and planks in one tray or dockable sidebar, with prefixes (`>` commands, `+` new
  note, `#` folders and tags, `/` headings, `~` outlines, `?` every shortcut). [Guide](https://blursedperf.github.io/Reedlight/guide/jetty)
- **Writing**: live preview, a `/` menu for headings, lists, tables, tasks, links, footnotes and a built-in calculator,
  properties, templates, offline spelling, PDFs with page quotes, audio recordings with timestamps, and export to PDF.
- **Locking**: lock a note or a whole folder and it is encrypted on disk.
  [Guide](https://blursedperf.github.io/Reedlight/guide/locking)
- **Troves**: starts with a clean *Generic* plank layout by default, with an optional *Legal* preset (Trove,
  Authorities, Outline, Cite and Layout) or templates saved from your own troves. On a computer each trove opens in its
  own window, kept apart from the others.

Seven optional plugins ship built in (turn on only what you want in Settings → Plugins):

| Plugin | What it does |
|---|---|
| **Daily Planner** (`plugins/daily-planner`) | Daily plain-Markdown notes with a **Daily** plank in the Jetty (mini calendar, schedule, tasks, recent notes) and a **Daily Planner** workspace tab with Day timeline, Week, and Month views, trove-wide due tasks, and task carry-over |
| **Tasks** (`plugins/tasks`) | Every checkbox task in your trove in a Tasks plank in the Jetty, grouped by when it is due, and in a tab as a list or a kanban board |
| **Whole-Tree Search** (`plugins/whole-tree-search`) | `~` in the Jetty finds words in structured notes and outlines, each match with the heading above it, its parents and what is nested under it |
| **Pomodoro Flashcards** (`plugins/pomodoro-flashcards`) | Flashcards written in your notes (`Question :: Answer`, clozes, `Q:`/`A:` blocks), studied with spaced repetition beside a focus timer, with a Flashcards plank in the Jetty |
| **Database** (`plugins/database`) | The trove's notes in a table by their properties: filter by folder or value, group by a value or folder, sort by any column; saved as `.base` files, the same as Obsidian's Bases |
| **AGLC4 Citations** (`plugins/aglc4`) | Optional legal citations to the *Australian Guide to Legal Citation*, checked as you write; Word, HTML and PDF export with a bibliography; version history |
| **Bluebook Citations** (`plugins/bluebook`) | Optional US *Bluebook* (21st ed.) citations (Whitepages and Bluepages): checks and fixes as you write, a Table of Authorities, a paginated US Letter preview, and Word, HTML and PDF export |

To look around first, choose *Try the example trove* on the welcome screen (or *Switch trove* → *Open the
example trove*): a term of study notes with a working example of every part of Reedlight (and a law section for AGLC4), copied into "Reedlight example" in your
Documents, whose *Start here* note is a tour and a checklist. Its source is in
[packages/app/example](packages/app/example); `npm run check:example` opens a fresh copy in the app and checks each
part. Every new trove starts with a *Welcome* note on how to use Reedlight.

The [website](https://blursedperf.github.io/Reedlight/) has the full user guide. For the design: [PLAN.md](PLAN.md)
(the architecture, the plugin API and the roadmap) and [docs/jetty](docs/jetty) (the Jetty's design, its planks
and every shortcut).

## Install

[Download](https://blursedperf.github.io/Reedlight/download) from the website, or from the [releases](../../releases):
a `.dmg` for macOS (Apple Silicon or Intel), an installer (`.exe`) for Windows 10 and 11 (x64 or ARM), an AppImage for any Linux, a `.pacman` package for Arch/Omarchy or a
`.deb` for Debian/Ubuntu. The macOS app is signed and notarised by Apple
(from 0.26.4), so it opens without a warning. The Windows installer isn't code-signed yet: if SmartScreen
warns, choose **More info**, then **Run anyway**. iPhone and iPad are in testing (see below).

## iPhone and iPad

The iPhone app is in testing on **TestFlight**, which only invited testers can install. It is coming to the App
Store. It needs iOS 17 or later. The iPhone and iPad run the same app as the Mac, so a trove opens the same way on
each.

- **Your trove:** *Create a new trove* on the welcome screen makes it in **iCloud Drive › Reedlight**. Every
  iPhone, iPad and Mac signed in to the same iCloud lists it there. *Choose Another Folder…* opens any folder in
  Files instead. iCloud does the syncing; Reedlight itself still never goes online. Set the trove folder to
  **Keep Downloaded** (above) on every device.
- **Made for touch:** the Jetty rises from the bottom of the screen; a row of buttons sits above the keyboard; touch
  and hold opens the menus a right-click opens on a computer; exports (Word, HTML, PDF, Markdown) can be passed on
  with *Share…*; PDFs zoom with a pinch. A touch screen keeps its own Density (*Spacious* to start).
- **Left on the computer:** splitting panes, arranging and making Jetty planks, AGLC4's page preview, the Hotkeys
  page and Vim key bindings.
- **Locking:** leaving the app locks it, when locking is on (Settings → Security).
- **iPad:** it runs with the same features as the iPhone. Pointer, hardware keyboard and Split View support comes
  later.

The app is a Swift shell around the same page as the desktop app, in [packages/ios](packages/ios). Building it needs
macOS with Xcode; `npm run test:xcode -w @reedlight/ios` runs its checks in the simulator. The plan and its state are
in [docs/mobile/PLAN.md](docs/mobile/PLAN.md).

## No warranty

Reedlight is provided **as is**, without warranty or condition of any kind, including fitness for any particular
purpose, as the [MIT licence](LICENSE) says. Keep backups of your notes, and check citations before you rely on them.
Nothing in Reedlight is legal advice. The full disclaimer is on the website:
[No warranty](https://blursedperf.github.io/Reedlight/disclaimer).

## Run from source

```bash
npm install
npm start            # build and open Reedlight (choose a folder as a trove)
```

Pass `--trove=/path/to/folder` after `npm start --` to open a folder directly.

## Develop

To work on a change and try it without publishing anything (from source, test installers of a branch, betas), see
[docs/DEVELOPING.md](docs/DEVELOPING.md).

```bash
npm run build        # plugins, then the app (packages/app/dist)
npm test             # typecheck, CSS token lint, unit tests (API, app, every plugin), build, offline audit
npm run smoke        # boot the app offscreen on a throwaway trove and drive it end to end
npm run shots        # screenshots of every surface in several palettes, densities and icon sets
npm run shots:diff -- <dir>   # compare them with test/visual/<platform>/ (--update to accept)
npm run audit        # offline audit only
npm run dist         # installers for this OS in packages/app/release
```

Releases are built by `.github/workflows/release.yml` when a `v*` tag is pushed: tests and the smoke
test first, then packages on Linux x64, Linux arm64, macOS and Windows, then a GitHub release with checksums and
build attestations.

`npm run smoke` prints a JSON report of its end-to-end checks (editing, links, the Jetty and its planks, tiling,
locking, every built-in plugin, export, settings, and that requests from both the page and the main process are
refused) and saves a screenshot. Set `REEDLIGHT_SMOKE_OUT` to choose where.

The website is in `site/` (VitePress, with its own `package.json`): `cd site && npm install && npm run dev`. The Site
workflow publishes it to GitHub Pages on every release tag, so its download links and screenshots match the release.

| Path | What |
|---|---|
| `packages/api` | `@reedlight/api`: the plugin API (vault, metadata, workspace, editor, UI) — the app's renderer runtime |
| `packages/app` | Electron shell: `src/main` (main process, preload), `src/renderer` (core UI, theme, smoke test) |
| `plugins/aglc4` | AGLC4 Citations |
| `plugins/bluebook` | Bluebook Citations |
| `plugins/tasks` | Tasks: the Tasks plank |
| `plugins/whole-tree-search` | Whole-Tree Search: `~` in the Jetty searches outlines |
| `plugins/pomodoro-flashcards` | Pomodoro Flashcards: flashcards, spaced repetition, a focus timer and the Flashcards plank |
| `plugins/database` | Database: `.base` files shown as tables of notes by their properties |
| `packages/ios` | the iPhone and iPad app (a Swift shell around the same page), in testing |
| `site` | the website: user guide and downloads |
| `scripts/offline-audit.mjs` | fails the build if anything shipped could reach the network or run generated code |
| `scripts/plugin-build.mjs`, `scripts/plugin-audit.mjs` | the build and the stricter offline audit every built-in plugin shares |

## Themes

Settings → Appearance has 16 palettes (from DoomEsque), an accent colour, fonts, density and the icon
set (Phosphor by default). Themes and CSS snippets are files in `<trove>/.reedlight/`; see
[docs/theming.md](docs/theming.md) and the [Appearance guide](https://blursedperf.github.io/Reedlight/guide/appearance). Design notes: [icon sets](docs/design/icons.md),
[polish plan](docs/design/polish-plan.md).

## Writing a plugin

A plugin is a folder in `<trove>/.reedlight/plugins/<id>/` with `manifest.json`, `main.js` and optionally
`styles.css`. It runs once you turn off **Settings → Plugins → Restricted mode** and approve it. `main.js` is an
**ES module** whose default export extends `Plugin`:

```ts
import { Notice, Plugin } from '@reedlight/api';

export default class Hello extends Plugin {
	async onload() {
		this.addCommand({ id: 'hello', name: 'Say hello', callback: () => new Notice('Hello') });
	}
}
```

Bundle with esbuild (`format: 'esm'`), marking `@reedlight/api`, `@codemirror/*` and `@lezer/*` external:
the app supplies its own instances at run time through an import map. `plugins/aglc4/esbuild.config.mjs`
is a working example. Reedlight calls the folder of notes a *trove*; in the API it is `app.vault`, with
`app.trove` as an alias. More on the
website: [Writing plugins](https://blursedperf.github.io/Reedlight/plugins).
