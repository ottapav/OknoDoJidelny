import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateOrigin } from '../src/analysis/origin.js';
import { cleanName, findMarker } from '../src/util/text.js';

test('explicitní [V] a [P] mají přednost před heuristikou', () => {
  const v = estimateOrigin({ name: 'Smažený sýr, hranolky [V]' });
  assert.equal(v.verdict, 'vlastni');
  assert.equal(v.basis, 'explicit');
  assert.equal(v.confidence, 1);

  const p = estimateOrigin({ name: 'Domácí svíčková [P]' });
  assert.equal(p.verdict, 'polotovar');
  assert.equal(p.basis, 'explicit');
});

test('značka je tolerantní k mezerám a velikosti písmen', () => {
  assert.equal(findMarker('Guláš [ v ]'), 'V');
  assert.equal(findMarker('Guláš [p]'), 'P');
  assert.equal(findMarker('Guláš'), null);
});

test('protichůdné značky [V] i [P] se ignorují a jde se heuristikou', () => {
  const r = estimateOrigin({ name: 'Hranolky [V] [P]' });
  assert.equal(r.basis, 'heuristic');
  assert.equal(r.verdict, 'polotovar');
  assert.match(r.reasons[0], /obě|zároveň/);
});

test('typické polotovary', () => {
  for (const name of ['Kuřecí nugetky, bramborová kaše', 'Rybí prsty, brambory', 'Smažený sýr, hranolky', 'Pizza šunková']) {
    assert.equal(estimateOrigin({ name }).verdict, 'polotovar', name);
  }
});

test('typicky vařená jídla', () => {
  for (const name of ['Hovězí guláš, houskový knedlík', 'Svíčková na smetaně', 'Domácí palačinky s tvarohem', 'Vepřové na paprice, těstoviny']) {
    assert.equal(estimateOrigin({ name }).verdict, 'vlastni', name);
  }
});

test('slabé signály končí jako "nejistě", ne jako falešná jistota', () => {
  const r = estimateOrigin({ name: 'Obalovaný řízek, brambory' });
  assert.equal(r.verdict, 'nejiste');
  assert.ok(r.confidence < 0.5);
});

test('polévka dostane malý bonus, ale sama o sobě verdikt nezmění', () => {
  assert.equal(estimateOrigin({ name: 'Polévka bramborová' }, { isSoup: true }).verdict, 'nejiste');
  assert.equal(estimateOrigin({ name: 'Polévka zeleninová' }, { isSoup: true }).verdict, 'vlastni');
});

test('cleanName odstraní značky i kódy alergenů, ale ne obyčejné závorky', () => {
  assert.equal(cleanName('Kuře na paprice (1a,3,7) [V]'), 'Kuře na paprice');
  assert.equal(cleanName('Řízek (vepřový), brambory (1a)'), 'Řízek (vepřový), brambory');
});
