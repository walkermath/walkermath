<!-- src/components/teach/CoursesView.svelte -->
<!-- Curriculum › Courses: semantic zoom, one level per address so back and bookmarks work.
       /teach/courses               the courses (create, reorder, hide inactive)
       /teach/courses?course=ID     a course: its units in order, documents, the classes following it
       /teach/courses?unit=ID       a unit: the chain of lessons, floating lessons, documents
       /teach/lesson?id=ID          a lesson (the lesson builder)
     A breadcrumb shows where you are. -->
<script lang="ts">
  import { notify, pulseActive } from '../../lib/dialogs.ts';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.ts';
  import CourseOverview from './CourseOverview.svelte';
  import UnitOverview from './UnitOverview.svelte';
  import { btn, btnMain, field, heading, label } from './ui.ts';

  type Course = {
    id: string;
    title: string;
    active: boolean;
    visible: boolean;
    unitCount: number;
    lessonCount: number;
    classes: { id: string; name: string; period: string }[];
  };

  const q = new URLSearchParams(location.search);
  const courseId = q.get('course');
  const unitId = q.get('unit');

  let courses = $state<Course[]>([]);
  let loaded = $state(false);
  let needsMigration = $state(false);
  let error = $state('');
  let busy = $state(false);
  let newTitle = $state('');
  let dragFrom = $state<number | null>(null);

  const HIDE_KEY = 'wm_hide_inactive_courses';
  let hideInactive = $state(false);
  try {
    hideInactive = localStorage.getItem(HIDE_KEY) === '1';
  } catch {
    hideInactive = false;
  }
  $effect(() => {
    try {
      localStorage.setItem(HIDE_KEY, hideInactive ? '1' : '0');
    } catch {
      // not remembered
    }
  });

  const shown = $derived(courses.filter((c) => !hideInactive || c.active));

  onMount(async () => {
    if (courseId || unitId) return;
    try {
      const r = await api<{ courses: Course[]; needsMigration?: boolean }>('/api/teach/courses');
      courses = r.courses;
      needsMigration = !!r.needsMigration;
    } catch (e) {
      error = (e as Error).message;
    } finally {
      loaded = true;
    }
  });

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

  const create = () =>
    act(async () => {
      const { course } = await api<{ course: { id: string } }>('/api/teach/courses', { body: { title: newTitle } });
      location.href = `/teach/courses?course=${course.id}`;
    });

  const move = (from: number, to: number) =>
    act(async () => {
      if (to < 0 || to >= courses.length || from === to) return;
      const next = [...courses];
      const [c] = next.splice(from, 1);
      next.splice(to, 0, c);
      courses = next;
      courses = (await api<{ courses: Course[] }>('/api/teach/courses', { body: { order: next.map((x) => x.id) } })).courses;
    });
</script>

<div class="space-y-4 text-xs">
  {#if courseId}
    <CourseOverview {courseId} />
  {:else if unitId}
    <UnitOverview {unitId} />
  {:else}
    <nav class={label} aria-label="Breadcrumb"><span class="text-[var(--text-primary)] font-bold">Courses</span></nav>
    {#if error}<p class="p-3 rounded-sm border border-[var(--bad)] text-[var(--bad)]">{error}</p>{/if}
    {#if needsMigration}
      <p class="p-3 rounded-sm border border-[var(--warn)] text-[var(--warn)]">// courses need migration 0018 (see docs/lessons-setup.md).</p>
    {/if}

    <div class="flex flex-wrap items-center gap-2">
      <h2 class="{heading} flex-1">// courses ({shown.length})</h2>
      <label class="flex items-center gap-1"><input type="checkbox" bind:checked={hideInactive} /> hide inactive</label>
    </div>

    {#if !loaded}
      <p class={label}>loading...</p>
    {:else if !courses.length}
      <p class={label}>// no courses yet. a course holds units in order; units point to lessons in your library.</p>
    {/if}

    <ul class="space-y-2" role="list">
      {#each shown as c (c.id)}
        {@const i = courses.indexOf(c)}
        <li
          class="flex gap-2 items-start p-3 rounded-md border bg-[var(--bg-surface)] {dragFrom === i ? 'opacity-50' : ''} border-[var(--line)] hover:border-[var(--accent)]"
          draggable="true"
          ondragstart={() => (dragFrom = i)}
          ondragend={() => (dragFrom = null)}
          ondragover={(e) => dragFrom !== null && e.preventDefault()}
          ondrop={(e) => {
            e.preventDefault();
            if (dragFrom !== null) move(dragFrom, i);
            dragFrom = null;
          }}
        >
          <span class="cursor-grab {label} select-none pt-1" aria-hidden="true" title="Drag to reorder">⠿</span>
          <a href="/teach/courses?course={c.id}" class="flex-1 min-w-0 space-y-0.5">
            <div class="text-sm font-bold">
              {c.title}
              {#if !c.active}<span class="{label} font-normal"> · inactive</span>{/if}
              {#if c.visible}<span class="text-[var(--ok)] font-normal"> · students can see it</span>{/if}
            </div>
            <div class={label}>
              {c.unitCount} unit{c.unitCount === 1 ? '' : 's'} · {c.lessonCount} lesson{c.lessonCount === 1 ? '' : 's'}
              {#if c.classes.length} · {c.classes.map((x) => x.period).join(', ')}{/if}
            </div>
          </a>
          <div class="flex flex-col gap-0.5">
            <button type="button" class="hover:text-[var(--accent)] cursor-pointer disabled:opacity-40" disabled={busy || i === 0} onclick={() => move(i, i - 1)} aria-label="Move {c.title} up">[up]</button>
            <button type="button" class="hover:text-[var(--accent)] cursor-pointer disabled:opacity-40" disabled={busy || i === courses.length - 1} onclick={() => move(i, i + 1)} aria-label="Move {c.title} down">[down]</button>
          </div>
        </li>
      {/each}
    </ul>

    <form
      class="flex gap-2 max-w-md"
      onsubmit={(e) => {
        e.preventDefault();
        if (newTitle.trim()) create();
      }}
    >
      <input class="{field} p-1" bind:value={newTitle} maxlength="120" placeholder="new course, e.g. Algebra 2" aria-label="New course title" />
      <button type="submit" class={btnMain} disabled={busy || !newTitle.trim() || needsMigration}>[+ course]</button>
    </form>
    <p class="{label} help-text">// lessons stay in your library: a unit points to them, so one lesson can be in several units, and deleting a course never deletes a lesson.</p>
  {/if}
</div>
