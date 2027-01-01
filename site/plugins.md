# Writing plugins

Plugins add commands, views, Jetty planks, searches, editor features and more. The built-in plugins use the same
API, so you can use them as examples.

## A plugin

A plugin is a folder in `<trove>/.ragstone/plugins/<id>/` with:

- `manifest.json`: its id, name, version and the oldest Ragstone it needs (`minAppVersion`);
- `main.js`: an **ES module** whose default export extends `Plugin`;
- `styles.css` (optional).

```ts
import { Notice, Plugin } from '@ragstone/api';

export default class Hello extends Plugin {
	async onload() {
		this.addCommand({ id: 'hello', name: 'Say hello', callback: () => new Notice('Hello') });
	}
}
```

Bundle it with esbuild (`format: 'esm'`), marking `@ragstone/api`, `@codemirror/*` and `@lezer/*` as external: Ragstone
supplies its own copies when the plugin runs. Turn off **Restricted mode** under **Settings → Plugins**, then turn the
plugin on.

## Restricted mode

Ragstone starts in **restricted mode**: only its built-in plugins run, and plugins kept in a trove do not. To use
others, turn it off under **Settings → Plugins**; your computer asks you to confirm. Each trove has its own switch:
turning it off in one leaves it on in the rest.

With it off, Ragstone still asks before it runs each plugin kept in a trove, and what you approve is the plugin's files
as they are then. If its `manifest.json`, `main.js` or `styles.css` changes, through an update or because someone else who
shares the trove changed it, it stays off until you approve it again. That includes your own plugins as you work on
them. Turning a plugin off takes back its approval, and turning restricted mode on again takes back all of that
trove's.

Each trove has its own window, and a plugin can reach only the trove it runs in. With restricted mode off, your computer
also asks before anything in that trove changes a setting all your troves share, such as the Jetty's key.

All of this is kept in Ragstone's own settings on each device, never in the trove, so a trove cannot approve its own
plugins. On iPhone and iPad only the built-in plugins run.

## What a plugin can do

- Commands, with default keys, that appear in the Jetty.
- Views in tabs, settings tabs, the status bar, menus and notices.
- CodeMirror 6 editor extensions and suggestions as you type.
- **Jetty planks**: rows, sections and actions that move and behave like the Jetty's own (`registerJettyPlank`).
- **Search providers**: results of its own in the Jetty's search, on a prefix of its own, as `~` is (`registerSearchProvider`).
- Read and write notes through the vault, and their links, tags, headings and properties through the metadata cache.
- **Code blocks and embeds of its own**: draw ```` ```lang ```` blocks (`registerMarkdownCodeBlockProcessor`, as in
  Obsidian) and `![[file]]` embeds of its file types (`registerEmbed`), in the reading view and in live preview.
- **The word count**: leave text out of the status bar's word count (`registerWordCountFilter`), as AGLC4 does with
  footnotes; trigger `word-count-change` on the workspace when what it leaves out changes.
- Palettes, through `registerPalette`.
- **Parts that look like the app's own**: a view's toolbar on the line under its tabs (`addToolbar` on an `ItemView`:
  buttons with an icon and a label, text, and `Segments` for one choice of several), confirmations with `ask`,
  keycaps (`keycap`, and `setHotkey` on a menu item) and tooltips (`setTooltip`). Colour a plugin's own parts with
  Ragstone's `--rs-*` tokens (the [design notes](https://github.com/blursedperf/ragstone/blob/master/docs/design/crisp.md)
  list them), so they follow every palette. Draw no focus ring: the app draws one on whatever has the keyboard.

## The rules

A plugin cannot reach the network, but it can read every note in its trove and the clipboard, and write into the trove.
If the trove is synced or shared, so is anything a plugin writes. A plugin must write only what its user would expect to
find there.

**A plugin cannot reach the network.** The app refuses every request.
Plugins should also respect encrypted notes: `app.isEncrypted(file)` says a note is encrypted on disk, `app.isLocked(file)` says it
cannot be read now, as Ragstone is locked, and the `lock-change` event says when Ragstone locks or unlocks, so a plugin can avoid keeping a copy of what is in one.

## Learning more

- The built-in plugins are complete examples:
  [AGLC4](https://github.com/blursedperf/ragstone/tree/master/plugins/aglc4),
  [Tasks](https://github.com/blursedperf/ragstone/tree/master/plugins/tasks),
  [Whole-Tree Search](https://github.com/blursedperf/ragstone/tree/master/plugins/whole-tree-search),
  [Pomodoro Flashcards](https://github.com/blursedperf/ragstone/tree/master/plugins/pomodoro-flashcards),
  [Database](https://github.com/blursedperf/ragstone/tree/master/plugins/database) (a view for a file type of its own) and
  [Daily Planner](https://github.com/blursedperf/ragstone/tree/master/plugins/daily-planner) (a Jetty plank and a workspace tab).
- The API itself: [`packages/api`](https://github.com/blursedperf/ragstone/tree/master/packages/api).
