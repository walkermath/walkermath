# Back-end conventions

Stack: Astro + Svelte 5, one Cloudflare Worker (`src/worker/`), D1 database, one Durable Object
for live rooms (`LessonRoom.ts`). API handlers live in `functions/api/` in the Pages Functions
style and are wired by an explicit table in `src/worker/router.ts`.

## Layers (keep them separate)
| Layer | Where | Does | Doesn't |
|---|---|---|---|
| Route | `functions/api/**` | Parse input, check auth/limits, call a server module, return `json()`/`fail()` | Hold SQL beyond trivial one-offs, or business rules |
| Server module | `src/lib/server/*.ts` | All SQL and business rules, one file per subject (classes, lessons, scores...) | Know about `Request`/`Response` |
| Pure logic | `src/lib/**` (not `server/`) | Rules shared with the browser (`classroom.ts`, `questions/`) | Touch the DB |
| Client | `src/lib/api.ts` + Svelte | `api()` fetch wrapper; throws `ApiError` | Re-implement server rules |

## Routes
- Header comment lists method -> response shape, as in `classes/index.js`. Keep it accurate.
- Export `onRequestGet/Post/Put/Delete`. Auth lives in the folder's `_middleware.js` (`teach/`, `class/`); routes read `data.teacher` / the class session, never re-check cookies.
- Writes are Origin-checked (`isAllowedOrigin`) in middleware.
- Success: `json(data, status)`, with `201` on create. Failure: `fail('Plain sentence.', status)`; the client shows `error` verbatim, so write it for the user.
- Bodies: `readJson(request, maxBytes)`; validate and clean every field with helpers from `src/lib/` before use. Cap list sizes (e.g. `MAX_CLASSES`).
- Every new file in `functions/` gets a line in `router.ts` (`test-router.mjs` enforces it).

## Data
- **Migrations:** next number in `migrations/`, never edit an applied one, idempotent where possible (`IF NOT EXISTS`). Production runs the migration *before* the code using it deploys. Write the PR so it says which migration to run and in what order.
- IDs from `newId()`; timestamps are `Date.now()` ms integers in `*_at` columns.
- Bind every value (`?1`, `?2`); never build SQL with string concatenation of input.
- D1 limit of 100 bound values: pass id lists as `IN (SELECT value FROM json_each(?n))`.
- Every query on teacher data filters by `teacher_id` (use `ownedClass`-style helpers) so one teacher can't reach another's rows.

## Privacy and security (non-negotiable, from CLAUDE.md)
- No student names, PINs or IPs stored. Students are aliases. PINs are hashed (`crypto.ts`).
- Answer keys stay on the server: modules go through `splitModule` / `publicModule` before reaching a student. Any new module field must be classified public or key.
- AI scoring stays off; if ever on, only answer text is sent.
- Rate-limit anything a student or anonymous visitor can hit (`rateLimit.ts`).

## Tests
- A test script per feature in `scripts/test-*.mjs`, run by `npm test` (node's test runner, no framework).
- New rule/logic -> test it. New route -> add to the router test; API behavior to `test-lessons-api.mjs` style.
- `test-glossary-render` fails in the cloud workspace only (no `rehype-katex`).

## Inconsistencies found (for Brett to decide)
1. **Mixed response helpers.** `leaderboard.js` and `live-test.js` build responses by hand (`new Response(JSON.stringify(...))`, a local `json`) and `leaderboard.js` returns `403` for "sign in" (the others use `401`) with an extra `code`. Suggest moving them onto `http.ts` helpers.
2. **Inline error JSON in middleware** (`json({ error: 'Not signed in.' }, 401)`) instead of `fail()`. Harmless, but pick one.
3. **Routes are `.js`, server modules `.ts`.** Routes import `.ts` with explicit extensions. Converting routes to TypeScript would give typed `context.data` and request bodies; a larger change, worth discussing.
4. **No documented error-code convention.** Only the string `error` is guaranteed; some routes add `code`. Proposal: add `code` only when the client must branch on it, and list codes in docs.
5. **Folder name `functions/`** is a Pages leftover (README notes it). Renaming touches many imports; low value, leave unless doing a router refactor.
6. **No documented logging/observability convention.** Proposal: log `console.error` with route name + error on 5xx only, never request bodies (privacy).
