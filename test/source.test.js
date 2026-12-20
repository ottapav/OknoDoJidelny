import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeBody, loadStravaMenu, validCanteenId } from '../src/sources/strava.js';

const XML = `<?xml version="1.0" encoding="utf-8"?><jidelnicek><den datum="2026-12-21"><jidlo druh="Oběd 1" nazev="Guláš"/></den></jidelnicek>`;

const respond = (body, { status = 200, type = 'application/xml' } = {}) =>
  new Response(body, { status, headers: { 'content-type': type } });

test('validCanteenId přijme jen číslice (včetně úvodních nul)', () => {
  assert.ok(validCanteenId('893'));
  assert.ok(validCanteenId('0893'));
  assert.ok(!validCanteenId(''));
  assert.ok(!validCanteenId('12a'));
  assert.ok(!validCanteenId('../etc'));
  assert.ok(!validCanteenId('1 2'));
});

test('zkusí Strava 5 a když selže, spadne na Strava 4', async () => {
  const urls = [];
  const fetchStub = async (url) => {
    urls.push(url);
    return url.includes('strava5') ? respond('nenalezeno', { status: 404 }) : respond(XML);
  };
  const { menu, endpointVersion } = await loadStravaMenu('893', { fetch: fetchStub });
  assert.equal(endpointVersion, 4);
  assert.equal(urls.length, 2);
  assert.ok(urls[0].includes('/strava5/Jidelnicky/XML?zarizeni=893'));
  assert.equal(menu.days[0].meals[0].name, 'Guláš');
});

test('použije Strava 5, pokud odpoví', async () => {
  let calls = 0;
  const { endpointVersion } = await loadStravaMenu('893', { fetch: async () => (calls++, respond(XML)) });
  assert.equal(endpointVersion, 5);
  assert.equal(calls, 1);
});

test('když nic nefunguje, chyba obsahuje podrobnosti za obě verze', async () => {
  await assert.rejects(
    loadStravaMenu('893', { fetch: async () => respond('<html>Přihlášení</html>', { type: 'text/html' }) }),
    (err) => {
      assert.match(err.message, /nepodařilo načíst/);
      assert.equal(err.details.length, 2);
      return true;
    },
  );
});

test('neplatné číslo jídelny se vůbec nestahuje', async () => {
  let called = false;
  await assert.rejects(loadStravaMenu('../x', { fetch: async () => ((called = true), respond(XML)) }), /Neplatné číslo/);
  assert.equal(called, false);
});

test('dekódování windows-1250 podle hlavičky i XML deklarace', () => {
  // "Řízek" ve windows-1250: Ř=0xD8, í=0xED, z=0x7A, e=0x65, k=0x6B
  const bytes = new Uint8Array([0xd8, 0xed, 0x7a, 0x65, 0x6b]);
  assert.equal(decodeBody(bytes, 'text/xml; charset=windows-1250'), 'Řízek');

  const decl = Buffer.concat([Buffer.from('<?xml version="1.0" encoding="windows-1250"?><a>'), Buffer.from(bytes), Buffer.from('</a>')]);
  assert.match(decodeBody(decl, 'text/xml'), /Řízek/);
});
