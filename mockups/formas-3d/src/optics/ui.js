import { itemOf } from '../../../../src/lib/cenas3d/catalog/index.js';
import { $, stage } from '../core/dom.js';
import { commit } from '../core/history.js';
import { select } from '../core/selection.js';
import { editor, isLocked } from '../core/state.js';
import { heightOf, widthOf } from '../layers/appearance.js';
import { feedback } from '../objects/transfer.js';
import { chosenSolids } from '../viewport/orbit.js';
import { syncHint } from '../viewport/hint.js';
import {
  anglesForNormal,
  arcPoints,
  formatLength,
  formatPower,
  incidenceAngle,
  longestFreeSpan,
  mirrorNormal,
  perpendicularTurn,
  snapToBeam,
  toKit,
  turnFor,
  usableSegments,
  wrap,
} from './aim.js';
import { AXIS } from '../../../../src/lib/cenas3d/optics/space.js';

// Experiência da bancada óptica: caminho da luz, encaixe no feixe, pontaria, leitura e marcas de ângulo.
// A geometria pura mora em aim.js; aqui ficam o DOM e a ligação com o motor (`editor.engine.optics`).
const TRANSMISSION = new Set([
  'lens',
  'polarizer',
  'waveplate',
  'filter',
  'slit',
  'aperture',
  'screen',
  'meter',
  'grating',
]);
const AIMABLE = new Set(['source', 'mirror', 'splitter']);
const EVENTS = {
  emit: 'emite',
  reflect: 'reflete',
  refract: 'refrata',
  transmit: 'transmite',
  split: 'divide',
  diffract: 'difrata',
  polarize: 'polariza',
  absorb: 'absorve',
  tir: 'reflexão total',
  escape: 'sai da bancada',
};
const SNAP_RADIUS = 20;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const optics = () => editor.engine?.optics;
const isOptical = (o) => !!itemOf(o)?.optics;
const kitNormal = (o, main) => toKit(normalOf(main) ?? [1, 0, 0], o.turn, o.bank || 0, o.lean || 0);
const mainOf = (id) => {
  const list = optics()?.elementsOf(id) || [];
  return list.find((e) => e.main) || list[0] || null;
};
// Os elementos posicionados trazem posição e normal no lab; aceita os nomes mais prováveis.
const centerOf = (el) => el && (el.center ?? el.at ?? el.point ?? el.position);
const normalOf = (el) => el && (el.normal ?? el.n);
const layerOf = (id) => editor.layers.findIndex((l) => l.objects?.some((o) => o.id === id));
const objectOf = (id) => editor.layers.flatMap((l) => l.objects || []).find((o) => o.id === id);
const fine = (n) => Math.round(n * 100) / 100 + 0;

/** Origem do objeto no lab, com valores opcionais no lugar de x, y e lift. */
function toLab(o, i, over = {}) {
  const p = { x: o.x, y: o.y, lift: o.lift, ...over };
  if (optics()) return optics().layerToLab(p, i);
  const l = editor.layers[i];
  return [p.x * widthOf(l), -p.y * heightOf(l), p.lift];
}
function fromLab(p, i) {
  if (optics()) return optics().labToLayer(p, i);
  const l = editor.layers[i];
  return { x: p[0] / widthOf(l), y: -p[1] / heightOf(l), lift: p[2] };
}
/** Centro do elemento principal; sem traçado ainda, o eixo óptico acima da origem. */
function centerFor(o, i) {
  return centerOf(mainOf(o.id)) ?? add(toLab(o, i), [0, 0, (AXIS * o.size3) / 80]);
}
function refresh() {
  editor.engine.update(editor.cameraProjection);
  editor.engine.optics?.invalidate();
}
/** Aplica a posição de origem (lab) ao objeto. */
function placeAt(o, i, origin) {
  const p = fromLab(origin, i);
  o.x = Math.max(-450, Math.min(450, fine(p.x)));
  o.y = Math.max(-450, Math.min(450, fine(p.y)));
  o.lift = Math.max(-250, Math.min(500, fine(p.lift)));
}
function guard(o, i) {
  if (!isLocked(o, editor.layers[i])) {
    if (editor.layers[i].motion?.body !== o.id) return true;
    feedback('A trajetória controla a posição deste objeto', true);
    return false;
  }
  feedback('Bloqueado. Use L para desbloquear', true);
  return false;
}

// Projeção do lab na tela. Usa a do motor se existir; senão, aproxima pela câmera quase ortográfica.
function screenOf(p) {
  const e = editor.engine,
    cam = editor.cameraProjection;
  if (optics()?.screenOf) return optics().screenOf(p);
  const i = editor.layerIndex,
    base = e.project(i, p[0], -p[1]);
  if (!cam?.q) return base;
  const rot = (v) => {
    const { x, y, z, w } = cam.q,
      t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
    return [
      v[0] + w * t[0] + (y * t[2] - z * t[1]),
      v[1] + w * t[1] + (z * t[0] - x * t[2]),
      v[2] + w * t[2] + (x * t[1] - y * t[0]),
    ];
  };
  const o = e.project(i, 0, 0),
    cx = e.project(i, 100, 0),
    cy = e.project(i, 0, -100);
  const wx = rot([1, 0, 0]),
    wy = rot([0, 1, 0]),
    wz = rot([0, 0, 1]);
  const gx = [cx[0] - o[0], cx[1] - o[1]],
    gy = [cy[0] - o[0], cy[1] - o[1]];
  // px por unidade: a coluna x ou y que menos se encurta na tela.
  const lx = Math.hypot(wx[0], wx[1]),
    ly = Math.hypot(wy[0], wy[1]);
  const f = lx >= ly ? Math.hypot(...gx) / 100 / (lx || 1) : Math.hypot(...gy) / 100 / (ly || 1);
  const dz = p[2] - (cam.depths?.[i] ?? 0);
  return [base[0] + f * wz[0] * dz, base[1] - f * wz[1] * dz];
}

// ───────────── Painel “Caminho da luz” ─────────────
let subscribed = null,
  unsubscribe = null,
  ready = false,
  panelKey = '';
function ensure() {
  if (!ready) {
    ready = true;
    $('opticsPlace').onclick = () => placeInBeam();
    $('opticsAim').onclick = () => startAim();
    $('opticsPath').onclick = (e) => {
      const id = e.target.closest('button')?.dataset.object;
      if (id && layerOf(id) >= 0) select('solid', layerOf(id), id);
    };
    stage.addEventListener('pointerdown', aimClick, true);
    requestAnimationFrame(frame);
  }
  const now = optics();
  if (now && now !== subscribed) {
    unsubscribe?.();
    subscribed = now;
    unsubscribe = now.onTrace(() => {
      syncOptics();
      marksKey = '';
    });
  }
}
const nameOf = (id) => objectOf(id)?.name || 'Peça';
function row(step, current, index) {
  const parts = [];
  if (step.angle != null && step.event !== 'emit' && step.event !== 'escape')
    parts.push('∠ ' + Math.round(step.angle * 10) / 10 + '°');
  if (step.distance != null && index > 0) parts.push(formatLength(step.distance));
  if (step.power != null) parts.push(formatPower(step.power));
  const title = step.object ? nameOf(step.object) : 'Espaço livre';
  const tag = document.createElement(step.object ? 'button' : 'div');
  tag.className = 'step' + (current ? ' current' : '');
  if (step.object) {
    tag.type = 'button';
    tag.dataset.object = step.object;
    if (current) tag.setAttribute('aria-current', 'true');
  }
  tag.innerHTML = '<b></b><em></em><small></small>';
  tag.children[0].textContent = title;
  tag.children[1].textContent = EVENTS[step.event] || step.event || '';
  tag.children[2].textContent = parts.join(' · ');
  return tag;
}
/** Atualiza o painel do objeto selecionado (chamado por syncInspector e a cada traçado). */
function syncOptics() {
  const o = chosenSolids().length === 1 ? chosenSolids()[0].o : null;
  const def = o && itemOf(o);
  const panel = $('optics');
  panel.hidden = !def?.optics;
  if (panel.hidden) {
    panelKey = '';
    return;
  }
  ensure();
  const result = optics()?.result(),
    main = mainOf(o.id);
  const aimable = AIMABLE.has(main?.type);
  $('opticsAim').hidden = !aimable;
  $('opticsAim').title =
    main?.type === 'source' ? 'Aponta o feixe para outra peça' : 'Gira para refletir a luz para outra peça';
  const groups = Object.entries(result?.paths || {})
    .filter(([source, steps]) => source === o.id || steps.some((s) => s.object === o.id))
    .slice(0, 3);
  const key = JSON.stringify([
    o.id,
    o.name,
    groups.map(([s, steps]) => [s, steps.map((t) => [t.object, t.event, t.angle, t.distance, t.power])]),
    Object.values(editor.layers.flatMap((l) => l.objects || []).map((x) => x.name)),
  ]);
  if (key === panelKey) return;
  panelKey = key;
  const list = $('opticsPath');
  list.replaceChildren();
  $('opticsEmpty').hidden = groups.length > 0;
  for (const [source, steps] of groups) {
    if (groups.length > 1) {
      const head = document.createElement('small');
      head.className = 'pathHead';
      head.textContent = 'Feixe de ' + nameOf(source);
      list.append(head);
    }
    steps.forEach((step, n) => list.append(row(step, step.object === o.id, n)));
  }
  list.querySelector('.current')?.scrollIntoView?.({ block: 'nearest' });
}

/** A cena tem alguma fonte de luz traçada? */
const sceneHasLight = () => Object.keys(optics()?.result().paths || {}).length > 0;

// ───────────── Colocar no feixe ─────────────
function selectedOptical() {
  const list = chosenSolids();
  if (list.length !== 1 || !isOptical(list[0].o)) return null;
  return list[0];
}
function placeInBeam() {
  const sel = selectedOptical();
  if (!sel) return false;
  const { i, o } = sel;
  if (!guard(o, i)) return true;
  editor.timeline.stop();
  const segments = optics()?.result().segments || [];
  const span = longestFreeSpan(segments, { exclude: (s) => s.source === o.id });
  if (!span) {
    feedback('Não há feixe livre. Ligue uma fonte de luz', true);
    return true;
  }
  const offset = sub(centerFor(o, i), toLab(o, i));
  placeAt(o, i, sub(span.point, offset));
  const main = mainOf(o.id);
  if (TRANSMISSION.has(main?.type)) o.turn = fine(perpendicularTurn(span.dir, o.turn, kitNormal(o, main)));
  else if (main && (main.type === 'mirror' || main.type === 'splitter')) {
    // A 45° do feixe: a luz desvia 90° para a esquerda, em vez de voltar pelo mesmo caminho.
    const d = span.dir,
      out = [-d[1], d[0], 0],
      n = [out[0] - d[0], out[1] - d[1], 0],
      size = Math.hypot(n[0], n[1]);
    o.turn = fine(turnFor(kitNormal(o, main), [n[0] / size, n[1] / size, 0]));
  }
  refresh();
  syncOptics();
  commit();
  feedback('No feixe · ' + o.name, true);
  return true;
}

// ───────────── Encaixe magnético ao arrastar ─────────────
let snapMark = null,
  snapped = false;
/** Prepara o encaixe de um arraste. Devolve null se a peça não encaixa (fonte, sem luz…). */
function beginSnap(o, i) {
  const main = mainOf(o.id);
  if (!main || !optics() || main.type === 'source') return null;
  const origin = toLab(o, i),
    center = centerOf(main);
  if (!center) return null;
  const offset = sub(center, origin),
    start = { turn: o.turn, lift: o.lift };
  // Segmentos congelados no início: o feixe não muda sob a peça enquanto ela é arrastada.
  const segments = usableSegments(optics().result().segments, center, o.id);
  const rotates = TRANSMISSION.has(main.type),
    kit = kitNormal(o, main);
  let prefer = null;
  snapped = false;
  return {
    update(off = false) {
      o.lift = start.lift;
      o.turn = start.turn;
      const now = add(toLab(o, i), offset);
      const hit = off ? null : snapToBeam(now, segments, SNAP_RADIUS, prefer);
      prefer = hit?.segment ?? null;
      if (hit) {
        placeAt(o, i, add(toLab(o, i), sub(hit.point, now)));
        if (rotates) o.turn = fine(perpendicularTurn(hit.dir, start.turn, kit));
        snapMark = { point: hit.point, at: performance.now() };
      } else snapMark = null;
      if (!!hit !== snapped) {
        snapped = !!hit;
        feedback(hit ? 'Encaixado no feixe' : '');
      }
    },
    reset() {
      o.lift = start.lift;
      o.turn = start.turn;
      snapMark = null;
      snapped = false;
    },
  };
}

// ───────────── Mandar a luz para… ─────────────
let aiming = null;
const isAiming = () => !!aiming;
function startAim() {
  const sel = selectedOptical();
  if (!sel || !AIMABLE.has(mainOf(sel.o.id)?.type)) return false;
  if (!guard(sel.o, sel.i)) return true;
  aiming = sel;
  stage.classList.add('aiming');
  feedback('Clique na peça que deve receber a luz · Esc cancela');
  syncHint();
  return true;
}
function cancelAim() {
  if (!aiming) return false;
  aiming = null;
  stage.classList.remove('aiming');
  feedback('');
  syncHint();
  return true;
}
function targetPoint(o) {
  const i = layerOf(o.id);
  return isOptical(o) && mainOf(o.id) ? centerOf(mainOf(o.id)) : add(toLab(o, i), [0, 0, (AXIS * o.size3) / 80]);
}
/** Gira `o` para que a luz saia (ou seja refletida) rumo a `target`. Devolve texto de erro ou ''. */
function aimAt(o, i, target) {
  const main = mainOf(o.id),
    to = targetPoint(target);
  let dir;
  if (main.type === 'source') {
    dir = sub(to, centerOf(main));
  } else {
    const hits = (optics().lightOf(o.id)?.hits[main.element] || []).slice().sort((a, b) => b.power - a.power);
    if (!hits.length) return 'Nenhuma luz chega a ' + o.name + '. Use Colocar no feixe';
    dir = mirrorNormal(hits[0].dir, hits[0].point, to);
  }
  const { turn, bank } = anglesForNormal(kitNormal(o, main), dir);
  o.turn = fine(turn);
  o.bank = fine(bank);
  o.lean = 0;
  return '';
}
function aimClick(e) {
  if (!aiming) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  if (e.button !== 0) return void cancelAim();
  const { i, o } = aiming;
  const under = editor.engine.targets(e).find((t) => t.kind === 'solid' && t.id !== o.id);
  if (!under) return void cancelAim();
  const error = aimAt(o, i, under.o);
  cancelAim();
  if (error) return feedback(error, true);
  refresh();
  select('solid', i, o.id);
  commit();
  feedback('Luz de ' + o.name + ' → ' + under.o.name, true);
}

// ───────────── Rotação fina com [ e ] ─────────────
let rotated = false;
/** `clockwise` gira no sentido horário visto de cima. Devolve true se havia objeto selecionado. */
function rotateSelection(clockwise, small) {
  const list = chosenSolids();
  if (!list.length) return false;
  const free = list.filter(({ i, o }) => !isLocked(o, editor.layers[i]) && editor.layers[i].motion?.body !== o.id);
  if (!free.length) return !!feedback('Bloqueado. Use L para desbloquear', true) || true;
  editor.timeline.stop();
  const step = (small ? 0.1 : 1) * (clockwise ? 1 : -1);
  for (const { o } of free) o.turn = wrap(Math.round((o.turn + step) * 10) / 10);
  rotated = true;
  refresh();
  return true;
}
// Uma tecla mantida pressionada vira um único passo do Desfazer.
function endRotate() {
  if (!rotated) return;
  rotated = false;
  commit();
}

// ───────────── Leitura do feixe ao passar o mouse ─────────────
function beamTip(e) {
  const segments = optics()?.result().segments;
  if (!segments?.length) return null;
  const box = stage.getBoundingClientRect(),
    x = e.clientX - box.left,
    y = e.clientY - box.top;
  let best = null;
  for (const s of segments) {
    const [ax, ay] = screenOf(s.a),
      [bx, by] = screenOf(s.b),
      dx = bx - ax,
      dy = by - ay,
      len2 = dx * dx + dy * dy;
    const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
    const d = Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
    if (d < 7 && (!best || d < best.d)) best = { d, s };
  }
  if (!best) return null;
  const { wavelength, power } = best.s;
  return (typeof wavelength === 'number' ? Math.round(wavelength) + ' nm' : 'luz branca') + ' · ' + formatPower(power);
}

// ───────────── Marcas de ângulo (normal e arco) e guia do encaixe ─────────────
let marksKey = '';
const fmt = (n) => Math.round(n * 10) / 10;
function frame() {
  requestAnimationFrame(frame);
  const svg = $('opticsMarks');
  if (!svg || !$('studio').open) return;
  if (snapMark && performance.now() - snapMark.at > 350) snapMark = null;
  let html = '';
  const sel = optics() && !editor.editing && selectedOptical();
  if (sel) html += angleMarks(sel.o);
  if (snapMark) {
    const [x, y] = screenOf(snapMark.point);
    html += `<circle class="snap" cx="${fmt(x)}" cy="${fmt(y)}" r="10"/><circle class="snapDot" cx="${fmt(x)}" cy="${fmt(y)}" r="2.5"/>`;
  }
  if (html !== marksKey) {
    marksKey = html;
    svg.innerHTML = html;
  }
}
function angleMarks(o) {
  const main = mainOf(o.id),
    n = normalOf(main);
  if (!n || main.type === 'source') return '';
  const unit = (v) => {
    const l = Math.hypot(...v) || 1;
    return v.map((c) => c / l);
  };
  let out = '';
  const hits = Object.values(optics().lightOf(o.id)?.hits || {})
    .flat()
    .filter((h) => h.point && h.dir)
    .slice(0, 4);
  for (const h of hits) {
    const d = unit(h.dir);
    // A normal aponta para o lado de onde a luz chega.
    const side = d[0] * n[0] + d[1] * n[1] + d[2] * n[2] > 0 ? -1 : 1,
      nn = unit(n).map((c) => c * side);
    const line = [-30, 36].map((k) => nn.map((c, a) => h.point[a] + c * k));
    const arc = arcPoints(
      h.point,
      nn,
      d.map((c) => -c),
      22,
    );
    const angle = h.angle ?? incidenceAngle(d, nn);
    const s = (p) => screenOf(p).map(fmt).join(',');
    const bis = unit(nn.map((c, a) => c - d[a]));
    const mid = screenOf(h.point.map((c, a) => c + bis[a] * 38));
    out += `<polyline class="normal" points="${line.map(s).join(' ')}"/><polyline class="arc" points="${arc.map(s).join(' ')}"/>`;
    out += `<text x="${fmt(mid[0])}" y="${fmt(mid[1])}">${fmt(angle).toLocaleString('pt-BR')}°</text>`;
  }
  return out;
}

export {
  aimAt,
  beginSnap,
  beamTip,
  cancelAim,
  endRotate,
  isAiming,
  isOptical,
  mainOf,
  placeInBeam,
  rotateSelection,
  sceneHasLight,
  screenOf,
  selectedOptical,
  startAim,
  syncOptics,
};
