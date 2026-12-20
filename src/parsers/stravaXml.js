/**
 * Parser XML jídelníčku ze strava.cz -> normalizovaný Menu (viz src/model.js).
 *
 * POZOR: přesné schéma XML strava.cz jsem při vývoji nemohl ověřit proti živé
 * službě (síť sandboxu strava.cz blokovala). Parser proto není napsaný na
 * pevné názvy elementů, ale tolerantně – hledá "den" (cokoli s datem) a "jídlo"
 * (cokoli s textem názvu) podle několika běžných českých/anglických názvů
 * elementů a atributů. Jakmile bude k dispozici reálný vzorek, stačí doplnit
 * seznamy názvů níže nebo přidat vlastní strategii do `STRATEGIES`.
 */
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { emptyMenu } from '../model.js';
import { fold, parseAllergens, toIsoDate } from '../util/text.js';

// Názvy polí (po `fold`: bez diakritiky, malá písmena, bez prefixu atributu).
const DATE_KEYS = ['datum', 'date', 'den', 'dne', 'datumjidla'];
const NAME_KEYS = ['nazev', 'name', 'popis', 'jidlo', 'nazevjidla', 'text', 'pokrm', 'menu'];
const TYPE_KEYS = ['druh', 'typ', 'type', 'kategorie', 'skupina', 'chod', 'druhjidla', 'cislo'];
const ALLERGEN_KEYS = ['alergeny', 'alergen', 'alergenycisla', 'allergens'];
const PRICE_KEYS = ['cena', 'price'];
const ID_KEYS = ['id', 'idjidla', 'kod'];
const CANTEEN_NAME_KEYS = ['nazevzarizeni', 'nazevjidelny', 'zarizeninazev', 'jidelna', 'zarizeni'];

const ATTR = '@_';
const TEXT = '#text';

const META_KEYS = new Set([...DATE_KEYS, ...TYPE_KEYS, ...ALLERGEN_KEYS, ...PRICE_KEYS, ...ID_KEYS]);

const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: ATTR,
  textNodeName: TEXT,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
});

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const asArray = (v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]);
const plainKey = (k) => fold(k.startsWith(ATTR) ? k.slice(ATTR.length) : k).replace(/[^a-z0-9]/g, '');

/** Hodnota pole jako text (podporuje atribut, element s textem i element s #text). */
function scalar(v) {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v).trim();
  if (Array.isArray(v)) return scalar(v[0]);
  if (isObj(v) && typeof v[TEXT] === 'string') return v[TEXT].trim();
  return '';
}

/** Najde první pole z `names` na uzlu; vrací {key, value} nebo null. */
function pick(node, names) {
  for (const key of Object.keys(node)) {
    if (names.includes(plainKey(key))) {
      const value = scalar(node[key]);
      if (value) return { key, value };
    }
  }
  return null;
}

const prettyType = (key) => {
  const k = key.startsWith(ATTR) ? key.slice(ATTR.length) : key;
  return k.charAt(0).toUpperCase() + k.slice(1);
};

/**
 * Strategie č. 1: obecný průchod stromem. Drží si kontext (datum, druh chodu)
 * a emituje jídlo všude, kde najde uzel s názvem a ví, na jaký den patří.
 */
function genericWalk(root) {
  /** @type {Map<string, any[]>} */
  const byDate = new Map();
  let canteenName = null;

  const emit = (date, raw) => {
    if (!date || !raw.name) return;
    if (!byDate.has(date)) byDate.set(date, []);
    byDate.get(date).push(raw);
  };

  const mealFromNode = (node, ctx) => {
    const name = pick(node, NAME_KEYS) ?? (typeof node[TEXT] === 'string' && node[TEXT].trim() ? { key: TEXT, value: node[TEXT].trim() } : null);
    if (!name) return null;
    const type = pick(node, TYPE_KEYS)?.value ?? ctx.type ?? '';
    const priceRaw = pick(node, PRICE_KEYS)?.value;
    const price = priceRaw ? Number(priceRaw.replace(',', '.').replace(/[^\d.]/g, '')) : NaN;
    return {
      type,
      name: name.value,
      allergens: parseAllergens(pick(node, ALLERGEN_KEYS)?.value),
      price: Number.isFinite(price) ? price : null,
      sourceId: pick(node, ID_KEYS)?.value ?? null,
    };
  };

  /** Uzel je "jídlo", pokud má název a žádné vnořené uzly s dalšími názvy. */
  const hasNestedMeals = (node) =>
    Object.entries(node).some(([k, v]) => !k.startsWith(ATTR) && k !== TEXT && asArray(v).some((c) => isObj(c) && (pick(c, NAME_KEYS) || hasNestedMeals(c))));

  const visit = (node, ctx, keyName) => {
    if (typeof node === 'string') {
      // list typu <polevka>Text</polevka> uvnitř dne
      const trimmed = node.trim();
      if (trimmed && ctx.date && keyName && !META_KEYS.has(plainKey(keyName)) && !keyName.startsWith(ATTR)) {
        emit(ctx.date, { type: prettyType(keyName), name: trimmed, allergens: [], price: null, sourceId: null });
      }
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((n) => visit(n, ctx, keyName));
      return;
    }
    if (!isObj(node)) return;

    const dateField = pick(node, DATE_KEYS);
    const date = dateField ? toIsoDate(dateField.value) : null;
    const next = { ...ctx, date: date ?? ctx.date };

    if (!canteenName) {
      const cn = pick(node, CANTEEN_NAME_KEYS);
      if (cn && !toIsoDate(cn.value) && cn.value.length > 2 && !/^\d+$/.test(cn.value)) canteenName = cn.value;
    }

    // druh chodu může být dán i názvem elementu, např. <obed> / <polevka>
    const tagType = keyName && !META_KEYS.has(plainKey(keyName)) ? prettyType(keyName) : null;
    const typeField = pick(node, TYPE_KEYS);
    if (typeField && hasNestedMeals(node)) next.type = typeField.value;

    if (next.date && !hasNestedMeals(node)) {
      const meal = mealFromNode(node, { ...next, type: next.type ?? tagType });
      if (meal) {
        emit(next.date, meal);
        return;
      }
    }

    for (const [k, v] of Object.entries(node)) {
      if (k.startsWith(ATTR) || k === TEXT) continue;
      visit(v, { ...next, type: next.type ?? null }, k);
    }
  };

  visit(root, { date: null, type: null }, null);
  return { byDate, canteenName };
}

const STRATEGIES = [genericWalk];

/**
 * @param {string} xmlText
 * @param {{canteenId: string|number, source?: string}} opts
 * @returns {import('../model.js').Menu}
 */
export function parseStravaXml(xmlText, { canteenId, source = 'strava.cz' }) {
  // Parser je k rozbitému XML shovívavý a mlčky vrátí prázdný strom – proto nejdřív validace.
  const validity = XMLValidator.validate(xmlText);
  if (validity !== true) throw new Error(`XML se nepodařilo zpracovat: ${validity.err.msg}`);

  let tree;
  try {
    tree = xml.parse(xmlText);
  } catch (err) {
    throw new Error(`XML se nepodařilo zpracovat: ${err.message}`);
  }

  const menu = emptyMenu(canteenId, source);
  for (const strategy of STRATEGIES) {
    const { byDate, canteenName } = strategy(tree);
    if (byDate.size === 0) continue;
    menu.canteenName = canteenName;
    menu.days = [...byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, raws]) => ({
        date,
        meals: raws.map((r, i) => ({
          id: `${date}#${i}`,
          type: r.type,
          name: r.name,
          allergens: r.allergens,
          price: r.price,
        })),
      }));
    return menu;
  }
  return menu; // prázdný jídelníček – volající se rozhodne, co s tím
}
