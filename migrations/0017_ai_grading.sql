-- migrations/0017_ai_grading.sql
-- AI grading suggestions (off unless the Worker's LLM_GRADING setting is "on" and an API key is
-- set). Before a teacher's first suggestion, they confirm they've checked their school's
-- acceptable use policy; nothing is sent until they have. One row per teacher who confirmed.
-- Run once: the table is created only if missing, so running it twice is harmless.
CREATE TABLE IF NOT EXISTS ai_acknowledgments (
  teacher_id      TEXT PRIMARY KEY REFERENCES teachers(id) ON DELETE CASCADE,
  acknowledged_at INTEGER NOT NULL
);
