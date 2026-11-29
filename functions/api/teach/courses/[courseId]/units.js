// functions/api/teach/courses/[courseId]/units.js
//   POST { title } -> { unit }   a new unit at the end of the course

import { fail, json, readJson } from '../../../../../src/lib/server/http.ts';
import { cleanTitle, createUnit, getUnit, ownedCourse } from '../../../../../src/lib/server/courses.ts';

export async function onRequestPost({ request, env, data, params }) {
  const c = await ownedCourse(env.DB, data.teacher.id, params.courseId);
  if (!c) return fail('Course not found.', 404);
  const body = await readJson(request);
  if (!body) return fail('Invalid request.');
  const title = cleanTitle(body.title, 'unit');
  if (typeof title !== 'string') return fail(title.error);
  const id = await createUnit(env.DB, c.id, title);
  if (typeof id !== 'string') return fail(id.error);
  return json({ unit: (await getUnit(env.DB, data.teacher.id, id)).unit }, 201);
}
