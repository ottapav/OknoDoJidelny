/** Tenká vrstva nad backend API. UI mluví jen přes tyto funkce. */

async function getJson(url) {
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error ?? `Chyba ${res.status}`);
    err.details = body.details ?? [];
    throw err;
  }
  return body;
}

export const searchCanteens = (q) => getJson(`/api/canteens?q=${encodeURIComponent(q)}`).then((r) => r.canteens);
export const loadMenu = (canteenId) => getJson(`/api/menu/${encodeURIComponent(canteenId)}`);
export const loadDemo = () => getJson('/api/demo');
