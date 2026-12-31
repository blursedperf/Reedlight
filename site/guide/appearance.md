# Appearance

To change how Ragstone looks, click the **gear** at the bottom left to open Settings, then choose **Appearance**.

![Settings, Appearance](/screenshots/10-settings-appearance.png){.shot}

## Palettes

There are twenty-seven colour palettes. Choose one for light mode and one for dark mode. **Mode** sets which is used: light,
dark, or the same as your computer.

The defaults, **Ragstone Light** and **Ragstone Dark**, have high contrast between text and background, and a green accent.
Ragstone Light has moss green bars.
**High Contrast Light** (black on white) and **High Contrast Dark** (bright white on black) have the highest contrast, with
strong lines and an azure blue accent. **Plain Light** and **Plain Dark** come next.

- **Dark**: Ragstone Dark, Plain Dark, High Contrast Dark, Reeds Night, Crisp Dark, Doom One, Doom Vibrant, Dracula, Tokyo Night, Gruvbox,
  Cyberpunk, Retro Terminal, Suit and Tie, Chambers Dark.
- **Light**: Ragstone Light, Plain Light, High Contrast Light, Reeds Day, Reeds Young, Crisp Light, Doom One Light, Nord Light, Gruvbox Light,
  Solarized Light, Tomorrow Day, Suit and Tie Light, Chambers Light.

<div class="shots">

![Tokyo Night](/screenshots/02-palette-tokyo-night.png){.shot}
![Solarized Light](/screenshots/03-palette-solarized-light.png){.shot}

</div>

**Jetty and popups in light mode** sets the colours of the Jetty, dialogs, menus and other things that open over a note. Choose
**Light, as the theme** (the default) or **Dark**. **Jetty and popups in dark mode** does the same for dark mode.

![The Jetty in the light palette's colours](/screenshots/57-jetty-light.png){.shot}

**Depth** sets how buttons and boxes are drawn. **Flat** (the default) draws buttons and
text fields with lines alone. **Raised** lifts buttons a little and sets text fields in. Boxes, cards and popups have a
soft shadow in both.

**Accent colour** changes the colour of links, buttons and the active tab.

Whatever you choose, Ragstone checks its text colours against the WCAG AA contrast standard and adjusts any that are too
faint to read.

## Fonts and size

You can choose the interface, text and monospace fonts from those on your computer, and set the size of note text. Ragstone
includes its own fonts, which it uses unless you choose others.

## Density

**Compact**, **Comfortable** and **Spacious** set how much space there is around rows and buttons. Touch screens have their own
setting, which is Spacious by default.

<div class="shots">

![Compact](/screenshots/04-density-compact.png){.shot}
![Spacious](/screenshots/04-density-spacious.png){.shot}

</div>

## Icons

Choose **Phosphor** (thin, light, regular or bold) or **Lucide**.

## Your own themes and snippets

You can write your own themes and CSS snippets. They are files in your trove:

```
<trove>/.ragstone/themes/<name>/theme.css
<trove>/.ragstone/snippets/<name>.css
```

**Create theme** makes a starter `theme.css` that explains every colour, and selects it. After you edit it, choose **Reload
themes and snippets**. You can turn each snippet on or off separately.

Themes and snippets can't load anything from the internet, such as a web font, an `@import` or a picture. Ragstone refuses any
that try, and shows the reason in Settings.

The [theming guide](https://github.com/blursedperf/ragstone/blob/master/docs/theming.md) lists every colour and size a theme
can change.
