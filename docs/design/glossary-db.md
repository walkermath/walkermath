# Site glossary in the database

Status: built (issue #29). Brett's choices: admin-only editing, terms grouped by subject, deleted
terms are deleted for good, and the simplest approach that adds no new failure modes.

## What it does
The dotted-underline vocabulary used to be a list in `src/lib/glossary.ts`, so a new term meant a
deploy. It now lives in the table `glossary_terms` and is edited at Admin → [glossary].

## Data
`migrations/0022_glossary.sql`: `id` (slug from the words; never changes), `term`, `also_json`
(other written forms), `def`, `subject` (groups the Admin list), `updated_at`. The migration
seeds the original 35 terms with `INSERT OR IGNORE`, so a re-run never overwrites an edit. The seed
list is also `src/lib/glossarySeed.ts`, used as the tests' sample dictionary; changing it does not
change the live site. Run the migration before the code deploys.

## API
- `GET /api/glossary` public (students need it), no personal data, so not rate-limited; browsers
  may keep it 5 minutes. Returns `{ terms: [{ id, term, also?, def }] }`.
- `GET / POST / PATCH / DELETE /api/teach/admin/glossary`, admin only. The id comes from the words
  on create; edits keep it. Limits: 500 terms, term 60 characters, definition 300, 5 extra forms.
- SQL and rules are in `src/lib/server/glossary.ts`.

## How screens use it
- `setSiteGlossary()` (in `glossary.ts`) replaces the site list and rebuilds the matcher.
- `glossaryStore.svelte.ts` fetches `/api/glossary` once per page. `SlideView` and `LiveModule` call
  `useSiteGlossaryLoad()`; `glossaryFor()` reads a reactive revision, so text is marked again when
  the list arrives. `renderMarkdown` drops its cached output when the list changes.
- If the fetch fails, only the site-wide underlines are missing; a lesson's own terms still work.
- Layers are unchanged: lesson terms, then page terms, then the site glossary.

## Admin screen
`GlossaryAdmin.svelte`: add/edit form, terms grouped by subject, [delete] with a confirm, and a
"try it" box that shows how a sample sentence is underlined.

## Not done
- Teachers can't edit the site list (by choice); they use lesson terms.
- Renaming a term's id.
