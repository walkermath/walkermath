// functions/api/teach/documents/[docId].js
//   GET                               -> { document }
//   PATCH { title?, body?, visible? } -> { document }
//   DELETE                            -> { ok }

import { fail, json, readJson } from '../../../../src/lib/server/http.ts';
import { cleanDocument, deleteDocument, ownedDocument, updateDocument } from '../../../../src/lib/server/courses.ts';

export async function onRequestGet({ env, data, params }) {
  const d = await ownedDocument(env.DB, data.teacher.id, params.docId);
  return d ? json({ document: d }) : fail('Document not found.', 404);
}

export async function onRequestPatch({ request, env, data, params }) {
  const d = await ownedDocument(env.DB, data.teacher.id, params.docId);
  if (!d) return fail('Document not found.', 404);
  const body = await readJson(request, 200_000);
  if (!body) return fail('Invalid request.');
  const patch = cleanDocument(body, true);
  if (typeof patch === 'string') return fail(patch);
  await updateDocument(env.DB, d.id, patch);
  return json({ document: await ownedDocument(env.DB, data.teacher.id, d.id) });
}

export async function onRequestDelete({ env, data, params }) {
  const d = await ownedDocument(env.DB, data.teacher.id, params.docId);
  if (!d) return fail('Document not found.', 404);
  await deleteDocument(env.DB, d.id);
  return json({ ok: true });
}
