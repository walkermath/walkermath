<!-- src/components/teach/UnitOverview.svelte -->
<!-- A unit (/teach/courses?unit=ID):
       - The chain: library lessons in order, linked like modules (drag or [up]/[down]).
       - Floating lessons: in the unit but not in the sequence (reteach, catch-up, extra practice).
         Drag one into the chain, or [into chain], when it should be part of the plan.
       - Each lesson shows which classes following the course have had it, or have it scheduled.
       - [+ lesson] adds one from the library (or a new one); unit documents; prev/next unit. -->
<script lang="ts">
  import { confirmDialog, notify, pulseActive } from '../../lib/dialogs.ts';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.ts';
  import DocumentsPanel from './DocumentsPanel.svelte';
  import { btn, btnDanger, btnMain, field, heading, label, niceDate, panel } from './ui.ts';

  type LessonRef = { id: string; title: string; topic: string; archived: boolean };
  type Delivery = { runId: string; classId: string; period: string; date: string; status: string };
  type View = {
    unit: { id: string; title: string; visible: boolean };
    course: { id: string; title: string };
    units: { id: string; title: string }[];
    chain: LessonRef[];
    floating: LessonRef[];
    documents: any[];
    classes: { id: string; name: string; period: string }[];
    deliveries: Record<string, Delivery[]>;
  };
  type Lesson = { id: string; title: string; topic: string; archived: boolean };

  let { unitId }: { unitId: string } = $props();

  let view = $state<View | null>(null);
  let title = $state('');
  let error = $state('');
  let busy = $state(false);
  let library = $state<Lesson[] | null>(null);
  let adding = $state<'chain' | 'floating' | null>(null);
  let search = $state('');
  let drag = $state<{ from: 'chain' | 'floating'; i: number } | null>(null);

  onMount(async () => {
    try {
      set(await api<View>(`/api/teach/units/${unitId}`));
    } catch (e) {
      error = e instanceof ApiError && e.status === 404 ? 'Unit not found.' : (e as Error).message;
    }
  });

  function set(v: View) {
    view = v;
    title = v.unit.title;
  }

  async function act(task: () => Promise<void>) {
    busy = true;
    error = '';
    try {
      await task();
      pulseActive();
    } catch (e) {
      error = e instanceof ApiError ? e.message : 'Could not save that.';
      notify(error, 'bad');
    } finally {
      busy = false;
    }
  }

  const patch = (body: Record<string, unknown>) => act(async () => set(await api<View>(`/api/teach/units/${unitId}`, { method: 'PATCH', body })));

  /** Saves the chain and floating lessons as they are now. */
  function saveLessons(chain: LessonRef[], floating: LessonRef[]) {
    if (!view) return;
    view.chain = chain;
    view.floating = floating;
    patch({ lessons: [...chain.map((l) => ({ lessonId: l.id })), ...floating.map((l) => ({ lessonId: l.id, floating: true }))] });
  }

  /** Moves a lesson within or between the chain and the floating lessons. */
  function moveLesson(from: 'chain' | 'floating', i: number, to: 'chain' | 'floating', j: number) {
    if (!view) return;
    const lists = { chain: [...view.chain], floating: [...view.floating] };
    const [l] = lists[from].splice(i, 1);
    if (!l) return;
    lists[to].splice(Math.max(0, Math.min(j, lists[to].length)), 0, l);
    saveLessons(lists.chain, lists.floating);
  }

  function removeLesson(from: 'chain' | 'floating', i: number) {
    if (!view) return;
    const lists = { chain: [...view.chain], floating: [...view.floating] };
    lists[from].splice(i, 1);
    saveLessons(lists.chain, lists.floating);
  }

  async function openAdd(where: 'chain' | 'floating') {
    adding = where;
    search = '';
    if (!library) {
      try {
        library = (await api<{ lessons: Lesson[] }>('/api/teach/lessons')).lessons;
      } catch (e) {
        error = (e as Error).message;
      }
    }
  }

  const inUnit = $derived(new Set([...(view?.chain ?? []), ...(view?.floating ?? [])].map((l) => l.id)));
  const candidates = $derived(
    (library ?? [])
      .filter((l) => !l.archived && !inUnit.has(l.id) && `${l.title} ${l.topic}`.toLowerCase().includes(search.trim().toLowerCase()))
      .slice(0, 12)
  );

  function add(l: Lesson) {
    if (!view || !adding) return;
    const ref = { id: l.id, title: l.title, topic: l.topic, archived: l.archived };
    if (adding === 'chain') saveLessons([...view.chain, ref], view.floating);
    else saveLessons(view.chain, [...view.floating, ref]);
    adding = null;
  }

  const createAndAdd = () =>
    act(async () => {
      if (!view || !adding) return;
      const t = search.trim() || 'Untitled lesson';
      const { lesson } = await api<{ lesson: Lesson }>('/api/teach/lessons', { body: { title: t } });
      const ref = { id: lesson.id, title: lesson.title, topic: lesson.topic ?? '', archived: false };
      const chain = adding === 'chain' ? [...view.chain, ref] : view.chain;
      const floating = adding === 'floating' ? [...view.floating, ref] : view.floating;
      adding = null;
      set(
        await api<View>(`/api/teach/units/${unitId}`, {
          method: 'PATCH',
          body: { lessons: [...chain.map((l) => ({ lessonId: l.id })), ...floating.map((l) => ({ lessonId: l.id, floating: true }))] }
        })
      );
      library = null;
    });

  const remove = () =>
    act(async () => {
      if (!view || !(await confirmDialog(`Delete the unit "${view.unit.title}" and its documents?\n\nIts lessons stay in your library.`, { confirmLabel: 'Delete unit', danger: true }))) return;
      await api(`/api/teach/units/${unitId}`, { method: 'DELETE' });
      location.href = `/teach/courses?course=${view.course.id}`;
    });

  const at = $derived(view ? view.units.findIndex((u) => u.id === unitId) : -1);
  const MARK: Record<string, string> = { ended: '✓', live: '●', scheduled: '○' };
  const statusWord: Record<string, string> = { ended: 'taught', live: 'live now', scheduled: 'scheduled' };
</script>

{#snippet lessonCard(l: LessonRef, i: number, where: 'chain' | 'floating')}
  <div
    class="flex gap-2 items-start p-3 rounded-md border bg-[var(--bg-surface)] {drag?.from === where && drag.i === i ? 'opacity-50' : ''} {where === 'floating'
      ? 'border-dashed'
      : ''} border-[var(--line)] hover:border-[var(--accent)]"
    draggable="true"
    role="listitem"
    ondragstart={() => (drag = { from: where, i })}
    ondragend={() => (drag = null)}
    ondragover={(e) => drag && e.preventDefault()}
    ondrop={(e) => {
      e.preventDefault();
      if (drag) moveLesson(drag.from, drag.i, where, i);
      drag = null;
    }}
  >
    <span class="cursor-grab {label} select-none pt-0.5" aria-hidden="true" title="Drag to reorder, or between the chain and floating lessons">⠿</span>
    {#if where === 'chain'}<span class="font-bold w-6 shrink-0">{i + 1}</span>{/if}
    <div class="flex-1 min-w-0 space-y-1">
      <a href="/teach/lesson?id={l.id}" class="text-sm font-bold hover:text-[var(--accent)]">{l.title}</a>
      {#if l.archived}<span class={label}> · archived</span>{/if}
      {#if l.topic}<div class={label}>{l.topic}</div>{/if}
      {#if view && view.classes.length}
        <div class="flex flex-wrap gap-x-3 gap-y-0.5">
          {#each view.classes as c (c.id)}
            {@const ds = (view.deliveries[l.id] ?? []).filter((d) => d.classId === c.id)}
            {#if ds.length}
              {#each ds as d (d.runId)}
                <span class={d.status === 'ended' ? 'text-[var(--ok)]' : d.status === 'live' ? 'text-[var(--accent)]' : label} title="{c.period}: {statusWord[d.status]} {niceDate(d.date)}">
                  {MARK[d.status]} {c.period} {niceDate(d.date)}
                </span>
              {/each}
            {:else}
              <span class="{label} opacity-60" title="{c.period}: not scheduled">· {c.period}</span>
            {/if}
          {/each}
        </div>
      {/if}
    </div>
    <div class="flex flex-col items-end gap-0.5 shrink-0">
      {#if where === 'chain'}
        <div class="flex gap-1">
          <button type="button" class="hover:text-[var(--accent)] cursor-pointer disabled:opacity-40" disabled={busy || i === 0} onclick={() => moveLesson('chain', i, 'chain', i - 1)} aria-label="Move {l.title} up">[up]</button>
          <button type="button" class="hover:text-[var(--accent)] cursor-pointer disabled:opacity-40" disabled={busy || i === (view?.chain.length ?? 0) - 1} onclick={() => moveLesson('chain', i, 'chain', i + 1)} aria-label="Move {l.title} down">[down]</button>
        </div>
        <button type="button" class="hover:text-[var(--accent)] cursor-pointer {label}" disabled={busy} onclick={() => moveLesson('chain', i, 'floating', view?.floating.length ?? 0)} title="Keep it in the unit, out of the sequence">[make extra]</button>
      {:else}
        <button type="button" class="hover:text-[var(--accent)] cursor-pointer" disabled={busy} onclick={() => moveLesson('floating', i, 'chain', view?.chain.length ?? 0)} title="Add it to the end of the sequence">[into chain]</button>
      {/if}
      <button type="button" class="hover:text-[var(--bad)] cursor-pointer {label}" disabled={busy} onclick={() => removeLesson(where, i)} title="Take it out of this unit (it stays in your library)">[remove]</button>
    </div>
  </div>
{/snippet}

{#snippet adder(where: 'chain' | 'floating')}
  {#if adding === where}
    <div class="p-3 rounded-md border border-[var(--accent)] space-y-2">
      <input class="{field} p-1" bind:value={search} placeholder="find a lesson in your library, or type a new lesson's title" aria-label="Find a lesson" />
      {#if library === null}<p class={label}>loading...</p>{/if}
      <ul class="space-y-1">
        {#each candidates as l (l.id)}
          <li>
            <button type="button" class="w-full text-left p-1.5 rounded-sm border border-[var(--line)] hover:border-[var(--accent)] cursor-pointer" onclick={() => add(l)}>
              <span class="font-bold">{l.title}</span>{#if l.topic}<span class={label}> · {l.topic}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
      <div class="flex flex-wrap gap-2">
        <button type="button" class={btn} disabled={busy} onclick={createAndAdd}>[+ new lesson{search.trim() ? `: ${search.trim()}` : ''}]</button>
        <button type="button" class={btn} onclick={() => (adding = null)}>[cancel]</button>
      </div>
    </div>
  {:else}
    <button type="button" class={btn} disabled={busy} onclick={() => openAdd(where)}>[+ {where === 'chain' ? 'lesson' : 'extra lesson'}]</button>
  {/if}
{/snippet}

<nav class={label} aria-label="Breadcrumb">
  <a class="hover:text-[var(--accent)]" href="/teach/courses">Courses</a> ›
  {#if view}<a class="hover:text-[var(--accent)]" href="/teach/courses?course={view.course.id}">{view.course.title}</a> ›{/if}
  <span class="text-[var(--text-primary)] font-bold">{view?.unit.title ?? '…'}</span>
</nav>

{#if error}<p class="p-3 rounded-sm border border-[var(--bad)] text-[var(--bad)]">{error}</p>{/if}

{#if view}
  <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] items-start">
    <div class="space-y-4 min-w-0">
      <section class="{panel} space-y-3">
        <div class="flex flex-wrap items-center gap-2 {label}">
          {#if at > 0}<a class="hover:text-[var(--accent)]" href="/teach/courses?unit={view.units[at - 1].id}">[‹ {view.units[at - 1].title}]</a>{/if}
          <span class="flex-1"></span>
          {#if at >= 0 && at < view.units.length - 1}<a class="hover:text-[var(--accent)]" href="/teach/courses?unit={view.units[at + 1].id}">[{view.units[at + 1].title} ›]</a>{/if}
        </div>
        <input
          class="{field} text-lg font-bold"
          bind:value={title}
          maxlength="120"
          aria-label="Unit title"
          onchange={() => title.trim() && title !== view?.unit.title && patch({ title })}
        />
        <label class="flex items-center gap-2">
          <input type="checkbox" checked={view.unit.visible} disabled={busy} onchange={(e) => patch({ visible: e.currentTarget.checked })} />
          students can see this unit <span class="{label} help-text">(if the course is visible too)</span>
        </label>
        {#if view.classes.length}
          <p class="{label} help-text">// under each lesson: ✓ taught, ● live, ○ scheduled, for each class following the course.</p>
        {/if}
      </section>

      <section class="space-y-2">
        <h2 class={heading}>// the chain ({view.chain.length})</h2>
        {#if !view.chain.length}<p class={label}>// no lessons yet: add them in the order you'll teach them.</p>{/if}
        <ol class="space-y-0" role="list">
          {#each view.chain as l, i (l.id)}
            <li>
              {#if i > 0}<div class="ml-6 h-3 border-l-2 border-[var(--line)]" aria-hidden="true"></div>{/if}
              {@render lessonCard(l, i, 'chain')}
            </li>
          {/each}
        </ol>
        {@render adder('chain')}
      </section>

      <section
        class="space-y-2 pt-2"
        role="list"
        ondragover={(e) => drag && e.preventDefault()}
        ondrop={(e) => {
          if (!drag || drag.from === 'floating') return;
          e.preventDefault();
          moveLesson(drag.from, drag.i, 'floating', view?.floating.length ?? 0);
          drag = null;
        }}
      >
        <h2 class={heading}>// floating lessons ({view.floating.length})</h2>
        <p class="{label} help-text">// in this unit but not in the sequence: reteach, catch-up, extra practice. drag one into the chain if it becomes part of the plan.</p>
        {#each view.floating as l, i (l.id)}
          {@render lessonCard(l, i, 'floating')}
        {/each}
        {@render adder('floating')}
      </section>

      <div class="pt-2">
        <button type="button" class="{btnDanger} ml-auto" disabled={busy} onclick={remove}>[delete unit]</button>
      </div>
    </div>

    <aside class={panel}>
      <DocumentsPanel courseId={view.course.id} unitId={view.unit.id} bind:documents={view.documents} />
    </aside>
  </div>
{/if}
