import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateTags } from '../src/analysis/tags.js';

const tagsOf = (name) => estimateTags({ name });

test('maso, ryba, luštěniny, vejce, sladké', () => {
  assert.ok(tagsOf('Vepřová svíčková na smetaně').includes('maso'));
  assert.ok(tagsOf('Pečený losos, kaše').includes('ryba'));
  assert.ok(tagsOf('Čočka na kyselo, vejce').includes('lusteniny'));
  assert.ok(tagsOf('Čočka na kyselo, vejce').includes('vejce'));
  assert.ok(tagsOf('Palačinky s tvarohem').includes('sladke'));
});

test('bezmasé = ani maso, ani ryba', () => {
  assert.ok(tagsOf('Zeleninové rizoto se sýrem').includes('bezmase'));
  assert.ok(!tagsOf('Hovězí guláš').includes('bezmase'));
  assert.ok(!tagsOf('Rybí prsty').includes('bezmase'));
});

test('falešné poplachy: krutony nejsou krůta, kuřecí filé není ryba, fazolové lusky nejsou luštěnina', () => {
  assert.ok(!tagsOf('Polévka hrachová s krutony').includes('maso'));
  assert.ok(!tagsOf('Kuřecí filé na grilu').includes('ryba'));
  assert.ok(!tagsOf('Fazolové lusky na smetaně').includes('lusteniny'));
});

test('"bezmasé" v názvu nevyvolá maso', () => {
  assert.ok(!tagsOf('Bezmasé lasagne').includes('maso'));
});
