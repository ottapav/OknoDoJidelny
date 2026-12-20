import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isoWeekOf, groupByWeek } from '../src/util/week.js';
import { parseStravaXml } from '../src/parsers/stravaXml.js';
import { analyzeMenu } from '../src/analysis/index.js';
import { computeWeeklyStats } from '../src/analysis/stats.js';

test('ISO týdny včetně přelomu roku', () => {
  assert.equal(isoWeekOf('2026-12-21').key, '2026-W52');
  assert.equal(isoWeekOf('2026-12-21').from, '2026-12-21');
  assert.equal(isoWeekOf('2026-12-27').to, '2026-12-27');
  assert.equal(isoWeekOf('2027-01-01').key, '2026-W53'); // pátek 1. 1. 2027 ještě patří do týdne 53/2026
  assert.equal(isoWeekOf('2027-01-04').key, '2027-W01');
  assert.equal(isoWeekOf('2024-12-30').key, '2025-W01');
});

test('groupByWeek seskupí dny do týdnů', () => {
  const weeks = groupByWeek([{ date: '2026-12-11' }, { date: '2026-12-14' }, { date: '2026-12-15' }]);
  assert.deepEqual(weeks.map((w) => [w.key, w.days.length]), [['2026-W50', 1], ['2026-W51', 2]]);
});

const demo = parseStravaXml(await readFile(new URL('../data/demo-menu.xml', import.meta.url), 'utf8'), { canteenId: 'demo' });
const analyzed = analyzeMenu(demo);
const weeks = computeWeeklyStats(analyzed);

test('demo data tvoří dva týdny po 5 dnech', () => {
  assert.equal(weeks.length, 2);
  assert.deepEqual(weeks.map((w) => w.stats.totals.days), [5, 5]);
  assert.deepEqual(weeks.map((w) => w.stats.totals.mains), [10, 10]);
});

test('procenta původu dávají dohromady zhruba 100 % a počty sedí', () => {
  for (const w of weeks) {
    const { counts, percent, total } = w.stats.origin.mains;
    assert.equal(counts.vlastni + counts.polotovar + counts.nejiste, total);
    const sum = percent.vlastni + percent.polotovar + percent.nejiste;
    assert.ok(Math.abs(sum - 100) <= 2, `součet ${sum}`);
  }
});

test('podíl jídel s explicitní značkou [V]/[P]', () => {
  // 1. týden: 3× [P]/[V] ručně (řízek [P], čočka [V], boloňské [P]) z 15 jídel
  assert.equal(weeks[0].stats.origin.explicitMarked.count, 3);
  assert.equal(weeks[0].stats.origin.explicitMarked.percent, 20);
});

test('statistika dnů: ryba a luštěniny v prvním týdnu', () => {
  const { days } = weeks[0].stats;
  assert.equal(days.withFish, 2); // rybí prsty, losos
  assert.equal(days.withLegumes, 1); // čočka na kyselo (polévka se nepočítá)
});

test('vlastní analyzátor lze přidat bez zásahu do jádra', () => {
  const custom = analyzeMenu(demo, {
    analyzers: [{ id: 'len', run: ({ displayName }) => ({ nameLength: displayName.length }) }],
  });
  assert.equal(typeof custom.days[0].meals[0].nameLength, 'number');
  assert.equal(custom.days[0].meals[0].origin, undefined);
});
