# Appearance

To change how Ragstone looks, click the **gear** at the bottom left (or in the Jetty) to open Settings, then choose **Appearance**.

![Settings, Appearance](/screenshots/10-settings-appearance.png){.shot}

## Style

**Style** sets the shape of tabs, buttons, drop-downs, cards and fields. It is separate from the colours, so any palette works in either style.

- **Focus** (the default): tabs joined to the page, firm outlines, crisp small corners, and a solid accent highlight on the row the keyboard is on.
- **Air**: floating pill tabs, clean pill text fields and drop-downs with light outlines, rounder corners, soft shadows, and a soft wash with a lighter accent ring.

Each style has a light and a dark palette of its own (**Focus Light** / **Focus Dark**, **Air Light** / **Air Dark**). Switch style and those follow automatically; if you have chosen another palette, it stays. To return to the style's own colours, choose **Use them** under **Style**.

![Air, in its own light palette](/screenshots/68-air-light-jetty.png){.shot}

## Where the keyboard is

The keyboard's place looks consistent everywhere, in every palette and both styles:

- **A ring and a highlight**: the arrows, Enter and Space act on this button, tab, row, cell or switch. Focus uses a solid accent fill on list rows; Air pairs a soft wash with a subtle accent ring. In properties, tables and databases, the ring conforms cleanly to each cell's corners.
- **A ring and the cursor**: what you type goes in this text field.

Only one thing has the ring at a time. While you search in the Jetty, it stays on the row Enter will open and the search field keeps a quiet indicator. In Settings, stepping down the section tabs with the arrow keys switches pages straight away, just like the Jetty's plank tabs. Pointing at another row with the mouse tints it softly in grey without flashing or stealing keyboard focus.

The part of the window you are in — a pane, the Jetty, a sidebar or a dialog — has a thin accent line along its edge. With another app in front, the ring stays where it was and turns fainter.

## Palettes

There are **twenty-three** colour palettes, and every one works with both Focus and Air. Choose one for light mode and one for dark mode. **Mode** sets which is used: **Light**, **Dark**, or **Follow the system**.

- **Style palettes**: **Focus Light** and **Focus Dark** (defaults, with deep forest-green bars); **Air Light** and **Air Dark** (fresh sage-green bars).
- **Modern & dynamic**: **Azure Light** and **Azure Dark** (crisp alabaster and midnight slate with modern azure chrome); **Accent Tint Light** and **Accent Tint Dark** (dynamically shades chrome, surfaces, borders and headings from your chosen **Accent colour**).
- **High contrast & neutral**: **High Contrast Light** (black on white) and **High Contrast Dark** (bright white on black), plus **Plain Light** and **Plain Dark**.
- **Classic dark**: Reeds Night, Nord Dark, Solarized Dark, Dracula, Tokyo Night, Gruvbox Dark, Cyberpunk, Retro Terminal.
- **Classic light**: Nord Light, Gruvbox Light, Solarized Light.

<div class="shots">

![Tokyo Night](/screenshots/02-palette-tokyo-night.png){.shot}
![Solarized Light](/screenshots/03-palette-solarized-light.png){.shot}

</div>

**Accent colour** replaces the palette's accent everywhere: links, buttons, switches, active tabs, date pickers and the keyboard's ring. When **Accent Tint Light** or **Accent Tint Dark** is selected, your accent colour also shades the chrome, surfaces and headings to match.

**Coloured headings** and **Underline headings** let you tint each heading level or add subtle divider lines under first- and second-level headings.

Whatever you choose, Ragstone checks text colours and the keyboard's ring for contrast (at least 10:1 for note text and 5:1 for accent text and rings) and adjusts any that are too faint.

## Fonts, caret and spacing

- **Interface, text and monospace fonts**: Ragstone ships with **Inter**, **Source Serif 4** and **JetBrains Mono** so notes look the same on every device, or you can pick any font installed on your computer.
- **Text size**: adjusts the size of note text in pixels.
- **Caret**: choose between the default **Bar** (a clean, legible vertical bar) or **Block (retro)** (a classic rectangle covering the character).
- **Density**: **Compact**, **Comfortable** and **Spacious** set spacing around rows, tabs and controls. Touch screens keep their own density setting (**Spacious** by default).
- **Table density**: **Compact**, **Comfortable** or **Spacious** for Markdown tables in live preview and reading view.

<div class="shots">

![Compact](/screenshots/04-density-compact.png){.shot}
![Spacious](/screenshots/04-density-spacious.png){.shot}

</div>

## Icons

Choose **Phosphor** (thin, light, regular or bold) or **Lucide**. Folders and files throughout the Jetty and tabs follow the icon set you choose.

## Your own themes and snippets

You can write your own themes and CSS snippets. They are files in your trove:

```
<trove>/.ragstone/themes/<name>/theme.css
<trove>/.ragstone/snippets/<name>.css
```

**Create theme** makes a starter `theme.css` that explains every colour token, and selects it. After you edit it, choose **Reload**. You can turn each snippet on or off separately.

Themes and snippets can't load anything from the internet, such as a web font, an `@import` or a picture. Ragstone refuses any that try, and shows the reason in Settings.

The [theming guide](https://github.com/blursedperf/ragstone/blob/master/docs/theming.md) lists every colour and size token a theme can change.
