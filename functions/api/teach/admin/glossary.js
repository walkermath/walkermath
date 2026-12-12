// functions/api/teach/admin/glossary.js
// The site glossary, for admins only (ADMIN_EMAIL).
//
//   GET                                       -> { terms: [{ id, term, also, def, subject, updatedAt }], subjects }
//   POST   { term, also?, def, subject? }     -> { term }   add (the id comes from the words)
//   PATCH  { id, term?, also?, def?, subject? } -> { term } change (the id stays)
//   DELETE ?id=                               -> { ok }     delete for good
//
// Everyone's screens read the list from GET /api/glossary.

import { fail, json, readJson } from '../../../../src/lib/server/http.ts';
import {
  addTerm,
  cleanGlossaryInput,
  deleteTerm,
  findTerm,
  inputOf,
  listGlossary,
  updateTerm
} from '../../../../src/lib/server/glossary.ts';

const forbidden = () => fail('Only an admin can edit the glossary.', 403);

export async function onRequestGet({ env, data }) {
  if (!data.teacher.isAdmin) return forbidden();
  const terms = await listGlossary(env.DB);
  return json({ terms, subjects: [...new Set(terms.map((t) => t.subject))] });
}

export async function onRequestPost({ request, env, data }) {
  if (!data.teacher.isAdmin) return forbidden();
  const body = await readJson(request);
  if (!body) return fail('Invalid request.');
  const input = cleanGlossaryInput(body);
  if (typeof input === 'string') return fail(input);
  const result = await addTerm(env.DB, input);
  if ('error' in result) return fail(result.error, result.status);
  return json({ term: result.row }, 201);
}

export async function onRequestPatch({ request, env, data }) {
  if (!data.teacher.isAdmin) return forbidden();
  const body = await readJson(request);
  if (!body) return fail('Invalid request.');
  const current = typeof body.id === 'string' ? await findTerm(env.DB, body.id) : null;
  if (!current) return fail('Not found.', 404);
  const input = cleanGlossaryInput(body, inputOf(current));
  if (typeof input === 'string') return fail(input);
  await updateTerm(env.DB, current.id, input);
  return json({ term: await findTerm(env.DB, current.id) });
}

export async function onRequestDelete({ request, env, data }) {
  if (!data.teacher.isAdmin) return forbidden();
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!(await deleteTerm(env.DB, id))) return fail('Not found.', 404);
  return json({ ok: true });
}
