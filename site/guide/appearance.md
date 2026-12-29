# Appearance

Open Settings with the **gear** at the bottom left, beside the trove's name. Everything about how Ragstone looks
is under **Appearance**.

![Settings, Appearance](/screenshots/10-settings-appearance.png){.shot}

## Palettes

Twenty-five colour palettes, one chosen for dark mode and one for light, and **Mode** picks light, dark, or whatever your
computer uses.

- **Dark**: Ragstone Dark (the default: dark slate, pale stone text and a light moss accent), Plain Dark (very dark grey with light text at high contrast and a green accent), Reeds Night (deep blue water, daylight-blue accents, and a Jetty of brown timber with
  gold for what the trove holds), Crisp Dark (luminous aqua-teal on deep slate), Doom One, Doom Vibrant, Dracula, Tokyo Night,
  Gruvbox, Cyberpunk, Retro Terminal, Suit and Tie, Chambers Dark.
- **Light**: Ragstone Light (the default: pale limestone, soft black text and a moss green accent), Plain Light (white with dark text at high contrast, very light chrome and a green accent), Reeds Day (white notes, spring-green bars under a deep leaf-green
  header, a green accent, and a Jetty of rich walnut with a sharp gold), Reeds Young (Reeds Day as it was until
  2.4: crisp blue notes, deeper blue bars and a Jetty of new brown timber), Crisp Light (pure white editor beside a deep slate-teal
  sidebar and vivid teal accents), Doom One Light, Nord Light, Gruvbox Light, Solarized Light, Tomorrow Day, Suit and Tie Light, Chambers Light.

<div class="shots">

![Tokyo Night](/screenshots/02-palette-tokyo-night.png){.shot}
![Solarized Light](/screenshots/03-palette-solarized-light.png){.shot}

</div>

**Jetty and popups in light mode** chooses how the Jetty, its sidebars, dialogs such as Settings, and everything that
pops up over a note (menus, suggestions, notices, link previews, citation problems) look in light mode: **Light, as
the theme** (the default), in the light palette's own colours, or **Dark**, set apart from the white page. **Jetty and
popups in dark mode** does the same in dark mode: **Dark, as the theme** (the default), or **Light**, in the light
palette's colours.

![The Jetty in the light palette's colours](/screenshots/57-jetty-light.png){.shot}

**Accent colour** replaces the palette's accent (links, the active tab, buttons). Whatever you choose, Ragstone
checks every pairing of text and background against the WCAG AA contrast standard and nudges any that fall short, so
text stays readable.

## Fonts and size

Choose the interface, text and monospace fonts from those installed on your computer, and the note text size.
Ragstone comes with its own fonts, so it looks right without any.

## Density

**Compact**, **Comfortable** or **Spacious**: how much room rows, buttons and padding take, everywhere in the app.
A touch screen has a density of its own (Spacious unless you choose).

<div class="shots">

![Compact](/screenshots/04-density-compact.png){.shot}
![Spacious](/screenshots/04-density-spacious.png){.shot}

</div>

## Icons

**Phosphor** (thin, light, regular or bold) or **Lucide**.

## Your own themes and snippets

Themes and CSS snippets are files in your trove:

```
<trove>/.ragstone/themes/<name>/theme.css
<trove>/.ragstone/snippets/<name>.css
```

**Create theme** writes a starter `theme.css` with every colour explained, and selects it; after editing, press
**Reload themes and snippets**. Snippets are small stylesheets you switch on and off one by one.

Like the rest of Ragstone, themes stay offline: a theme or snippet that tries to load anything from outside the app
(a web font, `@import`, a remote picture) is refused, with the reason shown in Settings.

The full list of colours and sizes a theme can change is in the
[theming guide](https://github.com/blursedperf/ragstone/blob/master/docs/theming.md).
