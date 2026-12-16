# Your own Jetty planks

The Jetty's planks (Stashes, Outline, Authorities, Cite, Homebase, Layout, and any a plugin adds) can be hidden and
put in another order, and you can add planks of your own, built from **elements**:

| Element | Shows |
|---|---|
| Commands | A row for each command you choose (Fen's or a plugin's), with its key; Enter runs it |
| File tree | A folder and everything in it (or the whole homebase), as in Homebase › Files: N and F make a note or folder |
| Note list | Notes in a folder, with a tag, recent, pinned, or matching words (as the Jetty's search finds them) |
| Built-in section | What another plank shows: Stashes, the open note's Outline, Authorities, Layout … |

Each element has a heading (its own, or one made from what it shows). A plank can hold any number of them.

## In the Jetty

- **Arrange the Jetty's planks** (a command; also in Homebase): every plank, with its tab number or *Hidden*. Enter on
  one: show or hide it, move it earlier or later, and for your own planks change what it shows, rename or delete
  it. *New plank…* makes one; *Show every plank in its usual order* undoes the arranging (your planks stay).
- **New Jetty plank…**: asks for a name, then shows what it holds, with *Add commands…*, *Add a file tree…*, *Add
  a note list…* and *Add a built-in section…*.
- **Customise this plank…** at the end of each of your planks opens the same list. Enter on an element to change
  it, give it a heading, move it up or down, or remove it.

Everything is chosen from lists, so it all works from the keyboard; typing filters a list. With the mouse, drag
instead: a Jetty tab onto another tab, a plank onto another in *Arrange the Jetty's planks*, or an element onto
another in a plank's list of what it shows, and it takes that place.

## Starting layouts

Creating a homebase (on the welcome screen, or *Create a new homebase…*) asks which planks it starts with:

- **Legal**: the planks as Fen comes (Authorities, Outline, Stashes, Cite, Homebase, Layout).
- **Generic**: three planks, *Files and Folders* (the whole homebase as a tree), Homebase and Layout. The others are
  hidden, not gone: *Arrange the Jetty's planks* shows them again. This is written to `.fen/planks.json` in the
  new homebase (a folder that already has one keeps it).
- **Your templates**: *Save this homebase's planks as a template…* (a command, and a row near the end of *Arrange
  the Jetty's planks*) keeps this homebase's `.fen/planks.json` under a name, in the app's settings
  (`homebaseTemplates`), so every homebase can use it. Creating a homebase offers each template after Legal and
  Generic; choosing one writes its planks into the new folder (again, not over a planks file already there) and makes
  the folders its file trees and folder note lists show, so they are not empty. Only folders inside the homebase are
  made, never hidden ones. *Remove a homebase template…* deletes one; homebases made from it are not changed.

A hidden plank keeps working where something opens it directly (the header's stash › topic opens Stashes even when
Stashes is hidden).

## The file

Planks are kept in `.fen/planks.json` in the homebase, which can also be edited by hand (Fen reads it when the
homebase opens; anything it does not understand is left out):

```json
{
	"planks": [
		{ "id": "my-week", "title": "My week", "icon": "calendar", "elements": [
			{ "type": "commands", "commands": ["app:new-note", "media:insert-timestamp"] },
			{ "type": "notes", "rule": { "kind": "tag", "tag": "torts" }, "limit": 5 },
			{ "type": "files", "folder": "Torts/Negligence", "title": "Negligence files" },
			{ "type": "section", "plank": "core:outline" }
		] }
	],
	"order": ["core:stashes", "custom:my-week"],
	"hidden": ["core:cite"]
}
```

- `rule.kind` is `folder` (with `folder`), `tag` (with `tag`), `recent`, `pinned` or `search` (with `query`);
  `limit` is how many notes (20 if not given).
- `order` lists plank ids to put first, in that order; the others follow in their usual order. A custom plank's id is
  `custom:` and its own `id`. The built-in ones are `core:authorities`, `core:outline`, `core:stashes`, `core:cite`,
  `core:homebase` and `core:layout`.
- To find a command's id, choose the command in the Jetty (*Add commands…*): the id is then in the file.
