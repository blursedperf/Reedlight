# Tasks

Every checkbox in every note is a task, and the **Tasks** plank in the Jetty (from the built-in **Tasks**
plugin) lists them all in one place, most urgent first.

![The Tasks plank in the Jetty](/screenshots/44-jetty-tasks.png){.shot}

## Writing tasks

```markdown
- [ ] Brief Donoghue v Stevenson 📅 2026-11-20 ⏫ #torts
- [ ] Tutorial problem question 📅 2026-11-14 14:00
- [ ] Moot submissions [due:: 2026-11-21T17:00] [priority:: highest]
- [x] Summarise Wagon Mound ✅ 2026-11-12
```

Due dates, times and priorities are read in either common format (the Tasks plugin's emoji, or Dataview's
`[due:: ]` fields), so tasks written in other apps work as they are. `[x]` is done, `[-]` cancelled, `[/]` in progress.

### Task states

What is between the brackets is the task's state. Live preview and reading view draw each one as a box with its own
mark, and AGLC4 and Bluebook pages and exports carry the common ones (☐ ☒ ◧ ⊟):

| Write | Shows | Means |
|---|---|---|
| `- [ ]` | an empty box | To do |
| `- [x]` | a ticked box, the text struck through | Done |
| `- [/]` | a half-filled box | Under way |
| `- [-]` | a dash, the text struck through and muted | Cancelled |
| `- [>]` | an arrow | Moved on (to another day or note) |
| `- [<]` | a calendar | Scheduled |
| `- [!]` | ! in orange | Important |
| `- [?]` | ? | A question |
| `- [*]` | a star | Starred |
| `- [i]` | i | Information |

Any other single character is drawn as itself in the box. Clicking a box cycles the task's state: to do, done, under
way, cancelled, and back to to do. From any other state, a click marks it done.

### Dates as you type

On a task line, type **`@`** to set a date or priority without leaving the keyboard:

| Type | Gives |
|---|---|
| `@tom`, `@fri`, `@mon` | That day |
| `@fri 9am`, `@tomorrow 17:00` | That day, at that time |
| `@3d`, `@2w`, `@2026-12-01` | In 3 days, in 2 weeks, on a date |
| `@high`, `@low`, `@!!!` | A priority |

The `@…` becomes the date or priority, written in the format the line already uses.

## The Tasks plank

Tasks are grouped by when they are due (overdue, today, tomorrow, the next seven days, later, no date) and sorted by
urgency, which weighs how soon a task is due against its priority. They can be grouped by priority, note or tag
instead.

- **Space** (or a click on its box) checks a task off; the next one is selected, so a list can be worked through
  from the keyboard. Space again reopens it.
- **Enter** opens the task's note at its line.
- **→** makes it due today, tomorrow or in a week, picks a date, or sets a priority.

The change is written to the task's own line in its own note, and nothing else. The status bar counts what is
overdue and due today; **Add task** puts a new one in your inbox note (`Tasks.md`).

## The Tasks tab

The same tasks with more room, as a list or a board. Open it with **Open in tab** in the Tasks plank, by typing `/tasks`
in a note, or with **⌥⌘K** (Ctrl+Alt+K on Windows and Linux). It is drawn by the built-in **Database** plugin; if that is
turned off, the tab offers to turn it on.

- **List** shows open tasks, grouped by when they are due. Click a due date or a priority to change it.
- **Board** has a column each for To do, Under way, Done and Cancelled. Drag a card to another column, or press **⌥←** or
  **⌥→** on it (Alt on Windows and Linux), to change the task's box in its note.

**Enter** opens a task in its note, in a new tab. **Space** (or a click on its box) moves it to its next state, as a
click in the note does, and **⌘Z** takes back the last change. Filter, Group, Sort and Layout work as they do in
[a database](/guide/database), and are kept for next time; to put them back as they were, use **Settings › Tasks › Tasks
tab**.

The board shows tasks done in the last 14 days. To see every finished and cancelled task, take away its filter, *Open or
recent*. Grouped by *When*, a card can be moved to Today, Tomorrow or No date, but not to Overdue, Next 7 days or Later,
which name no one day.
