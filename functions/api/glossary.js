// functions/api/glossary.js
//   GET -> { terms: [{ id, term, also?, def }] }
// The site-wide vocabulary, read by every lesson screen (students too, so no sign-in). It holds
// no personal data, so it isn't rate-limited; browsers may keep it for a few minutes. Edited from
// Admin through /api/teach/admin/glossary.

import { json } from '../../src/lib/server/http.ts';
import { publicGlossary } from '../../src/lib/server/glossary.ts';

export async function onRequestGet({ env }) {
  const res = json({ terms: await publicGlossary(env.DB) });
  res.headers.set('Cache-Control', 'public, max-age=300');
  return res;
}
