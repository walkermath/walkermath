// functions/api/teach/scoring.js
//   GET -> { lessons }   the scoring list: ended deliveries with long answers to score or scores
//                        to release, grouped by lesson (see toGradeList in src/lib/server/questionScores.ts)

import { json } from '../../../src/lib/server/http.ts';
import { toGradeList } from '../../../src/lib/server/questionScores.ts';

export async function onRequestGet({ env, data }) {
  return json({ lessons: await toGradeList(env.DB, data.teacher.id) });
}
