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
- **Lead principle for copy: minimal text, clear explanations on request.** Cut clutter and wordiness; keep a little flavor text where it fits. Anything that explains goes behind [?] (`.help-text`) or the glossary. Empty lists stay empty.
- **Banners, warnings and notices fit on one line at laptop and desktop widths (about 1280px and up).** Shorten the wording first and put detail behind [?] (`.help-text`); never shrink the type or cut text off.
- **Minimal text.** Show words only when the user needs them. Explanations live behind [?] and the glossary; empty lists stay empty (keep the normal add button); a disabled button gives its reason only when pressed or with [?] on.
- **Colors come from the tokens** in `src/styles/global.css` (`--bg-primary`, `--bg-surface`, `--text-primary`, `--text-muted`, `--border-color`, `--line`, `--accent`, `--ok/--bad/--warn` and their `-bg`, `--ink-*`). Use `var(--token)`; every token has a light and dark value. No raw Tailwind reds/greens/ambers for status. Exception: identity colors that label a thing rather than a state (tape-diagram x/y/z blocks).
- Use `--line` for boxes people must find and click; `--border-color` for quiet dividers.
- Status never relies on color alone: pair it with a symbol or word (✓, ✕, "unsaved").
- Body font is monospace (Courier New). Keep it; it is the site's identity. No thin weights on small text: weight 400 minimum, 14px body, 12px labels.
- Corners: `rounded-md` for panels and fields, `rounded-sm` for buttons and chips, `rounded-full` only for avatars/pills. Do not use `rounded-2xs`, `rounded-lg`, or a bare `rounded`.
- Few lines: use space and weight for hierarchy, not extra dividers or boxes. Highlights may overhang text slightly.
- Shadows take the page's ink color (`--shadow-tint`), never pure black. Gradients use eased stops where it looks better.
- Tailwind utility classes in components; shared styling goes in `global.css` only when 3+ places need it.

## Behavior
- **Light and dark** both work, always. Check both before calling a screen done.
- **Help is opt-in:** explanatory text gets `.help-text` (shown only when [?] is on).
- **Vocabulary** terms go through `src/lib/glossary.ts` (first use per screen only).
- **Undo before confirm.** Reversible actions happen at once and show an Undo toast (`showUndo` in `src/lib/dialogs.ts`). Confirm only when data or access is truly lost or other people are affected (delete class/course/unit/lesson/document, remove teacher, new PIN, new class code, post to leaderboard, share lesson, end lesson, cull). Use `confirmDialog`, never the browser `confirm()`; say what is lost; name the button for what it does ("Delete class"); danger buttons are red and sit apart from Cancel. Unsaved-changes guards ("leave without saving?") stay.
- **Destructive actions** (delete, remove, retire) are visually separated from normal buttons.
- **Saving:** editors show unsaved / saving / saved, tiny. A successful save pulses the button (`pulseOk`) and adds a check mark to its label ("saved ✓"). Errors show next to the control and as a shared toast (`notify`); never silently drop an edit. Failed API calls surface the server's `error` string.
- **Live lessons:** student actions give instant local feedback, then confirm from the room. A dropped connection shows a visible reconnecting state. The lesson presentation screen follows the same rules as the rest of the site.
- **Keyboard and touch:** every control reachable by keyboard. The focus ring is global (3px accent outline plus halo); don't remove it. Tap targets: 44px on student screens (`/class`), 32px elsewhere, never under 24px, 8px between small controls (`global.css`; `min-h-0` opts out).
- **No layout jumps** while loading: reserve space, set image width/height, show text before images.
- **Motion** animates transform/opacity only and stops under `prefers-reduced-motion`.
- **No sideways page scrolling.** Avoid sideways scroll when possible; allowed only inside a wide table or app panel. Button labels stay on one line.
- **Optional fields** are marked "(optional)".
- **Scores** are never presented as a school record or gradebook; no running totals across lessons.

## Layout and navigation
- Teacher nav is Calendar, Classes, Curriculum (see `docs/design/site-structure.md`). Deeper views use query parameters (`?course=`, `?unit=`, `?lesson=`), not new top-level pages.
- Every new screen: reachable from a visible link, has a back path, has an empty state.

## Before a UI change ships
1. Light + dark, phone width + desktop.
2. Words pass: "score" not "grade"; no student identifiers.
3. Svelte can't be compiled in the cloud workspace, so Brett confirms with local `npm run build`.

## Inconsistencies found
All three from the first pass are decided and handled in the design-pass PR (#20): tokens replace raw colors (#17), one small radius (#18), tap-target rule (#19). Remaining reviews: rows where a delete button still sits beside normal buttons.

## Priorities
- **Laptop and desktop first.** Students can't use phones in class here, so design and check for laptop and desktop widths. Phone layouts keep working but aren't polished or tested; don't spend effort on them.
