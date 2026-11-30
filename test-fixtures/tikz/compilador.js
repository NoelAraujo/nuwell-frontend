// TikZ → modelo de figura Nuwell.
//
// O parser e o avaliador vêm do tikz-editor (vendor/tikz-core.js). Ele só entende
// o plano: (x,y,z) era avaliado descartando z. A adaptação (vendor/nuwell-eixo-z.patch)
// deixa quem chama escolher os vetores de base dos três eixos. Com isso a figura é
// avaliada DUAS vezes:
//   sonda A: x=(1,0) y=(0,1) z=(0,0)  → cada ponto sai como (X, Y)
//   sonda B: x=(1,0) y=(0,1) z=(0,1)  → cada ponto sai como (X, Y+Z)
// e Z = B.y − A.y. As duas cenas têm a mesma estrutura (mesmos caminhos, mesmos
// comandos), então a combinação é ponto a ponto. O resultado guarda coordenadas
// 3D de verdade, sem nenhuma projeção embutida — quem projeta é o desenho.
//
// O estilo do TikZ NÃO passa adiante. Do estilo original só ficam intenções:
// qual cor (como papel: "azul", "vermelho"…), qual peso de traço (0–3), se é
// tracejado, se tem seta. A identidade visual decide como isso aparece.

import { parseTikz, evaluateTikzFigure, setNuwellAxisProbe } from '../../mockups/figuras-tikz/vendor/tikz-core.js';

const PT_POR_CM = 28.4527559055;
const AMOSTRAS_CURVA = 18;

const CORES_NOMEADAS = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#00ff00', blue: '#0000ff',
  cyan: '#00ffff', magenta: '#ff00ff', yellow: '#ffff00', gray: '#808080', grey: '#808080',
  darkgray: '#404040', lightgray: '#bfbfbf', brown: '#bf8040', lime: '#bfff00',
  olive: '#808000', orange: '#ff8000', pink: '#ffbfbf', purple: '#bf0040', teal: '#008080',
  violet: '#800080'
};

function hexDe(cor) {
  if (!cor || cor === 'none') return null;
  if (cor[0] === '#') {
    return cor.length === 4 ? '#' + [...cor.slice(1)].map((c) => c + c).join('') : cor.slice(0, 7);
  }
  return CORES_NOMEADAS[cor.toLowerCase()] ?? null;
}

// Cor do TikZ → papel na paleta da identidade. `suave` marca os tons claros
// (blue!20), que no TikZ quase sempre são preenchimento.
export function papelDaCor(cor) {
  const hex = hexDe(cor);
  if (!hex) return { papel: 'tinta', suave: false };
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (s < 0.16) return { papel: l < 0.38 ? 'tinta' : 'cinza', suave: l > 0.8 };
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const papel =
    h < 18 || h >= 345 ? 'vermelho'
    : h < 48 ? 'laranja'
    : h < 70 ? 'amarelo'
    : h < 165 ? 'verde'
    : h < 200 ? 'ciano'
    : h < 262 ? 'azul'
    : h < 300 ? 'roxo'
    : 'rosa';
  return { papel, suave: l > 0.72 };
}

function pesoDoTraco(larguraPt) {
  if (larguraPt <= 0.25) return 0;
  if (larguraPt <= 0.5) return 1;
  if (larguraPt <= 0.9) return 2;
  return 3;
}

function tracejadoDe(dash) {
  if (!dash || dash.length === 0) return 'solido';
  return dash[0] <= 1.2 ? 'pontilhado' : 'tracejado';
}

function temSeta(marcador) {
  return Boolean(marcador && marcador.tips && marcador.tips.length > 0);
}

// ---------------------------------------------------------------------------
// Geometria: comandos de caminho → polilinhas 3D

function ponto3(a, b) {
  return [a.x / PT_POR_CM, a.y / PT_POR_CM, (b.y - a.y) / PT_POR_CM];
}

function bezier(p0, p1, p2, p3, saida) {
  for (let i = 1; i <= AMOSTRAS_CURVA; i += 1) {
    const t = i / AMOSTRAS_CURVA;
    const u = 1 - t;
    const k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
    saida.push([0, 1, 2].map((c) => k0 * p0[c] + k1 * p1[c] + k2 * p2[c] + k3 * p3[c]));
  }
}

// Arco no formato SVG (extremos + raios) → pontos. Os arcos do TikZ ficam no
// plano xy, então a conversão é feita em 2D e z é interpolado entre os extremos.
function arco(de, cmd, ate, saida) {
  let rx = Math.abs(cmd.rx) / PT_POR_CM;
  let ry = Math.abs(cmd.ry) / PT_POR_CM;
  if (rx < 1e-9 || ry < 1e-9) { saida.push(ate); return; }
  const phi = ((cmd.xAxisRotation || 0) * Math.PI) / 180;
  const cos = Math.cos(phi), sin = Math.sin(phi);
  const dx = (de[0] - ate[0]) / 2, dy = (de[1] - ate[1]) / 2;
  const x1 = cos * dx + sin * dy, y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) { rx *= Math.sqrt(lambda); ry *= Math.sqrt(lambda); }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  let fator = Math.sqrt(Math.max(0, num / den));
  if (cmd.largeArc === cmd.sweep) fator = -fator;
  const cxl = (fator * rx * y1) / ry, cyl = (-fator * ry * x1) / rx;
  const cx = cos * cxl - sin * cyl + (de[0] + ate[0]) / 2;
  const cy = sin * cxl + cos * cyl + (de[1] + ate[1]) / 2;
  const a0 = Math.atan2((y1 - cyl) / ry, (x1 - cxl) / rx);
  let da = Math.atan2((-y1 - cyl) / ry, (-x1 - cxl) / rx) - a0;
  if (cmd.sweep && da < 0) da += 2 * Math.PI;
  if (!cmd.sweep && da > 0) da -= 2 * Math.PI;
  const passos = Math.max(6, Math.ceil(Math.abs(da) / (Math.PI / 36)));
  for (let i = 1; i <= passos; i += 1) {
    const t = i / passos;
    const a = a0 + da * t;
    const ex = rx * Math.cos(a), ey = ry * Math.sin(a);
    saida.push([cx + cos * ex - sin * ey, cy + sin * ex + cos * ey, de[2] + (ate[2] - de[2]) * t]);
  }
}

function trechosDe(comandosA, comandosB, preenchido) {
  const trechos = [];
  let atual = null;
  const fechar = () => {
    if (atual && atual.pontos.length >= 2) trechos.push(atual);
    atual = null;
  };
  comandosA.forEach((cmd, i) => {
    const b = comandosB[i];
    if (cmd.kind === 'M') {
      // Em área preenchida, `-- plot …` chega como um novo "mover": é continuação
      // do mesmo contorno, não um trecho solto.
      if (preenchido && atual && atual.pontos.length >= 2) {
        atual.pontos.push(ponto3(cmd.to, b.to));
        return;
      }
      fechar();
      atual = { pontos: [ponto3(cmd.to, b.to)], fechado: false };
      return;
    }
    if (!atual) return;
    const de = atual.pontos[atual.pontos.length - 1];
    if (cmd.kind === 'L') atual.pontos.push(ponto3(cmd.to, b.to));
    else if (cmd.kind === 'C') {
      bezier(de, ponto3(cmd.c1, b.c1), ponto3(cmd.c2, b.c2), ponto3(cmd.to, b.to), atual.pontos);
    } else if (cmd.kind === 'A') arco(de, cmd, ponto3(cmd.to, b.to), atual.pontos);
    else if (cmd.kind === 'Z') {
      atual.fechado = true;
      const inicio = atual.pontos[0];
      const fim = atual.pontos[atual.pontos.length - 1];
      if (Math.hypot(inicio[0] - fim[0], inicio[1] - fim[1], inicio[2] - fim[2]) < 1e-6) atual.pontos.pop();
      const retomada = atual.pontos[0];
      fechar();
      atual = { pontos: [retomada], fechado: false };
    }
  });
  fechar();
  return trechos.map((t) => ({ ...t, pontos: semRepetidos(t.pontos) })).filter((t) => t.pontos.length >= 2);
}

function semRepetidos(pontos) {
  return pontos.filter((p, i) => i === 0 ||
    Math.hypot(p[0] - pontos[i - 1][0], p[1] - pontos[i - 1][1], p[2] - pontos[i - 1][2]) > 1e-7);
}

function elipse(centro, rx, ry, rotacaoGraus = 0) {
  const pontos = [];
  const phi = (rotacaoGraus * Math.PI) / 180;
  for (let i = 0; i < 72; i += 1) {
    const a = (i / 72) * 2 * Math.PI;
    const ex = rx * Math.cos(a), ey = ry * Math.sin(a);
    pontos.push([centro[0] + Math.cos(phi) * ex - Math.sin(phi) * ey,
      centro[1] + Math.sin(phi) * ex + Math.cos(phi) * ey, centro[2]]);
  }
  return [{ pontos, fechado: true }];
}

// ---------------------------------------------------------------------------

function avaliar(fonte, z) {
  setNuwellAxisProbe({ x: [1, 0], y: [0, 1], z });
  try {
    const parse = parseTikz(fonte);
    const semantica = evaluateTikzFigure(parse.figure, parse.source, { textEngine: null });
    return { parse, semantica };
  } finally {
    setNuwellAxisProbe(null);
  }
}

function disco(el) {
  // Círculo do TikZ: elemento próprio ou caminho com dica de forma.
  if (el.kind === 'Circle') return { centro: el.center, raio: el.radius };
  if (el.kind === 'Path' && el.shapeHint === 'circle') {
    const arcoCmd = el.commands.find((c) => c.kind === 'A');
    const centroCmd = el.commands.find((c) => c.kind === 'M');
    if (arcoCmd && centroCmd && Math.abs(arcoCmd.rx - arcoCmd.ry) < 1e-6) {
      return { centro: centroCmd.to, raio: arcoCmd.rx };
    }
  }
  return null;
}

function nomear(elementos) {
  const contagem = {};
  for (const el of elementos) {
    let base;
    if (el.tipo === 'texto') {
      el.nome = `Rótulo ${el.tex.replace(/\s+/g, ' ').slice(0, 22)}`;
      continue;
    }
    if (el.tipo === 'esfera') base = 'Esfera';
    else if (el.tipo === 'ponto') base = 'Ponto';
    else if (el.setaInicio || el.setaFim) base = 'Seta';
    else if (el.trechos.every((t) => t.fechado)) base = el.preenchimento ? 'Área' : 'Contorno';
    else if (el.preenchimento && !el.traco) base = 'Área';
    else if (el.trechos.some((t) => t.pontos.length > 8)) base = 'Curva';
    else base = 'Linha';
    contagem[base] = (contagem[base] ?? 0) + 1;
    el.nome = `${base} ${contagem[base]}`;
  }
}

export function compilarTikz(fonte) {
  const inicio = performance.now();
  const a = avaliar(fonte, [0, 0]);
  const b = avaliar(fonte, [0, 1]);
  const cenaA = a.semantica.scene.elements;
  const cenaB = b.semantica.scene.elements;
  const avisos = [...new Set(a.semantica.diagnostics.map((d) => (typeof d === 'string' ? d : d.code ?? d.message ?? String(d))))];
  if (cenaA.length !== cenaB.length) {
    throw new Error('As duas avaliações da figura divergiram; não dá para recuperar a profundidade.');
  }

  // O núcleo parte um caminho que contém `plot` em vários pedaços. Para área
  // preenchida isso quebra o contorno: os pedaços vizinhos do mesmo comando do
  // fonte voltam a ser um só.
  const continuacao = new Map();
  const absorvido = new Set();
  for (let i = 0; i < cenaA.length; i += 1) {
    const el = cenaA[i];
    if (el.kind !== 'Path' || !el.style.fill || el.shapeHint || absorvido.has(i)) continue;
    const pedacos = [];
    for (let j = i + 1; j < cenaA.length; j += 1) {
      const outro = cenaA[j];
      if (outro.kind !== 'Path' || outro.shapeHint || outro.sourceRef?.sourceId !== el.sourceRef?.sourceId) break;
      pedacos.push(j);
    }
    if (pedacos.length > 0) {
      continuacao.set(i, pedacos);
      pedacos.forEach((j) => absorvido.add(j));
    }
  }

  const elementos = [];
  cenaA.forEach((el, i) => {
    if (absorvido.has(i)) return;
    const par = cenaB[i];
    const estilo = el.style;
    const origem = el.sourceRef?.sourceSpan ? [el.sourceRef.sourceSpan.from, el.sourceRef.sourceSpan.to] : null;
    const base = { id: `e${i}`, origem, oculto: false, desloc: [0, 0, 0] };
    const opacidade = estilo.opacity ?? 1;

    if (el.kind === 'Text') {
      const tex = (el.text ?? '').trim();
      if (!tex) return;
      elementos.push({
        ...base,
        tipo: 'texto',
        pos: ponto3(el.position, par.position),
        tex,
        papel: papelDaCor(estilo.textColor ?? 'black').papel,
        cor: null,
        escala: Math.round(((estilo.fontSize ?? 9.96264) / 9.96264) * 100) / 100
      });
      return;
    }

    const circulo = disco(el);
    const circuloB = disco(par);
    const corTraco = estilo.stroke ? papelDaCor(estilo.stroke) : null;

    if (circulo && estilo.shadeEnabled && estilo.shading === 'ball') {
      elementos.push({
        ...base,
        tipo: 'esfera',
        centro: ponto3(circulo.centro, circuloB.centro),
        raio: circulo.raio / PT_POR_CM,
        papel: papelDaCor(estilo.ballColor).papel,
        cor: null,
        opacidade: Math.min(opacidade, estilo.fillOpacity ?? 1)
      });
      return;
    }

    if (circulo && estilo.fill && circulo.raio <= 3.6) {
      elementos.push({
        ...base,
        tipo: 'ponto',
        pos: ponto3(circulo.centro, circuloB.centro),
        tamanho: Math.max(1, Math.round(circulo.raio / 1.5)),
        papel: papelDaCor(estilo.fill).papel,
        cor: null
      });
      return;
    }

    let trechos;
    if (el.kind === 'Circle') {
      trechos = elipse(ponto3(el.center, par.center), el.radius / PT_POR_CM, el.radius / PT_POR_CM);
    } else if (el.kind === 'Ellipse') {
      trechos = elipse(ponto3(el.center, par.center), el.rx / PT_POR_CM, el.ry / PT_POR_CM, el.rotation ?? 0);
    } else {
      trechos = trechosDe(el.commands, par.commands, Boolean(estilo.fill));
      const pedacos = continuacao.get(i);
      if (pedacos && trechos.length > 0) {
        const unido = { pontos: [...trechos[0].pontos], fechado: trechos[0].fechado };
        for (const j of pedacos) {
          for (const t of trechosDe(cenaA[j].commands, cenaB[j].commands, true)) {
            unido.pontos.push(...t.pontos);
            unido.fechado = unido.fechado || t.fechado;
          }
        }
        unido.pontos = semRepetidos(unido.pontos);
        trechos = [unido];
      }
    }
    if (trechos.length === 0) return;

    const preenchimento = estilo.fill ? papelDaCor(estilo.fill) : null;
    if (!corTraco && !preenchimento) return;
    elementos.push({
      ...base,
      tipo: 'traco',
      trechos,
      traco: Boolean(corTraco),
      papel: (corTraco ?? preenchimento).papel,
      cor: null,
      peso: pesoDoTraco(estilo.lineWidth ?? 0.4),
      tracejado: tracejadoDe(estilo.dashArray),
      setaInicio: temSeta(estilo.markerStart),
      setaFim: temSeta(estilo.markerEnd),
      preenchimento: preenchimento ? { papel: preenchimento.papel, cor: null } : null,
      opacidade
    });
  });

  nomear(elementos);
  const figura = { versao: 1, dimensao: 2, cima: 'y', elementos };
  figura.dimensao = pontosDaFigura(figura).some((p) => Math.abs(p[2]) > 1e-6) ? 3 : 2;
  return { figura, avisos, ms: performance.now() - inicio };
}

// ---------------------------------------------------------------------------
// Utilidades usadas pelos dois desenhos

export function pontosDoElemento(el) {
  const d = el.desloc ?? [0, 0, 0];
  const mover = (p) => [p[0] + d[0], p[1] + d[1], p[2] + d[2]];
  if (el.tipo === 'traco') return el.trechos.flatMap((t) => t.pontos.map(mover));
  if (el.tipo === 'esfera') {
    const c = mover(el.centro);
    const r = el.raio;
    return [[c[0] - r, c[1] - r, c[2] - r], [c[0] + r, c[1] + r, c[2] + r]];
  }
  return [mover(el.pos)];
}

export function pontosDaFigura(figura) {
  return figura.elementos.filter((el) => !el.oculto).flatMap(pontosDoElemento);
}

export function limitesDaFigura(figura) {
  const pontos = pontosDaFigura(figura);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of pontos) for (let c = 0; c < 3; c += 1) {
    min[c] = Math.min(min[c], p[c]);
    max[c] = Math.max(max[c], p[c]);
  }
  if (pontos.length === 0) return { min: [0, 0, 0], max: [1, 1, 1], centro: [0.5, 0.5, 0.5], diagonal: 1.7 };
  const centro = min.map((v, c) => (v + max[c]) / 2);
  const diagonal = Math.max(1e-3, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]));
  return { min, max, centro, diagonal };
}

export function comprimentoDoElemento(el) {
  if (el.tipo !== 'traco') return 0;
  let total = 0;
  for (const { pontos } of el.trechos) {
    for (let i = 1; i < pontos.length; i += 1) {
      total += Math.hypot(pontos[i][0] - pontos[i - 1][0], pontos[i][1] - pontos[i - 1][1], pontos[i][2] - pontos[i - 1][2]);
    }
  }
  return total;
}

// Pontas de seta de um traço: [{ ponta, direcao (unitária) }].
export function setasDoElemento(el) {
  if (el.tipo !== 'traco' || (!el.setaInicio && !el.setaFim)) return [];
  const d = el.desloc ?? [0, 0, 0];
  const setas = [];
  const aberto = el.trechos.filter((t) => !t.fechado);
  if (aberto.length === 0) return setas;
  const direcao = (de, para) => {
    const v = [para[0] - de[0], para[1] - de[1], para[2] - de[2]];
    const n = Math.hypot(...v);
    return n < 1e-6 ? null : v.map((c) => c / n);
  };
  const mover = (p) => [p[0] + d[0], p[1] + d[1], p[2] + d[2]];
  if (el.setaFim) {
    const p = aberto[aberto.length - 1].pontos;
    const dir = direcao(p[p.length - 2], p[p.length - 1]);
    if (dir) setas.push({ ponta: mover(p[p.length - 1]), direcao: dir });
  }
  if (el.setaInicio) {
    const p = aberto[0].pontos;
    const dir = direcao(p[1], p[0]);
    if (dir) setas.push({ ponta: mover(p[0]), direcao: dir });
  }
  return setas;
}
