// scripts/test-days.mjs  — the calendar's date arithmetic (src/components/teach/days.ts)
//   npm run test:days
import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, dayName, minutesBetween, mondayOf, schoolDays, weekday } from '../src/components/teach/days.ts';

test('weeks run Monday to Friday; a weekend belongs to the week just ended', () => {
  assert.equal(mondayOf('2026-11-30'), '2026-11-30'); // a Monday
  assert.equal(mondayOf('2026-12-04'), '2026-11-30'); // Friday
  assert.equal(mondayOf('2026-12-06'), '2026-11-30'); // Sunday
  assert.deepEqual(schoolDays('2026-11-30'), ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
  assert.equal(dayName('2026-12-03'), 'Thu');
  assert.equal(weekday('2026-12-05'), 6);
});

test('crossing months, years and a daylight-saving change', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-07', 2), '2026-03-09');
  assert.equal(addDays('2026-11-02', -7), '2026-10-26');
  assert.equal(minutesBetween('09:05', '09:55'), 50);
});
