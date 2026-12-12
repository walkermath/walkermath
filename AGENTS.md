# walkerMath: notes for Claude (and other coding agents)

`CLAUDE.md` is a link to this file. Start with `README.md` (how to run it, where things are) and
`docs/design/` (how each feature was planned). Brett, the owner, is a high school math teacher.

## How Brett works
- **Ask before any big code change.** Describe the plan and wait for a go-ahead.
- **Never push to master.** Every change goes on a feature branch and comes back as a pull
  request. Brett reviews and merges each one himself.
- **One PR per feature.** Several commits inside it are fine.
- **Only open a PR when asked.** "Just branch" means push the branch and stop.
- When Brett pauses mid-thought, wait until he asks something or says he's finished.

## Read first
- UI work: `docs/guidelines/ux.md`. API or database work: `docs/guidelines/backend.md`.
- Update or add the feature's doc in the same PR. Known problems and ideas go in GitHub
  Issues, not a file (`docs/backlog.md`); a PR that finishes one says `Closes #N`.
- Docs index: `docs/README.md`.

## Rules for the site
- **Say "score", never "grade",** anywhere people read it. Scores here are not a school record.
  Code names like `gradeAnswer` and `Grade` are left as they are.
- **AI scoring stays off.** Only an answer's text is ever sent, never student information.
- **No student names, PINs or IP addresses** are stored anywhere. Students sign in with
  generated aliases.
- **Answer keys stay on the server.** They're split out of modules before anything reaches a
  student (`splitModule`, `publicModule`).

## Working on the code
- Run the site with `npm start` (http://localhost:8787). `astro dev` alone has no API.
- Run `npm test` before every PR. `test-glossary-render` fails in the cloud workspace (no
  `rehype-katex` there); everywhere else it should pass.
- Svelte can't be compiled in the cloud workspace, so screens are checked in Brett's local
  `npm run build`. Say so when a change touches screens.
- **Migrations** are numbered files in `migrations/`, run by hand with wrangler, never edited
  after they're applied. A new one should be safe to run twice where possible. Production needs
  it run before the code that uses it is deployed.
- Every API route is listed in `src/worker/router.ts`; `scripts/test-router.mjs` checks each
  file in `functions/` is routed.
- D1 allows at most 100 bound values per query: pass id lists with
  `IN (SELECT value FROM json_each(?n))`.
- Teacher pages are static Astro shells around `TeachApp.svelte`; deeper views use query
  parameters (`?course=`, `?unit=`, `?lesson=`).

## Astro docs
https://docs.astro.build
