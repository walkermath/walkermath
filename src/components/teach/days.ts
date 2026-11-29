// src/components/teach/days.ts
// School-day arithmetic on 'YYYY-MM-DD' strings (calendar dates, no time-zone shifting).

const toUtc = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (iso: string, n: number) => fromUtc(toUtc(iso) + n * 86400_000);
/** 0 = Sunday ... 6 = Saturday. */
export const weekday = (iso: string) => new Date(toUtc(iso)).getUTCDay();
/** The Monday of the week holding `iso` (Saturday and Sunday belong to the week that just ended). */
export const mondayOf = (iso: string) => addDays(iso, -((weekday(iso) + 6) % 7));
/** Monday to Friday of the week starting on `monday`. */
export const schoolDays = (monday: string) => [0, 1, 2, 3, 4].map((i) => addDays(monday, i));
export const dayName = (iso: string) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekday(iso)];
export const shortDate = (iso: string) =>
  new Date(toUtc(iso)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
/** Minutes between two 'HH:MM' times. */
export const minutesBetween = (a: string, b: string) => {
  const [ah, am] = a.split(':').map(Number);
  const [bh, bm] = b.split(':').map(Number);
  return bh * 60 + bm - (ah * 60 + am);
};
