# Structure, style, palette, and the keyboard marker

The plan and audit for one app-wide framework. A session picking this up reads this file, `CLAUDE.md` and
[`crisp.md`](crisp.md), then carries on at the first phase not ticked. Branch: `style-framework`, off 3.11.0.

**If goals conflict, the keyboard marker wins**: at any moment a glance shows where the next key acts.

- **Structure** says what a component is: layout, sizes, which parts exist. It reads tokens and never asks which style or palette is on.
- **Style** (Focus, Air) gives shape. Each is one file, and both set the same list of tokens.
- **Palette** gives colour, with one accent. Everything in the accent is worked out from it.
- **The keyboard marker** is the ring on what the next key acts on. Never call it "focus" alone: Focus is a style.

## Phases

- [x] **0. Audit and plan.** This file. No app code. *Stop for the owner.*
- [x] **1. Accent and palettes**
  - [x] Rename `--rs-blue*` to `--rs-accent*`; nothing looks different. Old names into `names-lint.mjs`, a row in `docs/names.md`.
  - [x] One function derives every accent colour, for palettes and a chosen accent alike. Second accents go. Palette tests.
- [x] **2. Structure apart from style.** `style-focus.css`, `style-air.css`; `styles.css` goes. `shots-diff.mjs` compares two folders; captures match.
- [x] **3. The keyboard marker.** Faults 1 to 10 below; no `!important` left in `keyboard.css`; regions; the window losing focus.
- [x] **4. Plugins.** All seven on the same marker and tokens; their own state rules gone.
- [x] **5. Finesse the two styles.** *Stop: before and after captures for the owner, before the commit.*
- [x] **6. Enforce and document.** Lints, tests, docs, website, example trove, the theme starter, changelog.

Each phase ends with `npm test` and the smoke run green, and a commit. iPhone checks at the end of 2, 3, 4 and 5. Nothing is pushed.

**Captures.** "Before" is in `~/Work/ragstone-captures/before/` (`looks/`, 191 pictures; `shots/`, 85), taken on 2027-01-01 from the
baseline `f20278c6` on the owner's Mac. Compare only with pictures from the same Mac. `test/visual/linux/` comes from CI and is left alone.

## Where things stand

The baseline is past 3.11.0: the brief's list of many focus styles was true of 3.11.0, and its first round of repair is in
`f20278c6`. Checked against the code:

| In the brief | Now |
|---|---|
| The ring is drawn many ways | Fixed for most: one ring and tint, all in `keyboard.css`, and the CSS lint keeps it there. What is left is listed below |
| Fields show only a caret | Fixed: fields have the ring. Too strong now where a list row is what Enter takes (fault 2) |
| The mouse greys the keyboard's row | Fixed: the row loses its tint, and keeps its ring |
| `--rs-selected` means three things | Partly: no longer hover, nor the keyboard's row. Still one of six looks for "chosen" |
| `.mod-active` is not where the keyboard is | True. Nothing shows the region |
| Focus is the base stylesheet, Air overrides | True: `styles.css` has about 25 rules for Air and one for Focus |
| Second accents in `bars` and `chrome` | True, and there are two more (below) |
| The accent is called `--rs-blue` | True: 427 uses in 32 files |

### How it was measured

A throwaway sweep (not in the repo) put the keyboard on everything focusable in about 50 places in each of Focus Light and Air Dark:
the window, tabs along the top and down the side, looseleaf, each plank, the Jetty searching, pinned planks, a new tab, dialogs, each Settings
page, the planner's three views, tasks as list and board, and AGLC4's views. Up to four of each kind in each place. It counted rings
and tested whether each was cut off or covered. 550 combinations of kind and place were right; the faults are these.

**Not covered:** the welcome screen and the lock screen, filter drop-downs in a database, flashcards being reviewed and edited, Bluebook's
preview, a version history with versions in it, and the iPhone layout. The Phase 3 check has to reach them.

## Faults to fix

| # | Fault | Where | Why |
|---|---|---|---|
| 1 | Two rings on one tab, one inside the other | Every tab: `.workspace-tab-header`, `.jetty-tab`, `.jetty-pinned-tab`, New tab | `body.keys-lead … [role="tab"]:focus` outranks the tab's own `outline: none`, so the outline shows as well as the `::after` ring |
| 2 | Two markers at once while typing | `.jetty-input` with `.jetty-option.is-selected`; `.prompt-input` with `.suggestion-item.is-selected` | By design in `f20278c6`; the brief wants one |
| 3 | The row keeps a 2px ring when a button beside the field has the keyboard | `.jetty-prefix`, `.jetty-settings`, `.jetty-dock`, `.jetty-mode`, `.jetty-close`, `.jetty-tab`, while searching | `body.keys-away .jetty-option.is-selected` (0,3,1) loses to the rule above it, whose `:is()` list takes the weight of its heaviest part, `.aglc-hist-list:focus .aglc-hist-row.is-selected` (0,4,1). So the hairline never shows |
| 4 | The ring is cut off | Main buttons at the edge of a dialog (`.modal-content`: Rename, Delete), the planner's Create note (`.dp-toolbar`, three sides) | The ring stands outside accent-filled buttons, and the box round them clips |
| 5 | The ring is under something | `.database-heading` (under `.database-resize`, left and right), `.workspace-leaf-spine` and New tab (under `.workspace-leaf-resize-handle`) | Resize edges overlap by design |
| 6 | Scrolled partly out of sight | Cells, headings, cards and name buttons in `.database-scroll`; tabs in an overflowing strip; the planner's view buttons in a narrow pane | No `scroll-margin`; the toolbar does not scroll |
| 7 | No marker on an empty list | `.aglc-hist-list` with no versions | The row is marked, and there is none |
| 8 | Not the standard ring | Resize edges: `.workspace-leaf-resize-handle`, `.jetty-resize`, `.jetty-pinned-resize` | They fill the edge instead. Recommended exception: see decision 4 |
| 9 | A plank's whole body can take the ring, its foot under the resize edge | `.jetty-plank`, `.jetty-results`, `.view-content`, `.jetty-pinned-body` (all `tabindex="-1"`) | Focused by code only. The region cue should say this, not a ring |
| 10 | 29 lines of `!important` in `keyboard.css` | | Written to beat rules that should go |

**Bugs in keyboard navigation:** none found that are not about the marker. Arrow movement was not tested in the sweep; `smoke/keyboard.ts` does that.

## Every interactive element

*Keyboard*: **R** ring and tint inside; **R+** ring standing outside; **F** ring without a tint (typed in); **T** ring on the tab's `::after`;
**E** filled edge; **B** ring on the box round it. *Pressed*: "shrinks" is the 0.97 scale of `base.css`.

| Element | File | Hover | Chosen | Keyboard | Pressed |
|---|---|---|---|---|---|
| `button` | `base.css` | `--rs-control-hover`, firmer line | | R | sunken, shrinks |
| `button.mod-cta` | `base.css` | deeper accent | | R+ (fault 4) | sunken, shrinks |
| `button.mod-warning` | `base.css`, `styles.css` | red wash (Focus), deeper red (Air) | | R+ | sunken, shrinks |
| `.clickable-icon` | `base.css` | `--rs-chrome-hover` | accent icon, 16% accent | R | shrinks |
| `.toolbar-button` | `layout.css` | `--rs-control-hover` | accent wash and line | R | shrinks |
| `.segment` | `layout.css`, `styles.css` | `--rs-hover` | wash and line, raised (Focus); page colour, shadow (Air) | R | shrinks |
| `select`, `.select-button` | `base.css` | `--rs-control-hover` | | R, keeps its arrow | none |
| Text fields, `textarea` | `base.css` | firmer line in places | | F | |
| `.note-find` | `layout.css` | line | | B, F | |
| `input[type=checkbox]` | `base.css` | accent line | accent fill | R+ | none |
| `.checkbox-container` (switch) | `settings.css` | none | accent fill | R+ | knob widens |
| `input[type=range]`, `.color-picker` | `settings.css` | none | | R+ | none |
| `.workspace-tab-header` | `layout.css` | `--rs-chrome-hover` on `::after` | `.tab-frame` | T (fault 1) | a step darker |
| `.workspace-tab-header-new-tab`, tab list | `layout.css` | same | | T, R (fault 1) | a step darker |
| `.workspace-leaf-spine` | `jetty.css` | `--rs-chrome-hover` | accent edge | R (fault 5) | none |
| Resize edges | `layout.css`, `jetty.css` | accent fill | | E | |
| `.view-header-crumb` | `layout.css` | **accent text** | | R | none |
| `textarea.inline-title` | `jetty.css` | line below | | F | |
| `.status-bar-item` | `modeline.css` | `--rs-chrome-hover` | | R | none |
| `.jetty-handle-button` | `jetty.css` | `--rs-chrome-hover` | turned arrow | R | none |
| `.jetty-tab`, `.jetty-pinned-tab` | `jetty.css`, `side-tabs.css` | `--rs-chrome-hover` on `::after` | `.tab-frame`; a 2px bar while searching | T (fault 1) | a step darker |
| `.jetty-option` | `jetty.css` | `--rs-hover`, **accent icon** | | R, when the field has the keyboard (faults 2, 3) | none |
| `.jetty-item` | `jetty.css` | `--rs-hover`, **accent icon** | the open note: accent icon | R | none |
| `.jetty-chip` | `jetty.css` | | `--rs-selected` and its ring | R | shrinks |
| `.jetty-sidebar-rail-btn`, `.jetty-pinned-rail-btn` | `jetty.css` | `--rs-hover` | `--rs-selected` and its ring | R | shrinks |
| `.suggestion-item` | `popups.css` | `--rs-hover` (**accent** in property suggestions) | | R, with the field (fault 2) | none |
| `.menu-item` | `popups.css` | `--rs-hover`, **accent icon** | a tick | R | none |
| `.new-tab-item` | `modeline.css` | `--rs-hover` | | R | none |
| `.vertical-tab-nav-item` | `settings.css` | `--rs-chrome-hover` | 2px accent bar | R | none |
| `.metadata-header`, `-toggle` | `reading.css` | `--rs-hover`, accent icon | | B, tint | none |
| `.metadata-property` names and values | `reading.css` | **accent wash and name** | | B | |
| `.metadata-kind` | `reading.css` | `--rs-hover` | wash | R | shrinks |
| `.hotkey-pill-remove` | `hotkeys.css` | error text | | R | none |
| `.ragstone-player` controls | `embeds.css` | `--rs-hover` | accent text | R | shrinks |
| `.pdf-body` | `embeds.css` | | | R | |
| `.welcome-recent-item`, `.welcome-layout` | `welcome.css`, `jetty.css` | `--rs-hover`; **accent line** | accent line | B; R | none |
| `.open-tabs-item` (iPhone) | `compact.css` | `--rs-hover` | `--rs-selected` and its ring | R | none |
| `.keyboard-toolbar-button` (iPhone) | `compact.css` | | accent | not reached by keys | grey |
| The note's text | `editor.css` | | | the caret | |
| **Database** `td` | `database/styles.css` | **accent wash on the row** | | R; B when edited | none |
| `.database-heading`, `.database-note` | | `--rs-hover`; underline | sort arrow | R (faults 5, 6) | none |
| `.database-card` | | firmer line | | R (fault 6) | none |
| **Planner** `.dp-mini-cal-day` | `daily-planner/styles.css` | `--rs-hover`; brighter when chosen | accent fill; today has an accent line | R; R+ when chosen | shrinks |
| `.dp-hour-track`, `.dp-block` | | `--rs-hover`; wash | | R | none |
| `.dp-task-row`, `.dp-task-link` | | `--rs-hover` | | R | none |
| `.dp-week-col`, `.dp-month-cell` | | `--rs-hover` | stronger accent line; wash and ring | R (the cell's buttons) | none |
| **Flashcards** `.pomo-fc-rate-btn` | `pomodoro-flashcards/styles.css` | its own tint | | R | 0.96 scale |
| `.pomo-fc-source-link`, `-meta-toggle` | | text | | R | none |
| **Tasks** `.tasks-box` | `tasks/styles.css` | accent icon, `--rs-hover` | | R (by its row) | none |
| **AGLC4** `.aglc-hist-row` | `aglc4/styles.css` | `--rs-hover` | `--rs-selected` and its ring, hidden by the marker | R, when the list has the keyboard (fault 7) | none |
| `.aglc-guide-btn`, `-sentence` | | its own tint | full-strength text | R | none |
| **Bluebook** preview toggle | `bluebook/styles.css` | as a status item | accent text | R | none |

What this shows, apart from the marker:

- **Chosen has six looks**: wash and line; `--rs-selected` and a hairline; 16% accent; a 2px bar; solid accent; an accent line. It needs one.
- **Pressed is missing** on every row, menu item, switch, spine and status item, and is a shrink, not a darker step, on buttons.
- **Hover uses the accent** in the places in bold, so it reads as "chosen". The dark Jetty of light mode had a cyan hover (that option was removed on 2027-01-01).
- **Disabled** is opacity 0.5 on buttons and fields, 0.35 in the database's sort rows, and `aria-disabled` on Back and Forward.
- **`aria-current` is used nowhere**: the open note, the settings page, today and the chosen day should have it. `aria-activedescendant` is right
  in the Jetty, suggestions and the version list, but stays set while the marker is on another control.

## Layer 1: structure

Kept in `tokens.css`, the same in both styles: `--space-*`, `--text-*`, `--font-*`, `--icon-*`, `--control-h`, `--header-band`, `--subheader-band`,
`--tab-width`, `--row-inset`, `--table-*` (sizes), `--border-width`, motion (`--tab-time`, `--tab-ease`, `--press-ease`). Density sets these, and no style may.

## Layer 2: style

Built in Phase 2: `styles/style-focus.css` and `styles/style-air.css`, 60 tokens each, the same names in the same order (a unit test compares
them), and the CSS lint fails on a style's name anywhere else. Every difference is a token, the tab's feet too (`--tab-feet` is their `content`).

- **Shapes** are set on `body`. **Colours** are set again on every surface that can have its own (the lists in `themes/manager.ts`), as a
  variable worked out on `body` keeps the page's colour inside the Jetty.
- All in `:where()`, so a CSS theme that sets one on `body` wins.
- High Contrast gives Air its full outlines by `Palette.strong` (`body.strong-lines`), in place of a test for two palette ids.
- `--row-keyboard-*` came with the marker in Phase 3.
- Depth's `body.flat-depth` stays as it is.

Checked by swapping the old and new stylesheets on the screens of `npm run looks`, in seven palettes and both styles, and comparing every element's computed styles, at rest and with
everything pointed at: nothing differs at rest. Pointed at, two things in Air do, both stray: lines above and below a row in the Jetty, and a
faint board behind the plank Escape goes back to.

## Layer 3: palette

A palette declares surfaces (`rs-bg`, `-alt`, `base0` to `base5`, `chrome`), text (`rs-fg`, `-muted`, `-faint`), **one** `rs-accent`, status (`rs-red`, `-orange`,
`-green`, `-yellow` with their text forms) and note colours (headings, syntax, callouts, real blue). `bars` and `chrome` may set surfaces and text only.

`accentColours(accent, surfaces)`, in `contrast.ts`, gives for each surface (page, popups, bars, Jetty, controls):

| Token | Replaces | Rule |
|---|---|---|
| `--rs-accent` | `--rs-blue` | as written where it has 3:1, otherwise as the text form |
| `--rs-accent-rgb` | `--rs-blue-rgb` | the same colour |
| `--rs-accent-text` | `--rs-blue-text` | the ratios in `CONTRAST_PAIRS` |
| `--rs-accent-fill`, `--rs-on-accent` | `--rs-blue-fill` | 4.5:1 between them: white words on a light page, near-black on a dark one |
| `--rs-accent-wash`, `-wash-strong`, `-line`, `-line-strong` | `--rs-blue-wash`… | 12%, 20%, 35%, 55% |
| `--marker-line` | `--focus-line` | 3:1 on both sides |

All gone in Phase 1. It moves **lightness only, in OKLCH**, so the hue holds within 8°; today's guard mixes toward black or white and lets chroma go. A grey accent has
no hue: it stays grey, and the test checks its chroma instead.

**Second accents found**, by how far their hue is from the palette's own:

| Palette | Where | Colour | Off by |
|---|---|---|---|
| Focus Light, Focus Dark | `bars` | `#b9e986` leaf | 40° |
| Reeds Night | `chrome`, the Jetty button's key | `#e2b659` gold | 165° |
| Gruvbox Light | `rs-modeline-bar` | `#b57614` orange | 145° |
| Cyberpunk | the bottom bar's badge (found in Phase 1) | `--rs-yellow` | |
| Any | a full-screen recording's controls (found in Phase 1) | `#2dd4bf` teal | fixed |
| Any light palette, with *Jetty and popups: Dark* | literals in `jetty.css` | cyan and teal hover and selection | fixed colours; the option was removed |

Every other accent form is within 5° already. In the Jetty of Focus Light the field's ring is leaf and the row's is deep green, for this reason.

**Real blue.** Nine palettes gave `--color-blue` a real blue, and in the other ten it was the accent. Now every palette gives one.

**The rename** also covers `--interactive-accent` only where it reads the accent: the name is Obsidian's and stays. Custom themes that set `--rs-blue*` stop working;
the changelog says so.

## The keyboard marker

Names: `--marker-width`, `--marker-line`, `--marker-ring` (the line, at half strength in a window not in front), `--marker-wash`, `--marker-ground` (the gap's colour), `--marker-inset`. They replace `--focus-*`.

- **Ring**: 2px, `--marker-line`, full strength, inside the element's edge, so nothing can clip it.
- **On an accent fill**: the ring is at the edge, then a 2px gap of the surface's colour, then the fill, all inside. This mends fault 4 without moving anything.
  Checkboxes, switches and swatches are too small, so theirs stand 2px outside and their rows leave room.
- **Under the ring**: `--row-keyboard-fill`. Focus: the gap, then solid accent, with words, icons and keycaps in `--rs-on-accent`. Air: a light wash.
- **Typing here, with a row marked**: the field gets a 1px accent line along its foot and an accent caret, not a ring.
- **A plain field**: the ring, with no wash behind the words.
- **The note's text**: the caret, 2px wide in the accent, and the active line in a grey tint.
- **Timing**: appears at once. Leaving, the ring fades over 120 ms, and not with Reduce Motion.
- **Mouse elsewhere**: the fill goes, the ring stays. **After a click**: no ring on a button until the next key (`keys-lead`, as now).
- **Window not in front**: `body.window-away` (from the window's `blur` and `focus`) draws the ring at 50%. Nothing moves.
- **Forced colours** (Windows high contrast): a real `outline`, so the system can recolour it.

**Without `!important`.** Delete the rule in the way, in this order: `outline: none` resets left in components; `:hover` backgrounds that outrank the marker (give them
`:where()`); then `keyboard.css` stays last. Plugins' stylesheets load after the app's, so Phase 4 must finish before the last few go. Cascade layers
were considered and set aside: CodeMirror's own styles are in no layer, and would beat every rule of ours for the editor.

## Regions

One attribute on one element, `data-keyboard-region`, kept by `keyboard-lead.ts` from `focusin` and `focusout`.

| Region | Element |
|---|---|
| A pane | its `.workspace-tabs` |
| The Jetty | `.jetty` |
| A docked Jetty, pinned planks, a folded strip | `.jetty.is-sidebar`, `.jetty-pinned-sidebar`, `.jetty-sidebar-rail` |
| A dialog | `.modal` |
| A menu or suggestions | themselves, over their owner |
| The top bar, the status bar | `.jetty-handle`, `.status-bar` |

- **The cue**: the region's own edge line turns to the accent, 1px, with nothing added to the layout. In a pane, that is the line over the shown tab.
  It is thinner than the marker, and never a ring round a control.
- **The others step back**: fainter tab and title text, as panes not active do now; the shown tab's accent icon goes grey.
- **`.mod-active` keeps its meaning** (the last active pane, where commands act) and keeps its quiet look.
- **Nothing has the keyboard** (`body`): no marker, and the active pane is the region, as an arrow goes to its tab.
- `shortcuts-tooltip.ts` already works out a region for its own use. Phase 3 makes both use one function.

## Checks to add

- [x] `css-lint`: outside `keyboard.css`, no rule on `:focus`, `:focus-visible` or the keyboard's row sets outline, box-shadow, border or background (today: outline and shadow, on `:focus` only). Outside the style files, no `style-focus` or `style-air`. Exceptions in one short list, with reasons.
- [x] Unit: both styles set the same tokens; one accent in each palette, hues within 8°; marker 3:1 on every surface, in every palette, and with pale yellow `#fff3a0`, near-black `#111111` and mid grey `#808080` chosen.
- [x] Smoke (`smoke/marker.ts`, the plugins' pages too): the sweep above, made permanent, with focus emulated: one marker, the standard ring, not clipped or covered, the right region. Both styles, light and dark. To keep the run short, one of each kind in each place.
- [x] `css-lint`: no solid accent ring of 2px or more outside `keyboard.css`, and no `!important` in it.
- [x] `npm run looks` (`look-states-*`): a sheet of each kind in each of the five states, in both styles.
- [x] `shots-diff.mjs`: compare two folders.

## For the owner to decide

1. **Focus's solid accent row.** Recommended, as the brief says: gap, then solid fill. It makes Focus and Air plainly different. The ring and gap take 4px from each edge of the row, so at Compact density I would try a 1px gap.
2. **One accent everywhere.** Recommended: Focus's bars take a light form of its own green in place of leaf; Reeds Night's Jetty keeps its timber and takes the palette's blue; Gruvbox Light's bar follows its teal. The gold is the one with character, and it goes. *(Approved 2027-01-01, with the other five.)*
3. **While searching, the row has the only ring** and the field a thin accent line. Recommended. The field is then quieter than it is today.
4. **Resize edges** keep a filled accent line as their marker, not a ring. Recommended: a 2px ring round a 4px edge cannot be seen as one. It would be a listed exception.
5. **Pressed is a step darker, and the shrink goes.** Recommended, so that it is the same on rows and buttons. The press would feel less springy.
6. **The region cue** is a 1px accent line on the region's edge. Recommended over a tinted background, which would change colours the palettes were measured for.

## After Phase 6

- [ ] **Faster checks** (asked for on 2027-01-01). The app checks take 325 s, and at least 147 s of it is fixed pauses. Where a pause waits for something to appear,
  wait for that (`until`), with the old time as the limit; where it shows that something did *not* happen, keep it. Start with the 30 slowest checks (156 s). Then
  run the whole set, and the iPhone's, several times each, to show that none has become unreliable. No check is dropped or weakened.
- [ ] **"Could not index a note" in the log** (one iPhone run of two, 2027-01-01; not from the overhaul). Probably a note read between leaving the disk and leaving the
  app's list (`add` in `search-service.ts`, `whileLeaving` in `vault.ts`): wait for the delete or rename to finish before calling it an error.

## Which reference pictures will change

Phases 1 and 2: those showing Focus's bars, Reeds Night and Gruvbox Light, for the accent alone. Phases 3 to 5: nearly all in `test/visual/linux/` and `test/visual/ios/`.
The baseline already changes the set: `02-palette-nord-dark` and `-solarized-dark` replace `-crisp-dark` and `-one`, and `03-palette-plain-light` replaces `-reeds-day` and `-crisp-light`. The four old ones are still in the folder, for the next CI update to remove.
