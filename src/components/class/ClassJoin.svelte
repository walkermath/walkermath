<!-- src/components/class/ClassJoin.svelte -->
<!-- /class: students join with the class code, then their alias + PIN card (once per device).
     Signed in: the live lesson, what's coming up, past lessons (grouped by unit when the teacher
     made the course visible), and the course's visible documents. -->
<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { api } from '../../lib/api.ts';
  import { PIN_LENGTH } from '../../lib/classroom.ts';
  import { niceDate } from '../teach/ui.ts';
  import { renderMarkdown } from '../../lib/lesson/markdown.ts';

  type Student = { alias: string; className: string; period: string; teacher: string; test: boolean };
  type ClassInfo = { name: string; period: string; test: boolean };

  let loading = $state(true);
  let student = $state<Student | null>(null);
  let step = $state<'code' | 'card'>('code');
  let found = $state<ClassInfo | null>(null);
  let passcode = $state('');
  let alias = $state('');
  let pin = $state('');
  let error = $state('');
  let busy = $state(false);

  /* Live lessons for this class: checked every few seconds while signed in, so the join button
     appears when the teacher starts. */
  let live = $state<{ id: string; lessonTitle: string; startsAt?: number }[]>([]);
  let liveTimer: ReturnType<typeof setInterval> | null = null;
  async function checkLive() {
    if (!student) return;
    try {
      const runs = (await api<{ runs: { id: string; lessonTitle: string; startsAt?: number }[] }>('/api/class/live')).runs;
      // A lesson starting or ending changes the lists below too.
      if (runs.map((r) => r.id).join() !== live.map((r) => r.id).join()) loadLessons();
      live = runs;
    } catch {
      // try again on the next tick
    }
  }

  /* The class's lessons: finished ones to look back at, and what's coming up. */
  type LessonItem = { runId: string; title: string; date: string; startTime: string; lessonId?: string };
  type Doc = { id: string; title: string; body: string };
  /** The class's course, only what the teacher made visible (or null). */
  type Course = { title: string; documents: Doc[]; units: { id: string; title: string; documents: Doc[]; lessonIds: string[] }[] };
  let lessons = $state<{ past: LessonItem[]; upcoming: LessonItem[]; course?: Course | null } | null>(null);
  async function loadLessons() {
    try {
      lessons = await api<{ past: LessonItem[]; upcoming: LessonItem[]; course?: Course | null }>('/api/class/lessons');
    } catch {
      // the list is a convenience; the live button above still works
    }
  }
  /** Past lessons by unit (newest unit first), then any not in a visible unit. */
  const pastGroups = $derived.by(() => {
    const past = lessons?.past ?? [];
    const units = lessons?.course?.units ?? [];
    if (!units.length) return [{ id: '', title: '', items: past }];
    const used = new Set<string>();
    const groups = units
      .map((u) => {
        const items = past.filter((l) => l.lessonId && u.lessonIds.includes(l.lessonId) && !used.has(l.runId));
        items.forEach((l) => used.add(l.runId));
        return { id: u.id, title: u.title, items };
      })
      .filter((g) => g.items.length)
      .reverse();
    const rest = past.filter((l) => !used.has(l.runId));
    return rest.length ? [...groups, { id: '', title: 'other lessons', items: rest }] : groups;
  });
  const startClock = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const time = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  };
  $effect(() => {
    if (student && !liveTimer) {
      checkLive();
      loadLessons();
      liveTimer = setInterval(checkLive, 5000);
    } else if (!student && liveTimer) {
      clearInterval(liveTimer);
      liveTimer = null;
      live = [];
      lessons = null;
    }
  });
  onDestroy(() => liveTimer && clearInterval(liveTimer));

  onMount(async () => {
    try {
      student = (await api<{ student: Student | null }>('/api/class/me')).student;
    } catch (e) {
      error = (e as Error).message;
    } finally {
      loading = false;
    }
  });

  async function checkCode(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    busy = true;
    try {
      found = (await api<{ class: ClassInfo }>('/api/class/lookup', { body: { passcode } })).class;
      step = 'card';
    } catch (err) {
      error = (err as Error).message;
    } finally {
      busy = false;
    }
  }

  async function signIn(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    busy = true;
    try {
      student = (await api<{ student: Student }>('/api/class/signin', { body: { passcode, alias, pin } })).student;
      pin = '';
    } catch (err) {
      error = (err as Error).message;
      pin = '';
    } finally {
      busy = false;
    }
  }

  async function switchStudent() {
    busy = true;
    try {
      await api('/api/class/logout', { body: {} });
    } catch {
      // signing out locally is enough to show the form again
    }
    student = null;
    found = null;
    step = 'code';
    passcode = '';
    alias = '';
    pin = '';
    busy = false;
  }

  const pinPattern = `\\d{${PIN_LENGTH}}`;

  const field =
    'w-full bg-[var(--bg-primary)] border border-[var(--border-color)] p-3 rounded-sm font-mono text-lg tracking-wide focus:border-[var(--accent)]';
  const btnMain =
    'w-full px-4 py-3 rounded-sm border border-[var(--accent)] text-[var(--accent)] font-bold hover:bg-[var(--accent)] hover:text-[var(--bg-surface)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
</script>

<div class="space-y-6 font-mono max-w-md mx-auto">
  <header class="border-b border-[var(--border-color)] pb-6">
    <h1 class="text-2xl sm:text-3xl font-bold tracking-tight">walkerMath\class</h1>
    <p class="text-xs text-[var(--text-muted)] mt-1">// join your class</p>
  </header>

  {#if loading}
    <p class="text-xs text-[var(--text-muted)]">loading...</p>
  {:else if student}
    {#if student.test}
      <p class="p-3 rounded-sm border-2 border-[var(--warn)] text-[var(--warn)] text-sm font-bold text-center">TEST CLASS</p>
    {/if}
    <section class="p-6 border border-[var(--border-color)] bg-[var(--bg-surface)] rounded-md space-y-4">
      <div class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">// signed in</div>
      <div>
        <div class="text-2xl font-black break-all">{student.alias}</div>
        <div class="text-sm text-[var(--text-muted)]">{student.period} · {student.className}</div>
      </div>
      {#if live.length}
        <div class="space-y-2">
          {#each live as r (r.id)}
            <a href="/class/live?run={r.id}" class="{btnMain} block text-center"
              >[join live lesson: {r.lessonTitle}]{#if r.startsAt && r.startsAt > Date.now()}<span class="block text-xs font-normal">starts at {startClock(r.startsAt)}</span>{/if}</a
            >
          {/each}
        </div>
      {:else}
        <p class="text-sm">No live lesson right now. When your teacher starts one, it will show up here.</p>
      {/if}
    </section>
    {#if lessons && (lessons.upcoming.length || lessons.past.length)}
      <section class="p-6 border border-[var(--border-color)] bg-[var(--bg-surface)] rounded-md space-y-4">
        {#if lessons.upcoming.length}
          <div class="space-y-2">
            <div class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">// coming up</div>
            <ul class="space-y-1 text-sm">
              {#each lessons.upcoming as l (l.runId)}
                <li><span class="text-[var(--text-muted)]">{niceDate(l.date)} · {time(l.startTime)}</span> {l.title}</li>
              {/each}
            </ul>
          </div>
        {/if}
        {#if lessons.past.length}
          <div class="space-y-2">
            <div class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">// past lessons</div>
            {#each pastGroups as g (g.id || 'rest')}
              {#if g.title}<div class="text-sm font-bold pt-1">{g.title}</div>{/if}
              <ul class="space-y-1 text-sm {g.title ? 'pl-3' : ''}">
                {#each g.items as l (l.runId)}
                  <li>
                    <a class="underline hover:text-[var(--accent)]" href="/class/lesson?run={encodeURIComponent(l.runId)}">{l.title}</a>
                    <span class="text-[var(--text-muted)]">· {niceDate(l.date)}</span>
                  </li>
                {/each}
              </ul>
            {/each}
            <p class="text-xs text-[var(--text-muted)] help-text">// the notes and boards from class, and your own answers.</p>
          </div>
        {/if}
      </section>
    {/if}
    {#if lessons?.course}
      {@const c = lessons.course}
      <section class="p-6 border border-[var(--border-color)] bg-[var(--bg-surface)] rounded-md space-y-3">
        <div class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">// {c.title}</div>
        {#each c.documents as d (d.id)}
          <details class="rounded-sm border border-[var(--line)]">
            <summary class="cursor-pointer p-2 font-bold text-sm">{d.title}</summary>
            <div class="slide-text p-3 pt-0 text-sm">{@html renderMarkdown(d.body)}</div>
          </details>
        {/each}
        {#if c.units.length}
          <ol class="space-y-2 text-sm">
            {#each c.units as u, ui (u.id)}
              <li>
                <span class="font-bold">{ui + 1}. {u.title}</span>
                {#each u.documents as d (d.id)}
                  <details class="ml-4 mt-1 rounded-sm border border-[var(--line)]">
                    <summary class="cursor-pointer p-1.5">{d.title}</summary>
                    <div class="slide-text p-3 pt-0">{@html renderMarkdown(d.body)}</div>
                  </details>
                {/each}
              </li>
            {/each}
          </ol>
        {/if}
      </section>
    {/if}
    <p class="text-xs text-[var(--text-muted)]">
      not you?
      <button type="button" class="underline hover:text-[var(--accent)] cursor-pointer" onclick={switchStudent} disabled={busy}>switch student</button>
    </p>
  {:else if step === 'code'}
    <form class="p-6 border border-[var(--border-color)] bg-[var(--bg-surface)] rounded-md space-y-4" onsubmit={checkCode}>
      <label class="block space-y-2">
        <span class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">// class code</span>
        <input
          class="{field} uppercase"
          bind:value={passcode}
          placeholder="FOX42"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          maxlength="16"
          required
        />
      </label>
      <p class="text-xs text-[var(--text-muted)]">it's on the board.</p>
      <button type="submit" class={btnMain} disabled={busy}>[next]</button>
    </form>
  {:else}
    {#if found?.test}
      <p class="p-3 rounded-sm border-2 border-[var(--warn)] text-[var(--warn)] text-sm font-bold text-center">TEST CLASS</p>
    {/if}
    <form class="p-6 border border-[var(--border-color)] bg-[var(--bg-surface)] rounded-md space-y-4" onsubmit={signIn}>
      <div class="text-sm">
        <span class="text-[var(--text-muted)]">joining</span>
        <span class="font-bold">{found?.period} · {found?.name}</span>
      </div>
      <label class="block space-y-2">
        <span class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">// your alias (from your card)</span>
        <input class={field} bind:value={alias} placeholder="VectorFox42" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="24" required />
      </label>
      <label class="block space-y-2">
        <span class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">// your PIN</span>
        <input
          class="{field} tracking-[0.4em]"
          bind:value={pin}
          type="password"
          inputmode="numeric"
          autocomplete="off"
          pattern={pinPattern}
          maxlength={PIN_LENGTH}
          required
        />
      </label>
      <button type="submit" class={btnMain} disabled={busy}>[sign in]</button>
      <button
        type="button"
        class="text-xs text-[var(--text-muted)] underline hover:text-[var(--accent)] cursor-pointer"
        onclick={() => {
          step = 'code';
          error = '';
        }}>wrong class? go back</button>
    </form>
    <p class="text-xs text-[var(--text-muted)] leading-relaxed">
      // you only do this once on this device. lost your card? ask your teacher for a new PIN.
    </p>
  {/if}

  {#if error}
    <p class="p-3 rounded-sm border border-[var(--bad)] text-[var(--bad)] text-sm">{error}</p>
  {/if}
</div>
