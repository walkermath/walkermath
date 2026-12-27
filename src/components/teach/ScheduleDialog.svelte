<!-- src/components/teach/ScheduleDialog.svelte -->
<!-- The calendar's [+]: put a lesson on a day for a class. Pick the class, then a lesson: the
     class's next lessons from its course come first (the next one in the unit's chain, the two
     after it, and that unit's floating lessons), and any library lesson can be found by name.
     Times default to the class's bell. Scheduling uses the same route as a lesson's "when" list. -->
<script lang="ts">
  import { api, ApiError } from '../../lib/api.ts';
  import { btn, btnMain, field, heading, label, niceDate } from './ui.ts';

  type Cls = { id: string; name: string; period: string; bellStart: string | null; bellEnd: string | null; courseId: string | null };
  type Lesson = { id: string; title: string; topic: string; archived: boolean };
  type Suggestion = { lessonId: string; title: string; unitTitle: string; kind: 'next' | 'after' | 'floating' };

  let {
    day,
    classes,
    lessons,
    preferClass = null,
    onclose,
    onscheduled
  }: {
    day: string;
    classes: Cls[];
    lessons: Lesson[];
    preferClass?: string | null;
    onclose: () => void;
    onscheduled: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let classId = $state(preferClass ?? (classes.length === 1 ? classes[0].id : ''));
  let suggestions = $state<Suggestion[]>([]);
  let loadingNext = $state(false);
  let search = $state('');
  let lessonId = $state('');
  let start = $state('');
  let end = $state('');
  let error = $state('');
  let busy = $state(false);

  const cls = $derived(classes.find((c) => c.id === classId) ?? null);
  const found = $derived(
    search.trim()
      ? lessons
          .filter((l) => !l.archived && `${l.title} ${l.topic}`.toLowerCase().includes(search.trim().toLowerCase()))
          .slice(0, 8)
      : []
  );
  const picked = $derived(lessons.find((l) => l.id === lessonId) ?? null);

  $effect(() => {
    const c = cls;
    if (!c) return;
    start = c.bellStart ?? '';
    end = c.bellEnd ?? '';
    suggestions = [];
    lessonId = '';
    if (!c.courseId) return;
    loadingNext = true;
    api<{ suggestions: Suggestion[] }>(`/api/teach/classes/${c.id}/next`)
      .then((r) => {
        if (cls?.id !== c.id) return;
        suggestions = r.suggestions;
        if (r.suggestions[0]) lessonId = r.suggestions[0].lessonId;
      })
      .catch(() => (suggestions = []))
      .finally(() => (loadingNext = false));
  });

  async function schedule() {
    if (!cls || !lessonId) return;
    if (!start || !end) return (error = 'Set the start and end times.');
    busy = true;
    error = '';
    try {
      await api(`/api/teach/lessons/${lessonId}/runs`, { body: { classId: cls.id, date: day, startTime: start, endTime: end } });
      onscheduled();
    } catch (e) {
      error = e instanceof ApiError ? e.message : 'Could not schedule it.';
    } finally {
      busy = false;
    }
  }

  const KIND: Record<Suggestion['kind'], string> = { next: 'next', after: 'later in the unit', floating: 'extra' };
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />
<div class="fixed inset-0 z-40 bg-black/30" role="presentation" onclick={onclose}></div>
<div
  class="fixed z-50 inset-x-3 top-12 mx-auto max-w-lg max-h-[85vh] overflow-y-auto p-5 rounded-md border border-[var(--accent)] bg-[var(--bg-surface)] shadow-2xl space-y-4 text-xs"
  role="dialog"
  aria-modal="true"
  aria-label="Schedule a lesson on {niceDate(day)}"
>
  <div class="flex items-baseline gap-2">
    <div class="{heading} flex-1">// schedule · {niceDate(day)}</div>
    <button type="button" class={btn} onclick={onclose}>[close]</button>
  </div>

  {#if !classes.length}
    <p class={label}>// make a class first, under Classes.</p>
  {:else}
    <div class="space-y-1">
      <span class={label}>class</span>
      <div class="flex flex-wrap gap-1">
        {#each classes as c (c.id)}
          <button
            type="button"
            class="px-2 py-1 rounded-sm border cursor-pointer {classId === c.id ? 'border-[var(--accent)] text-[var(--accent)] font-bold' : 'border-[var(--line)] hover:border-[var(--accent)]'}"
            onclick={() => (classId = c.id)}>{c.period} · {c.name}</button
          >
        {/each}
      </div>
    </div>

    {#if cls}
      <div class="space-y-1">
        <span class={label}>lesson</span>
        {#if loadingNext}
          <p class={label}>// finding what's next…</p>
        {:else if suggestions.length}
          <ul class="space-y-1">
            {#each suggestions as s (s.lessonId)}
              <li>
                <label class="flex items-baseline gap-2 p-2 rounded-sm border cursor-pointer {lessonId === s.lessonId ? 'border-[var(--accent)]' : 'border-[var(--line)] hover:border-[var(--accent)]'}">
                  <input type="radio" name="pick" value={s.lessonId} bind:group={lessonId} />
                  <span class="flex-1 min-w-0">
                    <span class="font-bold">{s.title}</span>
                    <span class="block {label}">{s.unitTitle}</span>
                  </span>
                  <span class="{s.kind === 'next' ? 'text-[var(--accent)]' : label} whitespace-nowrap">{KIND[s.kind]}</span>
                </label>
              </li>
            {/each}
          </ul>
        {:else if !cls.courseId}
          <p class="{label} help-text">// set this class's course (under Classes) to get the next lesson suggested here.</p>
        {:else}
          <p class={label}>// every lesson in this class's course is scheduled or taught.</p>
        {/if}
        <input class="{field} p-1" bind:value={search} placeholder="or find any lesson by name" aria-label="Find a lesson" />
        {#if found.length}
          <ul class="space-y-1">
            {#each found as l (l.id)}
              <li>
                <label class="flex items-baseline gap-2 p-1.5 rounded-sm border cursor-pointer {lessonId === l.id ? 'border-[var(--accent)]' : 'border-[var(--line)] hover:border-[var(--accent)]'}">
                  <input type="radio" name="pick" value={l.id} bind:group={lessonId} />
                  <span class="font-bold">{l.title}</span>
                  {#if l.topic}<span class={label}>{l.topic}</span>{/if}
                </label>
              </li>
            {/each}
          </ul>
        {/if}
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <span class={label}>from</span>
        <input class="{field} w-28 p-1" type="time" bind:value={start} />
        <span class={label}>to</span>
        <input class="{field} w-28 p-1" type="time" bind:value={end} />
      </div>
      {#if error}<p class="text-[var(--bad)]" role="alert">// {error}</p>{/if}
      <button type="button" class={btnMain} disabled={busy || !lessonId} onclick={schedule}>
        [schedule{picked ? ` ${picked.title}` : ''}]
      </button>
    {/if}
  {/if}
</div>
