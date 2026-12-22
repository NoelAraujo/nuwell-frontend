// Nuwell — Protótipo consolidado: Padrão Livre → Alt+L (Caminho 1)

// Catálogo real de 22 blocos do Nuwell agrupados por família (escalável para 50+ blocos)
const CATALOG = [
  // Texto & Estrutura
  { type: 'titulo', label: 'Título', cat: 'texto', icon: 'H', desc: 'Título e subtítulo do assunto' },
  { type: 'texto', label: 'Texto', cat: 'texto', icon: '¶', desc: 'Parágrafo corrido' },
  { type: 'lista', label: 'Lista', cat: 'texto', icon: '≡', desc: 'Itens em lista com título' },
  { type: 'citacao', label: 'Citação', cat: 'texto', icon: '“', desc: 'Frase editorial com fonte' },
  { type: 'caixa', label: 'Caixa', cat: 'texto', icon: '▢', desc: 'Conteúdo em caixa de destaque' },
  { type: 'indicador', label: 'Indicador', cat: 'texto', icon: '#', desc: 'Número em destaque com legenda' },
  // Ciência & Código
  { type: 'equacao', label: 'Equação', cat: 'ciencia', icon: '∑', desc: 'Fórmula em LaTeX e legenda' },
  { type: 'codigo', label: 'Código', cat: 'ciencia', icon: '</>', desc: 'Código literal e linguagem' },
  { type: 'tabela', label: 'Tabela', cat: 'ciencia', icon: '⊞', desc: 'Cabeçalhos e linhas de células' },
  { type: 'grafos', label: 'Grafos', cat: 'ciencia', icon: '◎', desc: 'Vértices e arestas passo a passo' },
  // Mídia & Visual
  { type: 'figura', label: 'Figura', cat: 'midia', icon: '🖼', desc: 'Imagem com legenda' },
  { type: 'video', label: 'Vídeo', cat: 'midia', icon: '▶', desc: 'Vídeo local ou incorporado' },
  { type: 'dinamico', label: 'Fundo dinâmico', cat: 'midia', icon: '✦', desc: 'Gradientes animados com texto' },
  { type: 'vazado', label: 'Texto vazado', cat: 'midia', icon: 'A', desc: 'Texto recortado sobre fundo' },
  { type: 'comparacao', label: 'Comparação', cat: 'midia', icon: '◧', desc: 'Duas imagens com revelação' },
  { type: 'dispositivo', label: 'Dispositivo', cat: 'midia', icon: '💻', desc: 'Celular, tablet ou notebook' },
  // 3D & Diagramas
  { type: 'cena3d', label: 'Cena 3D', cat: '3d', icon: '⬡', desc: 'Cena 3D didática com etapas' },
  { type: 'objeto3d', label: 'Objeto 3D', cat: '3d', icon: '⬢', desc: 'Modelo GLB com câmera e rótulos' },
  { type: 'formas', label: 'Formas', cat: '3d', icon: '△', desc: 'Diagramas que se transformam' },
  // Aula & Tempo
  { type: 'atividade', label: 'Atividade', cat: 'aula', icon: '?', desc: 'Quiz ou votação ao vivo' },
  { type: 'timeline', label: 'Linha do tempo', cat: 'aula', icon: '⋯', desc: 'Eventos em ordem cronológica' },
  { type: 'relogio', label: 'Cronômetro', cat: 'aula', icon: '⏱', desc: 'Relógio ou timer regressivo' },
];

const CATEGORIES = [
  { key: 'todos', label: 'Todos (22)' },
  { key: 'texto', label: 'Texto' },
  { key: 'ciencia', label: 'Ciência' },
  { key: 'midia', label: 'Mídia' },
  { key: '3d', label: '3D' },
  { key: 'aula', label: 'Aula' },
];

const CATALOG_MAP = new Map(CATALOG.map((item) => [item.type, item]));
const TEXT_LIKE_TYPES = new Set(['titulo', 'texto', 'lista', 'citacao', 'caixa', 'equacao', 'codigo', 'indicador']);

// Top 4 (recomendados pelo termômetro do slide) + 4 layouts extras sob demanda no expansor
const DOCK_PRESETS = [
  { key: 'infer', label: 'Rascunho', top4: true, mini: 'grid-template-columns:1.3fr 1fr;grid-template-rows:1fr 2fr;' },
  { key: 'split64', label: 'Editorial 6:4', top4: true, mini: 'grid-template-columns:1.5fr 1fr;grid-template-rows:1fr 2fr;' },
  { key: 'bento', label: 'Bento', top4: true, mini: 'grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;' },
  { key: 'coluna', label: 'Coluna', top4: true, mini: 'grid-template-columns:1fr;grid-template-rows:1fr 1fr 1fr;' },
  { key: 'split46', label: 'Invertido 4:6', top4: false, mini: 'grid-template-columns:1fr 1.5fr;grid-template-rows:1fr 2fr;' },
  { key: 'cols3', label: '3 Colunas', top4: false, mini: 'grid-template-columns:1fr 1fr 1fr;grid-template-rows:1fr 2fr;' },
  { key: 'heroTop', label: 'Destaque', top4: false, mini: 'grid-template-columns:1fr 1fr;grid-template-rows:1.6fr 1fr;' },
  { key: 'sidebar', label: 'Lateral 3:7', top4: false, mini: 'grid-template-columns:0.8fr 1.8fr;grid-template-rows:1fr 1fr;' },
];

const stageEl = document.getElementById('slide-stage');
const toolbarEl = document.getElementById('stage-toolbar');
const statusEl = document.getElementById('stage-status');
const drawerEl = document.getElementById('catalog-drawer');
const paletteEl = document.getElementById('palette-popover');
const armedCursorEl = document.getElementById('armed-cursor');

let idSeq = 10;
let boxes = [];
let freeSnapshot = null;
let isStructured = false;
let dockOpen = false;
let dockExpanded = false;
let dockPresetIdx = 0;
let selectedId = null;
let multiSelected = new Set();
let cutTarget = null; // null | { id: string, axis: 'vertical' | 'horizontal' }
let cleanPreview = false;

// Estado da Paleta Escalável + Ferramenta Armada ("escolhe → desenha") + Catálogo Lateral
let drawerOpen = false;
let armedType = null; // BlockType armado no cursor para desenhar
let recentTypes = ['figura', 'dinamico', 'equacao', 'cena3d'];
let paletteState = { open: false, query: '', cat: 'todos', onSelect: null };
let drawerQuery = '';
let drawerCat = 'todos';

// ── Toast & Slash Menu ───────────────────────────────────────────────────
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2200);
}

function recordRecent(type) {
  recentTypes = [type, ...recentTypes.filter((t) => t !== type)].slice(0, 4);
}

function setArmedType(type) {
  armedType = type;
  if (type) {
    const info = CATALOG_MAP.get(type);
    armedCursorEl.textContent = `${info?.icon || '+'} ${info?.label || type} · arraste ou clique (Esc sai)`;
    armedCursorEl.classList.remove('is-hidden');
    showToast(`Ferramenta armada: ${info?.label || type} — desenhe a área no slide!`);
  } else {
    armedCursorEl.classList.add('is-hidden');
  }
  document.getElementById('canvas')?.classList.toggle('is-armed', Boolean(type));
  renderDrawer();
}

function buildCatalogHtml(query, cat, showRecents) {
  const q = query.trim().toLowerCase();
  const filtered = CATALOG.filter((item) => {
    const matchCat = cat === 'todos' || item.cat === cat;
    const matchQuery = !q || item.label.toLowerCase().includes(q) || item.desc.toLowerCase().includes(q) || item.type.includes(q);
    return matchCat && matchQuery;
  });

  const renderCard = (item) => `
    <button type="button" class="cat-item ${armedType === item.type ? 'is-armed' : ''}" data-pick="${item.type}" draggable="true">
      <span class="cat-icon">${item.icon}</span>
      <span class="cat-meta">
        <strong>${item.label}</strong>
        <small>${item.desc}</small>
      </span>
    </button>
  `;

  const recentsHtml =
    showRecents && !q && cat === 'todos'
      ? `
      <div>
        <div class="cat-section-title">Recentes</div>
        <div class="cat-grid">${recentTypes
          .map((t) => CATALOG_MAP.get(t))
          .filter(Boolean)
          .map(renderCard)
          .join('')}</div>
      </div>
    `
      : '';

  return `
    <div class="cat-search-wrap">
      <input type="text" class="cat-search" placeholder="Buscar entre ${CATALOG.length} blocos (ex: 3d, grafo, vídeo)..." value="${escapeHtml(query)}" />
    </div>
    <div class="cat-tabs">
      ${CATEGORIES.map(
        (c) => `<button type="button" class="cat-tab ${cat === c.key ? 'is-active' : ''}" data-cat="${c.key}">${c.label}</button>`
      ).join('')}
    </div>
    <div class="cat-scroll">
      ${recentsHtml}
      <div>
        <div class="cat-section-title">${q ? `Resultados (${filtered.length})` : CATEGORIES.find((c) => c.key === cat)?.label || 'Blocos'}</div>
        <div class="cat-grid">
          ${filtered.length ? filtered.map(renderCard).join('') : '<small style="color:var(--n-500);padding:6px;">Nenhum bloco encontrado.</small>'}
        </div>
      </div>
    </div>
  `;
}

function openPalette(anchorEl, onSelect) {
  const rect = anchorEl.getBoundingClientRect();
  paletteState = { open: true, query: '', cat: 'todos', onSelect };
  paletteEl.style.left = `${Math.min(window.innerWidth - 456, Math.max(12, rect.left))}px`;
  paletteEl.style.top = `${Math.min(window.innerHeight - 472, Math.max(12, rect.bottom + 6))}px`;
  paletteEl.classList.remove('is-hidden');
  renderPalette(true);
}

function renderPalette(focusSearch = false) {
  if (!paletteState.open) return;
  paletteEl.innerHTML = buildCatalogHtml(paletteState.query, paletteState.cat, true);
  const input = paletteEl.querySelector('.cat-search');
  if (focusSearch) {
    input.focus();
  } else {
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
  input.addEventListener('input', (e) => {
    paletteState.query = e.target.value;
    renderPalette(false);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closePalette();
    } else if (e.key === 'Enter') {
      const first = paletteEl.querySelector('[data-pick]');
      if (first) {
        e.preventDefault();
        const type = first.dataset.pick;
        const cb = paletteState.onSelect;
        closePalette();
        recordRecent(type);
        cb(type);
      }
    }
  });
  paletteEl.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      paletteState.cat = btn.dataset.cat;
      renderPalette(false);
    });
  });
  paletteEl.querySelectorAll('[data-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.pick;
      const cb = paletteState.onSelect;
      closePalette();
      recordRecent(type);
      cb(type);
    });
  });
}

function closePalette() {
  paletteState.open = false;
  paletteEl.classList.add('is-hidden');
}

function renderDrawer() {
  drawerEl.classList.toggle('is-hidden', !drawerOpen);
  if (!drawerOpen) return;
  drawerEl.innerHTML = buildCatalogHtml(drawerQuery, drawerCat, true);
  const input = drawerEl.querySelector('.cat-search');
  input.addEventListener('input', (e) => {
    drawerQuery = e.target.value;
    renderDrawer();
    const next = drawerEl.querySelector('.cat-search');
    next.focus();
    next.setSelectionRange(next.value.length, next.value.length);
  });
  drawerEl.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      drawerCat = btn.dataset.cat;
      renderDrawer();
    });
  });
  drawerEl.querySelectorAll('[data-pick]').forEach((btn) => {
    const type = btn.dataset.pick;
    btn.addEventListener('click', () => {
      recordRecent(type);
      setArmedType(armedType === type ? null : type);
    });
    btn.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('application/x-nuwell-block', type);
      e.dataTransfer.effectAllowed = 'copy';
    });
  });
}

// Compatibilidade com openSlashMenu existente
function openSlashMenu(anchorEl, onSelect) {
  openPalette(anchorEl, onSelect);
}

document.addEventListener('pointerdown', (e) => {
  if (paletteState.open && !paletteEl.contains(e.target)) closePalette();
});

document.addEventListener('pointermove', (e) => {
  if (armedType) {
    armedCursorEl.style.left = `${e.clientX}px`;
    armedCursorEl.style.top = `${e.clientY}px`;
  }
});

// ── Dados iniciais ───────────────────────────────────────────────────────
function defaultTextForType(type) {
  if (type === 'equacao') return 'E = mc²';
  if (type === 'codigo') return 'def score(q, d):\n    return dot(q, d)';
  if (type === 'lista') return '• Novo item';
  if (type === 'caixa') return 'Ponto-chave: destaque rápido para a audiência.';
  if (type === 'figura') return 'Figura 1 — Legenda da imagem';
  if (type === 'dinamico') return 'Superfície dinâmica interativa';
  return '';
}

function resetSlide() {
  freeSnapshot = null;
  isStructured = false;
  dockOpen = false;
  dockExpanded = false;
  dockPresetIdx = 0;
  selectedId = null;
  multiSelected = new Set();
  cutTarget = null;
  cleanPreview = false;
  boxes = [
    {
      id: 'b1',
      type: 'titulo',
      x: 4,
      y: 5,
      w: 64,
      h: 13,
      pinned: false,
      text: 'Regularização em Modelos Lineares',
    },
    {
      id: 'b2',
      type: 'texto',
      x: 4,
      y: 23,
      w: 42,
      h: 17,
      pinned: false,
      text: 'Penalizar a norma dos pesos reduz variância e melhora generalização em bases com alta dimensionalidade.',
    },
    {
      id: 'b3',
      type: 'lista',
      x: 4,
      y: 45,
      w: 42,
      h: 28,
      pinned: false,
      text: '• L2 (Ridge) encolhe coeficientes suavemente\n• L1 (Lasso) induz esparsidade exata\n• λ controla o equilíbrio viés-variância',
    },
    {
      id: 'b4',
      type: 'equacao',
      x: 52,
      y: 28,
      w: 43,
      h: 22,
      pinned: false,
      text: 'L(θ) = ∑ (yᵢ - ŷᵢ)² + λ‖θ‖²',
    },
    {
      id: 'b5',
      type: 'caixa',
      x: 56,
      y: 60,
      w: 36,
      h: 18,
      pinned: true,
      text: 'Normalizar as variáveis antes de aplicar λ garante penalização justa.',
    },
  ];
}

// ── Inferência Espacial & Layouts Alt+L ──────────────────────────────────
function groupVerticallyNear(items) {
  const unpinned = items.filter((b) => !b.pinned && b.type !== 'titulo');
  const visited = new Set();
  const clusters = [];

  const isNear = (a, b) => {
    const overlapX = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const minW = Math.min(a.w, b.w);
    if (minW <= 0 || overlapX / minW < 0.35) return false;
    const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
    return gapY >= -6 && gapY <= 11;
  };

  for (const box of unpinned) {
    if (visited.has(box.id)) continue;
    const group = [];
    const queue = [box];
    visited.add(box.id);
    while (queue.length) {
      const cur = queue.shift();
      group.push(cur);
      for (const other of unpinned) {
        if (!visited.has(other.id) && isNear(cur, other)) {
          visited.add(other.id);
          queue.push(other);
        }
      }
    }
    group.sort((a, b) => a.y - b.y);
    clusters.push(group);
  }
  return clusters;
}

function computeLayout(presetKey, sourceBoxes, onlyIds = null) {
  const result = sourceBoxes.map((b) => ({ ...b }));
  const map = new Map(result.map((b) => [b.id, b]));

  if (onlyIds && onlyIds.size >= 2) {
    const sel = result.filter((b) => onlyIds.has(b.id) && !b.pinned);
    if (sel.length < 2) return result;
    const minX = Math.min(...sel.map((b) => b.x));
    const minY = Math.min(...sel.map((b) => b.y));
    const maxR = Math.max(...sel.map((b) => b.x + b.w));
    const maxB = Math.max(...sel.map((b) => b.y + b.h));
    const spanW = Math.max(44, maxR - minX);
    const spanH = Math.max(30, maxB - minY);
    sel.sort((a, b) => a.x - b.x || a.y - b.y);
    const gap = 2.5;
    const colW = (spanW - gap * (sel.length - 1)) / sel.length;
    sel.forEach((b, idx) => {
      b.x = Math.min(96 - colW, minX + idx * (colW + gap));
      b.y = minY;
      b.w = colW;
      b.h = Math.min(spanH, Math.max(22, b.h));
    });
    return result;
  }

  const movable = result.filter((b) => !b.pinned);
  if (!movable.length) return result;

  const title = movable.find((b) => b.type === 'titulo' || (b.y < 14 && b.w > 45)) || null;
  const body = movable.filter((b) => b !== title);

  const padX = 4;
  const padTop = 4;
  const gapX = 3;
  const gapY = 3.5;
  let bodyTop = padTop;

  if (title) {
    const t = map.get(title.id);
    t.x = padX;
    t.y = padTop;
    t.w = 100 - padX * 2;
    t.h = 13;
    bodyTop = padTop + t.h + gapY;
  }

  const availH = 92 - bodyTop;
  const availW = 100 - padX * 2;
  if (!body.length) return result;

  if (presetKey === 'coluna') {
    const sorted = [...body].sort((a, b) => a.y - b.y || a.x - b.x);
    const itemH = Math.max(14, (availH - gapY * (sorted.length - 1)) / sorted.length);
    sorted.forEach((b, i) => {
      b.x = padX;
      b.y = bodyTop + i * (itemH + gapY);
      b.w = availW;
      b.h = itemH;
    });
    return result;
  }

  if (presetKey === 'bento') {
    const sorted = [...body].sort((a, b) => a.y - b.y || a.x - b.x);
    const cols = sorted.length === 1 ? 1 : 2;
    const rows = Math.ceil(sorted.length / cols);
    const cellW = (availW - gapX * (cols - 1)) / cols;
    const cellH = (availH - gapY * (rows - 1)) / rows;
    sorted.forEach((b, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const isLastSingle = idx === sorted.length - 1 && sorted.length % 2 === 1 && cols === 2;
      b.x = padX + c * (cellW + gapX);
      b.y = bodyTop + r * (cellH + gapY);
      b.w = isLastSingle ? availW : cellW;
      b.h = cellH;
    });
    return result;
  }

  if (presetKey === 'cols3') {
    const sorted = [...body].sort((a, b) => a.y - b.y || a.x - b.x);
    const cols = Math.min(3, Math.max(1, sorted.length));
    const rows = Math.ceil(sorted.length / cols);
    const cellW = (availW - gapX * (cols - 1)) / cols;
    const cellH = (availH - gapY * (rows - 1)) / rows;
    sorted.forEach((b, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      b.x = padX + c * (cellW + gapX);
      b.y = bodyTop + r * (cellH + gapY);
      b.w = cellW;
      b.h = cellH;
    });
    return result;
  }

  if (presetKey === 'heroTop') {
    const sorted = [...body].sort((a, b) => a.y - b.y || a.x - b.x);
    const hero = sorted[0];
    const rest = sorted.slice(1);
    const heroH = rest.length ? availH * 0.56 : availH;
    hero.x = padX;
    hero.y = bodyTop;
    hero.w = availW;
    hero.h = heroH;
    if (rest.length) {
      const subY = bodyTop + heroH + gapY;
      const subH = availH - heroH - gapY;
      const subW = (availW - gapX * (rest.length - 1)) / rest.length;
      rest.forEach((b, i) => {
        b.x = padX + i * (subW + gapX);
        b.y = subY;
        b.w = subW;
        b.h = subH;
      });
    }
    return result;
  }

  const clusters = groupVerticallyNear(body);
  const clusterMeta = clusters
    .map((group) => ({
      group,
      avgX: group.reduce((s, b) => s + b.x + b.w / 2, 0) / group.length,
    }))
    .sort((a, b) => a.avgX - b.avgX);

  const leftCol = [];
  const rightCol = [];

  if (presetKey === 'infer' && clusterMeta.length >= 2) {
    clusterMeta.forEach((cm) => {
      if (cm.avgX < 48) leftCol.push(...cm.group);
      else rightCol.push(...cm.group);
    });
    if (!leftCol.length) leftCol.push(...rightCol.splice(0, Math.ceil(rightCol.length / 2)));
    if (!rightCol.length) rightCol.push(...leftCol.splice(Math.ceil(leftCol.length / 2)));
  } else {
    clusterMeta.forEach((cm, idx) => {
      const hasVisual = cm.group.some((b) => ['equacao', 'codigo', 'figura', 'dinamico'].includes(b.type));
      if (hasVisual && idx > 0) rightCol.push(...cm.group);
      else if (leftCol.length <= rightCol.length) leftCol.push(...cm.group);
      else rightCol.push(...cm.group);
    });
    if (!rightCol.length && leftCol.length > 1) rightCol.push(leftCol.pop());
  }

  let leftRatio =
    presetKey === 'split64'
      ? 0.58
      : presetKey === 'split46'
        ? 0.42
        : presetKey === 'sidebar'
          ? 0.32
          : 0.5;
  if (presetKey === 'infer' && leftCol.length && rightCol.length) {
    const lw = Math.max(...leftCol.map((b) => b.w));
    const rw = Math.max(...rightCol.map((b) => b.w));
    leftRatio = Math.max(0.36, Math.min(0.64, lw / (lw + rw)));
  }

  const placeColumn = (items, colX, colW) => {
    if (!items.length) return;
    items.sort((a, b) => a.y - b.y);
    const itemH = Math.max(15, (availH - gapY * (items.length - 1)) / items.length);
    items.forEach((b, i) => {
      b.x = colX;
      b.y = bodyTop + i * (itemH + gapY);
      b.w = colW;
      b.h = itemH;
    });
  };

  if (rightCol.length) {
    const leftW = (availW - gapX) * leftRatio;
    const rightW = availW - gapX - leftW;
    placeColumn(leftCol, padX, leftW);
    placeColumn(rightCol, padX + leftW + gapX, rightW);
  } else {
    placeColumn(leftCol, padX, availW);
  }

  return result;
}

// ── Ações de Dock, Split & Merge ─────────────────────────────────────────
function openDock() {
  if (!freeSnapshot) freeSnapshot = boxes.map((b) => ({ ...b }));
  dockOpen = true;
  dockExpanded = false;
  dockPresetIdx = 0;

  if (multiSelected.size >= 2) {
    boxes = computeLayout('infer', freeSnapshot, multiSelected);
    isStructured = true;
    render(null, true);
    showToast(`${multiSelected.size} blocos selecionados alinhados!`);
    return;
  }

  boxes = computeLayout(DOCK_PRESETS[0].key, freeSnapshot);
  isStructured = true;
  render(null, true);
}

function previewPreset(idx) {
  if (!freeSnapshot) freeSnapshot = boxes.map((b) => ({ ...b }));
  dockPresetIdx = (idx + DOCK_PRESETS.length) % DOCK_PRESETS.length;
  boxes = computeLayout(DOCK_PRESETS[dockPresetIdx].key, freeSnapshot);
  isStructured = true;

  const canvas = document.getElementById('canvas');
  if (canvas) {
    boxes.forEach((box) => {
      const el = canvas.querySelector(`[data-id="${box.id}"]`);
      if (!el) return;
      el.classList.add('is-morphing');
      el.classList.toggle('is-near-top', box.y < 10);
      el.style.left = `${box.x}%`;
      el.style.top = `${box.y}%`;
      el.style.width = `${box.w}%`;
      el.style.minHeight = `${box.h}%`;
    });
  }
  document.querySelectorAll('.dock-btn').forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.dataset.presetIdx) === dockPresetIdx);
  });
  updateNdjsonStatus();
}

function confirmDock() {
  dockOpen = false;
  dockExpanded = false;
  isStructured = true;
  render();
  showToast(`Layout "${DOCK_PRESETS[dockPresetIdx].label}" aplicado! (Alt+Shift+L volta ao livre)`);
}

function revertToFree() {
  if (!freeSnapshot) {
    showToast('Você já está no modo livre!');
    return;
  }
  const latestById = new Map(
    boxes.map((b) => [b.id, { text: b.text, type: b.type, pinned: b.pinned, variant: b.variant }])
  );
  boxes = freeSnapshot.map((b) => ({ ...b, ...(latestById.get(b.id) || {}) }));
  freeSnapshot = null;
  dockOpen = false;
  dockExpanded = false;
  isStructured = false;
  render(null, true);
  showToast('Restaurado ao rascunho livre!');
}

function splitBox(boxId, axis, ratio = 0.5) {
  const idx = boxes.findIndex((b) => b.id === boxId);
  if (idx === -1) return;
  const orig = boxes[idx];
  const r = Math.max(0.22, Math.min(0.78, ratio));

  const lines = (orig.text || '').split('\n');
  let textA = orig.text || '';
  let textB = '';
  if (lines.length >= 2) {
    const mid = Math.ceil(lines.length / 2);
    textA = lines.slice(0, mid).join('\n');
    textB = lines.slice(mid).join('\n');
  }

  const gap = axis === 'vertical' ? 2 : 2.5;
  let newBox;

  if (axis === 'vertical') {
    if (orig.w < 24) {
      showToast('Bloco estreito demais para dividir verticalmente');
      return;
    }
    const wA = Math.max(12, (orig.w - gap) * r);
    const wB = Math.max(12, orig.w - gap - wA);
    orig.text = textA;
    orig.w = wA;
    newBox = {
      id: `b${++idSeq}`,
      type: orig.type === 'titulo' ? 'texto' : orig.type,
      x: orig.x + wA + gap,
      y: orig.y,
      w: wB,
      h: orig.h,
      pinned: orig.pinned,
      text: textB,
    };
  } else {
    if (orig.h < 16) {
      showToast('Bloco baixo demais para dividir horizontalmente');
      return;
    }
    const hA = Math.max(10, (orig.h - gap) * r);
    const hB = Math.max(10, orig.h - gap - hA);
    orig.text = textA;
    orig.h = hA;
    newBox = {
      id: `b${++idSeq}`,
      type: orig.type === 'titulo' ? 'texto' : orig.type,
      x: orig.x,
      y: orig.y + hA + gap,
      w: orig.w,
      h: hB,
      pinned: orig.pinned,
      text: textB,
    };
  }

  boxes.splice(idx + 1, 0, newBox);
  selectedId = newBox.id;
  freeSnapshot = null;
  render(textB ? null : newBox.id, true);
  showToast(
    axis === 'vertical'
      ? `Dividido em 2 colunas (${Math.round(r * 100)}/${Math.round((1 - r) * 100)})`
      : `Dividido horizontalmente (${Math.round(r * 100)}/${Math.round((1 - r) * 100)})`
  );
}

function mergeSelectedBoxes() {
  if (multiSelected.size < 2) return;
  const selected = boxes.filter((b) => multiSelected.has(b.id));
  if (selected.length < 2) return;
  selected.sort((a, b) => a.y - b.y || a.x - b.x);

  const minX = Math.min(...selected.map((b) => b.x));
  const minY = Math.min(...selected.map((b) => b.y));
  const maxR = Math.max(...selected.map((b) => b.x + b.w));
  const maxB = Math.max(...selected.map((b) => b.y + b.h));

  const TEXT_TYPES = new Set(['titulo', 'texto', 'lista', 'citacao', 'caixa']);
  const allTextual = selected.every((b) => TEXT_TYPES.has(b.type));

  let merged;
  if (allTextual) {
    // Unifica o texto diretamente num único bloco editável
    const sameType = selected.every((b) => b.type === selected[0].type);
    const mergedType = sameType ? selected[0].type : selected.some((b) => b.type === 'lista') ? 'lista' : 'texto';
    const combinedText = selected
      .map((b) => {
        if (mergedType === 'lista' && b.type !== 'lista') {
          return (b.text || '')
            .split('\n')
            .filter(Boolean)
            .map((line) => (line.startsWith('•') ? line : `• ${line}`))
            .join('\n');
        }
        return b.text || '';
      })
      .filter(Boolean)
      .join('\n');

    merged = {
      id: selected[0].id,
      type: mergedType,
      x: minX,
      y: minY,
      w: maxR - minX,
      h: maxB - minY,
      pinned: selected.some((b) => b.pinned),
      text: combinedText,
    };
  } else {
    // Tipos mistos (ex.: texto + equação ou figura): cria bloco composto preservando cada parte!
    const parts = [];
    selected.forEach((b) => {
      if (b.type === 'composto' && Array.isArray(b.parts)) {
        parts.push(...b.parts.map((p) => ({ ...p })));
      } else {
        parts.push({ type: b.type, text: b.text || '', variant: b.variant });
      }
    });
    merged = {
      id: selected[0].id,
      type: 'composto',
      x: minX,
      y: minY,
      w: maxR - minX,
      h: maxB - minY,
      pinned: selected.some((b) => b.pinned),
      text: parts.map((p) => p.text).filter(Boolean).join('\n'),
      parts,
    };
  }

  const firstIdx = boxes.findIndex((b) => b.id === selected[0].id);
  boxes = boxes.filter((b) => !multiSelected.has(b.id));
  boxes.splice(firstIdx, 0, merged);
  multiSelected.clear();
  selectedId = merged.id;
  freeSnapshot = null;
  render(null, true);
  showToast(
    merged.type === 'composto'
      ? `${selected.length} blocos unificados em um bloco composto!`
      : `${selected.length} blocos unificados!`
  );
}

function unmergeBox(boxId) {
  const idx = boxes.findIndex((b) => b.id === boxId);
  if (idx === -1) return;
  const orig = boxes[idx];
  if (orig.type !== 'composto' || !Array.isArray(orig.parts) || !orig.parts.length) return;
  const gap = 2.5;
  const eachH = Math.max(12, (orig.h - gap * (orig.parts.length - 1)) / orig.parts.length);
  const restored = orig.parts.map((p, i) => ({
    id: i === 0 ? orig.id : `b${++idSeq}`,
    type: p.type,
    x: orig.x,
    y: orig.y + i * (eachH + gap),
    w: orig.w,
    h: eachH,
    pinned: orig.pinned,
    text: p.text,
    variant: p.variant,
  }));
  boxes.splice(idx, 1, ...restored);
  selectedId = restored[0].id;
  render(null, true);
  showToast('Bloco composto separado novamente!');
}

// ── Guias magnéticas ─────────────────────────────────────────────────────
function clearGuides(canvas) {
  canvas.querySelectorAll('.snap-guide-v, .snap-guide-h').forEach((g) => g.remove());
}

function addGuide(canvas, axis, pct) {
  const g = document.createElement('div');
  g.className = axis === 'v' ? 'snap-guide-v' : 'snap-guide-h';
  if (axis === 'v') g.style.left = `${pct}%`;
  else g.style.top = `${pct}%`;
  canvas.appendChild(g);
}

// ── Render Principal ─────────────────────────────────────────────────────
function render(focusId = null, animateMorph = false) {
  toolbarEl.innerHTML = `
    <div class="toolbar-group">
      <button class="tool-chip is-active" id="btn-insert-block" title="Escolher bloco e desenhar no slide (B)">
        ＋ Bloco (B)
      </button>
      <button class="tool-chip ${drawerOpen ? 'is-active' : ''}" id="btn-drawer" title="Abrir catálogo lateral arrastável">
        ◧ Catálogo (${CATALOG.length})
      </button>
      <button class="tool-chip" id="btn-altl">✨ Organizar (Alt+L)</button>
      <button class="tool-chip" id="btn-revert" ${!freeSnapshot ? 'disabled style="opacity:0.5;cursor:not-allowed;"' : ''}>
        ↩ Voltar ao livre
      </button>
      ${
        armedType
          ? `<button class="tool-chip is-active" id="btn-cancel-arm">✦ Desenhando: ${CATALOG_MAP.get(armedType)?.label || armedType} ×</button>`
          : ''
      }
    </div>
    <div class="toolbar-group">
      <button class="tool-chip ${cleanPreview ? 'is-active' : ''}" id="btn-clean">
        👁 ${cleanPreview ? 'Sair do Preview' : 'Preview Limpo'}
      </button>
    </div>
  `;

  document.getElementById('btn-insert-block').addEventListener('click', (e) => {
    cleanPreview = false;
    openPalette(e.currentTarget, (type) => {
      setArmedType(type);
      render();
    });
  });
  document.getElementById('btn-drawer').addEventListener('click', () => {
    drawerOpen = !drawerOpen;
    renderDrawer();
    render();
  });
  document.getElementById('btn-cancel-arm')?.addEventListener('click', () => {
    setArmedType(null);
    render();
  });
  document.getElementById('btn-altl').addEventListener('click', () => {
    cutTarget = null;
    setArmedType(null);
    cleanPreview = false;
    if (dockOpen) previewPreset(dockPresetIdx + 1);
    else openDock();
  });
  document.getElementById('btn-revert').addEventListener('click', revertToFree);
  document.getElementById('btn-clean').addEventListener('click', () => {
    cutTarget = null;
    setArmedType(null);
    cleanPreview = !cleanPreview;
    render();
  });

  stageEl.innerHTML = `
    <div class="canvas ${isStructured && !cleanPreview ? 'show-grid' : ''} ${armedType ? 'is-armed' : ''} ${cleanPreview ? 'is-clean-preview' : ''}" id="canvas"></div>
  `;

  const canvas = document.getElementById('canvas');

  boxes.forEach((box) => {
    const el = document.createElement('div');
    const classes = ['block-box', `btype-${box.type}`];
    if (box.type === 'dinamico') classes.push(`din-${box.variant || 'aurora'}`);
    if (animateMorph) classes.push('is-morphing');
    if (selectedId === box.id) classes.push('is-selected');
    if (multiSelected.has(box.id)) classes.push('is-multi-selected');
    if (box.pinned) classes.push('is-pinned');
    if (cutTarget && cutTarget.id === box.id) classes.push('is-cutting');
    if (box.y < 10) classes.push('is-near-top');
    if (box.x > 62) classes.push('is-near-right');
    el.className = classes.join(' ');
    el.dataset.id = box.id;
    el.style.left = `${box.x}%`;
    el.style.top = `${box.y}%`;
    el.style.width = `${box.w}%`;
    el.style.minHeight = `${box.h}%`;

    const showCutPreview = (axis, ratio = 0.5) => {
      el.querySelectorAll('.cut-line').forEach((n) => n.remove());
      const line = document.createElement('div');
      line.className = `cut-line is-${axis}`;
      const pct = Math.round(ratio * 100);
      if (axis === 'vertical') {
        line.style.left = `${pct}%`;
        line.innerHTML = `<span class="cut-label" style="top:50%;left:0;">✂ ${pct}/${100 - pct}</span>`;
      } else {
        line.style.top = `${pct}%`;
        line.innerHTML = `<span class="cut-label" style="left:50%;top:0;">✂ ${pct}/${100 - pct}</span>`;
      }
      el.appendChild(line);
    };
    const clearCutPreview = () => el.querySelectorAll('.cut-line').forEach((n) => n.remove());

    // Pílula flutuante de alto contraste
    const bar = document.createElement('div');
    bar.className = 'card-bar';
    bar.title = 'Arraste para mover (ou Shift+clique para seleção múltipla)';
    bar.innerHTML = `<span class="card-bar-left"><svg width="11" height="14" viewBox="0 0 12 14" fill="currentColor" aria-hidden="true" style="opacity:0.55;flex-shrink:0;"><circle cx="4" cy="3" r="1.15"/><circle cx="8" cy="3" r="1.15"/><circle cx="4" cy="7" r="1.15"/><circle cx="8" cy="7" r="1.15"/><circle cx="4" cy="11" r="1.15"/><circle cx="8" cy="11" r="1.15"/></svg><button type="button" class="type-trigger" title="Trocar tipo deste bloco">${box.type} ▾</button></span>`;

    const typeTrigger = bar.querySelector('.type-trigger');
    typeTrigger.addEventListener('pointerdown', (e) => e.stopPropagation());
    typeTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      openSlashMenu(typeTrigger, (newType) => {
        box.type = newType;
        if (!box.text || box.text.trim() === '') box.text = defaultTextForType(newType);
        if (newType === 'dinamico' && !box.variant) box.variant = 'aurora';
        render(box.id);
      });
    });

    const barActions = document.createElement('span');
    barActions.className = 'card-bar-actions';

    const isCuttingThisV = cutTarget?.id === box.id && cutTarget.axis === 'vertical';
    const isCuttingThisH = cutTarget?.id === box.id && cutTarget.axis === 'horizontal';

    const splitVBtn = document.createElement('button');
    splitVBtn.type = 'button';
    splitVBtn.className = `bar-icon-btn is-split ${isCuttingThisV ? 'is-active' : ''}`;
    splitVBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="2" y="2.5" width="12" height="11" rx="1.8"/><line x1="8" y1="2.5" x2="8" y2="13.5"/></svg>`;
    splitVBtn.title = 'Dividir verticalmente (clique e escolha onde cortar)';
    splitVBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    splitVBtn.addEventListener('mouseenter', () => {
      if (!cutTarget) showCutPreview('vertical', 0.5);
    });
    splitVBtn.addEventListener('mouseleave', () => {
      if (!cutTarget) clearCutPreview();
    });
    splitVBtn.addEventListener('click', () => {
      cutTarget = isCuttingThisV ? null : { id: box.id, axis: 'vertical' };
      selectedId = box.id;
      render();
    });

    const splitHBtn = document.createElement('button');
    splitHBtn.type = 'button';
    splitHBtn.className = `bar-icon-btn is-split ${isCuttingThisH ? 'is-active' : ''}`;
    splitHBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="2" y="2.5" width="12" height="11" rx="1.8"/><line x1="2" y1="8" x2="14" y2="8"/></svg>`;
    splitHBtn.title = 'Dividir horizontalmente (clique e escolha onde cortar)';
    splitHBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    splitHBtn.addEventListener('mouseenter', () => {
      if (!cutTarget) showCutPreview('horizontal', 0.5);
    });
    splitHBtn.addEventListener('mouseleave', () => {
      if (!cutTarget) clearCutPreview();
    });
    splitHBtn.addEventListener('click', () => {
      cutTarget = isCuttingThisH ? null : { id: box.id, axis: 'horizontal' };
      selectedId = box.id;
      render();
    });

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = `bar-icon-btn is-pin ${box.pinned ? 'is-on' : ''}`;
    pinBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 16 16" fill="${box.pinned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.8 2.5 13.5 6.2 12 7.7 10.6 7 8 9.6l.6 1.8-1.1 1.1-2.3-2.3-2.7 2.8-.5-.5 2.8-2.7-2.3-2.3 1.1-1.1 1.8.6L9 4.4 8.3 3z"/></svg>`;
    pinBtn.title = box.pinned ? 'Desafixar (entra no Alt+L)' : 'Fixar livre (ignora Alt+L)';
    pinBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    pinBtn.addEventListener('click', () => {
      box.pinned = !box.pinned;
      render();
      showToast(box.pinned ? 'Bloco fixado na camada livre (Pin)' : 'Bloco liberado para o Alt+L');
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'bar-icon-btn is-del';
    delBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><line x1="4" y1="4" x2="12" y2="12"/><line x1="12" y1="4" x2="4" y2="12"/></svg>`;
    delBtn.title = 'Remover bloco';
    delBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    delBtn.addEventListener('click', () => {
      boxes = boxes.filter((b) => b.id !== box.id);
      multiSelected.delete(box.id);
      render();
    });

    if (box.type === 'composto') {
      const unmergeBtn = document.createElement('button');
      unmergeBtn.type = 'button';
      unmergeBtn.className = 'bar-icon-btn is-split';
      unmergeBtn.title = 'Separar blocos unificados';
      unmergeBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="2" y="2" width="12" height="4.5" rx="1.2"/><rect x="2" y="9.5" width="12" height="4.5" rx="1.2"/></svg>`;
      unmergeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      unmergeBtn.addEventListener('click', () => unmergeBox(box.id));
      barActions.append(unmergeBtn, pinBtn, delBtn);
    } else {
      barActions.append(splitVBtn, splitHBtn, pinBtn, delBtn);
    }
    bar.appendChild(barActions);

    // Modo de corte guiado neste bloco: linha segue o mouse e clique corta exatamente ali
    if (cutTarget && cutTarget.id === box.id) {
      const axis = cutTarget.axis;
      showCutPreview(axis, 0.5);
      el.addEventListener('pointermove', (e) => {
        const bRect = el.getBoundingClientRect();
        const ratio =
          axis === 'vertical'
            ? (e.clientX - bRect.left) / bRect.width
            : (e.clientY - bRect.top) / bRect.height;
        showCutPreview(axis, Math.max(0.22, Math.min(0.78, ratio)));
      });
      el.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        const bRect = el.getBoundingClientRect();
        const ratio =
          axis === 'vertical'
            ? (e.clientX - bRect.left) / bRect.width
            : (e.clientY - bRect.top) / bRect.height;
        cutTarget = null;
        splitBox(box.id, axis, ratio);
      });
    }

    // Arrastar bloco (individual, em grupo ou troca de lugar)
    const startDrag = (e, captureEl) => {
      if ((cutTarget && cutTarget.id === box.id) || e.target.closest('button')) return;
      e.stopPropagation();

      if (e.shiftKey) {
        e.preventDefault();
        if (multiSelected.has(box.id)) multiSelected.delete(box.id);
        else multiSelected.add(box.id);
        render();
        return;
      }

      e.preventDefault();
      selectedId = box.id;
      if (dockOpen) {
        dockOpen = false;
        stageEl.querySelector('.layout-dock')?.remove();
      }

      const rect = canvas.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const origX = box.x;
      const origY = box.y;
      const origW = box.w;
      const origH = box.h;
      const movingGroup =
        multiSelected.size >= 2 && multiSelected.has(box.id)
          ? boxes.filter((b) => multiSelected.has(b.id)).map((b) => ({ box: b, x: b.x, y: b.y }))
          : null;
      let moved = false;
      let swapTarget = null;

      el.classList.remove('is-morphing');
      el.classList.add('is-dragging');
      captureEl.setPointerCapture(e.pointerId);

      const onMove = (ev) => {
        const dx = ((ev.clientX - startX) / rect.width) * 100;
        const dy = ((ev.clientY - startY) / rect.height) * 100;
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 5) moved = true;

        if (movingGroup) {
          movingGroup.forEach((item) => {
            item.box.x = Math.max(0, Math.min(100 - item.box.w, item.x + dx));
            item.box.y = Math.max(0, Math.min(92, item.y + dy));
            const node = canvas.querySelector(`[data-id="${item.box.id}"]`);
            if (node) {
              node.classList.remove('is-morphing');
              node.style.left = `${item.box.x}%`;
              node.style.top = `${item.box.y}%`;
            }
          });
          return;
        }

        let nx = Math.max(0, Math.min(100 - box.w, origX + dx));
        let ny = Math.max(0, Math.min(92, origY + dy));

        clearGuides(canvas);
        if (Math.abs(nx + box.w / 2 - 50) < 1.8) {
          nx = 50 - box.w / 2;
          addGuide(canvas, 'v', 50);
        }
        for (const other of boxes) {
          if (other.id === box.id) continue;
          if (Math.abs(nx - other.x) < 1.5) {
            nx = other.x;
            addGuide(canvas, 'v', other.x);
          }
          if (Math.abs(ny - other.y) < 1.8) {
            ny = other.y;
            addGuide(canvas, 'h', other.y);
          }
        }

        box.x = nx;
        box.y = ny;
        el.style.left = `${box.x}%`;
        el.style.top = `${box.y}%`;
        el.classList.toggle('is-near-top', box.y < 10);
        el.classList.toggle('is-near-right', box.x > 62);

        swapTarget = null;
        canvas.querySelectorAll('.block-box').forEach((n) => n.classList.remove('is-swap-target'));
        if (isStructured && !box.pinned) {
          const px = ((ev.clientX - rect.left) / rect.width) * 100;
          const py = ((ev.clientY - rect.top) / rect.height) * 100;
          for (const other of boxes) {
            if (other.id === box.id || other.pinned) continue;
            if (px >= other.x && px <= other.x + other.w && py >= other.y && py <= other.y + other.h) {
              swapTarget = other;
              canvas.querySelector(`[data-id="${other.id}"]`)?.classList.add('is-swap-target');
              break;
            }
          }
        }
      };

      const onUp = () => {
        clearGuides(canvas);
        el.classList.remove('is-dragging');
        canvas.querySelectorAll('.block-box').forEach((n) => n.classList.remove('is-swap-target'));
        captureEl.removeEventListener('pointermove', onMove);
        captureEl.removeEventListener('pointerup', onUp);
        captureEl.removeEventListener('pointercancel', onUp);

        if (swapTarget) {
          box.x = swapTarget.x;
          box.y = swapTarget.y;
          box.w = swapTarget.w;
          box.h = swapTarget.h;
          swapTarget.x = origX;
          swapTarget.y = origY;
          swapTarget.w = origW;
          swapTarget.h = origH;
          render(null, true);
          showToast('Blocos trocados de lugar!');
          return;
        }
        if (moved) render();
      };

      captureEl.addEventListener('pointermove', onMove);
      captureEl.addEventListener('pointerup', onUp);
      captureEl.addEventListener('pointercancel', onUp);
    };

    bar.addEventListener('pointerdown', (e) => startDrag(e, bar));
    el.addEventListener('pointerdown', (e) => {
      if (e.target === el || e.target.classList.contains('block-body')) startDrag(e, el);
    });

    // Conteúdo do bloco
    const bodyWrap = document.createElement('div');
    bodyWrap.className = 'block-body';

    if (box.type === 'composto' && Array.isArray(box.parts)) {
      const stack = document.createElement('div');
      stack.className = 'composto-stack';
      box.parts.forEach((part) => {
        const partEl = document.createElement('div');
        partEl.className = `composto-part part-${part.type}`;
        if (part.type === 'figura') {
          partEl.innerHTML = `<div class="figura-box" style="padding:8px;"><div class="figura-caption" contenteditable="true" spellcheck="false">${escapeHtml(part.text || 'Figura')}</div></div>`;
          partEl.querySelector('.figura-caption').addEventListener('input', (ev) => {
            part.text = ev.target.textContent || '';
          });
        } else {
          const ed = document.createElement('div');
          ed.className = 'block-editable';
          ed.contentEditable = 'true';
          ed.spellcheck = false;
          ed.textContent = part.text || '';
          ed.addEventListener('input', () => {
            part.text = ed.textContent || '';
          });
          partEl.appendChild(ed);
        }
        stack.appendChild(partEl);
      });
      bodyWrap.appendChild(stack);
    } else if (box.type === 'figura') {
      bodyWrap.style.display = 'flex';
      bodyWrap.style.flexDirection = 'column';
      bodyWrap.innerHTML = `
        <div class="figura-box">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.65;">
            <rect x="3" y="4" width="18" height="16" rx="2.5"></rect>
            <circle cx="8.5" cy="9.5" r="1.5"></circle>
            <path d="M21 15l-4.5-4.5a1.5 1.5 0 0 0-2.1 0L7 18"></path>
          </svg>
          <div class="figura-caption" contenteditable="true" spellcheck="false">${escapeHtml(box.text || 'Figura — clique para editar legenda')}</div>
        </div>
      `;
      bodyWrap.querySelector('.figura-caption').addEventListener('input', (ev) => {
        box.text = ev.target.textContent || '';
      });
    } else if (box.type === 'dinamico') {
      bodyWrap.style.display = 'flex';
      const inner = document.createElement('div');
      inner.className = 'din-inner';
      const editable = document.createElement('div');
      editable.className = 'block-editable';
      editable.contentEditable = 'true';
      editable.spellcheck = false;
      editable.dataset.placeholder = 'Texto sobre o fundo dinâmico...';
      editable.textContent = box.text;
      editable.addEventListener('input', () => {
        box.text = editable.textContent || '';
      });

      const presets = document.createElement('div');
      presets.className = 'din-presets';
      [
        { key: 'aurora', label: 'Aurora' },
        { key: 'malha', label: 'Oceano' },
        { key: 'sunset', label: 'Entardecer' },
      ].forEach((p) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `din-chip ${(box.variant || 'aurora') === p.key ? 'is-active' : ''}`;
        btn.textContent = p.label;
        btn.addEventListener('pointerdown', (e) => e.stopPropagation());
        btn.addEventListener('click', () => {
          box.variant = p.key;
          render();
        });
        presets.appendChild(btn);
      });

      inner.append(editable, presets);
      bodyWrap.appendChild(inner);
    } else if (!TEXT_LIKE_TYPES.has(box.type)) {
      const info = CATALOG_MAP.get(box.type) || { icon: '▢', label: box.type, desc: 'Bloco rico do Nuwell' };
      bodyWrap.style.display = 'flex';
      bodyWrap.innerHTML = `
        <div class="rich-placeholder">
          <span class="rich-placeholder-icon">${info.icon}</span>
          <strong>${info.label}</strong>
          <small>${info.desc}</small>
        </div>
      `;
    } else {
      const editable = document.createElement('div');
      editable.className = 'block-editable';
      editable.contentEditable = 'true';
      editable.spellcheck = false;
      editable.dataset.placeholder = 'Digite ou pressione / ...';
      editable.textContent = box.text;

      const quickBar = document.createElement('div');
      quickBar.className = 'quick-insert';
      const updateQuickVisibility = () => {
        quickBar.style.display = (editable.textContent || '').trim() === '' ? 'flex' : 'none';
      };
      recentTypes
        .map((t) => CATALOG_MAP.get(t))
        .filter(Boolean)
        .forEach((info) => {
          const qb = document.createElement('button');
          qb.type = 'button';
          qb.className = 'quick-btn';
          qb.textContent = `${info.icon} ${info.label}`;
          qb.addEventListener('pointerdown', (e) => e.stopPropagation());
          qb.addEventListener('mousedown', (e) => e.preventDefault());
          qb.addEventListener('click', () => {
            box.type = info.type;
            box.text = defaultTextForType(info.type);
            if (info.type === 'dinamico') box.variant = 'aurora';
            recordRecent(info.type);
            render(box.id);
          });
          quickBar.appendChild(qb);
        });
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'quick-btn';
      allBtn.style.fontWeight = '600';
      allBtn.textContent = `⋯ Todos (${CATALOG.length})`;
      allBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      allBtn.addEventListener('mousedown', (e) => e.preventDefault());
      allBtn.addEventListener('click', (e) => {
        openPalette(e.currentTarget, (newType) => {
          box.type = newType;
          box.text = defaultTextForType(newType);
          if (newType === 'dinamico') box.variant = 'aurora';
          render(box.id);
        });
      });
      quickBar.appendChild(allBtn);
      updateQuickVisibility();

      editable.addEventListener('focus', () => {
        selectedId = box.id;
        canvas.querySelectorAll('.block-box').forEach((n) => n.classList.toggle('is-selected', n.dataset.id === box.id));
      });

      editable.addEventListener('input', () => {
        const val = editable.textContent || '';
        box.text = val;
        updateQuickVisibility();
        if (val === '/') {
          openSlashMenu(editable, (newType) => {
            box.type = newType;
            box.text = defaultTextForType(newType);
            if (newType === 'dinamico') box.variant = 'aurora';
            render(box.id);
          });
          return;
        }
        const prefixes = [
          { match: '# ', type: 'titulo' },
          { match: '- ', type: 'lista', seed: '• ' },
          { match: '> ', type: 'citacao' },
          { match: '$$', type: 'equacao' },
          { match: '```', type: 'codigo' },
          { match: '! ', type: 'caixa' },
        ];
        for (const p of prefixes) {
          if (val.startsWith(p.match)) {
            box.type = p.type;
            box.text = (p.seed || '') + val.slice(p.match.length);
            render(box.id);
            return;
          }
        }
      });

      bodyWrap.append(editable, quickBar);
    }

    // 8 alças de redimensionamento (4 bordas + 4 cantos)
    const attachResize = (handleEl, dirs) => {
      handleEl.addEventListener('pointerdown', (e) => {
        if (cutTarget) return;
        e.stopPropagation();
        e.preventDefault();
        if (dockOpen) {
          dockOpen = false;
          stageEl.querySelector('.layout-dock')?.remove();
        }
        selectedId = box.id;
        const rect = canvas.getBoundingClientRect();
        const startX = e.clientX;
        const startY = e.clientY;
        const orig = { x: box.x, y: box.y, w: box.w, h: box.h };
        const minW = 14;
        const minH = 9;

        el.classList.remove('is-morphing');
        el.classList.add('is-resizing');
        const hud = document.createElement('span');
        hud.className = 'size-hud';
        hud.textContent = `${Math.round(box.w)}% × ${Math.round(box.h)}%`;
        el.appendChild(hud);
        handleEl.setPointerCapture(e.pointerId);

        const onMove = (ev) => {
          const dx = ((ev.clientX - startX) / rect.width) * 100;
          const dy = ((ev.clientY - startY) / rect.height) * 100;

          if (dirs.includes('e')) box.w = Math.max(minW, Math.min(100 - orig.x, orig.w + dx));
          if (dirs.includes('s')) box.h = Math.max(minH, Math.min(96 - orig.y, orig.h + dy));
          if (dirs.includes('w')) {
            const shift = Math.max(-orig.x, Math.min(orig.w - minW, dx));
            box.x = orig.x + shift;
            box.w = orig.w - shift;
          }
          if (dirs.includes('n')) {
            const shift = Math.max(-orig.y, Math.min(orig.h - minH, dy));
            box.y = orig.y + shift;
            box.h = orig.h - shift;
          }

          el.style.left = `${box.x}%`;
          el.style.top = `${box.y}%`;
          el.style.width = `${box.w}%`;
          el.style.minHeight = `${box.h}%`;
          el.classList.toggle('is-near-top', box.y < 10);
          hud.textContent = `${Math.round(box.w)}% × ${Math.round(box.h)}%`;
          updateNdjsonStatus();
        };

        const onUp = () => {
          el.classList.remove('is-resizing');
          hud.remove();
          handleEl.removeEventListener('pointermove', onMove);
          handleEl.removeEventListener('pointerup', onUp);
          handleEl.removeEventListener('pointercancel', onUp);
        };

        handleEl.addEventListener('pointermove', onMove);
        handleEl.addEventListener('pointerup', onUp);
        handleEl.addEventListener('pointercancel', onUp);
      });
    };

    const resizeHandles = [
      { cls: 'edge-handle edge-n', dirs: 'n' },
      { cls: 'edge-handle edge-s', dirs: 's' },
      { cls: 'edge-handle edge-e', dirs: 'e' },
      { cls: 'edge-handle edge-w', dirs: 'w' },
      { cls: 'corner-handle corner-nw', dirs: 'nw' },
      { cls: 'corner-handle corner-ne', dirs: 'ne' },
      { cls: 'corner-handle corner-sw', dirs: 'sw' },
      { cls: 'corner-handle corner-se', dirs: 'se' },
    ].map(({ cls, dirs }) => {
      const h = document.createElement('div');
      h.className = cls;
      attachResize(h, dirs);
      return h;
    });

    el.append(bar, bodyWrap, ...resizeHandles);
    canvas.appendChild(el);
  });

  // Pílula flutuante de seleção múltipla (Unificar / Alinhar / Excluir) bem acima do grupo
  if (multiSelected.size >= 2 && !cleanPreview) {
    const selBoxes = boxes.filter((b) => multiSelected.has(b.id));
    if (selBoxes.length >= 2) {
      const minX = Math.min(...selBoxes.map((b) => b.x));
      const maxR = Math.max(...selBoxes.map((b) => b.x + b.w));
      const minY = Math.min(...selBoxes.map((b) => b.y));
      const centerX = Math.max(18, Math.min(82, (minX + maxR) / 2));
      const barTop = Math.max(8, minY);

      const mBar = document.createElement('div');
      mBar.className = 'multi-bar';
      mBar.style.left = `${centerX}%`;
      mBar.style.top = `${barTop}%`;
      mBar.innerHTML = `
        <span class="multi-bar-count">${selBoxes.length} selecionados</span>
        <button type="button" class="multi-bar-btn is-primary" id="mbar-merge" title="Unificar em um único bloco (Ctrl+G)">⊕ Unificar</button>
        <button type="button" class="multi-bar-btn" id="mbar-align" title="Alinhar só estes blocos (Alt+L)">✨ Alinhar</button>
        <button type="button" class="multi-bar-btn is-danger" id="mbar-delete" title="Excluir selecionados">× Excluir</button>
      `;
      mBar.addEventListener('pointerdown', (e) => e.stopPropagation());
      mBar.querySelector('#mbar-merge').addEventListener('click', mergeSelectedBoxes);
      mBar.querySelector('#mbar-align').addEventListener('click', openDock);
      mBar.querySelector('#mbar-delete').addEventListener('click', () => {
        boxes = boxes.filter((b) => !multiSelected.has(b.id));
        multiSelected.clear();
        render();
      });
      canvas.appendChild(mBar);
    }
  }

  // Dock flutuante Alt+L (Top 4 recomendados pelo termômetro + expansor "+4" sob demanda)
  if (dockOpen) {
    const top4 = DOCK_PRESETS.slice(0, 4);
    const extras = DOCK_PRESETS.slice(4);
    const renderDockBtn = (p, idx) => `
      <button type="button" class="dock-btn ${idx === dockPresetIdx ? 'is-active' : ''}" data-preset-idx="${idx}">
        ${p.top4 ? '<span class="dock-thermo-dot" title="Recomendado pelo termômetro do slide"></span>' : ''}
        <span class="dock-mini" style="${p.mini}"><span></span><span></span><span></span></span>
        <span>${p.label}</span>
      </button>
    `;

    const dock = document.createElement('div');
    dock.className = 'layout-dock';
    dock.innerHTML = `
      ${
        dockExpanded
          ? `
        <div class="dock-extra-panel">
          <div class="dock-section-label">
            <span>Mais layouts</span>
            <span>Tab ou clique p/ recolher</span>
          </div>
          <div class="dock-extra-grid">
            ${extras.map((p, i) => renderDockBtn(p, i + 4)).join('')}
          </div>
        </div>
      `
          : ''
      }
      <div class="dock-row">
        ${top4.map((p, i) => renderDockBtn(p, i)).join('')}
        <button type="button" class="dock-more-btn ${dockExpanded ? 'is-open' : ''}" id="dock-toggle-more" title="Ver mais layouts (Tab)">
          <span>${dockExpanded ? '▾' : '▴'}</span>
          <span>${dockExpanded ? 'Menos' : `+${extras.length}`}</span>
        </button>
        <span class="dock-sep"></span>
        <div class="dock-actions">
          <button type="button" class="dock-action is-confirm" id="dock-confirm">✓ Enter</button>
          <button type="button" class="dock-action" id="dock-cancel">Esc</button>
        </div>
      </div>
    `;

    dock.querySelectorAll('.dock-btn').forEach((btn) => {
      btn.addEventListener('mouseenter', () => previewPreset(Number(btn.dataset.presetIdx)));
      btn.addEventListener('click', () => {
        previewPreset(Number(btn.dataset.presetIdx));
        confirmDock();
      });
    });
    dock.querySelector('#dock-toggle-more').addEventListener('click', () => {
      dockExpanded = !dockExpanded;
      render();
    });
    dock.querySelector('#dock-confirm').addEventListener('click', confirmDock);
    dock.querySelector('#dock-cancel').addEventListener('click', revertToFree);
    stageEl.appendChild(dock);
  }

  // Drag-and-drop direto do Catálogo Lateral para o slide!
  canvas.addEventListener('dragover', (e) => {
    if (e.dataTransfer.types.includes('application/x-nuwell-block')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  });
  canvas.addEventListener('drop', (e) => {
    const type = e.dataTransfer.getData('application/x-nuwell-block');
    if (!type) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(2, Math.min(62, ((e.clientX - rect.left) / rect.width) * 100 - 16));
    const y = Math.max(2, Math.min(72, ((e.clientY - rect.top) / rect.height) * 100 - 10));
    const newBox = {
      id: `b${++idSeq}`,
      type,
      x,
      y,
      w: 36,
      h: 26,
      pinned: false,
      variant: type === 'dinamico' ? 'aurora' : undefined,
      text: defaultTextForType(type),
    };
    recordRecent(type);
    boxes.push(newBox);
    selectedId = newBox.id;
    render(TEXT_LIKE_TYPES.has(type) ? newBox.id : null);
    showToast(`${CATALOG_MAP.get(type)?.label || type} solto no slide!`);
  });

  // No vazio: sem Shift e sem ferramenta armada = laço de seleção;
  // com ferramenta armada OU Shift = desenhar novo bloco exatamente na área!
  canvas.addEventListener('pointerdown', (e) => {
    if (e.target !== canvas) return;
    e.preventDefault();
    if (dockOpen) dockOpen = false;
    if (cutTarget) {
      cutTarget = null;
      render();
      return;
    }

    const activeCreateType = armedType || (e.shiftKey ? 'texto' : null);
    const createMode = Boolean(activeCreateType);
    const rect = canvas.getBoundingClientRect();
    const startPx = { x: e.clientX, y: e.clientY };
    const startPct = {
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
    };

    if (!createMode) {
      selectedId = null;
      multiSelected.clear();
      canvas.querySelectorAll('.block-box').forEach((n) => n.classList.remove('is-selected', 'is-multi-selected'));
    }

    let marquee = null;
    let dragged = false;
    canvas.setPointerCapture(e.pointerId);

    const onMove = (ev) => {
      if (Math.hypot(ev.clientX - startPx.x, ev.clientY - startPx.y) >= 6) {
        dragged = true;
        if (!marquee) {
          marquee = document.createElement('div');
          marquee.className = createMode ? 'create-marquee' : 'select-marquee';
          if (createMode) {
            const lbl = CATALOG_MAP.get(activeCreateType)?.label || 'bloco';
            marquee.innerHTML = `<span class="create-badge">＋ ${lbl}</span>`;
          }
          canvas.appendChild(marquee);
        }
        const curX = Math.max(0, Math.min(100, ((ev.clientX - rect.left) / rect.width) * 100));
        const curY = Math.max(0, Math.min(100, ((ev.clientY - rect.top) / rect.height) * 100));
        const left = Math.min(startPct.x, curX);
        const top = Math.min(startPct.y, curY);
        const w = Math.abs(curX - startPct.x);
        const h = Math.abs(curY - startPct.y);
        marquee.style.left = `${left}%`;
        marquee.style.top = `${top}%`;
        marquee.style.width = `${w}%`;
        marquee.style.height = `${h}%`;

        if (!createMode) {
          multiSelected.clear();
          boxes.forEach((b) => {
            const intersects = !(b.x + b.w < left || b.x > left + w || b.y + b.h < top || b.y > top + h);
            if (intersects) multiSelected.add(b.id);
          });
          canvas.querySelectorAll('.block-box').forEach((n) => {
            n.classList.toggle('is-multi-selected', multiSelected.has(n.dataset.id));
          });
        }
      }
    };

    const onUp = (ev) => {
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);

      if (!createMode) {
        if (marquee) marquee.remove();
        if (multiSelected.size === 1) {
          selectedId = [...multiSelected][0];
          multiSelected.clear();
        } else if (multiSelected.size >= 2) {
          showToast(`${multiSelected.size} blocos selecionados — arraste juntos, una ou aperte Alt+L!`);
        }
        render();
        return;
      }

      let newBox;
      if (dragged && marquee) {
        const curX = Math.max(0, Math.min(100, ((ev.clientX - rect.left) / rect.width) * 100));
        const curY = Math.max(0, Math.min(100, ((ev.clientY - rect.top) / rect.height) * 100));
        const x = Math.min(startPct.x, curX);
        const y = Math.min(startPct.y, curY);
        const w = Math.max(18, Math.abs(curX - startPct.x));
        const h = Math.max(12, Math.abs(curY - startPct.y));
        marquee.remove();
        newBox = {
          id: `b${++idSeq}`,
          type: activeCreateType,
          x,
          y,
          w: Math.min(100 - x, w),
          h,
          pinned: false,
          variant: activeCreateType === 'dinamico' ? 'aurora' : undefined,
          text: activeCreateType === 'texto' ? '' : defaultTextForType(activeCreateType),
        };
      } else {
        const x = Math.min(64, Math.max(2, startPct.x));
        const y = Math.min(76, Math.max(2, startPct.y));
        const defaultH = TEXT_LIKE_TYPES.has(activeCreateType) ? 14 : 26;
        newBox = {
          id: `b${++idSeq}`,
          type: activeCreateType,
          x,
          y,
          w: 34,
          h: defaultH,
          pinned: false,
          variant: activeCreateType === 'dinamico' ? 'aurora' : undefined,
          text: activeCreateType === 'texto' ? '' : defaultTextForType(activeCreateType),
        };
      }

      // Desarma após desenhar (segurar Shift mantém armado para desenhar vários!)
      if (armedType && !ev.shiftKey) {
        setArmedType(null);
      }

      boxes.push(newBox);
      selectedId = newBox.id;
      multiSelected.clear();
      isStructured = false;
      freeSnapshot = null;
      render(TEXT_LIKE_TYPES.has(activeCreateType) ? newBox.id : null);
    };

    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
  });

  updateNdjsonStatus();

  if (focusId) {
    const target = canvas.querySelector(`[data-id="${focusId}"] .block-editable`);
    if (target) {
      target.focus();
      placeCaretAtEnd(target);
    }
  }
}

function updateNdjsonStatus() {
  statusEl.innerHTML = '';
}

// ── Utilitários & Atalhos Globais ────────────────────────────────────────
function placeCaretAtEnd(el) {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function escapeHtml(str) {
  return String(str).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

document.getElementById('btn-reset').addEventListener('click', () => {
  resetSlide();
  render();
  showToast('Slide restaurado');
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Shift') {
    document.getElementById('canvas')?.classList.add('is-shift-create');
  }

  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyG' && multiSelected.size >= 2) {
    e.preventDefault();
    mergeSelectedBoxes();
    return;
  }

  if (e.altKey && e.code === 'KeyL') {
    e.preventDefault();
    if (e.shiftKey) revertToFree();
    else if (dockOpen) previewPreset(dockPresetIdx + 1);
    else openDock();
    return;
  }

  if (e.key === 'Escape' && armedType) {
    e.preventDefault();
    setArmedType(null);
    render();
    return;
  }

  const editing = document.activeElement?.isContentEditable || document.activeElement?.tagName === 'INPUT';
  if (!editing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'b') {
    e.preventDefault();
    const btn = document.getElementById('btn-insert-block');
    if (btn) {
      openPalette(btn, (type) => {
        setArmedType(type);
        render();
      });
    }
    return;
  }

  if (e.key === 'Escape' && cutTarget) {
    e.preventDefault();
    cutTarget = null;
    render();
    return;
  }

  if (dockOpen) {
    if (e.key === 'Tab') {
      e.preventDefault();
      dockExpanded = !dockExpanded;
      render();
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const max = dockExpanded ? DOCK_PRESETS.length : 4;
      previewPreset((dockPresetIdx + 1) % max);
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const max = dockExpanded ? DOCK_PRESETS.length : 4;
      previewPreset((dockPresetIdx - 1 + max) % max);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      confirmDock();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      revertToFree();
      return;
    }
  }
});

document.addEventListener('keyup', (e) => {
  if (e.key === 'Shift') {
    document.getElementById('canvas')?.classList.remove('is-shift-create');
  }
});

// Inicialização
resetSlide();
render();
