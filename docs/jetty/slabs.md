# Your own Jetty slabs

The Jetty's slabs (Stashes, Outline, Authorities, Cite, Trove, Layout, and any a plugin adds) can be hidden and
put in another order, and you can add slabs of your own, built from **elements**:

| Element | Shows |
|---|---|
| Commands | A row for each command you choose (Ragstone's or a plugin's), with its key; Enter runs it |
| File tree | A folder and everything in it (or the whole trove), as in Trove › Files: N and F make a note or folder |
| Note list | Notes in a folder, with a tag, recent, pinned, or matching words (as the Jetty's search finds them) |
| Built-in section | What another slab shows: Stashes, the open note's Outline, Authorities, Layout … |

Each element has a heading (its own, or one made from what it shows). A slab can hold any number of them.

## In the Jetty

- **Arrange the Jetty's slabs** (a command; also in Trove): every slab, with its tab number or *Hidden*. Enter on
  one: show or hide it, move it earlier or later, and for your own slabs change what it shows, rename or delete
  it. *New slab…* makes one; *Show every slab in its usual order* undoes the arranging (your slabs stay).
- **New Jetty slab…**: asks for a name, then shows what it holds, with *Add commands…*, *Add a file tree…*, *Add
  a note list…* and *Add a built-in section…*.
- **Customise this slab…** at the end of each of your slabs opens the same list. Enter on an element to change
  it, give it a heading, move it up or down, or remove it.

Everything is chosen from lists, so it all works from the keyboard; typing filters a list. With the mouse, drag
instead: a Jetty tab onto another tab, a slab onto another in *Arrange the Jetty's slabs*, or an element onto
another in a slab's list of what it shows, and it takes that place.

## Starting layouts

Creating a trove (on the welcome screen, or *Create a new trove…*) asks which slabs it starts with:

- **Legal**: the slabs as Ragstone comes (Authorities, Outline, Stashes, Cite, Trove, Layout).
- **Generic**: three slabs, *Files and Folders* (the whole trove as a tree), Trove and Layout. The others are
  hidden, not gone: *Arrange the Jetty's slabs* shows them again. This is written to `.ragstone/slabs.json` in the
  new trove (a folder that already has one keeps it).
- **Your templates**: *Save this trove's slabs as a template…* (a command, and a row near the end of *Arrange
  the Jetty's slabs*) keeps this trove's `.ragstone/slabs.json` under a name, in the app's settings
  (`troveTemplates`), so every trove can use it. Creating a trove offers each template after Legal and
  Generic; choosing one writes its slabs into the new folder (again, not over a slabs file already there) and makes
  the folders its file trees and folder note lists show, so they are not empty. Only folders inside the trove are
  made, never hidden ones. *Remove a trove template…* deletes one; troves made from it are not changed.

A hidden slab keeps working where something opens it directly (the header's stash › topic opens Stashes even when
Stashes is hidden).

## The file

Slabs are kept in `.ragstone/slabs.json` in the trove, which can also be edited by hand (Ragstone reads it when the
trove opens; anything it does not understand is left out):

```json
{
	"slabs": [
		{ "id": "my-week", "title": "My week", "icon": "calendar", "elements": [
			{ "type": "commands", "commands": ["app:new-note", "media:insert-timestamp"] },
			{ "type": "notes", "rule": { "kind": "tag", "tag": "torts" }, "limit": 5 },
			{ "type": "files", "folder": "Torts/Negligence", "title": "Negligence files" },
			{ "type": "section", "slab": "core:outline" }
		] }
	],
	"order": ["core:stashes", "custom:my-week"],
	"hidden": ["core:cite"]
}
```

- `rule.kind` is `folder` (with `folder`), `tag` (with `tag`), `recent`, `pinned` or `search` (with `query`);
  `limit` is how many notes (20 if not given).
- `order` lists slab ids to put first, in that order; the others follow in their usual order. A custom slab's id is
  `custom:` and its own `id`. The built-in ones are `core:authorities`, `core:outline`, `core:stashes`, `core:cite`,
  `core:trove` and `core:layout`.
- To find a command's id, choose the command in the Jetty (*Add commands…*): the id is then in the file.
