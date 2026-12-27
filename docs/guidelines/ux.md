# UX guidelines

Grounded in what the site does today. Items marked **(new)** are proposals; everything else
describes existing practice so new work matches it.

## Audiences and settings
- **Teacher** (`/teach`): works at a desk, often mid-lesson. Dense is OK; speed and clarity matter.
- **Student** (`/class`): phone or Chromebook, often in a hurry. Big tap targets, minimal text.
- **Projector** (live lessons): plain words only. Help/vocabulary marks are hidden there (`.help-text`, `.gloss-on`).
- **Public pages** (notes, Coliseum, apps): anyone, no sign-in.

## Words
- Say **score**, never **grade**, in anything people read. Code names (`gradeAnswer`) stay.
- No student names, PINs or IPs shown or stored. Students are always their generated alias.
- Error and empty states say what to do next ("Give the class a name."), in a short sentence with a period, no jargon.
- Math is typeset with KaTeX; never type math as plain text.

## Look
- **Colors come from the tokens** in `src/styles/global.css` (`--bg-primary`, `--bg-surface`, `--text-primary`, `--text-muted`, `--border-color`, `--line`, `--accent`, `--ok/--bad/--warn` and their `-bg`, `--ink-*`). Use `var(--token)`; every token has a light and dark value, so a screen using tokens gets dark mode free.
- Use `--line` for boxes people must find and click (fields, tiles, panels); `--border-color` for quiet dividers.
- Right/wrong/caution use `--ok`, `--bad`, `--warn` (not raw Tailwind greens/reds). **(new)** See inconsistencies below.
- Body font is monospace (Courier New). Keep it; it is the site's identity.
- Corners: `rounded-md` is the default (47 uses); `rounded-sm`/`rounded-2xs` for small chips; `rounded-full` only for avatars/pills. **(new)** Don't add other radii.
- Tailwind utility classes in components; shared styling goes in `global.css` only when 3+ places need it.

## Behavior
- **Light and dark** both work, always. Check both before calling a screen done.
- **Help is opt-in:** explanatory text gets `.help-text` (shown only when [?] is on). Don't put tutorials in always-visible text.
- **Vocabulary** terms come from the site glossary in the database (matching in `src/lib/glossary.ts`; first use per screen only). Screens that render lesson text call `useSiteGlossaryLoad()` and pass `glossaryFor(...)` to `renderMarkdown`.
- **Destructive actions** (delete class, remove alias, reset PIN) need a confirm step and say what will be lost.
- **Saving:** show saved/failed state; never silently drop an edit. Failed API calls surface the server's `error` string (`ApiError.message`).
- **Live lessons:** student actions give instant local feedback, then confirm from the room. A dropped connection shows a visible reconnecting state.
- **Keyboard and touch:** every control reachable by keyboard with a visible focus ring; tap targets about 44px on student screens **(new: not currently checked anywhere)**.
- **Scores** are never presented as a school record or gradebook; no running totals across lessons.

## Layout and navigation
- Teacher nav is Calendar, Classes, Curriculum (see `docs/design/site-structure.md`). Deeper views use query parameters (`?course=`, `?unit=`, `?lesson=`), not new top-level pages.
- Every new screen: reachable from a visible link, has a back path, has an empty state.

## Before a UI change ships
1. Light + dark, phone width + desktop.
2. Words pass: "score" not "grade"; no student identifiers.
3. Svelte can't be compiled in the cloud workspace, so Brett confirms with local `npm run build`.

## Inconsistencies found (for Brett to decide)
1. Raw Tailwind colors (`text-red-400`, `text-emerald-400`, `bg-red-950`, ~30 uses) sit beside the `--ok/--bad` tokens. Suggest migrating to tokens so dark/light stay correct.
2. `rounded-2xs` and `rounded-sm` both exist for small elements; pick one.
3. No documented tap-target or contrast rule; none is tested.
