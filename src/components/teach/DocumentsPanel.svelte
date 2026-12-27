<!-- src/components/teach/DocumentsPanel.svelte -->
<!-- Documents on a course or a unit: any title, Markdown (like notes), and "students can see this".
     A working draft and the version students see are just two documents; [copy into a new
     document] helps publish a draft. Hidden unless turned on. -->
<script lang="ts">
  import { confirmDialog, notify, pulseOk, whyNot } from '../../lib/dialogs.ts';
  import { api, ApiError } from '../../lib/api.ts';
  import { renderMarkdown } from '../../lib/lesson/markdown.ts';
  import { btn, btnDanger, btnMain, field, heading, label } from './ui.ts';

  type Doc = { id: string; courseId: string; unitId: string | null; title: string; body: string; visible: boolean; updatedAt: number };

  let { courseId, unitId = null, documents = $bindable() }: { courseId: string; unitId?: string | null; documents: Doc[] } = $props();

  let openId = $state<string | null>(null);
  let draft = $state<{ title: string; body: string; visible: boolean }>({ title: '', body: '', visible: false });
  let preview = $state(false);
  let error = $state('');
  let busy = $state(false);

  const open = $derived(documents.find((d) => d.id === openId) ?? null);
  const dirty = $derived(!!open && (draft.title !== open.title || draft.body !== open.body || draft.visible !== open.visible));

  async function show(d: Doc) {
    if (dirty && !(await confirmDialog('Leave this document without saving? Your changes will be lost.', { confirmLabel: 'Leave without saving', cancelLabel: 'Keep editing', danger: true }))) return;
    openId = openId === d.id ? null : d.id;
    draft = { title: d.title, body: d.body, visible: d.visible };
    preview = false;
    error = '';
  }

  let saveBtn = $state<HTMLButtonElement | null>(null);
  let justSaved = $state(false);

  async function act(task: () => Promise<void>) {
    busy = true;
    error = '';
    try {
      await task();
    } catch (e) {
      error = e instanceof ApiError ? e.message : 'Could not save that.';
      notify(error, 'bad');
    } finally {
      busy = false;
    }
  }

  const create = (title: string, body = '') =>
    act(async () => {
      const { document } = await api<{ document: Doc }>(`/api/teach/courses/${courseId}/documents`, { body: { title, body, unitId } });
      documents = [...documents, document];
      openId = document.id;
      draft = { title: document.title, body: document.body, visible: document.visible };
      preview = false;
    });

  const save = () =>
    act(async () => {
      if (!open) return;
      const { document } = await api<{ document: Doc }>(`/api/teach/documents/${open.id}`, { method: 'PATCH', body: draft });
      documents = documents.map((d) => (d.id === document.id ? document : d));
      pulseOk(saveBtn);
      justSaved = true;
      setTimeout(() => (justSaved = false), 2000);
    });

  const setVisible = (d: Doc, visible: boolean) =>
    act(async () => {
      const { document } = await api<{ document: Doc }>(`/api/teach/documents/${d.id}`, { method: 'PATCH', body: { visible } });
      documents = documents.map((x) => (x.id === document.id ? document : x));
      if (openId === d.id) draft.visible = visible;
    });

  const remove = (d: Doc) =>
    act(async () => {
      if (!(await confirmDialog(`Delete "${d.title}"?`, { confirmLabel: 'Delete document', danger: true }))) return;
      await api(`/api/teach/documents/${d.id}`, { method: 'DELETE' });
      documents = documents.filter((x) => x.id !== d.id);
      if (openId === d.id) openId = null;
    });

  const day = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
</script>

<section class="space-y-2 text-xs">
  <div class="flex items-center gap-2">
    <h3 class="{heading} flex-1">// documents ({documents.length})</h3>
    <button type="button" class={btn} disabled={busy} onclick={() => create('Untitled document')}>[+ document]</button>
  </div>
  <p class="{label} help-text">// syllabus, objectives, curriculum notes: anything. students see a document only when it's set to visible (and the {unitId ? 'unit' : 'course'} is visible too).</p>
  {#if !documents.length}<p class={label}>// none yet.</p>{/if}
  <ul class="space-y-1">
    {#each documents as d (d.id)}
      <li class="rounded-sm border {openId === d.id ? 'border-[var(--accent)]' : 'border-[var(--line)]'}">
        <div class="flex flex-wrap items-center gap-2 p-2">
          <button type="button" class="flex-1 min-w-0 text-left font-bold hover:text-[var(--accent)] cursor-pointer truncate" onclick={() => show(d)}>{d.title}</button>
          <label class="flex items-center gap-1" title="Students can see this">
            <input type="checkbox" checked={d.visible} disabled={busy} onchange={(e) => setVisible(d, e.currentTarget.checked)} />
            <span class={d.visible ? 'text-[var(--ok)]' : label}>{d.visible ? 'visible' : 'hidden'}</span>
          </label>
          <span class={label}>edited {day(d.updatedAt)}</span>
        </div>
        {#if openId === d.id}
          <div class="p-2 pt-0 space-y-2">
            <input class="{field} p-1 font-bold" bind:value={draft.title} maxlength="120" aria-label="Title" />
            <div class="flex gap-2">
              <button type="button" class="{!preview ? 'text-[var(--accent)] font-bold' : label} cursor-pointer" onclick={() => (preview = false)}>[write]</button>
              <button type="button" class="{preview ? 'text-[var(--accent)] font-bold' : label} cursor-pointer" onclick={() => (preview = true)}>[preview]</button>
            </div>
            {#if preview}
              <div class="slide-text p-3 rounded-sm border border-[var(--line)] bg-[var(--bg-primary)] text-sm">{@html renderMarkdown(draft.body || '*empty*')}</div>
            {:else}
              <textarea class="{field} font-mono" rows="14" bind:value={draft.body} placeholder={'# Algebra 2 syllabus\n\nMarkdown: **bold**, lists, $math$, links.'}></textarea>
            {/if}
            <label class="flex items-center gap-2"><input type="checkbox" bind:checked={draft.visible} /> students can see this</label>
            {#if error}<p class="text-[var(--bad)]">// {error}</p>{/if}
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" bind:this={saveBtn} class={btnMain} disabled={busy} class:opacity-50={!dirty} onclick={() => (dirty ? save() : whyNot('Nothing to save: no changes since the last save.'))}>{justSaved ? '[saved ✓]' : '[save]'}</button>
              <button type="button" class={btn} disabled={busy} onclick={() => create(`${draft.title} (copy)`, draft.body)} title="A new document with this text: e.g. publish a draft as the version students see">[copy into a new document]</button>
              <button type="button" class="{btnDanger} ml-auto" disabled={busy} onclick={() => remove(d)}>[delete]</button>
            </div>
          </div>
        {/if}
      </li>
    {/each}
  </ul>
</section>
