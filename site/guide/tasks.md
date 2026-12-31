# Tasks

Every check box in your notes is a task. The **Tasks** plank in the Jetty lists them all in one place, most urgent first. It
comes from the built-in **Tasks** plugin.

![The Tasks plank in the Jetty](/screenshots/44-jetty-tasks.png){.shot}

## Writing tasks

```markdown
- [ ] Brief Donoghue v Stevenson 📅 2026-11-20 ⏫ #torts
- [ ] Tutorial problem question 📅 2026-11-14 14:00
- [ ] Moot submissions [due:: 2026-11-21T17:00] [priority:: highest]
- [x] Summarise Wagon Mound ✅ 2026-11-12
```

You can write due dates, times and priorities in either of two common formats: the emoji used by the Tasks plugin for
Obsidian, or Dataview's `[due:: ]` fields. Tasks written in other apps that use these formats work without changes.

### Task states

The character between the brackets is the task's state:

| Write | Shows | Means |
|---|---|---|
| `- [ ]` | an empty box | To do |
| `- [x]` | a ticked box, the text struck through | Done |
| `- [/]` | a half-filled box | Under way |
| `- [-]` | a dash, the text struck through and muted | Cancelled |
| `- [>]` | an arrow | Moved to another day or note |
| `- [<]` | a calendar | Scheduled |
| `- [!]` | ! in orange | Important |
| `- [?]` | ? | A question |
| `- [*]` | a star | Starred |
| `- [i]` | i | Information |

Any other single character is shown in the box as it is.

Click a box to change its state: to do, done, under way, cancelled, then back to to do. A click on any other state marks the
task done. AGLC4 and Bluebook pages and exports show the common states too (☐ ☒ ◧ ⊟).

### Dates as you type

On a task line, type **`@`** to set a date or priority:

| Type | To set |
|---|---|
| `@tom`, `@fri`, `@mon` | That day |
| `@fri 9am`, `@tomorrow 17:00` | That day, at that time |
| `@3d`, `@2w`, `@2026-12-01` | In 3 days, in 2 weeks, on a date |
| `@high`, `@low`, `@!!!` | A priority |

Ragstone replaces it with the date or priority, in the format the line already uses.

## The Tasks plank

Tasks are grouped by when they are due: overdue, today, tomorrow, the next seven days, later, and no date. Within each group,
the most urgent come first, based on the due date and priority. You can group them by priority, note or tag instead.

- **Space**, or a click on its box, ticks a task off and selects the next one. Press Space on it again to reopen it.
- **Enter** opens the task's note at its line.
- **→** sets a due date or a priority.

Changes are saved in the note the task came from. **Add task** adds a task to your inbox note (`Tasks.md`). The status bar
shows how many tasks are overdue or due today.

## The Tasks tab

The Tasks tab shows the same tasks as a list or a board. To open it, choose **Open Tasker** in the Tasks plank, type `/tasks`
in a note, or press **⌥⌘K** (Ctrl+Alt+K on Windows and Linux). It needs the built-in **Database** plugin. If that is off, the
tab offers to turn it on.

- **List** shows open tasks, grouped by when they are due. Click a due date or priority to change it.
- **Board** has columns for To do, Under way, Done and Cancelled. To change a task's state, drag its card to another column,
  or press **⌥←** or **⌥→** on it (Alt on Windows and Linux).

| Keys | |
|---|---|
| **Enter** | Open the task's note in a new tab, with its line highlighted. On a due date or priority, change it instead |
| **Space** | Change its state: done, under way, cancelled, then to do again |
| **⌘Z** | Undo the last change |

A task you finish with **Space** stays where it is until you move to another, so you can press **Space** again. The highlight
in the note goes when the cursor leaves the line.

Filter, Group, Sort and Layout work as they do in [a database](/guide/database), and are remembered. To reset them, go to
**Settings › Tasks › Tasks tab**.

The board shows tasks done in the last 14 days. To see all finished and cancelled tasks, remove the filter *Open or recent*.

If you group the board by *When*, you can move a card to Today, Tomorrow or No date. You can't move one to Overdue, Next 7
days or Later, because those are not a single day.
