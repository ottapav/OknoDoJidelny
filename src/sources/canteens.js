/**
 * Adresář jídelen pro výběr v UI.
 *
 * Strava.cz (pokud je mi známo) nemá veřejný endpoint na vyhledání jídelny podle
 * názvu, proto je adresář pluggable: `CanteenDirectory` je jen objekt s metodou
 * `search(query)`. Výchozí implementace čte `data/canteens.json` (ručně
 * udržovaný seznam) a umí i "číslo jídelny napřímo". Později lze přidat
 * implementaci, která adresář načítá odjinud, a zaregistrovat ji v `server.js`.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { fold } from '../util/text.js';
import { validCanteenId } from './strava.js';

const DEFAULT_FILE = fileURLToPath(new URL('../../data/canteens.json', import.meta.url));

/**
 * @typedef {Object} Canteen
 * @property {string} id
 * @property {string} name
 * @property {string} [city]
 * @property {string} [note]
 *
 * @typedef {Object} CanteenDirectory
 * @property {(query: string) => Promise<Canteen[]>} search
 */

/** @returns {CanteenDirectory} */
export function fileDirectory(file = DEFAULT_FILE) {
  let cache = null;
  const load = async () => (cache ??= JSON.parse(await readFile(file, 'utf8')).canteens);

  return {
    async search(query) {
      const q = fold(query).trim();
      const all = await load();
      const results = !q
        ? all
        : all.filter((c) => fold(`${c.id} ${c.name} ${c.city ?? ''}`).includes(q));

      // Číslo jídelny, které není v seznamu, nabídneme jako přímou volbu.
      if (validCanteenId(query) && !all.some((c) => c.id === String(query).trim())) {
        results.unshift({ id: String(query).trim(), name: `Jídelna č. ${String(query).trim()}`, note: 'zadáno ručně' });
      }
      return results;
    },
  };
}

/** Složí adresář z více zdrojů; výsledky sloučí podle `id`. */
export function combineDirectories(...directories) {
  return {
    async search(query) {
      const seen = new Map();
      for (const dir of directories) {
        for (const c of await dir.search(query)) if (!seen.has(c.id)) seen.set(c.id, c);
      }
      return [...seen.values()];
    },
  };
}
