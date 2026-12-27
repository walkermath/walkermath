# Lesson flow, simpler UI and tooltips

The simpler UI was built in PR #11, and the lesson flow and lesson tooltips in PR #12 (Nov 2026).
Tooltips for notes pages and for apps and games are not built yet.

## Simpler UI

### Help text: the [?] toggle
- A [?] button in the top left shows short help text explaining what controls do.
- **Off by default.** The aim is for features to be clear enough that it isn't needed.
- Its on/off state is remembered per browser.
- Explanatory lines (class `help-text`) are hidden behind [?]. Always visible: status messages,
  empty states, errors, warnings, privacy notes, and the card-sort tap/drag hint.
- One [?] for the whole site. Coliseum games and the stats apps are not affected (embeds have no
  [?] button, and the apps have their own tutorial mode).

### Vocabulary: dotted underlines
- Terms with an explanation get a dotted underline. Tap, click or press Enter to open a small
  popover. It works on touch, unlike hover.
- Only the first use of a term on a screen is underlined. The style is distinct from links.
- Independent of [?], since the underline is how students find that explanations exist.
- Answer choices, card-sort cards and grid cells stay plain, so a tap still selects. The projector
  shows plain words.
- The site glossary lives in the database (table `glossary_terms`, started with 35 algebra and
  statistics terms) and is edited by admins at Admin → [glossary]. It's on in every lesson, under
  the lesson's own terms. See [glossary-db.md](glossary-db.md).

### Screen space
Live lesson screens (student live, past lesson, teacher control panel) use a layout up to 1600px
wide with slimmer margins.

## Tooltips

**Goal:** while writing a question, instructions or a slide, a teacher highlights a word like
"leading coefficient", picks [+ tooltip], types a definition, and students see a dotted underline
with a tap-to-open popover.

### One display, several sources
1. **The word carries its own definition.** A marked term becomes a span with the definition
   attached, and the popover shows whatever the span carries.
2. **Definitions are layered, most specific first:** lesson terms, then page terms (a notes page,
   app or game), then the site glossary.
3. **Each place has its own way to write them:** lessons use highlight → [+ tooltip]; notes would
   get a `terms:` list in the page header; apps and Coliseum games would get a
   `<Term def="...">word</Term>` component.
4. **Embeds load the popover script too,** without the [?] button.

### In lessons (built)
- Select a word or short phrase in a question, an activity's instructions or a slide. A
  [+ tooltip] button appears under the text box (touch selection works), and a small form asks
  for the definition.
- **One definition per term per lesson.** Every module picks it up. Selecting a word that already
  has one offers to replace it.
- A **Tooltips** list under Resources shows every term, with an "also" field for plurals and
  other forms, to edit, delete, or add without selecting.
- A lesson's definition overrides the site glossary for that lesson. A longer lesson phrase wins
  over a shorter site word inside it.
- **Storage:** `lessons.terms_json` (migration 0015). Terms travel through the live room, the
  past-lesson view, the library copy, imports and the Markdown export.
- Terms reach slides and questions through a small Svelte context
  (`src/lib/lesson/termsContext.ts`).

### Cautions
- **Timed games:** tooltips only on instruction and start screens, not in the play area.
- **Stats apps:** tooltips explain vocabulary. Step-by-step guidance stays in tutorial mode.

### Not built
1. Notes: the `terms:` plugin.
2. `<Term>` for apps and games, when those are next worked on.
3. A term that differs between two modules of the same lesson. Current answer: not needed.

## Lesson flow

### Early join
- Students can join before the scheduled start. The window is a **per-class setting, 3 minutes by
  default.**
- If the lesson starts with Bellwork, students can start it early. **Timing doesn't change:** the
  bellwork clock still starts at the bell, and early answers carry over.
- If the lesson starts with something else, students get a waiting screen with the checklist.
- Students see a countdown ("starts in 3:41").

### Auto-start
- Lessons start on their own at the scheduled time. The per-delivery time override handles odd
  bell schedules.
- The teacher has [hold], which stops auto-start (for an assembly or a late start), and
  [start now].
- No scheduler: the room opens when a student's class page or the teacher looks in during the
  early window, and the room's alarm starts the lesson at the start time. The lesson is copied
  when the room opens, so edits in the last minutes don't apply.

### Readiness checklist
- **Part of the lesson** (lesson builder › Resources, up to 5 items), so it travels through the
  library and exports. Stored in `lessons.checklist_json` (migration 0014).
- **Before the bell:** the checklist is front and center, and the first module stays locked until
  it's checked off.
- **After the bell:** it moves to the side and pulses ("do the checklist") until done. It no
  longer blocks work.
- The control panel shows "here" and "ready" counts, with a ✓ beside each ready student.
- The lock is a nudge the server doesn't enforce, so a glitchy checkbox can't keep a student out
  of their bellwork.
- **No new data capture:** checklist completion stays in the live room and is never saved.

### Student module list
- On the side of the screen, collapsible, collapsed by default under 1024px.
- Students see the titles of upcoming modules.

### In the code
- A **"waiting"** room state before "live" (`src/lib/lesson/room.ts`), with `start` and `hold`
  commands.
- Auto-start uses the room's alarm (`src/worker/LessonRoom.ts`).
- Early bellwork answers are accepted while waiting (`checkSubmission` in `answers.ts`).
- Migrations: 0013 (class `early_join_min`), 0014 (checklist), 0015 (tooltips).
