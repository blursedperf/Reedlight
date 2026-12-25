# Databases

The built-in **Database** plugin shows the trove's notes in a table, one row per note and a column per property:
every case with its court and year, every reading with its week, every assignment with its due date. Turn it on in
**Settings › Plugins**.

![A database of cases grouped by topic](/screenshots/53-database.png){.shot}

## Making one

Run **New database** from the Jetty and give it a name. It makes `<name>.base` in the folder of the note you have
open and opens it, showing every note. Rename it as you would a note. Databases are found in the Jetty's search like notes
(type part of the name), under **Databases**.

## Choosing what it shows

- **Filter**: show only some notes. **Filter** opens a drop-down under the button, with a row for each filter that reads as a sentence: *Where*
  [property] [test] [value]. The tests depend on what the property holds:

  | Property | Tests |
  |---|---|
  | Text | is, is not, contains, does not contain, starts with, ends with |
  | Number | =, ≠, >, ≥, <, ≤ |
  | Date (and *Modified*, *Created*) | is on, before, after, on or before, on or after, in the last … days, in the next … days, before today, today |
  | List | has, does not have |
  | Checkbox | is ticked, is not ticked |
  | Folder, Tags, Links | is in (a folder and the folders inside it), has (a tag), link to (a note); and their opposites |

  Every property can also be tested for *is empty* and *is not empty*. A value box offers the values the property
  has in your notes, and the table follows as you type. **Add filter** adds another row: the second row's **and**
  can be switched to **or**, to show the notes that match any one of the filters rather than all of them. **×**
  removes a row; **Clear all** removes them all. Choose **Expression…** as the property to write a filter by hand
  (see below). With filters set, the button shows how many. Escape, the button again, a click elsewhere, or moving
  the keyboard out of it (Tab past it, or into the table) closes the drop-down.
- **Group**: by **folder**, or by any property. A list puts its note under each of its items, so a case with the
  topics *duty* and *breach* is listed under both. Notes without a value come last, under *No value*. Choose a group's
  heading to fold it away.
- **Columns**: tick the properties to show, listed by their kind (text, list, number, checkbox, date), and the
  note's own details (folder, modified, created, tags …).
- **Resize a column** by dragging the edge at the right of its heading (or **⌥←** / **⌥→** on the heading, or *Wider*
  and *Narrower* in its menu); a value too long for it ends in …. Double-click
  the edge, or choose *Fit the width to the values* from the heading's menu, to let it fit its values again. On a
  touch screen each edge shows a short bar to drag. Long names, or a long first column, take at most about a third of the table's width (the
  whole name shows when you point at it) until you resize their column.
- **Move a column** by dragging its heading onto another (a line shows which side it goes), or choose *Move left* or
  *Move right* from the heading's menu. The first column stays in view as the table scrolls sideways: it is the notes'
  names until you put another column in front of them. This works in a database shown in a note too.
- **Sort**: a drop-down under the button, with a row for each sort, *Sort by* a property and which way (A to Z, smallest or oldest first, or the
  reverse), *then by* another, which puts in order the notes the first leaves equal. The arrows move a sort up or
  down, × removes it, and **Then by…** adds one. With more than one sort, the button shows how many.
- **The Filter and Sort drop-downs from the keyboard**: **↓** from the button goes in. **← →** move along a row (from a
  text field, once the cursor reaches its end), and **↑ ↓** move between rows; **↑** from the first row goes back to
  the button, and **↓** from **Add filter** or **Then by…** closes it and goes on into the notes. **Enter** or **Space** opens a choice's list. A number, a date, or a value with suggestions keeps the
  arrows for itself: use **Tab** to move on.
- **A column's heading** sorts by that column alone: choose it again to reverse, a third time to stop. **Shift**-click
  a heading to sort by it as well, after the sorts there are (again to reverse it, a third time to take it out). With
  more than one sort, each sorted heading shows its place in the order. Notes without a value stay at the end either
  way. Right-click a heading (or press the menu key, or Shift+F10) to sort, group by it, filter by one of its values,
  or hide it.

- **Layout**: **Table**, or **Kanban** (see below). The same menu sets:
  - **Lines in a cell**: *1 line* (the default) keeps each value on one line. Choose *2 lines* or *3 lines* to let
    long values and names wrap, ending in … after that many lines, or *All lines* to show them whole.
  - **Notes shown**: *All notes*, or only the first 10, 25, 50 or 100 in the view's order. The count then says how
    many are shown of how many match (*10 of 42 notes*).

Every change is saved in the database's file at once. The table follows your notes: change a note's properties and
its row changes with them.

## Kanban

Choose **Kanban** from **Layout** in the toolbar to show a view's notes as cards on a board, with a column for each
value of its **Group** property: *To do*, *Doing* and *Done*, say. A new board goes by a property named *status* if
your notes have one, else by the first property shown; choose another with **Group**. There is a column for every
value the database's notes have, even where this view's own filters leave it empty, and *No status* (for notes
without one) comes last.

![The cases on a board, a column for each court](/screenshots/58-database-kanban.png){.shot}

- **A card** shows the note's name and the view's other columns that have a value (**Fields** chooses them). Choose
  the name, or press **Enter** on a card, to open the note in a new tab (**⌘**-click or **⌘Enter** in the same tab;
  Super on Linux, Ctrl on Windows).
- **Drag a card** to another column, or right-click it (the menu key, Shift+F10) and choose **Move to…**: the note's
  property becomes that column's value. A list keeps its other items; *No …* takes the property out. **⌘Z** (Ctrl+Z)
  undoes it.
- **From the keyboard**: the board is one Tab stop. **↑ ↓** move between cards in a column (**Home** and **End** to its
  ends), **← →** to the next column with cards, and **↑** from the top card to the toolbar. **⌥←** and **⌥→**
  (Alt+← and Alt+→) move the card to the column beside it, and you stay on it.
- **Filter** and **Sort** work as they do for a table, sorting the cards within each column.

The board is saved as `type: kanban` in the file; choose **Table** to go back, still grouped. Obsidian shows a view
type it does not know as it can.

## Adding a note

**New** in the toolbar opens the **New note** box: give the note a name (and a template, if you like) and press
**Enter**. The note goes in the folder the database's filters name (*in Torts*), or else beside the database, and it
starts with the values the filters ask for, so it shows up straight away: with the filter *court is HCA* it gets
`court: HCA`, with *topics has duty* `topics: [duty]`, with *has tag exam* the tag. It also gets an empty property for
each column shown. The note isn't opened: you stay in the table, on the new note's row, with its first empty value
ready to type into, and **Tab** moves on to the next. When the filters must all match, each one is met where a value
can meet it, whether or not that property is a column; with **or**, or a test such as *is not* or *before*, fill the rest in yourself. If the new note still
doesn't match, a message says so.


Change a note's properties right in the table, without opening it:

- **Arrow keys** move between cells (Tab goes into the table and out again; Home and End go to the ends of a row).
  **↑** from the top row reaches the column headings, and **↑** again the toolbar, where **← →** move between its
  buttons and **↓** goes back into the table.
- **⌘N** (Ctrl+N) with the keyboard in a database is its **New**: the note is added to it, as above.
- A **click** on a value (or **Enter**, or F2) edits the cell in a field: **Enter** keeps it, **Tab** keeps it and moves to
  the next cell, **Esc** puts it back. Or just start typing on a cell to replace its value.
- A **list** is edited as chips, as in a note's properties: type an item and press **Enter** (or a comma) to add it,
  or choose one your notes already use from the suggestions; **Backspace** in the empty field removes the last chip,
  **×** removes any. **Enter** in the empty field keeps the list.
- A **date** gets a date picker; a **number** must be a number.
- A **checkbox** ticks with **Space** or a click.
- **Delete** clears a value.
- **⌘Z** (Ctrl+Z) in the table undoes the last change made in it.
- On a note's name, clicking or pressing **Enter** opens the note in a new tab (**⌘**-click or **⌘Enter** in the same
  tab; Super on Linux, Ctrl on Windows).

Only the property you change is rewritten: the note's other properties keep their order, quoting and comments.
Names, folders and dates of the file itself are shown but not edited here.

## Databases in notes

A database can sit in a note, between your paragraphs:

![A database written in a note, listing cases still to brief](/screenshots/56-database-in-note.png){.shot}

- **`![[Cases.base]]`** shows that database (its first view); **`![[Cases.base#To review]]`** shows the view named
  *To review*. Its **Open** button opens the database in a pane.
- A **```` ```base ```` block** holds a database of its own, written in the note in the same YAML as a `.base` file:

  ````markdown
  ```base
  filters: file.inFolder("Torts") && briefed == false
  views:
    - type: table
      name: To brief
      order: [file.name, note.court]
  ```
  ````

Type **/database** in a note and give it a name: it makes `<name>.base` beside the note, a file of your trove like
any other, and embeds it, showing the notes in the note's folder. The keyboard starts on its **Filter** button, as
you'll usually want fewer notes than that. **/database written in this note** writes the same database as a block in
the note, with no file of its own. **/embed a database** chooses one of your `.base` files and embeds it.

Both work as a database in a pane does: filter, group, sort and edit values in the table. A change to the view is
saved where it is written: in the `.base` file for an embed, in the block for a block, and the table stays as it
was while it saves, with the keyboard where you left it. In live preview, put the cursor in the block (or choose the
**</>** button on it) to see and edit its text.

The arrow keys move between a note's text and a database in it, as they do between lines. **↓** on the line above
it goes to its toolbar, and **↑** on the line below goes to its last row. **↑** from the toolbar, or **↓** from the
last row or card, takes you back to the text. If the database ends the note, a new line is added below it.

## The Properties plank

![The Properties plank: court opened to its values, and HCA to its cases](/screenshots/55-jetty-properties.png){.shot}

The Database plugin also adds a **Properties** plank to the Jetty: every property your notes use, under its kind
(text, list, number, checkbox, date), with how many notes use it. **Enter** on a property shows its values, each with
how many notes have it (a list's items each count); **Enter** on a value shows those notes with their folders, and
**Enter** on a note opens it (**⌘Enter** to the right). **→** on a property offers **New database grouped by** it,
which makes a database of the notes that have it, grouped by its values.

## The file

A database is a small YAML file in your trove, the same format as Obsidian's Bases, so one made in either app opens
in the other:

```yaml
filters:
  and:
    - file.inFolder("Torts")
views:
  - type: table
    name: Cases
    order: [file.name, note.court, note.year, note.topics]
    sort:
      - property: note.year
        direction: DESC
    groupBy:
      property: note.court
      direction: ASC
```

Filters can also be written by hand: `court == "HCA"`, `year >= 1990 && year < 2000`, `topics.contains("duty")`,
`file.hasTag("case")`, `review < today() + "1 week"`, combined under `and`, `or` and `not`. A property whose name
has spaces or dashes is written `note["hearing date"]`. Filters made with the **Filter** rows are saved this way
too, so a file reads the same in Obsidian; a filter written by hand shows as a row where it is one of the tests above,
and as its expression where it is not. A file with several `views` shows them as tabs. A filter Reedlight
cannot read is named above the table, and every note is shown until it is fixed.
