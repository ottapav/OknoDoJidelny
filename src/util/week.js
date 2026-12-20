/** ISO týdny počítané v UTC, aby výsledek nezávisel na časové zóně serveru. */

const parse = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const fmt = (date) => date.toISOString().slice(0, 10);

/** @returns {{ key: string, year: number, week: number, from: string, to: string }} */
export function isoWeekOf(iso) {
  const date = parse(iso);
  const dayNum = date.getUTCDay() || 7; // pondělí = 1 … neděle = 7
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - (dayNum - 1));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  // ISO týden patří do roku, v němž leží čtvrtek.
  const thursday = new Date(monday);
  thursday.setUTCDate(monday.getUTCDate() + 3);
  const year = thursday.getUTCFullYear();
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil(((thursday - jan1) / 86_400_000 + 1) / 7);

  return { key: `${year}-W${String(week).padStart(2, '0')}`, year, week, from: fmt(monday), to: fmt(sunday) };
}

/** Seskupí analyzované dny podle ISO týdne (zachová pořadí dnů). */
export function groupByWeek(days) {
  const weeks = new Map();
  for (const day of days) {
    const w = isoWeekOf(day.date);
    if (!weeks.has(w.key)) weeks.set(w.key, { ...w, days: [] });
    weeks.get(w.key).days.push(day);
  }
  return [...weeks.values()];
}
