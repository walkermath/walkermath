// functions/api/teach/todos/[todoId].js
//   PATCH { text?, day?, lessonId?, done? } -> { todos }
//   DELETE                                  -> { todos }

import { fail, json, readJson } from '../../../../src/lib/server/http.ts';
import { cleanTodo, deleteTodo, listTodos, ownedTodo, updateTodo } from '../../../../src/lib/server/todos.ts';

export async function onRequestPatch({ request, env, data, params }) {
  if (!(await ownedTodo(env.DB, data.teacher.id, params.todoId))) return fail('Not found.', 404);
  const body = await readJson(request);
  if (!body) return fail('Invalid request.');
  const t = await cleanTodo(env.DB, data.teacher.id, body, true);
  if (typeof t === 'string') return fail(t);
  await updateTodo(env.DB, params.todoId, t);
  return json({ todos: await listTodos(env.DB, data.teacher.id) });
}

export async function onRequestDelete({ env, data, params }) {
  if (!(await ownedTodo(env.DB, data.teacher.id, params.todoId))) return fail('Not found.', 404);
  await deleteTodo(env.DB, params.todoId);
  return json({ todos: await listTodos(env.DB, data.teacher.id) });
}
