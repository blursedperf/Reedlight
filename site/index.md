---
layout: home
title: Reedlight
titleTemplate: A quiet, offline place for your notes

hero:
  name: Reedlight
  text: A quiet place to keep your notes
  tagline: Plain Markdown in a folder of your own, your trove. Press ⌘J and the Jetty reaches out to everything; press Esc and you are back in the still water of your note. Nothing goes online, nothing gets in the way, and nothing is ever locked in. Free for macOS, Windows and Linux. An early version, in alpha.
  image:
    src: /logo.png
    alt: The Reedlight icon, two green reeds
  actions:
    - theme: brand
      text: Download
      link: /download
    - theme: alt
      text: Why Reedlight
      link: /why
    - theme: alt
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: Upgrading from 1.x? Read this first
      link: /upgrading

features:
  - icon: 🌾
    title: Still water
    details: One accent colour, one way of showing where you are, commands that say what they do in a word or two. The screen is for your writing; everything else comes when called and goes when you are done.
  - icon: 🪷
    title: Your trove, your files
    details: A trove is a folder of ordinary Markdown files. Open them in any editor, sync them however you like, and keep them long after any app. Have one trove for everything or one for each subject.
  - icon: ⌨️
    title: The Jetty
    details: "⌘J (Super+J on Linux, Ctrl+P on Windows) and the Jetty comes down over your note, as wide as a line of it: find a note, run a command, open a plank. Your hands never leave the keys."
  - icon: ☑️
    title: Tasks and a daily planner
    details: Tasks written anywhere in your notes, gathered in one plank by when they are due. A plain note for each day, with its schedule, laid out as a day, a week or a month.
  - icon: 🔒
    title: Kept safe, kept offline
    details: Reedlight cannot reach the internet; the app itself refuses every request, whatever a plugin tries. No account, no tracking, no cloud. Lock the notes that matter with a passphrase only you know.
---

<script setup>
import { withBase } from 'vitepress';
const shot = (name) => withBase(`/screenshots/${name}.png`);
</script>

<div class="showcase">

<div class="reedlight-intro">

People once hid what they valued among the reeds of marshes and bogs: still, quiet water where things were kept safe
for a very long time. Reedlight is built on the same idea. Your notes stay in your own folder, in plain text that will outlast the app. The app
stays still and out of your way while you write. When you need something, one key brings it to you.
[The ideas behind Reedlight →](/why)

</div>

::: warning Using iCloud Drive for your trove?
If you save your trove in **iCloud Drive**, set the trove folder to **Keep Downloaded** on **every device**
(Finder on macOS: right-click → **Keep Downloaded**; Files on iPhone/iPad: long-press → **Keep Downloaded**). That
stops iCloud offloading notes or settings to the cloud, so your whole trove stays fast, searchable and ready
offline. See [iCloud Drive setup](/guide/troves#your-notes-on-your-mac-and-iphone-icloud-drive).
:::

<div class="showcase-row">
<div class="showcase-text">

## The Jetty: everything, one key away

The Jetty comes down over your note, half the window tall and as wide as a line of writing, then goes again with
**Esc**. Type to search every note, heading and command at once, or start with `>` for commands, `/` for headings
and `~` to search inside outlines. **Enter** opens a result, **⌘Enter** opens it beside your note, **Shift+Enter**
links to it. Pin it above your note, dock it at either side, or stretch it to the full window: it is yours to place.

</div>
<img :src="shot('23-jetty-search')" alt="The Jetty over a note, searching across notes, authorities and commands">
</div>

<div class="showcase-row">
<div class="showcase-text">

## Every task, from every note

Write a task as a checkbox anywhere: in lecture notes, a reading, a draft. The **Tasks** plank gathers them from
the whole trove, overdue first, then today and the days ahead. Type `@fri` or `@tom` on a task line for a due date,
tick a task with **Space** in the plank, or reschedule it without opening its note. The tasks stay in your notes, as
plain Markdown. [Tasks →](/guide/tasks)

</div>
<img :src="shot('44-jetty-tasks')" alt="The Tasks plank in the Jetty: tasks from across the trove, by when they are due">
</div>

<div class="showcase-row">
<div class="showcase-text">

## Plan the day, the week, the month

The **Daily Planner** keeps a plain note for each day, with its schedule and its tasks. The Jetty's **Daily** plank
shows today at a glance; **Open daily planner** lays out the day on a timeline, the week side by side, or the month.
Unfinished tasks carry over to today in one step. [Daily planner →](/guide/daily-planner)

</div>
<img :src="shot('61-daily-planner-week')" alt="The daily planner's week: each day's time blocks and tasks side by side">
</div>

<div class="showcase-row">
<div class="showcase-text">

## Troves, not databases

A trove is just a folder. Reedlight reads the Markdown files in it, and that is all it needs: no import, no export, no
hidden store. The **Trove** plank shows its files and folders, keeps encrypted notes locked until you unlock them,
and sorts out versions that arrive from your other devices. **⇧⌘O** opens another trove, on a computer in a window of
its own.

</div>
<img :src="shot('32-jetty-trove')" alt="The Trove plank in the Jetty: the trove's files and folders, and locking">
</div>

<div class="showcase-row">
<div class="showcase-text">

## Quiet, and yours

Twenty-three colour palettes in light and dark, from plain white and dark grey to Reedlight Day and Reedlight Night, plus your own accent, fonts, three
densities and two icon sets. Tile notes into panes from the keyboard, save layouts, and build your own Jetty planks
from commands, file trees and note lists. However you set it, it stays calm.

</div>
<img :src="shot('02-palette-tokyo-night')" alt="Reedlight in the Tokyo Night palette">
</div>

<div class="showcase-row">
<div class="showcase-text">

## Study from your own notes

Turn on **Pomodoro Flashcards** and write `Question :: Answer`, clozes or `Q:`/`A:` blocks anywhere in your notes.
Review them with spaced repetition beside a focus timer, and see what is due from the **Flashcards** plank.

</div>
<img :src="shot('48-study-view')" alt="The study view: a focus timer above a flashcard">
</div>

<div class="showcase-row">
<div class="showcase-text">

## Search outlines as outlines

With **Whole-Tree Search**, type `~` and a few words: each match comes with the heading above it, its parent points
and everything nested under it. The whole branch, not a line out of context.

</div>
<img :src="shot('46-jetty-whole-tree')" alt="Whole-tree search showing a match with its parent headings and nested points">
</div>

<div class="showcase-row">
<div class="showcase-text">

## Legal citations, when you want them

For law students and lawyers, opt-in plugins add **AGLC4** and **Bluebook** citation checking, next-element
suggestions, an **Authorities** plank, and Word or PDF export with real footnotes and a bibliography. Leave them off
and you will never see them.

</div>
<img :src="shot('26-jetty-authorities')" alt="The optional Authorities plank listing cited cases and statutes">
</div>

<div class="showcase-cta">

## Free for macOS, Windows and Linux

<DownloadButtons />

Reedlight is free and open source. If it helps you, you can [support it](/support).

</div>

</div>
