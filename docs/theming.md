# Theming Ragstone

Everything about how Ragstone looks is under **Settings → Appearance**, and all of it can be extended with
files in your trove. Like the rest of Ragstone, themes work offline: a theme or snippet that tries to
load anything from outside the app (a web font, `@import`, a remote image) is refused.

## In the app

| Setting | What it does |
|---|---|
| **Mode** | Light, dark, or follow the system. |
| **Style** | The shape of tabs, buttons and fields, whatever the palette: Focus (joined tabs, outlined controls; the default) or Air (floating tabs, soft controls). |
| **Dark palette / Light palette** | The colours for each mode, each with a line on where it comes from. Built in: Focus Dark (default), Air Dark, Plain Dark, High Contrast Dark, Reeds Night, Nord Dark, Solarized Dark, Dracula, Tokyo Night, Gruvbox Dark, Cyberpunk, Retro Terminal; Focus Light (default), Air Light, Plain Light, High Contrast Light, Nord Light, Gruvbox Light, Solarized Light. |
| **Accent colour** | Replace the palette's accent (links, the active tab, selection, buttons, the modeline bar). The reset button returns to the palette's own. |
| **Interface / text / monospace font** | Any font installed on the computer. |
| **Text size**, **Density** | Note text size; compact, comfortable or spacious spacing. |
| **Icon set** and weight | Phosphor (thin, light, regular, bold) or Lucide. |
| **CSS theme** | An installed theme, loaded on top of the palettes. |
| **CSS snippets** | Small stylesheets, each switched on or off. |

## Files

```
<trove>/.ragstone/
  themes/<name>/theme.css        a theme (manifest.json beside it is optional: name, version, author)
  snippets/<name>.css            a snippet
```

**Create theme** in Appearance writes a starter `theme.css` with the tokens explained, and selects it.
After editing a file, press **Reload themes and snippets**.

## Tokens

Every colour in the app comes from the `--rs-*` tokens, set per mode on `body.theme-dark` and
`body.theme-light`. A theme can change a few of them and leave the rest to the palette:

```css
body.theme-dark {
	--rs-bg: #0f1115;          /* editor background */
	--rs-bg-alt: #0a0c0f;      /* the Jetty, dialogs and menus */
	--rs-accent: #7aa2f7;      /* accent */
	--rs-accent-rgb: 122, 162, 247;
	--rs-accent-text: #7aa2f7; /* accent as text, and the keyboard's ring: keep 4.5:1 against --rs-bg */
}
```

| Group | Tokens |
|---|---|
| Surfaces | `--rs-bg`, `--rs-bg-alt`, `--rs-base0` … `--rs-base8`, `--rs-modeline-bg` |
| Text | `--rs-fg`, `--rs-fg-alt`, `--rs-text-muted`, `--rs-text-faint`, `--rs-comment` |
| The accent | `--rs-accent`, with `-rgb`, `-text` and `-fill`; `--rs-on-accent` is text on it |
| Other colours | `--rs-red`, `-orange`, `-yellow`, `-green`, `-teal`, `-cyan`, `-violet`, `-magenta`, each with `-rgb` and `-text` (contrast-checked text colour) and some with `-fill` |
| Lines | `--rs-hairline`, `--rs-border-subtle`, `--rs-border-strong` |
| The keyboard marker | `--marker-width`, `--marker-line` (the ring's colour, worked out from the accent), `--marker-wash` (the tint under it), `--marker-ground` (the gap between the ring and an accent fill) |
| Headings | `--h1-color` … `--h6-color` |
| Modeline | `--rs-modeline-bar`, `--rs-modeline-badge-bg`, `--rs-modeline-badge-fg` |
| Spacing and sizes | `--space-1` … `--space-8`, `--text-xs` … `--text-lg`, `--header-band`, `--subheader-band`, `--row-h`, `--control-h`, `--status-h`, `--icon-sm` … `--icon-lg`, `--control-width` (see `packages/app/src/renderer/styles/tokens.css`) |

The bars (top bar, tab bars, bottom bar, the Jetty's head, Settings' page list) take `--rs-chrome`. Focus Light and Focus Dark
give theirs surfaces and text of their own (`Palette.bars`), with the same accent; while a CSS theme is chosen those are left out, so the theme's show.

The full list for each built-in palette is in `packages/api/src/themes/palettes.ts`. The standard
variables plugins use (`--background-primary`, `--text-muted`, `--interactive-accent`, `--color-red` …)
are derived from these, so plugin styles follow any theme.

Body classes a theme can target: `theme-dark` / `theme-light`, `style-focus` / `style-air`, `density-compact` / `-comfortable` /
`-spacious`, `has-css-theme`, `is-readable-line-width`; `data-palette-dark`, `data-palette-light` and
`data-icon-set` attributes on `<body>`.

### Style tokens

Focus and Air are each one list of tokens, with the same names (`packages/app/src/renderer/styles/style-focus.css` and `style-air.css`, each with a
note beside it). A theme can change any of them on `body`, whichever style is chosen:

| Shape | Tokens |
|---|---|
| Corners | `--radius-s`, `-m`, `-l`, `--control-radius` (buttons and fields), `--card-radius` (cards, tables, the properties), `--chip-radius` (tags), `--tab-radius` |
| Lines | `--control-line-strength`, `--card-line-strength`, `--rule-line-strength` (between rows), `--tab-line-strength`: each a percentage |
| Fills and shadows | `--control-tint` (how much of the bars' colour is in buttons and fields), `--card-shadow`, `--tab-shadow` |

```css
body {
	--card-radius: 10px;
	--card-line-strength: 30%;
}
```

### Where the keyboard is

The ring round what the next key acts on is drawn in one place (`keyboard.css`) from the `--marker-*` tokens. Change those, not `:focus`: a theme that
hides or redraws the ring on some things makes it hard to see where the keyboard is. A theme that changes `--marker-line` should keep it at 3:1 or more
against the surfaces round it.

## Contrast

Whatever the palette or accent, Ragstone checks every pairing of text colour and surface the interface uses
(listed in `packages/api/src/themes/contrast.ts`) against WCAG AA: 10:1 for note text, 4.5:1 or more for other
text. A colour that falls short is made darker or lighter, its hue kept, until it passes; palettes that already
pass are used exactly as designed. CSS themes and snippets are loaded after this and are not adjusted.

**One accent.** A palette writes `rs-accent` and no other accent colour. The accent as text, the fill of a button and the words on it,
the badge and every tint are worked out from it by `accentColours`, for the page, the bars and the Jetty apart, and the same way
from the accent chosen in Settings. In the interface colour is the accent or a status (red, orange, yellow, green); headings,
code and callouts in a note keep colours of their own.

A CSS theme is not worked out like this: one that changes `--rs-accent` should set `--rs-accent-rgb`, `--rs-accent-text` and
`--rs-accent-fill` too. (Up to 3.11.0 they had other names: `docs/names.md`.)

## What a theme cannot do

Ragstone refuses a theme or snippet that contains `@import`, a `url()` that is not a `data:` URI, a web
address, or script in CSS. The app's Content-Security-Policy would block such loads anyway; refusing the
file says why in Settings instead of failing silently. Fonts must be installed on the computer.

## For plugins

```ts
// Add a palette while the plugin is on.
// `about` is the line shown under it in Settings.
this.registerPalette({ id: 'my-dark', name: 'My Dark', mode: 'dark', about: 'After my favourite editor.', vars: { 'rs-bg': '#101010', 'rs-fg': '#f0f0f0', 'rs-accent': '#7aa2f7', /* … */ } });

// React to appearance changes.
this.registerEvent(this.app.customCss.on('css-change', () => this.redraw()));

// Draw no focus ring: the app draws one on whatever has the keyboard. If yours is cut off or too tight, move it:
//   .my-tiny-button { --marker-inset: 2px; }

// Icons: always Lucide names; they are drawn in the user's chosen set.
setIcon(el, 'history');
```
