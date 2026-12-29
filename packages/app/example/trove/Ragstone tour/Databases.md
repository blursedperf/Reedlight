---
tags: [tour]
---

A database is a table of notes, a row for each note and a column for each property. The notes stay where they are: the database only gathers them.

## A database file

[[Books.base]] gathers the reading list. Open it, then try:

- Its views: **By status** (grouped, and sorted by rating, best first, then by year), **To read** (filtered), **By genre** (a book with two genres is under both) and **Five stars** (by rating, newest first).
- **Filter** in its toolbar opens a drop-down of filters: *Where rating ≥ 4*, *author contains Austen*, *genres has classic*. **Add filter** adds another, and the second row's **and** switches to **or**.
- **Sort** in its toolbar opens a drop-down with a row for each sort, the first deciding the order and the next breaking ties (*Sort by rating, Largest first, then by year*). The arrows move a sort up or down, and **Then by…** adds another.
- Click a column's heading to sort by it alone (again to reverse, a third time to stop), or **Shift**-click to sort by it as well. With more than one sort, each sorted heading shows its place.
- **Layout** in its toolbar also sets the lines in a cell (wrap long values onto 2, 3 or all lines) and how many notes are shown (the first 10, 25, 50 or 100).
- **Group** and **Columns** in its toolbar. Drag the edge at a heading's right to resize its column (double-click it to fit), and drag a heading onto another to move its column. The first column stays in view as the table scrolls sideways: any can go there.
- **New** in its toolbar asks for a name in the New note box, then adds the note as a row (with this view's filter values) and puts you in its first empty value to fill in.
- Everything works from the keyboard: arrows move between cells, ↑ from the top row reaches the headings and then the toolbar (← → along it, ↓ back in), and **⌘N** adds a note to the database. On a board the arrows move between cards and **⌥← ⌥→** move a card to the next column. In a note, **↓** from the line above a database goes into it, and **↑** from its toolbar comes back out.
- Edit a value in a cell: a click, **Enter** or typing starts, **Enter** keeps it, **Esc** puts it back, **Space** ticks a checkbox, and **⌘Z** undoes it. The change is written into that note's properties.

[[Assignments.base]] gathers the assignments by due date, and its **Board** view shows them as cards on a kanban board, a column for each status: drag a card to another column (or right-click it, **Move to…**) and that assignment's status changes. **Layout** in the toolbar turns any view into a board, or back into a table. [[Cases.base]] gathers the law section's case briefs.

## A database in a note

The file's **To read** view, shown here (its Open button opens the file):

![[Books.base#To read]]

Both work here as in the file: filter, sort and edit values in the table. A database written in this note itself, as a `base` block, saves its filters and sort into the block. Put the cursor in it to see its text:

```base
filters: file.inFolder("Biology")
views:
  - type: table
    name: Biology notes
    order: [file.name, file.folder, tags]
    sort:
      - property: file.name
        direction: ASC
```

## The Properties plank

The Jetty's **Properties** plank lists every property in the trove by kind. → on a property shows its values with how many notes have each, and → on a value the notes. **New database grouped by…** makes a database from one.
