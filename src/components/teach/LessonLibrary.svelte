<!-- src/components/teach/LessonLibrary.svelte -->
<!-- Curriculum › Library: every lesson the teacher owns. Lessons live here; units only point to
     them. Filters: search, course or unit (or "not in any course"), class (its course's lessons),
     and archived. [browse shared library] opens the lessons other teachers shared. -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '../../lib/api.ts';
  import { lessonFromMarkdown } from '../../lib/lesson/exportMd.ts';
  import { mmss } from '../../lib/lesson/time.ts';
  import { btn, btnMain, field, heading, label } from './ui.ts';

  type UnitRef = { unitId: string; unitTitle: string; courseId: string; courseTitle: string; floating: boolean };
  type Summary = {
    id: string;
    title: string;
    topic: string;
    durationSec: number;
    archived: boolean;
    updatedAt: number;
    moduleCount: number;
    plannedSec: number;
    nextRunAt: number | null;
    units?: UnitRef[];
  };
  type Cls = { id: string; name: string; period: string; archived: boolean; courseId: string | null };

  let lessons = $state<Summary[]>([]);
  let classes = $state<Cls[]>([]);
  let loaded = $state(false);
  let error = $state('');
  let busy = $state(false);

  let search = $state('');
  /** '' all · 'none' not in any course · 'c:<id>' a course · 'u:<id>' a unit */
  let where = $state('');
  let classId = $state('');
  let showArchived = $state(false);

  onMount(async () => {
    try {
      const [l, c] = await Promise.all([api<{ lessons: Summary[] }>('/api/teach/lessons'), api<{ classes: Cls[] }>('/api/teach/classes')]);
      lessons = l.lessons;
      classes = c.classes.filter((x) => !x.archived);
      const q = new URLSearchParams(location.search);
      if (q.get('unit')) where = `u:${q.get('unit')}`;
      else if (q.get('course')) where = `c:${q.get('course')}`;
      loaded = true;
    } catch (e) {
      error = (e as Error).message;
    }
  });

  /** Courses and their units, from the lessons' unit links. */
  const courses = $derived.by(() => {
    const m = new Map<string, { id: string; title: string; units: Map<string, string> }>();
    for (const l of lessons)
      for (const u of l.units ?? []) {
        const c = m.get(u.courseId) ?? { id: u.courseId, title: u.courseTitle, units: new Map() };
        c.units.set(u.unitId, u.unitTitle);
        m.set(u.courseId, c);
      }
    return [...m.values()];
  });

  const shown = $derived.by(() => {
    const q = search.trim().toLowerCase();
    const course = classId ? classes.find((c) => c.id === classId)?.courseId ?? '__none__' : null;
    return lessons.filter((l) => {
      if (!showArchived && l.archived) return false;
      if (q && !`${l.title} ${l.topic}`.toLowerCase().includes(q)) return false;
      const us = l.units ?? [];
      if (where === 'none' && us.length) return false;
      if (where.startsWith('c:') && !us.some((u) => u.courseId === where.slice(2))) return false;
      if (where.startsWith('u:') && !us.some((u) => u.unitId === where.slice(2))) return false;
      if (course !== null && !us.some((u) => u.courseId === course)) return false;
      return true;
    });
  });

  async function newLesson() {
    error = '';
    busy = true;
    try {
      const { lesson } = await api<{ lesson: { id: string } }>('/api/teach/lessons', { body: {} });
      location.href = `/teach/lesson?id=${lesson.id}`;
    } catch (e) {
      error = (e as Error).message;
      busy = false;
    }
  }

  /** A lesson from an exported .md file becomes a new lesson. */
  async function importMd(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    error = '';
    if (file.size > 1_000_000) {
      error = 'That file is too big to be a lesson.';
      return;
    }
    const read = lessonFromMarkdown(await file.text());
    if ('error' in read) {
      error = read.error;
      return;
    }
    busy = true;
    try {
      const { lesson } = await api<{ lesson: { id: string } }>('/api/teach/lessons', { body: { import: read.lesson } });
      location.href = `/teach/lesson?id=${lesson.id}`;
    } catch (err) {
      error = (err as Error).message;
      busy = false;
    }
  }

  const edited = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
</script>

<section class="space-y-4 text-xs">
  {#if error}<p class="p-3 rounded-sm border border-[var(--bad)] text-[var(--bad)]">{error}</p>{/if}

  <div class="flex flex-wrap justify-between items-center gap-2">
    <h2 class={heading}>// my lessons ({shown.length})</h2>
    <div class="flex flex-wrap items-center gap-2">
      <a href="/teach/library" class={btn}>[browse shared library]</a>
      <label class="{btn} cursor-pointer" title="A lesson exported with [export .md]">
        [import .md]
        <input type="file" accept=".md,text/markdown,text/plain" class="sr-only" onchange={importMd} disabled={busy} />
      </label>
      <button type="button" class={btnMain} onclick={newLesson} disabled={busy}>[+ new lesson]</button>
    </div>
  </div>

  <div class="flex flex-wrap items-center gap-2">
    <input class="{field} p-1 w-56" bind:value={search} placeholder="search lessons" aria-label="Search lessons" />
    <select class="{field} p-1 w-auto" bind:value={where} aria-label="Course or unit">
      <option value="">all courses</option>
      <option value="none">not in any course</option>
      {#each courses as c (c.id)}
        <option value="c:{c.id}">{c.title}</option>
        {#each [...c.units] as [uid, title] (uid)}
          <option value="u:{uid}">&nbsp;&nbsp;› {title}</option>
        {/each}
      {/each}
    </select>
    {#if classes.length}
      <select class="{field} p-1 w-auto" bind:value={classId} aria-label="Class">
        <option value="">all classes</option>
        {#each classes as c (c.id)}<option value={c.id}>{c.period} · {c.name}{c.courseId ? '' : ' (no course)'}</option>{/each}
      </select>
    {/if}
    <label class="flex items-center gap-1"><input type="checkbox" bind:checked={showArchived} /> archived</label>
  </div>

  {#if loaded && !lessons.length}
    <p class={label}>no lessons yet. start with [+ new lesson].</p>
  {:else if loaded && !shown.length}
    <p class={label}>// no lessons match.</p>
  {/if}

  <ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    {#each shown as l (l.id)}
      <li>
        <a
          href="/teach/lesson?id={l.id}"
          class="block h-full p-4 rounded-md border border-[var(--line)] bg-[var(--bg-surface)] hover:border-[var(--accent)] transition-colors space-y-1"
        >
          <div class="text-sm font-bold">{l.title}{#if l.archived}<span class="{label} font-normal"> · archived</span>{/if}</div>
          {#if l.topic}<div>{l.topic}</div>{/if}
          <div class={label}>{l.moduleCount} module{l.moduleCount === 1 ? '' : 's'} · {mmss(l.plannedSec)} of {mmss(l.durationSec)} planned</div>
          {#if l.units?.length}
            <div class="flex flex-wrap gap-1">
              {#each l.units as u (u.unitId)}
                <span class="px-1 rounded-sm border border-[var(--line)] {label}" title="{u.courseTitle} › {u.unitTitle}">{u.unitTitle}{u.floating ? ' (extra)' : ''}</span>
              {/each}
            </div>
          {/if}
          <div class={label}>
            {l.nextRunAt
              ? `next: ${new Date(l.nextRunAt).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
              : `edited ${edited(l.updatedAt)}`}
          </div>
        </a>
      </li>
    {/each}
  </ul>
</section>
