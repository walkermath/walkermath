// functions/api/teach/lessons/[lessonId]/look-back/cull.js
//   POST { runIds: [...], confirm: true } -> { culled }
// Removes the board writing of the chosen deliveries, once the lesson has a best-of. Cannot be undone.

import { fail, json, readJson } from '../../../../../../src/lib/server/http.ts';
import { getLesson } from '../../../../../../src/lib/server/lessons.ts';
import { cullRuns } from '../../../../../../src/lib/server/lookBack.ts';

export async function onRequestPost({ request, env, data, params }) {
  const lesson = await getLesson(env.DB, data.teacher.id, params.lessonId);
  if (!lesson) return fail('Not found.', 404);
  const body = await readJson(request);
  if (!body) return fail('Invalid request.');
  if (body.confirm !== true) return fail('Confirm the merge before culling.');
  const out = await cullRuns(env.DB, lesson.id, body.runIds);
  if (typeof out === 'string') return fail(out);
  return json({ culled: out });
}
