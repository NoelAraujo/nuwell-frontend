/*
 * Regra única dos dropdowns: todo <select> abre a nossa lista (styles/seletor.css) no lugar do menu
 * do navegador/sistema, que no Firefox fica ilegível quando o tema do sistema muda.
 * O <select> continua sendo o dono do valor e dispara `input` e `change` como antes.
 * `data-seletor="nativo"` mantém o menu do navegador.
 */
let aberto = null; // { select, lista, itens, foco }
let digitado = '',
  digitadoEm = 0;

const alvo = (e) => {
  const s = e.target instanceof Element ? e.target.closest('select') : null;
  return s && !s.disabled && !s.multiple && s.size <= 1 && s.dataset.seletor !== 'nativo' ? s : null;
};

function fechar() {
  if (!aberto) return;
  aberto.lista.remove();
  aberto.select.removeAttribute('data-aberto');
  aberto = null;
}

function escolher(indice) {
  const { select } = aberto;
  fechar();
  select.focus();
  if (select.selectedIndex === indice) return;
  select.selectedIndex = indice;
  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function focar(n) {
  const { itens, select } = aberto;
  if (!itens.length) return;
  aberto.foco = (n + itens.length) % itens.length;
  itens.forEach((el, i) => el.classList.toggle('foco', i === aberto.foco));
  itens[aberto.foco].scrollIntoView({ block: 'nearest' });
  select.setAttribute('data-aberto', '');
}

function posicionar() {
  const { select, lista } = aberto;
  const r = select.getBoundingClientRect(),
    folga = 8;
  lista.style.minWidth = `${r.width}px`;
  const abaixo = innerHeight - r.bottom - folga,
    acima = r.top - folga;
  const paraCima = abaixo < Math.min(lista.scrollHeight, 320) && acima > abaixo;
  lista.style.maxHeight = `${Math.max(96, Math.min(320, paraCima ? acima : abaixo))}px`;
  const { width, height } = lista.getBoundingClientRect();
  lista.style.left = `${Math.max(folga, Math.min(r.left, innerWidth - width - folga))}px`;
  lista.style.top = `${paraCima ? r.top - height - 4 : r.bottom + 4}px`;
}

function abrir(select) {
  fechar();
  const lista = document.createElement('div');
  lista.className = 'seletor-lista';
  lista.setAttribute('role', 'listbox');
  lista.popover = 'manual'; // camada superior: fica acima de diálogos e não é cortada
  const itens = [];
  let grupo = null;
  [...select.options].forEach((o, indice) => {
    if (o.hidden) return;
    const pai = o.parentElement;
    if (pai.tagName === 'OPTGROUP' && pai !== grupo) {
      grupo = pai;
      const titulo = document.createElement('div');
      titulo.className = 'seletor-grupo';
      titulo.textContent = pai.label;
      lista.append(titulo);
    }
    const item = document.createElement('div');
    item.className = 'seletor-item';
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', String(o.selected));
    item.textContent = o.label;
    if (o.disabled || (pai.tagName === 'OPTGROUP' && pai.disabled)) item.setAttribute('aria-disabled', 'true');
    else {
      item.dataset.indice = indice;
      item.addEventListener('pointermove', () => focar(itens.indexOf(item)));
      item.addEventListener('click', () => escolher(indice));
      itens.push(item);
    }
    lista.append(item);
  });
  // O foco fica no <select>; cliques na lista não chegam aos "clique fora" da página.
  lista.addEventListener('mousedown', (e) => e.preventDefault());
  for (const tipo of ['pointerdown', 'mousedown', 'click'])
    lista.addEventListener(tipo, (e) => e.stopPropagation());
  (select.closest('dialog') ?? document.fullscreenElement ?? document.body).append(lista);
  lista.showPopover();
  aberto = { select, lista, itens, foco: 0 };
  posicionar();
  focar(Math.max(0, itens.findIndex((el) => +el.dataset.indice === select.selectedIndex)));
}

function teclado(e) {
  if (!aberto) {
    const select = alvo(e);
    if (select && ['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key) && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      abrir(select);
    }
    return;
  }
  if (e.key === 'Tab') return fechar();
  e.preventDefault();
  e.stopPropagation();
  const { foco, itens } = aberto;
  if (e.key === 'Escape') fechar();
  else if (e.key === 'ArrowDown') focar(foco + 1);
  else if (e.key === 'ArrowUp') focar(foco - 1);
  else if (e.key === 'Home') focar(0);
  else if (e.key === 'End') focar(itens.length - 1);
  else if (e.key === 'Enter' || (e.key === ' ' && !digitado)) {
    if (itens[foco]) escolher(+itens[foco].dataset.indice);
  } else if (e.key.length === 1) {
    digitado = (e.timeStamp - digitadoEm < 700 ? digitado : '') + e.key.toLocaleLowerCase();
    digitadoEm = e.timeStamp;
    const n = itens.findIndex((el) => el.textContent.trim().toLocaleLowerCase().startsWith(digitado));
    if (n >= 0) focar(n);
  }
}

if (typeof document !== 'undefined' && 'popover' in HTMLElement.prototype) {
  window.addEventListener(
    'mousedown',
    (e) => {
      if (aberto?.lista.contains(e.target)) return;
      const select = alvo(e);
      const mesmo = aberto && select === aberto.select;
      fechar();
      if (!select || e.button !== 0) return;
      e.preventDefault(); // impede o menu nativo
      select.focus();
      if (!mesmo) abrir(select);
    },
    true,
  );
  window.addEventListener('keydown', teclado, true);
  window.addEventListener('resize', fechar);
  window.addEventListener('blur', fechar);
  window.addEventListener('scroll', (e) => aberto && !aberto.lista.contains(e.target) && posicionar(), true);
  window.addEventListener('focusout', (e) => aberto?.select === e.target && fechar(), true);
}
