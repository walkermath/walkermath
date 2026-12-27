<!-- src/components/live/LiveModule.svelte -->
<!-- A module's content in a live lesson, as students see it (the control panel and the presenter -->
<!-- show the same thing, read-only). Students answer here: questions, a short answer, or a "done" -->
<!-- tap. ClassLive owns the answers and saving; this only draws the form and reports edits. -->
<!-- Pages (Notes, and boards the teacher opened in any other module) are drawn with their ink. -->
<!-- `browsing` is the page a student flipped to (by id, so a board added in class never shifts it). -->
<script module lang="ts">
  export type SaveState = '' | 'pending' | 'saving' | 'saved' | 'error' | 'closed';
</script>

<script lang="ts">
  import 'katex/dist/katex.min.css';
  import type { Page, RoomModule } from '../../lib/lesson/room.ts';
  import type { InkStore } from '../../lib/lesson/inkStore.svelte.ts';
  import { ANSWER_LIMITS, answerSpec, isAnswered, type Answers } from '../../lib/lesson/answers.ts';
  import { MARK_COLOR, MARK_LABEL, MARK_SYMBOL, isRevised, type Feedback } from '../../lib/lesson/feedback.ts';
  import { renderMarkdown } from '../../lib/lesson/markdown.ts';
  import { numberRule } from '../../lib/questions/index.ts';
  import { glossaryFor, useSiteGlossaryLoad, useTerms } from '../../lib/lesson/termsContext.ts';
  import { GRID_BLANK_MAX, blankPositions, joinList, parseList } from '../../lib/lesson/grid.ts';
  import MathInput from './MathInput.svelte';
  import SortQuestion from './SortQuestion.svelte';
  import PageView from './PageView.svelte';

  const lessonTerms = useTerms();
  useSiteGlossaryLoad();
  /** The same hint in every answer box, so it never suggests what to type. */
  const ANSWER_PROMPT = 'enter your answer here';

  let {
    module,
    pages = [],
    livePage = 0,
    isLive = true,
    follow = true,
    boardUp = false,
    browsing = $bindable(null),
    ink = null,
    runId = '',
    answers,
    editable = false,
    saveState = '',
    marks,
    feedback,
    onanswer,
    quiet = false,
    points
  }: {
    module: RoomModule;
    /** The module's pages right now: Notes slides and blackboards, or another module's boards (room.ts pagesOf). */
    pages?: Page[];
    /** The page the teacher is showing (or left this module on), as an index into `pages`. */
    livePage?: number;
    /** This is the module the class is on. */
    isLive?: boolean;
    /** Students can flip through pages; false keeps the view on the teacher's page (previews). */
    follow?: boolean;
    /** Another module's board is up (the teacher is writing on it). */
    boardUp?: boolean;
    /** The page id a student flipped to, or null = the teacher's page (Notes) / the module itself (others). */
    browsing?: string | null;
    ink?: InkStore | null;
    /** The live run, so a Coliseum score made here is filed under this lesson. */
    runId?: string;
    /** The student's answers to this module. Undefined = not a student (the control panel's preview). */
    answers?: Answers;
    /** The module is open: the student can change their answers. */
    editable?: boolean;
    saveState?: SaveState;
    /** Looking back at a finished lesson: right (true), not right (false) or not marked (null), by question id. */
    marks?: Record<string, boolean | null | number>;
    /** Active Feedback: the teacher's mark and message on each of this student's answers, by question id. */
    feedback?: Record<string, Feedback>;
    /** A change to the answers; `flush` = save now (a choice picked, a field left) rather than after a pause in typing. */
    onanswer?: (answers: Answers, flush: boolean) => void;
    /** A teacher's preview (the question editor): no "saved" line, since nothing is sent. */
    quiet?: boolean;
    /** Past lessons: points per question (after release, the teacher's scores and comments). */
    points?: { released: boolean; questions: Record<string, { points: number; of: number; status: string; comment?: string }> };
  } = $props();

  const label = 'text-[var(--text-muted)]';
  const c = $derived(module.config ?? {});
  const student = $derived(answers !== undefined);
  const spec = $derived(answerSpec(module));
  const mine = $derived(answers ?? {});
  const answered = $derived(!!spec && isAnswered(spec, answers));

  const set = (key: string, value: string, flush: boolean) => {
    if (!editable) return;
    onanswer?.({ ...mine, [key]: value }, flush);
  };

  /** One blank of a grid question; the question's answer is the list of all its blanks. */
  const setBlank = (qid: string, count: number, k: number, value: string, flush: boolean) => {
    const list = parseList(mine[qid] ?? '');
    while (list.length < count) list.push('');
    list[k] = value;
    set(qid, joinList(list), flush);
  };
  const isHeader = (g: { headerRow: boolean; headerCol: boolean }, r: number, c: number) => (g.headerRow && r === 0) || (g.headerCol && c === 0);

  /* Notes: students follow the teacher's page until they flip away; [back to live] returns. */
  const home = $derived(Math.min(livePage, Math.max(0, pages.length - 1)));
  const shown = $derived.by(() => {
    if (follow && browsing) {
      const k = pages.findIndex((p) => p.id === browsing);
      if (k >= 0) return k;
    }
    return home;
  });
  const flip = (to: number) => {
    if (to < 0 || to >= pages.length) return;
    browsing = to === home ? null : pages[to].id;
  };

  /* Other modules: the board on screen, if any (a student's pick, or the teacher's board in a preview). */
  const board = $derived.by(() => {
    if (module.type === 'notes' || !pages.length) return null;
    if (!follow) return boardUp ? (pages[home] ?? null) : null;
    return pages.find((p) => p.id === browsing) ?? null;
  });
  const liveBoardId = $derived(isLive && boardUp ? (pages[home]?.id ?? null) : null);
  const kindName = $derived(module.type === 'prompt' ? 'questions' : module.type === 'independent' ? 'the work' : 'the activity');

  const coliseumSrc = $derived(
    `/embed/coliseum/${encodeURIComponent(c.coliseumId ?? '')}${runId ? `?run=${encodeURIComponent(runId)}&module=${encodeURIComponent(module.id)}` : ''}`
  );

  const field =
    'w-full p-2 rounded-sm border border-[var(--line)] bg-[var(--bg)] text-sm focus:border-[var(--accent)] disabled:opacity-80 disabled:cursor-not-allowed';
</script>

{#snippet status()}
  {#if student && spec && !quiet}
    <p class="text-xs {saveState === 'error' ? 'text-[var(--warn)]' : label}" aria-live="polite">
      {#if editable}
        {saveState === 'saving' || saveState === 'pending'
          ? '// saving...'
          : saveState === 'error'
            ? "// not saved yet: check your connection. it'll keep trying."
            : saveState === 'saved'
              ? '// saved. you can change it until time runs out.'
              : '// your answers save as you go.'}
      {:else if saveState === 'closed'}
        // this closed before your last change saved. what's shown is what was handed in.
      {:else if answered}
        // handed in. this one is closed.
      {:else}
        // closed. nothing was handed in for this one.
      {/if}
    </p>
  {/if}
{/snippet}

{#snippet doneTap()}
  {#if student}
    <div class="flex flex-wrap items-center gap-3">
      <button
        type="button"
        class="px-3 py-1.5 rounded-sm border-2 text-sm font-bold cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 {mine.done === '1'
          ? 'border-[var(--ok)] text-[var(--ok)]'
          : 'border-[var(--accent)] text-[var(--accent)]'}"
        disabled={!editable}
        aria-pressed={mine.done === '1'}
        onclick={() => set('done', mine.done === '1' ? '' : '1', true)}
      >
        {mine.done === '1' ? "[✓ done]" : "[I'm done]"}
      </button>
      {#if editable && mine.done === '1'}<span class="text-xs {label} help-text">// tap again to undo</span>{/if}
    </div>
    {@render status()}
  {/if}
{/snippet}

{#snippet teacherFeedback(f: Feedback | undefined, current: string | undefined)}
  {#if f && (f.mark || f.message)}
    <div class="p-2 rounded-sm border-l-4 bg-[var(--well)] text-sm space-y-1" style="border-left-color: {f.mark ? MARK_COLOR[f.mark] : 'var(--accent)'}" aria-live="polite">
      <div class="text-xs {label}">
        // from your teacher{#if student && isRevised(f, current)} · you've changed your answer since{/if}
      </div>
      {#if f.mark}<div class="font-bold" style="color: {MARK_COLOR[f.mark]}">{MARK_SYMBOL[f.mark]} {MARK_LABEL[f.mark]}</div>{/if}
      {#if f.message}<p class="whitespace-pre-wrap break-words">{f.message}</p>{/if}
    </div>
  {/if}
{/snippet}

{#snippet questionList()}
  <!-- A prompt's questions, or an Active Feedback activity's (same form; feedback ones have no key). -->
  <ol class="space-y-3">
    {#each c.questions ?? [] as q, i (q.id)}
      <li class="p-4 rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] space-y-2">
        <div class="font-bold">
          Q{i + 1}
          {#if marks?.[q.id] === true}
            <span class="ml-2 text-sm text-[var(--ok)]">✓ right</span>
          {:else if marks?.[q.id] === false}
            <span class="ml-2 text-sm text-[var(--bad)]">✗ not right</span>
          {:else if typeof marks?.[q.id] === 'number'}
            <span class="ml-2 text-sm text-[var(--warn)]">◐ partly right ({Math.round(Number(marks?.[q.id]) * 100)}%)</span>
          {/if}
          {#if points?.questions[q.id]}
            {@const p = points.questions[q.id]}
            {#if p.status === 'unscored'}
              <span class="ml-2 text-sm font-normal {label}">unscored</span>
            {:else if p.status === 'pending'}
              <span class="ml-2 text-sm font-normal {label}">not scored yet · {p.of} point{p.of === 1 ? '' : 's'}</span>
            {:else}
              <span class="ml-2 text-sm font-normal {label}">{p.points} / {p.of} point{p.of === 1 ? '' : 's'}</span>
            {/if}
          {/if}
        </div>
        {#if points?.questions[q.id]?.comment}
          <p class="text-sm p-2 rounded-sm border-l-4 border-[var(--accent)] bg-[var(--accent)]/5">
            <span class="{label} text-xs">from your teacher:</span> {points.questions[q.id].comment}
          </p>
        {/if}
        <div class="slide-text">{@html renderMarkdown(q.text, { glossary: glossaryFor(lessonTerms()) })}</div>
        {#if q.kind === 'choice' && q.multi}
          {@const picked = (mine[q.id] ?? '') === '' ? [] : (mine[q.id] ?? '').split(',')}
          <p class="text-xs {label}">// pick all that apply.</p>
          <ul class="space-y-1">
            {#each q.choices as choice, ci}
              <li>
                {#if student}
                  <label
                    class="flex gap-2 items-start p-2 rounded-sm border {picked.includes(String(ci))
                      ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                      : 'border-[var(--line)]'} {editable ? 'cursor-pointer hover:border-[var(--accent)]' : 'cursor-default'}"
                  >
                    <input
                      type="checkbox"
                      class="mt-1"
                      checked={picked.includes(String(ci))}
                      disabled={!editable}
                      onchange={(e) => {
                        const next = new Set(picked);
                        if (e.currentTarget.checked) next.add(String(ci));
                        else next.delete(String(ci));
                        set(q.id, [...next].map(Number).sort((a, b) => a - b).join(','), true);
                      }}
                    />
                    <span class={label}>{String.fromCharCode(65 + ci)}.</span>
                    <span>{@html renderMarkdown(choice)}</span>
                  </label>
                {:else}
                  <div class="flex gap-2"><span class={label}>{String.fromCharCode(65 + ci)}.</span><span>{@html renderMarkdown(choice)}</span></div>
                {/if}
              </li>
            {/each}
          </ul>
        {:else if q.kind === 'choice'}
          <ul class="space-y-1" role={student ? 'radiogroup' : undefined}>
            {#each q.choices as choice, ci}
              <li>
                {#if student}
                  <label
                    class="flex gap-2 items-start p-2 rounded-sm border {mine[q.id] === String(ci)
                      ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                      : 'border-[var(--line)]'} {editable ? 'cursor-pointer hover:border-[var(--accent)]' : 'cursor-default'}"
                  >
                    <input
                      type="radio"
                      class="mt-1"
                      name="q-{q.id}"
                      value={String(ci)}
                      checked={mine[q.id] === String(ci)}
                      disabled={!editable}
                      onchange={() => set(q.id, String(ci), true)}
                    />
                    <span class={label}>{String.fromCharCode(65 + ci)}.</span>
                    <span>{@html renderMarkdown(choice)}</span>
                  </label>
                {:else}
                  <div class="flex gap-2"><span class={label}>{String.fromCharCode(65 + ci)}.</span><span>{@html renderMarkdown(choice)}</span></div>
                {/if}
              </li>
            {/each}
          </ul>
        {:else if q.kind === 'sort' && q.sort}
          <SortQuestion
            spec={q.sort}
            value={mine[q.id] ?? ''}
            {student}
            {editable}
            label="Question {i + 1}"
            onchange={(v) => set(q.id, v, true)}
          />
        {:else if q.kind === 'grid' && q.grid}
          {@const vals = parseList(mine[q.id] ?? '')}
          {@const blanks = blankPositions(q.grid)}
          <div class="overflow-x-auto">
            <table class="border-collapse">
              <tbody>
                {#each q.grid.cells as row, r}
                  <tr>
                    {#each row as cell, c}
                      {@const k = blanks.findIndex(([br, bc]) => br === r && bc === c)}
                      <td
                        class="border-2 border-[var(--line)] p-1 min-w-24 h-14 text-center align-middle {isHeader(q.grid, r, c)
                          ? 'bg-[var(--well)] font-bold'
                          : ''}"
                      >
                        {#if cell.blank}
                          {#if student}
                            <MathInput
                              compact
                              ariaLabel="Question {i + 1}, row {r + 1}, column {c + 1}"
                              maxlength={GRID_BLANK_MAX}
                              value={vals[k] ?? ''}
                              disabled={!editable}
                              oninput={(v) => setBlank(q.id, blanks.length, k, v, false)}
                              onchange={(v) => setBlank(q.id, blanks.length, k, v, true)}
                            />
                          {:else}
                            <span class={label}>?</span>
                          {/if}
                        {:else}
                          <span class="grid-cell">{@html renderMarkdown(cell.text)}</span>
                        {/if}
                      </td>
                    {/each}
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else if student}
          {#if q.kind === 'number'}
            {#if numberRule(q)}<p class="text-xs font-bold">answer as {numberRule(q)}.</p>{/if}
            <input
              type="text"
              inputmode="decimal"
              autocomplete="off"
              class={field}
              aria-label="Answer to question {i + 1}"
              placeholder={editable ? ANSWER_PROMPT : ''}
              maxlength={ANSWER_LIMITS.number}
              value={mine[q.id] ?? ''}
              disabled={!editable}
              oninput={(e) => set(q.id, e.currentTarget.value, false)}
              onchange={(e) => set(q.id, e.currentTarget.value, true)}
            />
          {:else if q.kind === 'math'}
            <MathInput
              ariaLabel="Answer to question {i + 1}"
              placeholder={editable ? ANSWER_PROMPT : ''}
              maxlength={ANSWER_LIMITS.math}
              value={mine[q.id] ?? ''}
              disabled={!editable}
              oninput={(v) => set(q.id, v, false)}
              onchange={(v) => set(q.id, v, true)}
            />
          {:else if q.kind === 'long'}
            <textarea
              rows="6"
              class={field}
              aria-label="Answer to question {i + 1}"
              placeholder={editable ? ANSWER_PROMPT : ''}
              maxlength={ANSWER_LIMITS.long}
              value={mine[q.id] ?? ''}
              disabled={!editable}
              oninput={(e) => set(q.id, e.currentTarget.value, false)}
              onchange={(e) => set(q.id, e.currentTarget.value, true)}
            ></textarea>
          {:else}
            <textarea
              rows="2"
              class={field}
              aria-label="Answer to question {i + 1}"
              placeholder={editable ? ANSWER_PROMPT : ''}
              maxlength={ANSWER_LIMITS.text}
              value={mine[q.id] ?? ''}
              disabled={!editable}
              oninput={(e) => set(q.id, e.currentTarget.value, false)}
              onchange={(e) => set(q.id, e.currentTarget.value, true)}
            ></textarea>
          {/if}
        {/if}
        {@render teacherFeedback(feedback?.[q.id], mine[q.id])}
      </li>
    {/each}
  </ol>
  {#if !(c.questions ?? []).length}<p class={label}>// no questions in this module.</p>{/if}
  {@render status()}
{/snippet}

<div class="space-y-4">
  {#if module.type === 'notes'}
    {#if pages.length}
      <PageView page={pages[shown]} {ink} />
      {#if !follow || pages.length > 1}
        <div class="flex flex-wrap items-center gap-3 text-xs">
          {#if follow}
            <button type="button" class="hover:text-[var(--accent)] cursor-pointer disabled:opacity-40" onclick={() => flip(shown - 1)} disabled={shown === 0}>[&lt; page]</button>
            <span class={label}>page {shown + 1} of {pages.length}{pages[shown]?.added ? ' · added in class' : ''}</span>
            <button type="button" class="hover:text-[var(--accent)] cursor-pointer disabled:opacity-40" onclick={() => flip(shown + 1)} disabled={shown >= pages.length - 1}>[page &gt;]</button>
            {#if shown !== home}
              <button type="button" class="ml-auto font-bold text-[var(--accent)] cursor-pointer" onclick={() => (browsing = null)}>
                [{isLive ? `back to live: page ${home + 1}` : `back to page ${home + 1}`}]
              </button>
            {/if}
          {:else}
            <span class={label}>page {shown + 1} of {pages.length}</span>
          {/if}
        </div>
      {/if}
    {/if}
  {:else}
    {#if pages.length && follow}
      <!-- Boards the teacher opened during this module: the module itself, then each board. -->
      <div class="flex flex-wrap gap-2 text-xs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={!board}
          class="px-2 py-1 rounded-sm border cursor-pointer {!board ? 'border-[var(--accent)] font-bold' : 'border-[var(--line)] hover:border-[var(--accent)]'}"
          onclick={() => (browsing = null)}
        >{kindName}</button>
        {#each pages as p, k (p.id)}
          <button
            type="button"
            role="tab"
            aria-selected={board?.id === p.id}
            class="px-2 py-1 rounded-sm border cursor-pointer {board?.id === p.id ? 'border-[var(--accent)] font-bold' : 'border-[var(--line)] hover:border-[var(--accent)]'}"
            onclick={() => (browsing = p.id)}
          >board {k + 1}{liveBoardId === p.id ? ' · live' : ''}</button>
        {/each}
      </div>
    {/if}
  {/if}

  {#if board}
    <PageView page={board} {ink} />
  {:else if module.type === 'notes'}
    <!-- (drawn above) -->
  {:else if module.type === 'prompt'}
    {@render questionList()}
  {:else}
    {#if c.instructions}
      <div class="p-4 rounded-sm border border-[var(--line)] bg-[var(--bg-surface)] slide-text">{@html renderMarkdown(c.instructions, { glossary: glossaryFor(lessonTerms()) })}</div>
    {/if}
    {#if module.type === 'activity' && c.category === 'coliseum' && c.coliseumId}
      <iframe
        title={module.title}
        src={coliseumSrc}
        class="w-full h-[75vh] min-h-[32rem] rounded-sm border border-[var(--line)] bg-[var(--bg-surface)]"
      ></iframe>
    {/if}
    {#if (c.links ?? []).length}
      <ul class="space-y-1 text-sm">
        {#each c.links as link}
          <li><a class="underline hover:text-[var(--accent)]" href={link.url} target="_blank" rel="noopener noreferrer">{link.label} ↗</a></li>
        {/each}
      </ul>
    {/if}
    {#if module.type === 'activity' && c.category === 'feedback'}
      {@render questionList()}
    {:else if spec?.kind === 'short'}
      {#if student}
        {#if points?.questions.short}
          {@const p = points.questions.short}
          <p class="text-sm">
            {#if p.status === 'unscored'}<span class={label}>unscored</span>{:else if p.status === 'pending'}<span class={label}>not scored yet · {p.of} point{p.of === 1 ? '' : 's'}</span>{:else}<span class="font-bold">{p.points} / {p.of} point{p.of === 1 ? '' : 's'}</span>{/if}
          </p>
          {#if p.comment}
            <p class="text-sm p-2 rounded-sm border-l-4 border-[var(--accent)] bg-[var(--accent)]/5">
              <span class="{label} text-xs">from your teacher:</span> {p.comment}
            </p>
          {/if}
        {/if}
        <label class="block space-y-1">
          <span class="text-sm font-bold">your answer</span>
          <textarea
            rows="4"
            class={field}
            placeholder={editable ? ANSWER_PROMPT : ''}
            maxlength={ANSWER_LIMITS.short}
            value={mine.short ?? ''}
            disabled={!editable}
            oninput={(e) => set('short', e.currentTarget.value, false)}
            onchange={(e) => set('short', e.currentTarget.value, true)}
          ></textarea>
        </label>
        {@render status()}
      {:else}
        <p class="{label} help-text">// students type a short answer here.</p>
      {/if}
    {:else if spec?.kind === 'tap'}
      {#if student}
        {@render doneTap()}
      {:else}
        <p class="{label} help-text">// students tap [I'm done] here.</p>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .grid-cell :global(p) {
    margin: 0;
  }
</style>
