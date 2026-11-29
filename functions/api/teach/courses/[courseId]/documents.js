// functions/api/teach/courses/[courseId]/documents.js
//   POST { title, body?, visible?, unitId? } -> { document }   a course document, or a unit's (unitId)

import { fail, json, readJson } from '../../../../../src/lib/server/http.ts';
import { cleanDocument, createDocument, ownedCourse, ownedUnit } from '../../../../../src/lib/server/courses.ts';

export async function onRequestPost({ request, env, data, params }) {
  const c = await ownedCourse(env.DB, data.teacher.id, params.courseId);
  if (!c) return fail('Course not found.', 404);
  const body = await readJson(request, 200_000);
  if (!body) return fail('Invalid request.');
  let unitId = null;
  if (body.unitId !== undefined && body.unitId !== null) {
    const u = await ownedUnit(env.DB, data.teacher.id, body.unitId);
    if (!u || u.course_id !== c.id) return fail('Unit not found.', 404);
    unitId = u.id;
  }
  const doc = cleanDocument(body, false);
  if (typeof doc === 'string') return fail(doc);
  const made = await createDocument(env.DB, c.id, unitId, doc);
  if ('error' in made) return fail(made.error);
  return json({ document: made }, 201);
}
