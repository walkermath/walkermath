# Lesson look-back

Status: built on branch `claude/project-thread-yu3sr8`, no PR yet (2026-12-12). Issue #31.

## Goal
After teaching a lesson several times, look at the board writing from each delivery side by side,
keep the best pages, and show that "best of" to every student. "Notes" here means the teacher's
in-class pages: ink on slides and blackboards added in class. Students' personal notes are separate and
stay in each student's view.

## Decisions (2026-12-12)
- **Merge is "best of":** the teacher ticks which pages to keep from which delivery; all students of
  the lesson see the result under past lessons.
- **Originals stay until confirmed:** saving a best-of changes nothing in the deliveries. Undo
  removes the best-of. After a merge, a separate "confirm merge & cull" step deletes the chosen
  deliveries' board writing (`run_ink`). It can't be undone; scores, answers and notes are untouched.
- **Self-contained copy:** the best-of stores its own page text and ink, so culling is safe.
- **Where:** a "Look back" list on the course view, and "[view past deliveries]" on each lesson's
  delivery list. Both open `/teach/lessons?lookback=LESSON_ID`.

- **Master card (2026-12-27):** culled deliveries are hidden, not deleted: the look-back folds them
  into one "Best of (master)" card listing their periods. Their scores, answers, feedback and notes
  are kept, and scoring, reports and answers still list each period. Students see no change. Deleting
  old deliveries is a possible year-turnover job later, not built.

## Storage
`migrations/0020_look_back.sql`: `lesson_best_of`, `lesson_best_pages`, `lesson_best_ink`.
`migrations/0023_look_back_culled.sql`: `lesson_run_culled` marks the culled deliveries. One
best-of per lesson. Run migration 0020 before deploying the code (the student view tolerates the
tables missing, the teacher screen does not).

## API (teacher only, `functions/api/teach/lessons/[lessonId]/look-back/`)
- `GET` -> `{ lesson, runs, bestOf }`: finished deliveries with pages and ink.
- `PUT { modules: [{ moduleId, pages: [{ pageId, runId }] }] }` -> `{ bestOf }`.
- `DELETE` -> `{ bestOf: null }`.
- `POST cull { runIds, confirm: true }` -> `{ culled }`; refused with no best-of.

Student side: `pastLesson` (`src/lib/server/studentLessons.ts`) swaps in the best-of's pages and ink
for each module it covers; other modules still show the delivery's own.

## Screens
`LookBack.svelte`. Svelte can't be compiled in the cloud workspace, so check it with a local
`npm run build`.

## Not doing
- Merging students' personal notes. Per-class best-of (one per lesson for now).
- Editing board writing; only whole pages are kept or not.
