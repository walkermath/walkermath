<!-- src/components/teach/TodoList.svelte -->
<!-- The Calendar page's to-do list: the teacher's own items ("fix timing for Friday's lesson"), and
     automatic ones worked out from the calendar and the scoring list (never stored): lessons to
     score, school days next week with nothing scheduled, and a lesson longer than its period. -->
<script lang="ts">
  import { notify, pulseActive } from '../../lib/dialogs.ts';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.ts';
  import { btnMain, field, heading, label, panel } from './ui.ts';
  import { dayName, shortDate } from '../../lib/teach/days.ts';

  type Todo = { id: string; text: string; day: string | null; lessonId: string | null; lessonTitle: string | null; doneAt: number | null };
  type AutoItem = { key: string; text: string; href?: string; tone?: 'warn' };

  let { auto = [] }: { auto?: AutoItem[] } = $props();

  let todos = $state<Todo[]>([]);
  let text = $state('');
  let day = $state('');
  let error = $state('');
  let busy = $state(false);

  const open = $derived(todos.filter((t) => !t.doneAt));
  const done = $derived(todos.filter((t) => t.doneAt));

  onMount(async () => {
    try {
      todos = (await api<{ todos: Todo[] }>('/api/teach/todos')).todos;
    } catch {
      todos = []; // before migration 0018: automatic items still show
    }
  });

  async function act(task: () => Promise<{ todos: Todo[] }>) {
    busy = true;
    error = '';
    try {
      todos = (await task()).todos;
      pulseActive();
    } catch (e) {
      error = e instanceof ApiError ? e.message : 'Could not save that.';
      notify(error, 'bad');
    } finally {
      busy = false;
    }
  }

  const add = () =>
    act(async () => {
      const r = await api<{ todos: Todo[] }>('/api/teach/todos', { body: { text, day: day || null } });
      text = '';
      day = '';
      return r;
    });
  const tick = (t: Todo, on: boolean) => act(() => api(`/api/teach/todos/${t.id}`, { method: 'PATCH', body: { done: on } }));
  const remove = (t: Todo) => act(() => api(`/api/teach/todos/${t.id}`, { method: 'DELETE' }));
</script>

<section class="{panel} space-y-3 text-xs">
  <div class={heading}>// to do</div>

  {#if auto.length}
    <ul class="space-y-1">
      {#each auto as a (a.key)}
        <li class="flex gap-2 items-baseline">
          <span class={a.tone === 'warn' ? 'text-[var(--warn)]' : 'text-[var(--accent)]'}>•</span>
          {#if a.href}<a href={a.href} class="hover:text-[var(--accent)] underline-offset-2 hover:underline">{a.text}</a>{:else}<span>{a.text}</span>{/if}
        </li>
      {/each}
    </ul>
  {/if}

  <ul class="space-y-1">
    {#each open as t (t.id)}
      <li class="flex gap-2 items-start group">
        <input type="checkbox" class="mt-0.5" onchange={() => tick(t, true)} disabled={busy} aria-label="Done: {t.text}" />
        <span class="flex-1 min-w-0">
          {t.text}
          {#if t.day}<span class={label}> · {dayName(t.day)} {shortDate(t.day)}</span>{/if}
          {#if t.lessonId}<a class="block {label} hover:text-[var(--accent)]" href="/teach/lesson?id={t.lessonId}">↳ {t.lessonTitle}</a>{/if}
        </span>
        <button type="button" class="opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[var(--bad)] cursor-pointer" onclick={() => remove(t)} aria-label="Delete {t.text}">[x]</button>
      </li>
    {/each}
  </ul>
  {#if !open.length && !auto.length}<p class={label}>// nothing to do. nice.</p>{/if}

  <form
    class="space-y-1 pt-2 border-t border-[var(--line)]"
    onsubmit={(e) => {
      e.preventDefault();
      if (text.trim()) add();
    }}
  >
    <input class="{field} p-1" bind:value={text} maxlength="200" placeholder="add a to-do" aria-label="New to-do" />
    <div class="flex gap-1">
      <input class="{field} p-1" type="date" bind:value={day} aria-label="For a day (optional)" title="For a day (optional)" />
      <button type="submit" class={btnMain} disabled={busy || !text.trim()}>[add]</button>
    </div>
    {#if error}<p class="text-[var(--bad)]">// {error}</p>{/if}
  </form>

  {#if done.length}
    <details>
      <summary class="cursor-pointer {label}">done ({done.length})</summary>
      <ul class="mt-1 space-y-1">
        {#each done as t (t.id)}
          <li class="flex gap-2 items-start {label}">
            <input type="checkbox" class="mt-0.5" checked onchange={() => tick(t, false)} disabled={busy} aria-label="Not done: {t.text}" />
            <span class="flex-1 line-through">{t.text}</span>
            <button type="button" class="hover:text-[var(--bad)] cursor-pointer" onclick={() => remove(t)} aria-label="Delete {t.text}">[x]</button>
          </li>
        {/each}
      </ul>
    </details>
  {/if}
</section>
