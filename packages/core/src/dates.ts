/** Dates au format AAAA-MM-JJ, sans heure, pour éviter les décalages de fuseau. */
export type ISODate = string;

const RE = /^\d{4}-\d{2}-\d{2}$/;

export function isISODate(s: string): s is ISODate {
  if (!RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function addDays(date: ISODate, days: number): ISODate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Les `n` derniers jours se terminant à `end` inclus, du plus ancien au plus récent. */
export function lastNDays(end: ISODate, n: number): ISODate[] {
  return Array.from({ length: n }, (_, i) => addDays(end, i - n + 1));
}

/** Date du jour dans un fuseau donné (ex. America/Toronto). */
export function todayIn(timeZone: string, now: Date = new Date()): ISODate {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
