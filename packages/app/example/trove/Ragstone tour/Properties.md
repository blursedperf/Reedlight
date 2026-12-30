---
tags:
  - tour
  - properties
subject: Biology
week: 3
weight: 30
started: true
submitted: false
due: {{example-date:+7}}
reviewed: {{example-date:-1}}
reading: "[[Reading notes]]"
---

Above are this note's **properties**. It is a long table, so it starts with the first three: **Show 6 more** under them shows the rest, and the **Properties** heading folds them all. The note remembers how you leave it (Settings › Editor changes all of this). There is one of each kind:

| Property | Kind | Try |
|---|---|---|
| `tags` | List | Type a tag and Enter for a new chip; Backspace removes the last |
| `subject`, `reading` | Text | A value can be a link: click `reading` to open it |
| `week`, `weight` | Number | Letters are refused |
| `started`, `submitted` | Checkbox | A click ticks it |
| `due`, `reviewed` | Date | A date picker; the date is shown in your format |

- The icon before a name is its kind: click it to choose another. The choice holds for that name in every note, and is kept in `.ragstone/types.json`.
- **⌘;** or **+ Add property** (under the table) adds one, and so does `/property` in the text. A name no note uses yet asks its kind, with a guess from its name.
- **↑ ↓** move through the properties and **← →** between a name and its value. Above the first is the Properties heading: **Enter** there folds them. **Enter** edits, **Enter** again saves and lets you move on; **Esc** puts it back.
- **Delete** or **Backspace** on a property you've moved to removes it; **⌘Z** (Ctrl+Z) brings it back.
- **←** from a name reaches its kind's icon: **Enter** opens the menu to choose another kind.
- After adding a property, **Enter** in its value moves to **+ Add property**: **Enter** again adds another, **↓** goes on to the text.
- Names and values from other notes are suggested as you type: try `subject`, whose values include History.
- **Edit as YAML** (the button beside them) shows them as they are written in the file.
- From the keyboard: ↑ on the first line of the note reaches the properties, and Esc returns to the text.

The [[Databases]] note shows properties gathered from many notes into tables.
