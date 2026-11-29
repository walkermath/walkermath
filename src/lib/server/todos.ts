// src/lib/server/todos.ts
// The teacher's own to-do items on the home page (migration 0018). Automatic items (lessons to
// score, empty days next week, a lesson longer than its period) are worked out in the browser
// from the calendar and the to-grade list, and never stored.

import { cleanLine, newUuid } from '../lesson/clean.ts';

export const TODO_LIMITS = { text: 200, open: 100 } as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface Todo {
  id: string;
  text: string;
  day: string | null;
  lessonId: string | null;
  lessonTitle: string | null;
  doneAt: number | null;
  createdAt: number;
}

const toTodo = (r: any): Todo => ({
  id: r.id,
  text: r.text,
  day: r.day ?? null,
  lessonId: r.lesson_id ?? null,
  lessonTitle: r.lesson_title ?? null,
  doneAt: r.done_at ?? null,
  createdAt: Number(r.created_at)
});

/** Open items, and items done in the last 14 days. Empty before migration 0018. */
export async function listTodos(db: any, teacherId: string, now = Date.now()): Promise<Todo[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT t.*, l.title AS lesson_title FROM teacher_todos t LEFT JOIN lessons l ON l.id = t.lesson_id
          WHERE t.teacher_id = ?1 AND (t.done_at IS NULL OR t.done_at > ?2)
          ORDER BY t.done_at IS NOT NULL, COALESCE(t.day, '9999'), t.created_at`
      )
      .bind(teacherId, now - 14 * 86400_000)
      .all();
    return (results as any[]).map(toTodo);
  } catch {
    return [];
  }
}

export interface TodoInput {
  text?: string;
  day?: string | null;
  lessonId?: string | null;
  done?: boolean;
}

/** A to-do from the teacher, checked. `partial`: only the fields given (for edits). */
export async function cleanTodo(db: any, teacherId: string, b: any, partial: boolean): Promise<TodoInput | string> {
  const out: TodoInput = {};
  if (!partial || b?.text !== undefined) {
    const t = cleanLine(b?.text, TODO_LIMITS.text);
    if (!t) return 'Type the to-do first.';
    out.text = t;
  }
  if (b?.day !== undefined) {
    if (b.day !== null && !(typeof b.day === 'string' && DAY.test(b.day))) return 'Invalid day.';
    out.day = b.day;
  }
  if (b?.lessonId !== undefined) {
    if (b.lessonId !== null) {
      if (typeof b.lessonId !== 'string' || b.lessonId.length > 64) return 'Invalid lesson.';
      const ok = await db.prepare('SELECT 1 FROM lessons WHERE id = ?1 AND teacher_id = ?2').bind(b.lessonId, teacherId).first();
      if (!ok) return 'Invalid lesson.';
    }
    out.lessonId = b.lessonId;
  }
  if (b?.done !== undefined) {
    if (typeof b.done !== 'boolean') return 'Invalid request.';
    out.done = b.done;
  }
  return out;
}

export async function createTodo(db: any, teacherId: string, t: TodoInput, now = Date.now()): Promise<string | { error: string }> {
  const n = await db.prepare('SELECT COUNT(*) AS n FROM teacher_todos WHERE teacher_id = ?1 AND done_at IS NULL').bind(teacherId).first();
  if (Number(n?.n ?? 0) >= TODO_LIMITS.open) return { error: `At most ${TODO_LIMITS.open} open to-dos. Tick some off first.` };
  const id = newUuid();
  await db
    .prepare('INSERT INTO teacher_todos (id, teacher_id, text, day, lesson_id, done_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6)')
    .bind(id, teacherId, t.text, t.day ?? null, t.lessonId ?? null, now)
    .run();
  return id;
}

export async function ownedTodo(db: any, teacherId: string, id: unknown): Promise<boolean> {
  if (typeof id !== 'string' || id.length > 64) return false;
  return !!(await db.prepare('SELECT 1 FROM teacher_todos WHERE id = ?1 AND teacher_id = ?2').bind(id, teacherId).first());
}

export async function updateTodo(db: any, id: string, t: TodoInput, now = Date.now()) {
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (t.text !== undefined) (sets.push(`text = ?${vals.length + 1}`), vals.push(t.text));
  if (t.day !== undefined) (sets.push(`day = ?${vals.length + 1}`), vals.push(t.day));
  if (t.lessonId !== undefined) (sets.push(`lesson_id = ?${vals.length + 1}`), vals.push(t.lessonId));
  if (t.done !== undefined) (sets.push(`done_at = ?${vals.length + 1}`), vals.push(t.done ? now : null));
  if (!sets.length) return;
  await db.prepare(`UPDATE teacher_todos SET ${sets.join(', ')} WHERE id = ?${vals.length + 1}`).bind(...vals, id).run();
}

export async function deleteTodo(db: any, id: string) {
  await db.prepare('DELETE FROM teacher_todos WHERE id = ?1').bind(id).run();
}
