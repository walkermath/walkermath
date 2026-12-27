<!-- src/components/teach/TeachHomeCalendar.svelte -->
<!-- /teach (Calendar): today's deliveries, the calendar, and the to-do list.
       - Today strip: today's deliveries in bell order, the live or next one first in line.
       - Calendar: school weeks (Mon-Fri) from this week on, with earlier and later weeks on demand.
         Each day lists its deliveries (period, lesson, status, delivery buttons) and a [+] to
         schedule one, suggesting the class's next lesson from its course. Days keep what was
         taught: the calendar is a record as well as a plan.
       - Filter by class (remembered in this browser).
       - To-do list: the teacher's own items plus automatic ones from this data. -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '../../lib/api.ts';
  import { clock12, mmss } from '../../lib/lesson/time.ts';
  import DeliveryButtons from './DeliveryButtons.svelte';
  import ScheduleDialog from './ScheduleDialog.svelte';
  import TodoList from './TodoList.svelte';
  import { addDays, dayName, minutesBetween, mondayOf, schoolDays, shortDate } from '../../lib/teach/days.ts';
  import { btn, heading, label, panel, todayIso } from './ui.ts';

  type Run = {
    id: string;
    lessonId: string;
    lessonTitle: string;
    classId: string;
    className: string;
    period: string;
    date: string;
    startTime: string;
    endTime: string;
    scheduledStart: number;
    status: string;
    plannedSec: number;
    durationSec: number;
  };
  type Cls = { id: string; name: string; period: string; bellStart: string | null; bellEnd: string | null; archived: boolean; courseId: string | null };
  type Lesson = { id: string; title: string; topic: string; archived: boolean; units?: { unitTitle: string; floating: boolean }[] };
  type ToGrade = { lessonId: string; lessonTitle: string; toGrade: number; toRelease: number; runs: { runId: string }[] };

  const today = todayIso();
  const thisMonday = mondayOf(today);

  let first = $state(thisMonday); // first Monday shown
  let weeks = $state(4);
  let runs = $state<Run[]>([]);
  let loadedFrom = $state(''); // the range already fetched
  let loadedTo = $state('');
  let classes = $state<Cls[]>([]);
  let lessons = $state<Lesson[]>([]);
  let toGrade = $state<ToGrade[]>([]);
  let error = $state('');
  let loaded = $state(false);
  let scheduling = $state<string | null>(null); // the day the [+] dialog is open for

  /** Classes shown (ids); empty = all. Remembered in this browser. */
  const FILTER_KEY = 'wm_calendar_classes';
  let shown = $state<string[]>([]);
  try {
    shown = JSON.parse(localStorage.getItem(FILTER_KEY) ?? '[]') || [];
  } catch {
    shown = [];
  }
  function setShown(ids: string[]) {
    shown = ids;
    try {
      localStorage.setItem(FILTER_KEY, JSON.stringify(ids));
    } catch {
      // not remembered: fine
    }
  }

  const active = $derived(classes.filter((c) => !c.archived));
  const visible = (r: Run) => !shown.length || shown.includes(r.classId);
  const mondays = $derived(Array.from({ length: weeks }, (_, i) => addDays(first, i * 7)));
  const lastDay = $derived(addDays(first, weeks * 7 - 3)); // the last Friday shown
  const byDay = $derived.by(() => {
    const m = new Map<string, Run[]>();
    for (const r of runs) if (visible(r)) m.set(r.date, [...(m.get(r.date) ?? []), r]);
    return m;
  });
  const scoreRuns = $derived(new Set(toGrade.flatMap((t) => t.runs.map((r) => r.runId))));
  const todays = $derived(runs.filter((r) => r.date === today).sort((a, b) => a.startTime.localeCompare(b.startTime)));
  const floatingIds = $derived(new Set(lessons.filter((l) => l.units?.length && l.units.every((u) => u.floating)).map((l) => l.id)));

  /** Fetches deliveries for any days in [from, to] not fetched yet (at most 120 days per request). */
  async function fetchRange(from: string, to: string) {
    const parts: [string, string][] = [];
    if (!loadedFrom) parts.push([from, to]);
    else {
      if (from < loadedFrom) parts.push([from, addDays(loadedFrom, -1)]);
      if (to > loadedTo) parts.push([addDays(loadedTo, 1), to]);
    }
    for (const [a, b] of parts) {
      let s = a;
      while (s <= b) {
        const e = addDays(s, 110) < b ? addDays(s, 110) : b;
        const got = (await api<{ runs: Run[] }>(`/api/teach/runs?from=${s}&to=${e}`)).runs;
        runs = [...runs.filter((r) => r.date < s || r.date > e), ...got];
        s = addDays(e, 1);
      }
    }
    loadedFrom = !loadedFrom || from < loadedFrom ? from : loadedFrom;
    loadedTo = !loadedTo || to > loadedTo ? to : loadedTo;
  }

  async function reload() {
    loadedFrom = '';
    loadedTo = '';
    runs = [];
    await fetchRange(first, lastDay);
    toGrade = (await api<{ lessons: ToGrade[] }>('/api/teach/scoring').catch(() => ({ lessons: [] as ToGrade[] }))).lessons;
  }

  onMount(async () => {
    try {
      const [c, l, g] = await Promise.all([
        api<{ classes: Cls[] }>('/api/teach/classes'),
        api<{ lessons: Lesson[] }>('/api/teach/lessons'),
        api<{ lessons: ToGrade[] }>('/api/teach/scoring').catch(() => ({ lessons: [] as ToGrade[] }))
      ]);
      classes = c.classes;
      lessons = l.lessons;
      toGrade = g.lessons;
      // Forget filters for classes that are gone.
      if (shown.some((id) => !c.classes.some((x) => x.id === id))) setShown(shown.filter((id) => c.classes.some((x) => x.id === id)));
      await fetchRange(first, lastDay);
      loaded = true;
    } catch (e) {
      error = (e as Error).message;
    }
  });

  async function earlier() {
    first = addDays(first, -28);
    weeks += 4;
    await fetchRange(first, lastDay).catch((e) => (error = (e as Error).message));
  }
  async function later() {
    weeks += 4;
    await fetchRange(first, lastDay).catch((e) => (error = (e as Error).message));
  }

  /* Automatic to-dos, from what's loaded (never stored). */
  const auto = $derived.by(() => {
    const items: { key: string; text: string; href?: string; tone?: 'warn' }[] = [];
    for (const t of toGrade) {
      const what = [t.toGrade ? `${t.toGrade} to score` : '', t.toRelease ? `${t.toRelease} to release` : ''].filter(Boolean).join(', ');
      items.push({ key: `score-${t.lessonId}`, text: `score ${t.lessonTitle} (${what})`, href: `/teach/score?lesson=${t.lessonId}` });
    }
    if (active.length) {
      const nextWeek = schoolDays(addDays(thisMonday, 7));
      const empty = nextWeek.filter((d) => !runs.some((r) => r.date === d && active.some((c) => c.id === r.classId)));
      if (empty.length) items.push({ key: 'empty-next-week', text: `nothing scheduled next week on ${empty.map(dayName).join(', ')}`, tone: 'warn' });
    }
    for (const r of runs) {
      if (r.status !== 'scheduled' || r.date < today) continue;
      const period = minutesBetween(r.startTime, r.endTime) * 60;
      if (r.plannedSec > period + 30)
        items.push({
          key: `long-${r.id}`,
          text: `${r.lessonTitle} is ${mmss(r.plannedSec)} long, but ${r.period}'s period on ${dayName(r.date)} ${shortDate(r.date)} is ${mmss(period)}`,
          href: `/teach/lesson?id=${r.lessonId}`,
          tone: 'warn'
        });
    }
    return items;
  });

  const STATUS: Record<string, string> = { live: 'live', ended: 'taught', scheduled: '' };
</script>

<div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] items-start text-xs">
  <div class="space-y-6 min-w-0">
    {#if error}<p class="p-3 rounded-sm border border-[var(--bad)] text-[var(--bad)]">{error}</p>{/if}

    <!-- Today -->
    <section class="{panel} space-y-2">
      <div class={heading}>// today · {dayName(today)} {shortDate(today)}</div>
      {#if !loaded}
        <p class={label}>loading...</p>
      {:else if !todays.length}
        <p class={label}>// nothing scheduled today.</p>
      {:else}
        <ul class="divide-y divide-[var(--line)]">
          {#each todays as r (r.id)}
            <li class="py-2 flex flex-wrap gap-x-4 gap-y-1 items-center {r.status === 'live' ? 'font-bold' : ''}">
              <span class="w-32 shrink-0 {label}">{clock12(r.startTime)} - {clock12(r.endTime)}</span>
              <span class="w-36 shrink-0">{r.period} · {r.className}</span>
              <a href="/teach/lesson?id={r.lessonId}" class="text-sm hover:text-[var(--accent)]">{r.lessonTitle}</a>
              <span class="flex-1"></span>
              <DeliveryButtons run={r} toScore={scoreRuns.has(r.id)} />
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <!-- Calendar -->
    <section class="space-y-3">
      <div class="flex flex-wrap items-center gap-2">
        <h2 class="{heading} mr-2">// calendar</h2>
        <span class={label}>classes:</span>
        <button
          type="button"
          class="px-2 py-0.5 rounded-sm border cursor-pointer {!shown.length ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-[var(--line)]'}"
          onclick={() => setShown([])}>all</button
        >
        {#each active as c (c.id)}
          <button
            type="button"
            class="px-2 py-0.5 rounded-sm border cursor-pointer {shown.includes(c.id) ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-[var(--line)]'}"
            aria-pressed={shown.includes(c.id)}
            onclick={() => setShown(shown.includes(c.id) ? shown.filter((x) => x !== c.id) : [...shown, c.id])}
            title="{c.period} · {c.name}">{c.period}</button
          >
        {/each}
        <span class="flex-1"></span>
        <button type="button" class={btn} onclick={earlier}>[earlier weeks]</button>
      </div>

      {#each mondays as monday (monday)}
        <div class="space-y-1">
          <div class={label}>
            {monday === thisMonday ? 'this week' : monday === addDays(thisMonday, 7) ? 'next week' : monday < thisMonday ? `week of ${shortDate(monday)} (past)` : `week of ${shortDate(monday)}`}
          </div>
          <div class="grid gap-2 sm:grid-cols-5">
            {#each schoolDays(monday) as d (d)}
              {@const list = byDay.get(d) ?? []}
              <div
                class="relative min-h-24 p-2 pb-7 rounded-md border bg-[var(--bg-surface)] space-y-1 {d === today
                  ? 'border-[var(--accent)] border-2'
                  : d < today
                    ? 'border-[var(--line)] opacity-80'
                    : 'border-[var(--line)]'}"
              >
                <div class="flex items-baseline gap-1">
                  <span class="font-bold">{dayName(d)}</span>
                  <span class={label}>{shortDate(d)}</span>
                </div>
                {#if !list.length}
                  <p class="{label} italic">empty</p>
                {/if}
                {#each list as r (r.id)}
                  <div class="p-1 rounded-sm border border-[var(--line)] space-y-0.5 {r.status === 'live' ? 'border-[var(--accent)]' : ''}">
                    <div class="flex items-baseline gap-1">
                      <span class="font-bold shrink-0">{r.period}</span>
                      <a href="/teach/lesson?id={r.lessonId}" class="truncate hover:text-[var(--accent)]" title={r.lessonTitle}>{r.lessonTitle}</a>
                    </div>
                    <div class="flex flex-wrap items-center gap-1">
                      {#if STATUS[r.status]}<span class={r.status === 'live' ? 'text-[var(--accent)]' : 'text-[var(--ok)]'}>{STATUS[r.status]}</span>{/if}
                      {#if scoreRuns.has(r.id)}<span class="text-[var(--warn)]">to score</span>{/if}
                      {#if floatingIds.has(r.lessonId)}<span class="{label} border border-[var(--line)] rounded-sm px-1" title="A floating lesson in its unit (reteach, catch-up)">extra</span>{/if}
                      <DeliveryButtons run={r} toScore={scoreRuns.has(r.id)} compact />
                    </div>
                  </div>
                {/each}
                <button
                  type="button"
                  class="absolute bottom-1 right-1 px-1 hover:text-[var(--accent)] cursor-pointer {label}"
                  aria-label="Schedule a lesson on {dayName(d)} {shortDate(d)}"
                  onclick={() => (scheduling = d)}>[+]</button
                >
              </div>
            {/each}
          </div>
        </div>
      {/each}
      <button type="button" class={btn} onclick={later}>[later weeks]</button>
    </section>
  </div>

  <TodoList {auto} />
</div>

{#if scheduling}
  <ScheduleDialog
    day={scheduling}
    classes={active}
    {lessons}
    preferClass={shown.length === 1 ? shown[0] : null}
    onclose={() => (scheduling = null)}
    onscheduled={() => {
      scheduling = null;
      reload().catch((e) => (error = (e as Error).message));
    }}
  />
{/if}
