// src/lib/glossaryStore.svelte.ts
// Loads the site glossary (GET /api/glossary) once per page and hands it to the matcher. `rev`
// is reactive: a screen that renders lesson text reads siteGlossaryRev() inside its $derived, so
// the text is marked again when the glossary arrives. If the load fails nothing is marked from the
// site list (a lesson's own terms still work) and the next screen tries again.

import { setSiteGlossary, type GlossaryEntry } from './glossary.ts';

let rev = $state(0);
let loading: Promise<void> | null = null;
let loaded = false;

/** Changes when the site glossary is (re)loaded. Read it inside $derived to follow along. */
export const siteGlossaryRev = (): number => rev;

/** Starts the load if it hasn't happened (safe to call from every screen). */
export function loadSiteGlossary(): Promise<void> {
  if (loaded) return Promise.resolve();
  loading ??= (async () => {
    try {
      const res = await fetch('/api/glossary', { credentials: 'same-origin' });
      if (!res.ok) return;
      const data = (await res.json()) as { terms?: GlossaryEntry[] };
      if (!Array.isArray(data.terms)) return;
      setSiteGlossary(data.terms);
      loaded = true;
      rev++;
    } catch {
      // offline or the API isn't running: no site-wide vocabulary this time
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/** For the Admin screen after an edit: use the new list at once. */
export function useSiteGlossary(entries: GlossaryEntry[]): void {
  setSiteGlossary(entries);
  loaded = true;
  rev++;
}
