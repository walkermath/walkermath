// functions/api/teach/courses/[courseId]/index.js
//   GET                                             -> { course, units, documents, classes }
//   PATCH { title?, active?, visible?, unitOrder? } -> the same
//   DELETE                                          -> { ok }  (units, documents and class links go too; lessons stay in the library)

import { fail, json, readJson } from '../../../../../src/lib/server/http.ts';
import { cleanTitle, deleteCourse, getCourse, ownedCourse, reorderUnits, updateCourse } from '../../../../../src/lib/server/courses.ts';

const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64;

export async function onRequestGet({ env, data, params }) {
  const view = await getCourse(env.DB, data.teacher.id, params.courseId);
  return view ? json(view) : fail('Course not found.', 404);
}

export async function onRequestPatch({ request, env, data, params }) {
  const c = await ownedCourse(env.DB, data.teacher.id, params.courseId);
  if (!c) return fail('Course not found.', 404);
  const body = await readJson(request);
  if (!body) return fail('Invalid request.');
  const patch = {};
  if (body.title !== undefined) {
    const t = cleanTitle(body.title, 'course');
    if (typeof t !== 'string') return fail(t.error);
    patch.title = t;
  }
  for (const k of ['active', 'visible']) {
    if (body[k] !== undefined) {
      if (typeof body[k] !== 'boolean') return fail('Invalid request.');
      patch[k] = body[k];
    }
  }
  if (body.unitOrder !== undefined) {
    if (!Array.isArray(body.unitOrder) || body.unitOrder.length > 100 || !body.unitOrder.every(isId)) return fail('Invalid request.');
    await reorderUnits(env.DB, c.id, body.unitOrder);
  }
  await updateCourse(env.DB, c.id, patch);
  return json(await getCourse(env.DB, data.teacher.id, c.id));
}

export async function onRequestDelete({ env, data, params }) {
  const c = await ownedCourse(env.DB, data.teacher.id, params.courseId);
  if (!c) return fail('Course not found.', 404);
  await deleteCourse(env.DB, c.id);
  return json({ ok: true });
}
