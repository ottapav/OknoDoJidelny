import { loadDemo, loadMenu } from './api.js';
import { createCanteenPicker } from './components/canteenPicker.js';
import { renderLegend, renderMenu } from './components/menuView.js';
import { renderStats } from './components/statsView.js';
import { h, mount } from './dom.js';

const $ = (id) => document.getElementById(id);
const status = $('status');
const stepMenu = $('step-menu');
const stepStats = $('step-stats');

function setStatus(kind, ...content) {
  if (!kind) {
    status.hidden = true;
    return;
  }
  status.hidden = false;
  status.className = `status ${kind}`;
  mount(status, ...content);
}

function hideResults() {
  stepMenu.hidden = true;
  stepStats.hidden = true;
}

/** Společný průchod: načíst -> zobrazit jídelníček -> zobrazit statistiky. */
async function run(loader, label, hash) {
  hideResults();
  setStatus('loading', `Načítám jídelníček: ${label}…`);
  try {
    const result = await loader();
    if (result.days.length === 0) throw new Error('Jídelna nemá v jídelníčku žádné dny.');
    setStatus(null);
    renderLegend($('legend'), result.tags);
    renderMenu($('menu'), result);
    renderStats($('stats'), result);
    stepMenu.hidden = false;
    stepStats.hidden = false;
    if (hash !== undefined) history.replaceState(null, '', hash);
    stepMenu.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    setStatus(
      'error',
      h('strong', {}, 'Jídelníček se nepodařilo načíst. '),
      err.message,
      err.details?.length ? h('ul', { class: 'error-details' }, ...err.details.map((d) => h('li', {}, d))) : null,
    );
  }
}

const openCanteen = (c) => run(() => loadMenu(c.id), c.name, `#/jidelna/${c.id}`);
const openDemo = () => run(loadDemo, 'ukázková data', '#/demo');

createCanteenPicker($('picker'), { onPick: openCanteen, onDemo: openDemo });

// Sdílitelný odkaz: #/jidelna/<číslo> nebo #/demo
const route = location.hash.match(/^#\/(?:jidelna\/(\d{1,8})|(demo))$/);
if (route?.[1]) openCanteen({ id: route[1], name: `č. ${route[1]}` });
else if (route?.[2]) openDemo();
