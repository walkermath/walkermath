// src/lib/glossary.ts
// Vocabulary for the dotted underlines. Definitions come in LAYERS, most specific first:
//   lesson terms (a teacher's own, saved with the lesson)  >  page terms (a notes page, app or game)
//   >  this site glossary. mergeGlossaries() combines layers; a more specific entry with the same id
//   replaces the less specific one completely.
//
// How it shows up:
//   - rehypeGlossary() runs inside renderMarkdown (src/lib/lesson/markdown.ts) when a screen asks for
//     it. It wraps the first match of each term in a fragment as
//       <span class="gloss" data-gloss="id" data-term="Term" data-def="definition">
//     so the word CARRIES its definition. Anything can write that span by hand (a Svelte <Term>, an
//     .mdx note): the popover does not care where the definition came from.
//   - The site-wide script in HelpTools.astro underlines only the FIRST of each id on the screen
//     (class "gloss-on"), makes it tappable, and opens the definition in a small popover.
//   - Pages without that script (the projector) show the words as plain text.
//
// Matching is whole-word and ignores case. `also` lists other forms (plurals, abbreviations).
// Code, math (KaTeX), links and buttons are never touched.

export interface GlossaryEntry {
  id: string;
  term: string;
  also?: string[];
  def: string;
}

// The site glossary is NOT in this file: it lives in the database (table glossary_terms), is edited
// from Admin, and is read from /api/glossary. Screens call setSiteGlossary() with what they load
// (src/lib/glossaryStore.svelte.ts). Until then the site list is empty, so only a lesson's own
// terms are marked; nothing breaks if the list can't be loaded.
let siteEntries: GlossaryEntry[] = [];
let siteById = new Map<string, GlossaryEntry>();
let siteVersion = 0;

export const glossaryEntry = (id: string | null | undefined): GlossaryEntry | undefined => (id ? siteById.get(id) : undefined);

/** Layers of entries, least specific first: a later entry with the same id replaces an earlier one. */
export function mergeGlossaries(...layers: (GlossaryEntry[] | undefined)[]): GlossaryEntry[] {
  const merged = new Map<string, GlossaryEntry>();
  for (const layer of layers) for (const e of layer ?? []) merged.set(e.id, e);
  return [...merged.values()];
}

/* ---------------- matching ---------------- */

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Everything needed to find one dictionary's terms in text. Build once per dictionary. */
export interface Matcher {
  entries: Map<string, GlossaryEntry>;
  forms: { text: string; id: string }[];
  formId: Map<string, string>;
  caseSensitive: Set<string>;
  re: RegExp | null;
}

export function buildMatcher(entries: GlossaryEntry[]): Matcher {
  const usable = entries.filter((e) => e.id && e.term.trim() && e.def.trim());
  // Every written form, longest first (so "like terms" wins over "term"), mapped to its entry id.
  const forms = usable
    .flatMap((e) => [e.term, ...(e.also ?? [])].filter((t) => t.trim()).map((text) => ({ text, id: e.id })))
    .sort((a, b) => b.text.length - a.text.length);
  // Whole words: not inside another word, and not glued to a hyphenated word ("re-sample"). Group 1
  // is the character before (or the start), group 2 the term. No lookbehind: older iPad Safari can't
  // parse it, and a regex that fails to load would break every lesson's text.
  const re = forms.length
    ? new RegExp(`(^|[^\\p{L}\\p{N}_-])(${forms.map((f) => escapeRe(f.text)).join('|')})(?![\\p{L}\\p{N}_-])`, 'giu')
    : null;
  return {
    entries: new Map(usable.map((e) => [e.id, e])),
    forms,
    formId: new Map(forms.map((f) => [f.text.toLowerCase(), f.id])),
    // Short all-capitals forms (GCF, LCM, SD) match only as written, so "sd" inside a word is left alone.
    caseSensitive: new Set(forms.filter((f) => f.text.length <= 4 && f.text === f.text.toUpperCase()).map((f) => f.text)),
    re
  };
}

let siteMatcher: Matcher = buildMatcher([]);

/** Replaces the site-wide dictionary. Bumps the version so renderers drop what they cached. */
export function setSiteGlossary(entries: GlossaryEntry[]): void {
  siteEntries = entries;
  siteById = new Map(entries.map((e) => [e.id, e]));
  siteMatcher = buildMatcher(entries);
  siteVersion++;
}
/** The site-wide terms (a copy of the list is not made: treat it as read-only). */
export const getSiteGlossary = (): GlossaryEntry[] => siteEntries;
/** The site glossary's matcher. */
export const getSiteMatcher = (): Matcher => siteMatcher;
/** Changes every time setSiteGlossary runs. */
export const siteGlossaryVersion = (): number => siteVersion;

/** Elements whose text is never searched. */
const SKIP_TAGS = new Set(['code', 'pre', 'a', 'button', 'script', 'style', 'kbd', 'samp', 'svg', 'math', 'input', 'textarea', 'select', 'label']);
const skipByClass = (cls: unknown) =>
  Array.isArray(cls) && cls.some((c) => typeof c === 'string' && (c.startsWith('katex') || c === 'gloss' || c.startsWith('math')));

type HNode = { type: string; tagName?: string; value?: string; properties?: Record<string, any>; children?: HNode[] };

/**
 * Splits one text value into text and glossary spans. `used` holds entry ids already wrapped in this
 * fragment; each id is wrapped at most once per fragment.
 */
export function splitText(value: string, used: Set<string>, matcher: Matcher = siteMatcher): HNode[] | null {
  const re = matcher.re;
  if (!re) return null;
  const out: HNode[] = [];
  let last = 0;
  let changed = false;
  re.lastIndex = 0;
  for (let m = re.exec(value); m; m = re.exec(value)) {
    const text = m[2];
    const start = m.index + m[1].length;
    // The character before was consumed: step back so a term right after this one can still match.
    re.lastIndex = start + text.length;
    const id = matcher.formId.get(text.toLowerCase());
    const entry = id ? matcher.entries.get(id) : undefined;
    if (!id || !entry || used.has(id)) continue;
    const exact = matcher.forms.find((f) => f.text.toLowerCase() === text.toLowerCase())?.text ?? text;
    if (matcher.caseSensitive.has(exact) && text !== exact) continue;
    used.add(id);
    changed = true;
    if (start > last) out.push({ type: 'text', value: value.slice(last, start) });
    out.push({
      type: 'element',
      tagName: 'span',
      properties: { className: ['gloss'], dataGloss: id, dataTerm: entry.term, dataDef: entry.def },
      children: [{ type: 'text', value: text }]
    });
    last = start + text.length;
  }
  if (!changed) return null;
  if (last < value.length) out.push({ type: 'text', value: value.slice(last) });
  return out;
}

/** Walks a HAST tree and wraps glossary terms in place. Exported for tests. */
export function markGlossary(tree: HNode, used: Set<string> = new Set(), matcher: Matcher = siteMatcher): HNode {
  const walk = (node: HNode) => {
    if (!node.children) return;
    const next: HNode[] = [];
    for (const child of node.children) {
      if (child.type === 'text' && typeof child.value === 'string') {
        const parts = splitText(child.value, used, matcher);
        if (parts) next.push(...parts);
        else next.push(child);
        continue;
      }
      if (child.type === 'element' && (SKIP_TAGS.has(child.tagName ?? '') || skipByClass(child.properties?.className))) {
        next.push(child);
        continue;
      }
      walk(child);
      next.push(child);
    }
    node.children = next;
  };
  walk(tree);
  return tree;
}

/** The rehype plugin for renderMarkdown. Runs after sanitizing, so its spans are kept. */
export function rehypeGlossary(options?: { matcher?: Matcher }) {
  const matcher = options?.matcher ?? siteMatcher;
  return (tree: any) => {
    markGlossary(tree as HNode, new Set(), matcher);
  };
}
