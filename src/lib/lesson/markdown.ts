// src/lib/lesson/markdown.ts
// Renders one slide's Markdown to HTML, in the browser (the builder now; teacher and student
// views). Same flavour as the /notes pages: GitHub-style Markdown, $...$ and $$...$$
// math with KaTeX, and the raw HTML the notes use for diagrams.
//
// Slides are written by teachers but shown on students' devices, so the HTML is sanitized:
// no scripts, no event handlers, no style attributes, links only to http(s), mailto or this site.
// KaTeX runs after the sanitizer so its own markup is kept.

import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeStringify from 'rehype-stringify';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { buildMatcher, getSiteGlossary, getSiteMatcher, mergeGlossaries, rehypeGlossary, siteGlossaryVersion, type GlossaryEntry, type Matcher } from '../glossary.ts';

/* Allow class="" on every allowed tag (the notes' diagrams are Tailwind classes), and nothing else
   beyond the default safe set. Tag-specific className rules are dropped so '*' decides. */
const attributes: Record<string, any[]> = {};
for (const [tag, list] of Object.entries(defaultSchema.attributes ?? {})) {
  attributes[tag] = (list as any[]).filter((a) => (Array.isArray(a) ? a[0] : a) !== 'className');
}
attributes['*'] = [...(attributes['*'] ?? []), 'className'];

const schema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'u', 'mark', 'small'],
  attributes,
  protocols: { ...defaultSchema.protocols, href: ['http', 'https', 'mailto'] }
};

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Markdown doesn't look inside raw HTML blocks, so math written there (the notes' tape diagrams:
 * <p>a) $x + 7 = 12$</p>) is marked up here the way remark-math would, for KaTeX to pick up.
 */
function remarkMathInHtml() {
  const MATH = /(^|[^\\])(\$\$([^$]+)\$\$|\$([^$\n]+)\$)/g;
  const walk = (node: any) => {
    if (node.type === 'html' && typeof node.value === 'string' && node.value.includes('$')) {
      node.value = node.value.replace(MATH, (_m: string, pre: string, _all: string, display?: string, inline?: string) =>
        display !== undefined
          ? `${pre}<pre><code class="language-math math-display">${escapeHtml(display)}</code></pre>`
          : `${pre}<code class="language-math math-inline">${escapeHtml(inline ?? '')}</code>`
      );
    }
    if (Array.isArray(node.children)) node.children.forEach(walk);
  };
  return (tree: any) => walk(tree);
}

const build = (matcher: Matcher | null) => {
  const p = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkMathInHtml)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeSanitize, schema as any)
    .use(rehypeKatex, { throwOnError: false, strict: false });
  // After sanitizing (so its spans are kept) and after KaTeX (whose markup it skips).
  if (matcher) p.use(rehypeGlossary, { matcher });
  return p.use(rehypeStringify);
};
const processor = build(null);
let siteProcessor = build(getSiteMatcher());
let seenSiteVersion = siteGlossaryVersion();
/** Processors for a layered dictionary (a lesson's own terms over the site's), by the layer's content. */
const layered = new Map<string, ReturnType<typeof build>>();

function processorFor(glossary: boolean | GlossaryEntry[] | undefined): { key: string; p: ReturnType<typeof build> } {
  if (!glossary) return { key: 'p', p: processor };
  if (glossary === true || glossary.length === 0) return { key: 'g', p: siteProcessor };
  const key = 'l' + JSON.stringify(glossary);
  let p = layered.get(key);
  if (!p) {
    if (layered.size > 20) layered.clear();
    p = build(buildMatcher(mergeGlossaries(getSiteGlossary(), glossary)));
    layered.set(key, p);
  }
  return { key, p };
}

const cache = new Map<string, string>();

/**
 * One slide's or question's Markdown as safe HTML. `glossary`: mark vocabulary for the dotted
 * underline (src/lib/glossary.ts): `true` for the site glossary, or a list of terms (a lesson's or
 * page's own) layered over it. Used for question text, instructions and slides; left off for answer
 * choices, card sort cards and grid cells, where a tap must select, not open a definition.
 */
export function renderMarkdown(md: string, opts: { glossary?: boolean | GlossaryEntry[] } = {}): string {
  // The site glossary was replaced (it loads after the page does): rebuild what depended on it.
  if (seenSiteVersion !== siteGlossaryVersion()) {
    seenSiteVersion = siteGlossaryVersion();
    siteProcessor = build(getSiteMatcher());
    layered.clear();
    cache.clear();
  }
  const { key: which, p } = processorFor(opts.glossary);
  const key = which + '|' + md;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let html: string;
  try {
    html = String(p.processSync(md));
  } catch {
    html = `<pre>${escapeHtml(md)}</pre>`;
  }
  if (cache.size > 200) cache.clear();
  cache.set(key, html);
  return html;
}
