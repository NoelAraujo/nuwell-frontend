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

import {
  LIMITES_FIGURA,
  validarFiguraModelo,
  type Figura,
  type Elemento,
  type Traco,
  type Vetor3,
  type Aviso,
  type Papel,
  type Camera,
} from './modelo.ts';
import type { PreparedTikzSource } from '../source.ts';
import type { NucleoTikz, ElementoNucleo, PontoNucleo } from './nucleo.ts';
import { ponto3, trechosDe, semRepetidos, elipse, PT_POR_CM } from './compilador-geometria.ts';

export interface ResultadoCompilacaoPropria {
  figura: Figura;
  avisos: Aviso[];
  ms: number;
}
type Caminho = { pontos: Vetor3[]; fechado: boolean };

const CORES_NOMEADAS = {
  black: '#000000',
  white: '#ffffff',
  red: '#ff0000',
  green: '#00ff00',
  blue: '#0000ff',
  cyan: '#00ffff',
  magenta: '#ff00ff',
  yellow: '#ffff00',
  gray: '#808080',
  grey: '#808080',
  darkgray: '#404040',
  lightgray: '#bfbfbf',
  brown: '#bf8040',
  lime: '#bfff00',
  olive: '#808000',
  orange: '#ff8000',
  pink: '#ffbfbf',
  purple: '#bf0040',
  teal: '#008080',
  violet: '#800080',
};

function hexDe(cor: string | null | undefined): string | null {
  if (!cor || cor === 'none') return null;
  if (cor[0] === '#') {
    return cor.length === 4 ? '#' + [...cor.slice(1)].map((c) => c + c).join('') : cor.slice(0, 7);
  }
  return CORES_NOMEADAS[cor.toLowerCase() as keyof typeof CORES_NOMEADAS] ?? null;
}

// Cor do TikZ → papel na paleta da identidade. `suave` marca os tons claros
// (blue!20), que no TikZ quase sempre são preenchimento.
export function papelDaCor(cor: string | null | undefined): { papel: Papel; suave: boolean } {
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
  const papel: Papel =
    h < 18 || h >= 345
      ? 'vermelho'
      : h < 48
        ? 'laranja'
        : h < 70
          ? 'amarelo'
          : h < 165
            ? 'verde'
            : h < 200
              ? 'ciano'
              : h < 262
                ? 'azul'
                : h < 300
                  ? 'roxo'
                  : 'rosa';
  return { papel, suave: l > 0.72 };
}

function pesoDoTraco(larguraPt: number): 0 | 1 | 2 | 3 {
  if (larguraPt <= 0.25) return 0;
  if (larguraPt <= 0.5) return 1;
  if (larguraPt <= 0.9) return 2;
  return 3;
}

function tracejadoDe(dash: number[] | undefined): 'solido' | 'tracejado' | 'pontilhado' {
  if (!dash || dash.length === 0) return 'solido';
  return dash[0] <= 1.2 ? 'pontilhado' : 'tracejado';
}

function temSeta(marcador: { tips?: unknown[] } | undefined): boolean {
  return Boolean(marcador && marcador.tips && marcador.tips.length > 0);
}

// ---------------------------------------------------------------------------
// Geometria: comandos de caminho → polilinhas 3D

// ---------------------------------------------------------------------------

function avaliar(fonte: string, z: [number, number], nucleo: NucleoTikz) {
  nucleo.setNuwellAxisProbe({ x: [1, 0], y: [0, 1], z });
  try {
    const parse = nucleo.parseTikz(fonte);
    const semantica = nucleo.evaluateTikzFigure(parse.figure, parse.source, { textEngine: null });
    return { parse, semantica };
  } finally {
    nucleo.setNuwellAxisProbe(null);
  }
}

function disco(el: ElementoNucleo): { centro: PontoNucleo; raio: number } | null {
  // Círculo do TikZ: elemento próprio ou caminho com dica de forma.
  if (el.kind === 'Circle' && el.center && el.radius !== undefined) return { centro: el.center, raio: el.radius };
  if (el.kind === 'Path' && el.shapeHint === 'circle') {
    const arcoCmd = el.commands?.find((c) => c.kind === 'A');
    const centroCmd = el.commands?.find((c) => c.kind === 'M');
    if (
      arcoCmd &&
      centroCmd &&
      arcoCmd.rx !== undefined &&
      arcoCmd.ry !== undefined &&
      Math.abs(arcoCmd.rx - arcoCmd.ry) < 1e-6
    ) {
      return { centro: centroCmd.to, raio: arcoCmd.rx };
    }
  }
  return null;
}

function nomear(elementos: Elemento[]): void {
  const contagem: Record<string, number> = {};
  for (const el of elementos) {
    let base: string;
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

export function compilarTikzPreparadoSincrono(
  preparado: PreparedTikzSource,
  nucleo: NucleoTikz,
): ResultadoCompilacaoPropria {
  const fonte = preparado.source;
  if (fonte.length > 50_000) throw new Error('O código TikZ excede o limite de 50 mil caracteres.');
  const inicio = performance.now();
  const a = avaliar(fonte, [0, 0], nucleo);
  const b = avaliar(fonte, [0, 1], nucleo);
  const cenaA = a.semantica.scene.elements;
  const cenaB = b.semantica.scene.elements;
  const avisosPorCodigo = new Map<string, Aviso>();
  for (const d of a.semantica.diagnostics) {
    const codigo = typeof d === 'string' ? 'diagnostico' : (d.code ?? 'diagnostico');
    const mensagem = typeof d === 'string' ? d : (d.message ?? d.code ?? 'Diagnóstico do compilador');
    avisosPorCodigo.set(codigo, { codigo, mensagem });
  }
  if (cenaA.length !== cenaB.length) {
    throw new Error('As duas avaliações da figura divergiram; não dá para recuperar a profundidade.');
  }

  // O núcleo parte um caminho que contém `plot` em vários pedaços. Para área
  // preenchida isso quebra o contorno: os pedaços vizinhos do mesmo comando do
  // fonte voltam a ser um só.
  const continuacao = new Map<number, number[]>();
  const absorvido = new Set<number>();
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

  const elementos: Elemento[] = [];
  cenaA.forEach((el, i) => {
    if (absorvido.has(i)) return;
    const par = cenaB[i];
    if (!par) return;
    const estilo = el.style;
    const origem: [number, number] | null = el.sourceRef?.sourceSpan
      ? [el.sourceRef.sourceSpan.from, el.sourceRef.sourceSpan.to]
      : null;
    const base = { id: `e${i}`, origem, oculto: false, desloc: [0, 0, 0] as Vetor3 };
    // O núcleo guarda a opacidade já separada por papel (preenchimento, traço, texto);
    // `opacity` fica em 1 mesmo com `opacity=0.3` no fonte.
    const alfaGlobal = estilo.opacity ?? 1;
    const alfaPreench = alfaGlobal * (estilo.fillOpacity ?? 1);
    const alfaTraco = alfaGlobal * (estilo.strokeOpacity ?? 1);
    const alfaTexto = alfaGlobal * (estilo.textOpacity ?? 1);
    const perde = (codigo: string, mensagem: string) => avisosPorCodigo.set(codigo, { codigo, mensagem });

    if (el.kind === 'Text') {
      const tex = (el.text ?? '').trim();
      if (!tex || !el.position || !par.position) return;
      if (alfaTexto < 0.999)
        perde('opacidade-texto', 'O texto tem opacidade explícita, que o desenho próprio não representa.');
      elementos.push({
        ...base,
        tipo: 'texto',
        pos: ponto3(el.position, par.position),
        tex,
        papel: papelDaCor(estilo.textColor ?? 'black').papel,
        cor: null,
        escala: Math.round(((estilo.fontSize ?? 9.96264) / 9.96264) * 100) / 100,
      });
      return;
    }

    const circulo = disco(el);
    const circuloB = disco(par);
    const corTraco = estilo.stroke ? papelDaCor(estilo.stroke) : null;

    if (circulo && circuloB && estilo.shadeEnabled && estilo.shading === 'ball') {
      elementos.push({
        ...base,
        tipo: 'esfera',
        centro: ponto3(circulo.centro, circuloB.centro),
        raio: circulo.raio / PT_POR_CM,
        papel: papelDaCor(estilo.ballColor).papel,
        cor: null,
        opacidade: Math.min(alfaGlobal, alfaPreench),
      });
      return;
    }

    if (circulo && circuloB && estilo.fill && !estilo.stroke && circulo.raio <= 3.6) {
      if (alfaPreench < 0.999 || (estilo.stroke && alfaTraco < 0.999)) {
        perde('opacidade-ponto', 'O ponto tem opacidade explícita, que o desenho próprio não representa.');
      }
      elementos.push({
        ...base,
        tipo: 'ponto',
        pos: ponto3(circulo.centro, circuloB.centro),
        tamanho: Math.max(1, Math.round(circulo.raio / 1.5)),
        papel: papelDaCor(estilo.fill).papel,
        cor: null,
      });
      return;
    }

    let trechos: Caminho[];
    if (el.kind === 'Circle' && el.center && par.center && el.radius !== undefined) {
      trechos = elipse(ponto3(el.center, par.center), el.radius / PT_POR_CM, el.radius / PT_POR_CM);
    } else if (el.kind === 'Ellipse' && el.center && par.center && el.rx !== undefined && el.ry !== undefined) {
      trechos = elipse(ponto3(el.center, par.center), el.rx / PT_POR_CM, el.ry / PT_POR_CM, el.rotation ?? 0);
    } else {
      trechos = trechosDe(el.commands ?? [], par.commands ?? [], Boolean(estilo.fill));
      const pedacos = continuacao.get(i);
      if (pedacos && trechos.length > 0) {
        const unido = { pontos: [...trechos[0].pontos], fechado: trechos[0].fechado };
        for (const j of pedacos) {
          const ea = cenaA[j],
            eb = cenaB[j];
          if (!ea || !eb) continue;
          for (const t of trechosDe(ea.commands ?? [], eb.commands ?? [], true)) {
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
    // Um traço tem uma só opacidade (vale para linha e área). Se o fonte pede
    // valores diferentes para contorno e preenchimento, o modelo não consegue.
    const alfas = [preenchimento ? alfaPreench : null, corTraco ? alfaTraco : null].filter(
      (v): v is number => v !== null,
    );
    const opacidade = Math.min(1, Math.max(0, alfas[0] ?? 1));
    if (alfas.some((v) => Math.abs(v - alfas[0]) > 1e-3)) {
      perde(
        'opacidade-traco-mista',
        'Contorno e preenchimento têm opacidades diferentes, que o desenho próprio não representa.',
      );
    }
    elementos.push({
      ...base,
      tipo: 'traco',
      trechos,
      traco: Boolean(corTraco),
      papel: (corTraco ?? preenchimento)?.papel ?? 'tinta',
      cor: null,
      peso: pesoDoTraco(estilo.lineWidth ?? 0.4),
      tracejado: tracejadoDe(estilo.dashArray),
      setaInicio: temSeta(estilo.markerStart),
      setaFim: temSeta(estilo.markerEnd),
      preenchimento: preenchimento ? { papel: preenchimento.papel, cor: null } : null,
      opacidade,
    });
  });

  nomear(elementos);
  const pontos = elementos.flatMap(pontosDoElemento);
  const dimensao: 2 | 3 = pontos.some((p) => Math.abs(p[2]) > 1e-8) ? 3 : 2;
  const limites = limitesDePontos(pontos);
  const figura: Figura = { versao: 1, unidade: 'cm', dimensao, camera: cameraInicial(limites), elementos };
  if (elementos.length > LIMITES_FIGURA.elementos)
    throw new Error(`A figura excede o limite de ${LIMITES_FIGURA.elementos} elementos.`);
  const erroModelo = validarFiguraModelo(figura);
  if (erroModelo) throw new Error(`Geometria TikZ excede os limites aceitos: ${erroModelo}`);
  const avisos = [...avisosPorCodigo.values()];
  return { figura, avisos, ms: performance.now() - inicio };
}

function limitesDePontos(pontos: Vetor3[]) {
  const min: Vetor3 = [Infinity, Infinity, Infinity],
    max: Vetor3 = [-Infinity, -Infinity, -Infinity];
  for (const p of pontos)
    for (let i = 0; i < 3; i += 1) {
      min[i] = Math.min(min[i], p[i]);
      max[i] = Math.max(max[i], p[i]);
    }
  if (!pontos.length)
    return { min: [0, 0, 0] as Vetor3, max: [1, 1, 1] as Vetor3, centro: [0.5, 0.5, 0.5] as Vetor3, diagonal: 1.7 };
  const centro = min.map((v, i) => (v + max[i]) / 2) as Vetor3;
  return { min, max, centro, diagonal: Math.max(1e-3, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2])) };
}
function cameraInicial(limites: ReturnType<typeof limitesDePontos>): Camera {
  const { centro, diagonal } = limites;
  const distancia = Math.max(3, diagonal * 1.8);
  const plana = Math.abs(limites.max[2] - limites.min[2]) < 1e-8;
  return {
    alvo: centro,
    posicao: plana
      ? [centro[0], centro[1], centro[2] + distancia]
      : [centro[0] + distancia * 0.65, centro[1] + distancia * 0.75, centro[2] + distancia * 0.65],
    cima: [0, 1, 0],
  };
}

// ---------------------------------------------------------------------------
// Utilidades usadas pelos dois desenhos

/** Ponto deslocado pelo `desloc` do elemento (arraste/edição no estúdio). */
export function mover(p: Vetor3, d: Vetor3 = [0, 0, 0]): Vetor3 {
  return [p[0] + d[0], p[1] + d[1], p[2] + d[2]];
}

export function pontosDoElemento(el: Elemento): Vetor3[] {
  const d = el.desloc ?? [0, 0, 0];
  if (el.tipo === 'traco') return el.trechos.flatMap((t) => t.pontos.map((p) => mover(p, d)));
  if (el.tipo === 'esfera') {
    const c = mover(el.centro, d);
    const r = el.raio;
    return [
      [c[0] - r, c[1] - r, c[2] - r],
      [c[0] + r, c[1] + r, c[2] + r],
    ];
  }
  return [mover(el.pos, d)];
}

export function pontosDaFigura(figura: Figura): Vetor3[] {
  return figura.elementos.filter((el) => !el.oculto).flatMap(pontosDoElemento);
}

/** A caixa da figura é a caixa dos pontos desenhados; figura vazia usa o mesmo padrão de `limitesDePontos`. */
export function limitesDaFigura(figura: Figura) {
  return limitesDePontos(pontosDaFigura(figura));
}

export function comprimentoDoElemento(el: Elemento): number {
  if (el.tipo !== 'traco') return 0;
  let total = 0;
  for (const { pontos } of el.trechos) {
    for (let i = 1; i < pontos.length; i += 1) {
      total += Math.hypot(
        pontos[i][0] - pontos[i - 1][0],
        pontos[i][1] - pontos[i - 1][1],
        pontos[i][2] - pontos[i - 1][2],
      );
    }
  }
  return total;
}

/**
 * Encurta a ponta de um traço aberto em `quanto` unidades, para a seta não ficar
 * por baixo do traço. Canvas e SVG precisam do MESMO recuo: é a mesma conta.
 */
export function apararPonta(pontos: Vetor3[], inicio: boolean, quanto: number): Vetor3[] {
  const resultado = pontos.map((p) => [...p] as Vetor3);
  const i = inicio ? 0 : resultado.length - 1;
  const j = inicio ? 1 : resultado.length - 2;
  const delta: Vetor3 = [
    resultado[i][0] - resultado[j][0],
    resultado[i][1] - resultado[j][1],
    resultado[i][2] - resultado[j][2],
  ];
  const comprimento = Math.hypot(...delta);
  if (comprimento > quanto * 1.05) {
    resultado[i] = resultado[i].map((c, k) => c - (delta[k] / comprimento) * quanto) as Vetor3;
  }
  return resultado;
}

/** Tamanho da ponta de seta em unidades do modelo: acompanha o peso e nunca passa de 40% do traço. */
export function tamanhoDaPonta(el: Traco, diagonal: number, pixelsPorUnidade: number): number {
  return Math.min(
    Math.max(diagonal * 0.021 * (1 + el.peso * 0.26), (6 + el.peso * 0.8) / pixelsPorUnidade),
    comprimentoDoElemento(el) * 0.4,
  );
}

/**
 * Em figura 2D, um traço que vem DEPOIS do primeiro texto tem de passar por cima
 * dele. Só a composição em ordem de fonte (rótulos rasterizados junto com a
 * geometria) reproduz isso — tanto no PNG quanto no desenho ao vivo.
 */
export function precisaIntercalarCamadas(figura: Figura): boolean {
  const visiveis = figura.elementos.filter((el) => !el.oculto);
  const primeiroTexto = visiveis.findIndex((el) => el.tipo === 'texto');
  return (
    figura.dimensao === 2 && primeiroTexto >= 0 && visiveis.slice(primeiroTexto + 1).some((el) => el.tipo !== 'texto')
  );
}

// Pontas de seta de um traço: [{ ponta, direcao (unitária) }].
export function setasDoElemento(el: Elemento) {
  if (el.tipo !== 'traco' || (!el.setaInicio && !el.setaFim)) return [];
  const d = el.desloc ?? [0, 0, 0];
  const setas: { ponta: Vetor3; direcao: Vetor3 }[] = [];
  const aberto = el.trechos.filter((t) => !t.fechado);
  if (aberto.length === 0) return setas;
  const direcao = (de: Vetor3, para: Vetor3): Vetor3 | null => {
    const v = [para[0] - de[0], para[1] - de[1], para[2] - de[2]];
    const n = Math.hypot(...v);
    return n < 1e-6 ? null : (v.map((c) => c / n) as Vetor3);
  };
  if (el.setaFim) {
    const p = aberto[aberto.length - 1].pontos;
    const dir = direcao(p[p.length - 2], p[p.length - 1]);
    if (dir) setas.push({ ponta: mover(p[p.length - 1], d), direcao: dir });
  }
  if (el.setaInicio) {
    const p = aberto[0].pontos;
    const dir = direcao(p[1], p[0]);
    if (dir) setas.push({ ponta: mover(p[0], d), direcao: dir });
  }
  return setas;
}
