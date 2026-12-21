/**
 * Minimální helper pro tvorbu DOM bez innerHTML – text ze zdroje (strava.cz)
 * se vždy vkládá jako textNode, takže nehrozí XSS.
 *
 * h('div', { class: 'x', onclick: fn }, 'text', h('b', {}, 'tučně'))
 */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value == null || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

/** Nahradí obsah elementu. */
export function mount(el, ...children) {
  el.replaceChildren();
  append(el, children);
}
