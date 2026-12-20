/**
 * Zdroj dat: strava.cz.
 *
 * Veřejný XML jídelníček je dostupný podle čísla jídelny ("zařízení"). Podle
 * komunitní knihovny pyjidelnicek existují dvě verze systému:
 *   - Strava 5: https://www.strava.cz/strava5/Jidelnicky/XML?zarizeni=<id>
 *   - Strava 4: https://www.strava.cz/foxisapi/foxisapi.dll/istravne.istravne.process?xmljidelnickyA&zarizeni=<id>
 * Jídelna používá jednu z nich, proto zkoušíme obě a bereme první, která vrátí XML.
 *
 * Jídelna musí mít veřejný jídelníček zapnutý – jinak XML nevrátí.
 */
import { parseStravaXml } from '../parsers/stravaXml.js';

export const STRAVA_ENDPOINTS = [
  { version: 5, url: (id) => `https://www.strava.cz/strava5/Jidelnicky/XML?zarizeni=${encodeURIComponent(id)}` },
  {
    version: 4,
    url: (id) =>
      `https://www.strava.cz/foxisapi/foxisapi.dll/istravne.istravne.process?xmljidelnickyA&zarizeni=${encodeURIComponent(id)}`,
  },
];

const FETCH_TIMEOUT_MS = 12_000;

/** Číslo jídelny je jen číslice (ponecháme případné úvodní nuly, např. "0893"). */
export function validCanteenId(id) {
  return /^\d{1,8}$/.test(String(id ?? '').trim());
}

/** Dekóduje tělo odpovědi podle hlavičky Content-Type nebo XML deklarace (UTF-8 / windows-1250). */
export function decodeBody(buffer, contentType = '') {
  const head = Buffer.from(buffer.subarray(0, 200)).toString('latin1');
  const fromHeader = /charset=([\w-]+)/i.exec(contentType)?.[1];
  const fromDecl = /<\?xml[^>]*encoding=["']([\w-]+)["']/i.exec(head)?.[1];
  const charset = (fromHeader || fromDecl || 'utf-8').toLowerCase();
  try {
    return new TextDecoder(charset).decode(buffer);
  } catch {
    return new TextDecoder('utf-8').decode(buffer);
  }
}

async function fetchXml(url, fetchImpl) {
  const res = await fetchImpl(url, {
    headers: { accept: 'application/xml,text/xml,*/*', 'user-agent': 'OknoDoJidelny/0.1 (+https://github.com/ottapav/OknoDoJidelny)' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = decodeBody(new Uint8Array(await res.arrayBuffer()), res.headers.get('content-type') ?? '');
  if (!/^\s*(<\?xml|<)/.test(text)) throw new Error('odpověď není XML');
  return text;
}

/**
 * Stáhne a naparsuje jídelníček jídelny.
 * @param {string|number} canteenId
 * @param {{fetch?: typeof fetch}} [deps] – pro testy lze podstrčit vlastní fetch
 * @returns {Promise<{menu: import('../model.js').Menu, rawXml: string, endpointVersion: number}>}
 */
export async function loadStravaMenu(canteenId, { fetch: fetchImpl = fetch } = {}) {
  const id = String(canteenId).trim();
  if (!validCanteenId(id)) throw new Error('Neplatné číslo jídelny (očekávám jen číslice).');

  const errors = [];
  for (const endpoint of STRAVA_ENDPOINTS) {
    try {
      const rawXml = await fetchXml(endpoint.url(id), fetchImpl);
      const menu = parseStravaXml(rawXml, { canteenId: id, source: 'strava.cz' });
      if (menu.days.length > 0) return { menu, rawXml, endpointVersion: endpoint.version };
      errors.push(`Strava ${endpoint.version}: XML bez jídelníčku`);
    } catch (err) {
      errors.push(`Strava ${endpoint.version}: ${err.message}`);
    }
  }
  const error = new Error(
    `Jídelníček jídelny ${id} se nepodařilo načíst. Jídelna možná nemá veřejný jídelníček zapnutý, nebo číslo neexistuje.`,
  );
  error.details = errors;
  throw error;
}
