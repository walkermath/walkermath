// src/lib/server/lookBack.ts
// Look back at a lesson's deliveries (migration 0020). The teacher picks the best pages (slides and
// blackboards added in class, with their ink) from any of the lesson's finished deliveries. That
// "best of" is stored as its own copy and is what students see under past lessons. The originals
// stay as taught until the teacher confirms a cull, which removes their board writing.

import { pagesOf, type Page } from '../lesson/room.ts';
import { roomModules } from './live.ts';
import { runSnapshot } from './submissions.ts';

const parse = (s: unknown, fallback: any) => {
  try {
    return JSON.parse(String(s));
  } catch {
    return fallback;
  }
};

export const MAX_PICK_PAGES = 400;

export interface LookBackRun {
  id: string;
  className: string;
  period: string;
  date: string;
  startTime: string;
  modules: { id: string; title: string; pages: Page[] }[];
  /** The teacher's ink, by page id. */
  ink: Record<string, unknown[]>;
  /** Culled after a confirmed merge: shown under the best-of, not on its own. */
  culled: boolean;
}

export interface BestPage {
  moduleId: string;
  pageId: string;
  markdown: string;
  added: boolean;
  sourceRunId: string | null;
}

export interface BestOf {
  updatedAt: number;
  pages: BestPage[];
  ink: Record<string, unknown[]>;
}

/** A delivery's pages per module, as they ended up (the lesson's slides plus blackboards added in class). */
function runPages(snapshot: any, timingJson: unknown) {
  const modules = roomModules(snapshot);
  const pageOrder = parse(timingJson, null)?.pageOrder ?? null;
  return modules.map((m, i) => ({ id: m.id, title: String((m as any).title ?? ''), pages: pagesOf({ pageOrder } as any, modules, i) }));
}

async function inkOf(db: any, where: string, id: string): Promise<Record<string, unknown[]>> {
  const table = where === 'run' ? 'run_ink' : 'lesson_best_ink';
  const col = where === 'run' ? 'run_id' : 'lesson_id';
  const { results } = await db.prepare(`SELECT page_id, strokes_json FROM ${table} WHERE ${col} = ?1 ORDER BY page_id, part`).bind(id).all();
  const ink: Record<string, unknown[]> = {};
  for (const r of results as any[]) {
    const strokes = parse(r.strokes_json, []);
    if (Array.isArray(strokes)) (ink[r.page_id] ??= []).push(...strokes);
  }
  return ink;
}

/** The lesson's best-of, or null (also null before migration 0020 is run). */
export async function getBestOf(db: any, lessonId: string): Promise<BestOf | null> {
  try {
    const head = await db.prepare('SELECT updated_at FROM lesson_best_of WHERE lesson_id = ?1').bind(lessonId).first();
    if (!head) return null;
    const { results } = await db
      .prepare('SELECT module_id, page_id, markdown, added, source_run_id FROM lesson_best_pages WHERE lesson_id = ?1 ORDER BY module_id, position')
      .bind(lessonId)
      .all();
    return {
      updatedAt: Number(head.updated_at),
      pages: (results as any[]).map((r) => ({
        moduleId: r.module_id,
        pageId: r.page_id,
        markdown: r.markdown,
        added: !!r.added,
        sourceRunId: r.source_run_id ?? null
      })),
      ink: await inkOf(db, 'lesson', lessonId)
    };
  } catch {
    return null;
  }
}

/** Ids of the lesson's deliveries already culled (none before migration 0023 is run). */
async function culledRuns(db: any, lessonId: string): Promise<Set<string>> {
  try {
    const { results } = await db
      .prepare('SELECT c.run_id FROM lesson_run_culled c JOIN lesson_runs r ON r.id = c.run_id WHERE r.lesson_id = ?1')
      .bind(lessonId)
      .all();
    return new Set((results as any[]).map((r) => r.run_id));
  } catch {
    return new Set();
  }
}

/** Every finished delivery of the lesson with its pages and ink, plus the current best-of. */
export async function lookBack(db: any, lessonId: string) {
  const { results } = await db
    .prepare(
      `SELECT r.id, r.run_date, r.start_time, r.timing_json, c.name AS class_name, c.period
         FROM lesson_runs r JOIN classes c ON c.id = r.class_id
        WHERE r.lesson_id = ?1 AND r.status = 'ended' ORDER BY r.scheduled_start`
    )
    .bind(lessonId)
    .all();
  const culled = await culledRuns(db, lessonId);
  const runs: LookBackRun[] = [];
  for (const r of results as any[]) {
    const snap = await runSnapshot(db, r.id);
    if (!snap) continue;
    runs.push({
      id: r.id,
      className: r.class_name,
      period: r.period,
      date: r.run_date,
      startTime: r.start_time,
      modules: runPages(snap, r.timing_json),
      ink: await inkOf(db, 'run', r.id),
      culled: culled.has(r.id)
    });
  }
  return { runs, bestOf: await getBestOf(db, lessonId) };
}

export type Picks = { moduleId: string; pages: { pageId: string; runId: string }[] }[];

const clearStatements = (db: any, lessonId: string) =>
  ['lesson_best_ink', 'lesson_best_pages', 'lesson_best_of'].map((t) => db.prepare(`DELETE FROM ${t} WHERE lesson_id = ?1`).bind(lessonId));

/** Saves the picks as the lesson's best-of (replacing any earlier one). Returns an error sentence or null. */
export async function saveBestOf(db: any, lessonId: string, picks: unknown, now = Date.now()): Promise<string | null> {
  if (!Array.isArray(picks) || !picks.length) return 'Pick at least one page to keep.';
  const total = picks.reduce((n: number, m: any) => n + (Array.isArray(m?.pages) ? m.pages.length : 0), 0);
  if (!total) return 'Pick at least one page to keep.';
  if (total > MAX_PICK_PAGES) return 'That is too many pages to keep.';

  const { results } = await db.prepare("SELECT id, timing_json FROM lesson_runs WHERE lesson_id = ?1 AND status = 'ended'").bind(lessonId).all();
  const runs = new Map<string, { pages: Map<string, Map<string, Page>> }>();
  for (const r of results as any[]) {
    const snap = await runSnapshot(db, r.id);
    if (!snap) continue;
    runs.set(r.id, { pages: new Map(runPages(snap, r.timing_json).map((m) => [m.id, new Map(m.pages.map((p) => [p.id, p]))])) });
  }

  const rows: { moduleId: string; position: number; page: Page; runId: string }[] = [];
  const seenModules = new Set<string>();
  const seenPages = new Set<string>();
  for (const m of picks as any[]) {
    if (typeof m?.moduleId !== 'string' || seenModules.has(m.moduleId) || !Array.isArray(m.pages)) return 'Invalid request.';
    seenModules.add(m.moduleId);
    for (const [position, p] of (m.pages as any[]).entries()) {
      const page = typeof p?.runId === 'string' ? runs.get(p.runId)?.pages.get(m.moduleId)?.get(p.pageId) : null;
      if (!page) return 'One of the pages you picked is no longer there.';
      if (seenPages.has(page.id)) return 'A page can only be kept once.';
      seenPages.add(page.id);
      rows.push({ moduleId: m.moduleId, position, page, runId: p.runId });
    }
  }

  let earlier: any[] = [];
  try {
    earlier = (await db.prepare('SELECT page_id, part, strokes_json FROM lesson_best_ink WHERE lesson_id = ?1 ORDER BY page_id, part').bind(lessonId).all()).results;
  } catch {
    // no best-of table yet
  }
  const stmts: any[] = [
    ...clearStatements(db, lessonId),
    db.prepare('INSERT INTO lesson_best_of (lesson_id, created_at, updated_at) VALUES (?1, ?2, ?2)').bind(lessonId, now)
  ];
  for (const r of rows) {
    stmts.push(
      db
        .prepare('INSERT INTO lesson_best_pages (lesson_id, module_id, position, page_id, markdown, added, source_run_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
        .bind(lessonId, r.moduleId, r.position, r.page.id, r.page.markdown, r.page.added ? 1 : 0, r.runId)
    );
    // Copy the page's ink parts as they are. A page kept from a delivery that has since been culled
    // has no ink there any more: carry over the best-of's own copy instead.
    let { results: parts } = await db.prepare('SELECT part, strokes_json FROM run_ink WHERE run_id = ?1 AND page_id = ?2 ORDER BY part').bind(r.runId, r.page.id).all();
    if (!parts.length) parts = earlier.filter((p: any) => p.page_id === r.page.id);
    for (const p of parts as any[]) {
      stmts.push(
        db.prepare('INSERT INTO lesson_best_ink (lesson_id, page_id, part, strokes_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(lessonId, r.page.id, p.part, p.strokes_json, now)
      );
    }
  }
  await db.batch(stmts);
  return null;
}

/** Undo: students go back to each delivery's own pages. Culled originals stay culled. */
export async function removeBestOf(db: any, lessonId: string) {
  await db.batch(clearStatements(db, lessonId));
}

/**
 * After the teacher confirms: removes the board writing (ink) of the given deliveries. Needs a
 * best-of to exist. The deliveries, their scores, answers and students' notes are untouched.
 * Returns the number of deliveries culled, or an error sentence.
 */
export async function cullRuns(db: any, lessonId: string, runIds: unknown): Promise<number | string> {
  if (!Array.isArray(runIds) || !runIds.length || runIds.length > 100 || runIds.some((id) => typeof id !== 'string')) return 'Choose which deliveries to cull.';
  if (!(await getBestOf(db, lessonId))) return 'Merge the deliveries first.';
  // Deliveries not culled yet; the DELETE and the marks go in one batch, so it is all or nothing.
  const done = await culledRuns(db, lessonId);
  const { results } = await db
    .prepare("SELECT id FROM lesson_runs WHERE lesson_id = ?1 AND status = 'ended' AND id IN (SELECT value FROM json_each(?2))")
    .bind(lessonId, JSON.stringify(runIds))
    .all();
  const ids = (results as any[]).map((r) => r.id).filter((id) => !done.has(id));
  if (!ids.length) return 'Nothing to cull: those deliveries are already culled.';
  const list = JSON.stringify(ids);
  await db.batch([
    db.prepare('DELETE FROM run_ink WHERE run_id IN (SELECT value FROM json_each(?1))').bind(list),
    db.prepare('INSERT OR IGNORE INTO lesson_run_culled (run_id, culled_at) SELECT value, ?2 FROM json_each(?1)').bind(list, Date.now())
  ]);
  return ids.length;
}
