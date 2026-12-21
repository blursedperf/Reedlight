# Theming Reedlight

Everything about how Reedlight looks is under **Settings → Appearance**, and all of it can be extended with
files in your trove. Like the rest of Reedlight, themes work offline: a theme or snippet that tries to
load anything from outside the app (a web font, `@import`, a remote image) is refused.

## In the app

| Setting | What it does |
|---|---|
| **Mode** | Light, dark, or follow the system. |
| **Dark palette / Light palette** | The colours for each mode, each with a line on where it comes from. Built in: Plain Dark (default), Reedlight Night, Crisp Dark, Doom One, Doom Vibrant, Dracula, Tokyo Night, Gruvbox, Cyberpunk, Retro Terminal, Suit and Tie, Chambers Dark; Plain Light (default), Reedlight Day, Reedlight Young, Crisp Light, Doom One Light, Nord Light, Gruvbox Light, Solarized Light, Tomorrow Day, Suit and Tie Light, Chambers Light. |
| **Accent colour** | Replace the palette's accent (links, the active tab, selection, buttons, the modeline bar). The reset button returns to the palette's own. |
| **Interface / text / monospace font** | Any font installed on the computer. |
| **Text size**, **Density** | Note text size; compact, comfortable or spacious spacing. |
| **Icon set** and weight | Phosphor (thin, light, regular, bold) or Lucide. |
| **CSS theme** | An installed theme, loaded on top of the palettes. |
| **CSS snippets** | Small stylesheets, each switched on or off. |

## Files

```
<trove>/.reedlight/
  themes/<name>/theme.css        a theme (manifest.json beside it is optional: name, version, author)
  snippets/<name>.css            a snippet
```

**Create theme** in Appearance writes a starter `theme.css` with the tokens explained, and selects it.
After editing a file, press **Reload themes and snippets**.

## Tokens

Every colour in the app comes from the `--rl-*` tokens, set per mode on `body.theme-dark` and
`body.theme-light`. A theme can change a few of them and leave the rest to the palette:

```css
body.theme-dark {
	--rl-bg: #0f1115;          /* editor background */
	--rl-bg-alt: #0a0c0f;      /* the Jetty, dialogs and menus */
	--rl-blue: #7aa2f7;        /* accent */
	--rl-blue-rgb: 122, 162, 247;
	--rl-blue-text: #7aa2f7;   /* accent as text: keep 4.5:1 against --rl-bg */
}
```

| Group | Tokens |
|---|---|
| Surfaces | `--rl-bg`, `--rl-bg-alt`, `--rl-base0` … `--rl-base8`, `--rl-modeline-bg` |
| Text | `--rl-fg`, `--rl-fg-alt`, `--rl-text-muted`, `--rl-text-faint`, `--rl-comment` |
| Accents | `--rl-red`, `-orange`, `-yellow`, `-green`, `-teal`, `-blue`, `-cyan`, `-violet`, `-magenta`, each with `-rgb` and `-text` (contrast-checked text colour) and some with `-fill` |
| Lines | `--rl-hairline`, `--rl-border-subtle`, `--rl-border-strong` |
| Headings | `--h1-color` … `--h6-color` |
| Modeline | `--rl-modeline-bar`, `--rl-modeline-badge-bg`, `--rl-modeline-badge-fg` |
| Spacing and sizes | `--space-1` … `--space-8`, `--text-xs` … `--text-lg`, `--header-band`, `--subheader-band`, `--row-h`, `--control-h`, `--status-h`, `--icon-sm` … `--icon-lg`, `--control-width` (see `packages/app/src/renderer/styles/tokens.css`) |

The full list for each built-in palette is in `packages/api/src/themes/palettes.ts`. The standard
variables plugins use (`--background-primary`, `--text-muted`, `--interactive-accent`, `--color-red` …)
are derived from these, so plugin styles follow any theme.

Body classes a theme can target: `theme-dark` / `theme-light`, `density-compact` / `-comfortable` /
`-spacious`, `has-css-theme`, `is-readable-line-width`; `data-palette-dark`, `data-palette-light` and
`data-icon-set` attributes on `<body>`.

## Contrast

Whatever the palette or accent, Reedlight checks every pairing of text colour and surface the interface uses
(listed in `packages/api/src/themes/contrast.ts`) against WCAG AA: 7:1 for note text, 4.5:1 for other
text. A colour that falls short is moved toward black or white until it passes; palettes that already
pass are used exactly as designed. CSS themes and snippets are loaded after this and are not adjusted.

## What a theme cannot do

Reedlight refuses a theme or snippet that contains `@import`, a `url()` that is not a `data:` URI, a web
address, or script in CSS. The app's Content-Security-Policy would block such loads anyway; refusing the
file says why in Settings instead of failing silently. Fonts must be installed on the computer.

## For plugins

```ts
// Add a palette while the plugin is on.
// `about` is the line shown under it in Settings.
this.registerPalette({ id: 'my-dark', name: 'My Dark', mode: 'dark', about: 'After my favourite editor.', vars: { 'rl-bg': '#101010', /* … */ } });

// React to appearance changes.
this.registerEvent(this.app.customCss.on('css-change', () => this.redraw()));

// Icons: always Lucide names; they are drawn in the user's chosen set.
setIcon(el, 'history');
```
