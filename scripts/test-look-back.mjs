// Look back: best-of from several deliveries, and culling (src/lib/server/lookBack.ts). Run: npm run test:look-back
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { lookBack, saveBestOf, removeBestOf, cullRuns, getBestOf } = await import('../src/lib/server/lookBack.ts');

function makeD1() {
  const sql = new DatabaseSync(':memory:');
  sql.exec('PRAGMA foreign_keys = OFF;');
  for (const f of readdirSync('migrations').filter((f) => f.endsWith('.sql')).sort()) sql.exec(readFileSync(`migrations/${f}`, 'utf8'));
  const stmt = (text, args = []) => ({
    bind: (...a) => stmt(text, a),
    async first() { return sql.prepare(text).all(...args)[0] ?? null; },
    async all() { return { results: sql.prepare(text).all(...args) }; },
    async run() { sql.prepare(text).run(...args); return {}; },
    _exec() { return sql.prepare(text).run(...args); }
  });
  return { sql, prepare: (t) => stmt(t), async batch(list) { for (const s of list) s._exec(); } };
}

const lesson = { title: 'L', modules: [{ id: 'm1', type: 'notes', title: 'Notes', planned_sec: 60, config: { slides: [{ id: 's1', kind: 'markdown', markdown: 'one' }, { id: 's2', kind: 'markdown', markdown: 'two' }] } }] };

function seed(db) {
  db.sql.exec(`INSERT INTO classes (id, teacher_id, name, period, passcode, created_at) VALUES ('c1','t1','Alg','1','x',0)`);
  for (const [id, board] of [['r1', 'b-board001'], ['r2', 'b-board002']]) {
    db.sql.prepare(`INSERT INTO lesson_runs (id, lesson_id, class_id, run_date, start_time, end_time, time_zone, scheduled_start, scheduled_end, status, snapshot_json, timing_json, created_at)
      VALUES (?, 'L1', 'c1', '2026-12-01', '09:00', '10:00', 'UTC', 1, 2, 'ended', ?, ?, 0)`).run(id, JSON.stringify(lesson), JSON.stringify({ pageOrder: [['s1', 's2', board]] }));
    db.sql.prepare(`INSERT INTO run_ink (run_id, page_id, part, strokes_json, created_at) VALUES (?, 's1', 0, ?, 0)`).run(id, JSON.stringify([{ id: id + 'a', c: 0, w: 1, p: [1, 2] }]));
    db.sql.prepare(`INSERT INTO run_ink (run_id, page_id, part, strokes_json, created_at) VALUES (?, ?, 0, ?, 0)`).run(id, board, JSON.stringify([{ id: id + 'b', c: 0, w: 1, p: [3, 4] }]));
  }
}

test('best of: picks from several deliveries, copies their ink', async () => {
  const db = makeD1();
  seed(db);
  const v = await lookBack(db, 'L1');
  assert.equal(v.runs.length, 2);
  assert.equal(v.runs[0].modules[0].pages.length, 3);
  assert.equal(v.bestOf, null);

  const picks = [{ moduleId: 'm1', pages: [{ pageId: 's1', runId: 'r1' }, { pageId: 'b-board002', runId: 'r2' }] }];
  assert.equal(await saveBestOf(db, 'L1', picks), null);
  const best = await getBestOf(db, 'L1');
  assert.deepEqual(best.pages.map((p) => p.pageId), ['s1', 'b-board002']);
  assert.equal(best.pages[0].markdown, 'one');
  assert.equal(best.pages[1].added, true);
  assert.equal(best.ink.s1[0].id, 'r1a');
  assert.equal(best.ink['b-board002'][0].id, 'r2b');

  // saving again replaces it
  assert.equal(await saveBestOf(db, 'L1', [{ moduleId: 'm1', pages: [{ pageId: 's2', runId: 'r1' }] }]), null);
  assert.deepEqual((await getBestOf(db, 'L1')).pages.map((p) => p.pageId), ['s2']);
  assert.deepEqual((await getBestOf(db, 'L1')).ink, {});
});

test('bad picks are refused', async () => {
  const db = makeD1();
  seed(db);
  const ok = { pageId: 's1', runId: 'r1' };
  assert.ok(await saveBestOf(db, 'L1', []));
  assert.ok(await saveBestOf(db, 'L1', [{ moduleId: 'm1', pages: [] }]));
  assert.ok(await saveBestOf(db, 'L1', [{ moduleId: 'm1', pages: [{ pageId: 'b-board002', runId: 'r1' }] }]), 'a page not in that delivery');
  assert.ok(await saveBestOf(db, 'L1', [{ moduleId: 'nope', pages: [ok] }]));
  assert.ok(await saveBestOf(db, 'L1', [{ moduleId: 'm1', pages: [ok, ok] }]), 'twice');
  assert.ok(await saveBestOf(db, 'OTHER', [{ moduleId: 'm1', pages: [ok] }]), "another lesson's deliveries");
  assert.equal(await getBestOf(db, 'L1'), null);
});

test('cull needs a best-of, then removes only the chosen deliveries\' ink', async () => {
  const db = makeD1();
  seed(db);
  assert.equal(typeof (await cullRuns(db, 'L1', ['r1'])), 'string', 'nothing merged yet');
  await saveBestOf(db, 'L1', [{ moduleId: 'm1', pages: [{ pageId: 's1', runId: 'r1' }] }]);
  assert.equal(await cullRuns(db, 'L1', ['r1']), 1);
  const left = (id) => db.sql.prepare('SELECT COUNT(*) AS n FROM run_ink WHERE run_id = ?').get(id).n;
  assert.equal(left('r1'), 0);
  assert.equal(left('r2'), 2);
  assert.equal(db.sql.prepare("SELECT status FROM lesson_runs WHERE id = 'r1'").get().status, 'ended');
  assert.equal((await getBestOf(db, 'L1')).ink.s1[0].id, 'r1a', 'the best-of keeps its own copy');
  assert.match(await cullRuns(db, 'L1', ['r1']), /already culled/, 'already culled says so');
  const v = await lookBack(db, 'L1');
  assert.deepEqual(v.runs.map((r) => r.culled), [true, false], 'r1 is marked culled, r2 is not');
  // saving again after the cull keeps the culled page's ink
  assert.equal(await saveBestOf(db, 'L1', [{ moduleId: 'm1', pages: [{ pageId: 's1', runId: 'r1' }, { pageId: 's2', runId: 'r2' }] }]), null);
  assert.equal((await getBestOf(db, 'L1')).ink.s1[0].id, 'r1a');
  await removeBestOf(db, 'L1');
  assert.equal(await getBestOf(db, 'L1'), null);
});

test('deliveries culled before migration 0023 are marked by it, never-inked ones are not', async () => {
  const db = makeD1();
  seed(db);
  // a third delivery that never had any ink, and a kept page from it that is blank
  db.sql.prepare(`INSERT INTO lesson_runs (id, lesson_id, class_id, run_date, start_time, end_time, time_zone, scheduled_start, scheduled_end, status, snapshot_json, timing_json, created_at)
      VALUES ('r3', 'L1', 'c1', '2026-12-02', '09:00', '10:00', 'UTC', 3, 4, 'ended', ?, NULL, 0)`).run(JSON.stringify(lesson));
  await saveBestOf(db, 'L1', [{ moduleId: 'm1', pages: [{ pageId: 's1', runId: 'r1' }, { pageId: 's2', runId: 'r3' }] }]);
  // what PR 40 did: cull by deleting the ink only
  db.sql.exec("DELETE FROM run_ink WHERE run_id = 'r1'; DELETE FROM lesson_run_culled;");
  db.sql.exec(readFileSync('migrations/0023_look_back_culled.sql', 'utf8'));
  db.sql.exec(readFileSync('migrations/0023_look_back_culled.sql', 'utf8')); // safe twice
  const v = await lookBack(db, 'L1');
  assert.deepEqual(Object.fromEntries(v.runs.map((r) => [r.id, r.culled])), { r1: true, r2: false, r3: false });
});
