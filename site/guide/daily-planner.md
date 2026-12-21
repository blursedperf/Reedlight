# Daily planner

Reedlight comes with **Daily Planner**: a note for each day, with its schedule, its tasks and anything you jot down, and
a planner that shows a day, a week or a month at a time. It is on in a new Generic trove, and in
**Settings → Plugins** for any other.

Every day is an ordinary Markdown note, `Daily/2026-12-11.md` by default, so it syncs, searches and links like any
other. The planner only reads and writes those notes.

## A day's note

**Open today's daily note** makes today's note the first time (from your template, or a plain one) and opens it.
**Open yesterday's daily note** and **Open tomorrow's daily note**, or **Open previous daily note** and
**Open next daily note**, move between days.

To start each day there, set **Open when the trove opens** (in the plugin's settings) to today's daily note, the
planner, or both. They open beside the tabs you had open, in the tab already showing them if there is one; with
both, the note has the keyboard.

```markdown
---
date: 2026-12-11
---

# Friday, 11 December 2026

## Schedule
- [ ] 09:00–10:30 Torts tutorial #law
- [x] 11:00–12:00 Biology lab

## Tasks
- [ ] Read Caparo Industries v Dickman
- [ ] Email tutor about the essay

## Notes
- Lab ran late; finish the write-up tonight.
```

- **Schedule**: a time block is a line starting with its time, `09:00–10:30` or `14:00`, as a task or not.
- **Tasks**: the day's own tasks. Space in the planner ticks one off, and can stamp the date it was done.
- **Notes**: anything else. Quick notes from the planner go here, with the time if you like.

The headings are yours to rename in **Settings → Daily Planner → Sections**, as long as the notes use the same ones.

## The Daily plank

The Jetty's **Daily** plank has the day at a glance: a small calendar, the day's schedule and tasks, the tasks due
across the trove, and your recent daily notes. The arrows move to whatever is above, below or beside, the calendar's
buttons and days too; Enter opens, Space ticks off a task, and → on a row shows what else you can do. It works the
same pinned in a sidebar. **Add task or time block** adds one to the chosen day without opening its note.

## The planner

**Open daily planner** opens a tab of its own:

- **Day**: a timeline of the day's time blocks beside its tasks and notes.
- **Week**: the seven days side by side, to plan ahead.
- **Month**: a calendar, with each day's items and how many are done.

Tasks show their state as they do in a note: to do, done, under way (`[/]`), cancelled (`[-]`), moved on (`[>]`)
and the rest. Click a task's box, or press Space on it, to move it on as a note does: to do, done, under way,
cancelled, and round again.

Click a task or time block to open its note, with the cursor at the end of its line. The first one opens in a new
[looseleaf](./panes#looseleaf-tabs) pane beside the planner; each one after that opens as another tab in the same pane (a note that is
already open there comes to the front), so the planner stays where it is while you work through the day. Close the
pane and the next click makes a new one.

The hours shown, the length of a new time block and the first day of the week are in the plugin's settings.

### Drawing and resizing time blocks

Drag down the hours in Day to draw a time block: let go, and the form above has those times, to the quarter hour;
type its title and press Enter. Drag the top or bottom edge of a time block to make it start or end earlier or later.

### Dragging tasks and time blocks

Drag a task or time block to plan it:

- **Onto the hours** in Day, to schedule it there, to the quarter hour: a faint box shows the time it will take. A
  task gets the usual length of a time block; a time block keeps its own.
- **Into the tasks**, to take a time block off the schedule, or between two tasks, to put them in order.
- **To another day** in Week or Month. A time block keeps its time.
- **To next week, or another month**: hold it over **‹** or **›** in the toolbar and the page turns, again every moment
  you hold it there; let go on the day. Month also takes drops on the days it shows from the months either side.

With the keyboard, **⌥** (Alt) and the arrows move what a drag moves, and the keyboard stays on it:

- On a time block in Day: **⌥↑** **⌥↓** a quarter of an hour earlier or later, **⇧⌥↑** **⇧⌥↓** its end (to make it
  shorter or longer), **⌥←** **⌥→** to the day before or after, at the same time.
- On a task in Day: **⌥↑** **⌥↓** up or down the list, **⌥←** **⌥→** to the day before or after.
- In Week: **⌥←** **⌥→** a day, **⌥↑** **⌥↓** a week. (In Month, press **Enter** on a day to open it in Day.)

It is all plain Markdown: a task moves from one daily note to the other, its time written at the front of its line
(`- [ ] 14:00–15:00 Read the judgment`). A task kept in another note, shown because of its date, has that date
changed where it is (`📅`, `⏳`, `[due:: …]` or `[scheduled:: …]`).

From the keyboard, every part of the planner is in reach of the arrows: they move to the button, task or day above,
below or beside, the toolbar's included, and **↑** from the toolbar goes to the tab. With the planner itself chosen
(as it is when it opens), **← →** go to the previous or next day, week or month and **↓** goes in. **T** goes to
today, and **D**, **W** and **M** switch the view. A calendar (the small one beside the day, or Month) is one Tab
stop: **← →** move a day, on into the next month, **↑ ↓** a week (past its first or last week, on out of it),
**Enter** shows that day, and **⌘Enter** (Ctrl+Enter) opens its note. The day's hours are one Tab stop too: **↑ ↓**
between them, **→** to that hour's time blocks (and **←** back), and **Enter** starts a time block there.

## Tasks from the rest of the trove

The plank and the planner also list tasks due on the day from anywhere in the trove, written as the
[Tasks](./tasks) plank reads them (`📅 2026-12-11` or `[due:: 2026-12-11]`). Turn this off in the settings if you
want only the daily note's own.

## Carrying tasks over

**Carry over unfinished tasks to today** copies the tasks you did not finish on the last daily note into today's,
so nothing is left behind on an old page.

## Your own template

::: v-pre
Point **Template note** at any note to use it for new days. These are filled in: `{{date}}`, `{{title}}` (the
date in your date format), `{{day}}` (the long date), `{{yesterday}}`, `{{tomorrow}}`, and `{{date:MMMM YYYY}}` in
any format of your own. **Date format** can put
notes in folders by year and month, such as `YYYY/MM/YYYY-MM-DD`.
:::
