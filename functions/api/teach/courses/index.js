// functions/api/teach/courses/index.js
//   GET                 -> { courses }      the teacher's courses, in order (see listCourses)
//   POST { title }      -> { course }       a new course (inactive courses can be hidden later)
//   POST { order: [] }  -> { courses }      put the courses in this order

import { fail, json, readJson } from '../../../../src/lib/server/http.ts';
import { cleanTitle, createCourse, getCourse, listCourses, reorderCourses } from '../../../../src/lib/server/courses.ts';

const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64;

export async function onRequestGet({ env, data }) {
  try {
    return json({ courses: await listCourses(env.DB, data.teacher.id) });
  } catch {
    return json({ courses: [], needsMigration: true }); // before migration 0018
  }
}

export async function onRequestPost({ request, env, data }) {
  const body = await readJson(request);
  if (!body) return fail('Invalid request.');
  if (body.order !== undefined) {
    if (!Array.isArray(body.order) || body.order.length > 100 || !body.order.every(isId)) return fail('Invalid request.');
    await reorderCourses(env.DB, data.teacher.id, body.order);
    return json({ courses: await listCourses(env.DB, data.teacher.id) });
  }
  const title = cleanTitle(body.title, 'course');
  if (typeof title !== 'string') return fail(title.error);
  const id = await createCourse(env.DB, data.teacher.id, title);
  if (typeof id !== 'string') return fail(id.error);
  return json({ course: (await getCourse(env.DB, data.teacher.id, id)).course }, 201);
}
