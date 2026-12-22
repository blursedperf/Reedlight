# Splitting the five largest files, one move at a time

**Done (2026-12-22): every step below is on `next`, released in 2.8.1.** What is left is the list under *After the moves*:
behaviour changes, each its own commit.

Every step moves code into a new file or renames it, and nothing else: no merged copies, no fixes, no changed
names that plugins, smoke checks or CSS can see. Each step is one commit and passes `npm run typecheck`,
`npm test`, `npm run smoke` and a short pass in `npm start`. Jetty steps also run `npm run test:xcode -w @reedlight/ios`.
Steps go from least risky to most risky.

## Rules for every step
- Each file stays the entry point under its name, with the same class, public methods and exports.
- A method that moves becomes a function or small class that takes a context. The class keeps a one-line delegate wherever something outside calls it.
- Move a body word for word, swapping `this.` for `ctx.`. Keep the order of listener registration, `data-*-key` values, class names and drawing order.
- Import the entry class only as a type (`import type`), so no new runtime import cycles appear.
- Commit message: "Move X from Y to Z (no change in behaviour)", so `git blame -C -C` can follow the lines.

## Step 0: tests first (not moves)
- The 12 smoke checks proposed earlier: workspace 3, Jetty 2, database 2, AGLC4 3, planner 2. One commit per area. Leave out the planner's Week day header case until its fix.

## Low risk: plain functions and modals, no state
1. AGLC4: `ChoiceModal`, `DeletedModal` and `IssueModal` go to `modals.ts`.
2. AGLC4: `cmOf` and `replaceText` go to `notes.ts`.
3. Planner: `layoutBlocks` and `formatDuration` go to `timeline.ts`; `itemKey` goes to `task-row.ts`.
4. Database: `sizeCell` goes to `columns.ts`, `ChoiceModal` to `menus.ts`, and `linkText` to `table.ts` (cells, list chips and group labels use it, not the menus).
5. Workspace: `layoutFiles` goes to `workspace-layout.ts`. `workspace.ts` re-exports it, because `layout-files.test.ts` imports it from `./workspace`.

## Lower-middle risk: drawing code with no state of its own
6. Planner: add `planner-context.ts` (the `PlannerContext` interface), and have the view implement it: the members it lists stop being private (the parts write `selectedDate`, `calYear`, `calMonth` and `focusNext`), and nothing else changes.
7. Planner: `renderNotesCard` goes to `notes-card.ts`.
8. Planner: `renderMonthView` goes to `month-view.ts`, then `renderWeekView` goes to `week-view.ts` (two commits).
9. Planner: `renderSidebarCalendarCard` and `calendarKeys` go to `mini-calendar.ts`.
10. Planner: `renderTaskRow`, `taskBox`, `movable`, `draggable` and the key moves go to `task-row.ts`; then `renderTasksCard` goes to `tasks-card.ts`.
11. AGLC4: `pickWordFile`, `importWord` and `writeImport` go to `import/word.ts`; `togglePreview` and `openPreview` go to `layout/preview-pane.ts`.
12. AGLC4: the export methods go to `export/export-file.ts`; `exportOptions`, `forPages` and `exportPath` stay as delegates on the plugin.
13. AGLC4: `backup` and the restore and history methods go to `history/actions.ts`. `plugin.history` stays as a field.
14. AGLC4: the prompt-set methods and `customSets` go to the `PromptLibrary` class in `prompts/library.ts`.

## Middle risk: shared API code and editors that hold state
15. Workspace: `serialize`, `getLayout`, `saveLayout` and `loadLayout` go to `workspace-layout.ts`. Every public method stays on `Workspace`.
16. Workspace: opening, links and leaves beside go to `workspace-open.ts`, plus `showTabBarMenu`.
17. Workspace: pane commands, `tidyEmpty` and `layoutTree` go to `workspace-panes.ts`. The three split copies all move, still separate.
18. Database: add `body-context.ts` (the `BodyContext` interface). Types only.
19. Database: the sort editor goes to `sort-editor.ts`, the board to `board.ts`, and the menus to `menus.ts` (three commits).
20. Database: the filter methods and `filterRows` go to the `FilterEditor` class in `filter-editor.ts`.
21. Database: editing goes to the `CellEditor` class in `cell-editor.ts`. Its two `close()`s stay two.
22. Database: `table` and `cell` go to `table.ts`; the column resize and move go to `columns.ts`.
23. Database: `toolbar` and `toolbarKeys` go to `toolbar.ts`, and `popover` to `popover.ts`. The two booleans stay two.
24. Planner: the Schedule card goes to `schedule.ts` whole (its form, its hours and the now line, with the compact block rows), so the listener order on a block cannot change. The form and the hours share their inputs inside one function, so splitting them is not a move: see *After the moves*.

## High risk: focus and timing
25. Workspace: tab drag, its overlay and marker, and `dropTab` go to the `TabDrag` class in `workspace-drag.ts`. Its capture-phase listeners stay as they are.
26. Database: the save fields and the check in `reload` go to the `SaveGuard` class in `save-guard.ts`, unchanged.
27. AGLC4: the status bar goes to `status-bar.ts`, and `onLeafChange` to `editor/tidy-on-leave.ts`.
28. AGLC4: `addCommands` goes to `commands.ts`.
29. AGLC4: the footnote pane fields and methods go to the `FootnotePane` class in `editor/footnote-pane.ts`.
30. Jetty: building the DOM in the constructor goes to `build.ts`; the focus record goes to `focus-memory.ts`.
31. Jetty: sizing and scroll fades go to `sizing.ts`, and `renderTabs` to `tabs.ts`.
32. Jetty: docking, the side strip and the dock menu go to `docking.ts`. The two document listeners move as they are, leak and all.
33. Jetty: search results, actions and prefixes go to `results.ts`. The six list fields move unchanged.
34. Jetty: `onKey` and its zones go to `keys.ts`, as one function. It isn't split per zone.

## After the moves (behaviour changes, each its own commit, not part of this plan's steps)
- **Done.** In the workspace, the three split copies become one `insertBeside`, and the repeated pane lookups and layout-change calls become one each.
- **Done.** Found by the step 0 checks: a pane left alone keeps the weight it had beside others (0.25, say), so a pane made beside it next starts at 1 and takes four-fifths of the room; and a tab dropped along the window's top, when the main area is already a column, leaves a column inside the column. The checks record both as they are; change them with the fix.
- **Done.** In the database, the two booleans become `OpenPopover`, the three property lists become one, and the two editing `close()`s become one. The filter's hard-coded file properties are a separate commit.
- In the Jetty, `results-model.ts` gets unit tests first and then replaces the six fields; `onKey` gets one handler per zone; the leaked listeners are fixed.
- In the planner, `goTo` keeps the month in sync, with the Week day header check; the four task-row shapes become one.
- In the planner, `drawScheduleCard` (about 350 lines) splits into the form and the hours, the hours filling the form's inputs through a small object rather than shared variables; then the hours join `layoutBlocks` in `timeline.ts`. Check the listener order on a block before and after.
- In AGLC4, the editor lookups go through `workspace.editorForFile`, and the free-path and write copies become one each. Decide first whether Bluebook and obsidian-aglc4 follow the same split.
