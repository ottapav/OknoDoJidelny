import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { parseStravaXml } from '../src/parsers/stravaXml.js';

const XML = `<j><den datum="2026-12-21"><jidlo druh="Oběd 1" nazev="Smažený sýr, hranolky (1a,3,7)"/><jidlo druh="Polévka" nazev="Polévka zeleninová"/></den></j>`;

let server, base, loads;

before(async () => {
  loads = 0;
  server = createApp({
    loadMenu: async (id) => {
      loads += 1;
      if (id === '404') throw Object.assign(new Error('Jídelník nenalezen'), { details: ['Strava 5: HTTP 404'] });
      return { menu: parseStravaXml(XML, { canteenId: id }), endpointVersion: 5 };
    },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

const get = async (path) => {
  const res = await fetch(base + path);
  return { status: res.status, type: res.headers.get('content-type'), text: await res.text() };
};

test('statický frontend se servíruje', async () => {
  const index = await get('/');
  assert.equal(index.status, 200);
  assert.match(index.text, /Okno do jídelny/);
  assert.equal((await get('/js/main.js')).status, 200);
  assert.match((await get('/styles.css')).type, /text\/css/);
});

test('path traversal je zablokovaný', async () => {
  for (const p of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/server.js']) {
    const res = await fetch(base + p);
    assert.ok([403, 404].includes(res.status), `${p} -> ${res.status}`);
    assert.ok(!(await res.text()).includes('"name": "okno-do-jidelny"'));
  }
});

test('/api/canteens hledá podle názvu i čísla a nabídne ručně zadané číslo', async () => {
  const byName = JSON.parse((await get('/api/canteens?q=dobre')).text);
  assert.ok(byName.canteens.some((c) => c.id === '872'));
  const manual = JSON.parse((await get('/api/canteens?q=99999')).text);
  assert.equal(manual.canteens[0].id, '99999');
});

test('/api/menu/:id vrací analýzu a statistiky', async () => {
  const { status, text } = await get('/api/menu/123');
  assert.equal(status, 200);
  const body = JSON.parse(text);
  const [main, soup] = body.days[0].meals;
  assert.equal(main.displayName, 'Smažený sýr, hranolky');
  assert.equal(main.origin.verdict, 'polotovar');
  assert.equal(soup.isSoup, true);
  assert.equal(body.weeks[0].stats.totals.mains, 1);
  assert.ok(body.tags.some((t) => t.key === 'bezmase'));
});

test('odpověď se cachuje', async () => {
  const before = loads;
  await get('/api/menu/555');
  await get('/api/menu/555');
  assert.equal(loads - before, 1);
});

test('neplatné ID → 400, chyba zdroje → 502 s detaily', async () => {
  assert.equal((await get('/api/menu/abc')).status, 400);
  const bad = await get('/api/menu/404');
  assert.equal(bad.status, 502);
  assert.deepEqual(JSON.parse(bad.text).details, ['Strava 5: HTTP 404']);
});

test('/api/demo funguje bez sítě', async () => {
  const body = JSON.parse((await get('/api/demo')).text);
  assert.equal(body.demo, true);
  assert.equal(body.weeks.length, 2);
});

test('jiné metody než GET jsou odmítnuty', async () => {
  const res = await fetch(base + '/api/demo', { method: 'POST' });
  assert.equal(res.status, 405);
});
