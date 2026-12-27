<!-- src/components/teach/TeachApp.svelte -->
<!-- The teacher area shell: Google sign-in, the header, the four tabs and each tab's sub-nav, then
     the screen for `view`.
       Calendar    today, the calendar, to-dos
       Classes     [classes] [reports] [scoring]
       Curriculum  [library] [courses]   (the lesson builder and shared library live here too)
       Admin       [teachers] the teacher allowlist, [glossary] the site vocabulary (site admin only) -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { api, ApiError } from '../../lib/api.ts';
  import ClassManager from './ClassManager.svelte';
  import TeachHomeCalendar from './TeachHomeCalendar.svelte';
  import LessonLibrary from './LessonLibrary.svelte';
  import CoursesView from './CoursesView.svelte';
  import ScoringView from './ScoringView.svelte';
  import LessonBuilder from './LessonBuilder.svelte';
  import TeacherAdmin from './TeacherAdmin.svelte';
  import GlossaryAdmin from './GlossaryAdmin.svelte';
  import ReportBuilder from './ReportBuilder.svelte';
  import LibraryView from './LibraryView.svelte';
  import TeachLive from '../live/TeachLive.svelte';
  import ScoreLesson from './ScoreLesson.svelte';
  import LookBack from './LookBack.svelte';

  type View = 'home' | 'classes' | 'reports' | 'scoring' | 'score' | 'lessons' | 'courses' | 'lesson' | 'library' | 'live' | 'teachers' | 'glossary';
  type Hub = 'home' | 'classes' | 'curriculum' | 'admin';
  type Teacher = {
    email: string;
    displayName: string;
    boardCode: string;
    sandbox: boolean;
    timeZone: string;
    isAdmin: boolean;
  };

  let { view = 'home' }: { view?: View } = $props();

  const HUB_OF: Record<View, Hub> = {
    home: 'home',
    live: 'home',
    classes: 'classes',
    reports: 'classes',
    scoring: 'classes',
    score: 'classes',
    lessons: 'curriculum',
    courses: 'curriculum',
    lesson: 'curriculum',
    library: 'curriculum',
    teachers: 'admin',
    glossary: 'admin'
  };
  const TABS: { hub: Hub; href: string; label: string; admin?: boolean }[] = [
    { hub: 'home', href: '/teach', label: 'Calendar' },
    { hub: 'classes', href: '/teach/classes', label: 'Classes' },
    { hub: 'curriculum', href: '/teach/lessons', label: 'Curriculum' },
    { hub: 'admin', href: '/teach/teachers', label: 'Admin', admin: true }
  ];
  /** Each hub's own buttons. A view not listed (score, lesson, library) lights up its nearest one. */
  const SUBNAV: Partial<Record<Hub, { views: View[]; href: string; label: string }[]>> = {
    classes: [
      { views: ['classes'], href: '/teach/classes', label: 'classes' },
      { views: ['reports'], href: '/teach/reports', label: 'reports' },
      { views: ['scoring', 'score'], href: '/teach/scoring', label: 'scoring' }
    ],
    curriculum: [
      { views: ['lessons', 'library'], href: '/teach/lessons', label: 'library' },
      { views: ['courses'], href: '/teach/courses', label: 'courses' }
    ],
    admin: [
      { views: ['teachers'], href: '/teach/teachers', label: 'teachers' },
      { views: ['glossary'], href: '/teach/glossary', label: 'glossary' }
    ]
  };

  const SIGNIN_MESSAGES: Record<string, string> = {
    denied: "That Google account isn't on the teacher list. Ask the site admin to add it, or sign in with another account.",
    cancelled: 'Sign-in was cancelled.',
    expired: 'Sign-in took too long or was started in another tab. Try again.',
    failed: "Google sign-in didn't complete. Try again.",
    unconfigured: "Google sign-in isn't set up on this site yet (see docs/lessons-setup.md)."
  };

  let loading = $state(true);
  let teacher = $state<Teacher | null>(null);
  let notice = $state('');
  let error = $state('');

  onMount(async () => {
    const reason = new URLSearchParams(location.search).get('signin');
    if (reason) {
      notice = SIGNIN_MESSAGES[reason] ?? '';
      history.replaceState(null, '', location.pathname);
    }
    try {
      teacher = (await api<{ teacher: Teacher }>('/api/teach/me')).teacher;
      // Lesson times are typed in this device's time zone; keep the server's copy in step.
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz && teacher.timeZone !== tz) {
        try {
          teacher = (await api<{ teacher: Teacher }>('/api/teach/me', { method: 'PATCH', body: { timeZone: tz } })).teacher;
        } catch {
          // not fatal: the saved zone is used
        }
      }
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) error = (e as Error).message;
    } finally {
      loading = false;
    }
  });

  async function signOut() {
    try {
      await api('/api/auth/logout', { method: 'POST', body: {} });
    } finally {
      location.reload();
    }
  }
</script>

<div class="space-y-6 font-mono">
  <header class="border-b border-[var(--border-color)] pb-6 flex flex-wrap justify-between items-end gap-4">
    <div>
      <h1 class="text-2xl sm:text-3xl font-bold tracking-tight">walkerMath\teach</h1>
      <p class="text-xs text-[var(--text-muted)] mt-1 help-text">// lessons, classes and live delivery</p>
      {#if teacher}
        <nav class="flex flex-wrap gap-4 text-sm mt-3" aria-label="Teacher area">
          {#each TABS.filter((t) => !t.admin || teacher?.isAdmin) as t}
            <a
              href={t.href}
              aria-current={HUB_OF[view] === t.hub ? 'page' : undefined}
              class="hover:text-[var(--accent)] transition-colors {HUB_OF[view] === t.hub ? 'text-[var(--accent)] font-bold underline underline-offset-4' : ''}"
              >[{t.label}]</a
            >
          {/each}
        </nav>
        {#if SUBNAV[HUB_OF[view]]}
          <nav class="flex flex-wrap gap-3 text-xs mt-2 pl-1" aria-label="Section">
            {#each SUBNAV[HUB_OF[view]] ?? [] as s}
              <a href={s.href} class="hover:text-[var(--accent)] {s.views.includes(view) ? 'text-[var(--accent)] font-bold' : 'text-[var(--text-muted)]'}">[{s.label}]</a>
            {/each}
          </nav>
        {/if}
      {/if}
    </div>
    {#if teacher}
      <div class="text-xs text-right space-y-1">
        <div class="text-[var(--text-muted)]">
          {teacher.email}
          {#if teacher.sandbox}<span class="ml-2 px-1.5 py-0.5 rounded-sm border border-[var(--warn)] text-[var(--warn)] font-bold">SANDBOX</span>{/if}
        </div>
        <button type="button" onclick={signOut} class="hover:text-[var(--accent)] cursor-pointer">[sign out]</button>
      </div>
    {/if}
  </header>

  {#if notice}
    <p class="p-3 rounded-sm border border-[var(--warn)] text-[var(--warn)] text-xs">{notice}</p>
  {/if}
  {#if error}
    <p class="p-3 rounded-sm border border-[var(--bad)] text-[var(--bad)] text-xs">{error}</p>
  {/if}

  {#if loading}
    <p class="text-xs text-[var(--text-muted)]">loading...</p>
  {:else if teacher}
    {#if teacher.sandbox}
      <p class="p-3 rounded-sm border border-[var(--warn)] text-xs text-[var(--text-muted)]">
        // sandbox account: classes here show a TEST banner to anyone who joins. use your school account for real classes.
      </p>
    {/if}
    {#if view === 'classes'}
      <ClassManager />
    {:else if view === 'lesson'}
      <LessonBuilder />
    {:else if view === 'live'}
      <TeachLive />
    {:else if view === 'score'}
      {@const lessonId = new URLSearchParams(location.search).get('lesson') ?? ''}
      {#if lessonId}<ScoreLesson {lessonId} />{:else}<ScoringView />{/if}
    {:else if view === 'scoring'}
      <ScoringView />
    {:else if view === 'lessons'}
      {@const lookback = new URLSearchParams(location.search).get('lookback') ?? ''}
      {#if lookback}<LookBack lessonId={lookback} />{:else}<LessonLibrary />{/if}
    {:else if view === 'courses'}
      <CoursesView />
    {:else if view === 'reports'}
      <ReportBuilder />
    {:else if view === 'library'}
      <LibraryView />
    {:else if view === 'teachers'}
      {#if teacher.isAdmin}
        <TeacherAdmin me={teacher.email} />
      {:else}
        <p class="text-xs text-[var(--text-muted)]">only the site admin can manage teachers.</p>
      {/if}
    {:else if view === 'glossary'}
      {#if teacher.isAdmin}
        <GlossaryAdmin />
      {:else}
        <p class="text-xs text-[var(--text-muted)]">only the site admin can edit the glossary.</p>
      {/if}
    {:else}
      <TeachHomeCalendar />
    {/if}
  {:else if !error}
    <section class="p-6 border border-[var(--border-color)] bg-[var(--bg-surface)] rounded-md space-y-4 max-w-md">
      <h2 class="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">// teacher sign-in</h2>
      <p class="text-sm">Sign in with the Google account on the teacher list.</p>
      <a
        href="/api/auth/google/start"
        class="inline-block px-4 py-2 rounded-sm border border-[var(--accent)] text-[var(--accent)] font-bold hover:bg-[var(--accent)] hover:text-[var(--bg-surface)] transition-colors"
      >[sign in with Google]</a>
      <p class="text-xs text-[var(--text-muted)]">Students: go to <a href="/class" class="underline">/class</a> instead.</p>
    </section>
  {/if}
</div>
