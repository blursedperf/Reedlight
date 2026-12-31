# Theming Ragstone

Everything about how Ragstone looks is under **Settings → Appearance**, and all of it can be extended with
files in your trove. Like the rest of Ragstone, themes work offline: a theme or snippet that tries to
load anything from outside the app (a web font, `@import`, a remote image) is refused.

## In the app

| Setting | What it does |
|---|---|
| **Mode** | Light, dark, or follow the system. |
| **Style** | The shape of tabs, buttons, fields and highlights, whatever the palette: Focus (joined tabs, outlined controls, a solid highlight; the default) or Air (floating tabs, soft controls, a light highlight). |
| **Dark palette / Light palette** | The colours for each mode, each with a line on where it comes from. Built in: Focus Dark (default), Air Dark, Ragstone Dark, Plain Dark, High Contrast Dark, Reeds Night, Crisp Dark, One Dark, Nord Dark, Solarized Dark, Dracula, Tokyo Night, Gruvbox Dark, Cyberpunk, Retro Terminal, Suit and Tie, Chambers Dark; Focus Light (default), Air Light, Ragstone Light, Plain Light, High Contrast Light, Reeds Day, Reeds Young, Crisp Light, One Light, Nord Light, Gruvbox Light, Solarized Light, Suit and Tie Light, Chambers Light. |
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
	--rs-blue: #7aa2f7;        /* accent */
	--rs-blue-rgb: 122, 162, 247;
	--rs-blue-text: #7aa2f7;   /* accent as text: keep 4.5:1 against --rs-bg */
}
```

| Group | Tokens |
|---|---|
| Surfaces | `--rs-bg`, `--rs-bg-alt`, `--rs-base0` … `--rs-base8`, `--rs-modeline-bg` |
| Text | `--rs-fg`, `--rs-fg-alt`, `--rs-text-muted`, `--rs-text-faint`, `--rs-comment` |
| Accents | `--rs-red`, `-orange`, `-yellow`, `-green`, `-teal`, `-blue`, `-cyan`, `-violet`, `-magenta`, each with `-rgb` and `-text` (contrast-checked text colour) and some with `-fill` |
| Lines | `--rs-hairline`, `--rs-border-subtle`, `--rs-border-strong` |
| Headings | `--h1-color` … `--h6-color` |
| Modeline | `--rs-modeline-bar`, `--rs-modeline-badge-bg`, `--rs-modeline-badge-fg` |
| Spacing and sizes | `--space-1` … `--space-8`, `--text-xs` … `--text-lg`, `--header-band`, `--subheader-band`, `--row-h`, `--control-h`, `--status-h`, `--icon-sm` … `--icon-lg`, `--control-width` (see `packages/app/src/renderer/styles/tokens.css`) |

The bars (top bar, tab bars, bottom bar, the Jetty's head, Settings' page list) take `--rs-chrome`. Focus Light and Focus Dark
give theirs colours of their own (`Palette.bars`); while a CSS theme is chosen those are left out, so the theme's show.

The full list for each built-in palette is in `packages/api/src/themes/palettes.ts`. The standard
variables plugins use (`--background-primary`, `--text-muted`, `--interactive-accent`, `--color-red` …)
are derived from these, so plugin styles follow any theme.

Body classes a theme can target: `theme-dark` / `theme-light`, `style-focus` / `style-air`, `density-compact` / `-comfortable` /
`-spacious`, `has-css-theme`, `is-readable-line-width`; `data-palette-dark`, `data-palette-light` and
`data-icon-set` attributes on `<body>`.

## Contrast

Whatever the palette or accent, Ragstone checks every pairing of text colour and surface the interface uses
(listed in `packages/api/src/themes/contrast.ts`) against WCAG AA: 7:1 for note text, 4.5:1 for other
text. A colour that falls short is moved toward black or white until it passes; palettes that already
pass are used exactly as designed. CSS themes and snippets are loaded after this and are not adjusted.

## What a theme cannot do

Ragstone refuses a theme or snippet that contains `@import`, a `url()` that is not a `data:` URI, a web
address, or script in CSS. The app's Content-Security-Policy would block such loads anyway; refusing the
file says why in Settings instead of failing silently. Fonts must be installed on the computer.

## For plugins

```ts
// Add a palette while the plugin is on.
// `about` is the line shown under it in Settings.
this.registerPalette({ id: 'my-dark', name: 'My Dark', mode: 'dark', about: 'After my favourite editor.', vars: { 'rs-bg': '#101010', /* … */ } });

// React to appearance changes.
this.registerEvent(this.app.customCss.on('css-change', () => this.redraw()));

// Icons: always Lucide names; they are drawn in the user's chosen set.
setIcon(el, 'history');
```
