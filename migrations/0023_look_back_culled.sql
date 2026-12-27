-- migrations/0023_look_back_culled.sql
-- Which deliveries have been culled in the look-back (their board writing deleted after a confirmed
-- merge). The look-back groups them into one "Best of (master)" card instead of listing them. The
-- deliveries themselves, with their scores, answers and notes, are kept. Safe to run twice.
--   local:      npx wrangler d1 execute walkermath-leaderboards --local  --file migrations/0023_look_back_culled.sql
--   production: npx wrangler d1 execute walkermath-leaderboards --remote --file migrations/0023_look_back_culled.sql

CREATE TABLE IF NOT EXISTS lesson_run_culled (
  run_id    TEXT PRIMARY KEY REFERENCES lesson_runs(id) ON DELETE CASCADE,
  culled_at INTEGER NOT NULL
);
