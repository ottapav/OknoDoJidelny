import { h, mount } from '../dom.js';
import { ORIGIN_LABELS, formatDay, formatRange } from '../labels.js';

/** Vysvětlivky pod nadpisem jídelníčku. */
export function renderLegend(root, tags) {
  mount(
    root,
    h(
      'div',
      { class: 'legend' },
      ...Object.values(ORIGIN_LABELS).map((o) => h('span', { class: `badge ${o.css}` }, o.long)),
      h('span', { class: 'legend-sep' }, '·'),
      ...tags.map((t) => h('span', { class: `tag tag-${t.key}` }, t.label)),
    ),
  );
}

function originBadge(origin) {
  const info = ORIGIN_LABELS[origin.verdict];
  const explicit = origin.basis === 'explicit';
  return h(
    'span',
    { class: `badge ${info.css}${explicit ? ' explicit' : ''}`, title: origin.reasons.join('; ') },
    info.short,
    explicit ? h('span', { class: 'badge-note' }, ' od jídelny') : h('span', { class: 'badge-note' }, ` · odhad ${Math.round(origin.confidence * 100)} %`),
  );
}

function mealItem(m, tagLabels) {
  return h(
    'li',
    { class: `meal${m.isSoup ? ' soup' : ''}` },
    h('div', { class: 'meal-head' }, m.meal.type ? h('span', { class: 'meal-type' }, m.meal.type) : null, originBadge(m.origin)),
    h('p', { class: 'meal-name' }, m.displayName),
    h(
      'div',
      { class: 'meal-foot' },
      ...m.tags.map((t) => h('span', { class: `tag tag-${t}` }, tagLabels.get(t) ?? t)),
      m.meal.allergens.length ? h('span', { class: 'allergens', title: 'Alergeny' }, `alergeny: ${m.meal.allergens.join(', ')}`) : null,
    ),
    h('details', { class: 'why' }, h('summary', {}, 'Proč tak?'), h('ul', {}, ...m.origin.reasons.map((r) => h('li', {}, r)))),
  );
}

/**
 * Krok 2 – jídelníček po dnech, seskupený do týdnů.
 * @param {HTMLElement} root
 * @param {any} result odpověď /api/menu/:id
 */
export function renderMenu(root, result) {
  const tagLabels = new Map(result.tags.map((t) => [t.key, t.label]));
  const dayByDate = new Map(result.days.map((d) => [d.date, d]));

  mount(
    root,
    h(
      'p',
      { class: 'canteen-title' },
      h('strong', {}, result.canteenName ?? `Jídelna č. ${result.canteenId}`),
      result.demo ? h('span', { class: 'pill' }, 'ukázková data') : null,
    ),
    ...result.weeks.map((week) =>
      h(
        'section',
        { class: 'week', id: `week-${week.key}` },
        h('h3', {}, `Týden ${week.week} `, h('span', { class: 'week-range' }, formatRange(week.from, week.to))),
        ...result.days
          .filter((d) => d.date >= week.from && d.date <= week.to)
          .map((day) =>
            h(
              'article',
              { class: 'day' },
              h('h4', {}, formatDay(day.date)),
              h('ul', { class: 'meals' }, ...dayByDate.get(day.date).meals.map((m) => mealItem(m, tagLabels))),
            ),
          ),
      ),
    ),
  );
}
