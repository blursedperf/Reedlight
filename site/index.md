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
<h2>One key away, then out of the way</h2>
<div class="two">
<p>Press <kbd>⌘J</kbd> (<kbd>Ctrl+P</kbd> on Windows, <kbd>Super+J</kbd> on Linux) and <b>the Jetty</b> comes down over your note. Find a note, a heading or a command, or open a plank: your files, tasks, outline or citations.</p>
<p>Press <kbd>Esc</kbd> and you are back where you were writing. Pin the Jetty above your note, dock it at either side, or stretch it to the whole window. <a :href="withBase('/guide/jetty')">More about the Jetty</a></p>
</div>
<div class="pair flip">
<div><img class="shot" :src="shot('61-daily-planner-week')" alt="The daily planner's week: each day's time blocks and tasks side by side"></div>
<div><h2>A planner made of notes</h2>
<p>Each day is a note, with its schedule, tasks and jottings. The planner draws it as a day, a week or a month, and you can drag blocks about.</p>
<p>Tasks written anywhere in your notes turn up on the day they are due. <a :href="withBase('/guide/daily-planner')">Daily planner</a></p></div>
</div>
<div class="pair">
<div><h2>Every task, from every note</h2>
<p>Write a task as a check box in lecture notes, a reading or a draft. The Tasks plank gathers them all, overdue first, then today and the days ahead.</p>
<p>Tick one off or change its date without opening its note. It stays in the note, as plain Markdown. <a :href="withBase('/guide/tasks')">Tasks</a></p></div>
<div><img class="shot" :src="shot('44-jetty-tasks')" alt="The Tasks plank in the Jetty: tasks from across the trove, by when they are due"></div>
</div>
<div class="pair flip">
<div><img class="shot" :src="shot('26-jetty-authorities')" alt="The Authorities plank, listing the cases and statutes a note cites"></div>
<div><h2>Legal citations, checked as you write</h2>
<p>Turn on AGLC4 or Bluebook, and footnotes are checked against the guide. Export to Word or PDF with real footnotes and a bibliography.</p>
<p>Leave them off and you will never see them. <a :href="withBase('/guide/aglc4')">AGLC4</a> and <a :href="withBase('/guide/bluebook')">Bluebook</a></p></div>
</div>
</div></div>
<div class="band stone"><div class="in">
<h2>What else is in it</h2>
<div class="three">
<div><h3>Markdown, drawn as you type</h3><p>Marks such as ** show only beside the cursor. Tables, check boxes and properties are drawn in place.</p></div>
<div><h3>Locked notes</h3><p>Lock a note or a folder with a passphrase only you know, and it is encrypted on disk.</p></div>
<div><h3>Links that keep up</h3><p>Type <code>[[</code> to link to a note. Rename or move it in Ragstone, and the links to it are updated.</p></div>
<div><h3>PDFs, audio and video</h3><p>Open them beside a note or inside it. Quote a PDF with its page, or stamp a note with the time in a lecture.</p></div>
<div><h3>Boards and tables of notes</h3><p>A database shows your notes by their properties. Drag a card to another column and the note itself is changed.</p></div>
<div><h3>Flashcards</h3><p>Write <code>Question :: Answer</code> in any note, then review with spaced repetition beside a focus timer.</p></div>
<div><h3>Panes and tabs</h3><p>Split the window as you like, or lay pages side by side as loose leaves.</p></div>
<div><h3>Themes</h3><p>Twenty-five palettes, light and dark, with your own accent and fonts.</p></div>
<div><h3>Outlines searched whole</h3><p>Each match comes with the heading above it and everything nested under it.</p></div>
</div>
</div></div>
<div class="band"><div class="in">
<h2>Offline, and built to stay that way</h2>
<div class="two">
<p>Ragstone refuses every network request itself, whatever a plugin tries, and it cannot be built if code that could reach the network slips in. There is no account, no analytics and no crash reporting.</p>
<p>Because it never goes online, it can’t tell you about new versions: look at the download page now and then. <a :href="withBase('/privacy')">Privacy</a></p>
</div>
<h3>Keeping your notes in iCloud Drive?</h3>
<p>Set the folder to <b>Keep Downloaded</b> on every device, so that your notes stay searchable offline. <a :href="withBase('/guide/troves#your-notes-on-your-mac-and-iphone-icloud-drive')">How to set up iCloud Drive</a></p>
</div></div>
<div class="band stone"><div class="in">
<h2>Download Ragstone</h2>
<DownloadButtons />
<p>Ragstone is free and open source. If it helps you, you can <a :href="withBase('/support')">support it</a>. Keep a backup of your notes: this is an early version.</p>
</div></div>
</div>
