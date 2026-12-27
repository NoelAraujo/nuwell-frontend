// MOTOR PURO DE LAYOUT LIVRE: geometria em porcentagem (0..100), seleção por laço,
// redimensionamento, divisão, alinhamento parcial, prefixos rápidos e compilação
// determinística de posições livres para `Grade` válida.
import {
  PESO_INTRINSECO_BLOCO,
  VAZIO,
  ordemDeLeitura,
  retangulos,
  validarGrade,
  type Grade,
  type Retangulo,
} from './grade.ts';
import type { Block, BlockId, BlockType, Slide } from '../types.ts';

/** Retângulo livre em porcentagem do slide: `[x, y, w, h]` (`0..100`). */
export type PosicaoLivre = [number, number, number, number];

export type ModoAlinhamentoBlocos =
  | 'topo'
  | 'centroVertical'
  | 'base'
  | 'esquerda'
  | 'centroHorizontal'
  | 'direita'
  | 'largura'
  | 'altura'
  | 'distribuirHorizontal'
  | 'distribuirVertical';

/** Alinha posições em torno da caixa envolvente; distribuição exige três blocos. */
export function alinharBlocos(posicoes: ReadonlyArray<PosicaoLivre>, modo: ModoAlinhamentoBlocos): PosicaoLivre[] {
  const saida = posicoes.map((pos) => [...pos] as PosicaoLivre);
  if (saida.length < 2) return saida;
  const minX = Math.min(...saida.map(([x]) => x));
  const minY = Math.min(...saida.map(([, y]) => y));
  const maxX = Math.max(...saida.map(([x, , w]) => x + w));
  const maxY = Math.max(...saida.map(([, y, , h]) => y + h));
  const primeiro = saida[0]!;
  if (modo === 'largura') return saida.map(([x, y, , h]) => [Math.min(x, 100 - primeiro[2]), y, primeiro[2], h]);
  if (modo === 'altura') return saida.map(([x, y, w]) => [x, Math.min(y, 100 - primeiro[3]), w, primeiro[3]]);
  if (modo === 'topo') return saida.map(([x, , w, h]) => [x, minY, w, h]);
  if (modo === 'base') return saida.map(([x, , w, h]) => [x, maxY - h, w, h]);
  if (modo === 'centroVertical') return saida.map(([x, , w, h]) => [x, (minY + maxY - h) / 2, w, h]);
  if (modo === 'esquerda') return saida.map(([, y, w, h]) => [minX, y, w, h]);
  if (modo === 'direita') return saida.map(([, y, w, h]) => [maxX - w, y, w, h]);
  if (modo === 'centroHorizontal') return saida.map(([, y, w, h]) => [(minX + maxX - w) / 2, y, w, h]);
  if (saida.length < 3) return saida;
  const vertical = modo === 'distribuirVertical';
  const eixo = vertical ? 1 : 0;
  const tamanho = vertical ? 3 : 2;
  const ordenados = [...saida].sort((a, b) => a[eixo] - b[eixo]);
  const total = ordenados.reduce((soma, pos) => soma + pos[tamanho], 0);
  const espaco = ((vertical ? maxY - minY : maxX - minX) - total) / (ordenados.length - 1);
  let cursor = vertical ? minY : minX;
  for (const pos of ordenados) {
    pos[eixo] = Math.max(0, Math.min(100 - pos[tamanho], cursor));
    cursor += pos[tamanho] + espaco;
  }
  return saida;
}

/** Direções de redimensionamento pelas bordas e cantos de um bloco livre. */
export type DirecaoResize = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

const GAP_DIVISAO = 1.5;
const GAP_ALINHAMENTO = 2;

const arredondar2 = (valor: number): number => Math.round(valor * 100) / 100;

const limitar = (valor: number, min: number, max: number): number => {
  if (max < min) return min;
  return Math.min(Math.max(valor, min), max);
};

/**
 * Retorna os ids dos itens cujas caixas intersectam o retângulo do laço de seleção.
 * Suporta arrastos com `w` ou `h` negativos.
 */
export function hitTestLaco(
  laco: { x: number; y: number; w: number; h: number },
  itens: ReadonlyArray<{ id: BlockId; pos: PosicaoLivre }>,
): BlockId[] {
  const lx0 = Math.min(laco.x, laco.x + laco.w);
  const lx1 = Math.max(laco.x, laco.x + laco.w);
  const ly0 = Math.min(laco.y, laco.y + laco.h);
  const ly1 = Math.max(laco.y, laco.y + laco.h);

  const atingidos: BlockId[] = [];
  for (const item of itens) {
    const [x, y, w, h] = item.pos;
    if (x < lx1 && x + w > lx0 && y < ly1 && y + h > ly0) {
      atingidos.push(item.id);
    }
  }
  return atingidos;
}

/**
 * Aplica um delta `(dx, dy)` em porcentagem sobre `orig` na `direcao` informada,
 * respeitando limites mínimos, altura máxima e os contornos do slide (`0..100`).
 */
export function aplicarResizePosicao(
  orig: PosicaoLivre,
  direcao: DirecaoResize,
  dx: number,
  dy: number,
  limites?: { minW?: number; minH?: number; maxH?: number },
): PosicaoLivre {
  const [ox, oy, ow, oh] = orig;
  const or = ox + ow;
  const ob = oy + oh;

  const minW = Math.max(1, Math.min(limites?.minW ?? 12, 100));
  const minH = Math.max(1, Math.min(limites?.minH ?? 8, 100));
  const maxH = Math.max(minH, limites?.maxH ?? 100);
  const tetoY = Math.max(100, maxH);

  let x = ox;
  let y = oy;
  let w = ow;
  let h = oh;

  if (direcao.includes('e')) {
    const novoR = limitar(or + dx, Math.min(100, ox + minW), 100);
    w = Math.max(minW, novoR - ox);
    if (ox + w > 100) w = Math.max(0, 100 - ox);
  } else if (direcao.includes('w')) {
    const maxX = Math.max(0, or - minW);
    x = limitar(ox + dx, 0, maxX);
    w = or - x;
  }

  if (direcao.includes('s')) {
    const tetoInferior = Math.min(tetoY, oy + maxH);
    const novoB = limitar(ob + dy, Math.min(tetoInferior, oy + minH), tetoInferior);
    h = novoB - oy;
  } else if (direcao.includes('n')) {
    const minY = Math.max(0, ob - maxH);
    const maxY = Math.max(minY, ob - minH);
    y = limitar(oy + dy, minY, maxY);
    h = ob - y;
  }

  return [arredondar2(x), arredondar2(y), arredondar2(w), arredondar2(h)];
}

/**
 * Divide uma posição livre em duas metades não sobrepostas no eixo escolhido:
 * - `'vertical'`: corte vertical (esquerda / direita); recusa quando `w < 24`.
 * - `'horizontal'`: corte horizontal (cima / baixo); recusa quando `h < 16`.
 * A proporção é limitada à faixa `0.22..0.78`.
 */
export function dividirPosicao(
  orig: PosicaoLivre,
  eixo: 'vertical' | 'horizontal',
  proporcao = 0.5,
): { primeira: PosicaoLivre; segunda: PosicaoLivre } | null {
  const [x, y, w, h] = orig;
  if (eixo === 'vertical' && w < 24) return null;
  if (eixo === 'horizontal' && h < 16) return null;

  const p = limitar(Number.isFinite(proporcao) ? proporcao : 0.5, 0.22, 0.78);

  if (eixo === 'vertical') {
    const disponivel = w - GAP_DIVISAO;
    const w1 = arredondar2(disponivel * p);
    const w2 = arredondar2(disponivel - w1);
    return {
      primeira: [arredondar2(x), arredondar2(y), w1, arredondar2(h)],
      segunda: [arredondar2(x + w1 + GAP_DIVISAO), arredondar2(y), w2, arredondar2(h)],
    };
  }

  const disponivel = h - GAP_DIVISAO;
  const h1 = arredondar2(disponivel * p);
  const h2 = arredondar2(disponivel - h1);
  return {
    primeira: [arredondar2(x), arredondar2(y), arredondar2(w), h1],
    segunda: [arredondar2(x), arredondar2(y + h1 + GAP_DIVISAO), arredondar2(w), h2],
  };
}

/**
 * Divide texto em duas partes preservando quebras de linha:
 * - 2+ linhas: `ceil(n/2)` linhas no primeiro e o restante no segundo.
 * - 1 linha (ou vazio): mantém tudo no primeiro e retorna `''` no segundo.
 */
export function dividirTextoInteligente(texto: string): { primeiro: string; segundo: string } {
  const linhas = texto.split(/\r?\n/);
  if (linhas.length <= 1) return { primeiro: texto, segundo: '' };
  const corte = Math.ceil(linhas.length / 2);
  return {
    primeiro: linhas.slice(0, corte).join('\n'),
    segundo: linhas.slice(corte).join('\n'),
  };
}

const MAX_COLUNAS_DO_RASCUNHO = 4;
const somar = (valores: number[]): number => valores.reduce((total, v) => total + v, 0);

interface BlocoPosicionado {
  id: BlockId;
  type: BlockType;
  pos: PosicaoLivre;
}

const pesoLinhaBloco = (bloco: BlocoPosicionado): number => {
  const pesoTipo = PESO_INTRINSECO_BLOCO[bloco.type] ?? 1;
  if (bloco.type === 'titulo') return Math.max(0.2, pesoTipo);
  const pesoAltura = bloco.pos[3] > 0 ? bloco.pos[3] / 35 : pesoTipo;
  return arredondar2(limitar((pesoTipo + pesoAltura) / 2, 0.25, 2.5));
};

const sobreposicaoVertical = (a: PosicaoLivre, b: PosicaoLivre): boolean => {
  const [, ay, , ah] = a;
  const [, by, , bh] = b;
  const cyA = ay + ah / 2;
  const cyB = by + bh / 2;
  const tolerancia = Math.max(10, Math.min(ah, bh) * 0.45);
  if (Math.abs(cyA - cyB) <= tolerancia) return true;
  const inter = Math.min(ay + ah, by + bh) - Math.max(ay, by);
  const menorAltura = Math.max(1, Math.min(ah, bh));
  return inter / menorAltura >= 0.45;
};

/**
 * Compila um conjunto de blocos livres em uma `Grade` válida (`validarGrade() === []`).
 * - Ignora blocos `pinned`.
 * - Coloca `titulo` (ou bloco largo no topo `y < 14 && w > 45`) como faixa superior.
 * - Agrupa silenciosamente blocos próximos verticalmente em linhas.
 * - Blocos lado a lado viram colunas (até 4), com larguras aproximadas às do rascunho.
 */
export function compilarPosicoesParaGrade(
  blocos: ReadonlyArray<{ id: BlockId; type: BlockType; pos?: PosicaoLivre; pinned?: boolean }>,
): Grade {
  const ativosBrutos = blocos.filter((b) => !b.pinned);
  if (ativosBrutos.length === 0) {
    return { colunas: [1], linhas: [1], areas: [[VAZIO]] };
  }

  // Deduplica por id para garantir que nenhum bloco forme área desconexa na grade.
  const vistos = new Set<BlockId>();
  const ativos: BlocoPosicionado[] = [];
  ativosBrutos.forEach((b, idx) => {
    if (vistos.has(b.id)) return;
    vistos.add(b.id);
    const pos: PosicaoLivre = b.pos ?? [4, Math.min(84, 6 + idx * 22), 92, 18];
    ativos.push({ id: b.id, type: b.type, pos });
  });

  if (ativos.length === 1) {
    const unico = ativos[0]!;
    return { colunas: [1], linhas: [pesoLinhaBloco(unico)], areas: [[unico.id]] };
  }

  // Identifica a faixa superior: prioridade para `titulo` mais alto; senão bloco largo no topo.
  const candidatosTitulo = ativos
    .filter((b) => b.type === 'titulo')
    .sort((a, b) => a.pos[1] - b.pos[1] || a.pos[0] - b.pos[0]);
  const candidatosLargoTopo = ativos
    .filter((b) => b.pos[1] < 14 && b.pos[2] > 45)
    .sort((a, b) => a.pos[1] - b.pos[1] || b.pos[2] - a.pos[2]);

  const faixaSuperior = candidatosTitulo[0] ?? candidatosLargoTopo[0] ?? null;
  const corpo = faixaSuperior ? ativos.filter((b) => b.id !== faixaSuperior.id) : [...ativos];

  if (corpo.length === 0 && faixaSuperior) {
    return { colunas: [1], linhas: [pesoLinhaBloco(faixaSuperior)], areas: [[faixaSuperior.id]] };
  }

  // Agrupa blocos do corpo que estão próximos verticalmente na mesma faixa horizontal.
  const ordenadosY = [...corpo].sort((a, b) => a.pos[1] - b.pos[1] || a.pos[0] - b.pos[0]);
  const faixas: BlocoPosicionado[][] = [];
  for (const bloco of ordenadosY) {
    const ultima = faixas[faixas.length - 1];
    if (ultima && ultima.some((item) => sobreposicaoVertical(item.pos, bloco.pos))) {
      ultima.push(bloco);
    } else {
      faixas.push([bloco]);
    }
  }

  // Cada faixa vira uma linha, ordenada da esquerda para a direita; acima de 4 blocos ela quebra.
  const linhasCorpo: BlocoPosicionado[][] = [];
  for (const faixa of faixas) {
    const ordenadosX = [...faixa].sort((a, b) => a.pos[0] - b.pos[0] || a.pos[1] - b.pos[1]);
    for (let i = 0; i < ordenadosX.length; i += MAX_COLUNAS_DO_RASCUNHO) {
      linhasCorpo.push(ordenadosX.slice(i, i + MAX_COLUNAS_DO_RASCUNHO));
    }
  }

  // Larguras tiradas das linhas cheias, sem deixar uma coluna muito longe da divisão igual.
  const total = Math.max(1, ...linhasCorpo.map((linha) => linha.length));
  const cheias = linhasCorpo.filter((linha) => linha.length === total);
  const colunas = Array.from({ length: total }, (_, c) => {
    if (total === 1) return 1;
    const fracao =
      somar(cheias.map((linha) => linha[c]!.pos[2] / Math.max(1, somar(linha.map((b) => b.pos[2]))))) / cheias.length;
    return arredondar2(limitar(fracao, 0.72 / total, 1.28 / total) * total);
  });
  // Uma linha com menos blocos que colunas reparte as colunas entre eles.
  const repartir = (linha: BlocoPosicionado[]): string[] =>
    Array.from({ length: total }, (_, c) => linha[Math.floor((c * linha.length) / total)]!.id);

  const areas: string[][] = [];
  const linhas: number[] = [];

  if (faixaSuperior) {
    areas.push(repartir([faixaSuperior]));
    linhas.push(pesoLinhaBloco(faixaSuperior));
  }

  for (const linha of linhasCorpo) {
    areas.push(repartir(linha));
    linhas.push(Math.max(...linha.map(pesoLinhaBloco)));
  }

  const grade: Grade = { colunas, linhas, areas };
  if (validarGrade(grade).length > 0) {
    return {
      colunas: [1],
      linhas: ativos.map((b) => pesoLinhaBloco(b)),
      areas: ativos.map((b) => [b.id]),
    };
  }
  return grade;
}

/**
 * Alinha apenas os itens selecionados (ignorando `pinned` e não selecionados)
 * dentro da própria caixa envolvente, distribuindo-os uniformemente no eixo dominante.
 */
export function alinharSelecaoParcial(
  itens: ReadonlyArray<{ id: BlockId; pos: PosicaoLivre; pinned?: boolean }>,
  selecionados: ReadonlySet<BlockId>,
): Map<BlockId, PosicaoLivre> {
  const resultado = new Map<BlockId, PosicaoLivre>();
  const alvo = itens.filter((item) => selecionados.has(item.id) && !item.pinned);
  if (alvo.length < 2) return resultado;

  let minX = 100;
  let minY = 100;
  let maxX = 0;
  let maxY = 0;
  let minCx = 100;
  let maxCx = 0;
  let minCy = 100;
  let maxCy = 0;

  for (const item of alvo) {
    const [x, y, w, h] = item.pos;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
    const cx = x + w / 2;
    const cy = y + h / 2;
    minCx = Math.min(minCx, cx);
    maxCx = Math.max(maxCx, cx);
    minCy = Math.min(minCy, cy);
    maxCy = Math.max(maxCy, cy);
  }

  minX = limitar(minX, 0, 100);
  minY = limitar(minY, 0, 100);
  maxX = limitar(maxX, minX, 100);
  maxY = limitar(maxY, minY, 100);

  const n = alvo.length;
  const horizontal = maxCx - minCx >= maxCy - minCy;

  if (horizontal) {
    const ordenados = [...alvo].sort((a, b) => a.pos[0] - b.pos[0] || a.pos[1] - b.pos[1]);
    const larguraTotal = Math.max(n * 8, maxX - minX);
    const gap = larguraTotal > GAP_ALINHAMENTO * (n - 1) + n * 6 ? GAP_ALINHAMENTO : 0;
    const larguraItem = (Math.min(100 - minX, larguraTotal) - gap * (n - 1)) / n;
    const alturaMedia = alvo.reduce((acc, item) => acc + item.pos[3], 0) / n;
    const alturaAlinhada = limitar(alturaMedia, 8, Math.max(8, 100 - minY));

    ordenados.forEach((item, i) => {
      const nx = arredondar2(minX + i * (larguraItem + gap));
      resultado.set(item.id, [nx, arredondar2(minY), arredondar2(larguraItem), arredondar2(alturaAlinhada)]);
    });
  } else {
    const ordenados = [...alvo].sort((a, b) => a.pos[1] - b.pos[1] || a.pos[0] - b.pos[0]);
    const alturaTotal = Math.max(n * 8, maxY - minY);
    const gap = alturaTotal > GAP_ALINHAMENTO * (n - 1) + n * 6 ? GAP_ALINHAMENTO : 0;
    const alturaItem = (Math.min(100 - minY, alturaTotal) - gap * (n - 1)) / n;
    const larguraAlinhada = limitar(maxX - minX, 12, Math.max(12, 100 - minX));

    ordenados.forEach((item, i) => {
      const ny = arredondar2(minY + i * (alturaItem + gap));
      resultado.set(item.id, [arredondar2(minX), ny, arredondar2(larguraAlinhada), arredondar2(alturaItem)]);
    });
  }

  return resultado;
}

/**
 * Detecta prefixos de digitação rápida para converter um bloco de texto em outro tipo:
 * `# ` → titulo, `- ` → lista, `> ` → citacao, `$$` → equacao, ```` ``` ```` → codigo, `! ` → caixa.
 */
export function detectarPrefixoBloco(texto: string): { type: BlockType; textoLimpo: string } | null {
  if (texto.startsWith('# ')) return { type: 'titulo', textoLimpo: texto.slice(2) };
  if (texto.startsWith('- ')) return { type: 'lista', textoLimpo: texto.slice(2) };
  if (texto.startsWith('> ')) return { type: 'citacao', textoLimpo: texto.slice(2) };
  if (texto.startsWith('$$')) return { type: 'equacao', textoLimpo: texto.slice(2).trimStart() };
  if (texto.startsWith('```')) return { type: 'codigo', textoLimpo: texto.slice(3).trimStart() };
  if (texto.startsWith('! ')) return { type: 'caixa', textoLimpo: texto.slice(2) };
  return null;
}

function caixaGradeParaPos(caixa: Retangulo, grade: Grade): PosicaoLivre {
  const cols = grade.colunas.length > 0 ? grade.colunas : [1];
  const lins = grade.linhas.length > 0 ? grade.linhas : [1];

  const colOffsets: number[] = [0];
  for (const peso of cols) {
    colOffsets.push(colOffsets[colOffsets.length - 1]! + (peso > 0 ? peso : 1));
  }
  const linOffsets: number[] = [0];
  for (const peso of lins) {
    linOffsets.push(linOffsets[linOffsets.length - 1]! + (peso > 0 ? peso : 1));
  }

  const somaCols = colOffsets[colOffsets.length - 1]! || 1;
  const somaLins = linOffsets[linOffsets.length - 1]! || 1;

  const c0 = Math.max(0, Math.min(caixa.c0, cols.length));
  const c1 = Math.max(c0, Math.min(caixa.c1, cols.length));
  const l0 = Math.max(0, Math.min(caixa.l0, lins.length));
  const l1 = Math.max(l0, Math.min(caixa.l1, lins.length));

  const x0 = colOffsets[c0]!;
  const x1 = colOffsets[c1]!;
  const y0 = linOffsets[l0]!;
  const y1 = linOffsets[l1]!;

  return [(x0 / somaCols) * 100, (y0 / somaLins) * 100, ((x1 - x0) / somaCols) * 100, ((y1 - y0) / somaLins) * 100];
}

/**
 * Ordenação visual unificada dos blocos de um slide (grade + layout livre):
 * - Um bloco é visível se está em `slide.grid` ou possui `pos`; caso contrário é oculto
 *   (preservado na ordem original de `slide.blocks`).
 * - Sem nenhum bloco visível com `pos`, retorna `visiveis` exatamente na ordem de
 *   `ordemDeLeitura(slide.grid)`.
 * - Com algum bloco visível com `pos`, projeta cada bloco visível para `[x, y, w, h]` em `%`,
 *   agrupa em faixas horizontais por `sobreposicaoVertical`, ordena faixas por `min(y)`
 *   crescente e, dentro de cada faixa, por `x` crescente (desempate por `y`).
 */
export function ordenarBlocosVisualmente(slide: Pick<Slide, 'blocks' | 'grid'>): {
  visiveis: Block[];
  ocultos: Block[];
} {
  const areas = retangulos(slide.grid);
  const visiveisBrutos: Block[] = [];
  const ocultos: Block[] = [];

  for (const bloco of slide.blocks) {
    if (areas.has(bloco.id) || Boolean(bloco.pos)) {
      visiveisBrutos.push(bloco);
    } else {
      ocultos.push(bloco);
    }
  }

  const temPosLivre = visiveisBrutos.some((bloco) => Boolean(bloco.pos));
  if (!temPosLivre) {
    const porId = new Map(visiveisBrutos.map((bloco) => [bloco.id, bloco]));
    const visiveis = ordemDeLeitura(slide.grid).flatMap((id) => {
      const bloco = porId.get(id);
      return bloco ? [bloco] : [];
    });
    return { visiveis, ocultos };
  }

  const projetados: Array<{ bloco: Block; pos: PosicaoLivre }> = visiveisBrutos.map((bloco) => ({
    bloco,
    pos: bloco.pos ?? caixaGradeParaPos(areas.get(bloco.id)!, slide.grid),
  }));

  const ordenadosY = [...projetados].sort((a, b) => a.pos[1] - b.pos[1] || a.pos[0] - b.pos[0]);
  const faixas: Array<Array<{ bloco: Block; pos: PosicaoLivre }>> = [];

  for (const item of ordenadosY) {
    const ultima = faixas[faixas.length - 1];
    if (ultima && ultima.some((membro) => sobreposicaoVertical(membro.pos, item.pos))) {
      ultima.push(item);
    } else {
      faixas.push([item]);
    }
  }

  const minYFaixa = (faixa: ReadonlyArray<{ pos: PosicaoLivre }>): number =>
    Math.min(...faixa.map((item) => item.pos[1]));
  faixas.sort((a, b) => minYFaixa(a) - minYFaixa(b));

  const visiveis: Block[] = [];
  for (const faixa of faixas) {
    faixa.sort((a, b) => a.pos[0] - b.pos[0] || a.pos[1] - b.pos[1]);
    for (const item of faixa) {
      visiveis.push(item.bloco);
    }
  }

  return { visiveis, ocultos };
}
