---
layout: page
sidebar: false
title: Ragstone
titleTemplate: Notes that stay on your computer
---

<script setup>
import { withBase } from 'vitepress';
const shot = (name) => withBase(`/screenshots/${name}.png`);
</script>

<div class="rs-home">
<div class="band wall"><div class="in">
<h1>Notes that stay on your computer</h1>
<p>Ragstone is a Markdown editor for writing, planning and study. It cannot reach the internet, and your notes are ordinary files in a folder you choose. Free for Windows, macOS and Linux.</p>
<div class="go"><a class="button" :href="withBase('/download')">Download the alpha</a><a :href="withBase('/guide/getting-started')">Get started</a><a :href="withBase('/why')">Why Ragstone</a></div>
<p class="small">An early version. <a :href="withBase('/upgrading')">Coming from Reedlight? Read this first.</a></p>
<div class="hero"><img class="shot for-light" :src="shot('01-main-light')" alt="Ragstone with notes in panes, in light mode"><img class="shot for-dark" :src="shot('01-main-dark')" alt="Ragstone with notes in panes, in dark mode"></div>
</div></div>
<div class="band after"><div class="in">
<h2>One key opens everything</h2>
<div class="two">
<p>Press <kbd>⌘J</kbd> (<kbd>Ctrl+P</kbd> on Windows, <kbd>Super+J</kbd> on Linux) to open <b>the Jetty</b>, a panel at the top of the window. Search for a note, a heading or a command, or open one of its sections, called planks: your files, tasks, outline or citations.</p>
<p>Press <kbd>Esc</kbd> to close it and go back to where you were writing. You can also keep it open above your note or at either side. <a :href="withBase('/guide/jetty')">More about the Jetty</a></p>
</div>
<div class="pair flip">
<div><img class="shot" :src="shot('61-daily-planner-week')" alt="The daily planner's week: each day's time blocks and tasks side by side"></div>
<div><h2>Daily planner</h2>
<p>Each day has a note with its schedule, tasks and anything else you write. The planner shows a day, a week or a month, and you can drag tasks and time blocks to move them.</p>
<p>Tasks from your other notes appear on the day they are due. <a :href="withBase('/guide/daily-planner')">Daily planner</a></p></div>
</div>
<div class="pair">
<div><h2>All your tasks in one list</h2>
<p>Write a task as a check box in any note. The Tasks plank lists them all, overdue first, then today and later.</p>
<p>You can tick a task off or change its date from the list. The change is saved in the note it came from. <a :href="withBase('/guide/tasks')">Tasks</a></p></div>
<div><img class="shot" :src="shot('44-jetty-tasks')" alt="The Tasks plank in the Jetty: tasks from across the trove, by when they are due"></div>
</div>
<div class="pair flip">
<div><img class="shot" :src="shot('26-jetty-authorities')" alt="The Authorities plank, listing the cases and statutes a note cites"></div>
<div><h2>Legal citations</h2>
<p>Turn on AGLC4 or Bluebook, and Ragstone checks your footnotes against that guide as you write. Export to Word or PDF with footnotes and a bibliography.</p>
<p>Both are off until you turn them on. <a :href="withBase('/guide/aglc4')">AGLC4</a> and <a :href="withBase('/guide/bluebook')">Bluebook</a></p></div>
</div>
</div></div>
<div class="band stone"><div class="in">
<h2>Other features</h2>
<div class="three">
<div><h3>Formatting as you type</h3><p>Headings, tables and check boxes appear formatted. Marks such as ** show only next to the cursor.</p></div>
<div><h3>Encrypted notes</h3><p>Encrypt a note with its attachments, or a whole folder. Only Ragstone can open them, with your passphrase.</p></div>
<div><h3>Links between notes</h3><p>Type <code>[[</code> to link to a note. If you rename or move that note in Ragstone, the links to it are updated.</p></div>
<div><h3>PDFs, audio and video</h3><p>Open them beside a note or inside it. Quote a PDF with its page number, or link to a moment in a recording.</p></div>
<div><h3>Tables and boards</h3><p>A database lists your notes by their properties, as a table or a board. Editing it changes the notes.</p></div>
<div><h3>Flashcards</h3><p>Write <code>Question :: Answer</code> in any note, then review with spaced repetition. A focus timer is included.</p></div>
<div><h3>Panes and tabs</h3><p>Split the window to see several notes at once, or lay your tabs side by side.</p></div>
<div><h3>Themes</h3><p>Twenty-five colour palettes, light and dark. Choose your own accent colour and fonts.</p></div>
<div><h3>Outline search</h3><p>Each result shows the heading above it and the points under it.</p></div>
</div>
</div></div>
<div class="band"><div class="in">
<h2>It works offline</h2>
<div class="two">
<p>Ragstone blocks every network request, including any made by a plugin. Each version is checked for code that could use the network before it is released. There is no account, no analytics and no crash reporting.</p>
<p>Because it never goes online, it can’t tell you about new versions. Check the download page from time to time. <a :href="withBase('/privacy')">Privacy</a></p>
</div>
<h3>Keeping your notes in iCloud Drive?</h3>
<p>Set the folder to <b>Keep Downloaded</b> on every device, so that your notes can be opened and searched offline. <a :href="withBase('/guide/troves#your-notes-on-your-mac-and-iphone-icloud-drive')">How to set up iCloud Drive</a></p>
</div></div>
<div class="band stone"><div class="in">
<h2>Download Ragstone</h2>
<DownloadButtons />
<p>Ragstone is free and open source. You can <a :href="withBase('/support')">support its development</a>. This is an early version, so keep a backup of your notes.</p>
</div></div>
</div>
