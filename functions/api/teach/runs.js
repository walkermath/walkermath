// functions/api/teach/runs.js
//   GET                               -> { runs }   live and upcoming deliveries across all of this teacher's lessons
//   GET ?from=YYYY-MM-DD&to=YYYY-MM-DD -> { runs }   every delivery on those days, any status (the calendar; at most 120 days)

import { fail, json } from '../../../src/lib/server/http.ts';
import { runsBetween, upcomingRuns } from '../../../src/lib/server/lessons.ts';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function onRequestGet({ request, env, data }) {
  const q = new URL(request.url).searchParams;
  const from = q.get('from');
  const to = q.get('to');
  if (from || to) {
    if (!DAY.test(from ?? '') || !DAY.test(to ?? '') || to < from) return fail('Invalid days.');
    if (Date.parse(to) - Date.parse(from) > 120 * 86400_000) return fail('At most 120 days at a time.');
    return json({ runs: await runsBetween(env.DB, data.teacher.id, from, to) });
  }
  return json({ runs: await upcomingRuns(env.DB, data.teacher.id, Date.now()) });
}
