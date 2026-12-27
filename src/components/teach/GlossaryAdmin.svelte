<!-- src/components/teach/GlossaryAdmin.svelte -->
<!-- /teach/glossary (admin only): the site-wide vocabulary behind the dotted underlines. A new or
     changed term shows up for students within a few minutes; no deploy. Teachers add their own
     per-lesson terms from the lesson builder; those win over this list for that lesson. -->
<script lang="ts">
  import { confirmDialog, notify, pulseActive } from '../../lib/dialogs.ts';
  import { onMount } from 'svelte';
  import { api } from '../../lib/api.ts';
  import { siteGlossaryRev, useSiteGlossary } from '../../lib/glossaryStore.svelte.ts';
  import { renderMarkdown } from '../../lib/lesson/markdown.ts';
  import { TERMS } from '../../lib/lesson/terms.ts';
  import { btn, btnDanger, btnMain, field, heading, label, panel } from './ui.ts';

  type Row = { id: string; term: string; also: string[]; def: string; subject: string; updatedAt: number };

  let terms = $state<Row[]>([]);
  let loaded = $state(false);
  let error = $state('');
  let busy = $state(false);

  // The form adds a term, or (when editId is set) changes that one.
  let editId = $state<string | null>(null);
  let term = $state('');
  let also = $state('');
  let subject = $state('');
  let def = $state('');
  let sample = $state('A term has a coefficient and a variable.');

  const subjects = $derived([...new Set(terms.map((t) => t.subject))]);
  const groups = $derived(subjects.map((s) => ({ subject: s, rows: terms.filter((t) => t.subject === s) })));
  // Reading the revision re-marks the sample after each save.
  const preview = $derived((siteGlossaryRev(), renderMarkdown(sample, { glossary: true })));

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

  const load = () =>
    run(async () => {
      terms = (await api<{ terms: Row[] }>('/api/teach/admin/glossary')).terms;
      useSiteGlossary(terms.map(({ id, term, also, def }) => ({ id, term, also, def })));
      loaded = true;
    });

  onMount(load);

  function clear() {
    editId = null;
    term = '';
    also = '';
    def = '';
  }

  function edit(t: Row) {
    editId = t.id;
    term = t.term;
    also = t.also.join(', ');
    subject = t.subject;
    def = t.def;
  }

  const save = () =>
    run(async () => {
      const body = { term, also, subject, def };
      if (editId) await api('/api/teach/admin/glossary', { method: 'PATCH', body: { id: editId, ...body } });
      else await api('/api/teach/admin/glossary', { body });
      clear();
      await load();
    });

  const remove = (t: Row) =>
    run(async () => {
      if (!(await confirmDialog(`Delete "${t.term}"? It stops being underlined everywhere. Lessons with their own definition of it are not affected.`, { confirmLabel: 'Delete term', danger: true }))) return;
      await api(`/api/teach/admin/glossary?id=${encodeURIComponent(t.id)}`, { method: 'DELETE' });
      if (editId === t.id) clear();
      await load();
    });
</script>

<div class="space-y-6 text-xs">
  {#if error}
    <p class="p-3 rounded-sm border border-[var(--bad)] text-[var(--bad)]">{error}</p>
  {/if}

  <form
    class="{panel} space-y-3"
    onsubmit={(e) => {
      e.preventDefault();
      save();
    }}
  >
    <div class={heading}>// {editId ? 'edit term' : 'add a term'}</div>
    <div class="grid gap-3 sm:grid-cols-3">
      <label class="block space-y-1">
        <span class={label}>term</span>
        <input class={field} bind:value={term} maxlength={TERMS.term} placeholder="e.g. like terms" required />
      </label>
      <label class="block space-y-1">
        <span class={label}>also matches (commas)</span>
        <input class={field} bind:value={also} placeholder="e.g. plurals, short forms" />
      </label>
      <label class="block space-y-1">
        <span class={label}>subject</span>
        <input class={field} bind:value={subject} list="glossary-subjects" maxlength="40" placeholder="algebra" />
        <datalist id="glossary-subjects">
          {#each subjects as s}<option value={s}></option>{/each}
        </datalist>
      </label>
    </div>
    <label class="block space-y-1">
      <span class={label}>definition (short, plain words)</span>
      <textarea class={field} rows="2" bind:value={def} maxlength={TERMS.def} required></textarea>
    </label>
    <div class="flex flex-wrap items-center gap-3">
      <button type="submit" class={btnMain} disabled={busy}>[{editId ? 'save' : 'add'}]</button>
      {#if editId}<button type="button" class={btn} onclick={clear} disabled={busy}>[cancel]</button>{/if}
      <span class="help-text {label}">// the term's id comes from its words and can't change, so lessons keep working.</span>
    </div>
  </form>

  <div class="{panel} space-y-2">
    <div class={heading}>// try it</div>
    <textarea class={field} rows="2" bind:value={sample} aria-label="Sample text"></textarea>
    <div class="slide-text text-sm">{@html preview}</div>
  </div>

  <div class="{panel} space-y-4">
    <div class={heading}>// glossary ({terms.length})</div>
    {#if !loaded}
      <p class={label}>loading...</p>
    {:else}
      {#each groups as g (g.subject)}
        <div class="space-y-1">
          <div class="{label} font-bold uppercase tracking-wider">{g.subject}</div>
          <ul>
            {#each g.rows as t (t.id)}
              <li class="flex items-start justify-between gap-3 py-2 border-b border-[var(--border-color)] last:border-0">
                <div class="min-w-0">
                  <span class="font-bold text-sm">{t.term}</span>
                  {#if t.also.length}<span class={label}> ({t.also.join(', ')})</span>{/if}
                  <p>{t.def}</p>
                </div>
                <div class="flex gap-2 shrink-0">
                  <button type="button" class={btn} onclick={() => edit(t)} disabled={busy}>[edit]</button>
                  <button type="button" class="{btnDanger} ml-auto" onclick={() => remove(t)} disabled={busy}>[delete]</button>
                </div>
              </li>
            {/each}
          </ul>
        </div>
      {/each}
    {/if}
  </div>
</div>
