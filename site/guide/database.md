# Databases

A database shows your notes in a table, with a row for each note and a column for each property. For example, you can list
every case with its court and year, or every assignment with its due date.

Databases come from the built-in **Database** plugin. It is on in new troves. In other troves, turn it on in **Settings ›
Plugins**.

![A database of cases grouped by topic](/screenshots/53-database.png){.shot}

## Making one

Run **New database** from the Jetty and give it a name. Ragstone makes a file called `<name>.base` in the same folder as the
note you have open. At first it shows every note.

To find a database later, type part of its name in the Jetty. You can rename it as you would a note.

## Choosing what it shows

Use the buttons in the toolbar. Changes are saved in the database's file straight away. If you change a note's properties,
its row changes too.

### Filter

**Filter** shows only some notes. Each filter is a row that reads as a sentence: *Where* [property] [test] [value]. The tests
depend on the kind of property:

| Property | Tests |
|---|---|
| Text | is, is not, contains, does not contain, starts with, ends with |
| Number | =, ≠, >, ≥, <, ≤ |
| Date (and *Modified*, *Created*) | is on, before, after, on or before, on or after, in the last … days, in the next … days, before today, today |
| List | has, does not have |
| Checkbox | is ticked, is not ticked |
| Folder, Tags, Links | is in (a folder and the folders inside it), has (a tag), link to (a note); and their opposites |

You can also test any property for *is empty* and *is not empty*.

- **Add filter** adds a row. Change **and** to **or** in the second row to show notes that match any of the filters, not all of
  them.
- **×** removes a row. **Clear all** removes them all.
- Choose **Expression…** as the property to write a filter by hand (see [The file](#the-file)).

The button shows how many filters are set. To close the list, press Escape or click elsewhere.

### Group

**Group** puts notes in groups, by **folder** or by any property. If the property is a list, a note appears under each of its
items. For example, a case with the topics *duty* and *breach* is listed under both. Notes without a value come last, under
*No value*. Click a group's heading to fold it.

### Columns

**Columns** lists the properties you can show, and details of the note such as its folder, tags and dates. Tick the ones you
want.

- **To resize a column**, drag the right edge of its heading, or press **⌥←** or **⌥→** on the heading. To fit its values
  again, double-click the edge.
- **To move a column**, drag its heading onto another.
- The heading's menu has the same choices: *Wider*, *Narrower*, *Fit the width to the values*, *Move left* and *Move right*.

A value that is too long for its column ends in …. The first column stays in view when you scroll sideways.

### Sort

**Sort** puts notes in order by a property. Choose A to Z, or smallest or oldest first, or the reverse. **Then by…** adds
another sort for notes that are equal in the first. The arrows change the order of the sorts, and × removes one.

You can also click a column's heading:

- Click once to sort by it, again to reverse the order, and a third time to stop.
- **Shift**-click to add it to the sorts already there.
- Right-click it (or press the menu key or Shift+F10) to sort, group, filter by one of its values, or hide it.

Notes without a value always come last.

### Layout

**Layout** switches between **Table** and **Kanban** (see below). It also sets:

- **Lines in a cell**: how many lines a long value can take: 1 (the default), 2, 3 or all.
- **Notes shown**: all notes, or only the first 10, 25, 50 or 100. The count then shows both numbers (*10 of 42 notes*).

### Using Filter and Sort from the keyboard

| Keys | |
|---|---|
| **↓** from the button | Go into the list |
| **← →** | Move along a row (in a text field, once the cursor is at its end) |
| **↑ ↓** | Move between rows. **↑** from the first row goes back to the button. **↓** from the last closes the list and goes to the notes |
| **Enter** or **Space** | Open a choice |
| **Tab** | Move on from a number, a date or a value with suggestions, which use the arrow keys themselves |

## Kanban

Choose **Kanban** from **Layout** to show notes as cards on a board. There is a column for each value of the **Group**
property, such as *To do*, *Doing* and *Done*. A new board uses a property named *status* if your notes have one. If not, it
uses the first property shown. Choose another with **Group**.

Every value in the database has a column, even if this view's filters leave it empty. Notes without a value are in the last
column, *No status*.

![The cases on a board, a column for each court](/screenshots/58-database-kanban.png){.shot}

- **To choose what cards show**, use **Fields**.
- **To open a note**, click its name or press **Enter** on its card. It opens in a new tab. Use **⌘**-click or **⌘Enter** to
  open it in the same tab (Super on Linux, Ctrl on Windows).
- **To move a card**, drag it to another column, or right-click it and choose **Move to…**. This changes the property in the
  note. If the property is a list, its other items are kept. Moving a card to *No …* removes the property. **⌘Z** (Ctrl+Z)
  undoes the move.

| Keys | |
|---|---|
| **↑ ↓** | Move between cards in a column. **Home** and **End** go to its ends. **↑** from the top card goes to the toolbar |
| **← →** | Go to the next column with cards |
| **⌥←** / **⌥→** (Alt+← / Alt+→) | Move the card to the next column |

**Filter** works as it does in a table, and **Sort** orders the cards in each column.

The board is saved as `type: kanban` in the file. Obsidian may not show this view as a board.

## Adding a note

Click **New** in the toolbar, enter a name, and press **Enter**. You can choose a template too.

- **Where it goes**: in the folder the filters name (*in Torts*), or beside the database if they don't name one.
- **What it starts with**: the values the filters need, so that it appears in the database. For example, with the filter
  *court is HCA*, it gets `court: HCA`. It also gets an empty property for each column.
- **What happens next**: the note is not opened. You stay in the table, ready to type its first empty value. **Tab** moves to
  the next one.

Some filters can't be met automatically, such as those joined with **or**, or tests such as *is not* or *before*. Fill those in
yourself. If the new note does not match the filters, a message tells you.

## Editing in the table

You can change a note's properties in the table without opening the note.

| Keys | |
|---|---|
| **Arrow keys** | Move between cells. **↑** from the top row goes to the headings, then the toolbar |
| **Tab** | Go into the table, and out again |
| **Home** / **End** | Go to the ends of a row |
| **Enter**, F2 or a click | Edit the cell. You can also start typing to replace its value |
| **Enter** / **Tab** / **Esc** while editing | Save / save and go to the next cell / cancel |
| **Space** | Tick a checkbox |
| **Delete** | Clear the value |
| **⌘Z** (Ctrl+Z) | Undo the last change made in the table |
| **⌘N** (Ctrl+N) | Add a note to this database |

- **Lists** are edited as chips. Type an item and press **Enter** or a comma to add it, or choose one from the suggestions.
  **×** removes an item, and so does **Backspace** in the empty field. Press **Enter** in the empty field to save.
- **Dates** have a date picker. **Numbers** must be numbers.
- **To open a note**, click its name or press **Enter** on it. It opens in a new tab. Use **⌘**-click or **⌘Enter** to open it
  in the same tab (Super on Linux, Ctrl on Windows).
- **To preview a note without leaving the table**, hover over its name (holding **⌘** by default, or simply resting the mouse on it if **Settings › Editor › Hover preview** is set to *When the mouse rests on a link*).
- Values are edited in place inside the cell without shifting surrounding columns or rows.

Only the property you change is rewritten in the note. You can't edit a file's name, folder or dates here.

## Databases in notes

You can show a database inside a note:

![A database written in a note, listing cases still to brief](/screenshots/56-database-in-note.png){.shot}

Type one of these in the note:

- **/database** makes a new database file beside the note and shows it. It starts with the notes in the same folder.
- **/embed a database** shows one of your existing databases.
- **/database written in this note** writes the database in the note itself, without a separate file.

You can also write them by hand. `![[Cases.base]]` shows a database's first view, and `![[Cases.base#To review]]` shows the
view named *To review*. A database written in the note is a `base` block, in the same format as a `.base` file:

````markdown
```base
filters: file.inFolder("Torts") && briefed == false
views:
  - type: table
    name: To brief
    order: [file.name, note.court]
```
````

You can filter, group, sort, preview entries on hover, and edit values in place just as you would in a pane. **Open** shows an embedded database in a pane. To edit the
text of a block or embed, put the cursor in it or click **</>**.

Rather than scrolling vertically inside a tiny box, embedded databases show a configurable number of rows first with a **Show more** bar (including quick row-count choices). Set **Default rows shown** and **Show more adds** in **Settings › Database**. Wide embedded databases scroll smoothly sideways across all columns on both desktop and touch screens (iPhone and iPad).

The arrow keys move between the note's text and the database. **↓** from the line above goes to the toolbar, and **↑** from
the line below goes to the last row.

## The Properties plank

![The Properties plank: court opened to its values, and HCA to its cases](/screenshots/55-jetty-properties.png){.shot}

The Database plugin adds a **Properties** plank to the Jetty. It lists every property your notes use, by kind, and how many
notes use each one.

- **Enter** on a property shows its values.
- **Enter** on a value shows the notes that have it.
- **Enter** on a note opens it (**⌘Enter** to the right).
- **→** on a property offers **New database grouped by** it.

## The file

A database is a small YAML file in your trove. It uses the same format as Obsidian's Bases, so you can open it in either app:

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

You can write filters by hand and combine them under `and`, `or` and `not`. Some examples:

- `court == "HCA"`
- `year >= 1990 && year < 2000`
- `topics.contains("duty")`
- `file.hasTag("case")`
- `review < today() + "1 week"`

If a property's name has spaces or dashes, write it as `note["hearing date"]`.

A filter you write by hand is shown as a **Filter** row if it is one of the tests above. If not, its expression is shown. If a
file has several `views`, they are shown as tabs. If Ragstone cannot read a filter, it names the filter above the table and
shows every note until you fix it.
