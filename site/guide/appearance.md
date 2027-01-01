# Appearance

To change how Ragstone looks, click the **gear** at the bottom left to open Settings, then choose **Appearance**.

![Settings, Appearance](/screenshots/10-settings-appearance.png){.shot}

## Style

**Style** sets the shape of tabs, buttons and fields. It is separate from the colours.

- **Focus** (the default): tabs joined to the page, firm outlines, small corners, and a solid highlight on the row the keyboard is on.
- **Air**: floating tabs, soft buttons and fields, rounder corners, light lines, and a light highlight.

Each style has a light and a dark palette of its own. Change style, and those change with it. If you have chosen another palette, it
stays. To go back to the style's own colours, choose **Use them** under **Style**.

![Air, in its own light palette](/screenshots/68-air-light-jetty.png){.shot}

## Where the keyboard is

The keyboard's place looks the same everywhere, in every palette and both styles:

- **A ring and a tint**: the arrows, Enter and Space act on this button, tab, row, cell or switch.
- **A ring and the cursor, without the tint**: what you type goes in this field.

Only one thing has the ring at a time. While you search in the Jetty, it is on the row Enter will open, and the search field has a thin line. In a
note's text, the cursor shows the place, and its line has a light grey tint. In a list, pointing at another row with the mouse tints it grey, and the keyboard's row keeps its ring.

The part of the window you are in, such as a pane, the Jetty or a dialog, has a thin accent line on its edge. With another app in front, the ring
stays where it was, and is fainter.

## Palettes

There are nineteen colour palettes, and each works with either style. Choose one for light mode and one for dark mode. **Mode** sets which is used: light,
dark, or the same as your computer.

The defaults, **Focus Light** and **Focus Dark**, have deep green bars round the page, with high contrast between text and background.
**Air Light** and **Air Dark** have fresh green bars.
**High Contrast Light** (black on white) and **High Contrast Dark** (bright white on black) have the highest contrast, with
strong lines and an azure blue accent. **Plain Light** and **Plain Dark** come next.

- **Dark**: Focus Dark, Air Dark, Plain Dark, High Contrast Dark, Reeds Night, Nord Dark, Solarized Dark, Dracula, Tokyo Night, Gruvbox Dark,
  Cyberpunk, Retro Terminal.
- **Light**: Focus Light, Air Light, Plain Light, High Contrast Light, Nord Light, Gruvbox Light, Solarized Light.

<div class="shots">

![Tokyo Night](/screenshots/02-palette-tokyo-night.png){.shot}
![Solarized Light](/screenshots/03-palette-solarized-light.png){.shot}

</div>

The Jetty, dialogs, menus and other things that open over a note are in the palette's colours. In dark mode they can be light:
set **Jetty and popups in dark mode** to **Light**.

![The Jetty in the light palette's colours](/screenshots/57-jetty-light.png){.shot}

**Depth** sets how buttons and boxes are drawn. **Flat** (the default) draws buttons and
text fields with lines alone. **Raised** lifts buttons a little and sets text fields in. Boxes, cards and popups have a
soft shadow in both.

**Accent colour** replaces the palette's accent everywhere: links, buttons, the shown tab and the keyboard's ring. Each palette has one accent.

Whatever you choose, Ragstone checks its text colours and the keyboard's ring for contrast, to more than the WCAG AA standard, and adjusts
any that are too faint.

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
