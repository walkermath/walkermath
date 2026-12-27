# Scoring after class

Built and merged in PR #13 (Nov 2026), with the rest of the question handler. Renamed from
"grading" in PR #14: these scores are not a school record, so nothing on the site is called a
grade.

## Goal
Scoring is a stage in a delivery's life: **scheduled → live → ended → to score → done.** One set
of stored data drives the scoring list, the reports, and what students see on past lessons.

walkerMath is not a gradebook: no weights, categories or running totals across lessons. The
district gradebook stays the record, and reports are how scores get there.

## Approvals
No new approval was needed (Brett, Nov 28): teacher marks and comments already existed (Active
Feedback), and AI scoring of written work had already been discussed. Only an answer's text goes
to the AI, with no student information. Other teachers who turn AI scoring on get a notice to
follow their school's acceptable use policy, and nothing is sent until they confirm.

## Decisions (Nov 28)
- **Overrides of automatic marks:** students answer in ways the key didn't predict and deserve
  full or partial credit.
- **Release** applies only to scores a person (or the AI) gives. Automatic ✓/✗ still shows as soon
  as a module closes.
- **Release is per delivery and module**, with "release for every period shown" on the scoring
  screen.
- **Periods:** one item per lesson in the scoring list. The scoring screen shows every period,
  with a filter.

## Storage
| Table | One row per | Holds |
|---|---|---|
| `submissions` | student × module × delivery | the answers as typed |
| `lesson_runs.snapshot_json` | delivery | the lesson as taught: keys, rubrics and points frozen when the delivery opens |
| `feedback` | student × question × delivery | Active Feedback: live marks and messages, shown to students right away |
| `question_scores` (0016) | student × question × delivery | points given, the question's worth then, a comment, who gave it (`teacher`, or `llm` for an AI suggestion), the answer as scored |
| `score_releases` (0016) | delivery × module | when it was released |
| `question_unscored` (0021) | delivery × module × long answer | when the teacher released it as "unscored" |
| `ai_acknowledgments` (0017) | teacher | when they confirmed the AI acceptable-use notice |

Migration 0019 drops the tables an early 0016 made under the old names (`grades`,
`grade_releases`) and creates the new ones.

- **Automatic scores are never stored.** They follow from the frozen key and the answer. A
  teacher's `question_scores` row overrides them, and a row always wins.
- **A separate table from `feedback`.** Feedback reaches students right away through the live
  lesson; scores stay hidden until release.
- **AI suggestions** (`source = 'llm'`) don't count: students, reports and the scoring list ignore
  them until the teacher accepts or changes one, which saves a teacher score.
- Every row is deleted with its delivery.

## Working out points
`scoreModule(questions, answers, scores, feedbackMarks)` in `src/lib/questions/score.ts` is the
one place points are worked out: a stored score first, then an Active Feedback mark (right = full,
partly right = half, not right yet = 0), then the key, partial credit included. A long answer with
no score is "pending": it counts toward the total possible and earns 0 so far. Reports, the
student's past lesson, the scoring list and the scoring screen all use it.

**Points:** any question can be worth 0.5 to 100 in halves (default 1), set in the question
editor and frozen with the delivery.

## Unscored (issue #30)
Some long answers need no score. The teacher releases them as **unscored**:
- **Three levels** on the scoring screen, for the periods shown: one question ("release as
  unscored"), one module's long answers, or every long answer in the lesson. Marking a larger
  level just adds a row per long answer, so there's one rule at read time. Only long answers can
  be unscored: the others score themselves. Future deliveries aren't covered.
- **Off the to-do list:** `waitingIn` skips unscored questions, and a module with nothing else
  waiting stops showing "to release".
- **Out of the total possible:** `scoreModule` gives an unscored question 0 earned and 0 worth,
  never "pending". A teacher score on it still wins (and then counts again), so nothing given is
  lost. Reports leave it out of their Points columns the same way.
- **Students** see "unscored" at once, with no release step. "[undo]" puts the question back.
- Migration 0021 must be run before the deploy; reports ignore the table if it's missing.

## Long answer
- A question kind the teacher scores, with an optional rubric kept private like a key. Students
  get a large text box (up to 2,000 characters). Allowed in Active Feedback too, where it's
  marked live.
- **Independent work** set to "a short answer" can opt in with "I'll score it after class"
  (points and a rubric). It becomes one long-answer question with the id `short`. Off by default.

## The scoring list
- **Classes › Scoring** (`/teach/scoring`): each lesson with "N to score" and "N to release", and
  a [score] button. Ended deliveries on the calendar show [score] too.
- A delivery is waiting when it has ended and has a long answer with no teacher score (an AI
  suggestion still counts as waiting), or a scored module that isn't released.
- Worked out from the data each time, with no stored flag. Id lists use `json_each`, so there's no
  limit on how many deliveries it reads.

## The scoring screen
`/teach/score?lesson=ID`
- A period filter across the top.
- **Long answers:** each answer with points ([full], [0] or any value) and a comment. "Unscored
  only" works through what's left. The rubric shows above.
- **Automatically marked questions:** answers grouped by what was written, wrong answers first,
  with the automatic mark and how many students wrote each. "Give full credit" or any number of
  points overrides the whole group; open the count to override one student; "back to automatic"
  undoes it.
- **Release** per period, or for every period shown. "Take back" undoes a release.
- **AI suggestions** (when turned on): ask per long-answer question, then [accept] each, change
  it, or [accept all as they are].

## What students see
- On a past lesson, each scored module shows "N / M points" and how many answers aren't scored
  yet.
- Each question shows its points, or "not scored yet" for a long answer before release.
- After release: the teacher's points and comment, and an override changes the ✓/✗ they see.
  Never an AI suggestion that hasn't been accepted.

## Reports
A **Points** column wherever points aren't simply 1 per right answer, or scores were given
(overrides, long answers). Comments and unaccepted AI suggestions never go into reports.

## AI scoring suggestions: built, off
- **Off three ways**, all checked on the server before any answer is read: the Worker secret
  `LLM_SCORING` must be `on`; an `LLM_API_KEY` (Gemini) must be set (`LLM_MODEL` is optional,
  default `gemini-3.5-flash`); and the teacher must confirm the acceptable-use notice.
- **What's sent:** the question's text, rubric and points, and the answer's text, with emails and
  phone numbers blanked out. Never the alias, class or teacher. The prompt tells the model to
  ignore instructions written inside an answer.
- **No queue:** suggestions run only when the teacher asks, 25 answers per request, four at a
  time. A reply that isn't a usable score is left for the teacher ("needs review").
- Code: `src/lib/server/aiScorer.ts`. Setup and turning it off: `docs/lessons-setup.md`.

## Open
- Phone numbers written with dots (817.555.0142) aren't blanked, so decimals in math answers are
  left alone. Revisit if it matters.
