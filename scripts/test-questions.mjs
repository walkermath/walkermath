// scripts/test-questions.mjs
// The question handler (src/lib/questions/): every kind through one registry, checked against the
// grader it replaced, plus cleaning, text and questionsOf.
//   npm run test:questions

import assert from 'node:assert/strict';
import test from 'node:test';
import * as Q from '../src/lib/questions/index.ts';

// The grader before the registry, copied as it was (answers.ts @ master, Nov 28 2026), for parity.
import { checkMath } from '../src/lib/lesson/mathcheck.ts';
import { gridCorrect } from '../src/lib/lesson/grid.ts';
import { sortCorrect } from '../src/lib/lesson/sort.ts';
function oldIsCorrect(q, answer) {
  if (!q.answer) return null;
  if (answer === undefined || answer.trim() === '') return null;
  if (q.kind === 'choice') return answer === q.answer;
  if (q.kind === 'sort') return sortCorrect(q.answer, answer);
  if (q.kind === 'grid') return gridCorrect(q.answer, answer, q.match === 'any' ? 'any' : 'form', q.grid);
  if (q.kind === 'math') return checkMath(q.answer, answer, q.match === 'any' ? 'any' : 'form');
  if (q.kind === 'number') {
    const a = Q.toNumber(answer);
    const k = Q.toNumber(q.answer);
    if (!Number.isNaN(a) && !Number.isNaN(k)) return Math.abs(a - k) <= 1e-9 * Math.max(1, Math.abs(k));
  }
  const norm = (v) => v.trim().toLowerCase().replace(/\s+/g, ' ');
  return norm(answer) === norm(q.answer);
}

const grid = { rows: 2, cols: 2, cells: [[{ text: 'x' }, { text: '', blank: true }], [{ text: '', blank: true }, { text: '2' }]] };
const cases = [
  [{ kind: 'text', answer: 'Vertex' }, [' vertex ', 'VERTEX', 'vortex', '', undefined, '  ']],
  [{ kind: 'text', answer: '' }, ['anything']],
  [{ kind: 'number', answer: '0.75' }, ['3/4', '.75', '0.750', '0.7', '1,000', 'three quarters', '']],
  [{ kind: 'number', answer: '1000' }, ['1,000', '1 000', '999.9999999999', '1e3']],
  [{ kind: 'number', answer: '-2.5' }, ['-2.5', '-5/2', '2.5', '+-2.5']],
  [{ kind: 'choice', answer: '1', choices: ['a', 'b', 'c'] }, ['1', '0', '2', '']],
  [{ kind: 'math', answer: '(x+2)(x+5)', match: 'form' }, ['(x+5)(x+2)', 'x^2+7x+10', '(x+2)(x+5)', '(x+2)(x+6)', 'x +']],
  [{ kind: 'math', answer: '(x+2)(x+5)', match: 'any' }, ['x^2+7x+10', '(x+5)(x+2)', 'x^2+7x+11']],
  [{ kind: 'math', answer: 'x = 7', match: 'form' }, ['x=7', '7 = x', 'x + 5 = 12']],
  [{ kind: 'sort', answer: '["0","1","0"]', sort: { groups: ['A', 'B'], cards: ['p', 'q', 'r'] } }, ['["0","1","0"]', '["1","1","0"]', '["","",""]', '[]', 'junk']],
  [{ kind: 'grid', answer: '["2x","x"]', match: 'form', grid }, ['["2x","x"]', '["x2","x"]', '["2x",""]', '["",""]', '["3x","x"]']]
];

test('parity: every case grades exactly as the old isCorrect did', () => {
  let n = 0;
  for (const [base, answers] of cases) {
    const q = { id: 'q', text: 't', choices: [], ...base };
    for (const a of answers) {
      assert.equal(Q.isCorrect(q, a), oldIsCorrect(q, a), `${q.kind} key ${q.answer} answer ${JSON.stringify(a)}`);
      n++;
    }
  }
  assert.ok(n > 40);
});

test('grades carry a status, a score out of a max, and per-part marks for grids and sorts', () => {
  const q = { id: 'q', kind: 'text', text: 't', choices: [], answer: 'yes' };
  assert.deepEqual(Q.gradeAnswer(q, 'Yes'), { status: 'right', score: 1, max: 1, source: 'auto' });
  assert.equal(Q.gradeAnswer(q, 'no').status, 'wrong');
  assert.equal(Q.gradeAnswer(q, ' ').status, 'blank');
  assert.equal(Q.gradeAnswer({ ...q, answer: '' }, 'yes').status, 'unkeyed');
  const s = Q.gradeAnswer({ id: 's', kind: 'sort', text: 't', choices: [], answer: '["0","1"]', sort: { groups: ['A', 'B'], cards: ['p', 'q'] } }, '["0","0"]');
  assert.deepEqual(s.parts, [true, false]);
  assert.equal(s.status, 'wrong', 'still all-or-nothing (partial credit is a later per-question toggle)');
});

test('cleaning a teacher question keeps today\'s rules and messages', () => {
  assert.equal(Q.cleanQuestion({ kind: 'text', text: '  ' }, 'Bellwork', 2), 'Bellwork: question 2 is empty.');
  assert.equal(Q.cleanQuestion({ kind: 'choice', text: 'Pick', choices: ['a'] }, 'Bellwork', 1), 'Bellwork: question 1 needs 2 to 6 choices.');
  assert.equal(Q.cleanQuestion({ kind: 'number', text: 'n', answer: 'abc' }, 'Exit', 3), 'Exit: the answer to question 3 should be a number.');
  assert.match(Q.cleanQuestion({ kind: 'math', text: 'm', answer: 'x +' }, 'Exit', 1), /^Exit: the answer to question 1 can't be read/);
  const c = Q.cleanQuestion({ kind: 'choice', text: 'Pick', choices: ['a', ' ', 'b'], answer: '5' }, 'B', 1);
  assert.deepEqual([c.choices, c.answer], [['a', 'b'], ''], 'blank choices dropped, an out-of-range key cleared');
  const m = Q.cleanQuestion({ kind: 'math', text: 'm', answer: 'x+1', match: 'any' }, 'B', 1);
  assert.equal(m.match, 'any');
  assert.equal(Q.cleanQuestion({ kind: 'weird', text: 'w' }, 'B', 1).kind, 'text', 'unknown kinds read as text');
});

test('keyless (Active Feedback): only keyless kinds, no key, no matching rule', () => {
  const m = Q.cleanQuestion({ kind: 'math', text: 'm', answer: 'x+1', match: 'any' }, 'F', 1, true);
  assert.equal(m.answer, '');
  assert.equal(m.match, undefined);
  assert.equal(Q.cleanQuestion({ kind: 'grid', text: 'g' }, 'F', 1, true).kind, 'text');
  assert.deepEqual([...Q.KEYLESS_KINDS].sort(), ['choice', 'long', 'math', 'number', 'text']);
});

test('student answers are checked by their kind', () => {
  const choice = { id: 'c', kind: 'choice', text: 't', choices: ['a', 'b'], answer: '' };
  assert.equal(Q.cleanAnswer(choice, '1'), '1');
  assert.deepEqual(Q.cleanAnswer(choice, '2'), { error: 'Invalid answers.' });
  assert.deepEqual(Q.cleanAnswer(choice, 5), { error: 'Invalid answers.' });
  const num = { id: 'n', kind: 'number', text: 't', choices: [], answer: '' };
  assert.deepEqual(Q.cleanAnswer(num, '1'.repeat(41)), { error: 'Keep each answer under 40 characters.' });
  assert.equal(Q.cleanAnswer({ ...num, kind: 'text' }, 'a\u0001b'), 'ab');
});

test('answers and keys read the same way everywhere', () => {
  const c = { id: 'c', kind: 'choice', text: 't', choices: ['x = 2', 'x = 3'], answer: '1' };
  assert.equal(Q.answerText(c, '1'), 'B. x = 3');
  assert.equal(Q.answerText(c, ''), null);
  assert.equal(Q.keyText(c), 'B. x = 3');
  assert.equal(Q.keyText(c, { short: true }), 'B');
  assert.equal(Q.keyText({ ...c, answer: '' }), '');
  const g = { id: 'g', kind: 'grid', text: 't', choices: [], answer: '["2x",""]', grid };
  assert.equal(Q.keyText(g), '2x | _');
  assert.deepEqual(Q.questionTags({ id: 'm', kind: 'math', text: 't', choices: [], answer: 'x', match: 'any' }), ['any equivalent form']);
});

test('questionsOf: prompts and Active Feedback have questions; nothing else does', () => {
  const qs = [{ id: 'a' }];
  assert.equal(Q.questionsOf({ type: 'prompt', config: { questions: qs } }), qs);
  assert.equal(Q.questionsOf({ type: 'activity', config: { category: 'feedback', questions: qs } }), qs);
  assert.deepEqual(Q.questionsOf({ type: 'activity', config: { category: 'turn-talk', questions: qs } }), []);
  assert.deepEqual(Q.questionsOf({ type: 'independent', config: { response: 'short' } }), []);
  assert.deepEqual(Q.questionsOf(null), []);
});

test('a new question of each kind starts the way the builder always started it', () => {
  for (const k of Q.QUESTION_KIND_LIST) {
    const q = Q.newQuestion(k);
    assert.equal(q.kind, k);
    assert.equal(q.answer, '');
    assert.ok(q.id.length === 36);
  }
  assert.deepEqual(Q.newQuestion('choice').choices, ['', '']);
  assert.equal(Q.newQuestion('math').match, 'form');
  assert.ok(Q.newQuestion('grid').grid && Q.newQuestion('sort').sort);
});

test('a key is moved out of the public config whatever module it sits in', async () => {
  const { splitModule, publicModule, joinModule } = await import('../src/lib/lesson/modules.ts');
  // An activity carrying a keyed question (not possible through the builder today, but it mustn't leak).
  const m = { id: 'm', type: 'activity', title: 'T&T', plannedSec: 300, pacing: 'flex', teacherNotes: '', config: { category: 'turn-talk', questions: [{ id: 'q', kind: 'text', text: 't', choices: [], answer: 'secret' }] } };
  const s = splitModule(m);
  assert.equal(s.config.questions[0].answer, '');
  assert.deepEqual(s.private.answers, { q: 'secret' });
  assert.ok(!JSON.stringify(publicModule(m)).includes('secret'));
  assert.equal(joinModule(s.config, s.private, 'activity').questions[0].answer, 'secret');
});

test('partial credit (grid and card sort): the share right, only when the toggle is on', () => {
  const sort = { id: 's', kind: 'sort', text: 't', choices: [], answer: '["0","1","0","1"]', sort: { groups: ['A', 'B'], cards: ['p', 'q', 'r', 's'] } };
  assert.equal(Q.gradeAnswer(sort, '["0","1","0","0"]').status, 'wrong', 'off: all or nothing, as before');
  const on = { ...sort, partial: true };
  assert.deepEqual([Q.gradeAnswer(on, '["0","1","0","0"]').status, Q.gradeAnswer(on, '["0","1","0","0"]').score], ['partial', 0.75]);
  assert.equal(Q.gradeAnswer(on, '["0","1","0","1"]').status, 'right');
  assert.equal(Q.gradeAnswer(on, '["1","0","1","0"]').status, 'wrong');
  assert.equal(Q.gradeAnswer(on, '["0","","",""]').score, 0.25, 'cards left out count as not right');
  assert.equal(Q.questionMark(on, '["0","1","0","0"]'), 0.75);
  assert.equal(Q.isCorrect(on, '["0","1","0","0"]'), false, 'the ✓ count still needs all of it');

  const grid = { rows: 2, cols: 2, cells: [[{ text: '', blank: true }, { text: '', blank: true }], [{ text: '', blank: true }, { text: 'x' }]] };
  const g = { id: 'g', kind: 'grid', text: 't', choices: [], answer: '["1","2",""]', match: 'form', grid, partial: true };
  assert.equal(Q.gradeAnswer(g, '["1","3","9"]').score, 0.5, 'unkeyed blanks are not counted');
  assert.deepEqual(Q.questionTags(g), ['same form, any order', 'partial credit']);

  const kept = Q.cleanQuestion({ kind: 'sort', text: 's', partial: true, sort: sort.sort, answer: sort.answer }, 'B', 1);
  assert.equal(kept.partial, true);
  assert.equal(Q.cleanQuestion({ kind: 'sort', text: 's', partial: 'yes', sort: sort.sort, answer: sort.answer }, 'B', 1).partial, undefined);
});

test('number format: a percent question accepts only percents; a number question refuses a % sign', () => {
  const pct = Q.cleanQuestion({ kind: 'number', text: 'P(Z<1)?', answer: '84.13%', format: 'percent', decimals: 2 }, 'B', 1);
  assert.deepEqual([pct.answer, pct.format, pct.decimals], ['84.13', 'percent', 2], 'a % on the key is fine');
  for (const [a, want] of [['84.13', true], ['84.13%', true], [' 84.13 % ', true], ['0.8413', false], ['84.1', false], ['84.130', false], ['84.14', false]]) {
    assert.equal(Q.isCorrect(pct, a), want, a);
  }
  const plain = { id: 'n', kind: 'number', text: 't', choices: [], answer: '0.75' };
  assert.equal(Q.isCorrect(plain, '3/4'), true, 'no rule: exactly as before');
  assert.equal(Q.isCorrect({ ...plain, decimals: 2 }, '75%'), false, 'a number question refuses a %');
});

test('rounding: written to exactly N places, equal to the key rounded the same way', () => {
  const q = Q.cleanQuestion({ kind: 'number', text: 'p', answer: '0.84134', decimals: 2 }, 'B', 1);
  assert.equal(Q.isCorrect(q, '0.84'), true);
  assert.equal(Q.isCorrect(q, '.84'), true);
  assert.equal(Q.isCorrect(q, '0.841'), false, 'too many places');
  assert.equal(Q.isCorrect(q, '0.8'), false, 'too few places');
  assert.equal(Q.isCorrect(q, '21/25'), false, 'a fraction is not a rounded decimal');
  assert.equal(Q.keyText(q), '0.84');
  const whole = Q.cleanQuestion({ kind: 'number', text: 'w', answer: '2.5', decimals: 0 }, 'B', 1);
  assert.equal(Q.isCorrect(whole, '3'), true, 'half rounds up');
  assert.equal(Q.numberRule(whole), 'a whole number');
  assert.equal(Q.numberRule({ format: 'percent', decimals: 2 }), 'percent, 2 decimal places');
  assert.equal(Q.numberRule({ decimals: 1 }), 'rounded to 1 decimal place');
  assert.equal(Q.numberRule({}), '');
  assert.equal(Q.cleanQuestion({ kind: 'number', text: 'x', answer: '1', decimals: 9 }, 'B', 1).decimals, undefined, 'out of range is exact');
});

test('multi-select choice: right only for exactly the right set', () => {
  const q = Q.cleanQuestion({ kind: 'choice', text: 'Which are prime?', choices: ['2', '4', '5', '9'], answer: '2,0', multi: true }, 'B', 1);
  assert.deepEqual([q.multi, q.answer], [true, '0,2'], 'the key is kept in order');
  assert.equal(Q.isCorrect(q, '0,2'), true);
  assert.equal(Q.isCorrect(q, '0'), false);
  assert.equal(Q.isCorrect(q, '0,1,2'), false);
  assert.equal(Q.cleanAnswer(q, '2,0,2'), '0,2', 'picks are cleaned into order');
  assert.deepEqual(Q.cleanAnswer(q, '0,7'), { error: 'Invalid answers.' });
  assert.equal(Q.answerText(q, '0,2'), 'A. 2; C. 5');
  assert.equal(Q.keyText(q, { short: true }), 'A, C');
  assert.deepEqual(Q.questionTags(q), ['pick all that apply']);
  const single = Q.cleanQuestion({ kind: 'choice', text: 'One', choices: ['a', 'b'], answer: '1' }, 'B', 1);
  assert.deepEqual(Q.cleanAnswer(single, '0,1'), { error: 'Invalid answers.' }, 'a one-answer question takes one pick');
});

test('other accepted answers (short text), kept private like the key', async () => {
  const q = Q.cleanQuestion({ kind: 'text', text: 'The turning point?', answer: 'vertex', alts: ['Turning point', ' VERTEX ', '', 'apex'] }, 'B', 1);
  assert.deepEqual(q.alts, ['Turning point', 'apex'], 'blanks and repeats of the key dropped');
  assert.equal(Q.isCorrect(q, 'turning  point'), true);
  assert.equal(Q.isCorrect(q, 'Apex'), true);
  assert.equal(Q.isCorrect(q, 'peak'), false);
  assert.equal(Q.keyText(q), 'vertex (also: Turning point, apex)');
  assert.equal(Q.cleanQuestion({ kind: 'text', text: 't', answer: '', alts: ['x'] }, 'B', 1).alts, undefined, 'no key, no alternates');
  assert.equal(Q.cleanQuestion({ kind: 'text', text: 't', answer: 'a', alts: ['b'] }, 'F', 1, true).alts, undefined, 'Active Feedback has none');

  const { splitModule, publicModule, joinModule } = await import('../src/lib/lesson/modules.ts');
  const m = { id: 'm', type: 'prompt', title: 'B', plannedSec: 300, pacing: 'flex', teacherNotes: '', config: { category: 'bellwork', questions: [q] } };
  const s = splitModule(m);
  assert.equal(s.config.questions[0].alts, undefined);
  assert.deepEqual(s.private.alts, { [q.id]: ['Turning point', 'apex'] });
  assert.ok(!JSON.stringify(publicModule(m)).includes('apex'), 'never sent to students');
  assert.deepEqual(joinModule(s.config, s.private, 'prompt').questions[0].alts, ['Turning point', 'apex']);
});

test('long answer: graded by the teacher, pending until then; its rubric stays private', async () => {
  const q = Q.cleanQuestion({ kind: 'long', text: 'Explain why', rubric: 'Mentions the discriminant', points: 4 }, 'Exit', 1);
  assert.deepEqual([q.kind, q.answer, q.rubric, q.points], ['long', '', 'Mentions the discriminant', 4]);
  assert.equal(Q.gradeAnswer(q, 'because b^2-4ac < 0').status, 'pending');
  assert.equal(Q.gradeAnswer(q, '  ').status, 'blank');
  assert.equal(Q.isCorrect(q, 'anything'), null, 'no ✓/✗ from a key');
  assert.deepEqual(Q.cleanAnswer(q, 'x'.repeat(2001)), { error: 'Keep each answer under 2000 characters.' });
  const { splitModule, publicModule, joinModule } = await import('../src/lib/lesson/modules.ts');
  const m = { id: 'm', type: 'prompt', title: 'Exit', plannedSec: 300, pacing: 'flex', teacherNotes: '', config: { category: 'exit-ticket', questions: [q] } };
  assert.ok(!JSON.stringify(publicModule(m)).includes('discriminant'));
  const s = splitModule(m);
  assert.equal(joinModule(s.config, s.private, 'prompt').questions[0].rubric, 'Mentions the discriminant');
});

test('points: 0.5 to 100 in halves, default 1 (and left off when it is 1)', () => {
  assert.equal(Q.cleanQuestion({ kind: 'text', text: 't', points: 2.5 }, 'B', 1).points, 2.5);
  assert.equal(Q.cleanQuestion({ kind: 'text', text: 't', points: 1 }, 'B', 1).points, undefined);
  for (const bad of [0, -1, 101, 'x', null]) assert.equal(Q.cleanQuestion({ kind: 'text', text: 't', points: bad }, 'B', 1).points, undefined, String(bad));
});

test('scoreModule: stored grades win, then Active Feedback marks, then the key', async () => {
  const { scoreModule } = await import('../src/lib/questions/score.ts');
  const qs = [
    { id: 'a', kind: 'number', text: '2+2', choices: [], answer: '4', points: 2 },
    { id: 'b', kind: 'text', text: 'shape', choices: [], answer: 'parabola' },
    { id: 'c', kind: 'long', text: 'why', choices: [], answer: '', points: 4 },
    { id: 'd', kind: 'text', text: 'opinion', choices: [], answer: '' },
    { id: 'e', kind: 'sort', text: 's', choices: [], answer: '["0","1","0","1"]', partial: true, sort: { groups: ['A', 'B'], cards: ['p', 'q', 'r', 's'] } }
  ];
  const answers = { a: '4', b: 'U shape', c: 'because...', d: 'I like it', e: '["0","1","0","0"]' };
  const before = scoreModule(qs, answers);
  assert.deepEqual(
    before.questions.map((s) => [s.questionId, s.status, s.points, s.of]),
    [['a', 'right', 2, 2], ['b', 'wrong', 0, 1], ['c', 'pending', 0, 4], ['d', 'unkeyed', 0, 0], ['e', 'partial', 0.75, 1]]
  );
  assert.deepEqual([before.total, before.max, before.pending], [2.75, 8, 1]);

  const g = (questionId, score, max, comment = '') => ({ questionId, score, max, comment, source: 'teacher', answer: '', at: 1 });
  const after = scoreModule(qs, answers, { b: g('b', 0.5, 1, 'close: a U shape is a parabola'), c: g('c', 3, 4, 'good start') });
  const b = after.questions[1];
  assert.deepEqual([b.status, b.points, b.overridden, b.auto, b.comment], ['partial', 0.5, true, 'wrong', 'close: a U shape is a parabola']);
  assert.deepEqual([after.questions[2].status, after.questions[2].points, after.questions[2].overridden], ['partial', 3, undefined]);
  assert.deepEqual([after.total, after.max, after.pending], [6.25, 8, 0]);

  const fb = scoreModule([{ id: 'f', kind: 'text', text: 't', choices: [], answer: '', points: 2 }], { f: 'x' }, {}, { f: 'partial' });
  assert.deepEqual([fb.total, fb.max, fb.questions[0].source], [1, 2, 'feedback']);
});

test('Independent work: a short answer can be graded after class, as one long-answer question keyed "short"', async () => {
  const { cleanModule, splitModule, publicModule, joinModule } = await import('../src/lib/lesson/modules.ts');
  const base = { id: '00000000-0000-4000-8000-000000000001', type: 'independent', title: 'Practice', plannedSec: 600, pacing: 'flex', config: { instructions: 'Do 1-10', links: [], response: 'short' } };
  const plain = cleanModule(structuredClone(base), 0);
  assert.equal(plain.config.questions, undefined, 'not graded unless the teacher turns it on: exactly as before');
  assert.deepEqual(Q.questionsOf(plain), []);
  const graded = cleanModule({ ...structuredClone(base), config: { ...base.config, questions: [{ id: 'anything', kind: 'text', points: 3, rubric: 'Shows work' }] } }, 0);
  assert.deepEqual(graded.config.questions, [{ id: 'short', kind: 'long', text: 'Written response', choices: [], answer: '', points: 3, rubric: 'Shows work' }]);
  assert.equal(Q.questionsOf(graded)[0].id, 'short', 'answers already saved under "short" line up');
  const tapped = cleanModule({ ...structuredClone(base), config: { ...base.config, response: 'done', questions: [{}] } }, 0);
  assert.equal(tapped.config.questions, undefined, 'only a short answer can be graded');
  assert.ok(!JSON.stringify(publicModule(graded)).includes('Shows work'), 'the rubric stays private');
  const s = splitModule(graded);
  assert.equal(joinModule(s.config, s.private, 'independent').questions[0].rubric, 'Shows work');
  const { scoreModule } = await import('../src/lib/questions/score.ts');
  assert.deepEqual([scoreModule(Q.questionsOf(graded), { short: 'my work' }).pending, scoreModule(Q.questionsOf(graded), { short: 'my work' }).max], [1, 3]);
});

test('unscored: a long answer released unscored is worth nothing, never pending, and a score still wins', async () => {
  const { scoreModule } = await import('../src/lib/questions/score.ts');
  const { waitingIn } = await import('../src/lib/server/questionScores.ts');
  const qs = [
    { id: 'a', kind: 'number', text: '2+2', choices: [], answer: '4' },
    { id: 'c', kind: 'long', text: 'why', choices: [], answer: '', points: 4 }
  ];
  const un = new Set(['c']);
  const s = scoreModule(qs, { a: '4', c: 'because' }, {}, {}, un);
  assert.deepEqual([s.total, s.max, s.pending, s.questions[1].unscored], [1, 1, 0, true]);
  const g = { c: { questionId: 'c', score: 3, max: 4, comment: '', source: 'teacher', answer: '', at: 1 } };
  const t = scoreModule(qs, { a: '4', c: 'because' }, g, {}, un);
  assert.deepEqual([t.total, t.max, t.questions[1].unscored], [4, 5, undefined]);

  const lesson = { modules: [{ id: 'm', type: 'prompt', title: 'T', config: { questions: qs } }] };
  const subs = [{ moduleId: 'm', aliasId: 's1', answers: { c: 'because' } }];
  const before = waitingIn(lesson, subs, [], () => false);
  const after = waitingIn(lesson, subs, [], () => false, (m, q) => m === 'm' && q === 'c');
  assert.deepEqual([before.toGrade, after.toGrade, after.toRelease], [1, 0, 0]);
});
