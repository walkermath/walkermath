# Teacher site structure

Built and merged in PR #14 (Dec 2026). It turned the teacher side into a light course manager,
from Brett's sketches: a Calendar page, a Classes hub, and a Curriculum hub that zooms from
courses to units to lessons.

walkerMath is not a gradebook: no weights, categories or running totals. Reports feed the
district gradebook.

## Navigation
| Tab | Holds |
|---|---|
| **Calendar** (`/teach`) | today's lessons, the calendar, the to-do list |
| **Classes** | [classes] `/teach/classes` · [reports] `/teach/reports` · [scoring] `/teach/scoring` (scoring screen `/teach/score?lesson=`) |
| **Curriculum** | [library] `/teach/lessons` (shared library `/teach/library`) · [courses] `/teach/courses` (lesson builder `/teach/lesson?id=`) |
| **Admin** | the teacher list `/teach/teachers` (site admin only; other teachers never see the tab) |

Tab names are set in `TeachApp.svelte` (`TABS`).

## Calendar
- **Today strip:** today's deliveries in bell order, with delivery buttons.
- **Calendar:** school weeks (Mon–Fri), this week and the next three, with [earlier weeks] and
  [later weeks]. A class filter is remembered in the browser. Each day lists its deliveries
  (period, lesson, status: live / taught / to score, an "extra" tag for floating lessons, and
  delivery buttons) and a [+].
  - **[+]** opens a dialog: pick the class, then the lesson. The class's next lessons from its
    course come first: the next chain lesson that class has no delivery of, the two after it, and
    that unit's floating lessons. Any library lesson can be found by name. Times default to the
    class's bell.
  - **A record as well as a plan:** deliveries stay on their day after they happen.
- **To-do list:** the teacher's own items (optionally for a day, optionally linked to a lesson),
  ticked off and kept 14 days. Plus automatic items worked out in the browser: lessons to score,
  school days next week with nothing scheduled, and a lesson longer than its period.

## Classes hub
- **Classes:** the class manager, each class's **course** (one per class), and its live, next and
  last delivery with delivery buttons.
- **Reports:** spreadsheets of answers and scores.
- **Scoring:** the scoring list. See [scoring.md](scoring.md).

## Curriculum hub

### Library
- Every lesson the teacher owns, with search and filters: course or unit (or "not in any
  course"), class (its course's lessons), and archived. Each lesson shows the units it's in.
  [browse shared library], [import .md], [+ new lesson].
- **Lessons live here.** Units point to them.

### Courses (zoom in level by level)
Each level has its own address and a breadcrumb.
1. **Courses** (`/teach/courses`): create, reorder, hide inactive (remembered in the browser).
2. **Course** (`?course=ID`): title, active, "students can see it", the classes following it,
   units in order, [+ unit], course documents, [delete course] (lessons stay).
3. **Unit** (`?unit=ID`): title, "students can see this unit", previous/next unit, **the chain**
   (library lessons in order), **floating lessons** (dashed, below the chain; drag between the
   two, or [make extra] / [into chain]), [+ lesson], which classes have had each lesson
   (✓ taught, ● live, ○ scheduled), unit documents, [delete unit] (lessons stay).
4. **Lesson:** the lesson builder.

### Rules
- **A unit points to library lessons.** A lesson can be in more than one unit or course. Editing it
  changes it everywhere; past deliveries are frozen copies.
- **One course per class.**
- **Next-lesson suggestions are per class.** "Given" means the class has any delivery of the
  lesson.

## Documents
On a course or a unit: a title, Markdown (rendered like notes, with a preview), a **students can
see this** switch (hidden by default), [copy into a new document], delete. Links work; file
uploads aren't built.

## What students see
- Their class's course, only if it's visible: visible course documents, and visible units with
  their visible documents.
- Past lessons grouped by unit (newest unit first), then "other lessons".

## Starting a lesson
`DeliveryButtons.svelte` is used on the today strip, the calendar and class cards:

| Delivery is… | Buttons |
|---|---|
| later than today | [open lesson] · [start early] |
| today, not started | [start] · [presenter] |
| within 15 minutes of its start | [open control panel: N min] |
| live | [LIVE: control panel] · [presenter] |
| ended | [answers] · [score] (when something waits to be scored) |
| a past day, never started | "not taught" |

The control panel stays the one place a lesson is run. Auto-start at the bell is unchanged.

## Data (migration 0018)
`courses`, `units`, `unit_lessons` (chain and floating), `course_documents` (course or unit),
`class_courses` (one course per class), `teacher_todos`.

## Ideas, not built
- **Calendar:** drag to reschedule; "push this class's lessons back a day"; non-lesson days
  (holiday, test day, early release).
- **Unit pacing:** planned days against actual.
- **Year-end rollover:** keep courses, units, lessons and documents; clear deliveries and answers.
  A good time to squash the migrations into one baseline file, too.
- **Sharing** whole units or courses.
- **Teacher [look back]** on a taught delivery: the past-lesson view students get (pages and
  ink), without any one student's answers.
- **A confirm on [archive]** for a class (it closes the class to students right away).
- **A glossary in the database**, edited from Admin, so a new site-wide term needs no deploy.
- **Tab names:** Calendar / Classes / Curriculum / Admin are the build's defaults. "Curriculum" could
  become "Lessons", "Admin" could become "Teachers".
