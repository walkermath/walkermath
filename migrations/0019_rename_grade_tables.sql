-- migrations/0019_rename_grade_tables.sql
-- For databases where the first version of migration 0016 already ran: it made the tables
-- grades and grade_releases, now called question_scores and score_releases (lesson scores aren't a
-- school record, so nothing is called a grade). The old tables were never used, so they're dropped
-- (any rows in them go too) and the new ones made as 0016 makes them. Safe to run twice, and
-- harmless where 0016 was first run in its new form.
DROP TABLE IF EXISTS grade_releases;
DROP TABLE IF EXISTS grades;
CREATE TABLE IF NOT EXISTS question_scores (
  run_id      TEXT NOT NULL REFERENCES lesson_runs(id) ON DELETE CASCADE,
  module_id   TEXT NOT NULL,                   -- the module's id in the run's snapshot
  alias_id    TEXT NOT NULL REFERENCES student_aliases(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  score       REAL NOT NULL,                   -- points given
  max         REAL NOT NULL,                   -- the question's points when graded
  comment     TEXT NOT NULL DEFAULT '',        -- plain text, at most 400 characters; shown to the student after release
  source      TEXT NOT NULL DEFAULT 'teacher' CHECK (source IN ('teacher', 'llm')),
  answer      TEXT NOT NULL DEFAULT '',        -- the answer as it was when graded
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (run_id, module_id, alias_id, question_id)
);
CREATE INDEX IF NOT EXISTS idx_question_scores_alias ON question_scores (alias_id);

-- "Release scores": one row per delivery and module. Scores given after release show right away.
CREATE TABLE IF NOT EXISTS score_releases (
  run_id      TEXT NOT NULL REFERENCES lesson_runs(id) ON DELETE CASCADE,
  module_id   TEXT NOT NULL,
  released_at INTEGER NOT NULL,
  PRIMARY KEY (run_id, module_id)
);
