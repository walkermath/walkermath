// src/lib/server/glossary.ts
// The site-wide glossary (table glossary_terms): the dotted-underline vocabulary every lesson
// screen can mark. Read by everyone (GET /api/glossary), edited only by admins
// (/api/teach/admin/glossary). All SQL lives here; routes only parse input and call these.

import { TERMS, clean, cleanAlso, termId } from '../lesson/terms.ts';
import type { GlossaryEntry } from '../glossary.ts';

export const MAX_GLOSSARY_TERMS = 500;
export const SUBJECT_MAX = 40;
export const DEFAULT_SUBJECT = 'general';

export interface GlossaryRow extends GlossaryEntry {
  subject: string;
  updatedAt: number;
}

/** What an admin may set on one term. */
export interface GlossaryInput {
  term: string;
  also: string[];
  def: string;
  subject: string;
}

/** A subject label as stored: one short line, lower case so "Algebra" and "algebra" group together. */
export const cleanSubject = (v: unknown): string => clean(v, SUBJECT_MAX).toLowerCase() || DEFAULT_SUBJECT;

/**
 * Checks and cleans an admin's input. A string is the error to show. Fields left out (undefined)
 * keep the values in `base` (the existing term, when editing).
 */
export function cleanGlossaryInput(body: Record<string, any>, base?: GlossaryInput): GlossaryInput | string {
  const term = body.term === undefined && base ? base.term : clean(body.term, TERMS.term);
  const def = body.def === undefined && base ? base.def : clean(body.def, TERMS.def);
  if (!term || !termId(term)) return 'Give the term a word or two to match.';
  if (!def) return 'Give the term a definition.';
  const also = body.also === undefined && base ? base.also : cleanAlso(body.also, term);
  const subject = body.subject === undefined && base ? base.subject : cleanSubject(body.subject);
  return { term, also, def, subject };
}

const parseAlso = (json: unknown): string[] => {
  try {
    const v = JSON.parse(String(json));
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

const toRow = (r: any): GlossaryRow => ({
  id: r.id,
  term: r.term,
  also: parseAlso(r.also_json),
  def: r.def,
  subject: r.subject,
  updatedAt: Number(r.updated_at)
});

/** Every term, grouped by subject and then alphabetical. */
export async function listGlossary(db: any): Promise<GlossaryRow[]> {
  const { results } = await db
    .prepare('SELECT id, term, also_json, def, subject, updated_at FROM glossary_terms ORDER BY subject COLLATE NOCASE, term COLLATE NOCASE')
    .all();
  return results.map(toRow);
}

/** The list students' screens use: just what the matcher needs. */
export async function publicGlossary(db: any): Promise<GlossaryEntry[]> {
  return (await listGlossary(db)).map(({ id, term, also, def }) => (also?.length ? { id, term, also, def } : { id, term, def }));
}

export async function findTerm(db: any, id: string): Promise<GlossaryRow | null> {
  const r = await db.prepare('SELECT id, term, also_json, def, subject, updated_at FROM glossary_terms WHERE id = ?1').bind(id).first();
  return r ? toRow(r) : null;
}

export type AddResult = { row: GlossaryRow } | { error: string; status: number };

/** Adds a term; its id comes from its words. */
export async function addTerm(db: any, input: GlossaryInput): Promise<AddResult> {
  const id = termId(input.term);
  if (await findTerm(db, id)) return { error: 'That term is already in the glossary.', status: 409 };
  const { n } = await db.prepare('SELECT COUNT(*) AS n FROM glossary_terms').first();
  if (n >= MAX_GLOSSARY_TERMS) return { error: 'The glossary is full.', status: 400 };
  await db
    .prepare('INSERT INTO glossary_terms (id, term, also_json, def, subject, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(id, input.term, JSON.stringify(input.also), input.def, input.subject, Date.now())
    .run();
  return { row: (await findTerm(db, id))! };
}

/** Changes a term. Its id never changes, so lessons and links that name it keep working. */
export async function updateTerm(db: any, id: string, input: GlossaryInput): Promise<void> {
  await db
    .prepare('UPDATE glossary_terms SET term = ?2, also_json = ?3, def = ?4, subject = ?5, updated_at = ?6 WHERE id = ?1')
    .bind(id, input.term, JSON.stringify(input.also), input.def, input.subject, Date.now())
    .run();
}

/** Deletes a term for good. Returns false if there was none. */
export async function deleteTerm(db: any, id: string): Promise<boolean> {
  const r = await db.prepare('DELETE FROM glossary_terms WHERE id = ?1').bind(id).run();
  return Number(r?.meta?.changes ?? 0) > 0;
}

export const inputOf = (r: GlossaryRow): GlossaryInput => ({ term: r.term, also: r.also ?? [], def: r.def, subject: r.subject });
