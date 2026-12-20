import { h, mount } from '../dom.js';
import { ORIGIN_LABELS, formatRange, percent } from '../labels.js';

/** Vybere výchozí týden: ten, v němž je dnes, jinak nejnovější. */
export function defaultWeek(weeks, today = new Date().toISOString().slice(0, 10)) {
  return weeks.find((w) => today >= w.from && today <= w.to) ?? weeks.at(-1);
}

function bar(label, count, pctValue, cssClass) {
  return h(
    'div',
    { class: 'bar-row' },
    h('span', { class: 'bar-label' }, label),
    h('span', { class: 'bar-track', role: 'img', 'aria-label': `${label}: ${pctValue} %` }, h('span', { class: `bar-fill ${cssClass}`, style: `width:${pctValue}%` })),
    h('span', { class: 'bar-value' }, `${count} (${percent(pctValue)})`),
  );
}

function card(title, ...children) {
  return h('div', { class: 'card' }, h('h3', {}, title), ...children);
}

function statsCards(week, tags) {
  const { origin, tags: tagStats, days, totals } = week.stats;

  const originCard = card(
    'Vařené × polotovar (hlavní jídla)',
    ...Object.entries(ORIGIN_LABELS).map(([key, info]) => bar(info.long, origin.mains.counts[key], origin.mains.percent[key], info.css)),
    h('p', { class: 'note' }, `Včetně polévek: ${origin.all.percent.vlastni} % vařené, ${origin.all.percent.polotovar} % polotovar, ${origin.all.percent.nejiste} % nejisté.`),
  );

  const markedCard = card(
    'Značení jídelnou [V] / [P]',
    h('p', { class: 'big' }, percent(origin.explicitMarked.percent)),
    h('p', { class: 'note' }, `${origin.explicitMarked.count} z ${totals.meals} jídel má od jídelny uvedený původ. U ostatních je hodnocení jen odhad.`),
  );

  const tagCard = card(
    'Co se vaří (hlavní jídla)',
    ...tags.map((t) => bar(t.label, tagStats.counts[t.key], tagStats.percent[t.key], `tag-${t.key}`)),
  );

  const daysCard = card(
    'Dny v týdnu',
    h(
      'ul',
      { class: 'facts' },
      h('li', {}, h('strong', {}, `${days.withMeatlessOption} z ${totals.days}`), ' dní nabízí bezmasou variantu'),
      h('li', {}, h('strong', {}, days.withFish), ' × ryba'),
      h('li', {}, h('strong', {}, days.withLegumes), ' × luštěniny'),
      h('li', {}, h('strong', {}, days.withEggs), ' × vejce'),
      h('li', {}, h('strong', {}, days.withSweet), ' × sladké jídlo'),
    ),
  );

  return [originCard, markedCard, tagCard, daysCard];
}

/**
 * Krok 3 – statistiky vybraného týdne (výběr týdne, pokud jich je víc).
 * @param {HTMLElement} root
 * @param {any} result odpověď /api/menu/:id
 */
export function renderStats(root, result) {
  const grid = h('div', { class: 'stats-grid' });
  const heading = h('p', { class: 'stats-range' });

  const show = (week) => {
    heading.textContent = `Týden ${week.week}: ${formatRange(week.from, week.to)} · ${week.stats.totals.days} dní, ${week.stats.totals.mains} hlavních jídel`;
    mount(grid, ...statsCards(week, result.tags));
  };

  const select = h(
    'select',
    {
      id: 'week-select',
      'aria-label': 'Týden',
      onchange: (e) => show(result.weeks.find((w) => w.key === e.target.value)),
    },
    ...result.weeks.map((w) => h('option', { value: w.key }, `Týden ${w.week} (${formatRange(w.from, w.to)})`)),
  );

  const initial = defaultWeek(result.weeks);
  select.value = initial.key;
  mount(root, result.weeks.length > 1 ? h('label', { class: 'week-picker', for: 'week-select' }, 'Týden: ', select) : null, heading, grid);
  show(initial);
}
