# Decisions log

Newest first. One line each: date, decision, who, link.

- 2026-12-12: "Sign in" is always `401`; `403` is only for a bad origin or a signed-in user who isn't allowed. The closed public leaderboard POST now returns `401` (keeps `code: 'sign_in'`; no client reads it). All `functions/api` handlers and middleware use `json()`/`fail()` from `http.ts`. (Closes #22, #23, #24)
- 2026-12-12: Docs live in `docs/` with `guidelines/` (UX, back-end), `design/` (per feature), `backlog.md`. (Brett)
- 2026-12-12: The to-do list is GitHub Issues with labels, not a file, so changing it needs no PR. (Brett)
