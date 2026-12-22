import { $ } from './dom.js';
import { select } from './selection.js';
import { editor } from './state.js';
import { feedback } from '../objects/transfer.js';

/** Menu único de inserção. Os itens são ligados pelos módulos que os executam. */
function setupAddMenu() {
  const studio = $('studio'),
    trigger = $('add'),
    menu = $('addMenu');
  const tabs = [...menu.querySelectorAll('[role=tab]')],
    panelOf = (tab) => $(tab.getAttribute('aria-controls')),
    activeTab = () => tabs.find((t) => t.getAttribute('aria-selected') === 'true');

  function place() {
    const box = studio.getBoundingClientRect(),
      at = trigger.getBoundingClientRect(),
      edge = 8;
    const limit = (value, size, total) => Math.max(edge, Math.min(value, total - size - edge));
    menu.style.maxHeight = studio.clientHeight - 2 * edge + 'px';
    menu.style.left = limit(at.left - box.left - studio.clientLeft, menu.offsetWidth, studio.clientWidth) + 'px';
    menu.style.top = limit(at.bottom - box.top - studio.clientTop + 6, menu.offsetHeight, studio.clientHeight) + 'px';
  }
  function choose(tab, focus) {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', on);
      t.tabIndex = on ? 0 : -1;
      panelOf(t).hidden = !on;
      if (on) panelOf(t).scrollTop = 0;
    }
    if (focus) tab.focus();
  }
  function close(refocus) {
    if (menu.hidden) return;
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (refocus) trigger.focus({ preventScroll: true });
  }
  function open(focus) {
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    search.value = '';
    find();
    place();
    if (focus) activeTab().focus();
    else if (matchMedia('(hover: hover)').matches) search.focus({ preventScroll: true });
  }

  // A busca reaproveita os botões das categorias, com tudo que eles já fazem.
  const search = $('addSearch'),
    found = $('addFound');
  const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const entries = [...menu.querySelectorAll('[role=tabpanel] button')].map((b) => ({
    button: b,
    words: plain((b.dataset.words || '') + ' ' + b.textContent),
  }));
  function find() {
    const terms = plain(search.value).split(/\s+/).filter(Boolean);
    menu.classList.toggle('searching', !!terms.length);
    found.hidden = !terms.length;
    if (!terms.length) return;
    const list = entries.filter(({ words }) => terms.every((t) => words.includes(t)));
    found.replaceChildren(
      ...list.slice(0, 60).map(({ button }) => {
        const b = button.cloneNode(true);
        b.removeAttribute('id');
        b.querySelector('small')?.remove();
        b.onclick = () => {
          close(true);
          button.click();
        };
        return b;
      }),
    );
    if (!list.length) found.textContent = 'Nada encontrado. Tente outro termo.';
  }
  search.oninput = find;
  search.onkeydown = (e) => {
    if (!['Enter', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const first = found.hidden ? activeTab() : found.querySelector('button');
    if (e.key === 'Enter' && !found.hidden) first?.click();
    else first?.focus();
  };

  trigger.onclick = (e) => (menu.hidden ? open(e.detail === 0) : close(true));
  trigger.onkeydown = (e) => {
    if (e.key !== 'ArrowDown') return;
    e.preventDefault();
    e.stopPropagation();
    open(true);
  };
  for (const tab of tabs) tab.onclick = () => choose(tab);
  // Fecha antes da ação: ela pode abrir uma folha ou mover o foco.
  menu.addEventListener(
    'click',
    (e) => {
      const btn = e.target.closest('[role=tabpanel] button');
      if (btn && btn.id !== 'toOptics') close(true);
    },
    true,
  );
  menu.addEventListener('keydown', (e) => {
    if (e.target === search) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step && !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const inTabs = tabs.includes(e.target),
      items = inTabs ? tabs : [...(found.hidden ? panelOf(activeTab()) : found).querySelectorAll('button')],
      at = items.indexOf(e.target);
    if (inTabs && e.key === 'ArrowRight') return panelOf(e.target).querySelector('button')?.focus();
    const tiles = e.target.closest('.tiles');
    if (e.key === 'ArrowLeft' && !inTabs && found.hidden && (!tiles || e.target === tiles.firstElementChild))
      return activeTab().focus();
    const move = step || { ArrowLeft: inTabs ? 0 : -1, ArrowRight: 1 }[e.key];
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : at + move;
    const item = items[(next + items.length) % items.length];
    if (inTabs) choose(item, true);
    else item.focus();
  });
  studio.addEventListener(
    'keydown',
    (e) => {
      if (menu.hidden || e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close(true);
    },
    true,
  );
  function outside(e) {
    if (!menu.contains(e.target) && !trigger.contains(e.target)) close(false);
  }
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('focusin', outside);
  studio.addEventListener('close', () => close(false));
  new ResizeObserver(() => menu.hidden || place()).observe(studio);

  $('addMotion').onclick = () => select('motion');
  $('addFlow').onclick = () => {
    if (editor.layers.length < 2) feedback('Adicione outra camada para criar um fluxo', true);
    else select('flow');
  };
  choose(activeTab() || tabs[0]);
}

export { setupAddMenu };
