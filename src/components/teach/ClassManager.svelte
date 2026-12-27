<!-- src/components/teach/ClassManager.svelte -->
<!-- Classes › classes: classes, passcodes and alias rosters for the signed-in teacher, each class's
     course (one per class), and its live / next / last delivery with the same buttons as the
     calendar. -->
<script lang="ts">
  import { confirmDialog, notify, pulseActive, showUndo } from '../../lib/dialogs.ts';
  import { onMount } from 'svelte';
  import { api } from '../../lib/api.ts';
  import { PERIODS } from '../../lib/classroom.ts';
  import AliasCards from './AliasCards.svelte';
  import DeliveryButtons from './DeliveryButtons.svelte';
  import { addDays } from '../../lib/teach/days.ts';
  import { niceDate, todayIso } from './ui.ts';

  type Cls = {
    id: string;
    name: string;
    period: string;
    passcode: string;
    bellStart: string | null;
    bellEnd: string | null;
    archived: boolean;
    leaderboardPosting: boolean;
    /** Minutes before a delivery's start time that students may join. */
    earlyJoinMin: number;
    activeAliases?: number;
    /** The course this class follows, or null. */
    courseId?: string | null;
  };
  type Run = { id: string; lessonId: string; lessonTitle: string; classId: string; date: string; startTime: string; status: string; scheduledStart: number };
  type CourseOpt = { id: string; title: string; active: boolean };
  type Alias = { id: string; alias: string; retired: boolean; devices: number; boardName: string | null };
  type Card = { alias: string; pin: string };

  let classes = $state<Cls[]>([]);
  let courses = $state<CourseOpt[]>([]);
  let runs = $state<Run[]>([]);
  let loaded = $state(false);
  let error = $state('');
  let busy = $state(false);

  // new-class form
  let showNew = $state(false);
  let newName = $state('');
  let newPeriod = $state('P1');
  let newStart = $state('');
  let newEnd = $state('');

  // open class
  let current = $state<Cls | null>(null);
  let aliases = $state<Alias[]>([]);
  let edit = $state({ name: '', period: 'P1', bellStart: '', bellEnd: '' });
  let addCount = $state(30);
  let signOutAll = $state(false);

  // cards to print (PINs are only ever shown here, right after creation)
  let cards = $state<Card[] | null>(null);

  const activeClasses = $derived(classes.filter((c) => !c.archived));
  const archivedClasses = $derived(classes.filter((c) => c.archived));
  const activeAliases = $derived(aliases.filter((a) => !a.retired));
  const retiredAliases = $derived(aliases.filter((a) => a.retired));

  async function run(task: () => Promise<void>) {
    error = '';
    busy = true;
    try {
      await task();
      pulseActive();
    } catch (e) {
      error = (e as Error).message;
      notify(error, 'bad');
    } finally {
      busy = false;
    }
  }

  const loadClasses = () =>
    run(async () => {
      classes = (await api<{ classes: Cls[] }>('/api/teach/classes')).classes;
      loaded = true;
    });

  onMount(async () => {
    await loadClasses();
    const today = todayIso();
    // Courses for each class's course picker, and recent and coming deliveries for its live/next/last.
    const [c, r] = await Promise.all([
      api<{ courses: CourseOpt[] }>('/api/teach/courses').catch(() => ({ courses: [] as CourseOpt[] })),
      api<{ runs: Run[] }>(`/api/teach/runs?from=${addDays(today, -60)}&to=${addDays(today, 59)}`).catch(() => ({ runs: [] as Run[] }))
    ]);
    courses = c.courses;
    runs = r.runs;
  });

  /** A class's live delivery, its next one, and the last one taught. */
  function deliveriesOf(classId: string) {
    const mine = runs.filter((r) => r.classId === classId).sort((a, b) => a.scheduledStart - b.scheduledStart);
    return {
      live: mine.find((r) => r.status === 'live') ?? null,
      next: mine.find((r) => r.status === 'scheduled' && r.date >= todayIso()) ?? null,
      last: [...mine].reverse().find((r) => r.status === 'ended') ?? null
    };
  }

  const setCourse = (courseId: string) =>
    run(async () => {
      if (!current) return;
      current = (await api<{ class: Cls }>(`/api/teach/classes/${current.id}`, { method: 'PATCH', body: { courseId: courseId || null } })).class;
      await loadClasses();
    });

  function syncEdit(c: Cls) {
    edit = { name: c.name, period: c.period, bellStart: c.bellStart ?? '', bellEnd: c.bellEnd ?? '' };
  }

  const createClass = () =>
    run(async () => {
      const { class: c } = await api<{ class: Cls }>('/api/teach/classes', {
        body: { name: newName, period: newPeriod, bellStart: newStart || null, bellEnd: newEnd || null }
      });
      showNew = false;
      newName = '';
      newStart = '';
      newEnd = '';
      await loadClasses();
      await openClass(c.id);
    });

  async function openClass(id: string) {
    cards = null;
    await run(async () => {
      const data = await api<{ class: Cls; aliases: Alias[] }>(`/api/teach/classes/${id}`);
      current = data.class;
      aliases = data.aliases;
      syncEdit(data.class);
    });
  }

  const refreshCurrent = async () => {
    if (current) {
      const data = await api<{ class: Cls; aliases: Alias[] }>(`/api/teach/classes/${current.id}`);
      current = data.class;
      aliases = data.aliases;
    }
  };

  const saveClass = () =>
    run(async () => {
      if (!current) return;
      const { class: c } = await api<{ class: Cls }>(`/api/teach/classes/${current.id}`, {
        method: 'PATCH',
        body: { name: edit.name, period: edit.period, bellStart: edit.bellStart || null, bellEnd: edit.bellEnd || null }
      });
      current = c;
      syncEdit(c);
      await loadClasses();
    });

  /** Public leaderboard posting for lesson games: off until chosen, confirmed when turned on. */
  const setPosting = (on: boolean) =>
    run(async () => {
      if (!current) return;
      if (
        on &&
        !(await confirmDialog(
          `Post ${current.period} ${current.name}'s Coliseum scores from lessons to the public leaderboard?\n\n` +
            'Scores appear under a generated leaderboard name, never the lesson alias. You can turn this off any time, but scores already posted stay on the board.',
          { confirmLabel: 'Post scores' }
        ))
      ) {
        current.leaderboardPosting = false;
        return;
      }
      current = (await api<{ class: Cls }>(`/api/teach/classes/${current.id}`, { method: 'PATCH', body: { leaderboardPosting: on } })).class;
      await loadClasses();
    });

  const setEarlyJoin = (min: number) =>
    run(async () => {
      if (!current) return;
      current = (await api<{ class: Cls }>(`/api/teach/classes/${current.id}`, { method: 'PATCH', body: { earlyJoinMin: min } })).class;
      await loadClasses();
    });

  const setArchived = (archived: boolean) =>
    run(async () => {
      if (!current) return;
      current = (await api<{ class: Cls }>(`/api/teach/classes/${current.id}`, { method: 'PATCH', body: { archived } })).class;
      await loadClasses();
    });

  const deleteClass = () =>
    run(async () => {
      if (!current) return;
      if (!(await confirmDialog(`Delete ${current.name} (${current.period}) and all of its aliases? This can't be undone.`, { confirmLabel: 'Delete class', danger: true }))) return;
      await api(`/api/teach/classes/${current.id}`, { method: 'DELETE' });
      current = null;
      aliases = [];
      await loadClasses();
    });

  const rotatePasscode = () =>
    run(async () => {
      if (!current) return;
      const msg = signOutAll
        ? 'Make a new class code AND sign every student device out of this class?'
        : 'Make a new class code? Students already signed in stay signed in.';
      if (!(await confirmDialog(msg, { confirmLabel: 'Make new code' }))) return;
      current = (await api<{ class: Cls }>(`/api/teach/classes/${current.id}/passcode`, { body: { signOutAll } })).class;
      signOutAll = false;
      await refreshCurrent();
      await loadClasses();
    });

  const addAliases = () =>
    run(async () => {
      if (!current) return;
      const { created } = await api<{ created: Card[] }>(`/api/teach/classes/${current.id}/aliases`, {
        body: { count: Number(addCount) }
      });
      cards = created.map(({ alias, pin }) => ({ alias, pin }));
      await refreshCurrent();
      await loadClasses();
    });

  const resetPin = (a: Alias) =>
    run(async () => {
      if (!current) return;
      if (!(await confirmDialog(`New PIN for ${a.alias}? Their old card stops working and their devices are signed out.`, { confirmLabel: 'Make new PIN', danger: true }))) return;
      const r = await api<Card>(`/api/teach/classes/${current.id}/aliases/${a.id}/pin`, { body: {} });
      cards = [{ alias: r.alias, pin: r.pin }];
      await refreshCurrent();
    });

  const setRetired = (a: Alias, retired: boolean) =>
    run(async () => {
      if (!current) return;
      await api(`/api/teach/classes/${current.id}/aliases/${a.id}`, { method: 'PATCH', body: { retired } });
      await refreshCurrent();
      await loadClasses();
      // Reversible, so no confirm: the toast brings it back.
      if (retired) showUndo(`${a.alias} retired. It can't sign in until you bring it back.`, () => setRetired(a, false));
    });

  const bells = (c: Cls) => (c.bellStart && c.bellEnd ? `${c.bellStart}-${c.bellEnd}` : 'no bell times');

  const field =
    'w-full bg-[var(--bg-primary)] border border-[var(--border-color)] p-2 rounded-sm font-mono text-sm focus:border-[var(--accent)]';
  const btn =
    'px-3 py-1.5 rounded-sm border border-[var(--border-color)] text-xs hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
  const btnDanger =
    'px-3 py-1.5 rounded-sm border border-[var(--border-color)] text-xs hover:border-[var(--bad)] hover:text-[var(--bad)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
  const btnMain =
    'px-3 py-1.5 rounded-sm border border-[var(--accent)] text-[var(--accent)] text-xs font-bold hover:bg-[var(--accent)] hover:text-[var(--bg-surface)] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
</script>

{#if error}
  <p class="p-3 rounded-sm border border-[var(--bad)] text-[var(--bad)] text-xs no-print">{error}</p>
{/if}

{#if cards && current}
  <AliasCards
    className={current.name}
    period={current.period}
    passcode={current.passcode}
    {cards}
    onclose={() => (cards = null)}
  />
{/if}

<div class="grid gap-6 md:grid-cols-[16rem_1fr] no-print">
  <!-- class list -->
  <aside class="space-y-3">
    <div class="flex justify-between items-center">
      <h2 class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">// classes</h2>
      <button type="button" class={btn} onclick={() => (showNew = !showNew)}>{showNew ? '[cancel]' : '[+ new]'}</button>
    </div>

    {#if showNew}
      <form
        class="p-3 border border-[var(--border-color)] bg-[var(--bg-surface)] rounded-md space-y-2 text-xs"
        onsubmit={(e) => {
          e.preventDefault();
          createClass();
        }}
      >
        <label class="block space-y-1">
          <span class="text-[var(--text-muted)]">name</span>
          <input class={field} bind:value={newName} maxlength="60" placeholder="Algebra II" required />
        </label>
        <label class="block space-y-1">
          <span class="text-[var(--text-muted)]">period</span>
          <select class={field} bind:value={newPeriod}>
            {#each PERIODS as p}<option value={p}>{p}</option>{/each}
          </select>
        </label>
        <div class="grid grid-cols-2 gap-2">
          <label class="block space-y-1">
            <span class="text-[var(--text-muted)]">bell start</span>
            <input class={field} type="time" bind:value={newStart} />
          </label>
          <label class="block space-y-1">
            <span class="text-[var(--text-muted)]">bell end</span>
            <input class={field} type="time" bind:value={newEnd} />
          </label>
        </div>
        <button type="submit" class={btnMain} disabled={busy}>[create class]</button>
      </form>
    {/if}

    {#if !loaded}
      <p class="text-xs text-[var(--text-muted)]">loading...</p>
    {:else if classes.length === 0 && !showNew}
      <p class="text-xs text-[var(--text-muted)]">no classes yet. start with [+ new].</p>
    {/if}

    <ul class="space-y-2">
      {#each activeClasses as c (c.id)}
        <li>
          <button
            type="button"
            onclick={() => openClass(c.id)}
            class="w-full text-left p-3 rounded-md border bg-[var(--bg-surface)] transition-colors cursor-pointer {current?.id === c.id
              ? 'border-[var(--accent)]'
              : 'border-[var(--border-color)] hover:border-[var(--accent)]'}"
          >
            <div class="text-sm font-bold">{c.period} · {c.name}</div>
            <div class="text-xs text-[var(--text-muted)]">{c.activeAliases ?? 0} students · {bells(c)}</div>
            {#if deliveriesOf(c.id).live}
              <div class="text-xs text-[var(--accent)] font-bold truncate">live: {deliveriesOf(c.id).live?.lessonTitle}</div>
            {:else if deliveriesOf(c.id).next}
              <div class="text-xs text-[var(--text-muted)] truncate">next: {deliveriesOf(c.id).next?.lessonTitle} · {niceDate(deliveriesOf(c.id).next?.date ?? '')}</div>
            {/if}
          </button>
        </li>
      {/each}
    </ul>

    {#if archivedClasses.length}
      <details class="text-xs">
        <summary class="cursor-pointer text-[var(--text-muted)]">archived ({archivedClasses.length})</summary>
        <ul class="mt-2 space-y-1">
          {#each archivedClasses as c (c.id)}
            <li>
              <button type="button" class="hover:text-[var(--accent)] cursor-pointer" onclick={() => openClass(c.id)}>
                {c.period} · {c.name}
              </button>
            </li>
          {/each}
        </ul>
      </details>
    {/if}
  </aside>

  <!-- open class -->
  <section class="space-y-6 min-w-0">
    {#if !current}
      <p class="help-text text-xs text-[var(--text-muted)] pt-8">pick a class, or make one with [+ new].</p>
    {:else}
      {#if current.archived}
        <p class="p-3 rounded-sm border border-[var(--warn)] text-[var(--warn)] text-xs">
          archived: students can't join this class. <button type="button" class="underline cursor-pointer" onclick={() => setArchived(false)}>restore it</button>
        </p>
      {/if}

      <!-- class code -->
      <div class="p-5 border border-[var(--border-color)] bg-[var(--bg-surface)] rounded-md space-y-3">
        <div class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">// class code (write it on the board)</div>
        <div class="text-3xl sm:text-4xl font-black tracking-widest text-[var(--accent)]">{current.passcode}</div>
        <div class="flex flex-wrap items-center gap-3 text-xs">
          <label class="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" bind:checked={signOutAll} />
            also sign every student device out
          </label>
          <button type="button" class={btn} onclick={rotatePasscode} disabled={busy}>[new code]</button>
        </div>
      </div>

      <!-- course and deliveries -->
      {@const ds = deliveriesOf(current.id)}
      <div class="p-5 border border-[var(--border-color)] bg-[var(--bg-surface)] rounded-md space-y-3 text-xs">
        <div class="font-bold uppercase tracking-wider text-[var(--text-muted)]">// course and lessons</div>
        <label class="flex flex-wrap items-center gap-2">
          <span>follows</span>
          <select
            class="px-2 py-1 rounded-sm border border-[var(--border-color)] bg-[var(--bg-primary)]"
            value={current.courseId ?? ''}
            disabled={busy}
            onchange={(e) => setCourse((e.currentTarget as HTMLSelectElement).value)}
          >
            <option value="">no course</option>
            {#each courses.filter((c) => c.active || c.id === current?.courseId) as c (c.id)}<option value={c.id}>{c.title}</option>{/each}
          </select>
          {#if current.courseId}<a class="underline hover:text-[var(--accent)]" href="/teach/courses?course={current.courseId}">[open course]</a>{/if}
          <span class="block w-full text-[var(--text-muted)] help-text">
            // the calendar's [+] suggests this class's next lesson from its course. make courses under Curriculum › courses.
          </span>
        </label>
        <ul class="space-y-2 pt-2 border-t border-[var(--border-color)]">
          {#each [['live', ds.live], ['next', ds.next], ['last taught', ds.last]] as [word, r] (word)}
            {#if r && typeof r === 'object'}
              <li class="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span class="w-20 text-[var(--text-muted)]">{word}</span>
                <a class="font-bold hover:text-[var(--accent)]" href="/teach/lesson?id={r.lessonId}">{r.lessonTitle}</a>
                <span class="text-[var(--text-muted)]">{niceDate(r.date)}</span>
                <span class="flex-1"></span>
                <DeliveryButtons run={r} />
              </li>
            {/if}
          {/each}
          {#if !ds.live && !ds.next && !ds.last}<li class="text-[var(--text-muted)]">// nothing scheduled.<span class="help-text"> use [+] on the Calendar page.</span></li>{/if}
        </ul>
      </div>

      <!-- settings -->
      <form
        class="p-5 border border-[var(--border-color)] bg-[var(--bg-surface)] rounded-md space-y-3 text-xs"
        onsubmit={(e) => {
          e.preventDefault();
          saveClass();
        }}
      >
        <div class="font-bold uppercase tracking-wider text-[var(--text-muted)]">// settings</div>
        <div class="grid gap-3 sm:grid-cols-[1fr_6rem_7rem_7rem]">
          <label class="block space-y-1">
            <span class="text-[var(--text-muted)]">name</span>
            <input class={field} bind:value={edit.name} maxlength="60" required />
          </label>
          <label class="block space-y-1">
            <span class="text-[var(--text-muted)]">period</span>
            <select class={field} bind:value={edit.period}>
              {#each PERIODS as p}<option value={p}>{p}</option>{/each}
            </select>
          </label>
          <label class="block space-y-1">
            <span class="text-[var(--text-muted)]">bell start</span>
            <input class={field} type="time" bind:value={edit.bellStart} />
          </label>
          <label class="block space-y-1">
            <span class="text-[var(--text-muted)]">bell end</span>
            <input class={field} type="time" bind:value={edit.bellEnd} />
          </label>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="submit" class={btnMain} disabled={busy}>[save]</button>
          {#if !current.archived}
            <button type="button" class={btn} onclick={() => setArchived(true)} disabled={busy}>[archive]</button>
          {/if}
          <button type="button" class="{btnDanger} ml-auto" onclick={deleteClass} disabled={busy}>[delete]</button>
        </div>
        <label class="flex items-start gap-2 cursor-pointer pt-2 border-t border-[var(--border-color)]">
          <input
            type="checkbox"
            class="mt-0.5"
            checked={current.leaderboardPosting}
            disabled={busy}
            onchange={(e) => setPosting((e.currentTarget as HTMLInputElement).checked)}
          />
          <span>
            post Coliseum scores from lessons to the public leaderboard
            <span class="block text-[var(--text-muted)]">
              // off: scores are kept for you only. on: they also post under each student's generated leaderboard name
              (never their lesson alias). test classes never post.
            </span>
          </span>
        </label>
        <label class="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-color)]">
          <span>students can join</span>
          <select
            class="px-2 py-1 rounded-sm border border-[var(--border-color)] bg-[var(--bg-primary)]"
            value={current.earlyJoinMin ?? 3}
            disabled={busy}
            onchange={(e) => setEarlyJoin(Number((e.currentTarget as HTMLSelectElement).value))}
          >
            {#each [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as m}
              <option value={m}>{m === 0 ? 'at the start time' : `${m} min early`}</option>
            {/each}
          </select>
          <span class="block w-full text-[var(--text-muted)] help-text">
            // a lesson opens this early and starts by itself at its start time. if it opens with a bellwork, students can start it early; its clock still starts on time.
          </span>
        </label>
      </form>

      <!-- roster -->
      <div class="p-5 border border-[var(--border-color)] bg-[var(--bg-surface)] rounded-md space-y-4 text-xs">
        <div class="flex flex-wrap justify-between items-end gap-3">
          <div class="font-bold uppercase tracking-wider text-[var(--text-muted)]">// aliases ({activeAliases.length})</div>
          <form
            class="flex items-end gap-2"
            onsubmit={(e) => {
              e.preventDefault();
              addAliases();
            }}
          >
            <label class="space-y-1">
              <span class="block text-[var(--text-muted)]">add students</span>
              <input class="{field} w-20" type="number" min="1" max="60" bind:value={addCount} />
            </label>
            <button type="submit" class={btnMain} disabled={busy || current.archived}>[make cards]</button>
          </form>
        </div>

        <p class="text-[var(--text-muted)] leading-relaxed">
          // each student gets an alias + PIN card. record which student has which alias in your own log or protected
          sheet; walkerMath never stores names. PINs are shown once, when cards are made.
        </p>

        {#if activeAliases.length === 0}
          <p class="text-[var(--text-muted)]">no aliases yet.</p>
        {:else}
          <div class="overflow-x-auto">
            <table class="w-full text-left">
              <thead class="text-[var(--text-muted)]">
                <tr class="border-b border-[var(--border-color)]">
                  <th class="py-2 pr-3 font-normal">alias</th>
                  <th class="py-2 pr-3 font-normal">signed-in devices</th>
                  <th class="py-2 pr-3 font-normal" title="Their public Coliseum name. Only you see this link.">leaderboard name</th>
                  <th class="py-2 font-normal"></th>
                </tr>
              </thead>
              <tbody>
                {#each activeAliases as a (a.id)}
                  <tr class="border-b border-[var(--border-color)] last:border-0">
                    <td class="py-2 pr-3 font-bold text-sm">{a.alias}</td>
                    <td class="py-2 pr-3">{a.devices}</td>
                    <td class="py-2 pr-3 text-[var(--text-muted)]">{a.boardName ?? '-'}</td>
                    <td class="py-2 text-right whitespace-nowrap space-x-2">
                      <button type="button" class="hover:text-[var(--accent)] cursor-pointer" onclick={() => resetPin(a)} disabled={busy}>[new PIN]</button>
                      <button type="button" class="hover:text-[var(--bad)] cursor-pointer" onclick={() => setRetired(a, true)} disabled={busy}>[retire]</button>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}

        {#if retiredAliases.length}
          <details>
            <summary class="cursor-pointer text-[var(--text-muted)]">retired ({retiredAliases.length})</summary>
            <ul class="mt-2 space-y-1">
              {#each retiredAliases as a (a.id)}
                <li class="flex justify-between gap-3">
                  <span class="text-[var(--text-muted)] line-through">{a.alias}</span>
                  <button type="button" class="hover:text-[var(--accent)] cursor-pointer" onclick={() => setRetired(a, false)} disabled={busy}>[bring back]</button>
                </li>
              {/each}
            </ul>
          </details>
        {/if}
      </div>
    {/if}
  </section>
</div>
