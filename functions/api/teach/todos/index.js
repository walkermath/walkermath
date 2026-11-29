// functions/api/teach/todos/index.js
//   GET                                -> { todos }   open items, and ones done in the last 14 days
//   POST { text, day?, lessonId? }     -> { todos }

import { fail, json, readJson } from '../../../../src/lib/server/http.ts';
import { cleanTodo, createTodo, listTodos } from '../../../../src/lib/server/todos.ts';

export async function onRequestGet({ env, data }) {
  return json({ todos: await listTodos(env.DB, data.teacher.id) });
}

export async function onRequestPost({ request, env, data }) {
  const body = await readJson(request);
  if (!body) return fail('Invalid request.');
  const t = await cleanTodo(env.DB, data.teacher.id, body, false);
  if (typeof t === 'string') return fail(t);
  const id = await createTodo(env.DB, data.teacher.id, t);
  if (typeof id !== 'string') return fail(id.error);
  return json({ todos: await listTodos(env.DB, data.teacher.id) }, 201);
}
