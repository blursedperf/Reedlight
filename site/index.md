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
<p>Ragstone is a keyboard-first Markdown editor for writing, planning and study. It cannot reach the internet, and your notes are ordinary files in a folder you choose. Free for macOS, Windows and Linux, with an iPhone app on TestFlight.</p>
<div class="go"><a class="button" :href="withBase('/download')">Download Ragstone</a><a :href="withBase('/guide/getting-started')">Get started</a><a :href="withBase('/why')">Why Ragstone</a></div>
<p class="small">Offline, open source, no account. <a :href="withBase('/upgrading')">Coming from Reedlight? Read this first.</a></p>
<div class="hero"><img class="shot for-light" :src="shot('01-main-light')" alt="Ragstone with notes in panes, in Focus Light"><img class="shot for-dark" :src="shot('01-main-dark')" alt="Ragstone with notes in panes, in Focus Dark"></div>
</div></div>

<div class="band after"><div class="in">
<h2>One key opens everything</h2>
<div class="two">
<p>Press <kbd>⌘J</kbd> (<kbd>Ctrl+P</kbd> on Windows, <kbd>Super+J</kbd> on Linux) to open <b>the Jetty</b>, a panel at the top of the window. Search notes, headings, commands and settings, or jump straight to a plank with <kbd>⌘2</kbd>–<kbd>⌘9</kbd>. Press <kbd>⌘1</kbd> from any plank to return to the first plank with the cursor in search.</p>
<p>Press <kbd>Esc</kbd> to close it and return to where you were writing. You can pin it open above your notes, dock it as a collapsible sidebar, or change settings inline with <code>,</code>. <a :href="withBase('/guide/jetty')">More about the Jetty</a></p>
</div>

<div class="pair">
<div><h2>Two styles, twenty-three palettes</h2>
<p>Choose <b>Focus</b> for joined tabs, crisp outlines and a solid accent highlight, or <b>Air</b> for clean floating pills, light borders and a soft wash. Every palette works in either style, with at least 10:1 text contrast.</p>
<p>Pick from 23 light and dark palettes, including crisp <b>Azure</b> and dynamic <b>Accent Tint</b> — which shades chrome, surfaces and headings from your own accent colour — plus an optional retro block caret. <a :href="withBase('/guide/appearance')">Appearance</a></p></div>
<div><img class="shot for-light" :src="shot('68-air-light-jetty')" alt="Ragstone in the Air style with the Jetty open in light mode"><img class="shot for-dark" :src="shot('68-air-dark-jetty')" alt="Ragstone in the Air style with the Jetty open in dark mode"></div>
</div>

<div class="pair flip">
<div><img class="shot" :src="shot('61-daily-planner-week')" alt="The daily planner's week: each day's time blocks and tasks side by side"></div>
<div><h2>Daily planner</h2>
<p>Each day has its own plain Markdown note with a schedule, tasks and notes. The planner shows a day, a week or a month at a time, and you can drag tasks and time blocks onto the hours or across days.</p>
<p>The Daily plank puts the full month calendar above your tasks, and tasks from across your trove appear on the day they are due. <a :href="withBase('/guide/daily-planner')">Daily planner</a></p></div>
</div>

<div class="pair">
<div><h2>All your tasks in one place</h2>
<p>Every check box in any note is a task. The Tasks plank lists them overdue first, then today and later, while the <b>Tasks tab</b> (Tasker) lets you switch between a grouped list and a drag-and-drop kanban board.</p>
<p>Tick a task off, cycle its state with <kbd>Space</kbd>, or change its due date without opening its note — every change writes straight back to the line it came from. <a :href="withBase('/guide/tasks')">Tasks</a></p></div>
<div><img class="shot" :src="shot('44-jetty-tasks')" alt="The Tasks plank in the Jetty: tasks from across the trove, by when they are due"></div>
</div>

<div class="pair flip">
<div><img class="shot" :src="shot('56-database-in-note')" alt="An embedded database inside a note, showing filtered rows with inline editing"></div>
<div><h2>Databases inside your notes</h2>
<p>Turn any folder or set of notes into a live table or kanban board by their properties. Filter, group, sort and edit values in place — or embed a database straight inside a note with configurable <b>Show more</b> rows.</p>
<p>Hover any entry name to preview and edit the note right where you are. Databases are saved as plain YAML <code>.base</code> files. <a :href="withBase('/guide/database')">Databases</a></p></div>
</div>

<div class="pair">
<div><h2>Legal citations: AGLC4 and Bluebook</h2>
<p>Create a <b>Legal (AGLC4)</b> or <b>Legal (Bluebook)</b> trove and start straight away with an example contract law assignment open beside its live Word (<code>.docx</code>) page preview.</p>
<p>Ragstone checks footnotes against the guide as you write, builds citations in the Cite plank, tracks authorities, and exports to Word, HTML or PDF with footnotes and a bibliography or Table of Authorities. <a :href="withBase('/guide/aglc4')">AGLC4</a> · <a :href="withBase('/guide/bluebook')">Bluebook</a></p></div>
<div><img class="shot" :src="shot('26-jetty-authorities')" alt="The Authorities plank, listing the cases and statutes a note cites"></div>
</div>
</div></div>

<div class="band stone"><div class="in">
<div class="pair flip">
<div class="phones">
<img class="shot phone" :src="shot('ios/01-phone-note')" alt="Ragstone on iPhone: editing a note with properties and the Jetty bar at the bottom">
<img class="shot phone" :src="shot('ios/12-phone-air-jetty')" alt="Ragstone on iPhone: full-screen Air Jetty showing the Trove plank">
</div>
<div><h2>Made for iPhone too</h2>
<p>The same Markdown engine and plugins run natively on iPhone (and iPad) via TestFlight, syncing your troves through iCloud Drive with nothing touching a third-party server.</p>
<p>Built for touch from the ground up: a full-screen Jetty that stays steady when the keyboard rises, touch-friendly table handles, pinch-to-zoom PDFs, and smooth native sideways scrolling across wide embedded databases. <a :href="withBase('/download#iphone-and-ipad')">TestFlight details</a></p></div>
</div>
</div></div>

<div class="band"><div class="in">
<h2>Everything else</h2>
<div class="three">
<div><h3>Formatting as you type</h3><p>Headings, callouts, tables and check boxes render cleanly as you write, with edge-activated table handles and uniform <code>&lt;/&gt;</code> edit buttons on every embed.</p></div>
<div><h3>Hover previews</h3><p>Preview and edit linked notes — from links in prose or entry names in databases — without leaving your place.</p></div>
<div><h3>Encrypted notes &amp; attachments</h3><p>Encrypt a note with its attachments, or a whole folder, with AES-256-GCM. Only Ragstone can open them, with your passphrase.</p></div>
<div><h3>PDFs, audio and video</h3><p>Read PDFs beside or inside a note with page quotes, and play recordings with clickable timestamps as you type.</p></div>
<div><h3>Flashcards &amp; focus timer</h3><p>Write <code>Question :: Answer</code> or cloze cards in any note (or let case briefs make their own) and review with SM-2 spaced repetition.</p></div>
<div><h3>Panes, vertical &amp; looseleaf tabs</h3><p>Split the window into tiling panes, put tabs down the side, or lay notes out side by side as looseleaf pages.</p></div>
<div><h3>Keyboard everywhere</h3><p>One accent focus ring shows where the next key acts — across panes, tables, properties, databases, the Jetty and Settings tabs.</p></div>
<div><h3>Outline search</h3><p>Type <code>~</code> in the Jetty to search structured outlines, keeping each match's parent heading and nested points together.</p></div>
<div><h3>Try the example trove</h3><p>Open a built-in term of study notes showcasing every feature, alongside the complete offline user guide.</p></div>
</div>
</div></div>

<div class="band stone"><div class="in">
<h2>It works offline</h2>
<div class="two">
<p>Ragstone blocks every network request, including any made by a plugin, theme or note. Every release runs an automated offline audit before it ships. There is no account, no cloud, no AI telemetry, no analytics and no crash reporting.</p>
<p>Because it never goes online, it cannot check for updates itself. Check the download page from time to time. <a :href="withBase('/privacy')">Privacy policy</a></p>
</div>
<h3>Keeping your notes in iCloud Drive?</h3>
<p>Set your trove folder to <b>Keep Downloaded</b> on every device so your notes are always ready to open and search offline. <a :href="withBase('/guide/troves#your-notes-on-your-mac-and-iphone-icloud-drive')">How to set up iCloud Drive</a></p>
</div></div>

<div class="band"><div class="in">
<h2>Download Ragstone</h2>
<DownloadButtons />
<p>Ragstone is free and open source. You can <a :href="withBase('/support')">support its development</a>. Keep a backup of your notes.</p>
</div></div>
</div>
