/**
 * Pipeline analýzy jídelníčku.
 *
 * Analyzátor je funkce `(ctx) => částečný výsledek`, který se slije do
 * `AnalyzedMeal`. Nový analyzátor (např. odhad kalorií, sezónnost, vegetariánské
 * varianty...) = přidat funkci do pole `DEFAULT_ANALYZERS` nebo ji předat
 * do `analyzeMenu(menu, { analyzers })`.
 */
import { cleanName } from '../util/text.js';
import { estimateOrigin } from './origin.js';
import { estimateTags } from './tags.js';

/**
 * @typedef {Object} AnalyzerContext
 * @property {import('../model.js').Meal} meal
 * @property {import('../model.js').Day} day
 * @property {boolean} isSoup
 * @property {string} displayName
 *
 * @typedef {{ id: string, run: (ctx: AnalyzerContext) => Record<string, unknown> }} Analyzer
 */

const SOUP_RE = /polevk/i;
const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const isSoupMeal = (meal) => SOUP_RE.test(fold(meal.type ?? '')) || /^\s*polevk/.test(fold(meal.name ?? ''));

/** @type {Analyzer[]} */
export const DEFAULT_ANALYZERS = [
  { id: 'origin', run: ({ meal, isSoup }) => ({ origin: estimateOrigin(meal, { isSoup }) }) },
  { id: 'tags', run: ({ meal }) => ({ tags: estimateTags(meal) }) },
];

/**
 * @param {import('../model.js').Menu} menu
 * @param {{analyzers?: Analyzer[]}} [opts]
 * @returns {{ canteenId: string, canteenName: string|null, source: string, days: { date: string, meals: import('../model.js').AnalyzedMeal[] }[] }}
 */
export function analyzeMenu(menu, { analyzers = DEFAULT_ANALYZERS } = {}) {
  return {
    canteenId: menu.canteenId,
    canteenName: menu.canteenName,
    source: menu.source,
    days: menu.days.map((day) => ({
      date: day.date,
      meals: day.meals.map((meal) => {
        const base = { meal, displayName: cleanName(meal.name), isSoup: isSoupMeal(meal) };
        const ctx = { meal, day, isSoup: base.isSoup, displayName: base.displayName };
        return analyzers.reduce((acc, a) => ({ ...acc, ...a.run(ctx) }), base);
      }),
    })),
  };
}
