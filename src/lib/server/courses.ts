// src/lib/server/courses.ts
// Courses and units (migration 0018; claude/teacher-site-structure-plan.md).
//
//   course  -> units in order (and course documents)
//   unit    -> the chain: library lessons in order; floating lessons: in the unit, not in the
//              sequence (reteach, catch-up); unit documents
//   class   -> follows one course (class_courses)
//
// Lessons live in the library: a unit only points to them, so a lesson can be in several units,
// and deleting a unit or course never deletes a lesson. Next-lesson suggestions are per class:
// the first chain lesson that class has no delivery of yet, plus that unit's floating lessons.
// Students see a course, its units and documents only where the teacher turned them visible.

import { cleanLine, cleanText, newUuid } from '../lesson/clean.ts';

export const COURSE_LIMITS = {
  title: 120,
  courses: 50,
  units: 60,
  lessonsPerUnit: 80,
  documents: 60,
  docBody: 50_000
} as const;

const IN = (n: number) => `IN (SELECT value FROM json_each(?${n}))`;
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;

export interface LessonRef {
  id: string;
  title: string;
  topic: string;
  archived: boolean;
}

export interface UnitSummary {
  id: string;
  title: string;
  visible: boolean;
  chain: LessonRef[];
  floating: LessonRef[];
}

export interface CourseSummary {
  id: string;
  title: string;
  active: boolean;
  visible: boolean;
  unitCount: number;
  lessonCount: number;
  classes: { id: string; name: string; period: string }[];
}

export interface CourseDocument {
  id: string;
  courseId: string;
  unitId: string | null;
  title: string;
  body: string;
  visible: boolean;
  updatedAt: number;
}

const toDoc = (r: any): CourseDocument => ({
  id: r.id,
  courseId: r.course_id,
  unitId: r.unit_id ?? null,
  title: r.title,
  body: r.body ?? '',
  visible: !!r.visible,
  updatedAt: Number(r.updated_at)
});

/** A title from the teacher, or an error message. */
export function cleanTitle(v: unknown, what: string): string | { error: string } {
  const t = cleanLine(v, COURSE_LIMITS.title);
  return t ? t : { error: `Give the ${what} a title.` };
}

/* ---------------- courses ---------------- */

/** Every course the teacher has, in order, with counts and the classes following each. */
export async function listCourses(db: any, teacherId: string): Promise<CourseSummary[]> {
  const [{ results: courses }, { results: counts }, { results: classes }] = await Promise.all([
    db.prepare('SELECT * FROM courses WHERE teacher_id = ?1 ORDER BY position, created_at').bind(teacherId).all(),
    db
      .prepare(
        `SELECT u.course_id, COUNT(DISTINCT u.id) AS units, COUNT(ul.lesson_id) AS lessons
           FROM units u JOIN courses c ON c.id = u.course_id LEFT JOIN unit_lessons ul ON ul.unit_id = u.id
          WHERE c.teacher_id = ?1 GROUP BY u.course_id`
      )
      .bind(teacherId)
      .all(),
    db
      .prepare(
        `SELECT cc.course_id, cl.id, cl.name, cl.period FROM class_courses cc JOIN classes cl ON cl.id = cc.class_id
          WHERE cl.teacher_id = ?1 AND cl.archived = 0 ORDER BY cl.period`
      )
      .bind(teacherId)
      .all()
  ]);
  const by = new Map((counts as any[]).map((c) => [c.course_id, c]));
  return (courses as any[]).map((c) => ({
    id: c.id,
    title: c.title,
    active: !!c.active,
    visible: !!c.visible,
    unitCount: Number(by.get(c.id)?.units ?? 0),
    lessonCount: Number(by.get(c.id)?.lessons ?? 0),
    classes: (classes as any[]).filter((x) => x.course_id === c.id).map((x) => ({ id: x.id, name: x.name, period: x.period }))
  }));
}

export async function ownedCourse(db: any, teacherId: string, courseId: unknown): Promise<any | null> {
  if (!isId(courseId)) return null;
  return db.prepare('SELECT * FROM courses WHERE id = ?1 AND teacher_id = ?2').bind(courseId, teacherId).first();
}

export async function createCourse(db: any, teacherId: string, title: string, now = Date.now()): Promise<string | { error: string }> {
  const n = await db.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(position), -1) AS top FROM courses WHERE teacher_id = ?1').bind(teacherId).first();
  if (Number(n?.n ?? 0) >= COURSE_LIMITS.courses) return { error: `At most ${COURSE_LIMITS.courses} courses.` };
  const id = newUuid();
  await db
    .prepare('INSERT INTO courses (id, teacher_id, title, active, visible, position, created_at, updated_at) VALUES (?1, ?2, ?3, 1, 0, ?4, ?5, ?5)')
    .bind(id, teacherId, title, Number(n?.top ?? -1) + 1, now)
    .run();
  return id;
}

/** Puts the teacher's courses in this order (ids not listed keep their place after these). */
export async function reorderCourses(db: any, teacherId: string, order: string[]) {
  if (!order.length) return;
  await db.batch(order.map((id, i) => db.prepare('UPDATE courses SET position = ?1 WHERE id = ?2 AND teacher_id = ?3').bind(i, id, teacherId)));
}

export async function updateCourse(db: any, courseId: string, patch: { title?: string; active?: boolean; visible?: boolean }, now = Date.now()) {
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (patch.title !== undefined) (sets.push(`title = ?${vals.length + 1}`), vals.push(patch.title));
  if (patch.active !== undefined) (sets.push(`active = ?${vals.length + 1}`), vals.push(patch.active ? 1 : 0));
  if (patch.visible !== undefined) (sets.push(`visible = ?${vals.length + 1}`), vals.push(patch.visible ? 1 : 0));
  sets.push(`updated_at = ?${vals.length + 1}`);
  vals.push(now);
  await db.prepare(`UPDATE courses SET ${sets.join(', ')} WHERE id = ?${vals.length + 1}`).bind(...vals, courseId).run();
}

export async function deleteCourse(db: any, courseId: string) {
  // Units, their lesson links, documents and class links go with it (ON DELETE CASCADE); lessons stay.
  await db.prepare('DELETE FROM courses WHERE id = ?1').bind(courseId).run();
}

async function unitsWithLessons(db: any, unitIds: string[]): Promise<Map<string, { chain: LessonRef[]; floating: LessonRef[] }>> {
  const out = new Map<string, { chain: LessonRef[]; floating: LessonRef[] }>(unitIds.map((id) => [id, { chain: [], floating: [] }]));
  if (!unitIds.length) return out;
  const { results } = await db
    .prepare(
      `SELECT ul.unit_id, ul.floating, l.id, l.title, l.topic, l.archived
         FROM unit_lessons ul JOIN lessons l ON l.id = ul.lesson_id
        WHERE ul.unit_id ${IN(1)} ORDER BY ul.position`
    )
    .bind(JSON.stringify(unitIds))
    .all();
  for (const r of results as any[]) {
    const ref: LessonRef = { id: r.id, title: r.title, topic: r.topic ?? '', archived: !!r.archived };
    out.get(r.unit_id)?.[r.floating ? 'floating' : 'chain'].push(ref);
  }
  return out;
}

async function documentsOf(db: any, courseId: string, unitId: string | null): Promise<CourseDocument[]> {
  const { results } = await db
    .prepare(`SELECT * FROM course_documents WHERE course_id = ?1 AND ${unitId ? 'unit_id = ?2' : 'unit_id IS NULL'} ORDER BY position, created_at`)
    .bind(...(unitId ? [courseId, unitId] : [courseId]))
    .all();
  return (results as any[]).map(toDoc);
}

async function courseClasses(db: any, courseId: string) {
  const { results } = await db
    .prepare(
      `SELECT cl.id, cl.name, cl.period FROM class_courses cc JOIN classes cl ON cl.id = cc.class_id
        WHERE cc.course_id = ?1 AND cl.archived = 0 ORDER BY cl.period`
    )
    .bind(courseId)
    .all();
  return (results as any[]).map((x) => ({ id: x.id, name: x.name, period: x.period }));
}

/** A course overview: its units (with their lessons), course documents and the classes following it. */
export async function getCourse(db: any, teacherId: string, courseId: unknown) {
  const c = await ownedCourse(db, teacherId, courseId);
  if (!c) return null;
  const { results: units } = await db.prepare('SELECT * FROM units WHERE course_id = ?1 ORDER BY position, created_at').bind(c.id).all();
  const [lessons, documents, classes] = await Promise.all([
    unitsWithLessons(db, (units as any[]).map((u) => u.id)),
    documentsOf(db, c.id, null),
    courseClasses(db, c.id)
  ]);
  return {
    course: { id: c.id, title: c.title, active: !!c.active, visible: !!c.visible },
    units: (units as any[]).map((u): UnitSummary => ({ id: u.id, title: u.title, visible: !!u.visible, ...lessons.get(u.id)! })),
    documents,
    classes
  };
}

/* ---------------- units ---------------- */

export async function ownedUnit(db: any, teacherId: string, unitId: unknown): Promise<any | null> {
  if (!isId(unitId)) return null;
  return db
    .prepare('SELECT u.*, c.title AS course_title FROM units u JOIN courses c ON c.id = u.course_id WHERE u.id = ?1 AND c.teacher_id = ?2')
    .bind(unitId, teacherId)
    .first();
}

export async function createUnit(db: any, courseId: string, title: string, now = Date.now()): Promise<string | { error: string }> {
  const n = await db.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(position), -1) AS top FROM units WHERE course_id = ?1').bind(courseId).first();
  if (Number(n?.n ?? 0) >= COURSE_LIMITS.units) return { error: `At most ${COURSE_LIMITS.units} units in a course.` };
  const id = newUuid();
  await db
    .prepare('INSERT INTO units (id, course_id, title, visible, position, created_at, updated_at) VALUES (?1, ?2, ?3, 0, ?4, ?5, ?5)')
    .bind(id, courseId, title, Number(n?.top ?? -1) + 1, now)
    .run();
  return id;
}

/** Puts a course's units in this order. */
export async function reorderUnits(db: any, courseId: string, order: string[]) {
  if (!order.length) return;
  await db.batch(order.map((id, i) => db.prepare('UPDATE units SET position = ?1 WHERE id = ?2 AND course_id = ?3').bind(i, id, courseId)));
}

export type UnitLessonInput = { lessonId: string; floating: boolean };

/** The unit's lessons from the teacher: chain and floating, in order, each lesson once, all theirs. */
export async function cleanUnitLessons(db: any, teacherId: string, v: unknown): Promise<UnitLessonInput[] | string> {
  if (!Array.isArray(v)) return 'Invalid lessons.';
  if (v.length > COURSE_LIMITS.lessonsPerUnit) return `At most ${COURSE_LIMITS.lessonsPerUnit} lessons in a unit.`;
  const out: UnitLessonInput[] = [];
  const seen = new Set<string>();
  for (const raw of v) {
    const id = (raw as any)?.lessonId;
    if (!isId(id)) return 'Invalid lessons.';
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ lessonId: id, floating: (raw as any)?.floating === true });
  }
  if (out.length) {
    const { results } = await db
      .prepare(`SELECT id FROM lessons WHERE teacher_id = ?1 AND id ${IN(2)}`)
      .bind(teacherId, JSON.stringify(out.map((x) => x.lessonId)))
      .all();
    if ((results as any[]).length !== out.length) return 'One of those lessons is not yours.';
  }
  return out;
}

export async function updateUnit(
  db: any,
  unitId: string,
  patch: { title?: string; visible?: boolean; lessons?: UnitLessonInput[] },
  now = Date.now()
) {
  const stmts: any[] = [];
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (patch.title !== undefined) (sets.push(`title = ?${vals.length + 1}`), vals.push(patch.title));
  if (patch.visible !== undefined) (sets.push(`visible = ?${vals.length + 1}`), vals.push(patch.visible ? 1 : 0));
  sets.push(`updated_at = ?${vals.length + 1}`);
  vals.push(now);
  stmts.push(db.prepare(`UPDATE units SET ${sets.join(', ')} WHERE id = ?${vals.length + 1}`).bind(...vals, unitId));
  if (patch.lessons) {
    stmts.push(db.prepare('DELETE FROM unit_lessons WHERE unit_id = ?1').bind(unitId));
    patch.lessons.forEach((l, i) =>
      stmts.push(db.prepare('INSERT INTO unit_lessons (unit_id, lesson_id, floating, position) VALUES (?1, ?2, ?3, ?4)').bind(unitId, l.lessonId, l.floating ? 1 : 0, i))
    );
  }
  await db.batch(stmts);
}

export async function deleteUnit(db: any, unitId: string) {
  await db.prepare('DELETE FROM units WHERE id = ?1').bind(unitId).run();
}

/**
 * A unit overview: its chain and floating lessons, its documents, the course's other units (for
 * moving between them), the classes following the course, and which of those classes have had
 * (or are scheduled for) each lesson.
 */
export async function getUnit(db: any, teacherId: string, unitId: unknown) {
  const u = await ownedUnit(db, teacherId, unitId);
  if (!u) return null;
  const [lessons, documents, classes, { results: siblings }] = await Promise.all([
    unitsWithLessons(db, [u.id]),
    documentsOf(db, u.course_id, u.id),
    courseClasses(db, u.course_id),
    db.prepare('SELECT id, title FROM units WHERE course_id = ?1 ORDER BY position, created_at').bind(u.course_id).all()
  ]);
  const mine = lessons.get(u.id)!;
  const ids = [...mine.chain, ...mine.floating].map((l) => l.id);
  const deliveries: Record<string, { runId: string; classId: string; period: string; date: string; status: string }[]> = {};
  if (ids.length && classes.length) {
    const { results } = await db
      .prepare(
        `SELECT r.id, r.lesson_id, r.class_id, r.run_date, r.status, c.period FROM lesson_runs r JOIN classes c ON c.id = r.class_id
          WHERE r.lesson_id ${IN(1)} AND r.class_id ${IN(2)} ORDER BY r.scheduled_start`
      )
      .bind(JSON.stringify(ids), JSON.stringify(classes.map((c) => c.id)))
      .all();
    for (const r of results as any[]) (deliveries[r.lesson_id] ??= []).push({ runId: r.id, classId: r.class_id, period: r.period, date: r.run_date, status: r.status });
  }
  return {
    unit: { id: u.id, title: u.title, visible: !!u.visible },
    course: { id: u.course_id, title: u.course_title },
    units: (siblings as any[]).map((s) => ({ id: s.id, title: s.title })),
    chain: mine.chain,
    floating: mine.floating,
    documents,
    classes,
    deliveries
  };
}

/* ---------------- documents ---------------- */

export function cleanDocument(b: any, partial: boolean): { title?: string; body?: string; visible?: boolean } | string {
  const out: { title?: string; body?: string; visible?: boolean } = {};
  if (!partial || b?.title !== undefined) {
    const t = cleanTitle(b?.title, 'document');
    if (typeof t !== 'string') return t.error;
    out.title = t;
  }
  if (!partial || b?.body !== undefined) {
    if (b?.body !== undefined && typeof b.body !== 'string') return 'Invalid document.';
    if (String(b?.body ?? '').length > COURSE_LIMITS.docBody) return `Keep a document under ${COURSE_LIMITS.docBody.toLocaleString()} characters.`;
    out.body = cleanText(b?.body ?? '', COURSE_LIMITS.docBody);
  }
  if (b?.visible !== undefined) {
    if (typeof b.visible !== 'boolean') return 'Invalid document.';
    out.visible = b.visible;
  }
  return out;
}

export async function ownedDocument(db: any, teacherId: string, docId: unknown): Promise<CourseDocument | null> {
  if (!isId(docId)) return null;
  const r = await db
    .prepare('SELECT d.* FROM course_documents d JOIN courses c ON c.id = d.course_id WHERE d.id = ?1 AND c.teacher_id = ?2')
    .bind(docId, teacherId)
    .first();
  return r ? toDoc(r) : null;
}

export async function createDocument(
  db: any,
  courseId: string,
  unitId: string | null,
  doc: { title: string; body: string; visible?: boolean },
  now = Date.now()
): Promise<CourseDocument | { error: string }> {
  const n = await db.prepare('SELECT COUNT(*) AS n, COALESCE(MAX(position), -1) AS top FROM course_documents WHERE course_id = ?1').bind(courseId).first();
  if (Number(n?.n ?? 0) >= COURSE_LIMITS.documents) return { error: `At most ${COURSE_LIMITS.documents} documents in a course.` };
  const id = newUuid();
  await db
    .prepare(
      `INSERT INTO course_documents (id, course_id, unit_id, title, body, visible, position, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)`
    )
    .bind(id, courseId, unitId, doc.title, doc.body, doc.visible ? 1 : 0, Number(n?.top ?? -1) + 1, now)
    .run();
  return { id, courseId, unitId, title: doc.title, body: doc.body, visible: !!doc.visible, updatedAt: now };
}

export async function updateDocument(db: any, docId: string, patch: { title?: string; body?: string; visible?: boolean }, now = Date.now()) {
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (patch.title !== undefined) (sets.push(`title = ?${vals.length + 1}`), vals.push(patch.title));
  if (patch.body !== undefined) (sets.push(`body = ?${vals.length + 1}`), vals.push(patch.body));
  if (patch.visible !== undefined) (sets.push(`visible = ?${vals.length + 1}`), vals.push(patch.visible ? 1 : 0));
  sets.push(`updated_at = ?${vals.length + 1}`);
  vals.push(now);
  await db.prepare(`UPDATE course_documents SET ${sets.join(', ')} WHERE id = ?${vals.length + 1}`).bind(...vals, docId).run();
}

export async function deleteDocument(db: any, docId: string) {
  await db.prepare('DELETE FROM course_documents WHERE id = ?1').bind(docId).run();
}

/* ---------------- classes and suggestions ---------------- */

/** Class id -> the course it follows (for the teacher's classes). Empty before migration 0018. */
export async function classCourses(db: any, teacherId: string): Promise<Record<string, string>> {
  try {
    const { results } = await db
      .prepare('SELECT cc.class_id, cc.course_id FROM class_courses cc JOIN classes c ON c.id = cc.class_id WHERE c.teacher_id = ?1')
      .bind(teacherId)
      .all();
    return Object.fromEntries((results as any[]).map((r) => [r.class_id, r.course_id]));
  } catch {
    return {};
  }
}

/** Sets (or clears, with null) the course a class follows. Both must be the teacher's. */
export async function setClassCourse(db: any, classId: string, courseId: string | null) {
  if (courseId === null) await db.prepare('DELETE FROM class_courses WHERE class_id = ?1').bind(classId).run();
  else
    await db
      .prepare('INSERT INTO class_courses (class_id, course_id) VALUES (?1, ?2) ON CONFLICT (class_id) DO UPDATE SET course_id = excluded.course_id')
      .bind(classId, courseId)
      .run();
}

export interface Suggestion {
  lessonId: string;
  title: string;
  unitId: string;
  unitTitle: string;
  /** 'next': the next lesson in the chain; 'after': the ones after it; 'floating': the unit's extras. */
  kind: 'next' | 'after' | 'floating';
}

/**
 * What to teach a class next, from its course: the first chain lesson (in unit order) that class
 * has no delivery of yet, the two after it, and that unit's floating lessons not given yet.
 * Empty if the class follows no course.
 */
export async function nextLessons(db: any, classId: string): Promise<Suggestion[]> {
  let link: any;
  try {
    link = await db.prepare('SELECT course_id FROM class_courses WHERE class_id = ?1').bind(classId).first();
  } catch {
    return [];
  }
  if (!link) return [];
  const [{ results: rows }, { results: given }] = await Promise.all([
    db
      .prepare(
        `SELECT u.id AS unit_id, u.title AS unit_title, ul.floating, l.id, l.title
           FROM units u JOIN unit_lessons ul ON ul.unit_id = u.id JOIN lessons l ON l.id = ul.lesson_id
          WHERE u.course_id = ?1 AND l.archived = 0 ORDER BY u.position, u.created_at, ul.position`
      )
      .bind(link.course_id)
      .all(),
    db.prepare('SELECT DISTINCT lesson_id FROM lesson_runs WHERE class_id = ?1').bind(classId).all()
  ]);
  const had = new Set((given as any[]).map((g) => g.lesson_id));
  const chain = (rows as any[]).filter((r) => !r.floating);
  const at = chain.findIndex((r) => !had.has(r.id));
  if (at < 0) return [];
  const out: Suggestion[] = [];
  const pick = (r: any, kind: Suggestion['kind']) => out.push({ lessonId: r.id, title: r.title, unitId: r.unit_id, unitTitle: r.unit_title, kind });
  pick(chain[at], 'next');
  for (const r of chain.slice(at + 1).filter((r) => !had.has(r.id)).slice(0, 2)) pick(r, 'after');
  for (const r of (rows as any[]).filter((r) => r.floating && r.unit_id === chain[at].unit_id && !had.has(r.id))) pick(r, 'floating');
  return out;
}

/** Lesson id -> the units it's in (for library filters). Empty before migration 0018. */
export async function lessonUnits(db: any, teacherId: string): Promise<Record<string, { unitId: string; unitTitle: string; courseId: string; courseTitle: string; floating: boolean }[]>> {
  try {
    const { results } = await db
      .prepare(
        `SELECT ul.lesson_id, ul.floating, u.id AS unit_id, u.title AS unit_title, c.id AS course_id, c.title AS course_title
           FROM unit_lessons ul JOIN units u ON u.id = ul.unit_id JOIN courses c ON c.id = u.course_id
          WHERE c.teacher_id = ?1 ORDER BY c.position, u.position`
      )
      .bind(teacherId)
      .all();
    const out: Record<string, any[]> = {};
    for (const r of results as any[])
      (out[r.lesson_id] ??= []).push({ unitId: r.unit_id, unitTitle: r.unit_title, courseId: r.course_id, courseTitle: r.course_title, floating: !!r.floating });
    return out;
  } catch {
    return {};
  }
}

/* ---------------- what students see ---------------- */

export interface StudentCourse {
  title: string;
  documents: { id: string; title: string; body: string }[];
  units: { id: string; title: string; documents: { id: string; title: string; body: string }[]; lessonIds: string[] }[];
}

/**
 * The student's view of their class's course: only if the teacher made the course visible, and
 * then only visible units and visible documents. null when there's nothing to show.
 */
export async function studentCourse(db: any, classId: string): Promise<StudentCourse | null> {
  let c: any;
  try {
    c = await db
      .prepare('SELECT co.* FROM class_courses cc JOIN courses co ON co.id = cc.course_id WHERE cc.class_id = ?1 AND co.visible = 1')
      .bind(classId)
      .first();
  } catch {
    return null; // before migration 0018
  }
  if (!c) return null;
  const [{ results: units }, { results: docs }] = await Promise.all([
    db.prepare('SELECT id, title FROM units WHERE course_id = ?1 AND visible = 1 ORDER BY position, created_at').bind(c.id).all(),
    db.prepare('SELECT id, unit_id, title, body FROM course_documents WHERE course_id = ?1 AND visible = 1 ORDER BY position, created_at').bind(c.id).all()
  ]);
  const lessons = await unitsWithLessons(db, (units as any[]).map((u) => u.id));
  const doc = (d: any) => ({ id: d.id, title: d.title, body: d.body ?? '' });
  return {
    title: c.title,
    documents: (docs as any[]).filter((d) => !d.unit_id).map(doc),
    units: (units as any[]).map((u) => ({
      id: u.id,
      title: u.title,
      documents: (docs as any[]).filter((d) => d.unit_id === u.id).map(doc),
      lessonIds: [...lessons.get(u.id)!.chain, ...lessons.get(u.id)!.floating].map((l) => l.id)
    }))
  };
}
