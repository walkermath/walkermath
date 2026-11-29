<!-- src/components/teach/ScoringView.svelte -->
<!-- Classes › Scoring: lessons with long answers to grade or grades to release (the to-grade
     list, worked out from the data), each opening the scoring screen. -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '../../lib/api.ts';
  import { btnMain, heading, label, niceDate, panel } from './ui.ts';

  type ToGrade = {
    lessonId: string;
    lessonTitle: string;
    toGrade: number;
    toRelease: number;
    runs: { runId: string; className: string; period: string; date: string; toGrade: number; toRelease: number }[];
  };
  let items = $state<ToGrade[]>([]);
  let loaded = $state(false);
  let error = $state('');

  onMount(async () => {
    try {
      items = (await api<{ lessons: ToGrade[] }>('/api/teach/scoring')).lessons;
    } catch (e) {
      error = (e as Error).message;
    } finally {
      loaded = true;
    }
  });
</script>

<section class="{panel} space-y-3 text-xs">
  <div class={heading}>// to score</div>
  {#if error}
    <p class="text-[var(--bad)]">// {error}</p>
  {:else if !loaded}
    <p class={label}>loading...</p>
  {:else if !items.length}
    <p class={label}>// nothing waiting. long answers to score and scores to release show up here once a lesson ends.</p>
  {:else}
    <ul class="divide-y divide-[var(--line)]">
      {#each items as t (t.lessonId)}
        <li class="py-3 space-y-1">
          <div class="flex flex-wrap gap-x-4 gap-y-1 items-baseline">
            <a href="/teach/score?lesson={t.lessonId}" class="font-bold text-sm hover:text-[var(--accent)]">{t.lessonTitle}</a>
            <span class="flex-1"></span>
            {#if t.toGrade}<span class="text-[var(--warn)]">{t.toGrade} to score</span>{/if}
            {#if t.toRelease}<span class={label}>{t.toRelease} to release</span>{/if}
            <a href="/teach/score?lesson={t.lessonId}" class={btnMain}>[score]</a>
          </div>
          <div class="flex flex-wrap gap-x-4 {label}">
            {#each t.runs as r (r.runId)}
              <span>{r.period} · {niceDate(r.date)}{r.toGrade ? ` · ${r.toGrade} to score` : ''}{r.toRelease ? ` · ${r.toRelease} to release` : ''}</span>
            {/each}
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>
