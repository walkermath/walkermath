<!-- src/components/teach/DeliveryButtons.svelte -->
<!-- One set of buttons for a delivery, decided only by its state, used everywhere a delivery shows
     up (today strip, calendar, class cards), so starting a lesson works the same from anywhere:
       later than today      [open lesson] · [start early]
       today, not started    [start] · [presenter]     (auto-start at the bell is unchanged)
       about to start        [open control panel] with the countdown
       live                  [LIVE: control panel] · [presenter]
       ended                 [answers] · [score] when something waits to be scored
     Every button opens the control panel or the lesson; none starts a lesson by itself. -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { todayIso } from './ui.ts';

  type Run = { id: string; lessonId: string; date: string; status: string; scheduledStart: number };
  let { run, toScore = false, compact = false }: { run: Run; toScore?: boolean; compact?: boolean } = $props();

  let now = $state(Date.now());
  onMount(() => {
    const t = setInterval(() => (now = Date.now()), 15_000);
    return () => clearInterval(t);
  });

  const today = todayIso();
  const soon = $derived(run.status === 'scheduled' && run.scheduledStart - now <= 15 * 60_000 && run.scheduledStart > now);
  const minsLeft = $derived(Math.max(1, Math.ceil((run.scheduledStart - now) / 60_000)));

  const main =
    'px-2 py-1 rounded-sm border border-[var(--accent)] text-[var(--accent)] font-bold hover:bg-[var(--accent)] hover:text-[var(--bg-surface)] transition-colors whitespace-nowrap';
  const quiet = 'px-1 hover:text-[var(--accent)] text-[var(--text-muted)] whitespace-nowrap';
</script>

<span class="inline-flex flex-wrap items-center gap-1 {compact ? 'text-[11px]' : 'text-xs'}">
  {#if run.status === 'live'}
    <a class="{main} animate-pulse" href="/teach/live?run={run.id}">[LIVE{compact ? '' : ': control panel'}]</a>
    <a class={quiet} href="/teach/present?run={run.id}" target="_blank" rel="noopener">[presenter ↗]</a>
  {:else if run.status === 'ended'}
    <a class={quiet} href="/teach/live?run={run.id}" title="What students handed in">[answers]</a>
    {#if toScore}<a class={main} href="/teach/score?lesson={run.lessonId}">[score]</a>{/if}
  {:else if soon}
    <a class={main} href="/teach/live?run={run.id}">[{compact ? 'open' : 'open control panel'}: {minsLeft} min]</a>
  {:else if run.date === today}
    <a class={main} href="/teach/live?run={run.id}">[start]</a>
    {#if !compact}<a class={quiet} href="/teach/present?run={run.id}" target="_blank" rel="noopener">[presenter ↗]</a>{/if}
  {:else if run.date > today}
    {#if !compact}<a class={quiet} href="/teach/lesson?id={run.lessonId}">[open lesson]</a>{/if}
    <a class={quiet} href="/teach/live?run={run.id}">[start early]</a>
  {:else}
    <span class="text-[var(--text-muted)]" title="Scheduled, but never started">not taught</span>
  {/if}
</span>
