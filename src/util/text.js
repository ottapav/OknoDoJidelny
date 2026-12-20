/** Drobné textové pomůcky sdílené analyzátory a parsery. */

/** Zahodí diakritiku a převede na malá písmena: "Řízek" -> "rizek". */
export function fold(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Značky vlastní výroby / polotovaru, které jídelna může připsat: [V] a [P]. */
export const MARKER_RE = /\[\s*([VP])\s*\]/gi;

/** Najde explicitní značku. Vrací 'V', 'P', 'conflict' nebo null. */
export function findMarker(text) {
  const found = new Set();
  for (const m of String(text ?? '').matchAll(MARKER_RE)) found.add(m[1].toUpperCase());
  if (found.size === 0) return null;
  if (found.size > 1) return 'conflict';
  return [...found][0];
}

/**
 * Očistí název jídla pro zobrazení: odstraní [V]/[P] a závorku s kódy alergenů,
 * např. "Kuře na paprice (1a,3,7) [V]" -> "Kuře na paprice".
 */
export function cleanName(raw) {
  return String(raw ?? '')
    .replace(MARKER_RE, ' ')
    .replace(/\(\s*\d{1,2}[a-z]?(?:\s*[,;]\s*\d{1,2}[a-z]?)*\s*\)/gi, ' ')
    .replace(/\s+,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Vytáhne kódy alergenů z textu "1a,3,7" nebo "(1, 3, 7)". */
export function parseAllergens(value) {
  if (value == null) return [];
  const out = [];
  for (const m of String(value).matchAll(/\d{1,2}/g)) {
    if (!out.includes(m[0])) out.push(m[0]);
  }
  return out;
}

/** Zkusí z řetězce udělat ISO datum. Podporuje 2026-12-21, 21.12.2026, 21. 12. 2026, 21-12-2026. */
export function toIsoDate(value) {
  const s = String(value ?? '').trim();
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(\d{1,2})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
