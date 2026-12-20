/**
 * Odhad kategorií (tagů) jídla podle názvu. Záměrně jen málo kategorií.
 * Nová kategorie = nový záznam v `CATEGORIES` (a případně barva ve `public/styles.css`).
 *
 * Kategorie `bezmase` je odvozená: jídlo, u kterého nebylo nalezeno maso ani ryba.
 * Je to odhad z názvu – "zeleninová polévka" může být ve skutečnosti vařená na masovém vývaru.
 */
import { fold } from '../util/text.js';

/**
 * @typedef {Object} Category
 * @property {string} key
 * @property {string} label       Český popisek pro UI
 * @property {RegExp} match       Vzor nad textem bez diakritiky, malými písmeny
 * @property {RegExp} [exclude]   Pokud sedí, kategorii nepřiřadíme
 */

/** @type {Category[]} */
export const CATEGORIES = [
  {
    key: 'maso',
    label: 'Maso',
    match:
      /kurec|kure\b|kuraci|vepr|hovez|hoved|\bkrut(i|a|e\b|ich)|kachn|husa|husi\b|maso|masov|gulas|svickov|rizek|karbanat|sunk|klobas|parek|parky|spekacek|uzen|slanin|salam|\bmlet|sekan|jatr|spek|bucek|rolad|plec\b|kyta|ragu|drubez|telec|jehn|kralic|cordon|kordon|nugetk|nugget|bolonsk/,
    exclude: /bezmas/,
  },
  {
    key: 'ryba',
    label: 'Ryby',
    match: /\bryb|losos|tresk|pstruh|\bsled|\bkapr|tunak|makrel|hoki|pangas|morsk|sardink|zubac/,
  },
  {
    key: 'lusteniny',
    label: 'Luštěniny',
    match: /cocka|cocko|cockov|hrach|hrachov|fazol|cizrn|sojov|soja|tofu|hummus|lusteninov|cervena cocka/,
    exclude: /fazolove lusk|lusky/,
  },
  {
    key: 'vejce',
    label: 'Vejce',
    match: /vejce|vajec|vajic|omelet|volske|michan\w* vejce|sazen\w* vejce/,
    exclude: /vajecn\w* (nudl|testovin|tarhon)/,
  },
  {
    key: 'sladke',
    label: 'Sladké',
    match:
      /palacink|livan|buchtick|buchta|kolac|babovk|nakyp|pudink|puding|zavin|makov|ovocn\w* knedl|knedl\w* (s ovoc|jahod|boruvk|svestk)|tvarohov\w* knedl|jahodov|boruvkov|mlecn\w* ryze|ryzov\w* nakyp|krupicov\w* kase|ovesn\w* kase|musli|dezert|marmelad|lekvar|griesov|zmrzlin/,
  },
];

/** Klíč odvozené kategorie "bezmasé". */
export const MEATLESS_KEY = 'bezmase';
export const MEATLESS_LABEL = 'Bezmasé';

/** Všechny klíče kategorií včetně odvozené – hodí se pro UI a statistiky. */
export const ALL_TAGS = [...CATEGORIES.map(({ key, label }) => ({ key, label })), { key: MEATLESS_KEY, label: MEATLESS_LABEL }];

/**
 * @param {{name: string}} meal
 * @returns {string[]} klíče kategorií
 */
export function estimateTags(meal) {
  const text = fold(meal.name);
  const tags = CATEGORIES.filter((c) => c.match.test(text) && !(c.exclude && c.exclude.test(text))).map((c) => c.key);
  if (!tags.includes('maso') && !tags.includes('ryba')) tags.push(MEATLESS_KEY);
  return tags;
}
