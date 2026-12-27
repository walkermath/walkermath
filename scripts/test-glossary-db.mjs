// scripts/test-glossary-db.mjs
// The database-backed site glossary: migration 0022 matches the starting list, the public and admin
// routes, and the rules for cleaning an admin's input. Uses node:sqlite as a stand-in for D1.
//   npm run test:glossary-db

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLOSSARY_SEED } from '../src/lib/glossarySeed.ts';
import * as publicRoute from '../functions/api/glossary.js';
import * as adminRoute from '../functions/api/teach/admin/glossary.js';
import { MAX_GLOSSARY_TERMS, cleanGlossaryInput } from '../src/lib/server/glossary.ts';

// fileURLToPath, not URL.pathname: on Windows the latter gives "/C:/..." and breaks the path.
const repo = fileURLToPath(new URL('..', import.meta.url));

function makeD1() {
  const sql = new DatabaseSync(':memory:');
  for (const f of readdirSync(join(repo, 'migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    sql.exec(readFileSync(join(repo, 'migrations', f), 'utf8'));
  }
  const stmt = (text, args = []) => ({
    bind: (...a) => stmt(text, a),
    async first() { return sql.prepare(text).all(...args)[0] ?? null; },
    async all() { return { results: sql.prepare(text).all(...args) }; },
    async run() { const r = sql.prepare(text).run(...args); return { meta: { changes: Number(r.changes) } }; }
  });
  return { sql, prepare: (t) => stmt(t) };
}

const env = { DB: makeD1() };
const admin = { teacher: { isAdmin: true } };
const notAdmin = { teacher: { isAdmin: false } };
const req = (method, body, query = '') =>
  new Request('http://localhost:8787/api/teach/admin/glossary' + query, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body)
  });

test('migration 0022 seeds exactly the starting list, and is safe to run twice', () => {
  const rows = env.DB.sql.prepare('SELECT * FROM glossary_terms').all();
  assert.equal(rows.length, GLOSSARY_SEED.length);
  for (const e of GLOSSARY_SEED) {
    const r = rows.find((x) => x.id === e.id);
    assert.ok(r, e.id);
    assert.equal(r.term, e.term);
    assert.equal(r.def, e.def);
    assert.equal(r.subject, e.subject);
    assert.deepEqual(JSON.parse(r.also_json), e.also ?? []);
  }
  env.DB.sql.prepare("UPDATE glossary_terms SET def = 'edited' WHERE id = 'slope'").run();
  env.DB.sql.exec(readFileSync(join(repo, 'migrations', '0022_glossary.sql'), 'utf8'));
  assert.equal(env.DB.sql.prepare('SELECT COUNT(*) n FROM glossary_terms').get().n, GLOSSARY_SEED.length);
  assert.equal(env.DB.sql.prepare("SELECT def FROM glossary_terms WHERE id = 'slope'").get().def, 'edited', 're-run keeps edits');
});

test('GET /api/glossary is public, cacheable, and only carries what the matcher needs', async () => {
  const res = await publicRoute.onRequestGet({ env });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('Cache-Control'), /max-age=\d+/);
  const { terms } = await res.json();
  assert.equal(terms.length, GLOSSARY_SEED.length);
  assert.deepEqual(Object.keys(terms.find((t) => t.id === 'slope')).sort(), ['def', 'id', 'term']);
  assert.deepEqual(Object.keys(terms.find((t) => t.id === 'mean')).sort(), ['def', 'id', 'term']);
  assert.deepEqual(Object.keys(terms.find((t) => t.id === 'variable')).sort(), ['also', 'def', 'id', 'term']);
});

test('only an admin may read or change the admin list', async () => {
  for (const [fn, r] of [
    [adminRoute.onRequestGet, req('GET')],
    [adminRoute.onRequestPost, req('POST', { term: 'x', def: 'y' })],
    [adminRoute.onRequestPatch, req('PATCH', { id: 'slope', def: 'y' })],
    [adminRoute.onRequestDelete, req('DELETE', undefined, '?id=slope')]
  ]) {
    assert.equal((await fn({ request: r, env, data: notAdmin })).status, 403);
  }
});

test('admin adds, edits and deletes a term', async () => {
  let res = await adminRoute.onRequestPost({ request: req('POST', { term: ' Leading  Coefficient ', also: 'leading coefficients', def: 'The number in front.', subject: 'Algebra' }), env, data: admin });
  assert.equal(res.status, 201);
  const { term } = await res.json();
  assert.equal(term.id, 'leading-coefficient');
  assert.deepEqual(term.also, ['leading coefficients']);
  assert.equal(term.subject, 'algebra');

  res = await adminRoute.onRequestPost({ request: req('POST', { term: 'leading coefficient', def: 'dup' }), env, data: admin });
  assert.equal(res.status, 409);

  res = await adminRoute.onRequestPatch({ request: req('PATCH', { id: 'leading-coefficient', def: 'The number multiplying the highest power.' }), env, data: admin });
  const patched = (await res.json()).term;
  assert.equal(patched.def, 'The number multiplying the highest power.');
  assert.equal(patched.term, 'Leading Coefficient');
  assert.equal(patched.subject, 'algebra', 'fields left out are kept');
  assert.equal(patched.id, 'leading-coefficient', 'the id never changes');

  res = await adminRoute.onRequestPatch({ request: req('PATCH', { id: 'nope', def: 'x' }), env, data: admin });
  assert.equal(res.status, 404);

  const list = await (await adminRoute.onRequestGet({ env, data: admin })).json();
  assert.ok(list.subjects.includes('algebra') && list.subjects.includes('statistics'));
  // grouped by subject, then alphabetical
  const order = list.terms.map((t) => `${t.subject}/${t.term.toLowerCase()}`);
  assert.deepEqual(order, [...order].sort());

  res = await adminRoute.onRequestDelete({ request: req('DELETE', undefined, '?id=leading-coefficient'), env, data: admin });
  assert.equal(res.status, 200);
  assert.equal(env.DB.sql.prepare("SELECT COUNT(*) n FROM glossary_terms WHERE id = 'leading-coefficient'").get().n, 0);
  res = await adminRoute.onRequestDelete({ request: req('DELETE', undefined, '?id=leading-coefficient'), env, data: admin });
  assert.equal(res.status, 404);
});

test('input is cleaned, and required fields are required', () => {
  assert.equal(typeof cleanGlossaryInput({ term: '', def: 'x' }), 'string');
  assert.equal(typeof cleanGlossaryInput({ term: '$$', def: 'x' }), 'string');
  assert.equal(typeof cleanGlossaryInput({ term: 'slope', def: '  ' }), 'string');
  const ok = cleanGlossaryInput({ term: 'slope', def: 'steep\n\n ness', also: ['Slope', 'slopes'] });
  assert.deepEqual(ok, { term: 'slope', also: ['slopes'], def: 'steep ness', subject: 'general' });
});

test('the glossary has a size cap', async () => {
  const db = makeD1();
  const n = db.sql.prepare('SELECT COUNT(*) n FROM glossary_terms').get().n;
  const ins = db.sql.prepare("INSERT INTO glossary_terms (id, term, also_json, def, subject, updated_at) VALUES (?, ?, '[]', 'd', 'x', 0)");
  for (let i = n; i < MAX_GLOSSARY_TERMS; i++) ins.run(`t${i}`, `t${i}`);
  const res = await adminRoute.onRequestPost({ request: req('POST', { term: 'one more', def: 'd' }), env: { DB: db }, data: admin });
  assert.equal(res.status, 400);
});
