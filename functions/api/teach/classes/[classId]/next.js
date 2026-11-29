// functions/api/teach/classes/[classId]/next.js
//   GET -> { suggestions }   what to teach this class next, from the course it follows (see nextLessons)

import { fail, json } from '../../../../../src/lib/server/http.ts';
import { ownedClass } from '../../../../../src/lib/server/classes.ts';
import { nextLessons } from '../../../../../src/lib/server/courses.ts';

export async function onRequestGet({ env, data, params }) {
  const cls = await ownedClass(env.DB, data.teacher.id, params.classId);
  if (!cls) return fail('Class not found.', 404);
  return json({ suggestions: await nextLessons(env.DB, cls.id) });
}
