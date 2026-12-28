import { itemOf, valuesOf } from '../../../../src/lib/cenas3d/catalog/index.js';
import { fit } from '../../../../src/lib/cenas3d/circuits/encaixe.js';
import { makeItem } from '../catalog/scenes.js';
import { $, stage } from '../core/dom.js';
import { commit } from '../core/history.js';
import { renderEditor } from '../core/render.js';
import { editor, isLocked } from '../core/state.js';
import { heightOf, widthOf } from '../layers/appearance.js';
import { addSolid, syncInspector } from '../objects/inspector.js';
import { feedback } from '../objects/transfer.js';
import { syncHint } from '../viewport/hint.js';

// Bancada de eletrônica no editor: controles da simulação, ferramenta "Ligar fio", encaixe de terminais
// no arraste e na protoboard, e aviso de ligação desfeita. O cálculo fica em src/lib/cenas3d/circuits (`editor.engine.circuits`).
const WIRE = 'elx-fio';
/** Alcance do encaixe no arraste (mm) e do clique em um terminal (px). */
const SNAP = 18,
  PICK = 22;
/** Mesma tolerância do connect. */
const TOUCH = 6;
const GRID = 25;
/** Passo da protoboard: a placa anda de furo em furo. */
const PITCH = 12.5;
/** Cores dos jumpers comuns; vermelho e preto ficam para as trilhas + e −. */
const JUMPERS = ['#eeb215', '#1f57c9', '#178a4c', '#e86a14', '#e8eaee'];

const circuits = () => editor.engine?.circuits;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const fine = (n) => Math.round(n * 100) / 100 + 0;
const objectOf = (id) => editor.layers.flatMap((l) => l.objects || []).find((o) => o.id === id);
const nameOf = (key) => {
  const at = key.lastIndexOf('.');
  return `${objectOf(key.slice(0, at))?.name || 'peça'} (${key.slice(at + 1)})`;
};

// ───────────── Protoboard ─────────────
/** O furo já tem um terminal dentro, fora os das peças em `skip`. */
const occupied = (all, skip = new Set()) => {
  const legs = all.filter((t) => !t.hole && t.strip && !skip.has(t.id));
  return (hole) => legs.some((t) => distance(t.point, hole.point) <= TOUCH);
};
/** Um terminal encaixado não recebe outro fio no mesmo furo: vale o furo livre mais perto na mesma tira. */
function freeHole(t) {
  if (!t.strip) return t;
  const all = circuits().terminals(),
    taken = occupied(all);
  if (t.hole && !taken(t)) return t;
  const free = all.filter((h) => h.hole && h.strip === t.strip && !taken(h));
  return free.sort((a, b) => distance(a.point, t.point) - distance(b.point, t.point))[0] ?? t;
}
/** Põe uma peça recém-criada em tiras livres da protoboard, perto do meio. Sem placa ou sem vaga, não mexe. */
function plugNew(o, i) {
  const def = itemOf(o);
  if (!def?.circuit || def.board || def.bench || o.fixture === WIRE || !circuits()) return false;
  const all = circuits().terminals(),
    holes = all.filter((t) => t.hole);
  if (!holes.length) return false;
  const legs = all.filter((t) => !t.hole && t.strip);
  const used = new Set(legs.map((t) => t.strip));
  const mean = (k) => holes.reduce((sum, h) => sum + h.point[k], 0) / holes.length;
  const lift = editor.engine.optics.layerToLab({ x: o.x, y: o.y, lift: o.lift }, i)[2],
    s = (o.size3 || 80) / 80,
    local = Object.values(def.circuit(valuesOf(o), o).terminals),
    origin = [mean(0), mean(1), lift];
  const by = fit(
    local.map((p) => [0, 1, 2].map((k) => origin[k] + p[k] * s)),
    holes,
    {
      reach: 600,
      // Folga em volta dos vizinhos, para os corpos não se atravessarem.
      free: (h) =>
        !used.has(h.strip) &&
        !legs.some((t) => Math.abs(t.point[0] - h.point[0]) < 20 && Math.abs(t.point[1] - h.point[1]) < 30),
    },
  );
  if (!by) return false;
  const at = editor.engine.optics.labToLayer(
    [0, 1, 2].map((k) => origin[k] + by[k]),
    i,
  );
  Object.assign(o, { x: fine(at.x), y: fine(at.y), lift: fine(at.lift) });
  return true;
}

/** Folga entre os corpos de duas peças (mm). */
const GAP = 12;
/**
 * Peça nova que não foi para a protoboard: se cair em cima de outra (bornes e furos encobertos não recebem
 * fio), vai para a vaga livre mais perto, de preferência atrás, para não tapar a montagem.
 */
function clearSpot(o, i) {
  const def = itemOf(o),
    api = circuits();
  if (!def?.circuit || o.fixture === WIRE || !api) return;
  const own = api.footprint(o.id);
  if (!own) return;
  const others = editor.layers
    .flatMap((l) => l.objects || [])
    .filter((other) => other.id !== o.id && !other.hidden && other.fixture !== WIRE && itemOf(other)?.circuit)
    .map((other) => api.footprint(other.id))
    .filter(Boolean);
  const free = (dx, dy) =>
    others.every(
      ([x0, y0, x1, y1]) =>
        own[0] + dx > x1 + GAP || own[2] + dx < x0 - GAP || own[1] + dy > y1 + GAP || own[3] + dy < y0 - GAP,
    );
  const l = editor.layers[i];
  if (!free(0, 0)) {
    let best = null;
    for (let dx = -900; dx <= 900; dx += GRID)
      for (let dy = -600; dy <= 600; dy += GRID) {
        // Na frente, o corpo do instrumento tapa a protoboard: só em último caso.
        const cost = Math.hypot(dx, dy) + (dy < 0 ? 1000 : 0);
        if (best && cost >= best.cost) continue;
        const inside = Math.abs(o.x + dx / widthOf(l)) <= 450 && Math.abs(o.y - dy / heightOf(l)) <= 450;
        if (inside && free(dx, dy)) best = { cost, dx, dy };
      }
    if (best) {
      o.x = fine(o.x + best.dx / widthOf(l));
      o.y = fine(o.y - best.dy / heightOf(l));
    }
  }
  frameTerminals();
  syncInspector();
}
/** Afasta a câmera até as peças do circuito caberem na tela: fora dela não há onde clicar. */
function frameTerminals() {
  const margin = 24;
  const api = circuits();
  const hidden = () =>
    editor.layers
      .flatMap((l) => l.objects || [])
      .filter((o) => !o.hidden && o.fixture !== WIRE && itemOf(o)?.circuit)
      .map((o) => api.footprint(o.id))
      .filter(Boolean)
      // Os bornes ficam na frente (y menor) e na altura do tampo.
      .some(([x0, y0, x1]) =>
        [x0, x1].some((x) => {
          const [sx, sy] = editor.engine.optics.screenOf([x, y0, 4]);
          return (
            sx < margin || sy < margin || sx > stage.clientWidth - margin || sy > stage.clientHeight - 3 * margin
          );
        }),
      );
  editor.timeline.update();
  renderEditor();
  while (editor.view[3] > 40 && hidden()) {
    editor.view[3] = Math.max(40, Math.round(editor.view[3] * 0.92));
    editor.timeline.update();
    renderEditor();
  }
}

// ───────────── Ligar fio ─────────────
let wiring = false,
  first = null,
  lit = null; // tira destacada
const isWiring = () => wiring;
function startWire() {
  if (!itemOf({ fixture: WIRE })) return feedback('A peça de fio não está no catálogo', true);
  editor.timeline.stop();
  wiring = true;
  first = lit = null;
  stage.classList.add('wiring');
  $('wireTool').setAttribute('aria-pressed', 'true');
  circuits().mark('todos');
  feedback(circuits().terminals().length ? 'Clique no primeiro terminal' : 'Adicione peças de eletrônica antes', true);
  syncHint();
}
function cancelWire() {
  if (!wiring) return false;
  wiring = false;
  first = lit = null;
  stage.classList.remove('wiring');
  $('wireTool').setAttribute('aria-pressed', 'false');
  circuits()?.mark('livres');
  feedback('');
  syncHint();
  return true;
}
/** Terminal ou furo mais próximo do cursor. No mesmo ponto, o de uma peça vale mais que o de um fio ou furo. */
function terminalAt(e) {
  const box = stage.getBoundingClientRect(),
    x = e.clientX - box.left,
    y = e.clientY - box.top;
  let best = null;
  for (const t of circuits().terminals()) {
    const [sx, sy] = editor.engine.optics.screenOf(t.point),
      d = Math.hypot(x - sx, y - sy) + (t.wire ? 0.5 : 0) + (t.hole ? 0.25 : 0);
    if (d < PICK && (!best || d < best.d)) best = { d, t };
  }
  return best?.t ?? null;
}
/** Faixa de um parâmetro do fio, como declarada no catálogo. */
const range = (key) => {
  const p = itemOf({ fixture: WIRE })?.params?.find((p) => p.key === key);
  return [p?.min ?? -Infinity, p?.max ?? Infinity];
};
const clamp = (n, [min, max]) => Math.max(min, Math.min(max, n));
const layerIndexOf = (id) => editor.layers.findIndex((l) => l.objects?.some((o) => o.id === id));
/** Cria o fio entre dois terminais: a ponta `a` no primeiro, `dx`/`dy` até o segundo. */
function addWire(a, b) {
  const i = layerIndexOf(a.id);
  if (i < 0) return;
  if (Math.abs(a.point[2] - b.point[2]) > TOUCH)
    return feedback('Os terminais estão em alturas diferentes: nivele as peças', true);
  const l = editor.layers[i],
    from = editor.engine.optics.labToLayer(a.point, i),
    to = editor.engine.optics.labToLayer(b.point, i);
  const dx = fine((to.x - from.x) * widthOf(l)),
    dy = fine(-(to.y - from.y) * heightOf(l));
  const [minX, maxX] = range('dx'),
    [minY, maxY] = range('dy');
  if (dx < minX || dx > maxX || dy < minY || dy > maxY)
    return feedback(`Terminais longe demais para um fio só (até ${maxX} mm): ligue em dois trechos`, true);
  const rail = [a, b].map((t) => (t.hole ? t.name[0] : ''));
  const count = (l.objects || []).filter((o) => o.fixture === WIRE).length;
  const wire = makeItem(WIRE, {
    color: rail.includes('+') ? '#d42a25' : rail.includes('−') ? '#1b1d22' : JUMPERS[count % JUMPERS.length],
    x: fine(from.x),
    y: fine(-from.y),
    lift: fine(from.lift - 4),
    params: { dx, dy },
  });
  editor.layerIndex = i;
  addSolid(wire);
  feedback(`Fio: ${nameOf(a.key)} → ${nameOf(b.key)}`, true);
}
function wireClick(e) {
  if (!wiring || !e.target.matches('#viewport')) return;
  if (e.button === 2) {
    e.stopImmediatePropagation();
    return void cancelWire();
  }
  if (e.button !== 0) return;
  const t = terminalAt(e);
  // Fora de um terminal, o arraste continua girando a vista.
  if (!t) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  if (!first) {
    first = freeHole(t);
    circuits().mark('todos', first.key, first.strip);
    return feedback('Agora clique no segundo terminal · Esc encerra');
  }
  const start = circuits()
    .terminals()
    .find((other) => other.key === first.key);
  first = lit = null;
  circuits().mark('todos');
  if (!start || start.key === t.key) return feedback('Terminal desmarcado', true);
  if (start.strip && start.strip === t.strip) return feedback('Mesma fileira da protoboard: já estão ligados', true);
  if (distance(start.point, t.point) <= TOUCH) return feedback('Esses terminais já estão ligados', true);
  addWire(start, freeHole(t));
}
/** Com a ferramenta de fio, a tira sob o cursor acende. */
function wireHover(e) {
  if (!wiring || e.buttons || !e.target.matches('#viewport')) return;
  const strip = terminalAt(e)?.strip ?? null;
  if (strip === lit) return;
  lit = strip;
  circuits().mark('todos', first?.key, lit);
}

// ───────────── Encaixe e o que acompanha o arraste ─────────────
/** Prepara o arraste de uma peça de circuito; null para as demais. */
function beginPlug(o, i) {
  const def = itemOf(o);
  if (!def?.circuit || !circuits()) return null;
  const layer = editor.layers[i],
    all = circuits().terminals(),
    mine = all.filter((t) => t.id === o.id);
  if (!mine.length) return null;
  const toLab = (p) => editor.engine.optics.layerToLab(p, i);
  const start = { x: o.x, y: o.y, lift: o.lift },
    origin = toLab(start);
  // O que vai junto: os fios presos à peça e, movendo a protoboard, tudo o que está encaixado nela.
  const followers = [];
  const onBoard = (t) => t.strip?.startsWith(o.id + ':');
  for (const w of layer.objects || []) {
    if (w.id === o.id || isLocked(w, layer) || (o.fixture === WIRE && !def.board)) continue;
    const own = all.filter((t) => t.id === w.id);
    if (w.fixture === WIRE) {
      const ends = own.filter((t) =>
        def.board ? onBoard(t) : !t.strip && mine.some((m) => distance(m.point, t.point) <= TOUCH),
      );
      if (ends.length) followers.push({ w, ends: ends.map((t) => t.name), x: w.x, y: w.y, params: w.params });
    } else if (def.board && own.some(onBoard)) followers.push({ w, x: w.x, y: w.y });
  }
  const moving = new Set([o.id, ...followers.map((f) => f.w.id)]),
    others = all.filter((t) => !moving.has(t.id)),
    targets = others.filter((t) => !t.hole),
    holes = def.board || def.bench ? [] : others.filter((t) => t.hole),
    taken = occupied(all, moving);
  function move(o2, x, y) {
    o2.x = Math.max(-450, Math.min(450, fine(x)));
    o2.y = Math.max(-450, Math.min(450, fine(y)));
  }
  function follow(delta) {
    const w2 = widthOf(layer),
      h2 = heightOf(layer);
    for (const f of followers) {
      if (!f.ends) {
        move(f.w, f.x + delta[0] / w2, f.y - delta[1] / h2);
        continue;
      }
      // Deslocamento no laboratório → eixos do kit do fio (desfaz o giro e o tamanho).
      const a = (f.w.turn * Math.PI) / 180,
        s = (f.w.size3 || 80) / 80,
        kx = (delta[0] * Math.cos(a) - delta[1] * Math.sin(a)) / s,
        ky = (delta[0] * Math.sin(a) + delta[1] * Math.cos(a)) / s;
      const v = valuesOf({ fixture: WIRE, params: f.params });
      let { dx, dy } = v;
      let x = f.x,
        y = f.y;
      if (f.ends.includes('a')) {
        x += delta[0] / w2;
        y -= delta[1] / h2;
        dx -= kx;
        dy -= ky;
      }
      if (f.ends.includes('b')) {
        dx += kx;
        dy += ky;
      }
      move(f.w, x, y);
      // Além do alcance do fio a ligação se desfaz (e o aviso aparece).
      f.w.params = { ...v, dx: fine(clamp(dx, range('dx'))), dy: fine(clamp(dy, range('dy'))) };
      editor.engine.refreshItem(f.w.id);
    }
  }
  function restore() {
    for (const f of followers) {
      f.w.x = f.x;
      f.w.y = f.y;
      if (!f.ends) continue;
      f.w.params = f.params;
      editor.engine.refreshItem(f.w.id);
    }
  }
  return {
    update(off = false) {
      o.lift = start.lift;
      const now = toLab({ x: o.x, y: o.y, lift: o.lift }),
        moved = [now[0] - origin[0], now[1] - origin[1], now[2] - origin[2]];
      if (off) return restore();
      const at = (t) => [t.point[0] + moved[0], t.point[1] + moved[1], t.point[2] + moved[2]];
      let by = null;
      if (def.board) by = [0, 1].map((k) => Math.round(moved[k] / PITCH) * PITCH - moved[k]);
      else if (holes.length) {
        const points = mine.map(at);
        by = fit(points, holes, { taken });
        // Fio com pontas que não casam com os furos: ao menos a primeira entra.
        if (!by && o.fixture === WIRE) by = fit(points.slice(0, 1), holes, { taken });
        if (by) o.lift = fine(o.lift + by[2]);
      }
      if (!by) {
        let best = null;
        for (const m of mine)
          for (const t of targets) {
            const d = distance(at(m), t.point);
            if (d < SNAP && (!best || d < best.d)) best = { d, by: [t.point[0] - at(m)[0], t.point[1] - at(m)[1]] };
          }
        // Sem terminal por perto, o primeiro terminal cai na grade de 25 mm.
        const p = at(mine[0]);
        by = best?.by ?? [Math.round(p[0] / GRID) * GRID - p[0], Math.round(p[1] / GRID) * GRID - p[1]];
      }
      move(o, o.x + by[0] / widthOf(layer), o.y - by[1] / heightOf(layer));
      const end = toLab({ x: o.x, y: o.y, lift: o.lift });
      follow([end[0] - origin[0], end[1] - origin[1]]);
    },
    reset() {
      move(o, start.x, start.y);
      o.lift = start.lift;
      restore();
    },
  };
}

// ───────────── Aviso de ligação desfeita ─────────────
let pairs = new Map(), // 'a|b' → [a, b]
  pending = 0,
  pressed = false;
const pieceOf = (key) => key.slice(0, key.lastIndexOf('.'));
function currentPairs() {
  const out = new Map();
  for (const group of circuits().links()) {
    const sorted = [...group].sort();
    for (let i = 0; i < sorted.length; i++)
      for (let j = i + 1; j < sorted.length; j++) out.set(sorted[i] + '|' + sorted[j], [sorted[i], sorted[j]]);
  }
  return out;
}
function checkLinks() {
  pending = 0;
  // Durante o arraste as ligações ainda podem voltar.
  if (pressed) return void (pending = setTimeout(checkLinks, 250));
  const now = currentPairs(),
    present = new Set(
      circuits()
        .terminals()
        .map((t) => t.key),
    );
  const lost = [...pairs].filter(([k, [a, b]]) => !now.has(k) && present.has(a) && present.has(b));
  pairs = now;
  if (!lost.length) return;
  const [a, b] = lost[0][1];
  const more = lost.length > 1 ? ` e mais ${lost.length - 1}` : '';
  feedback(`Ligação desfeita: ${nameOf(a)} – ${nameOf(b)}${more}. Desfazer (Ctrl Z) recupera`, true);
}

// ───────────── Barra da simulação ─────────────
function syncBar() {
  const info = circuits().info();
  const bar = $('simBar');
  bar.hidden = !info.count;
  if (!info.count) return;
  const run = $('simRun');
  run.textContent = circuits().paused ? 'Continuar' : 'Pausar';
  const time = info.t < 1 ? `${fine(info.t * 1000)} ms` : `${fine(info.t)} s`;
  const speed = info.speed >= 1 ? `${fine(info.speed)}×` : `1/${Math.round(1 / info.speed)}×`;
  const burnt = info.burnt.length,
    short = info.warnings.some((w) => w.type === 'short');
  const problem = info.error
    ? `Erro na simulação: ${info.error}`
    : burnt
      ? `${burnt} componente${burnt > 1 ? 's' : ''} queimado${burnt > 1 ? 's' : ''} · Reiniciar troca`
      : short
        ? 'Curto ou fonte no limite de corrente'
        : info.converged
          ? ''
          : 'Resultado instável';
  $('simStatus').textContent = `t = ${time} · ${speed}${info.auto ? ' (auto)' : ''}`;
  $('simSpeed').value = circuits().manual ?? '';
  $('simWarning').textContent = problem;
  $('simWarning').hidden = !problem;
}

function setupCircuits() {
  const bar = document.createElement('div');
  bar.id = 'simBar';
  bar.hidden = true;
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Simulação do circuito');
  bar.innerHTML = `<button id="wireTool" type="button" aria-pressed="false">Ligar fio</button>
    <button id="simRun" type="button">Pausar</button><button id="simReset" type="button">Reiniciar</button>
    <label>Velocidade <select id="simSpeed" aria-label="Velocidade da simulação">
      <option value="" selected>Automática</option><option value="1">Tempo real (1×)</option>
      <option value="0.1">1/10</option><option value="0.01">1/100</option><option value="0.001">1/1.000</option>
      <option value="0.0001">1/10.000</option><option value="0.00001">1/100.000</option>
    </select></label>
    <output id="simStatus"></output><span id="simWarning" role="status" hidden></span>`;
  stage.append(bar);
  // A barra não gira a vista nem muda o zoom.
  for (const type of ['pointerdown', 'pointerup', 'wheel', 'dblclick'])
    bar.addEventListener(type, (e) => e.stopPropagation());
  $('wireTool').onclick = () => (wiring ? cancelWire() : startWire());
  $('simRun').onclick = () => {
    circuits().paused = !circuits().paused;
    syncBar();
  };
  $('simReset').onclick = () => {
    circuits().reset();
    feedback('Simulação reiniciada', true);
  };
  $('simSpeed').onchange = (e) => (circuits().manual = +e.target.value || null);

  // Atalho no menu Adicionar, na aba Eletrônica.
  const panel = $('add-eletronica');
  if (panel) {
    const tool = document.createElement('button');
    tool.id = 'addWireTool';
    tool.dataset.words = 'ligar fio conectar terminais cabo eletronica';
    tool.innerHTML = '<span><b>Ligar fio</b><small>Clique em um terminal e depois em outro</small></span>';
    tool.onclick = startWire;
    panel.prepend(tool);
  }

  stage.addEventListener('pointerdown', wireClick, true);
  stage.addEventListener('pointermove', wireHover);
  window.addEventListener('pointerdown', () => (pressed = true), true);
  for (const type of ['pointerup', 'pointercancel', 'blur'])
    window.addEventListener(type, () => (pressed = false), true);
  let barAt = 0;
  circuits().onFrame(() => {
    if (performance.now() - barAt > 200 || circuits().paused || $('simBar').hidden) {
      barAt = performance.now();
      syncBar();
    }
    if (!pending) pending = setTimeout(checkLinks, 300);
  });
}

export { beginPlug, cancelWire, clearSpot, isWiring, plugNew, setupCircuits, startWire };
