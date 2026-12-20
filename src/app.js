/**
 * HTTP vrstva: čisté Node `http`, žádný framework. Vše podstatné se vkládá přes
 * `createApp(deps)`, takže jde v testech podstrčit falešný zdroj dat.
 *
 * API:
 *   GET /api/canteens?q=...        hledání jídelny (název nebo číslo)
 *   GET /api/menu/:canteenId       načtení + vyhodnocení jídelníčku
 *   GET /api/demo                  totéž nad ukázkovými daty (bez sítě)
 *   GET /api/health
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeMenu } from './analysis/index.js';
import { computeWeeklyStats } from './analysis/stats.js';
import { ALL_TAGS } from './analysis/tags.js';
import { fileDirectory } from './sources/canteens.js';
import { loadStravaMenu, validCanteenId } from './sources/strava.js';
import { parseStravaXml } from './parsers/stravaXml.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC_DIR = join(ROOT, 'public');
const DEMO_FILE = join(ROOT, 'data', 'demo-menu.xml');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

/** Jednoduchá TTL cache, ať zbytečně nezatěžujeme strava.cz. */
function ttlCache(ttlMs, now = () => Date.now()) {
  const map = new Map();
  return {
    async get(key, producer) {
      const hit = map.get(key);
      if (hit && now() - hit.at < ttlMs) return hit.value;
      const value = await producer();
      map.set(key, { at: now(), value });
      return value;
    },
  };
}

/** Vyhodnocení = analýza jídel + týdenní statistiky. */
export function evaluateMenu(menu, extra = {}) {
  const analyzed = analyzeMenu(menu);
  return { ...analyzed, weeks: computeWeeklyStats(analyzed), tags: ALL_TAGS, ...extra };
}

/**
 * @param {{ directory?: import('./sources/canteens.js').CanteenDirectory,
 *           loadMenu?: typeof loadStravaMenu, cacheTtlMs?: number }} [deps]
 */
export function createApp({ directory = fileDirectory(), loadMenu = loadStravaMenu, cacheTtlMs = 10 * 60_000 } = {}) {
  const cache = ttlCache(cacheTtlMs);

  const sendJson = (res, status, body) => {
    res.writeHead(status, { 'content-type': MIME['.json'], 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  const serveStatic = async (res, pathname) => {
    const rel = normalize(decodeURIComponent(pathname === '/' ? '/index.html' : pathname)).replace(/^([/\\])+/, '');
    const file = join(PUBLIC_DIR, rel);
    if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + sep)) return sendJson(res, 403, { error: 'Zakázáno' });
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      sendJson(res, 404, { error: 'Nenalezeno' });
    }
  };

  const handler = async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Povoleno jen GET' });

      if (url.pathname === '/api/health') return sendJson(res, 200, { ok: true });

      if (url.pathname === '/api/canteens') {
        return sendJson(res, 200, { canteens: await directory.search(url.searchParams.get('q') ?? '') });
      }

      if (url.pathname === '/api/demo') {
        const xml = await readFile(DEMO_FILE, 'utf8');
        const menu = parseStravaXml(xml, { canteenId: 'demo', source: 'demo' });
        menu.canteenName = menu.canteenName ?? 'Demo jídelna';
        return sendJson(res, 200, evaluateMenu(menu, { demo: true }));
      }

      const m = url.pathname.match(/^\/api\/menu\/([^/]+)$/);
      if (m) {
        const id = decodeURIComponent(m[1]).trim();
        if (!validCanteenId(id)) return sendJson(res, 400, { error: 'Neplatné číslo jídelny.' });
        const result = await cache.get(id, () => loadMenu(id));
        return sendJson(res, 200, evaluateMenu(result.menu, { endpointVersion: result.endpointVersion }));
      }

      if (url.pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'Neznámý endpoint' });
      return serveStatic(res, url.pathname);
    } catch (err) {
      console.error(`[${req.method} ${url.pathname}]`, err.message, err.details ?? '');
      return sendJson(res, 502, { error: err.message, details: err.details ?? [] });
    }
  };

  return createServer(handler);
}
