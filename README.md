# walkerMath

walkermath.com: math notes, practice games (the Coliseum), statistics apps, and a live lesson
system that lets a teacher run a timed lesson and students follow along on their own devices.

Astro and Svelte 5, served as one Cloudflare Worker with a D1 database and a Durable Object for
live lesson rooms.

## Run it

Needs Node 22.12 or newer.

```sh
npm install
npm start      # build, then run the site and its API at http://localhost:8787
npm test       # every test in scripts/
```

Open the site as `http://localhost:8787`, not `127.0.0.1`: Google sign-in is tied to the host
name. `npm run dev` runs only the Astro pages, without the API, so sign-in and lessons won't work
there.

First-time setup (Google sign-in, settings, the local database): [docs/lessons-setup.md](docs/lessons-setup.md).
Settings go in `.dev.vars`; copy `.dev.vars.example` to start.

## Database

`migrations/` builds the whole database. Run the files in order, starting with `0000`, using
`npx wrangler d1 execute walkermath-leaderboards --local --file migrations/<file>` (then
`--remote` for production). Each is run once, by hand.

## Where things are

| Folder | Holds |
|---|---|
| `src/pages/` | every page. `teach/` is the teacher side, `class/` the student side |
| `src/components/` | Svelte screens: `teach/`, `class/`, `live/` (lessons in progress), `questions/`, `coliseum/`, `apps/` |
| `src/lib/` | shared logic: `lesson/`, `questions/`, `server/` (database code), `coliseum/` (game generators), `tape/` (tape diagrams), `stats/`, `teach/` |
| `src/content/` | notes, Coliseum and app pages as `.mdx` |
| `src/worker/` | the Worker: the `/api` route table and the live lesson room |
| `functions/api/` | one file per API route (the name is left over from Cloudflare Pages) |
| `migrations/` | database changes, in order |
| `scripts/` | tests |
| `docs/` | setup, and `design/` for how each feature was planned and built |

## Design notes

- [Site structure](docs/design/site-structure.md): Calendar, Classes, Curriculum; courses, units and the calendar
- [Question handler](docs/design/question-handler.md): question kinds and the editor
- [Scoring after class](docs/design/scoring.md): points, overrides, release, AI suggestions (off)
- [Lesson flow and UI](docs/design/lesson-flow-and-ui.md): early join, auto-start, checklist, tooltips
