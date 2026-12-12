# Master TODO

Things that need fixing or deciding. Add items as they turn up; tick them off in the PR that fixes
them. Tags: `ux`, `backend`, `docs`, `idea`. Nothing here is started until Brett says so.

## Found in the first review (2026-12-12)

- [ ] `ux` Replace raw Tailwind reds/greens (`text-red-400`, `text-emerald-400`, `bg-red-950`, ~30 uses) with the `--ok` / `--bad` tokens so light and dark both read correctly.
- [ ] `ux` Pick one small corner radius: `rounded-sm` and `rounded-2xs` both exist.
- [ ] `ux` Decide a tap-target rule (about 44px) for student screens and check it.
- [ ] `backend` Move `functions/api/leaderboard.js` and `live-test.js` onto the `json()` / `fail()` helpers in `src/lib/server/http.ts`.
- [ ] `backend` `leaderboard.js` returns 403 for "sign in"; other routes use 401. Pick one (the client may depend on `code: 'sign_in'`).
- [ ] `backend` Use `fail()` instead of inline `json({ error })` in the `_middleware.js` files.
- [ ] `backend` Decide an error-code convention (`code` only when the client must branch on it) and list the codes.
- [ ] `backend` Decide a logging convention (route name and error on 5xx, never request bodies).
- [ ] `backend` Consider TypeScript for routes (typed `context.data` and bodies). Larger change; discuss first.
- [ ] `backend` Low value: rename `functions/` (a Pages leftover) only as part of a router refactor.

## Ideas
