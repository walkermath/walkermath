-- migrations/0020_look_back.sql
-- Look back at a lesson's deliveries: the teacher picks the best blackboards and ink from several
-- deliveries of one lesson ("best of"). Students then see the best-of under past lessons in place
-- of each delivery's own boards. Lesson content, not student data. The best-of holds its own copy
-- of the pages and ink, so the original deliveries' board writing can be culled afterwards.
-- One best-of per lesson. Safe to run twice.
--   local:      npx wrangler d1 execute walkermath-leaderboards --local  --file migrations/0020_look_back.sql
--   production: npx wrangler d1 execute walkermath-leaderboards --remote --file migrations/0020_look_back.sql

CREATE TABLE IF NOT EXISTS lesson_best_of (
  lesson_id  TEXT PRIMARY KEY REFERENCES lessons(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- The kept pages, in order, per module of the lesson. markdown is '' for a blank blackboard.
CREATE TABLE IF NOT EXISTS lesson_best_pages (
  lesson_id     TEXT NOT NULL REFERENCES lesson_best_of(lesson_id) ON DELETE CASCADE,
  module_id     TEXT NOT NULL,
  position      INTEGER NOT NULL,
  page_id       TEXT NOT NULL,                 -- a slide's id, or a blackboard added in class (b-...)
  markdown      TEXT NOT NULL DEFAULT '',
  added         INTEGER NOT NULL DEFAULT 0,    -- 1 = a blackboard added in class
  source_run_id TEXT,                          -- the delivery it was picked from (for the teacher's reference)
  PRIMARY KEY (lesson_id, module_id, position)
);

-- The kept ink, split into parts like run_ink.
CREATE TABLE IF NOT EXISTS lesson_best_ink (
  lesson_id    TEXT NOT NULL REFERENCES lesson_best_of(lesson_id) ON DELETE CASCADE,
  page_id      TEXT NOT NULL,
  part         INTEGER NOT NULL DEFAULT 0,
  strokes_json TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  PRIMARY KEY (lesson_id, page_id, part)
);
