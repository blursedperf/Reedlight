# PDFs and lecture recordings

Judgments, readings and lecture recordings live in your trove beside your notes, and open in Reedlight itself. A link
to one opens it in the pane beside your note (as a new tab there, or a new pane if the note is on its own), so your
note keeps its width and you can read or listen on one side and write on the other. Each PDF and recording opens
where you left it: a PDF at its page and zoom, a recording at its time and speed.

## PDFs

A PDF opens in a tab: pages appear as you scroll, with text you can select and copy, zoom, *Fit the width*, and a page
box that takes the **printed** page number (`iv`, `112`) as well as the PDF's own.

- **Link to a page**: `[[Smith v Jones.pdf#page=12]]` opens the PDF beside your note at that page.
- **Show it in a note**: `![[Smith v Jones.pdf]]` shows the PDF's pages in a box in your note, while you write as
  well as in Reading view; `![[Smith v Jones.pdf#page=12]]` starts at page 12, and `|400` sets the box's width. Scroll
  and select text in it there; click a page, or the PDF's name above it, to open the PDF beside the note at that page
  (⌘-click for a new tab). Drag the box's bottom corner to make it taller.
- **Quote with the page**: select text in the PDF and click **Quote into note**, which appears just above it (or
  press **⌥Q**, or right-click → *Quote in note*). Without a mouse, press **Enter** on the pages to choose their first
  word, then **⇧** and the arrows to choose more (**⌥⇧** by words, **⇧↓** by lines). It goes into
  your note as a quotation with a link back to its page, named by the printed page:

  ```markdown
  > The duty of care is owed … ([[Smith v Jones.pdf#page=12|p 112]])
  ```

**Find in PDF** (the magnifier in its toolbar) searches its text, and the contrast button darkens its pages for
reading at night.

PDFs never run scripts or forms and their links are not followed, so a PDF cannot reach the internet either.
Password-protected PDFs are not supported yet.

## Lecture recordings

Embed a recording with `![[Week 3.mp4]]` (or drop the file into a note) and it plays under the line, in the editor
and in reading view, and keeps playing while you type. Its controls are on one row: play, back and forward 5
seconds, the time bar, the speed (click it to choose), captions, and a clock button that puts a timestamp in your
note. Video and audio (MP4, M4A, MP3, WAV and more) work; a `.vtt`
file with the same name beside a video is shown as its captions.

**Timestamps**: press **⌥T** while it plays to insert a link to that moment, such as `[[Week 3.mp4#t=12:34|12:34]]`.
Clicking it later jumps the recording there. The clock button does the same, even from the recording's own tab: the
timestamp goes into the note you were last writing in.

These keys work while you type, on the recording you last played:

| Keys | |
|---|---|
| **⌥K** | Play or pause |
| **⌥J** / **⌥L** | Back / forward 5 seconds |
| **⌥,** / **⌥.** | Slower / faster (0.5× to 3×) |
| **⌥T** | Insert a timestamp link |

(**⌥** is Option on a Mac and Alt on Windows and Linux.)
