// functions/api/teach/lessons/[lessonId]/look-back/index.js
//   GET    -> { lesson, runs, bestOf }   finished deliveries with their pages and ink, and the best-of
//   PUT    { modules: [{ moduleId, pages: [{ pageId, runId }] }] } -> { bestOf }   save the best-of
//   DELETE -> { bestOf: null }           undo the merge (students go back to each delivery's pages)

import { fail, json, readJson } from '../../../../../../src/lib/server/http.ts';
import { getLesson } from '../../../../../../src/lib/server/lessons.ts';
import { getBestOf, lookBack, removeBestOf, saveBestOf } from '../../../../../../src/lib/server/lookBack.ts';

export async function onRequestGet({ env, data, params }) {
  const lesson = await getLesson(env.DB, data.teacher.id, params.lessonId);
  if (!lesson) return fail('Not found.', 404);
  return json({ lesson: { id: lesson.id, title: lesson.title }, ...(await lookBack(env.DB, lesson.id)) });
}

export async function onRequestPut({ request, env, data, params }) {
  const lesson = await getLesson(env.DB, data.teacher.id, params.lessonId);
  if (!lesson) return fail('Not found.', 404);
  const body = await readJson(request, 200_000);
  if (!body) return fail('Invalid request.');
  const error = await saveBestOf(env.DB, lesson.id, body.modules);
  if (error) return fail(error);
  return json({ bestOf: await getBestOf(env.DB, lesson.id) });
}

export async function onRequestDelete({ env, data, params }) {
  const lesson = await getLesson(env.DB, data.teacher.id, params.lessonId);
  if (!lesson) return fail('Not found.', 404);
  await removeBestOf(env.DB, lesson.id);
  return json({ bestOf: null });
}
