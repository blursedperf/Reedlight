# Daily planner

The **Daily Planner** plugin gives each day its own note, with a schedule and tasks. Its planner shows a day, a week or a
month at a time. It is on in a new Generic trove. In other troves, turn it on in **Settings → Plugins**.

Daily notes are ordinary Markdown files, named like `Daily/2026-12-11.md` by default.

## A day's note

**Open today's daily note** opens today's note, and makes it if it does not exist. To move between days, use **Open
yesterday's daily note**, **Open tomorrow's daily note**, **Open previous daily note** and **Open next daily note**.

To open today's note or the planner whenever you open the trove, set **Open when the trove opens** in the plugin's settings.
If you choose both, the cursor starts in the note.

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

- **Schedule**: a time block is a line that starts with a time, such as `09:00–10:30` or `14:00`. It can be a task or not.
- **Tasks**: the day's tasks. The planner can add the date when you finish one.
- **Notes**: anything else. Quick notes you add in the planner go here, with the time if you like.

You can rename the headings in **Settings → Daily Planner → Sections**. Your notes need to use the same names.

## The Daily plank

The **Daily** plank in the Jetty shows the full month calendar above the day's schedule and tasks, tasks from other notes that are due,
and your recent daily notes. Today and the chosen day are marked with a soft tint. You can also pin it in a sidebar.

Use the arrow keys to move around it. **Enter** opens a row, **Space** ticks off a task, and **→** shows more actions.
**Add task or time block** adds one to the chosen day without opening its note.

## The planner

**Open daily planner** opens it in a tab. It has three views:

- **Day**: the day's time blocks on a timeline, beside its tasks and notes.
- **Week**: seven days side by side.
- **Month**: a calendar showing each day's items and how many are done.

Click a task's box, or press Space on it, to change its state: to do, done, under way, cancelled, then back to to do.

Click a task or time block to open its note, with the cursor at the end of its line. The note opens in a
[looseleaf](./panes#looseleaf-tabs) pane beside the planner. Other notes you open from the planner go in the same pane.

You can set the hours shown, the length of a new time block and the first day of the week in the plugin's settings.

### Drawing and resizing time blocks

In Day, drag down the hours to make a time block. Then type its title in the form above and press Enter. To change when a
time block starts or ends, drag its top or bottom edge. Times go to the nearest quarter hour.

### Dragging tasks and time blocks

Drag a task or time block to move it:

- **Onto the hours** in Day, to give it a time. A faint box shows where it will go. A task gets the usual length for a time
  block; a time block keeps its own.
- **Into the tasks**, to take a time block off the schedule. Drag a task between two others to reorder them.
- **To another day** in Week or Month. A time block keeps its time.
- **To another week or month**: hold it over **‹** or **›** in the toolbar until the page changes, then drop it on the day.

You can also use **⌥** (Alt) and the arrow keys:

| Where | Keys | |
|---|---|---|
| A time block in Day | **⌥↑** **⌥↓** | A quarter of an hour earlier or later |
| | **⇧⌥↑** **⇧⌥↓** | End earlier or later |
| | **⌥←** **⌥→** | The day before or after, at the same time |
| A task in Day | **⌥↑** **⌥↓** | Up or down the list |
| | **⌥←** **⌥→** | The day before or after |
| Week | **⌥←** **⌥→** | The day before or after |
| | **⌥↑** **⌥↓** | The week before or after |

In Month, press **Enter** on a day to open it in Day first.

Moving a task changes your notes. A task in a daily note moves to the other day's note, and its time is written at the start
of its line (`- [ ] 14:00–15:00 Read the judgment`). A task in any other note stays there, and its date is changed (`📅`,
`⏳`, `[due:: …]` or `[scheduled:: …]`).

### Moving around with the keyboard

| Keys | |
|---|---|
| **Arrows** | Move to the button, task or day in that direction. **↑** from the toolbar goes to the tab |
| **← →** when the planner opens | Previous or next day, week or month. **↓** goes into the page |
| **T** | Today |
| **D**, **W**, **M** | Day, Week, Month |
| **In a calendar** | **← →** a day, **↑ ↓** a week, **Enter** shows that day, **⌘Enter** (Ctrl+Enter) opens its note |
| **On the day's hours** | **↑ ↓** between hours, **→** to that hour's time blocks, **←** back, **Enter** starts a time block |

## Tasks from the rest of the trove

The plank and the planner also list tasks in other notes that are due that day (`📅 2026-12-11` or `[due:: 2026-12-11]`; see
[Tasks](./tasks)). You can turn this off in the plugin's settings.

## Carrying tasks over

**Carry over unfinished tasks to today** copies the unfinished tasks from your last daily note to today's.

## Your own template

::: v-pre
To use your own template for new days, choose a note in **Template note**. These are filled in:

| Write | To get |
|---|---|
| `{{date}}` | The date |
| `{{title}}` | The date, in your date format |
| `{{day}}` | The long date |
| `{{yesterday}}`, `{{tomorrow}}` | Those dates |
| `{{date:MMMM YYYY}}` | The date in any format you write |

**Date format** can also put notes in folders. For example, `YYYY/MM/YYYY-MM-DD` makes a folder for each year and month.
:::
