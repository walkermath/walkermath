// src/lib/lesson/reports.ts
// Reports: what each delivered lesson can report, and the sheets a report is made of.
// Pure functions with no database or framework imports, like pacing.ts: the API gathers the rows
// (src/lib/server/reports.ts), this module lays them out, and the browser writes the file
// (src/lib/reports/files.ts).
//
// Each module reports whatever it collects, from its answer spec (answers.ts): a module that takes
// answers has Responses, one with keyed questions also has Results, an Active Feedback activity
// also has Feedback (the marks the teacher gave by hand, and a score from them), a Coliseum
// activity has its best score. A module that collects nothing (Notes, a Turn & Talk, a question set with no
// questions) isn't listed. Activities that start taking input join in by declaring an answer spec;
// nothing here lists module types by name.
//
// Order, in the picker and in the sheets: Joined, then the bellwork, then the exit ticket (the
// columns a teacher reaches for most), then everything else in lesson order.
//
// Rows are student aliases, never names. A blank cell means nothing was handed in.

import { answerSpec, isAnswered, type Answers } from './answers.ts';
import { answerText as questionAnswerText, isCorrect, questionsOf, toNumber, type Question } from '../questions/index.ts';
import { scoreModule, type StoredGrade } from '../questions/score.ts';
import { MARK_POINTS, MARK_REPORT, type Mark } from './feedback.ts';
import type { Grid } from './grid.ts';
import { isFeedbackActivity } from './modules.ts';
import type { SortSpec } from './sort.ts';

export type ItemKind = 'joined' | 'responses' | 'results' | 'feedback' | 'coliseum';

/** A module as the run's snapshot holds it (answer keys included; Notes content left out). */
export interface ReportModule {
  id: string;
  type: string;
  title: string;
  config: any;
}

export interface ReportItem {
  /** `${moduleId}:${kind}`, or 'joined' */
  key: string;
  moduleId: string;
  kind: ItemKind;
  /** The module's title ('' for Joined) */
  module: string;
  /** What the picker's column says: "Bellwork · Results" */
  label: string;
  /** Always true; kept so the picker can tell a lesson that has an item from one that doesn't. */
  available: boolean;
  /** Sort order: 0 Joined, 1 bellwork, 2 exit ticket, 3 everything else. */
  rank: number;
}

export interface ReportQuestion {
  id: string;
  kind: string;
  text: string;
  choices: string[];
  answer: string;
  /** Math questions: 'form' or 'any' (see mathcheck.ts). */
  match?: string;
  /** Card sorts: the groups and cards, to write placements as words. */
  sort?: SortSpec;
  /** Grid questions: the table (how it is marked: groups, area model). */
  grid?: Grid;
  /** Grid and card sort questions: partial credit is on. */
  partial?: boolean;
  format?: 'number' | 'percent';
  decimals?: number;
  multi?: boolean;
  alts?: string[];
  /** What it's worth (default 1). */
  points?: number;
}

const KIND_LABEL: Record<ItemKind, string> = {
  joined: 'Joined',
  responses: 'Responses',
  results: 'Results',
  feedback: 'Feedback',
  coliseum: 'Coliseum'
};

export const JOINED: ReportItem = { key: 'joined', moduleId: '', kind: 'joined', module: '', label: 'Joined', available: true, rank: 0 };

const isColiseum = (m: ReportModule) => m.type === 'activity' && m.config?.category === 'coliseum' && !!m.config?.coliseumId;

/** A module's questions with their keys ([] when it takes no questions). */
export function moduleQuestions(m: ReportModule): ReportQuestion[] {
  return questionsOf(m).map((q: any) => ({
    id: q.id,
    kind: q.kind,
    text: q.text ?? '',
    choices: q.choices ?? [],
    answer: String(q.answer ?? ''),
    match: q.match === 'any' ? 'any' : 'form',
    ...(q.sort ? { sort: q.sort } : {}),
    ...(q.grid ? { grid: q.grid } : {}),
    ...(q.partial ? { partial: true } : {}),
    ...(q.format ? { format: q.format } : {}),
    ...(q.decimals !== undefined ? { decimals: q.decimals } : {}),
    ...(q.multi ? { multi: true } : {}),
    ...(q.alts?.length ? { alts: q.alts } : {}),
    ...(q.points !== undefined ? { points: q.points } : {})
  }));
}

/** Where a module's columns go: bellwork first, exit ticket next, the rest after, in lesson order. */
export const moduleRank = (m: ReportModule): number =>
  m.config?.category === 'bellwork' ? 1 : m.config?.category === 'exit-ticket' ? 2 : 3;

/** What one delivered lesson can report: Joined, bellwork, exit ticket, then the rest in lesson order. */
export function reportItems(modules: ReportModule[]): ReportItem[] {
  const items: ReportItem[] = [];
  for (const m of modules) {
    const title = m.title || 'Untitled';
    const rank = moduleRank(m);
    const item = (kind: ItemKind): ReportItem => ({
      key: `${m.id}:${kind}`,
      moduleId: m.id,
      kind,
      module: title,
      label: `${title} · ${KIND_LABEL[kind]}`,
      available: true,
      rank
    });
    if (answerSpec(m)) {
      items.push(item('responses'));
      if (moduleQuestions(m).some((q) => q.answer !== '' || q.kind === 'long')) items.push(item('results'));
      if (isFeedbackActivity(m)) items.push(item('feedback'));
    } else if (isColiseum(m)) {
      items.push(item('coliseum'));
    }
  }
  return [JOINED, ...sortByRank(items)];
}

/** Stable sort by rank (keeps lesson order within a rank). */
export function sortByRank<T extends { rank: number }>(list: T[]): T[] {
  return list.map((v, i) => [v, i] as const).sort((a, b) => a[0].rank - b[0].rank || a[1] - b[1]).map(([v]) => v);
}

/* ---------------- building a report ---------------- */

export interface ReportRun {
  id: string;
  lessonId: string;
  lessonTitle: string;
  classId: string;
  className: string;
  period: string;
  /** 'YYYY-MM-DD' and 'HH:MM' as scheduled */
  date: string;
  startTime: string;
  modules: ReportModule[];
}

export interface ReportData {
  runs: ReportRun[];
  aliases: { id: string; classId: string; alias: string; retired: boolean }[];
  submissions: { runId: string; moduleId: string; aliasId: string; answers: Answers }[];
  scores: { runId: string; moduleId: string; aliasId: string; best: number; plays: number }[];
  joins: { runId: string; aliasId: string; joinedAt: number }[];
  /** The teacher's marks in Active Feedback activities (their messages stay private: never reported). */
  feedback?: { runId: string; moduleId: string; aliasId: string; questionId: string; mark: Mark }[];
  /** Scores given after class: long answers and overrides of automatic marks (points only; comments are never reported). */
  grades?: { runId: string; moduleId: string; aliasId: string; questionId: string; score: number; max: number; source: 'teacher' | 'llm'; at: number }[];
  /** Long answers the teacher released unscored: they're worth no points in that delivery. */
  unscored?: { runId: string; moduleId: string; questionId: string }[];
}

export type Breakdown = 'aggregate' | 'period' | 'lesson';

export interface ReportRequest {
  runIds: string[];
  /** lessonId -> item keys picked for that lesson */
  items: Record<string, string[]>;
  breakdown: Breakdown;
  /** `${lessonId}:${moduleId}:${questionId}` for the question analysis sheet ([] = no such sheet) */
  questions: string[];
  /** For the Joined times. */
  timeZone: string;
}

export type Cell = string | number | null;

export interface Sheet {
  name: string;
  columns: string[];
  rows: Cell[][];
}

type Student = { id: string; classId: string; alias: string };

/** One report column: a header, and how to read a student's value from their class's run. */
interface Column {
  header: string;
  value: (run: ReportRun, student: Student) => Cell;
}

/** A lesson as one class had it: the nth delivery of that lesson to that class (usually the only one). */
interface Instance {
  key: string;
  lessonId: string;
  title: string;
  /** classId -> that class's run */
  runs: Map<string, ReportRun>;
  columns: Column[];
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const byAlias = (a: Student, b: Student) => a.alias.toLowerCase().localeCompare(b.alias.toLowerCase());
const runOrder = (a: ReportRun, b: ReportRun) => (a.date + a.startTime).localeCompare(b.date + b.startTime);

/** A choice answer ('1') as its text ('B. x = 3'); other answers as typed. */
export function answerText(q: ReportQuestion, a: string | undefined): string | null {
  return questionAnswerText(q as Question, a);
}

function timeOf(ms: number, timeZone: string): string {
  const opts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  try {
    return new Intl.DateTimeFormat('en-US', { ...opts, timeZone }).format(ms);
  } catch {
    return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' }).format(ms);
  }
}

/** Sheet names: at most 31 characters, none of : \ / ? * [ ], unique (case-insensitive). */
export function sheetName(want: string, taken: Set<string>): string {
  const base = (want.replace(/[:\\/?*[\]]/g, ' ').replace(/\s+/g, ' ').trim() || 'Sheet').slice(0, 31);
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
  taken.add(name.toLowerCase());
  return name;
}

export function buildReport(data: ReportData, req: ReportRequest): Sheet[] {
  const wanted = new Set(req.runIds);
  const runs = data.runs.filter((r) => wanted.has(r.id)).sort(runOrder);

  // Look-ups
  const subs = new Map<string, Answers>();
  for (const s of data.submissions) subs.set(`${s.runId}|${s.moduleId}|${s.aliasId}`, s.answers);
  const best = new Map<string, number>();
  for (const s of data.scores) best.set(`${s.runId}|${s.moduleId}|${s.aliasId}`, s.best);
  const joined = new Map<string, number>();
  const recorded = new Set<string>();
  for (const j of data.joins) {
    joined.set(`${j.runId}|${j.aliasId}`, j.joinedAt);
    recorded.add(j.runId);
  }
  const marks = new Map<string, Mark>(); // `${runId}|${moduleId}|${aliasId}|${questionId}`
  const markCounts = new Map<string, Record<Mark, number>>(); // `${runId}|${moduleId}|${questionId}`
  for (const f of data.feedback ?? []) {
    marks.set(`${f.runId}|${f.moduleId}|${f.aliasId}|${f.questionId}`, f.mark);
    const ck = `${f.runId}|${f.moduleId}|${f.questionId}`;
    const c = markCounts.get(ck) ?? { right: 0, partial: 0, wrong: 0 };
    c[f.mark]++;
    markCounts.set(ck, c);
  }
  const gradesBy = new Map<string, NonNullable<ReportData['grades']>>(); // `${runId}|${moduleId}|${aliasId}`
  for (const g of data.grades ?? []) {
    const k = `${g.runId}|${g.moduleId}|${g.aliasId}`;
    gradesBy.set(k, [...(gradesBy.get(k) ?? []), g]);
  }
  const unscoredIn = (runId: string, moduleId: string) => new Set((data.unscored ?? []).filter((u) => u.runId === runId && u.moduleId === moduleId).map((u) => u.questionId));
  const touched = new Set<string>(); // aliases with anything in these runs (keeps retired ones that took part)
  for (const k of [...subs.keys(), ...best.keys()]) touched.add(k.split('|')[2]);
  for (const k of marks.keys()) touched.add(k.split('|')[2]);
  for (const k of joined.keys()) touched.add(k.split('|')[1]);

  // Lesson instances: the nth delivery of a lesson to a class. Usually n = 1.
  const instances: Instance[] = [];
  const nth = new Map<string, number>();
  for (const run of runs) {
    const ck = `${run.lessonId}|${run.classId}`;
    const n = (nth.get(ck) ?? 0) + 1;
    nth.set(ck, n);
    const key = `${run.lessonId}#${n}`;
    let inst = instances.find((i) => i.key === key);
    if (!inst) {
      inst = { key, lessonId: run.lessonId, title: n > 1 ? `${run.lessonTitle} (${n})` : run.lessonTitle, runs: new Map(), columns: [] };
      instances.push(inst);
    }
    inst.runs.set(run.classId, run);
  }

  // Columns per instance, from its latest run's modules (a module's id is stable across edits).
  for (const inst of instances) {
    const latest = [...inst.runs.values()].sort(runOrder).at(-1)!;
    const picked = new Set(req.items[inst.lessonId] ?? []);
    for (const item of reportItems(latest.modules)) {
      if (!item.available || !picked.has(item.key)) continue;
      const head = (detail: string) => `${inst.title} · ${item.module ? `${item.module} · ` : ''}${detail}`;
      const mod = latest.modules.find((m) => m.id === item.moduleId);
      const find = (run: ReportRun) => run.modules.find((m) => m.id === item.moduleId);
      const answersOf = (run: ReportRun, s: Student) => subs.get(`${run.id}|${item.moduleId}|${s.id}`);

      if (item.kind === 'joined') {
        inst.columns.push({
          header: head('Joined'),
          value: (run, s) => {
            if (!recorded.has(run.id)) return 'not recorded';
            const at = joined.get(`${run.id}|${s.id}`);
            return at === undefined ? null : timeOf(at, req.timeZone);
          }
        });
      } else if (item.kind === 'coliseum') {
        inst.columns.push({ header: head('Best score'), value: (run, s) => best.get(`${run.id}|${item.moduleId}|${s.id}`) ?? null });
      } else if (item.kind === 'results') {
        const total = moduleQuestions(mod!).filter((q) => q.answer !== '').length;
        // (No "Correct" column when nothing has a key: only long answers, scored by the teacher.)
        if (total) inst.columns.push({
          header: head(`Correct (of ${total})`),
          value: (run, s) => {
            const m = find(run);
            const a = answersOf(run, s);
            const spec = m && answerSpec(m);
            if (!m || !a || !spec || !isAnswered(spec, a)) return null;
            return moduleQuestions(m).filter((q) => q.answer !== '' && isCorrect(q as Question, a[q.id]) === true).length;
          }
        });
        // Points too, wherever a question isn't simply right-or-wrong for 1: partial credit, other
        // point values, long answers, or scores given after class (overrides included).
        const qs = moduleQuestions(mod!) as unknown as Question[];
        const gradedHere = (data.grades ?? []).some((g) => g.moduleId === item.moduleId);
        if (gradedHere || qs.some((q) => q.partial || (q.points ?? 1) !== 1 || q.kind === 'long')) {
          // The header's total leaves out questions unscored in every delivery shown.
          const withMod = runs.filter((r) => find(r));
          const unscoredAll = new Set(qs.map((q) => q.id).filter((id) => withMod.length && withMod.every((r) => unscoredIn(r.id, item.moduleId).has(id))));
          const max = scoreModule(qs, {}, {}, {}, unscoredAll).max;
          inst.columns.push({
            header: head(`Points (of ${max})`),
            value: (run, s) => {
              const m = find(run);
              const a = answersOf(run, s);
              const spec = m && answerSpec(m);
              if (!m || !a || !spec || !isAnswered(spec, a)) return null;
              const mine: Record<string, StoredGrade> = {};
              for (const g of gradesBy.get(`${run.id}|${m.id}|${s.id}`) ?? []) mine[g.questionId] = { ...g, comment: '', answer: '' };
              return scoreModule(moduleQuestions(m) as unknown as Question[], a, mine, {}, unscoredIn(run.id, m.id)).total;
            }
          });
        }
      } else if (item.kind === 'feedback') {
        // The score first (right 1, partly right a half, not yet 0; blank until something is marked),
        // then each question's mark.
        const total = moduleQuestions(mod!).length;
        const markOf = (run: ReportRun, s: Student, qid: string) => marks.get(`${run.id}|${item.moduleId}|${s.id}|${qid}`);
        inst.columns.push({
          header: head(`Score (of ${total})`),
          value: (run, s) => {
            const m = find(run);
            const given = m ? moduleQuestions(m).map((q) => markOf(run, s, q.id)).filter((x): x is Mark => !!x) : [];
            return given.length ? given.reduce((n, x) => n + MARK_POINTS[x], 0) : null;
          }
        });
        moduleQuestions(mod!).forEach((q, i) => {
          inst.columns.push({
            header: head(`Q${i + 1} mark: ${clip(q.text, 40)}`),
            value: (run, s) => {
              const rq = find(run) ? moduleQuestions(find(run)!).find((x) => x.id === q.id) : undefined;
              const mk = rq ? markOf(run, s, q.id) : undefined;
              return mk ? MARK_REPORT[mk] : null;
            }
          });
        });
      } else if (item.kind === 'responses') {
        const spec = answerSpec(mod!);
        if (spec?.kind === 'questions') {
          moduleQuestions(mod!).forEach((q, i) => {
            inst.columns.push({
              header: head(`Q${i + 1}: ${clip(q.text, 40)}`),
              value: (run, s) => {
                const rq = find(run) ? moduleQuestions(find(run)!).find((x) => x.id === q.id) : undefined;
                const raw = answersOf(run, s)?.[q.id];
                if (!rq) return null;
                if (rq.kind === 'number' && raw !== undefined && raw.trim() !== '') {
                  const n = toNumber(raw);
                  if (Number.isFinite(n)) return n;
                }
                return answerText(rq, raw);
              }
            });
          });
        } else if (spec?.kind === 'short') {
          inst.columns.push({ header: head('Response'), value: (run, s) => answersOf(run, s)?.short?.trim() || null });
        } else if (spec?.kind === 'tap') {
          inst.columns.push({ header: head('Done'), value: (run, s) => (answersOf(run, s)?.done === '1' ? 'done' : null) });
        }
      }
    }
  }

  // Students of the classes these runs went to: everyone current, plus retired aliases that took part.
  const classes = new Map<string, { name: string; period: string }>();
  for (const r of runs) classes.set(r.classId, { name: r.className, period: r.period });
  const students: Student[] = data.aliases
    .filter((a) => classes.has(a.classId) && (!a.retired || touched.has(a.id)))
    .map((a) => ({ id: a.id, classId: a.classId, alias: a.alias }));
  const classOrder = [...classes.keys()].sort((a, b) => {
    const A = classes.get(a)!;
    const B = classes.get(b)!;
    return A.period.localeCompare(B.period) || A.name.localeCompare(B.name);
  });
  const studentsOf = (classIds: string[]) =>
    classIds.flatMap((c) => students.filter((s) => s.classId === c).sort(byAlias));

  const cells = (insts: Instance[], s: Student): Cell[] =>
    insts.flatMap((inst) => {
      const run = inst.runs.get(s.classId);
      return inst.columns.map((c) => (run ? c.value(run, s) : null));
    });
  const headers = (insts: Instance[]) => insts.flatMap((i) => i.columns.map((c) => c.header));
  const withColumns = instances.filter((i) => i.columns.length);

  const taken = new Set<string>();
  const sheets: Sheet[] = [];

  if (withColumns.length) {
    if (req.breakdown === 'period') {
      for (const classId of classOrder) {
        const cls = classes.get(classId)!;
        const insts = withColumns.filter((i) => i.runs.has(classId));
        if (!insts.length) continue;
        sheets.push({
          name: sheetName(`${cls.name} ${cls.period}`, taken),
          columns: ['Alias', ...headers(insts)],
          rows: studentsOf([classId]).map((s) => [s.alias, ...cells(insts, s)])
        });
      }
    } else if (req.breakdown === 'lesson') {
      const lessonIds = [...new Set(withColumns.map((i) => i.lessonId))];
      for (const lessonId of lessonIds) {
        const insts = withColumns.filter((i) => i.lessonId === lessonId);
        const classIds = classOrder.filter((c) => insts.some((i) => i.runs.has(c)));
        sheets.push({
          name: sheetName(insts[0].title.replace(/ \(\d+\)$/, ''), taken),
          columns: ['Class', 'Period', 'Alias', ...headers(insts)],
          rows: studentsOf(classIds).map((s) => [classes.get(s.classId)!.name, classes.get(s.classId)!.period, s.alias, ...cells(insts, s)])
        });
      }
    } else {
      sheets.push({
        name: sheetName('All', taken),
        columns: ['Class', 'Period', 'Alias', ...headers(withColumns)],
        rows: studentsOf(classOrder).map((s) => [classes.get(s.classId)!.name, classes.get(s.classId)!.period, s.alias, ...cells(withColumns, s)])
      });
    }
  }

  const analysis = questionAnalysis(runs, req.questions, subs, markCounts, classOrder, classes);
  if (analysis) sheets.push({ ...analysis, name: sheetName('Questions', taken) });
  return sheets;
}

/* ---------------- question analysis ---------------- */

const normAnswer = (v: string) => v.trim().replace(/\s+/g, ' ');

/**
 * One row per question: how many answered, how many were right, the most common wrong answers,
 * and percent correct per class. A question edited between deliveries (same id, new text) gets a
 * row of its own.
 */
function questionAnalysis(
  runs: ReportRun[],
  picked: string[],
  subs: Map<string, Answers>,
  markCounts: Map<string, Record<Mark, number>>,
  classOrder: string[],
  classes: Map<string, { name: string; period: string }>
): Omit<Sheet, 'name'> | null {
  if (!picked.length) return null;
  const want = new Set(picked);
  const byModule = new Map<string, Answers[]>();
  for (const [k, answers] of subs) {
    const [runId, moduleId] = k.split('|');
    const list = byModule.get(`${runId}|${moduleId}`) ?? [];
    list.push(answers);
    byModule.set(`${runId}|${moduleId}`, list);
  }
  type Group = { lesson: string; module: string; q: ReportQuestion; feedback: boolean; marked: Record<Mark, number>; answered: number; correct: number; wrong: Map<string, number>; byClass: Map<string, { answered: number; correct: number }> };
  const groups = new Map<string, Group>();

  for (const run of runs) {
    for (const m of run.modules) {
      for (const q of moduleQuestions(m)) {
        if (!want.has(`${run.lessonId}:${m.id}:${q.id}`)) continue;
        const gk = `${run.lessonId}|${m.id}|${q.id}|${q.text}`;
        let g = groups.get(gk);
        if (!g) {
          g = { lesson: run.lessonTitle, module: m.title, q, feedback: isFeedbackActivity(m), marked: { right: 0, partial: 0, wrong: 0 }, answered: 0, correct: 0, wrong: new Map(), byClass: new Map() };
          groups.set(gk, g);
        }
        const per = g.byClass.get(run.classId) ?? { answered: 0, correct: 0 };
        g.byClass.set(run.classId, per);
        const mc = markCounts.get(`${run.id}|${m.id}|${q.id}`);
        if (mc) for (const k of ['right', 'partial', 'wrong'] as const) g.marked[k] += mc[k];
        for (const answers of byModule.get(`${run.id}|${m.id}`) ?? []) {
          const raw = answers[q.id];
          if (raw === undefined || raw.trim() === '') continue;
          g.answered++;
          per.answered++;
          const ok = isCorrect(q as Question, raw);
          if (ok === true) {
            g.correct++;
            per.correct++;
          } else if (ok === false) {
            const shown = normAnswer(answerText(q, raw) ?? raw);
            g.wrong.set(shown, (g.wrong.get(shown) ?? 0) + 1);
          }
        }
      }
    }
  }
  if (!groups.size) return null;

  const pct = (c: number, n: number) => (n ? Math.round((100 * c) / n) : null);
  const classIds = classOrder.filter((c) => [...groups.values()].some((g) => g.byClass.has(c)));
  // Active Feedback questions have no key: they get how many answers the teacher marked each way.
  const hasFeedback = [...groups.values()].some((g) => g.feedback);
  return {
    columns: [
      'Lesson', 'Module', 'Question', 'Key', 'Answered', 'Correct', '% correct', 'Most common wrong answers',
      ...(hasFeedback ? ['Marked right', 'Marked partly right', 'Marked not right yet'] : []),
      ...classIds.map((c) => `${classes.get(c)!.name} ${classes.get(c)!.period} % correct`)
    ],
    rows: [...groups.values()].map((g) => {
      const keyed = g.q.answer !== '';
      const top = [...g.wrong.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 3)
        .map(([a, n]) => `${a} (${n})`)
        .join('; ');
      return [
        g.lesson,
        g.module,
        g.q.text,
        keyed ? answerText(g.q, g.q.answer) : g.feedback ? '(marked by teacher)' : '(no key)',
        g.answered,
        keyed ? g.correct : null,
        keyed ? pct(g.correct, g.answered) : null,
        top || null,
        ...(hasFeedback ? (g.feedback ? [g.marked.right, g.marked.partial, g.marked.wrong] : [null, null, null]) : []),
        ...classIds.map((c) => {
          const per = g.byClass.get(c);
          return keyed && per ? pct(per.correct, per.answered) : null;
        })
      ];
    })
  };
}
