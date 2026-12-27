<!-- src/components/teach/LessonBuilder.svelte -->
<!-- /teach/lesson?id=  The lesson builder (sketch 2): lesson fields, the tile chain (wraps into rows), -->
<!-- the open tile's settings, a timeline against the planned duration, and a utility zone on the right -->
<!-- (collapsed by default) holding the "what if a module runs long" preview. -->
<script lang="ts">
  import { confirmDialog, notify, pulseOk, showUndo, whyNot } from '../../lib/dialogs.ts';
  import { provideTerms } from '../../lib/lesson/termsContext.ts';
  import { onMount, tick } from 'svelte';
  import { api, ApiError } from '../../lib/api.ts';
  import {
    ACTIVITY_CATEGORIES,
    LIMITS,
    MODULE_TYPES,
    activityCategory,
    canMove,
    insertIndex,
    pinOf,
    newModule,
    promptCategory,
    type ActivityCategory,
    type Link,
    type PromptCategory,
    type LessonModule,
    type ModuleType
  } from '../../lib/lesson/modules.ts';
  import { previewOverrun, totalSec } from '../../lib/lesson/pacing.ts';
  import { mmss } from '../../lib/lesson/time.ts';
  import { exportFileName, lessonToMarkdown } from '../../lib/lesson/exportMd.ts';
  import { download } from '../../lib/reports/files.ts';
  import ModuleSettings from './ModuleSettings.svelte';
  import WhenPanel, { type Run } from './WhenPanel.svelte';
  import { CHECKLIST } from '../../lib/lesson/checklist.ts';
  import type { GlossaryEntry } from '../../lib/glossary.ts';
  import TermsEditor from './TermsEditor.svelte';
  import { btn, btnDanger, btnMain, field, heading, label, panel } from './ui.ts';

  type Lesson = {
    id: string;
    title: string;
    topic: string;
    objective: string;
    successCriteria: string;
    standards: string;
    resources: Link[];
    checklist: string[];
    terms: GlossaryEntry[];
    durationSec: number;
    archived: boolean;
    updatedAt: number;
    modules: LessonModule[];
  };
  type Note = { id: string; title: string; subject: string | null; unitTitle: string | null };

  let lesson = $state<Lesson | null>(null);
  // The lesson's own tooltips reach every slide and question below.
  provideTerms(() => lesson?.terms);
  let runs = $state<Run[]>([]);
  let notes = $state<Note[]>([]);
  let savedJson = $state('');
  let loadError = $state('');
  let error = $state('');
  let saving = $state(false);
  let saveBtn = $state<HTMLButtonElement | null>(null);
  let justSaved = $state(false);
  let savedAt = $state<number | null>(null);

  /** 'lesson' (the main tile) or a module id. */
  let selected = $state<string>('lesson');
  /** The "+" tile's menu: closed, the module types, or the activity kinds. */
  let adding = $state<null | 'type' | 'activity'>(null);

  /** What "+" offers. Bellwork and exit ticket aren't here: they have their own slots at the ends. */
  const MENU_TYPES: ModuleType[] = ['notes', 'activity', 'independent'];
  /** The activity step. "Questions" is a question set (a check-in) in the middle of the lesson. */
  const ACTIVITY_MENU = [{ id: 'questions', label: 'Questions (check-in)' }, ...ACTIVITY_CATEGORIES];

  const modCount = $derived(lesson ? lesson.modules.length : 0);
  const hasBellwork = $derived(!!lesson && modCount > 0 && pinOf(lesson.modules[0]) === 'first');
  const hasExit = $derived(!!lesson && modCount > 0 && pinOf(lesson.modules[modCount - 1]) === 'last');
  /** Modules drawn before the "+" tile: all of them except a final exit ticket. */
  const beforePlus = $derived(lesson ? lesson.modules.slice(0, hasExit ? modCount - 1 : modCount) : []);
  /** Which field hints ([ ? ]) are open. */
  let hint = $state<null | 'objective' | 'criteria'>(null);
  let dragFrom = $state<number | null>(null);
  let dropAt = $state<number | null>(null);

  // preview: "if <module> runs <n> min long"
  let previewIndex = $state(1);
  let previewMin = $state(2);

  const editable = (l: Lesson) =>
    JSON.stringify({ t: l.title, p: l.topic, o: l.objective, s: l.successCriteria, st: l.standards, r: l.resources, c: l.checklist, tm: l.terms, d: l.durationSec, m: l.modules });
  const dirty = $derived(lesson ? editable(lesson) !== savedJson : false);
  const planned = $derived(lesson ? totalSec(lesson.modules) : 0);
  const hasFlex = $derived(lesson ? lesson.modules.some((m) => m.pacing === 'flex') : false);
  const selectedIndex = $derived(lesson ? lesson.modules.findIndex((m) => m.id === selected) : -1);

  function loaded(l: Lesson) {
    lesson = l;
    savedJson = editable(l);
  }

  onMount(() => {
    const id = new URLSearchParams(location.search).get('id');
    if (!id) {
      loadError = 'No lesson picked.';
      return;
    }
    api<{ lesson: Lesson; runs: Run[] }>(`/api/teach/lessons/${encodeURIComponent(id)}`)
      .then((d) => {
        loaded(d.lesson);
        runs = d.runs;
        loadShared();
        if (d.lesson.modules.length) previewIndex = Math.min(1, d.lesson.modules.length - 1);
      })
      .catch((e) => (loadError = e instanceof ApiError && e.status === 404 ? "That lesson doesn't exist (or isn't yours)." : e.message));
    fetch('/notes/index.json')
      .then((r) => (r.ok ? r.json() : { notes: [] }))
      .then((d) => (notes = d.notes ?? []))
      .catch(() => {});

    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    const keys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        save();
      }
    };
    addEventListener('beforeunload', warn);
    addEventListener('keydown', keys);
    return () => {
      removeEventListener('beforeunload', warn);
      removeEventListener('keydown', keys);
    };
  });

  async function save() {
    if (!lesson || saving) return;
    error = '';
    saving = true;
    try {
      const { lesson: fresh } = await api<{ lesson: Lesson }>(`/api/teach/lessons/${lesson.id}`, {
        method: 'PUT',
        body: {
          baseUpdatedAt: lesson.updatedAt,
          title: lesson.title,
          topic: lesson.topic,
          objective: lesson.objective,
          successCriteria: lesson.successCriteria,
          standards: lesson.standards,
          resources: lesson.resources,
          checklist: lesson.checklist,
          terms: lesson.terms,
          durationSec: lesson.durationSec,
          modules: lesson.modules
        }
      });
      loaded(fresh);
      savedAt = Date.now();
      pulseOk(saveBtn);
      justSaved = true;
      setTimeout(() => (justSaved = false), 2000);
    } catch (e) {
      error = (e as Error).message;
      notify(error, 'bad');
    } finally {
      saving = false;
    }
  }

  /* ---------- tiles ---------- */

  /** New modules go after everything else and before the exit ticket. */
  function addModule(type: ModuleType, category?: ActivityCategory | PromptCategory) {
    if (!lesson || lesson.modules.length >= LIMITS.modules) return;
    const m = newModule(type, category);
    lesson.modules.splice(insertIndex(lesson.modules), 0, m);
    selected = m.id;
    adding = null;
  }

  /** The dashed end slots: a bellwork goes first, an exit ticket last. */
  function addPinned(category: 'bellwork' | 'exit-ticket') {
    if (!lesson || lesson.modules.length >= LIMITS.modules) return;
    const m = newModule('prompt', category);
    if (category === 'bellwork') lesson.modules.unshift(m);
    else lesson.modules.push(m);
    selected = m.id;
  }

  function removeModule(i: number) {
    if (!lesson) return;
    const m = lesson.modules[i];
    lesson.modules.splice(i, 1);
    if (selected === m.id) selected = lesson.modules[Math.min(i, lesson.modules.length - 1)]?.id ?? 'lesson';
  }

  /** Bellwork and exit ticket stay at the ends; nothing can be moved past them. */
  function move(from: number, to: number) {
    if (!lesson || !canMove(lesson.modules, from, to)) return;
    const [m] = lesson.modules.splice(from, 1);
    lesson.modules.splice(to, 0, m);
  }

  function tileKeys(e: KeyboardEvent, i: number) {
    if (!e.altKey) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const to = i + (e.key === 'ArrowLeft' ? -1 : 1);
      move(i, to);
      // keep focus on the moved tile
      tick().then(() => document.getElementById(`tile-${lesson?.modules[to]?.id}`)?.focus());
    }
  }

  /* ---------- lesson actions ---------- */

  async function duplicate() {
    if (!lesson) return;
    try {
      const { lesson: copy } = await api<{ lesson: Lesson }>('/api/teach/lessons', { body: { copyFrom: lesson.id } });
      window.open(`/teach/lesson?id=${copy.id}`, '_blank');
    } catch (e) {
      error = (e as Error).message;
    }
  }

  /** Downloads the lesson as it is on screen (saved or not) as a Markdown file. */
  function exportMd() {
    if (!lesson) return;
    download(exportFileName(lesson.title), lessonToMarkdown($state.snapshot(lesson)), 'text/markdown;charset=utf-8');
  }

  /* The library: this lesson's shared copy, if it has one. */
  type Shared = { id: string; updatedAt: number; copies: number };
  let shared = $state<Shared | null>(null);
  let sharing = $state(false);
  async function loadShared() {
    try {
      const { entries } = await api<{ entries: (Shared & { lessonId: string | null })[] }>('/api/teach/library');
      shared = entries.find((e) => e.lessonId === lesson?.id) ?? null;
    } catch {
      // the library is optional; the buttons just won't know
    }
  }
  async function share() {
    if (!lesson) return;
    if (dirty && !(await confirmDialog('Share the last saved version? Save first if you want your latest changes in it.', { confirmLabel: 'Share saved version', cancelLabel: 'Go back' }))) return;
    if (!shared && !(await confirmDialog('Share this lesson with the other teachers on walkerMath? They can copy it, answer keys and your teacher notes included. Students never see the library.', { confirmLabel: 'Share lesson' }))) return;
    sharing = true;
    try {
      shared = (await api<{ entry: Shared }>('/api/teach/library', { body: { lessonId: lesson.id } })).entry;
    } catch (e) {
      error = (e as Error).message;
    } finally {
      sharing = false;
    }
  }
  async function unshare() {
    if (!shared) return;
    const lessonId = lesson?.id;
    try {
      await api(`/api/teach/library/${shared.id}`, { method: 'DELETE' });
      shared = null;
      // Reversible, so no confirm: the toast shares it again.
      if (lessonId) showUndo('Taken out of the library. Copies teachers already made stay theirs.', async () => {
        try {
          shared = (await api<{ entry: Shared }>('/api/teach/library', { body: { lessonId } })).entry;
        } catch (e) {
          error = (e as Error).message;
        }
      });
    } catch (e) {
      error = (e as Error).message;
    }
  }

  async function setArchived(archived: boolean) {
    if (!lesson) return;
    try {
      const { lesson: fresh } = await api<{ lesson: Lesson }>(`/api/teach/lessons/${lesson.id}`, { method: 'PATCH', body: { archived } });
      lesson.archived = fresh.archived;
      lesson.updatedAt = fresh.updatedAt;
    } catch (e) {
      error = (e as Error).message;
    }
  }

  async function remove() {
    if (!lesson) return;
    if (!(await confirmDialog(`Delete "${lesson.title}" and its schedule? This can't be undone.`, { confirmLabel: 'Delete lesson', danger: true }))) return;
    try {
      await api(`/api/teach/lessons/${lesson.id}`, { method: 'DELETE' });
      savedJson = editable(lesson); // don't warn on the way out
      location.href = '/teach';
    } catch (e) {
      error = (e as Error).message;
    }
  }

  /* ---------- timeline + preview ---------- */

  const scale = $derived(Math.max(planned, lesson?.durationSec ?? 0, 1));
  const preview = $derived.by(() => {
    if (!lesson || lesson.modules.length < 2) return null;
    const i = Math.min(Math.max(0, previewIndex), lesson.modules.length - 2);
    return { index: i, result: previewOverrun(lesson.modules, i, Math.round(previewMin * 60), lesson.durationSec) };
  });

  const TYPE_MARK: Record<ModuleType, string> = { prompt: '?', notes: '¶', activity: '*', independent: '~' };

  /** Top line of a tile: "3 · Notes", or the activity's category ("3 · Turn & Talk"). */
  const tileKind = (m: LessonModule) =>
    m.type === 'activity' && (m.config as any).category !== 'other'
      ? activityCategory((m.config as any).category).label
      : m.type === 'prompt' && (m.config as any).category !== 'other'
        ? promptCategory((m.config as any).category).label
        : m.type === 'notes'
          ? (m.config as any).slides.length === 1 && !(m.config as any).slides[0].markdown.trim()
            ? 'Notes · blackboard'
            : `Notes · ${(m.config as any).slides.length} pages`
          : MODULE_TYPES[m.type].label;

  const tile = 'rounded-md border-2 bg-[var(--bg-surface)] transition-colors';
</script>

{#if loadError}
  <p class="p-3 rounded-sm border border-[var(--bad)] text-[var(--bad)] text-xs">
    {loadError} <a class="underline" href="/teach/lessons">back to the library</a>
  </p>
{:else if !lesson}
  <p class="text-xs {label}">loading...</p>
{:else}
  <div class="space-y-6 text-xs">
    <!-- action bar -->
    <div class="flex flex-wrap items-center gap-2 sticky top-0 z-10 py-2 pl-14 xl:pl-0 bg-[var(--bg-primary)]">
      <a href="/teach/lessons" class="hover:text-[var(--accent)]">&lt;- [library]</a>
      <span class="flex-1"></span>
      {#if dirty}
        <span class="text-[var(--warn)]">unsaved changes</span>
      {:else if savedAt}
        <span class={label}>saved</span>
      {/if}
      <button type="button" bind:this={saveBtn} class={btnMain} onclick={() => (dirty ? save() : whyNot('Nothing to save: no changes since the last save.'))} disabled={saving} class:opacity-50={!dirty} title="Ctrl+S">{saving ? '[saving...]' : justSaved ? '[saved ✓]' : '[save]'}</button>
      <button type="button" class={btn} onclick={duplicate}>[duplicate]</button>
      <button type="button" class={btn} onclick={exportMd} title="A Markdown file you can read anywhere and import back">[export .md]</button>
      {#if shared}
        <button type="button" class={btn} onclick={share} disabled={sharing} title="Shared copies stay as they were until you update them">[update library copy]</button>
        <button type="button" class={btn} onclick={unshare}>[unshare]</button>
      {:else}
        <button type="button" class={btn} onclick={share} disabled={sharing}>[share to library]</button>
      {/if}
      {#if lesson.archived}
        <button type="button" class={btn} onclick={() => setArchived(false)}>[restore]</button>
      {:else}
        <button type="button" class={btn} onclick={() => setArchived(true)}>[archive]</button>
      {/if}
      <button type="button" class="{btnDanger} ml-auto" onclick={remove}>[delete]</button>
    </div>

    {#if error}
      <p class="p-3 rounded-sm border border-[var(--bad)] text-[var(--bad)]">{error}</p>
    {/if}
    {#if lesson.archived}
      <p class="p-3 rounded-sm border border-[var(--warn)] text-[var(--warn)]">archived: you can still edit it, but it can't be scheduled until you restore it.</p>
    {/if}

    <!-- lesson fields (top of the sketch) -->
    <section class="grid gap-4 md:grid-cols-2 items-start">
      <div class="space-y-4">
        <label class="block space-y-1">
          <span class={label}>lesson title</span>
          <input class="{field} text-base font-bold" bind:value={lesson.title} maxlength={LIMITS.lessonTitle} required />
        </label>
        <label class="block space-y-1">
          <span class={label}>duration (minutes)</span>
          <input
            class="{field} w-28"
            type="number"
            min="5"
            max="240"
            step="1"
            value={lesson.durationSec / 60}
            onchange={(e) => {
              const v = Math.round(Number((e.currentTarget as HTMLInputElement).value));
              if (lesson && v >= 5 && v <= 240) lesson.durationSec = v * 60;
              else (e.currentTarget as HTMLInputElement).value = String((lesson?.durationSec ?? 0) / 60);
            }}
          />
        </label>
      </div>

      <div class="space-y-4">
        <label class="block space-y-1">
          <span class={label}>topic</span>
          <input class={field} bind:value={lesson.topic} maxlength={LIMITS.topic} placeholder="e.g. Solving two-step equations" />
        </label>

        <label class="block space-y-1">
          <span class={label}>standards (optional)</span>
          <input class={field} bind:value={lesson.standards} maxlength={LIMITS.standards} placeholder="e.g. A.5A, A.5B" />
        </label>

        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <label for="f-objective" class={label}>learning objective</label>
            <button type="button" class="hover:text-[var(--accent)] cursor-pointer" aria-expanded={hint === 'objective'} onclick={() => (hint = hint === 'objective' ? null : 'objective')} title="What makes a good objective?">[ ? ]</button>
          </div>
          {#if hint === 'objective'}
            <p class="{label} leading-relaxed">
              // aim for a SMART goal: <b>S</b>pecific (one skill), <b>M</b>easurable (evidence you can see), <b>A</b>chievable
              this period, <b>R</b>elevant to the unit, <b>T</b>ime-bound ("by the end of class"). e.g. "By the end of class,
              students will solve two-step equations with integer coefficients, shown by 4 of 5 exit-ticket problems correct."
            </p>
          {/if}
          <textarea
            id="f-objective"
            class={field}
            rows="3"
            bind:value={lesson.objective}
            maxlength={LIMITS.objective}
            placeholder="By the end of class, students will [do what] with [how well], shown by [evidence]."
          ></textarea>
        </div>

        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <label for="f-criteria" class={label}>success criteria</label>
            <button type="button" class="hover:text-[var(--accent)] cursor-pointer" aria-expanded={hint === 'criteria'} onclick={() => (hint = hint === 'criteria' ? null : 'criteria')} title="What are success criteria?">[ ? ]</button>
          </div>
          {#if hint === 'criteria'}
            <p class="{label} leading-relaxed">
              // written from the student's side, one per line: what a student could say or show once they've got it. They
              should add up to the objective.
            </p>
          {/if}
          <textarea
            id="f-criteria"
            class={field}
            rows="3"
            bind:value={lesson.successCriteria}
            maxlength={LIMITS.successCriteria}
            placeholder={'I can ...\nI can ...'}
          ></textarea>
        </div>

        <div class="space-y-1">
          <span class={label}>resources / extra <span class="help-text">(links students can open any time)</span></span>
          {#each lesson.resources as link, li}
            <div class="flex gap-2 items-center">
              <input class="{field} p-1 w-40" bind:value={link.label} maxlength={LIMITS.linkLabel} placeholder="label" />
              <input class="{field} p-1" bind:value={link.url} maxlength={LIMITS.url} placeholder="https://..." type="url" />
              <button type="button" class="hover:text-[var(--bad)] cursor-pointer" onclick={() => lesson?.resources.splice(li, 1)} aria-label="Remove resource">[x]</button>
            </div>
          {/each}
          {#if lesson.resources.length < LIMITS.resources}
            <button type="button" class="hover:text-[var(--accent)] cursor-pointer" onclick={() => lesson?.resources.push({ label: '', url: '' })}>[+ resource]</button>
          {/if}
        </div>

        <div class="space-y-1">
          <label class={label} for="f-checklist">
            readiness checklist <span class="help-text">(one item per line, up to {CHECKLIST.items})</span>
          </label>
          <textarea
            id="f-checklist"
            class={field}
            rows="3"
            value={lesson.checklist.join('\n')}
            oninput={(e) => {
              if (lesson) lesson.checklist = e.currentTarget.value.split('\n').slice(0, CHECKLIST.items).map((l) => l.slice(0, CHECKLIST.chars));
            }}
            placeholder={'Have your journal out\nPencil ready'}
          ></textarea>
          <p class="text-[var(--text-muted)] help-text">
            // students tick these when they join. before the start time, the first module waits until they're done; after it, the list flashes on the side but never blocks work. leave empty for none.
          </p>
        </div>

        <TermsEditor bind:terms={lesson.terms} />
      </div>
    </section>

    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] items-start">
      <!-- tile chain + timeline -->
      <section class="space-y-3 min-w-0">
        <div class={heading}>// modules</div>
        <div class="flex flex-wrap gap-y-3 items-stretch pt-1" role="list" aria-label="Lesson modules in order">
          <div role="listitem" class="flex items-stretch">
            <button
              type="button"
              onclick={() => (selected = 'lesson')}
              class="{tile} w-40 min-h-[6.5rem] p-3 text-left cursor-pointer {selected === 'lesson'
                ? 'border-[var(--accent)]'
                : 'border-dashed border-[var(--line)] hover:border-[var(--accent)]'}"
            >
              <div class="font-bold text-sm leading-tight line-clamp-2">{lesson.title || 'Untitled lesson'}</div>
              <div class="{label} mt-2">{mmss(lesson.durationSec)} · {runs.filter((r) => r.status !== 'ended').length} scheduled</div>
              <div class="{label} mt-1">lesson + when</div>
            </button>
            <div class="w-6 self-center text-center {label}" aria-hidden="true">-&gt;</div>
          </div>

          {#snippet moduleTile(m: LessonModule, i: number)}
            <div role="listitem" class="flex items-stretch">
              <div
                class="{tile} relative w-40 min-h-[6.5rem] {selected === m.id
                  ? 'border-[var(--accent)]'
                  : 'border-[var(--line)] hover:border-[var(--accent)]'} {dropAt === i && dragFrom !== i ? 'ring-2 ring-[var(--accent)]' : ''} {dragFrom === i ? 'opacity-50' : ''}"
                draggable={pinOf(m) === null}
                role="group"
                ondragstart={(e) => {
                  dragFrom = i;
                  e.dataTransfer?.setData('text/plain', String(i));
                  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
                }}
                ondragover={(e) => {
                  if (dragFrom === null || !lesson || !canMove(lesson.modules, dragFrom, i)) return;
                  e.preventDefault();
                  dropAt = i;
                }}
                ondragleave={() => (dropAt = dropAt === i ? null : dropAt)}
                ondrop={(e) => {
                  e.preventDefault();
                  if (dragFrom !== null) move(dragFrom, i);  // move() refuses anything past a pinned end
                  dragFrom = null;
                  dropAt = null;
                }}
                ondragend={() => {
                  dragFrom = null;
                  dropAt = null;
                }}
              >
                <button
                  id="tile-{m.id}"
                  type="button"
                  class="w-full h-full p-3 text-left cursor-pointer"
                  onclick={() => (selected = m.id)}
                  onkeydown={(e) => tileKeys(e, i)}
                  aria-label="{i + 1}. {m.title}, {tileKind(m)}, {mmss(m.plannedSec)}{m.pacing === 'locked' ? ', locked' : ''}. Alt plus arrow keys to move."
                >
                  <div class="{label} truncate pr-5">{i + 1} · {tileKind(m)}</div>
                  <div class="font-bold text-sm leading-tight mt-1 line-clamp-2">{m.title}</div>
                  <div class="mt-2 flex items-center gap-2">
                    <span class="text-sm">{mmss(m.plannedSec)}</span>
                    {#if m.pacing === 'locked'}
                      <span class="px-1 rounded-sm border border-[var(--line)]" title="Locked: always gets its planned time">locked</span>
                    {/if}
                    {#if m.onTimeUp === 'hold'}
                      <span class="px-1 rounded-sm border border-[var(--line)]" title="Holds when time runs out">hold</span>
                    {/if}
                  </div>
                </button>
                <button
                  type="button"
                  class="absolute top-1 right-1 w-6 h-6 rounded-sm hover:text-[var(--bad)] cursor-pointer {label}"
                  onclick={() => removeModule(i)}
                  aria-label="Remove {m.title}">x</button
                >
              </div>
              {#if !(hasExit && i === modCount - 1)}<div class="w-6 self-center text-center {label}" aria-hidden="true">-&gt;</div>{/if}
            </div>
          {/snippet}

          {#snippet endSlot(category: 'bellwork' | 'exit-ticket', text: string)}
            <div role="listitem" class="flex items-stretch">
              <button
                type="button"
                class="{tile} w-28 min-h-[6.5rem] p-2 border-dashed border-[var(--line)] hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer {label}"
                onclick={() => addPinned(category)}
                disabled={modCount >= LIMITS.modules}>{text}</button
              >
              {#if category === 'bellwork'}<div class="w-6 self-center text-center {label}" aria-hidden="true">-&gt;</div>{/if}
            </div>
          {/snippet}

          {#if !hasBellwork}{@render endSlot('bellwork', '+ bellwork')}{/if}
          {#each beforePlus as m, i (m.id)}
            {@render moduleTile(m, i)}
          {/each}

          <div role="listitem" class="flex items-stretch">
            {#if adding === 'type'}
              <div class="{tile} w-52 p-2 border-dashed border-[var(--accent)] space-y-1">
                {#each MENU_TYPES as t}
                  <button
                    type="button"
                    class="flex justify-between w-full text-left px-2 py-1 rounded-sm hover:bg-[var(--well-strong)] cursor-pointer"
                    onclick={() => (t === 'activity' ? (adding = 'activity') : addModule(t))}
                  >
                    <span><span class="font-mono {label} mr-1">{TYPE_MARK[t]}</span>{MODULE_TYPES[t].label}</span>
                    {#if t === 'activity'}<span class={label}>&gt;</span>{/if}
                  </button>
                {/each}
                <button type="button" class="block w-full text-left px-2 py-1 {label} hover:text-[var(--accent)] cursor-pointer" onclick={() => (adding = null)}>cancel</button>
              </div>
            {:else if adding === 'activity'}
              <div class="{tile} w-52 p-2 border-dashed border-[var(--accent)] space-y-1">
                <div class="px-2 {label}">what kind of activity?</div>
                {#each ACTIVITY_MENU as c}
                  <button
                    type="button"
                    class="block w-full text-left px-2 py-1 rounded-sm hover:bg-[var(--well-strong)] cursor-pointer"
                    onclick={() => (c.id === 'questions' ? addModule('prompt', 'check-in') : addModule('activity', c.id as ActivityCategory))}
                    >{c.label}</button
                  >
                {/each}
                <button type="button" class="block w-full text-left px-2 py-1 {label} hover:text-[var(--accent)] cursor-pointer" onclick={() => (adding = 'type')}>&lt;- back</button>
              </div>
            {:else if lesson.modules.length < LIMITS.modules}
              <button
                type="button"
                class="{tile} w-16 min-h-[6.5rem] border-dashed border-[var(--line)] hover:border-[var(--accent)] hover:text-[var(--accent)] text-2xl cursor-pointer"
                onclick={() => (adding = 'type')}
                aria-label="Add a module">+</button
              >
            {/if}
            {#if hasExit || modCount < LIMITS.modules}<div class="w-6 self-center text-center {label}" aria-hidden="true">-&gt;</div>{/if}
          </div>
          {#if hasExit && lesson}
            {@render moduleTile(lesson.modules[modCount - 1], modCount - 1)}
          {:else}
            {@render endSlot('exit-ticket', '+ exit ticket')}
          {/if}
        </div>

        <!-- timeline against the duration -->
        <div class="space-y-1">
          <div class="flex h-5 w-full rounded-sm overflow-hidden border border-[var(--line)] bg-[var(--well)]">
            {#each lesson.modules as m (m.id)}
              <button
                type="button"
                class="h-full border-r border-[var(--bg-surface)] cursor-pointer {selected === m.id ? 'bg-[var(--accent)]' : 'bg-[var(--edge)] hover:bg-[var(--accent)]'} {m.pacing === 'locked' ? 'opacity-60' : ''}"
                style="width: {(m.plannedSec / scale) * 100}%"
                title="{m.title}: {mmss(m.plannedSec)}"
                aria-label="{m.title}: {mmss(m.plannedSec)}"
                onclick={() => (selected = m.id)}
              ></button>
            {/each}
          </div>
          <div class="flex flex-wrap justify-between gap-2">
            <span>{mmss(planned)} of {mmss(lesson.durationSec)} planned</span>
            {#if planned < lesson.durationSec}
              <span class={label}>
                {mmss(lesson.durationSec - planned)} unplanned:
                {hasFlex ? 'flex modules will stretch (up to 1.5x)' : 'add a module to fill the time'}
              </span>
            {:else if planned > lesson.durationSec}
              <span class="text-[var(--warn)]">{mmss(planned - lesson.durationSec)} over: flex modules will be squeezed to fit</span>
            {:else}
              <span class="text-[var(--ok)]">fits exactly</span>
            {/if}
          </div>
        </div>
      </section>

      <!-- utility zone: tools you reach for when you need them, collapsed by default -->
      <aside class="space-y-2 min-w-0" aria-label="Utilities">
        <details class="rounded-md border-2 border-[var(--line)] bg-[var(--bg-surface)]">
          <summary class="cursor-pointer p-3 {heading}">// what if a module runs long?</summary>
          <div class="p-3 pt-0 space-y-3">
            {#if preview}
              {@const p = preview}
              {@const rest = lesson.modules.slice(p.index + 1)}
              <div class="space-y-2">
                <div class="flex flex-wrap items-center gap-2">
                  <span>if</span>
                  <select class="{field} p-1 flex-1 min-w-0" bind:value={previewIndex}>
                    {#each lesson.modules.slice(0, -1) as m, i (m.id)}<option value={i}>{i + 1}. {m.title}</option>{/each}
                  </select>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  <span>runs</span>
                  <input class="{field} w-16 p-1" type="number" step="0.5" min="-60" max="60" bind:value={previewMin} aria-label="Minutes over (negative = short)" />
                  <span>min {previewMin < 0 ? 'short' : 'long'}; the rest become:</span>
                </div>
              </div>
              <table class="text-left w-full">
                <tbody>
                  {#each rest as m, k (m.id)}
                    {@const now = p.result.seconds[k]}
                    <tr class="border-t border-[var(--border-color)]">
                      <td class="pr-2 py-1">{p.index + 2 + k}. {m.title}{m.pacing === 'locked' ? ' (locked)' : ''}</td>
                      <td class="pr-2 {label} whitespace-nowrap">{mmss(m.plannedSec)}</td>
                      <td class="pr-2">-&gt;</td>
                      <td class="font-bold whitespace-nowrap {now < m.plannedSec ? 'text-[var(--warn)]' : now > m.plannedSec ? 'text-[var(--ok)]' : ''}">{mmss(now)}</td>
                    </tr>
                  {/each}
                </tbody>
              </table>
              {#if p.result.overSec > 0}
                <p class="text-[var(--warn)]">// still {mmss(p.result.overSec)} over at the bell: you'd skip a module or shorten a locked one.</p>
              {/if}
              {#if p.result.spareSec > 0}
                <p class={label}>// {mmss(p.result.spareSec)} spare for you to place.</p>
              {/if}
              <p class="{label} help-text">// the bell doesn't move: locked modules keep their time and flex modules share the rest.</p>
            {:else}
              <p class={label}>add at least two modules to try this.</p>
            {/if}
          </div>
        </details>
      </aside>
    </div>

    <!-- the open tile's panel -->
    {#if selected === 'lesson' || selectedIndex < 0}
      <WhenPanel lessonId={lesson.id} durationSec={lesson.durationSec} archived={lesson.archived} bind:runs />
      {#if lesson.modules.length === 0}
        <p class="{label} help-text">// add a bellwork and exit ticket with the slots at each end, and everything else with the + tile.</p>
      {/if}
    {:else}
      {#key selected}
        <ModuleSettings
          bind:module={lesson.modules[selectedIndex]}
          {notes}
          index={selectedIndex}
          count={lesson.modules.length}
          canLeft={canMove(lesson.modules, selectedIndex, selectedIndex - 1)}
          canRight={canMove(lesson.modules, selectedIndex, selectedIndex + 1)}
          onmove={(to) => move(selectedIndex, to)}
          onremove={() => removeModule(selectedIndex)}
        />
      {/key}
    {/if}
  </div>
{/if}
