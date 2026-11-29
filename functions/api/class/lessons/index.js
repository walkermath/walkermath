// functions/api/class/lessons/index.js
//   GET -> { past: [{ runId, title, date, startTime, lessonId }], upcoming: [...], course }
//          course: the class's course, its units and documents, only what the teacher made visible (or null)
// The signed-in student's class: finished lessons to look back at, and the next few scheduled.

import { fail, json } from '../../../../src/lib/server/http.ts';
import { currentStudent } from '../../../../src/lib/server/sessions.ts';
import { classLessons } from '../../../../src/lib/server/studentLessons.ts';
import { studentCourse } from '../../../../src/lib/server/courses.ts';

export async function onRequestGet({ request, env }) {
  const s = await currentStudent(env, request);
  if (!s) return fail('Sign in to your class first.', 401);
  const [lessons, course] = await Promise.all([classLessons(env.DB, s), studentCourse(env.DB, s.classId)]);
  return json({ ...lessons, course });
}
