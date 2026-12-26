# The crisp look (2.1)

Decided with the owner on 2026-12-17: today's layout, sharpened. Areas are told apart by **tone and line** together,
corners are small (3–4px), shadows short, and every palette gets the same structure from shared rules.

## Shared rules (`surfaceVars` in `packages/api/src/themes/contrast.ts`)

Applied to every palette when it is set (`finishPalette`, then the contrast guard), so built-in, plugin and custom
palettes all follow them. The values come from the palette's note background (`rl-bg`) and text (`rl-fg`):

| Token | What | Rule |
|---|---|---|
| `--rl-chrome` | Tab strips, top and bottom bars, settings' page list and title bar, spines, buttons | `rl-bg` moved toward `rl-fg` by `CHROME_STEP` (6) in CIE L*: lighter than the note in a dark palette, darker in a light one |
| `--rl-line` (= `--rl-border-subtle`) | Structural lines: under tab strips, between panes, around popups, boxes and controls | 3:1 against `rl-bg` (WCAG's minimum for UI) |
| `--rl-hairline` | Minor separators: between tabs, menu dividers, table cell grids | 1.9:1 against `rl-bg` |
| `--rl-chrome-hover` | Pointing at something on the chrome | `rl-chrome` 14% toward `rl-fg` (CSS) |

Text on them: muted text 7:1 on the note and popups and 6:1 on the chrome; faint text 4.5:1 everywhere
(`CONTRAST_PAIRS`). The stylesheet's own Crisp defaults (`tokens.css`) and the dark Jetty and dialogs in light mode
(`jetty.css`) carry the values the rules give; a unit test keeps `tokens.css` in step.

**Plugins' colours are `--rl-*` tokens only** (`npm run lint:css` fails otherwise): text `--rl-fg`, `--rl-text-muted`,
`--rl-text-faint`, `--rl-blue-text`, `--rl-red-text`…; surfaces `--rl-bg`, `--rl-bg-alt`, `--rl-chrome`, `--rl-field`;
lines `--rl-line`, `--rl-hairline`, `--rl-border-subtle`; fills `--rl-blue-fill` with `--rl-on-accent`; highlights
`--rl-hover`, `--rl-selected`. Tints of the accent are named for what they do: `--rl-blue-wash` (a chosen chip, a time
block), `--rl-blue-wash-strong` (the same pointed at), `--rl-blue-line` (its edge), `--rl-blue-line-strong` (the edge of
what has the keyboard, a drop target); `--rl-red-wash` and `--rl-green-wash` sit behind errors and additions. No
Obsidian colour aliases, colour literals or `rgba(var(--rl-…-rgb), …)` of a plugin's own; the printed page of the page
previews is exempt.

## Elements

- **Tabs**: connected. The strip is chrome with a line along its foot, firm beside the shown tab and lighter further
  away; the shown tab is the note's colour, framed on three sides, standing on that line. One width for every tab
  (`--tab-width`), close button always shown, fainter on tabs that are not. Tabs alone have 6px corners (`--tab-radius`)
  and lines lighter than `--rl-line` (`--tab-line`), so theirs fall short of 3:1. One frame glides from tab to tab
  (`tab-frame.ts`) and all tab motion shares `--tab-time` and `--tab-ease`.
  The pane you are not in steps back: its tabs, header line and spines in fainter text, the shown tab's accent gone.
- **Header line under the tabs** and plugins' view toolbars: part of the note, no line beneath.
- **Top bar**: chrome; the Jetty is a framed button in it. **Bottom bar**: chrome with a firm line on top.
- **Looseleaf**: the strip keeps a tab for each page; spines are chrome with an accent edge on the shown page; pages
  have a firm line and a short shadow.
- **Jetty and popups**: firm frame (`--rl-line`), small corners, short shadow; the Jetty's plank rows are connected tabs.
- **Settings**: page list and title bar in the chrome, firm lines between rows, the current page marked by an accent bar.
- **Controls**: buttons and menus filled with the chrome and framed by `--rl-line`; text fields a half step in.
- **Icons**: heavier than drawn (`--icon-stroke` for Lucide, `--icon-fill-boost` for Phosphor's lighter weights).
