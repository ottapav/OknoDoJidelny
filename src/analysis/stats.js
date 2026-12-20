/**
 * Týdenní statistiky. Každý "stat modul" dostane dny jednoho týdne a vrátí
 * kus výsledku pod svým klíčem. Nová statistika = nový záznam v `DEFAULT_STAT_MODULES`.
 *
 * Počítáme dvě množiny jídel: `all` (vše včetně polévek) a `mains` (bez polévek) –
 * u hlavních jídel jsou čísla vypovídající, polévky je jen zkreslují.
 */
import { groupByWeek } from '../util/week.js';
import { ALL_TAGS, MEATLESS_KEY } from './tags.js';
import { ORIGIN } from '../model.js';

const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);

const originCounts = (meals) => {
  const c = { [ORIGIN.OWN]: 0, [ORIGIN.SEMI]: 0, [ORIGIN.UNSURE]: 0 };
  for (const m of meals) c[m.origin.verdict] += 1;
  return c;
};

/** @type {{ id: string, compute: (ctx: {days: any[], meals: any[], mains: any[]}) => unknown }[]} */
export const DEFAULT_STAT_MODULES = [
  {
    id: 'totals',
    compute: ({ days, meals, mains }) => ({ days: days.length, meals: meals.length, mains: mains.length }),
  },
  {
    id: 'origin',
    compute: ({ meals, mains }) => {
      const build = (list) => {
        const counts = originCounts(list);
        return {
          total: list.length,
          counts,
          percent: {
            [ORIGIN.OWN]: pct(counts[ORIGIN.OWN], list.length),
            [ORIGIN.SEMI]: pct(counts[ORIGIN.SEMI], list.length),
            [ORIGIN.UNSURE]: pct(counts[ORIGIN.UNSURE], list.length),
          },
        };
      };
      const explicit = meals.filter((m) => m.origin.basis === 'explicit').length;
      return {
        all: build(meals),
        mains: build(mains),
        // Kolik jídel má od jídelny značku [V]/[P] – cílem je, aby to bylo 100 %.
        explicitMarked: { count: explicit, percent: pct(explicit, meals.length) },
      };
    },
  },
  {
    id: 'tags',
    compute: ({ mains }) => {
      const counts = Object.fromEntries(ALL_TAGS.map((t) => [t.key, 0]));
      for (const m of mains) for (const t of m.tags) counts[t] += 1;
      return {
        counts,
        percent: Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, pct(v, mains.length)])),
      };
    },
  },
  {
    id: 'days',
    compute: ({ days }) => {
      const daysWith = (tag) => days.filter((d) => d.meals.some((m) => !m.isSoup && m.tags.includes(tag))).length;
      const daysWithoutMeat = days.filter((d) => {
        const mains = d.meals.filter((m) => !m.isSoup);
        return mains.length > 0 && mains.some((m) => m.tags.includes(MEATLESS_KEY));
      }).length;
      return {
        withMeatlessOption: daysWithoutMeat,
        withFish: daysWith('ryba'),
        withLegumes: daysWith('lusteniny'),
        withEggs: daysWith('vejce'),
        withSweet: daysWith('sladke'),
      };
    },
  },
];

/**
 * @param {{ days: any[] }} analyzed  výstup `analyzeMenu`
 * @param {{ modules?: typeof DEFAULT_STAT_MODULES }} [opts]
 */
export function computeWeeklyStats(analyzed, { modules = DEFAULT_STAT_MODULES } = {}) {
  return groupByWeek(analyzed.days).map((week) => {
    const meals = week.days.flatMap((d) => d.meals);
    const mains = meals.filter((m) => !m.isSoup);
    const ctx = { days: week.days, meals, mains };
    const stats = Object.fromEntries(modules.map((m) => [m.id, m.compute(ctx)]));
    return { key: week.key, week: week.week, year: week.year, from: week.from, to: week.to, stats };
  });
}
