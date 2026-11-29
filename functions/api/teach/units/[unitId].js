// functions/api/teach/units/[unitId].js
//   GET                                                   -> the unit overview (see getUnit)
//   PATCH { title?, visible?, lessons?: [{ lessonId, floating }] } -> the same
//         lessons: the whole list, in order: the chain, and floating lessons (floating: true)
//   DELETE                                                -> { ok }  (its lessons stay in the library)

import { fail, json, readJson } from '../../../../src/lib/server/http.ts';
import { cleanTitle, cleanUnitLessons, deleteUnit, getUnit, ownedUnit, updateUnit } from '../../../../src/lib/server/courses.ts';

export async function onRequestGet({ env, data, params }) {
  const view = await getUnit(env.DB, data.teacher.id, params.unitId);
  return view ? json(view) : fail('Unit not found.', 404);
}

export async function onRequestPatch({ request, env, data, params }) {
  const u = await ownedUnit(env.DB, data.teacher.id, params.unitId);
  if (!u) return fail('Unit not found.', 404);
  const body = await readJson(request);
  if (!body) return fail('Invalid request.');
  const patch = {};
  if (body.title !== undefined) {
    const t = cleanTitle(body.title, 'unit');
    if (typeof t !== 'string') return fail(t.error);
    patch.title = t;
  }
  if (body.visible !== undefined) {
    if (typeof body.visible !== 'boolean') return fail('Invalid request.');
    patch.visible = body.visible;
  }
  if (body.lessons !== undefined) {
    const lessons = await cleanUnitLessons(env.DB, data.teacher.id, body.lessons);
    if (typeof lessons === 'string') return fail(lessons);
    patch.lessons = lessons;
  }
  await updateUnit(env.DB, u.id, patch);
  return json(await getUnit(env.DB, data.teacher.id, u.id));
}

export async function onRequestDelete({ env, data, params }) {
  const u = await ownedUnit(env.DB, data.teacher.id, params.unitId);
  if (!u) return fail('Unit not found.', 404);
  await deleteUnit(env.DB, u.id);
  return json({ ok: true });
}
