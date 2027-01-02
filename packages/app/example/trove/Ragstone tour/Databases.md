---
tags: [tour]
---

A database gathers ordinary notes into a live table or kanban board by their properties. Your notes stay in their own folders: editing a cell writes straight back to that note's YAML frontmatter.

## Full database files

[[Books.base]] gathers the reading list. Open it and try:

- **Views**: switch between **By status** (grouped, sorted by rating then year), **To read** (filtered), **By genre** (notes with two genres appear under both) and **Five stars**.
- **Hover previews**: point at any book title (holding **⌘** by default, or simply resting on it if **Settings › Editor › Hover preview** is set to *When the mouse rests on a link*) to preview and edit the note without leaving the table.
- **Filter & Sort**: use the toolbar buttons to stack filters (*Where rating ≥ 4*, switching **and** to **or**) and multi-level sorts, or click a column heading (**Shift**-click to add a secondary sort).
- **Columns & Layout**: drag column edges to resize (double-click to fit), drag headings to reorder, or open **Layout** to switch between **Table** and **Kanban**, wrap cell lines, or cap rows shown.
- **In-place editing**: click, press **Enter**, or just start typing in any cell — cells edit in place without shifting surrounding columns. **Space** toggles checkboxes and **⌘Z** undoes.
- **New**: adds a note directly into the filtered folder with the filter's properties pre-filled, leaving your cursor on the first empty cell.
- **Keyboard everywhere**: arrows move across cells with a cell-conforming focus ring; **↑** from the top row reaches column headings and the toolbar; **⌘N** creates a row.

[[Assignments.base]] tracks upcoming assessments by due date and includes a **Board** kanban view where dragging cards (or pressing **⌥←** / **⌥→**) updates each assignment's `status`. [[Cases.base]] tracks law case briefs by court and review status.

## Databases inside notes & Show more

You can embed a saved `.base` view or write a `base` block directly inside a note. Wide embedded tables scroll smoothly sideways on both desktop and touch screens (iPhone and iPad), and every embed shares the same **</>** button in its corner to inspect or edit its source.

Here is the **To read** view from [[Books.base]] (click **Open** to view the full file):

![[Books.base#To read]]

Instead of cramping rows inside a nested vertical scroll bar, embedded databases display a configurable default number of rows followed by a **Show more** bar with quick row-count buttons (**Settings › Database → Default rows shown** and **Show more adds**). This inline `base` block lists notes across the trove so you can try **Show more** and hover previews right here:

```base
filters:
  and:
    - '!file.inFolder("Ragstone guide")'
    - '!file.inFolder("Templates")'
views:
  - type: table
    name: Trove index
    order: [file.name, file.folder, tags]
    sort:
      - property: file.folder
        direction: ASC
      - property: file.name
        direction: ASC
```

## The Properties plank

Open the Jetty's **Properties** plank to see every property used across this trove grouped by kind. Press **Enter** or **→** on a property to browse its values and matching notes, or choose **New database grouped by…** to build a `.base` file in one step.
