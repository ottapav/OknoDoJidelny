/**
 * Normalizovaný datový model. Všechny moduly (zdroje, parsery, analyzátory, UI)
 * se baví jen přes tyto tvary – díky tomu jde kterýkoli díl vyměnit.
 *
 * @typedef {Object} Meal
 * @property {string} id            Stabilní ID v rámci jídelníčku (např. "2026-12-21#2")
 * @property {string} type          Druh chodu tak, jak ho uvádí zdroj ("Polévka", "Oběd 1", ...)
 * @property {string} name          Původní text názvu jídla (včetně případných značek [V]/[P])
 * @property {string[]} allergens   Kódy alergenů ("1", "3", "7", ...)
 * @property {number|null} price    Cena, pokud je ve zdroji
 *
 * @typedef {Object} Day
 * @property {string} date          ISO datum YYYY-MM-DD
 * @property {Meal[]} meals
 *
 * @typedef {Object} Menu
 * @property {string} canteenId
 * @property {string|null} canteenName
 * @property {string} source        Identifikátor zdroje ("strava.cz", "demo", ...)
 * @property {Day[]} days
 *
 * --- Výstup analyzátorů ---
 *
 * @typedef {Object} OriginResult
 * @property {'vlastni'|'polotovar'|'nejiste'} verdict
 * @property {number} confidence    0..1
 * @property {'explicit'|'heuristic'|'none'} basis
 * @property {string[]} reasons     Lidsky čitelná odůvodnění
 *
 * @typedef {Object} AnalyzedMeal
 * @property {Meal} meal
 * @property {string} displayName   Název očištěný o značky a alergeny
 * @property {boolean} isSoup
 * @property {OriginResult} origin
 * @property {string[]} tags        Klíče kategorií (viz analysis/tags.js)
 */

export const ORIGIN = Object.freeze({
  OWN: 'vlastni',
  SEMI: 'polotovar',
  UNSURE: 'nejiste',
});

/** @returns {Menu} */
export function emptyMenu(canteenId, source = 'unknown') {
  return { canteenId: String(canteenId), canteenName: null, source, days: [] };
}
