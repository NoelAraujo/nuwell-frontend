import { itemOf, valuesOf } from '../../../../src/lib/cenas3d/catalog/index.js';
import { desenharEsquema, montarEsquema } from '../../../../src/lib/cenas3d/circuits/esquema.js';
import { $, stage } from '../core/dom.js';
import { editor } from '../core/state.js';
import { cancelWire } from './ui.js';

// Alternância "3D / Diagrama" da bancada de eletrônica: o mesmo circuito como esquemático, por cima da cena.
// A simulação continua rodando no motor 3D; o diagrama só lê o que ela calcula.
const THEME_KEY = 'formas3d:diagrama-tema';
const circuits = () => editor.engine?.circuits;

let open = false,
  live = true,
  theme = 'claro',
  model = null,
  signature = '',
  zoom = null, // [x, y, largura, altura] escolhidos com a roda ou arrastando
  drawnAt = 0,
  timer = 0;

/** As peças do circuito no formato de `montarEsquema`, com os terminais no laboratório. */
function pieces() {
  const points = new Map();
  for (const t of circuits().terminals()) {
    if (!points.has(t.id)) points.set(t.id, {});
    points.get(t.id)[t.name] = t.point;
  }
  const out = [];
  for (const l of editor.layers)
    for (const o of l.objects || []) {
      const def = points.has(o.id) && itemOf(o);
      if (!def?.circuit) continue;
      const values = valuesOf(o),
        c = def.circuit(values, o);
      out.push({
        id: o.id,
        type: o.fixture,
        name: o.name,
        defName: def.name,
        values,
        terminals: points.get(o.id),
        elements: c.elements || [],
        links: c.links || null,
        board: !!c.links && !c.elements?.length,
        wire: o.fixture === 'elx-fio' || !!c.wire,
        // O relé desenha o contato na posição em que está.
        state: o.fixture === 'elx-rele' ? circuits().stateOf(o.id) : null,
      });
    }
  return out;
}

function draw(force = false) {
  clearTimeout(timer);
  timer = 0;
  if (!open || !circuits()) return;
  drawnAt = performance.now();
  const list = pieces();
  const next = JSON.stringify(
    list.map((p) => [
      p.id,
      p.name,
      p.values,
      p.board ? 0 : Object.values(p.terminals).map((at) => at.map(Math.round)),
      p.state ? Math.abs(p.state.i.sens) < 1e-3 : 0,
    ]),
  );
  if (next !== signature || !model) {
    signature = next;
    model = montarEsquema(list);
    zoom = null;
  } else if (!force && !live) return;
  const sheet = $('esquemaSheet');
  sheet.innerHTML = desenharEsquema(model, {
    tema: theme,
    valores: live ? (id) => circuits().stateOf(id) : null,
    titulo: title(),
  });
  const svg = sheet.firstElementChild;
  svg.removeAttribute('width');
  svg.removeAttribute('height');
  // Circuito pequeno não vira um desenho gigante.
  svg.style.maxWidth = `${model.bounds[2] * 1.8}px`;
  svg.style.maxHeight = `${model.bounds[3] * 1.8}px`;
  if (zoom) svg.setAttribute('viewBox', zoom.join(' '));
}

const title = () => `${$('title')?.textContent?.trim() || 'Circuito'} (diagrama)`;

function setTheme(next) {
  theme = next;
  $('esquemaView').dataset.tema = next;
  $('esquemaTheme').textContent = next === 'escuro' ? 'Tema claro' : 'Tema escuro';
  draw(true);
}

function show(next) {
  open = next;
  if (next) cancelWire();
  $('esquemaView').hidden = !next;
  stage.classList.toggle('diagrama', next);
  for (const b of $('esquemaSwitch').children) b.setAttribute('aria-pressed', String((b.dataset.view === 'diagrama') === next));
  draw(true);
}

function download() {
  if (!model) return;
  const svg = desenharEsquema(model, {
    tema: theme,
    valores: live ? (id) => circuits().stateOf(id) : null,
    titulo: title(),
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + svg], { type: 'image/svg+xml' }));
  a.download = title().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') + '.svg';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Roda aproxima em torno do cursor; arrastar move; duplo clique volta a mostrar tudo. */
function navigation(sheet) {
  const boxOf = () => zoom ?? model.bounds.slice();
  const toSheet = (e, svg) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  const apply = (box) => {
    zoom = box;
    sheet.firstElementChild?.setAttribute('viewBox', boxOf().join(' '));
  };
  sheet.addEventListener(
    'wheel',
    (e) => {
      const svg = sheet.firstElementChild;
      if (!svg || !model) return;
      e.preventDefault();
      const [x, y, w, h] = boxOf(),
        at = toSheet(e, svg);
      const k = Math.min(Math.max(Math.exp(e.deltaY * 0.0012), 60 / w), (model.bounds[2] * 2) / w);
      apply([at.x + (x - at.x) * k, at.y + (y - at.y) * k, w * k, h * k]);
    },
    { passive: false },
  );
  let from = null;
  sheet.addEventListener('pointerdown', (e) => {
    const svg = sheet.firstElementChild;
    if (e.button > 1 || !svg || !model) return;
    from = { x: e.clientX, y: e.clientY, box: boxOf(), scale: svg.getScreenCTM().a };
    sheet.setPointerCapture(e.pointerId);
  });
  sheet.addEventListener('pointermove', (e) => {
    if (!from) return;
    const [x, y, w, h] = from.box;
    apply([x - (e.clientX - from.x) / from.scale, y - (e.clientY - from.y) / from.scale, w, h]);
  });
  for (const type of ['pointerup', 'pointercancel']) sheet.addEventListener(type, () => (from = null));
  sheet.addEventListener('dblclick', () => {
    zoom = null;
    draw(true);
  });
}

function setupDiagrama() {
  const view = document.createElement('div');
  view.id = 'esquemaView';
  view.hidden = true;
  view.innerHTML = `<div id="esquemaSheet" aria-label="Diagrama do circuito"></div>
    <div id="esquemaTools" role="toolbar" aria-label="Diagrama">
      <label><input type="checkbox" id="esquemaLive" checked /> Valores ao vivo</label>
      <button id="esquemaTheme" type="button"></button>
      <button id="esquemaDownload" type="button">Baixar SVG</button>
    </div>`;
  const toggle = document.createElement('div');
  toggle.id = 'esquemaSwitch';
  toggle.hidden = true;
  toggle.setAttribute('role', 'group');
  toggle.setAttribute('aria-label', 'Como ver o circuito');
  toggle.innerHTML = `<button type="button" data-view="3d" aria-pressed="true">3D</button>
    <button type="button" data-view="diagrama" aria-pressed="false">Diagrama</button>`;
  stage.append(view, toggle);
  // O que acontece no diagrama não gira a vista nem seleciona peças.
  for (const node of [view, toggle])
    for (const type of ['pointerdown', 'pointerup', 'wheel', 'dblclick', 'contextmenu'])
      node.addEventListener(type, (e) => e.stopPropagation());
  for (const b of toggle.children) b.onclick = () => show(b.dataset.view === 'diagrama');
  $('esquemaLive').onchange = (e) => {
    live = e.target.checked;
    draw(true);
  };
  $('esquemaTheme').onclick = () => {
    setTheme(theme === 'escuro' ? 'claro' : 'escuro');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Sem armazenamento (file:// restrito): a escolha vale só nesta página.
    }
  };
  $('esquemaDownload').onclick = download;
  navigation($('esquemaSheet'));
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch {
    // Idem.
  }
  setTheme(saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro'));

  circuits().onFrame(() => {
    const count = circuits().info().count;
    toggle.hidden = !count;
    if (!count && open) return show(false);
    if (!open || timer) return;
    // No máximo quatro desenhos por segundo; o último quadro nunca se perde.
    timer = setTimeout(draw, Math.max(0, 250 - (performance.now() - drawnAt)));
  });
}

export { setupDiagrama };
