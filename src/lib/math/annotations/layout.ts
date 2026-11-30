import { projetarChave } from './decoration.ts';
import type { AlvoEquacao, ComentarioEquacao, DocumentoAnotacoesEquacao, EstiloAnotacoes } from './types.ts';
import type { EstruturaEquacao, MatrizEquacao } from './structure.ts';
import { resolverRegiaoMatriz } from './reconcile.ts';
import { rotearConectoresMargem } from './routing.ts';

export interface CaixaAnotacao {
  x: number;
  y: number;
  largura: number;
  altura: number;
}
export interface MedidaAnotacao {
  largura: number;
  altura: number;
}
export type EstadoComposicao = 'sem-espaco' | 'sobreposicao-manual';
export interface ObstaculoRotaAnotacao {
  id?: string;
  caixa: CaixaAnotacao;
}
export interface PosicaoAnotacao {
  comentario: ComentarioEquacao;
  x: number;
  y: number;
  largura: number;
  altura: number;
  pendente: boolean;
  composicao?: EstadoComposicao;
}
export interface PontoConector {
  x: number;
  y: number;
}
export interface OpcoesLayoutAnotacoes {
  /** Medidas reais em pixels por id de comentário. */
  medidas?: Record<string, MedidaAnotacao>;
  /** Alternativas medidas com o mesmo conteúdo, sem persistir dimensões. */
  medidasAlternativas?: Record<string, readonly MedidaAnotacao[]>;
  /** Na exibição, reposiciona overrides que colidem sem regravar a intenção manual. */
  adaptarPosicoesManuais?: boolean;
  /** Caixa da fórmula em coordenadas normalizadas; na ausência, usa a união dos alvos medidos. */
  formula?: CaixaAnotacao;
  /** Separação mínima entre notas automáticas, em pixels. */
  espacamentoPx?: number;
  /** Caixas de folhas realmente visíveis; evita tratar grupos e a fórmula inteira como tinta. */
  obstaculos?: readonly ObstaculoRotaAnotacao[];
}
export interface ConectorAnotacao {
  id: string;
  comentario: ComentarioEquacao;
  pontos: PontoConector[];
  custo?: number;
}
export interface GeometriaMatrizRota {
  caixa: CaixaAnotacao;
  celulas: Record<string, CaixaAnotacao>;
}
export interface OpcoesRotasAnotacoes {
  alvos?: readonly AlvoEquacao[];
  /** Estrutura da fonte atual; IDs aqui são transitórios e nunca são persistidos. */
  estrutura?: EstruturaEquacao;
  /** Geometrias normalizadas por ID transitório de matriz; chave de célula "linha:coluna". */
  geometriasMatrizes?: Record<string, GeometriaMatrizRota>;
  /** Somente folhas renderizadas que podem bloquear visualmente uma rota. */
  obstaculos?: readonly ObstaculoRotaAnotacao[];
}
export interface ContextoRotasAnotacoes extends OpcoesRotasAnotacoes {
  alvos: readonly AlvoEquacao[];
  estrutura: EstruturaEquacao;
}

const limitar = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const areaSobreposta = (a: CaixaAnotacao, b: CaixaAnotacao) => {
  const largura = Math.max(0, Math.min(a.x + a.largura, b.x + b.largura) - Math.max(a.x, b.x));
  const altura = Math.max(0, Math.min(a.y + a.altura, b.y + b.altura) - Math.max(a.y, b.y));
  return largura * altura;
};
const caixaDoAlvo = (
  comentario: ComentarioEquacao,
  documento: DocumentoAnotacoesEquacao,
  caixas: Record<string, CaixaAnotacao>,
) => {
  const alvo = documento.alvos.find((item) => item.id === comentario.alvo);
  return alvo && alvo.seletor.tipo !== 'pendente' ? caixas[alvo.id] : undefined;
};
const uniao = (caixas: readonly CaixaAnotacao[]): CaixaAnotacao | undefined => {
  if (!caixas.length) return undefined;
  const x = Math.min(...caixas.map((box) => box.x)),
    y = Math.min(...caixas.map((box) => box.y));
  const right = Math.max(...caixas.map((box) => box.x + box.largura)),
    bottom = Math.max(...caixas.map((box) => box.y + box.altura));
  return { x, y, largura: right - x, altura: bottom - y };
};

function alturaEstimada(comentario: ComentarioEquacao, larguraPx: number, pendente: boolean): number {
  const caracteresPorLinha = Math.max(12, Math.floor((larguraPx - 20) / 6.5));
  const linhasTitulo = Math.max(1, Math.ceil(Array.from(comentario.titulo).length / caracteresPorLinha));
  const linhasTexto = comentario.texto
    ? Math.max(1, Math.ceil(Array.from(comentario.texto).length / caracteresPorLinha))
    : 0;
  return 18 + linhasTitulo * 16 + (linhasTexto ? 3 + linhasTexto * 16 : 0) + (pendente ? 15 : 0);
}

/** Coordinates are normalized to the block box; manual positions denote the note's top-left corner. */
export function posicionarAnotacoes(
  documento: DocumentoAnotacoesEquacao,
  caixas: Record<string, CaixaAnotacao>,
  largura: number,
  altura: number,
  opcoes: OpcoesLayoutAnotacoes = {},
): PosicaoAnotacao[] {
  const estilo = documento.estilo;
  const widthPx = Math.max(largura, 1),
    heightPx = Math.max(altura, 1);
  const noteWidthPx = Math.min(190, widthPx * 0.32);
  const gapX = (opcoes.espacamentoPx ?? 12) / widthPx,
    gapY = (opcoes.espacamentoPx ?? 12) / heightPx;
  const notes = documento.comentarios.map((comentario) => {
    const targetBox = caixaDoAlvo(comentario, documento, caixas);
    const pendente = !targetBox;
    const measured = opcoes.medidas?.[comentario.id];
    const noteWidth = limitar((measured?.largura ?? noteWidthPx) / widthPx, 0, 1);
    const noteHeightPx = measured?.altura ?? alturaEstimada(comentario, measured?.largura ?? noteWidthPx, pendente);
    const noteHeight = noteHeightPx / heightPx;
    const anchor = targetBox
      ? { x: targetBox.x + targetBox.largura / 2, y: targetBox.y + targetBox.altura / 2 }
      : { x: 0.5, y: 0.5 };
    return { comentario, targetBox, pendente, manual: comentario.posicoes?.[estilo], noteWidth, noteHeight, anchor };
  });
  const formula = opcoes.formula ?? uniao(Object.values(caixas));
  const targetBoxes = documento.alvos
    .map((alvo) => caixas[alvo.id])
    .filter((box): box is CaixaAnotacao => Boolean(box));
  const leafObstacles = opcoes.obstaculos?.length
    ? [...opcoes.obstaculos.map((item) => item.caixa), ...targetBoxes]
    : undefined;
  const obstacles = leafObstacles ?? (formula ? [formula] : Object.values(caixas));
  const projected = (x: number, y: number, w: number, h: number) => ({
    x: limitar(x, 0, Math.max(0, 1 - w)),
    y: limitar(y, 0, Math.max(0, 1 - h)),
    largura: w,
    altura: h,
  });
  const placed: PosicaoAnotacao[] = [];
  const fixedBoxes: Array<{ index: number; box: CaixaAnotacao }> = [];
  const reflow = new Set<number>();
  notes.forEach((note, index) => {
    if (!note.manual) return;
    const box = projected(note.manual.x, note.manual.y, note.noteWidth, note.noteHeight);
    const conflict =
      note.noteHeight > 1 ||
      obstacles.some((obstacle) => areaSobreposta(box, obstacle) > 0) ||
      fixedBoxes.some((item) => areaSobreposta(box, item.box) > 0);
    if (opcoes.adaptarPosicoesManuais && conflict) reflow.add(index);
    else fixedBoxes.push({ index, box });
  });
  const automatic: PosicaoAnotacao[] = [];

  const candidatesFor = (note: (typeof notes)[number], index: number): CaixaAnotacao[] => {
    const { anchor, targetBox, noteWidth: w, noteHeight: h, comentario } = note;
    const gap = Math.max(gapX, gapY);
    const verticalGap = estilo === 'chamadas' || estilo === 'chaves' ? Math.max(gapY, 24 / heightPx) : gapY;
    const targetTop = targetBox ? targetBox.y : anchor.y;
    const targetBottom = targetBox ? targetBox.y + targetBox.altura : anchor.y;
    const above = () => ({ x: anchor.x - w / 2, y: targetTop - h - verticalGap });
    const below = () => ({ x: anchor.x - w / 2, y: targetBottom + verticalGap });
    const candidates: Array<{ x: number; y: number }> = [];
    if (estilo === 'margem' && formula) {
      const rows = Math.max(1, notes.length);
      const rowY = 0.04 + index * Math.max(0.02, (0.92 - h) / rows);
      candidates.push({ x: formula.x - w - gap, y: rowY }, { x: formula.x + formula.largura + gap, y: rowY });
    } else if (estilo === 'chamadas' || estilo === 'chaves') {
      const topCandidates = [above(), { ...above(), x: anchor.x - w - gap }, { ...above(), x: anchor.x + gap }];
      const bottomCandidates = [below(), { ...below(), x: anchor.x - w - gap }, { ...below(), x: anchor.x + gap }];
      if (comentario.preferencia === 'abaixo') candidates.push(...bottomCandidates, ...topCandidates);
      else candidates.push(...topCandidates, ...bottomCandidates);
    } else {
      if (comentario.preferencia !== 'abaixo') candidates.push(above());
      if (comentario.preferencia !== 'acima') candidates.push(below());
      candidates.push({ x: anchor.x - w - gap, y: anchor.y - h / 2 }, { x: anchor.x + gap, y: anchor.y - h / 2 });
    }
    if (formula) {
      const around = (x: number, y: number) => [
        { x, y: formula.y - h - gapY },
        { x, y: formula.y + formula.altura + gapY },
        { x: formula.x - w - gapX, y },
        { x: formula.x + formula.largura + gapX, y },
      ];
      candidates.push(...around(anchor.x - w / 2, anchor.y - h / 2));
      if (note.manual) candidates.push(...around(note.manual.x, note.manual.y));
    }
    // Shared fallback rows preserve the note's measured size instead of shrinking it.
    const rowStep = h + gapY;
    for (let row = 0; row < notes.length + 2; row++) {
      const y = 0.025 + row * rowStep;
      candidates.push({ x: 0.02, y }, { x: 0.98 - w, y }, { x: 0.5 - w / 2, y });
    }
    return candidates.map((candidate) => projected(candidate.x, candidate.y, w, h));
  };
  const scoreCandidate = (
    candidate: CaixaAnotacao,
    note: (typeof notes)[number],
    occupied: readonly CaixaAnotacao[],
  ) => {
    const outOfBounds = candidate.largura > 1 || candidate.altura > 1 ? 1e9 : 0;
    const formulaOverlap = obstacles.reduce((sum, box) => sum + areaSobreposta(candidate, box), 0);
    const noteOverlap = occupied.reduce((sum, box) => sum + areaSobreposta(candidate, box), 0);
    const preferred =
      note.manual && opcoes.adaptarPosicoesManuais
        ? { x: note.manual.x + note.noteWidth / 2, y: note.manual.y + note.noteHeight / 2 }
        : note.anchor;
    const dx = candidate.x + candidate.largura / 2 - preferred.x,
      dy = candidate.y + candidate.altura / 2 - preferred.y;
    const dyTarget = candidate.y + candidate.altura / 2 - note.anchor.y;
    const preferencePenalty =
      note.comentario.preferencia === 'acima' && dyTarget > 0
        ? 0.45
        : note.comentario.preferencia === 'abaixo' && dyTarget < 0
          ? 0.45
          : 0;
    const isInteriorTarget = Boolean(
      formula &&
      note.targetBox &&
      note.targetBox.x > formula.x + formula.largura * 0.12 &&
      note.targetBox.x + note.targetBox.largura < formula.x + formula.largura * 0.88,
    );
    const isSideMargin = Boolean(
      formula &&
      (estilo === 'chamadas' || estilo === 'chaves') &&
      isInteriorTarget &&
      (candidate.x + candidate.largura <= formula.x + 1e-4 || candidate.x >= formula.x + formula.largura - 1e-4),
    );
    const sidePenalty = isSideMargin ? 0.25 : 0;
    return (
      outOfBounds +
      (formulaOverlap + noteOverlap) * 1e6 +
      Math.hypot(dx, dy) +
      preferencePenalty +
      sidePenalty +
      0.08 * Math.abs(candidate.largura - note.noteWidth)
    );
  };

  // Manual notes stay fixed; every automatic note treats them as occupied.
  notes.forEach((note, index) => {
    if (!note.manual || reflow.has(index)) return;
    const box = projected(note.manual.x, note.manual.y, note.noteWidth, note.noteHeight);
    const manualConflict =
      note.noteWidth > 1 ||
      note.noteHeight > 1 ||
      obstacles.some((obstacle) => areaSobreposta(box, obstacle) > 0) ||
      fixedBoxes.some((other) => other.index !== index && areaSobreposta(box, other.box) > 0);
    placed[index] = {
      comentario: note.comentario,
      x: box.x,
      y: box.y,
      largura: box.largura,
      altura: box.altura,
      pendente: note.pendente,
      ...(manualConflict && { composicao: 'sobreposicao-manual' }),
    };
  });

  notes.forEach((note, index) => {
    if (note.manual && !reflow.has(index)) return;
    const occupied = [
      ...fixedBoxes.map((item) => item.box),
      ...automatic.map((item) => ({ x: item.x, y: item.y, largura: item.largura, altura: item.altura })),
    ];
    const alternatives = [
      { largura: note.noteWidth * widthPx, altura: note.noteHeight * heightPx },
      ...(opcoes.medidasAlternativas?.[note.comentario.id] ?? []),
    ];
    const candidates = alternatives.flatMap((size) =>
      candidatesFor({ ...note, noteWidth: size.largura / widthPx, noteHeight: size.altura / heightPx }, index),
    );
    let best: CaixaAnotacao | undefined,
      bestScore = Infinity;
    for (const candidate of candidates) {
      const score = scoreCandidate(candidate, note, occupied);
      if (score < bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    const chosen = best ?? projected(0.02, 0.03, note.noteWidth, note.noteHeight);
    const collision =
      chosen.largura > 1 ||
      chosen.altura > 1 ||
      obstacles.some((box) => areaSobreposta(chosen, box) > 0) ||
      occupied.some((box) => areaSobreposta(chosen, box) > 0);
    const position: PosicaoAnotacao = {
      comentario: note.comentario,
      x: chosen.x,
      y: chosen.y,
      largura: chosen.largura,
      altura: chosen.altura,
      pendente: note.pendente,
      ...(collision && { composicao: 'sem-espaco' }),
    };
    placed[index] = position;
    automatic.push(position);
  });
  return placed;
}

/** Chamadas, chaves e margem compartilham o roteamento; a chave muda apenas a origem. */
export function rotasAnotacoes(
  estilo: EstiloAnotacoes,
  posicoes: readonly PosicaoAnotacao[],
  caixas: Record<string, CaixaAnotacao>,
  largura: number,
  altura: number,
  formula?: CaixaAnotacao,
  opcoes: OpcoesRotasAnotacoes = {},
): ConectorAnotacao[] {
  if (estilo === 'proximos') return [];
  const width = Math.max(largura, 1),
    height = Math.max(altura, 1);
  const formulaBox = formula ?? uniao(Object.values(caixas));
  const eligible = posicoes.flatMap((position) => {
    const target = caixas[position.comentario.alvo];
    if (!target || position.pendente) return [];
    const note = { x: position.x, y: position.y, largura: position.largura, altura: position.altura };
    let start =
      estilo === 'chaves'
        ? projetarChave(target, position, width, height).inicio
        : pontoBordaMaisProxima({ x: note.x + note.largura / 2, y: note.y + note.altura / 2 }, target);
    let escape: PontoConector[] = [];
    const matrixRoute =
      opcoes.estrutura && opcoes.alvos && opcoes.geometriasMatrizes
        ? escapeDeCelula(
            position.comentario.alvo,
            target,
            note,
            width,
            formulaBox,
            opcoes.alvos,
            opcoes.estrutura,
            opcoes.geometriasMatrizes,
            estilo === 'chaves' ? start : undefined,
          )
        : undefined;
    if (matrixRoute) {
      start = matrixRoute.inicio;
      escape = matrixRoute.escape;
    }
    const end = pontoBordaMaisProxima(start, note);
    if ((estilo === 'chamadas' || estilo === 'chaves') && formulaBox) {
      const entry = escape.at(-1) ?? start;
      const above = end.y < formulaBox.y + formulaBox.altura / 2;
      const y = limitar(above ? formulaBox.y - 12 / height : formulaBox.y + formulaBox.altura + 12 / height, 0, 1);
      const edge = 1 / Math.max(width, height);
      const hasLeafObstacles = Boolean(opcoes.obstaculos?.length);
      const verticalClear =
        hasLeafObstacles &&
        ((above && end.y <= start.y) || (!above && end.y >= start.y)) &&
        !(opcoes.obstaculos ?? []).some((obs) => {
          if (obs.id === position.comentario.alvo) return false;
          const b = obs.caixa;
          const xMin = Math.min(entry.x, end.x),
            xMax = Math.max(entry.x, end.x);
          const yMin = Math.min(entry.y, end.y),
            yMax = Math.max(entry.y, end.y);
          return b.x + b.largura > xMin && b.x < xMax && b.y + b.altura > yMin && b.y < yMax;
        });
      const exitsDirectly =
        verticalClear ||
        (end.x < formulaBox.x && start.x <= formulaBox.x + edge) ||
        (end.x > formulaBox.x + formulaBox.largura && start.x >= formulaBox.x + formulaBox.largura - edge) ||
        (end.y < formulaBox.y && start.y <= formulaBox.y + edge) ||
        (end.y > formulaBox.y + formulaBox.altura && start.y >= formulaBox.y + formulaBox.altura - edge);
      if (escape.length || !exitsDirectly) {
        const clampedY = above ? Math.max(y, end.y) : Math.min(y, end.y);
        if (!hasLeafObstacles || Math.abs(clampedY - entry.y) > edge)
          escape.push({ x: entry.x, y: hasLeafObstacles ? clampedY : y });
      }
    }
    return [{ position, target, start, end, escape }];
  });
  const bounds = formulaBox ?? { x: 0.4, y: 0.4, largura: 0.2, altura: 0.2 };
  const obstacles = opcoes.obstaculos
    ? opcoes.obstaculos.map((item) => ({ ...item.caixa, id: item.id }))
    : eligible.flatMap((item) =>
        Object.entries(caixas)
          .filter(([id]) => id !== item.position.comentario.alvo)
          .map(([id, caixa]) => ({ ...caixa, id })),
      );
  const uniqueObstacles = [
    ...new Map(
      obstacles.map((box) => [`${box.x}:${box.y}:${box.largura}:${box.altura}:${box.id ?? ''}`, box]),
    ).values(),
  ];
  const routes = rotearConectoresMargem(
    eligible.map(({ position, start, end }) => ({
      id: position.comentario.id,
      inicio: { x: start.x * width, y: start.y * height },
      fim: { x: end.x * width, y: end.y * height },
      lado: end.y < bounds.y + bounds.altura / 2 ? ('acima' as const) : ('abaixo' as const),
      escape: eligible
        .find((item) => item.position.comentario.id === position.comentario.id)!
        .escape.map((point) => ({ x: point.x * width, y: point.y * height })),
      obstaculos: [
        ...uniqueObstacles.filter((box) => box.id !== position.comentario.alvo),
        ...((estilo === 'chamadas' || estilo === 'chaves') && formulaBox && !opcoes.obstaculos?.length
          ? [formulaBox]
          : []),
        ...posicoes.filter((note) => note.comentario.id !== position.comentario.id),
      ].map(({ x, y, largura, altura }) => ({
        x: x * width,
        y: y * height,
        largura: largura * width,
        altura: altura * height,
      })),
    })),
    { x: bounds.x * width, y: bounds.y * height, largura: bounds.largura * width, altura: bounds.altura * height },
    [],
    { intervalo: 30, stub: 20, limites: { x: 0, y: 0, largura: width, altura: height } },
  );
  const byId = new Map(routes.map((route) => [route.id, route]));
  return eligible.flatMap(({ position }) => {
    const route = byId.get(position.comentario.id);
    return route
      ? [
          {
            id: route.id,
            comentario: position.comentario,
            pontos: route.pontos.map((point) => ({ x: point.x / width, y: point.y / height })),
            custo: route.custo,
          },
        ]
      : [];
  });
}

function escapeDeCelula(
  targetId: string,
  target: CaixaAnotacao,
  note: CaixaAnotacao,
  width: number,
  formula: CaixaAnotacao | undefined,
  alvos: readonly AlvoEquacao[],
  structure: EstruturaEquacao,
  geometrias: Record<string, GeometriaMatrizRota>,
  origem?: PontoConector,
): { inicio: PontoConector; escape: PontoConector[]; caixa: CaixaAnotacao } | undefined {
  const selector = alvos.find((item) => item.id === targetId)?.seletor;
  if (!selector || selector.tipo === 'pendente' || selector.tipo === 'matriz') return undefined;
  let matrix: MatrizEquacao | undefined;
  let selected: Array<{ linha: number; coluna: number }> = [];
  if (selector.tipo === 'regiaoMatriz') {
    const resolved = resolverRegiaoMatriz(selector, structure, alvos);
    if (!resolved) return undefined;
    matrix = resolved.matriz;
    for (let row = selector.linhas[0]; row < selector.linhas[1]; row++) {
      for (let column = selector.colunas[0]; column < selector.colunas[1]; column++)
        selected.push({ linha: row, coluna: column });
    }
  } else {
    matrix = structure.matrizes.find((item) =>
      item.celulas.some((cell) => selector.inicio >= cell.inicio && selector.fim <= cell.fim),
    );
    if (!matrix) return undefined;
    const cell = matrix.celulas.find((item) => selector.inicio >= item.inicio && selector.fim <= item.fim);
    if (!cell) return undefined;
    selected = [{ linha: cell.linha, coluna: cell.coluna }];
  }
  const geometry = geometrias[matrix.id];
  if (!geometry || !selected.length) return undefined;
  const formulaCenter = formula ? formula.y + formula.altura / 2 : 0.5;
  const above = note.y + note.altura / 2 < formulaCenter;
  selected.sort((a, b) =>
    above ? a.linha - b.linha || b.coluna - a.coluna : b.linha - a.linha || b.coluna - a.coluna,
  );
  const cell = selected[0]!;
  if ((above && cell.linha === 0) || (!above && cell.linha >= matrix.linhas - 1)) return undefined;
  const cellBox = geometry.celulas[`${cell.linha}:${cell.coluna}`];
  if (!cellBox) return undefined;
  const left = Boolean(origem && origem.x < target.x + target.largura / 2);
  const adjacent = geometry.celulas[`${cell.linha}:${cell.coluna + (left ? -1 : 1)}`];
  const gutterX = limitar(
    left
      ? adjacent
        ? (adjacent.x + adjacent.largura + cellBox.x) / 2
        : geometry.caixa.x - 12 / width
      : adjacent
        ? (cellBox.x + cellBox.largura + adjacent.x) / 2
        : geometry.caixa.x + geometry.caixa.largura + 12 / width,
    0,
    1,
  );
  const start = origem ?? {
    x: limitar(Math.min(target.x + target.largura + 6 / width, cellBox.x + cellBox.largura), 0, 1),
    y: limitar(cellBox.y + cellBox.altura / 2, 0, 1),
  };
  return { inicio: start, escape: [{ x: gutterX, y: start.y }], caixa: geometry.caixa };
}

/** Derives temporary matrix and leaf-obstacle geometry from measured structure nodes. */
export function criarContextoRotas(
  alvos: readonly AlvoEquacao[],
  estrutura: EstruturaEquacao,
  caixasPorNo: Record<string, CaixaAnotacao>,
): ContextoRotasAnotacoes {
  const geometriasMatrizes: Record<string, GeometriaMatrizRota> = {};
  for (const matrix of estrutura.matrizes) {
    const caixa = caixasPorNo[matrix.id];
    if (!caixa) continue;
    const celulas: Record<string, CaixaAnotacao> = {};
    for (const cell of matrix.celulas) {
      const node = estrutura.nos.find(
        (item) =>
          item.tipo === 'celula' &&
          item.matriz === matrix.id &&
          item.linha === cell.linha &&
          item.coluna === cell.coluna,
      );
      if (node && caixasPorNo[node.id]) celulas[`${cell.linha}:${cell.coluna}`] = caixasPorNo[node.id]!;
    }
    geometriasMatrizes[matrix.id] = { caixa, celulas };
  }
  const obstaculos = estrutura.nos.flatMap((node) => {
    if (node.tipo !== 'simbolo' || !caixasPorNo[node.id]) return [];
    const matchingTarget = alvos.find(
      (target) =>
        target.seletor.tipo !== 'pendente' &&
        target.seletor.tipo !== 'regiaoMatriz' &&
        target.seletor.inicio === node.inicio &&
        target.seletor.fim === node.fim &&
        target.seletor.latex === node.latex,
    );
    return [{ id: matchingTarget?.id ?? node.id, caixa: caixasPorNo[node.id]! }];
  });
  return { alvos, estrutura, geometriasMatrizes, obstaculos };
}

function pontoBordaMaisProxima(point: PontoConector, box: CaixaAnotacao): PontoConector {
  const candidates = [
    { x: box.x + box.largura / 2, y: box.y },
    { x: box.x + box.largura / 2, y: box.y + box.altura },
    { x: box.x, y: box.y + box.altura / 2 },
    { x: box.x + box.largura, y: box.y + box.altura / 2 },
  ];
  return candidates.reduce((best, item) =>
    Math.hypot(item.x - point.x, item.y - point.y) < Math.hypot(best.x - point.x, best.y - point.y) ? item : best,
  );
}

export function moverAnotacao(
  documento: DocumentoAnotacoesEquacao,
  comentarioId: string,
  estilo: EstiloAnotacoes,
  x: number,
  y: number,
): DocumentoAnotacoesEquacao {
  return {
    ...documento,
    comentarios: documento.comentarios.map((item) =>
      item.id === comentarioId
        ? { ...item, posicoes: { ...item.posicoes, [estilo]: { x: limitar(x, 0, 1), y: limitar(y, 0, 1) } } }
        : item,
    ),
  };
}

export function organizarAnotacoes(
  documento: DocumentoAnotacoesEquacao,
  estilo: EstiloAnotacoes,
): DocumentoAnotacoesEquacao {
  return {
    ...documento,
    comentarios: documento.comentarios.map(({ posicoes, ...item }) => {
      if (!posicoes || !Object.hasOwn(posicoes, estilo)) return { ...item, ...(posicoes && { posicoes }) };
      const next = { ...posicoes };
      delete next[estilo];
      return { ...item, ...(Object.keys(next).length ? { posicoes: next } : {}) };
    }),
  };
}
