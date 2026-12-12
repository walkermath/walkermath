# Question handler

Built and merged in PR #13 (Nov 2026). Scoring after class, which grew out of phase 6, has its own
page: [scoring.md](scoring.md).

## What it replaced
- `isCorrect(q, answer)` in `src/lib/lesson/answers.ts` was the only marking code, and it returned
  just `true / false / null`: no points, no partial credit, no "pending".
- About 55 `q.kind === …` branches were spread over 9 files. Now only the student input widgets
  in `LiveModule.svelte` branch on kind.
- Fixed along the way:
  - "Which modules have questions" was decided two ways. Now there's one answer, `questionsOf`.
  - Key splitting only handled prompts. Now any question in any module has its key fields
    (`answer`, `alts`, `rubric`) moved to the private part.
  - Active Feedback marks were a second scoring system. Now they feed the same `scoreModule`.
  - Independent work short answers couldn't be scored. Now they can opt in.

Answer keys stay on the server, as before: `splitModule` puts them in `private`, `publicModule`
strips them, and marking runs against the delivery's frozen `snapshot_json`.

## Design

### One registry: `src/lib/questions/`
One file per kind in `kinds/` (text, number, math, grid, sort, choice, long). Each has `label`,
`hint`, `keyless`, `teacherGraded`, `newQuestion`, `cleanQuestion`, `cleanAnswer`, `grade`,
`answerText`, `keyText` and `tags`.

```ts
interface Grade {               // the code's name; on screen it's always a "score"
  status: 'right' | 'partial' | 'wrong' | 'blank' | 'unkeyed' | 'pending';
  score: number;
  max: number;
  parts?: (boolean | null)[];   // grid cells, sort cards
  feedback?: string;
  source: 'auto' | 'teacher' | 'llm';
}
```

- `gradeAnswer(q, answer)` is the one place an answer is marked. `isCorrect` and `questionMark`
  are thin views of it.
- `scoreModule` (`score.ts`) turns marks into points. A teacher's stored score wins, then an
  Active Feedback mark, then the key.
- `questionsOf(module)` lists a module's questions: prompts, Active Feedback, and Independent
  short answers set to be scored.
- **A separate screen registry**, `src/components/questions/registry.ts`, maps each kind to its
  Svelte editor, so the server never loads Svelte code. Student inputs are drawn in
  `LiveModule.svelte`, and the editor's preview reuses them.

The code still says `grade` in names like `gradeAnswer` and `Grade`. Everything people read says
"score".

### Question editor panel
- One [+ question] button between cards and at the end. A new question goes where it was clicked.
- A side panel from the right (full screen when narrow): a kind picker, then the kind's editor
  next to the real student view. "Try an answer" runs the real marking code on the teacher's own
  key, in the browser only. A "worth" box sets the points.
- Saving runs `cleanQuestion()`, the same validation the server uses.
- Compact cards show the number, kind, text, key or rubric, tags and points. Tap to edit, drag or
  [up]/[down] to reorder, [copy], and [x] with a confirm.
- Closing with unsaved changes asks first. Switching kind warns before dropping a key.
- Active Feedback offers keyless kinds only (long answer included).

## What each phase added
1. **Registry.** No change in behavior.
2. **Callers moved** to the registry. No change in behavior; a parity test checks every case
   against the old marking code.
3. **Question editor panel.**
4. **Points and partial credit:** a per-question toggle for grids and card sorts. Students and
   the answers table see "◐ partly right (75%)".
5. **New options:** number format (number or percent) and rounding (exact or N places), shown to
   students; pick all that apply; up to 5 other accepted text answers, kept private with the key.
6. **Scoring after class.** See [scoring.md](scoring.md).
7. **AI scoring suggestions:** built and off. See [scoring.md](scoring.md).

## Decisions
1. Grid and sort partial credit is a per-question toggle.
2. Numbers: the teacher picks the format and rounding, and only that form is accepted.
3. An Independent work short answer can opt in to "I'll score it after class". It becomes one
   long-answer question with the id `short`.
4. No question bank for now.
5. No new approval was needed for data capture (Nov 28): teacher marks and comments already
   existed (Active Feedback), and AI scoring had already been discussed. Other teachers see an
   acceptable-use notice before AI suggestions turn on.
6. Scoring after class happens on one screen per lesson.
7. AI suggestions have no queue: they run only when the teacher asks.

## Out of scope
- **Coliseum games** score themselves in the browser. That's fine for practice, not for scores
  that count.
- **Stats apps** don't check answers.
