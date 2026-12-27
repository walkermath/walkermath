-- migrations/0021_question_unscored.sql
-- "Release unscored" (issue #30): a teacher can say a long answer needs no score. The question
-- leaves the scoring to-do list and its points leave the total possible; students see it as
-- "unscored". One row per delivery, module and question; marking a whole module or lesson just
-- adds a row for each of its long answers. A teacher's score on the question still wins.
-- Deleted with the delivery. Run once, before the code that uses it is deployed; the table is
-- created only if missing, so running it twice is harmless.
CREATE TABLE IF NOT EXISTS question_unscored (
  run_id      TEXT NOT NULL REFERENCES lesson_runs(id) ON DELETE CASCADE,
  module_id   TEXT NOT NULL,                   -- the module's id in the run's snapshot
  question_id TEXT NOT NULL,
  marked_at   INTEGER NOT NULL,
  PRIMARY KEY (run_id, module_id, question_id)
);
