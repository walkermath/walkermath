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

-- Deliveries culled before this table existed: a delivery that is the source of a kept page whose
-- ink the best-of holds, but that has no board writing of its own left, was culled (the ink was
-- copied from it, so it did have some). Deliveries that never had ink are not guessed at.
INSERT OR IGNORE INTO lesson_run_culled (run_id, culled_at)
SELECT DISTINCT p.source_run_id, CAST(strftime('%s', 'now') AS INTEGER) * 1000
  FROM lesson_best_pages p
 WHERE p.source_run_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM lesson_runs r WHERE r.id = p.source_run_id)
   AND EXISTS (SELECT 1 FROM lesson_best_ink i WHERE i.lesson_id = p.lesson_id AND i.page_id = p.page_id)
   AND NOT EXISTS (SELECT 1 FROM run_ink k WHERE k.run_id = p.source_run_id);
