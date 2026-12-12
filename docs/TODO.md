# Master TODO

Things that need fixing, building or deciding, grouped by category. Add items as they turn up;
tick them off in the PR that does them. Nothing here is started until Brett says so.

Categories: **UX changes**, **Bugfixes**, **Back-end cleanup**, **Features**, **Docs and process**,
**Ideas (not yet decided)**. Put a new item under the closest one.

## UX changes
- [ ] Replace raw Tailwind reds/greens (`text-red-400`, `text-emerald-400`, `bg-red-950`, ~30 uses) with the `--ok` / `--bad` tokens so light and dark both read correctly.
- [ ] Pick one small corner radius: `rounded-sm` and `rounded-2xs` both exist.
- [ ] Decide a tap-target rule (about 44px) for student screens and check it.

## Bugfixes
- [ ] (none logged yet)

## Back-end cleanup
- [ ] Move `functions/api/leaderboard.js` and `live-test.js` onto the `json()` / `fail()` helpers in `src/lib/server/http.ts`.
- [ ] `leaderboard.js` returns 403 for "sign in"; other routes use 401. Pick one (the client may depend on `code: 'sign_in'`).
- [ ] Use `fail()` instead of inline `json({ error })` in the `_middleware.js` files.
- [ ] Decide an error-code convention (`code` only when the client must branch on it) and list the codes.
- [ ] Decide a logging convention (route name and error on 5xx, never request bodies).
- [ ] Consider TypeScript for routes (typed `context.data` and bodies). Larger change; discuss first.
- [ ] Low value: rename `functions/` (a Pages leftover) only as part of a router refactor.

## Features
- [ ] (none logged yet)

## Docs and process
- [ ] Add a "how it works now" page per feature under `docs/features/` as features are touched.

## Ideas (not yet decided)
- (none yet)
