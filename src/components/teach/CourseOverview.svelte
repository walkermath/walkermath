<!-- src/components/teach/CourseOverview.svelte -->
<!-- A course (/teach/courses?course=ID): its units linked in order (drag or [up]/[down]), course
     documents, the classes following it, and its switches: active, and students can see it. -->
<script lang="ts">
  import { confirmDialog, notify, pulseActive } from '../../lib/dialogs.ts';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.ts';
  import DocumentsPanel from './DocumentsPanel.svelte';
  import { btn, btnDanger, btnMain, field, heading, label, panel } from './ui.ts';

  type LessonRef = { id: string; title: string; topic: string; archived: boolean };
  type Unit = { id: string; title: string; visible: boolean; chain: LessonRef[]; floating: LessonRef[] };
  type View = {
    course: { id: string; title: string; active: boolean; visible: boolean };
    units: Unit[];
    documents: any[];
    classes: { id: string; name: string; period: string }[];
  };

  let { courseId }: { courseId: string } = $props();

  let view = $state<View | null>(null);
  let title = $state('');
  let newUnit = $state('');
  let error = $state('');
  let busy = $state(false);
  let dragFrom = $state<number | null>(null);

  onMount(async () => {
    try {
      set(await api<View>(`/api/teach/courses/${courseId}`));
    } catch (e) {
      error = e instanceof ApiError && e.status === 404 ? 'Course not found.' : (e as Error).message;
    }
  });

  function set(v: View) {
    view = v;
    title = v.course.title;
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

  const patch = (body: Record<string, unknown>) => act(async () => set(await api<View>(`/api/teach/courses/${courseId}`, { method: 'PATCH', body })));

  const addUnit = () =>
    act(async () => {
      await api(`/api/teach/courses/${courseId}/units`, { body: { title: newUnit } });
      newUnit = '';
      set(await api<View>(`/api/teach/courses/${courseId}`));
    });

  function move(from: number, to: number) {
    if (!view || to < 0 || to >= view.units.length || from === to) return;
    const next = [...view.units];
    const [u] = next.splice(from, 1);
    next.splice(to, 0, u);
    view.units = next;
    patch({ unitOrder: next.map((u) => u.id) });
  }

  const remove = () =>
    act(async () => {
      if (!view || !(await confirmDialog(`Delete the course "${view.course.title}" and its units and documents?\n\nIts lessons stay in your library.`, { confirmLabel: 'Delete course', danger: true }))) return;
      await api(`/api/teach/courses/${courseId}`, { method: 'DELETE' });
      location.href = '/teach/courses';
    });
</script>

<nav class={label} aria-label="Breadcrumb">
  <a class="hover:text-[var(--accent)]" href="/teach/courses">Courses</a> ›
  <span class="text-[var(--text-primary)] font-bold">{view?.course.title ?? '…'}</span>
</nav>

{#if error}<p class="p-3 rounded-sm border border-[var(--bad)] text-[var(--bad)]">{error}</p>{/if}

{#if view}
  <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] items-start">
    <div class="space-y-4 min-w-0">
      <section class="{panel} space-y-3">
        <input
          class="{field} text-lg font-bold"
          bind:value={title}
          maxlength="120"
          aria-label="Course title"
          onchange={() => title.trim() && title !== view?.course.title && patch({ title })}
        />
        <div class="flex flex-wrap gap-4">
          <label class="flex items-center gap-2">
            <input type="checkbox" checked={view.course.active} disabled={busy} onchange={(e) => patch({ active: e.currentTarget.checked })} />
            active <span class="{label} help-text">(inactive courses can be hidden)</span>
          </label>
          <label class="flex items-center gap-2">
            <input type="checkbox" checked={view.course.visible} disabled={busy} onchange={(e) => patch({ visible: e.currentTarget.checked })} />
            students can see it <span class="{label} help-text">(then only visible units and documents)</span>
          </label>
        </div>
        <div class={label}>
          {#if view.classes.length}
            followed by {view.classes.map((c) => `${c.period} ${c.name}`).join(', ')}
          {:else}
            no class follows this course yet: set it on a class under <a class="underline hover:text-[var(--accent)]" href="/teach/classes">Classes</a>.
          {/if}
        </div>
      </section>

      <section class="space-y-2">
        <h2 class={heading}>// units ({view.units.length})</h2>
        {#if !view.units.length}<p class={label}>// no units yet.</p>{/if}
        <ol class="space-y-0" role="list">
          {#each view.units as u, ui (u.id)}
            <li class="relative">
              {#if ui > 0}<div class="ml-6 h-3 border-l-2 border-[var(--line)]" aria-hidden="true"></div>{/if}
              <div
                class="flex gap-2 items-start p-3 rounded-md border bg-[var(--bg-surface)] {dragFrom === ui ? 'opacity-50' : ''} border-[var(--line)] hover:border-[var(--accent)]"
                draggable="true"
                role="listitem"
                ondragstart={() => (dragFrom = ui)}
                ondragend={() => (dragFrom = null)}
                ondragover={(e) => dragFrom !== null && e.preventDefault()}
                ondrop={(e) => {
                  e.preventDefault();
                  if (dragFrom !== null) move(dragFrom, ui);
                  dragFrom = null;
                }}
              >
                <span class="cursor-grab {label} select-none pt-0.5" aria-hidden="true" title="Drag to reorder">⠿</span>
                <span class="font-bold w-6 shrink-0">{ui + 1}</span>
                <a href="/teach/courses?unit={u.id}" class="flex-1 min-w-0 space-y-0.5">
                  <div class="text-sm font-bold">{u.title}{#if u.visible}<span class="text-[var(--ok)] font-normal"> · visible</span>{/if}</div>
                  <div class="{label} truncate">
                    {u.chain.length} lesson{u.chain.length === 1 ? '' : 's'}{u.floating.length ? ` + ${u.floating.length} extra` : ''}
                    {#if u.chain.length}: {u.chain.map((l) => l.title).join(' → ')}{/if}
                  </div>
                </a>
                <div class="flex flex-col gap-0.5">
                  <button type="button" class="hover:text-[var(--accent)] cursor-pointer disabled:opacity-40" disabled={busy || ui === 0} onclick={() => move(ui, ui - 1)} aria-label="Move {u.title} up">[up]</button>
                  <button type="button" class="hover:text-[var(--accent)] cursor-pointer disabled:opacity-40" disabled={busy || ui === view.units.length - 1} onclick={() => move(ui, ui + 1)} aria-label="Move {u.title} down">[down]</button>
                </div>
              </div>
            </li>
          {/each}
        </ol>
        <form
          class="flex gap-2 max-w-md"
          onsubmit={(e) => {
            e.preventDefault();
            if (newUnit.trim()) addUnit();
          }}
        >
          <input class="{field} p-1" bind:value={newUnit} maxlength="120" placeholder="new unit, e.g. Unit 3: Polynomials" aria-label="New unit title" />
          <button type="submit" class={btnMain} disabled={busy || !newUnit.trim()}>[+ unit]</button>
        </form>
      </section>

      {#if view.units.some((u) => u.chain.length || u.floating.length)}
        <section class="{panel}">
          <h3 class={heading}>Look back</h3>
          <p class="mt-1 text-xs {label} help-text">// compare your boards from each delivery of a lesson and keep the best of them for students</p>
          <ul class="mt-2 space-y-1 text-xs">
            {#each view.units as u (u.id)}
              {#each [...u.chain, ...u.floating] as l (l.id)}
                <li>
                  {l.title}
                  <a class="ml-2 underline hover:text-[var(--accent)]" href="/teach/lessons?lookback={l.id}">[look back]</a>
                </li>
              {/each}
            {/each}
          </ul>
        </section>
      {/if}

      <div class="pt-2">
        <button type="button" class="{btnDanger} ml-auto" disabled={busy} onclick={remove}>[delete course]</button>
        <a class="{btn} ml-2" href="/teach/lessons?course={courseId}">[its lessons in the library]</a>
      </div>
    </div>

    <aside class="{panel}">
      <DocumentsPanel {courseId} bind:documents={view.documents} />
    </aside>
  </div>
{/if}
