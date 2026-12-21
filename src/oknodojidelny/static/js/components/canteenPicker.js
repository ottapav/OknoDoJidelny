import { h, mount } from '../dom.js';
import { searchCanteens } from '../api.js';

/**
 * Krok 1 – výběr jídelny: vyhledávání podle názvu/čísla + přímé zadání čísla.
 * @param {HTMLElement} root
 * @param {{ onPick: (canteen: {id: string, name: string}) => void, onDemo: () => void }} handlers
 */
export function createCanteenPicker(root, { onPick, onDemo }) {
  const input = h('input', {
    type: 'search',
    id: 'canteen-q',
    placeholder: 'Název jídelny nebo její číslo na strava.cz',
    autocomplete: 'off',
    'aria-label': 'Hledat jídelnu',
  });
  const list = h('ul', { class: 'canteen-list' });
  const hint = h(
    'p',
    { class: 'hint' },
    'Číslo jídelny najdeš na webu své školy nebo po přihlášení na strava.cz. Zadej ho sem a otevře se přímo. ',
    'Jídelna musí mít zapnutý veřejný jídelníček.',
  );

  const submit = (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (/^\d{1,8}$/.test(q)) onPick({ id: q, name: `Jídelna č. ${q}` });
  };

  mount(
    root,
    h('form', { class: 'picker-form', onsubmit: submit }, input, h('button', { type: 'submit', class: 'btn' }, 'Otevřít číslo')),
    hint,
    list,
    h('p', { class: 'demo-line' }, 'Jen si to chceš vyzkoušet? ', h('button', { type: 'button', class: 'link', onclick: onDemo }, 'Použít ukázková data')),
  );

  let seq = 0;
  const refresh = async () => {
    const mySeq = ++seq;
    let canteens = [];
    try {
      canteens = await searchCanteens(input.value);
    } catch {
      /* chybu hledání neukazujeme – číslo jde zadat ručně */
    }
    if (mySeq !== seq) return; // přišla novější odpověď
    mount(
      list,
      canteens.length === 0
        ? h('li', { class: 'empty' }, 'Nic nenalezeno. Zkus zadat číslo jídelny.')
        : canteens.map((c) =>
            h(
              'li',
              {},
              h(
                'button',
                { type: 'button', class: 'canteen', onclick: () => onPick(c) },
                h('span', { class: 'canteen-name' }, c.name),
                h('span', { class: 'canteen-meta' }, [c.city, `č. ${c.id}`].filter(Boolean).join(' · ')),
              ),
            ),
          ),
    );
  };

  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 200);
  });
  refresh();
}
