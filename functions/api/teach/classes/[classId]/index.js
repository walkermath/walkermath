// functions/api/teach/classes/[classId]/index.js
//   GET    -> { class, aliases }
//   PATCH  { name?, period?, bellStart?, bellEnd?, archived?, leaderboardPosting?, earlyJoinMin?, courseId? } -> { class }
//          courseId: the course this class follows (one of the teacher's), or null for none
//   DELETE -> removes the class, its aliases and their sessions (sandbox clean-up, or a class made by mistake)

import { cleanClassName, isBellTime, isPeriod } from '../../../../../src/lib/classroom.ts';
import { fail, json, readJson } from '../../../../../src/lib/server/http.ts';
import { EARLY_JOIN, earlyMin, listAliases, ownedClass } from '../../../../../src/lib/server/classes.ts';
import { classCourses, ownedCourse, setClassCourse } from '../../../../../src/lib/server/courses.ts';

const notFound = () => fail('Class not found.', 404);

export async function onRequestGet({ env, data, params }) {
  const cls = await ownedClass(env.DB, data.teacher.id, params.classId);
  if (!cls) return notFound();
  return json({ class: cls, aliases: await listAliases(env.DB, cls.id) });
}

export async function onRequestPatch({ request, env, data, params }) {
  const cls = await ownedClass(env.DB, data.teacher.id, params.classId);
  if (!cls) return notFound();
  const body = await readJson(request);
  if (!body) return fail('Invalid request.');

  const next = { ...cls };
  if ('name' in body) {
    next.name = cleanClassName(body.name);
    if (!next.name) return fail('Give the class a name.');
  }
  if ('period' in body) {
    next.period = String(body.period || '').toUpperCase();
    if (!isPeriod(next.period)) return fail('Pick a period (P0-P9).');
  }
  for (const key of ['bellStart', 'bellEnd']) {
    if (key in body) {
      const v = body[key] || null;
      if (v && !isBellTime(v)) return fail('Bell times look wrong.');
      next[key] = v;
    }
  }
  if (next.bellStart && next.bellEnd && next.bellEnd <= next.bellStart) {
    return fail('The class has to end after it starts.');
  }
  if ('archived' in body) next.archived = !!body.archived;
  if ('leaderboardPosting' in body) next.leaderboardPosting = body.leaderboardPosting === true;
  if ('earlyJoinMin' in body) {
    const n = Number(body.earlyJoinMin);
    if (!Number.isInteger(n) || n < EARLY_JOIN.min || n > EARLY_JOIN.max) return fail(`Early join is ${EARLY_JOIN.min} to ${EARLY_JOIN.max} minutes.`);
    next.earlyJoinMin = earlyMin(n);
  }

  if ('courseId' in body) {
    if (body.courseId !== null && !(await ownedCourse(env.DB, data.teacher.id, body.courseId))) return fail('Course not found.', 404);
    await setClassCourse(env.DB, cls.id, body.courseId);
  }

  await env.DB.prepare(
    'UPDATE classes SET name = ?2, period = ?3, bell_start = ?4, bell_end = ?5, archived = ?6, leaderboard_posting = ?7, early_join_min = ?8 WHERE id = ?1'
  )
    .bind(cls.id, next.name, next.period, next.bellStart, next.bellEnd, next.archived ? 1 : 0, next.leaderboardPosting ? 1 : 0, next.earlyJoinMin)
    .run();
  const courses = await classCourses(env.DB, data.teacher.id);
  return json({ class: { ...(await ownedClass(env.DB, data.teacher.id, cls.id)), courseId: courses[cls.id] ?? null } });
}

export async function onRequestDelete({ env, data, params }) {
  const cls = await ownedClass(env.DB, data.teacher.id, params.classId);
  if (!cls) return notFound();
  await env.DB.prepare('DELETE FROM classes WHERE id = ?1').bind(cls.id).run();
  return json({ ok: true });
}
