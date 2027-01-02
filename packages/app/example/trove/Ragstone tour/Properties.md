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

Above are this note's **properties**. Long property tables start folded to the first three rows — click **Show 6 more** to reveal the rest, or click the **Properties** heading to fold the entire card. Each note remembers how you left it (customise folding rules in **Settings › Editor**).

Every property kind is shown above:

| Property | Kind | Try |
|---|---|---|
| `tags` | List | Type a tag and press Enter for a chip; Backspace removes the last |
| `subject`, `reading` | Text | Values can hold links: click `reading` to open [[Reading notes]] |
| `week`, `weight` | Number | Rejects non-numeric input |
| `started`, `submitted` | Checkbox | Click or press Space to toggle |
| `due`, `reviewed` | Date | Themed date picker formatted in your chosen style |

- **Change a property's kind**: click the icon before its name (or press **←** then **Enter** from the keyboard). The chosen kind applies across the whole trove and is saved in `.ragstone/types.json`.
- **Add a property**: press **⌘;**, click **+ Add property** under the table, or type `/property` in the note. New names automatically suggest a sensible kind.
- **Keyboard navigation**: **↑** from the first line of the note enters the properties card with a cell-conforming focus ring. Use **↑ ↓ ← →** across names, values and kind icons; **Enter** edits without cluttering underlines, **Enter** saves, **Esc** cancels, **Delete**/**Backspace** removes, and **⌘Z** undoes.
- **Suggestions**: typing a name or value suggests existing properties and values from across your trove (try `subject`, which suggests *History* and *Law*).
- **Edit as YAML**: click **</>** beside the Properties heading to edit the raw frontmatter block directly.

See [[Databases]] to explore properties gathered from many notes into tables and kanban boards.
