<!-- src/components/teach/LookBack.svelte -->
<!-- Look back at one lesson's finished deliveries (/teach/lessons?lookback=ID). Each module's pages
     (slides and blackboards added in class, with the teacher's ink) are shown per delivery. Tick the
     ones to keep: that "best of" is what every student sees under past lessons, with their own
     personal notes still in their view. Saving it leaves the deliveries as taught; undo goes back to
     them. After that, the deliveries' board writing can be culled, once the teacher confirms. -->
<script lang="ts">
  import { confirmDialog, notify, pulseActive, whyNot } from '../../lib/dialogs.ts';
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.ts';
  import type { Page } from '../../lib/lesson/room.ts';
  import type { InkStore } from '../../lib/lesson/inkStore.svelte.ts';
  import PageView from '../live/PageView.svelte';
  import { btn, btnDanger, btnMain, heading, label, niceDate, panel } from './ui.ts';

  type Run = {
    id: string;
    className: string;
    period: string;
    date: string;
    startTime: string;
    modules: { id: string; title: string; pages: Page[] }[];
    ink: Record<string, unknown[]>;
    culled: boolean;
  };
  type BestOf = {
    updatedAt: number;
    pages: { moduleId: string; pageId: string; markdown: string; added: boolean; sourceRunId: string | null }[];
    ink: Record<string, unknown[]>;
  } | null;

  let { lessonId }: { lessonId: string } = $props();

  let title = $state('');
  let runs = $state<Run[]>([]);
  let bestOf = $state<BestOf>(null);
  /** Kept pages: page id -> the delivery it is taken from. */
  let kept = $state<Record<string, string>>({});
  let loading = $state(true);
  let busy = $state(false);
  let error = $state('');
  let status = $state('');
  /** Deliveries ticked for culling. */
  let cull = $state<Record<string, boolean>>({});

  onMount(load);

  async function load() {
    try {
      const v = await api<{ lesson: { title: string }; runs: Run[]; bestOf: BestOf }>(`/api/teach/lessons/${lessonId}/look-back`);
      title = v.lesson.title;
      runs = v.runs;
      bestOf = v.bestOf;
      kept = Object.fromEntries((v.bestOf?.pages ?? []).filter((p) => p.sourceRunId).map((p) => [p.pageId, p.sourceRunId as string]));
      error = '';
    } catch (e) {
      error = e instanceof ApiError ? e.message : 'Could not load this lesson.';
    } finally {
      loading = false;
    }
  }

  /** The lesson's modules in order, from the deliveries (a module's title comes from the first that has it). */
  const modules = $derived.by(() => {
    const out: { id: string; title: string }[] = [];
    for (const r of runs) for (const m of r.modules) if (!out.some((o) => o.id === m.id)) out.push({ id: m.id, title: m.title });
    return out;
  });

  const keptCount = $derived(Object.keys(kept).length);
  const isCulled = (r: Run) => r.culled;
  /** Culled deliveries fold into the best-of's master card once there is one. */
  const shownRuns = $derived(runs.filter((r) => !r.culled || !bestOf));
  const culledRuns = $derived(runs.filter((r) => r.culled));
  const masterInk = $derived(({ want() {}, strokes: (id: string) => bestOf?.ink[id] ?? [], drawing: () => [] }) as unknown as InkStore);
  const pageCount = (r: Run) => r.modules.reduce((n, m) => n + m.pages.length, 0);

  const inkFor = (r: Run) => ({ want() {}, strokes: (id: string) => r.ink[id] ?? [], drawing: () => [] }) as unknown as InkStore;

  function toggle(page: Page, runId: string) {
    if (kept[page.id] === runId) delete kept[page.id];
    else kept[page.id] = runId; // a slide kept from another delivery moves to this one
  }

  /** The kept pages in order: deliveries oldest first, each one's pages in the order taught. */
  function picks() {
    return modules
      .map((m) => ({
        moduleId: m.id,
        pages: runs.flatMap((r) =>
          (r.modules.find((x) => x.id === m.id)?.pages ?? []).filter((p) => kept[p.id] === r.id).map((p) => ({ pageId: p.id, runId: r.id }))
        )
      }))
      .filter((m) => m.pages.length);
  }

  async function save() {
    busy = true;
    status = '';
    try {
      const v = await api<{ bestOf: BestOf }>(`/api/teach/lessons/${lessonId}/look-back`, { method: 'PUT', body: { modules: picks() } });
      bestOf = v.bestOf;
      error = '';
      status = 'Saved. Students now see this version under past lessons.';
      pulseActive();
      notify('Saved');
    } catch (e) {
      error = e instanceof ApiError ? e.message : 'Could not save.';
      notify(error, 'bad');
    } finally {
      busy = false;
    }
  }

  async function undo() {
    if (!(await confirmDialog('Undo the merge? Students go back to seeing each delivery as it was taught (deliveries already culled stay culled).', { confirmLabel: 'Undo the merge' }))) return;
    busy = true;
    try {
      await api(`/api/teach/lessons/${lessonId}/look-back`, { method: 'DELETE' });
      bestOf = null;
      status = 'Merge undone.';
      notify('Merge undone');
      error = '';
    } catch (e) {
      error = e instanceof ApiError ? e.message : 'Could not undo.';
      notify(error, 'bad');
    } finally {
      busy = false;
    }
  }

  /** Asks first, on the page (a browser dialog can be blocked without a word). */
  let confirming = $state(false);
  const toCull = $derived(runs.filter((r) => cull[r.id] && !isCulled(r)));

  function askCull() {
    status = '';
    if (!toCull.length) {
      error = 'Tick the deliveries whose board writing you want to cull first.';
      return;
    }
    error = '';
    confirming = true;
  }

  async function doCull() {
    const ids = toCull.map((r) => r.id);
    if (!ids.length) return;
    busy = true;
    status = '';
    error = '';
    try {
      const v = await api<{ culled: number }>(`/api/teach/lessons/${lessonId}/look-back/cull`, { method: 'POST', body: { runIds: ids, confirm: true } });
      status = `Culled the board writing of ${v.culled} deliver${v.culled === 1 ? 'y' : 'ies'}.`;
      notify(status);
      cull = {};
      await load();
    } catch (e) {
      error = e instanceof ApiError ? e.message : 'Could not cull.';
      notify(error, 'bad');
    } finally {
      confirming = false;
      busy = false;
    }
  }
</script>

<div class="space-y-6">
  <div>
    <a class="text-xs {label} underline hover:text-[var(--accent)]" href="/teach/lessons">&larr; library</a>
    <h2 class="text-xl font-bold mt-1">Look back{title ? `: ${title}` : ''}</h2>
    <p class="text-xs {label} mt-1 help-text">
      // tick the boards and slides to keep from each delivery. the ones you keep become what all students see under past lessons.
    </p>
  </div>

  {#snippet notices()}
    {#if error}<p class="p-3 rounded-sm border border-[var(--bad)] text-[var(--bad)] text-xs bg-[var(--bg-primary)]" role="alert">{error}</p>{/if}
    {#if status}<p class="p-3 rounded-sm border border-[var(--ok)] text-[var(--ok)] text-xs bg-[var(--bg-primary)]" role="status">{status}</p>{/if}
  {/snippet}

  {#if loading || !runs.length}{@render notices()}{/if}

  {#if loading}
    <p class="text-xs {label}">loading...</p>
  {:else if !runs.length}
    <p class="text-xs {label}">No finished deliveries yet.</p>
  {:else}
    <!-- The messages sit in the bar, so a result is seen wherever the page is scrolled to. -->
    <div class="sticky top-0 z-10 py-2 space-y-2 bg-[var(--bg-primary)]">
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class={btnMain} disabled={busy} class:opacity-50={!keptCount} onclick={() => (keptCount ? save() : whyNot('Tick at least one page to keep first.'))}>[save best of ({keptCount} kept)]</button>
        {#if bestOf}<button type="button" class={btn} disabled={busy} onclick={undo}>[undo merge]</button>{/if}
        <span class="text-xs {label}">{bestOf ? 'Students see your best of.' : 'Not merged: students see each delivery as taught.'}</span>
      </div>
      {@render notices()}
    </div>

    {#if bestOf && culledRuns.length}
      <section class={panel}>
        <h3 class={heading}>Best of (master)</h3>
        <p class="mt-1 text-xs {label}">
          What students see. From {culledRuns.map((r) => `${niceDate(r.date)} · ${r.period}`).join(', ')}. Those deliveries are culled and tucked in here; their scores and answers are kept.
        </p>
        <ul class="mt-2 grid gap-3 grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]">
          {#each bestOf.pages as p (p.pageId)}
            <li><PageView page={{ id: p.pageId, markdown: p.markdown, added: p.added }} ink={masterInk} /></li>
          {/each}
        </ul>
      </section>
    {/if}

    {#each modules as m (m.id)}
      <section class={panel}>
        <h3 class={heading}>{m.title}</h3>
        {#each shownRuns as r (r.id)}
          {@const pages = r.modules.find((x) => x.id === m.id)?.pages ?? []}
          {#if pages.length}
            <p class="mt-4 text-xs {label}">{niceDate(r.date)} · {r.period} · {r.className}</p>
            <ul class="mt-2 grid gap-3 grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]">
              {#each pages as p (p.id)}
                <li class="space-y-1">
                  <PageView page={p} ink={inkFor(r)} />
                  <label class="flex items-center gap-2 text-xs cursor-pointer">
                    <input type="checkbox" checked={kept[p.id] === r.id} onchange={() => toggle(p, r.id)} />
                    keep{p.added ? ' (board added in class)' : ''}{kept[p.id] && kept[p.id] !== r.id ? ' (kept from another delivery)' : ''}
                  </label>
                </li>
              {/each}
            </ul>
          {/if}
        {/each}
      </section>
    {/each}

    {#if bestOf}
      <section class={panel}>
        <h3 class={heading}>Cull the originals</h3>
        <p class="help-text mt-2 text-xs {label}">
          Once you're happy with the best of, you can delete the board writing of the deliveries it came from. Confirming asks once more.
        </p>
        <ul class="mt-3 space-y-1 text-xs">
          {#each shownRuns as r (r.id)}
            <li>
              {#if isCulled(r)}
                <span class={label}>{niceDate(r.date)} · {r.period} · {r.className} (board writing culled)</span>
              {:else}
                <label class="cursor-pointer">
                  <input type="checkbox" checked={!!cull[r.id]} onchange={(e) => { cull[r.id] = e.currentTarget.checked; confirming = false; }} />
                  {niceDate(r.date)} · {r.period} · {r.className} <span class={label}>({pageCount(r)} pages)</span>
                </label>
              {/if}
            </li>
          {/each}
        </ul>
        {#if confirming}
          <div class="mt-3 p-3 rounded-sm border border-[var(--bad)] text-xs space-y-2" role="alertdialog" aria-label="Confirm cull">
            <p>
              Confirm the merge and cull the board writing of {toCull.length} deliver{toCull.length === 1 ? 'y' : 'ies'}? Their boards and ink are deleted for good and students see the
              merged version. Scores, answers and students' notes stay. This can't be undone.
            </p>
            <button type="button" class={btnDanger} disabled={busy} onclick={doCull}>[yes, cull them]</button>
            <button type="button" class={btn} disabled={busy} onclick={() => (confirming = false)}>[cancel]</button>
          </div>
        {:else}
          <button type="button" class="{btnDanger} mt-3" disabled={busy} onclick={askCull}>[confirm merge &amp; cull]</button>
        {/if}
      </section>
    {/if}
  {/if}
</div>
