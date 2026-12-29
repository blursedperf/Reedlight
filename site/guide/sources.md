# PDFs and lecture recordings

You can keep PDFs and recordings in your trove and open them in Ragstone. A link to one opens it in a pane beside your note, so
you can read or listen while you write. Each one opens where you left it.

## PDFs

A PDF opens in a tab. You can select and copy its text, zoom, and choose *Fit the width*. To go to a page, type its number in
the page box. You can use the **printed** page number (`iv`, `112`) or the PDF's own.

| Write | To |
|---|---|
| `[[Smith v Jones.pdf#page=12]]` | Link to a page |
| `![[Smith v Jones.pdf]]` | Show the PDF in your note |
| `![[Smith v Jones.pdf#page=12]]` | Show it in your note, starting at page 12 |
| `![[Smith v Jones.pdf\|400]]` | Show it 400 pixels wide |

When a PDF is shown in a note, you can scroll it and select its text. Click a page, or the PDF's name, to open it beside the note
(⌘-click for a new tab). Drag the bottom corner to make the box taller.

### Quoting a PDF

Select text in the PDF, then click **Quote into note** or press **⌥Q**. The quotation is added to your note with a link to its
page:

```markdown
> The duty of care is owed … ([[Smith v Jones.pdf#page=12|p 112]])
```

To select text without a mouse, press **Enter** on the pages to choose the first word. Then hold **⇧** and use the arrows to
select more (**⌥⇧** for whole words, **⇧↓** for lines).

### Searching and reading

**Find in PDF**, the magnifier in the toolbar, searches its text. The contrast button darkens the pages.

Ragstone does not run scripts or forms in PDFs, and does not follow their links. It cannot open password-protected PDFs yet.

## Lecture recordings

To add a recording, drop the file into a note or write `![[Week 3.mp4]]`. A player appears under the line, and keeps playing
while you type. It has buttons for play, back and forward 5 seconds, speed, captions, and adding a timestamp.

You can use video and audio files, including MP4, M4A, MP3 and WAV. To add captions, put a `.vtt` file with the same name beside
the video.

**Timestamps** link to a moment in a recording, such as `[[Week 3.mp4#t=12:34|12:34]]`. Press **⌥T** while it plays, or click
the clock button. Click the timestamp later to go to that moment. If you click the clock button in the recording's own tab, the
timestamp goes into the note you were last writing in.

These keys control the recording you played last, even while you type:

| Keys | |
|---|---|
| **⌥K** | Play or pause |
| **⌥J** / **⌥L** | Back / forward 5 seconds |
| **⌥,** / **⌥.** | Slower / faster (0.5× to 3×) |
| **⌥T** | Insert a timestamp |

(**⌥** is Option on a Mac and Alt on Windows and Linux.)
