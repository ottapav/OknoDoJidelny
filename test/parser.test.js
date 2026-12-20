import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseStravaXml } from '../src/parsers/stravaXml.js';

const demoXml = await readFile(new URL('../data/demo-menu.xml', import.meta.url), 'utf8');

test('demo XML: 10 dní, 3 jídla denně, seřazeno podle data', () => {
  const menu = parseStravaXml(demoXml, { canteenId: 'demo' });
  assert.equal(menu.days.length, 10);
  assert.ok(menu.days.every((d) => d.meals.length === 3));
  const dates = menu.days.map((d) => d.date);
  assert.deepEqual(dates, [...dates].sort());
  const first = menu.days[0].meals[1];
  assert.equal(first.type, 'Oběd 1');
  assert.deepEqual(first.allergens, ['1', '3', '7']);
});

// Schéma strava.cz nebylo ověřeno proti živé službě → parser musí snést víc variant.
test('varianta: název a datum jako vnořené elementy', () => {
  const xml = `<jidelnicek>
    <den><datum>21.12.2026</datum>
      <jidlo><druh>Polévka</druh><nazev>Polévka dršťková</nazev><alergeny>1a, 9</alergeny><cena>12,50</cena></jidlo>
    </den>
  </jidelnicek>`;
  const [day] = parseStravaXml(xml, { canteenId: '1' }).days;
  assert.equal(day.date, '2026-12-21');
  assert.equal(day.meals[0].name, 'Polévka dršťková');
  assert.deepEqual(day.meals[0].allergens, ['1', '9']);
  assert.equal(day.meals[0].price, 12.5);
});

test('varianta: druh chodu jako název elementu s textem', () => {
  const xml = `<menu><den datum="2026-12-22"><polevka>Polévka cibulová (1a)</polevka><obed1>Guláš</obed1></den></menu>`;
  const [day] = parseStravaXml(xml, { canteenId: '1' }).days;
  assert.deepEqual(
    day.meals.map((m) => [m.type, m.name]),
    [['Polevka', 'Polévka cibulová (1a)'], ['Obed1', 'Guláš']],
  );
});

test('varianta: plochý seznam, datum u každého jídla', () => {
  const xml = `<j><jidlo datum="2026-12-22" nazev="A"/><jidlo datum="2026-12-21" nazev="B"/><jidlo datum="2026-12-22" nazev="C"/></j>`;
  const { days } = parseStravaXml(xml, { canteenId: '1' });
  assert.deepEqual(
    days.map((d) => [d.date, d.meals.map((m) => m.name)]),
    [['2026-12-21', ['B']], ['2026-12-22', ['A', 'C']]],
  );
});

test('XML bez jídelníčku dá prázdný výsledek, neshodí se', () => {
  assert.equal(parseStravaXml('<jidelnicek/>', { canteenId: '1' }).days.length, 0);
});

test('nevalidní XML vyhodí srozumitelnou chybu', () => {
  assert.throws(() => parseStravaXml('<a><b></a>', { canteenId: '1' }), /XML/);
});

test('speciální znaky v názvu zůstanou text', () => {
  const xml = `<j><den datum="2026-12-21"><jidlo nazev="Řízek &lt;b&gt;tučný&lt;/b&gt; &amp; brambory"/></den></j>`;
  assert.equal(parseStravaXml(xml, { canteenId: '1' }).days[0].meals[0].name, 'Řízek <b>tučný</b> & brambory');
});
