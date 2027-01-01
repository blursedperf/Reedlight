# The crisp look (2.1)

Decided with the owner on 2026-12-17: today's layout, sharpened. Areas are told apart by **tone and line** together,
corners are small (3–4px), shadows short, and every palette gets the same structure from shared rules.

## Shared rules (`surfaceVars` in `packages/api/src/themes/contrast.ts`)

Applied to every palette when it is set (`finishPalette`, then the contrast guard), so built-in, plugin and custom
palettes all follow them. The values come from the palette's note background (`rs-bg`) and text (`rs-fg`):

| Token | What | Rule |
|---|---|---|
| `--rs-chrome` | Tab strips, top and bottom bars, settings' page list and title bar, spines, buttons | `rs-bg` moved toward `rs-fg` by `CHROME_STEP` (6) in CIE L*: lighter than the note in a dark palette, darker in a light one |
| `--rs-line` (= `--rs-border-subtle`) | Structural lines: under tab strips, between panes, around popups, boxes and controls | 3:1 against `rs-bg` (WCAG's minimum for UI) |
| `--rs-hairline` | Minor separators: between tabs, menu dividers, table cell grids | 1.9:1 against `rs-bg` |
| `--rs-chrome-hover` | Pointing at something on the chrome | `rs-chrome` 14% toward `rs-fg` (CSS) |

**Depth** (2026-12-30) says what a thing is for. Each mode has its own values in `tokens.css`, and `jetty.css` has them for
the Jetty and popups when those are light in dark mode:

| Token | What | Used by |
|---|---|---|
| `--rs-shadow-raised` | A short shadow and a light top edge | Things you press: buttons, drop-downs, the Jetty button, the chosen part of a segmented switch |
| `--rs-shadow-sunken` | A shadow inside the top edge | Things you type in or slide: text fields, switches, the track of a segmented switch, a button while it is pressed |
| `--rs-shadow-card` | A soft shadow just below | Boxes in a page: the properties table, a database's table |
| `--rs-shadow-sm` | A short, clear shadow | Cards that move or float a little: board cards, the planner's days, PDF pages, tooltips |
| `--rs-shadow` | A deep shadow | What lies over everything: the Jetty, dialogs, menus |

Rows, tabs that are not shown and icon buttons stay flat (`box-shadow: none`), and so does the text of a note. Shadows add
to the lines and never replace them: every edge still has its line, so nothing depends on seeing a shadow. A key has a
thicker foot, as a real one does.

**Depth** in Settings › Appearance (`AppConfig.depth`) turns this on with *Raised*. *Flat*, the default, puts `flat-depth` on `body`, which sets
`--rs-shadow-raised` and `--rs-shadow-sunken` to `none` (`jetty.css`); boxes, cards, the shown tab and popups keep their
shadows. A button's or field's shadow drawn any other way needs its own answer to `flat-depth`, as the key's foot
(`--key-foot`) has.

Text on them: muted text 7:1 on the note and popups and 6:1 on the chrome; faint text 4.5:1 everywhere
(`CONTRAST_PAIRS`). The stylesheet's own defaults (`tokens.css`) carry the values the rules give; a unit test keeps them in step.

**Style** (2027-01-01, `AppConfig.style`) is shape, apart from colour, so any palette works with either. Each is one list of tokens, the
same names with its own values (`styles/style-focus.css`, `styles/style-air.css`), which the rest of the stylesheet reads:

| | Focus (the default) | Air |
|---|---|---|
| Tabs | Joined to the page | Floating on the bar |
| Buttons, drop-downs, fields | `--rs-control`, `--rs-field`: the page's colour, with a firm line | The same tokens tinted by `--control-tint`, with a touch of a line (`--control-line`, `--control-line-strength`) |
| Cards, tables, the properties | Small corners and a firm line (`--card-radius`, `--card-line`, `--card-shadow`) | Rounder, a light line and a wide, soft shadow |
| Lines between rows and settings (`--rule-line`) | The hairline | A lighter one |
| Tags and a list's values (`--chip-radius`) | Small corners | Round ends |
| Tooltips | A small menu | The other way round from the page |

**The keyboard marker** (`styles/keyboard.css`) shows where the next key acts, one way in both styles and every palette: a 2px ring
(`--marker-ring`), inside the element's edge, with a wash (`--marker-wash`) on what the arrows, Enter and Space act on and none in a field. There is one
at a time. On a row in a list the style gives the fill (`--row-keyboard-*`): Focus's is the accent, with a gap inside the ring, Air's the
wash. A main button has the same gap. While a search field has the keyboard, the row Enter takes has the marker and the field a thin line; in
a note the caret is the marker, and its line has a grey tint. A window that is not in front draws the ring at half strength. A component may set
`--marker-inset` (2px for what is too small to hold a ring) and its own corners, nothing else. `smoke/marker.ts` puts the keyboard on every kind
of stop and measures the ring; the CSS lint keeps every other stylesheet off `:focus`.

**The part of the window with the keyboard** has a thin accent line on its own edge (`data-keyboard-region`, kept by `keyboard-lead.ts`), and in a pane keeps the shown tab's icon in the accent (or the active looseleaf spine's left edge). `.mod-active` is another thing: the pane that commands act on.

**Chosen** is a quiet wash with a hairline (`--rs-selected`, `--rs-selected-ring`), or a bar: in the planner's calendars too, where today is marked in the accent
(a bar, or its number filled). **Where something dragged would go** is a dashed line, never a solid ring.

**Pressed** is a step darker than pointed at, and nothing shrinks. **Pointing** never uses the accent.

In both, pointing is a quiet grey tint (`--rs-hover`) hidden while typing or arrowing until the mouse moves (`keys-lead`, `keyboard-lead.ts`),
while the keyboard's own row always keeps its ring and fill. Air keeps its outlines with the High Contrast palettes (`Palette.strong`, `body.strong-lines`). **One accent**: a palette writes `rs-accent`, and `accentColours`
(`contrast.ts`) works out the rest on each set of surfaces, moving its lightness alone (OKLCH). **A palette's bars** (`Palette.bars`,
Focus Light and Dark) set surfaces and text again on the bars, and the page's own on the shown tab, which opens onto the page;
`npm run looks` captures every palette in both styles and lists words too faint, words off centre and controls with no
edge: run it after changing a palette or a control. `BARS` and `SURFACE_BARS` in `themes/manager.ts` list them, and a unit test keeps `tokens.css` in step.

**Plugins' colours are `--rs-*` tokens only** (`npm run lint:css` fails otherwise): text `--rs-fg`, `--rs-text-muted`,
`--rs-text-faint`, `--rs-accent-text`, `--rs-red-text`…; surfaces `--rs-bg`, `--rs-bg-alt`, `--rs-chrome`, `--rs-field`;
lines `--rs-line`, `--rs-hairline`, `--rs-border-subtle`; fills `--rs-accent-fill` with `--rs-on-accent`; highlights
`--rs-hover`, `--rs-selected`. Tints of the accent are named for what they do: `--rs-accent-wash` (a chosen chip, a time
block), `--rs-accent-wash-strong` (the same pointed at), `--rs-accent-line` (its edge), `--rs-accent-line-strong` (the edge of
a drop target); `--rs-red-wash` and `--rs-green-wash` sit behind errors and additions. No
Obsidian colour aliases, colour literals or `rgba(var(--rs-…-rgb), …)` of a plugin's own; the printed page of the page
previews is exempt.

## Elements

- **Tabs**: connected. The strip is chrome with a line along its foot, firm beside the shown tab and lighter further
  away; the shown tab is the note's colour, framed on three sides, standing on that line. One width for every tab
  (`--tab-width`), close button always shown, fainter on tabs that are not. Tabs alone have 6px corners (`--tab-radius`)
  and lines lighter than `--rs-line` (`--tab-line`), so theirs fall short of 3:1. One frame glides from tab to tab
  (`tab-frame.ts`) and all tab motion shares `--tab-time` and `--tab-ease`.
  The pane you are not in steps back: its tabs, header line and spines in fainter text, the shown tab's accent gone.
- **Header line under the tabs** and plugins' view toolbars: part of the note, no line beneath.
- **Top bar**: chrome; the Jetty is a framed button in it. **Bottom bar**: chrome with a firm line on top;
  its items run from the left, with the word count alone at the far right.
- **Looseleaf**: the strip keeps a tab for each page; spines are chrome with an accent edge on the shown page; pages
  have a firm line and a short shadow.
- **Jetty and popups**: firm frame (`--rs-line`), small corners, short shadow; the Jetty's plank rows are connected tabs.
- **Settings**: page list and title bar in the chrome, firm lines between rows, the current page marked by an accent bar.
- **Controls**: buttons and menus filled with the chrome, framed by `--rs-line` and raised; text fields a half step in and
  sunken.
- **Icons**: heavier than drawn (`--icon-stroke` for Lucide, `--icon-fill-boost` for Phosphor's lighter weights).
