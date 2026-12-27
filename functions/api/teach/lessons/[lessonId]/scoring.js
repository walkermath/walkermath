// functions/api/teach/lessons/[lessonId]/scoring.js
//   GET  -> { lesson, runs }   the scoring screen: every delivery that has started, with its own copy
//                              of the scored modules (keys included), answers, scores and releases
//   POST { grades: [{ runId, moduleId, aliasId, questionId, score, comment }] } -> { saved, cleared }
//        score: points (capped at the question's worth), or null to clear (back to the automatic
//        mark). Up to 200 at once, so a whole group of the same answer can get credit together.
//   POST { release: { runIds, moduleId, released } } -> { changed }
//        "Release scores" (or take them back) for one module in some deliveries.
//   POST { unscored: { runIds, moduleId?, questionId?, on } } -> { changed }
//        Release long answers as "unscored" (on: true) or put them back on the to-do list (on: false).
//        questionId names one question; without it, every long answer in the module; without moduleId
//        either, every long answer in the lesson. Students see "unscored", and the points leave the total.
//   POST { acknowledgeAi: true } -> { ok }   the teacher confirms the acceptable use notice
//   POST { suggest: { runIds, moduleId, questionId } } -> { suggested, review, left }
//        AI suggestions for a long answer (off unless LLM_GRADING is "on" and a key is set; see
//        src/lib/server/aiScorer.ts). The GET's `ai` says whether it's on and confirmed.

import { fail, json, readJson } from '../../../../../src/lib/server/http.ts';
import { cleanGradeInputs, gradingView, saveGrades, setReleased, setUnscored } from '../../../../../src/lib/server/questionScores.ts';
import { acknowledgeAi, aiAcknowledged, aiAvailable, suggestGrades } from '../../../../../src/lib/server/aiScorer.ts';

const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 64;

export async function onRequestGet({ env, data, params }) {
  const view = await gradingView(env.DB, data.teacher.id, params.lessonId);
  if (!view) return fail('Not found.', 404);
  const available = aiAvailable(env);
  return json({ ...view, ai: { available, acknowledged: available && (await aiAcknowledged(env.DB, data.teacher.id)) } });
}

export async function onRequestPost({ request, env, data, params }) {
  const body = await readJson(request, 200_000);
  if (!body) return fail('Invalid request.');
  if (body.acknowledgeAi === true) {
    if (!aiAvailable(env)) return fail("AI scoring isn't turned on for this site.", 403);
    await acknowledgeAi(env.DB, data.teacher.id);
    return json({ ok: true });
  }
  if (body.suggest) {
    const q = body.suggest;
    if (!Array.isArray(q.runIds) || !q.runIds.every(isId) || !isId(q.moduleId) || !isId(q.questionId)) return fail('Invalid request.');
    const r = await suggestGrades(env.DB, env, data.teacher.id, params.lessonId, { runIds: [...new Set(q.runIds)], moduleId: q.moduleId, questionId: q.questionId });
    if (!r.ok) return fail(r.error, r.status);
    return json({ suggested: r.suggested, review: r.review, left: r.left, ...(r.error ? { error: r.error } : {}) });
  }
  if (body.unscored) {
    const u = body.unscored;
    const optId = (v) => v === undefined || isId(v);
    if (!Array.isArray(u.runIds) || !u.runIds.every(isId) || !optId(u.moduleId) || !optId(u.questionId) || typeof u.on !== 'boolean') return fail('Invalid request.');
    if (u.questionId && !u.moduleId) return fail('Invalid request.');
    const changed = await setUnscored(env.DB, data.teacher.id, params.lessonId, [...new Set(u.runIds)], { moduleId: u.moduleId, questionId: u.questionId }, u.on);
    return json({ changed });
  }
  if (body.release) {
    const r = body.release;
    if (!Array.isArray(r.runIds) || !r.runIds.every(isId) || !isId(r.moduleId) || typeof r.released !== 'boolean') return fail('Invalid request.');
    const changed = await setReleased(env.DB, data.teacher.id, params.lessonId, [...new Set(r.runIds)], r.moduleId, r.released);
    return json({ changed });
  }
  const inputs = cleanGradeInputs(body.grades);
  if (typeof inputs === 'string') return fail(inputs);
  const r = await saveGrades(env.DB, data.teacher.id, params.lessonId, inputs);
  if (!r.ok) return fail(r.error, r.status);
  return json({ saved: r.saved, cleared: r.cleared });
}
