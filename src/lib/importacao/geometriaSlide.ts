// Motor compartilhado de geometria 2D e composição de slides para importadores
// baseados em coordenadas (PowerPoint `.pptx` e LibreOffice Impress `.odp`).
// Puro, sem DOM nem `fs`: roda no Node e no navegador.
//
// Responsabilidades compartilhadas:
// - Detecção de logos/marcas d'água periféricos repetidos (Passagem 0)
// - Filtro de micro-ícones decorativos
// - Promoção de imagem traseira + véu translúcido → `slide.fundo`
// - Inferência de contraste (`fundo.texto`) em fundos de imagem sem véu
// - Fusão de retângulos-card + textos internos → `caixa` (preservando cores)
// - Legendas sobrepostas em figuras
// - Detecção de roteiro numerado horizontal → `timeline`
// - Promoção heurística de título, fusão de textos empilhados e particionamento XY-Cut

import type { Block, BlockAppearance, FundoSlide, LayoutKey, PosicaoLegenda, Slide } from '../types.ts';
import { montarSlideEmColuna } from './comum.ts';
import { gradeDoLayout } from '../deck/presets.ts';
import { PADROES_TIMELINE } from '../blocos/timeline/modelo.ts';
import { luminanciaHex } from './pptxTema.ts';

export interface BoundsSlide {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RetanguloDecorativoSlide {
  bounds: BoundsSlide;
  corFundo?: string;
  alphaFundo: number;
  borda?: string;
  zOrder: number;
}

export interface ElementoSlide2D {
  blocos: Block[];
  bounds: BoundsSlide | null;
  ehTituloPrincipal: boolean;
  ehCapaCentral?: boolean;
  /** Maior tamanho de fonte (em pt) detectado no bloco, para promoção heurística de título. */
  maxFontPt?: number;
  /** Imagem extraída pronta (para possível promoção a `slide.fundo`). */
  imagemFundoCandidata?: string;
  zOrder: number;
}

export interface LogoPerifericoMediano {
  xMed: number;
  yMed: number;
}

/** Verifica se a caixa está numa faixa periférica (topo/rodapé ou laterais extremas). */
export function ehNaPeriferia(bounds: BoundsSlide): boolean {
  return bounds.y <= 0.14 || bounds.y + bounds.h >= 0.86 || bounds.x <= 0.08 || bounds.x + bounds.w >= 0.92;
}

/** Critério de tamanho/posição para candidato a logo periférico repetido. */
export function ehCandidatoLogoPeriferico(bounds: BoundsSlide): boolean {
  const area = bounds.w * bounds.h;
  return area <= 0.025 && bounds.w <= 0.22 && bounds.h <= 0.15 && ehNaPeriferia(bounds);
}

/**
 * A partir das ocorrências de mídia coletadas na Passagem 0, devolve as mídias
 * que se repetem em >= 3 slides na mesma posição periférica (ex.: logo institucional).
 */
export function detectarMediasPerifericasRepetidas(
  porMedia: Map<string, Array<{ slide: number; bounds: BoundsSlide }>>,
): Map<string, LogoPerifericoMediano> {
  const logos = new Map<string, LogoPerifericoMediano>();
  for (const [mediaPath, ocorrencias] of porMedia) {
    const slidesDistintos = new Set(ocorrencias.map((o) => o.slide)).size;
    if (slidesDistintos < 3) continue;
    const xs = ocorrencias.map((o) => o.bounds.x).sort((a, b) => a - b);
    const ys = ocorrencias.map((o) => o.bounds.y).sort((a, b) => a - b);
    const xMed = xs[Math.floor(xs.length / 2)]!;
    const yMed = ys[Math.floor(ys.length / 2)]!;
    const consistentes = ocorrencias.filter(
      (o) => Math.abs(o.bounds.x - xMed) <= 0.08 && Math.abs(o.bounds.y - yMed) <= 0.08,
    );
    if (new Set(consistentes.map((o) => o.slide)).size >= 3) {
      logos.set(mediaPath, { xMed, yMed });
    }
  }
  return logos;
}

/** Verifica se uma ocorrência específica de mídia corresponde a um logo periférico detectado. */
export function ehOcorrenciaLogoPeriferico(
  mediaPath: string,
  bounds: BoundsSlide | null,
  logos: Map<string, LogoPerifericoMediano>,
): boolean {
  if (!bounds) return false;
  const logo = logos.get(mediaPath);
  if (!logo) return false;
  return (
    ehCandidatoLogoPeriferico(bounds) &&
    Math.abs(bounds.x - logo.xMed) <= 0.08 &&
    Math.abs(bounds.y - logo.yMed) <= 0.08
  );
}

/** Linhas finas, micro-ícones decorativos ou selos pequenos em cabeçalho/rodapé que poluiriam a grade. */
export function ehMicroIconeDecorativo(bounds: BoundsSlide | null): boolean {
  if (!bounds) return false;
  // Linhas finas / divisórias
  if (bounds.w < 0.015 || bounds.h < 0.015) return true;
  const area = bounds.w * bounds.h;
  // Micro-ícones decorativos (ex.: ícones 4%×8% em roteiros/diagramas)
  if (area < 0.006 && bounds.w < 0.08 && bounds.h < 0.1) return true;
  // Selos/logos pequenos em cabeçalho ou rodapé
  const nosCantos = bounds.y < 0.1 || bounds.y + bounds.h > 0.88;
  if (nosCantos && area < 0.015 && bounds.w < 0.18 && bounds.h < 0.1) return true;
  return false;
}

function sobreposicaoIntervalo(aInicio: number, aTam: number, bInicio: number, bTam: number): number {
  return Math.max(0, Math.min(aInicio + aTam, bInicio + bTam) - Math.max(aInicio, bInicio));
}

function fracaoContida(interno: BoundsSlide, externo: BoundsSlide): number {
  const ox = sobreposicaoIntervalo(interno.x, interno.w, externo.x, externo.w);
  const oy = sobreposicaoIntervalo(interno.y, interno.h, externo.y, externo.h);
  const areaInt = Math.max(0.0001, interno.w * interno.h);
  return (ox * oy) / areaInt;
}

function textoCurtoDoElemento(el: ElementoSlide2D): string | null {
  if (el.blocos.length !== 1) return null;
  const b = el.blocos[0]!;
  if (b.type === 'texto') {
    const t = b.data.texto.trim();
    return t.length > 0 && t.length <= 140 ? t : null;
  }
  return null;
}

function inferirPosicaoLegenda(texto: BoundsSlide, imagem: BoundsSlide): PosicaoLegenda {
  const cyRel = (texto.y + texto.h / 2 - imagem.y) / Math.max(0.01, imagem.h);
  const cxRel = (texto.x + texto.w / 2 - imagem.x) / Math.max(0.01, imagem.w);
  const larguraRel = texto.w / Math.max(0.01, imagem.w);
  if (larguraRel >= 0.7 && cyRel >= 0.55) return 'faixa';
  const vert = cyRel < 0.45 ? 'superior' : 'inferior';
  const horiz = cxRel < 0.5 ? 'esquerda' : 'direita';
  return `${vert}-${horiz}`;
}

function aplicarAparenciaNoBloco(bloco: Block, patch: Partial<BlockAppearance>): Block {
  const atual = bloco.aparencia ?? {};
  const proxima: BlockAppearance = { ...atual };
  if (patch.corFundo && !proxima.corFundo) proxima.corFundo = patch.corFundo;
  if (patch.borda && !proxima.borda) proxima.borda = patch.borda;
  if (patch.corTexto && !proxima.corTexto) proxima.corTexto = patch.corTexto;
  if (patch.alinhamento && !proxima.alinhamento) proxima.alinhamento = patch.alinhamento;
  return { ...bloco, aparencia: proxima };
}

interface ResultadoPseudoTabela {
  cabecalhos: string[];
  linhas: string[][];
  consumidos: Set<ElementoSlide2D>;
  bounds: BoundsSlide;
  zOrder: number;
}

function textoCelulaPseudoTabela(el: ElementoSlide2D): string | null {
  if (el.ehTituloPrincipal || !el.bounds || el.blocos.length !== 1) return null;
  if (el.bounds.h > 0.12) return null;
  const b = el.blocos[0]!;
  const txt = b.type === 'texto' ? b.data.texto : b.type === 'titulo' && !b.data.subtitulo ? b.data.titulo : null;
  if (txt === null) return null;
  const limpo = txt.replace(/[ \t]+/g, ' ').trim();
  if (!limpo || limpo.length > 90 || limpo.includes('\n')) return null;
  return limpo;
}

/**
 * Heurística especulativa para "tabelas visuais" desenhadas como caixas de texto
 * soltas em grade 2D (>= 3 linhas horizontais alinhadas com 2..6 colunas
 * consistentemente alinhadas em X e separadas sem sobreposição).
 */
function detectarPseudoTabela(candidatos: readonly ElementoSlide2D[]): ResultadoPseudoTabela | null {
  const elegiveis: Array<{ el: ElementoSlide2D; texto: string; b: BoundsSlide; cy: number }> = [];
  for (const el of candidatos) {
    const texto = textoCelulaPseudoTabela(el);
    if (!texto || !el.bounds) continue;
    elegiveis.push({ el, texto, b: el.bounds, cy: el.bounds.y + el.bounds.h / 2 });
  }
  if (elegiveis.length < 6) return null;

  // 1) Agrupa células em linhas horizontais pela proximidade vertical (cy / sobreposição em Y).
  elegiveis.sort((a, b) => a.cy - b.cy || a.b.x - b.b.x);
  const linhasBrutas: Array<typeof elegiveis> = [];
  for (const item of elegiveis) {
    const ultima = linhasBrutas[linhasBrutas.length - 1];
    if (ultima) {
      const ref = ultima[0]!;
      const ovY = sobreposicaoIntervalo(ref.b.y, ref.b.h, item.b.y, item.b.h);
      const minH = Math.max(0.005, Math.min(ref.b.h, item.b.h));
      const mesmaLinha = Math.abs(ref.cy - item.cy) <= Math.max(0.025, 0.45 * minH) || ovY / minH >= 0.5;
      if (mesmaLinha) {
        ultima.push(item);
        continue;
      }
    }
    linhasBrutas.push([item]);
  }

  // Filtra linhas com >= 2 células sem sobreposição horizontal relevante.
  const linhasMulti: Array<typeof elegiveis> = [];
  for (const linha of linhasBrutas) {
    if (linha.length < 2 || linha.length > 6) continue;
    linha.sort((a, b) => a.b.x - b.b.x);
    let sobrepoe = false;
    for (let i = 1; i < linha.length; i += 1) {
      const ant = linha[i - 1]!.b;
      const cur = linha[i]!.b;
      if (ant.x + ant.w > cur.x + 0.025) {
        sobrepoe = true;
        break;
      }
    }
    if (!sobrepoe) linhasMulti.push(linha);
  }
  if (linhasMulti.length < 3) return null;

  // 2) Divide em sequências verticalmente contíguas (gap entre linhas <= 0.08).
  const blocosLinhas: Array<Array<typeof elegiveis>> = [];
  for (const linha of linhasMulti) {
    const grupo = blocosLinhas[blocosLinhas.length - 1];
    if (grupo) {
      const ant = grupo[grupo.length - 1]!;
      const yFimAnt = Math.max(...ant.map((c) => c.b.y + c.b.h));
      const yIniCur = Math.min(...linha.map((c) => c.b.y));
      if (yIniCur - yFimAnt <= 0.08) {
        grupo.push(linha);
        continue;
      }
    }
    blocosLinhas.push([linha]);
  }

  // Avalia o maior bloco contíguo com contagem de colunas consistente.
  blocosLinhas.sort((a, b) => b.length - a.length);
  for (const grupo of blocosLinhas) {
    if (grupo.length < 3) continue;
    const contagem = new Map<number, number>();
    for (const l of grupo) contagem.set(l.length, (contagem.get(l.length) ?? 0) + 1);
    let numCols = 0;
    let freqMax = 0;
    for (const [k, v] of contagem) {
      if (v > freqMax) {
        freqMax = v;
        numCols = k;
      }
    }
    if (numCols < 2 || freqMax < 3 || freqMax / grupo.length < 0.8) continue;

    const linhasValidas = grupo.filter((l) => l.length === numCols);

    // 3) Valida alinhamento vertical de cada coluna e separação entre colunas adjacentes.
    const medianasCol = Array.from({ length: numCols }, (_, c) => {
      const xs = linhasValidas.map((l) => l[c]!.b.x).sort((a, b) => a - b);
      const cxs = linhasValidas.map((l) => l[c]!.b.x + l[c]!.b.w / 2).sort((a, b) => a - b);
      const rs = linhasValidas.map((l) => l[c]!.b.x + l[c]!.b.w).sort((a, b) => a - b);
      const meio = Math.floor(xs.length / 2);
      return { xMed: xs[meio]!, cxMed: cxs[meio]!, rMed: rs[meio]! };
    });

    let colunasAlinhadas = true;
    for (let c = 0; c < numCols; c += 1) {
      const { xMed, cxMed } = medianasCol[c]!;
      for (const l of linhasValidas) {
        const b = l[c]!.b;
        const cx = b.x + b.w / 2;
        if (Math.abs(b.x - xMed) > 0.08 && Math.abs(cx - cxMed) > 0.08) {
          colunasAlinhadas = false;
          break;
        }
      }
      if (!colunasAlinhadas) break;
      if (c > 0 && medianasCol[c - 1]!.rMed > medianasCol[c]!.xMed + 0.025) {
        colunasAlinhadas = false;
        break;
      }
    }
    if (!colunasAlinhadas) continue;

    const consumidos = new Set<ElementoSlide2D>();
    for (const l of linhasValidas) for (const cel of l) consumidos.add(cel.el);
    const matriz = linhasValidas.map((l) => l.map((cel) => cel.texto));

    // Rejeita listas numeradas verticais (ex.: "1 | Item A", "2 | Item B", "3 | Item C")
    // onde a 1ª coluna começa em "1" já na primeira linha (sem cabeçalho).
    if (
      numCols === 2 &&
      matriz.every((linha, idx) => {
        const m = /^0?(\d+)[.)]?$/.exec(linha[0]!.trim());
        return m !== null && Number(m[1]) === idx + 1;
      })
    ) {
      continue;
    }

    const bounds = unirBounds([...consumidos]);
    const zOrder = Math.min(...[...consumidos].map((el) => el.zOrder));
    return {
      cabecalhos: matriz[0]!,
      linhas: matriz.slice(1),
      consumidos,
      bounds,
      zOrder,
    };
  }
  return null;
}

function detectarPseudoTabelaEmElementos(elementos: ElementoSlide2D[]): ElementoSlide2D[] {
  let atual = [...elementos];
  for (let tentativa = 0; tentativa < 3; tentativa += 1) {
    const tab = detectarPseudoTabela(atual);
    if (!tab) break;
    const primeiroIdx = atual.findIndex((el) => tab.consumidos.has(el));
    const blocoTabela: Block = {
      id: '',
      type: 'tabela',
      data: {
        cabecalhos: tab.cabecalhos,
        linhas: tab.linhas,
      },
    };
    atual = atual.filter((el) => !tab.consumidos.has(el));
    atual.splice(Math.max(0, primeiroIdx), 0, {
      blocos: [blocoTabela],
      bounds: tab.bounds,
      ehTituloPrincipal: false,
      zOrder: tab.zOrder,
    });
  }
  return atual;
}

/**
 * Resolve fundos implícitos (imagem traseira >= 70% + véu translúcido), funde
 * retângulos-card com textos internos (incluindo detecção de tabelas visuais 2D),
 * converte textos curtos sobre imagens em legendas sobrepostas e descarta formas decorativas.
 */
export function resolverSobreposicoesEFundo(params: {
  elementos: ElementoSlide2D[];
  decorativos: RetanguloDecorativoSlide[];
  fundoExplicito?: FundoSlide;
}): { elementos: ElementoSlide2D[]; fundo?: FundoSlide } {
  let fundo: FundoSlide | undefined = params.fundoExplicito ? { ...params.fundoExplicito } : undefined;
  let elementos = [...params.elementos];
  const decorativos = [...params.decorativos];

  // 1) Fase 1.2: Imagem em camada traseira cobrindo >= 70% do slide com outros elementos acima → `slide.fundo`.
  if (!fundo || fundo.tipo === 'cor') {
    const idxFundo = elementos.findIndex((el) => {
      if (!el.imagemFundoCandidata || !el.bounds) return false;
      const area = el.bounds.w * el.bounds.h;
      if (area < 0.7) return false;
      // Precisa haver ao menos um outro elemento acima dela no zOrder sobrepondo-a.
      return elementos.some(
        (outro) =>
          outro !== el && outro.zOrder > el.zOrder && outro.bounds && fracaoContida(outro.bounds, el.bounds!) >= 0.2,
      );
    });

    if (idxFundo >= 0) {
      const imgFundo = elementos[idxFundo]!;
      fundo = {
        tipo: 'imagem',
        imagem: imgFundo.imagemFundoCandidata!,
        ajuste: 'cover',
        texto: 'auto',
      };

      // Procura retângulo translúcido logo acima da imagem de fundo → vira `slide.fundo.veu`.
      const idxVeu = decorativos.findIndex(
        (d) =>
          d.zOrder > imgFundo.zOrder &&
          d.corFundo &&
          d.alphaFundo < 0.92 &&
          d.alphaFundo >= 0.1 &&
          d.bounds.w * d.bounds.h >= 0.65,
      );
      if (idxVeu >= 0) {
        const veu = decorativos[idxVeu]!;
        const claro = luminanciaHex(veu.corFundo!) >= 0.55;
        fundo.veu = {
          cor: claro ? 'claro' : 'escuro',
          intensidade: Math.round(veu.alphaFundo * 100) / 100,
        };
        decorativos.splice(idxVeu, 1);
      }

      elementos.splice(idxFundo, 1);
    }
  }

  // 2) Fase 2.1: Retângulo colorido/borda contendo textos/listas (>= 80%) → card (`caixa` ou `aparencia`).
  const containers = decorativos.filter(
    (d) => (d.corFundo || d.borda) && d.bounds.w >= 0.12 && d.bounds.h >= 0.08 && d.bounds.w * d.bounds.h < 0.85,
  );
  for (const card of containers) {
    const internos = elementos.filter(
      (el) =>
        el.zOrder > card.zOrder &&
        el.bounds &&
        !el.ehTituloPrincipal &&
        el.blocos.every((b) => b.type === 'texto' || b.type === 'lista' || b.type === 'titulo') &&
        fracaoContida(el.bounds, card.bounds) >= 0.8,
    );
    if (!internos.length) continue;

    internos.sort((a, b) => (a.bounds!.y ?? 0) - (b.bounds!.y ?? 0));
    const aparenciaCard: Partial<BlockAppearance> = {
      ...(card.corFundo ? { corFundo: card.corFundo } : {}),
      ...(card.borda ? { borda: card.borda } : {}),
    };

    if (internos.length >= 2) {
      // Antes de achatar os textos do card em uma `caixa`, verifica se os textos
      // internos formam uma tabela visual 2D (ex.: 7 linhas × 2 colunas alinhadas).
      const pseudoTabela = detectarPseudoTabela(internos);
      if (pseudoTabela) {
        const blocoTabela: Block = {
          id: '',
          type: 'tabela',
          data: {
            cabecalhos: pseudoTabela.cabecalhos,
            linhas: pseudoTabela.linhas,
          },
          aparencia: aparenciaCard,
        };
        const primeiroIdx = elementos.indexOf(internos[0]!);
        const sobras = internos.filter((el) => !pseudoTabela.consumidos.has(el));
        elementos = elementos.filter((el) => !pseudoTabela.consumidos.has(el));
        // Se havia um cabeçalho/título acima da tabela dentro do mesmo card, preserva-o acima.
        const boundsTabela: BoundsSlide = sobras.length
          ? {
              x: card.bounds.x,
              y: pseudoTabela.bounds.y,
              w: card.bounds.w,
              h: Math.max(0.05, card.bounds.y + card.bounds.h - pseudoTabela.bounds.y),
            }
          : card.bounds;
        elementos.splice(Math.max(0, primeiroIdx), 0, {
          blocos: [blocoTabela],
          bounds: boundsTabela,
          ehTituloPrincipal: false,
          zOrder: card.zOrder,
        });
        continue;
      }

      const primeiro = internos[0]!.blocos[0];
      const tituloCard =
        primeiro?.type === 'titulo' ? primeiro.data.titulo : primeiro?.type === 'texto' ? primeiro.data.texto : '';
      const restante = internos.slice(1).flatMap((el) => el.blocos);
      const linhasCorpo: string[] = [];
      for (const b of restante) {
        if (b.type === 'texto') linhasCorpo.push(b.data.texto);
        else if (b.type === 'lista') linhasCorpo.push(...b.data.itens.map((it) => `• ${it}`));
        else if (b.type === 'titulo') linhasCorpo.push(b.data.titulo);
      }
      if (tituloCard && linhasCorpo.length) {
        const corTituloCard = primeiro?.aparencia?.corTexto;
        const corCorpoCard = restante.find((b) => b.aparencia?.corTexto)?.aparencia?.corTexto;
        const blocoCaixa: Block = {
          id: '',
          type: 'caixa',
          data: {
            estilo: 'normal',
            titulo: tituloCard,
            texto: linhasCorpo.join('\n'),
          },
          aparencia: {
            ...aparenciaCard,
            ...(corTituloCard ? { corSecundaria: corTituloCard } : {}),
            ...(corCorpoCard ? { corTexto: corCorpoCard } : {}),
          },
        };
        const primeiroIdx = elementos.indexOf(internos[0]!);
        elementos = elementos.filter((el) => !internos.includes(el));
        elementos.splice(Math.max(0, primeiroIdx), 0, {
          blocos: [blocoCaixa],
          bounds: card.bounds,
          ehTituloPrincipal: false,
          zOrder: card.zOrder,
        });
        continue;
      }
    }

    // Caso 1 bloco dentro do retângulo: aplica fundo/borda direto na `aparencia` e usa a caixa do card.
    const alvo = internos[0]!;
    alvo.blocos = alvo.blocos.map((b) => aplicarAparenciaNoBloco(b, aparenciaCard));
    alvo.bounds = card.bounds;
  }

  // 3) Fase 2.2: Texto curto sobreposto a imagem → `legenda` com `estiloLegenda: 'sobreposta'`.
  const removidos = new Set<ElementoSlide2D>();
  for (const el of elementos) {
    if (removidos.has(el) || !el.bounds) continue;
    const texto = textoCurtoDoElemento(el);
    if (!texto) continue;
    const imagemBase = elementos.find(
      (cand) =>
        cand !== el &&
        !removidos.has(cand) &&
        cand.zOrder < el.zOrder &&
        cand.bounds &&
        cand.blocos.length === 1 &&
        cand.blocos[0]!.type === 'figura' &&
        !cand.blocos[0]!.data.legenda.trim() &&
        fracaoContida(el.bounds!, cand.bounds) >= 0.75,
    );
    if (!imagemBase) continue;
    const fig = imagemBase.blocos[0] as Extract<Block, { type: 'figura' }>;
    fig.data.legenda = texto;
    fig.data.estiloLegenda = 'sobreposta';
    fig.data.posicaoLegenda = inferirPosicaoLegenda(el.bounds, imagemBase.bounds!);
    removidos.add(el);
  }
  if (removidos.size) {
    elementos = elementos.filter((el) => !removidos.has(el));
  }

  // 4) Para fundos de imagem sem véu, infere o tom do texto ('escuro' vs 'claro')
  // pelas cores de texto explícitas já presentes no slide. Sem isso, `texto: 'auto'`
  // em imagem cai no tom escuro (tinta branca) e blocos sem cor própria (ex.: timeline)
  // ficam invisíveis sobre fundos claros de template PPTX.
  if (fundo?.tipo === 'imagem' && (!fundo.texto || fundo.texto === 'auto') && !fundo.veu) {
    let escuros = 0;
    let claros = 0;
    for (const el of elementos) {
      for (const b of el.blocos) {
        const cor = b.aparencia?.corTexto;
        if (cor && /^#[0-9a-f]{6}$/i.test(cor)) {
          if (luminanciaHex(cor) < 0.45) escuros += 1;
          else claros += 1;
        }
      }
    }
    if (escuros > claros) fundo.texto = 'escuro';
    else if (claros > escuros) fundo.texto = 'claro';
  }

  return { elementos, fundo };
}

function normalizarPesos(valores: readonly number[], minimo: number): number[] {
  const ajustados = valores.map((v) => Math.max(minimo, v));
  const soma = ajustados.reduce((acc, v) => acc + v, 0) || 1;
  return ajustados.map((v) => Math.round((v / soma) * 100) / 100);
}

function unirBounds(itens: readonly ElementoSlide2D[]): BoundsSlide {
  let x0 = 1;
  let y0 = 1;
  let x1 = 0;
  let y1 = 0;
  for (const el of itens) {
    if (!el.bounds) continue;
    x0 = Math.min(x0, el.bounds.x);
    y0 = Math.min(y0, el.bounds.y);
    x1 = Math.max(x1, el.bounds.x + el.bounds.w);
    y1 = Math.max(y1, el.bounds.y + el.bounds.h);
  }
  if (x1 <= x0 || y1 <= y0) return { x: 0, y: 0, w: 1, h: 1 };
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Promove o maior texto no topo do slide a bloco `titulo` quando o PPTX
 * (ex.: exportado do Canva/Google Slides) não usou `<p:ph type="title"/>`.
 */
function promoverTituloHeuristico(elementos: ElementoSlide2D[]): ElementoSlide2D[] {
  if (elementos.some((el) => el.ehTituloPrincipal || el.blocos.some((b) => b.type === 'titulo'))) {
    return elementos;
  }
  let melhorIdx = -1;
  let melhorScore = -1;
  for (let i = 0; i < elementos.length; i += 1) {
    const el = elementos[i]!;
    if (!el.bounds || !el.blocos.length) continue;
    if (!el.blocos.every((b) => b.type === 'texto')) continue;
    const texto = el.blocos
      .map((b) => (b as Extract<Block, { type: 'texto' }>).data.texto.trim())
      .filter(Boolean)
      .join(' ');
    if (!texto || texto.length > 180) continue;
    const pt = el.maxFontPt ?? 0;
    if (el.bounds.y > 0.28 || pt < 30) continue;
    const score = pt * 2 - el.bounds.y * 60 + el.bounds.w * 20;
    if (score > melhorScore) {
      melhorScore = score;
      melhorIdx = i;
    }
  }
  if (melhorIdx < 0) return elementos;

  return elementos.map((el, idx) => {
    if (idx !== melhorIdx) return el;
    const orig = el.blocos[0] as Extract<Block, { type: 'texto' }>;
    const textoTitulo = el.blocos
      .map((b) => (b as Extract<Block, { type: 'texto' }>).data.texto.trim())
      .filter(Boolean)
      .join(' ');
    const blocoTitulo: Block = {
      id: orig.id,
      type: 'titulo',
      data: { titulo: textoTitulo, subtitulo: '' },
      ...(orig.aparencia ? { aparencia: orig.aparencia } : {}),
    };
    return {
      ...el,
      blocos: [blocoTitulo],
      ehTituloPrincipal: true,
      ehCapaCentral: el.ehCapaCentral || ((el.maxFontPt ?? 0) >= 48 && (el.bounds?.y ?? 0) >= 0.14),
    };
  });
}

/**
 * Detecta roteiros/etapas numeradas horizontais (ex.: "01", "02", ..., "06" na
 * mesma faixa Y com rótulos alinhados abaixo de cada número) e os converte em
 * um bloco `timeline` horizontal nativo do Nuwell, descartando micro-símbolos
 * decorativos intermediários (como "?" dentro do círculo).
 */
function detectarRoteiroNumerado(elementos: ElementoSlide2D[]): ElementoSlide2D[] {
  const textoSimples = (el: ElementoSlide2D): string | null => {
    if (el.ehTituloPrincipal || !el.bounds || el.blocos.length !== 1) return null;
    const b = el.blocos[0]!;
    return b.type === 'texto' ? b.data.texto.replace(/\s+/g, ' ').trim() : null;
  };

  interface Marcador {
    el: ElementoSlide2D;
    num: number;
    quando: string;
    cx: number;
    y: number;
  }

  const marcadores: Marcador[] = [];
  for (const el of elementos) {
    const txt = textoSimples(el);
    if (!txt) continue;
    const m = /^(0?\d{1,2})\.?$/.exec(txt);
    if (!m) continue;
    const num = Number(m[1]);
    if (!Number.isInteger(num) || num < 1 || num > 20) continue;
    marcadores.push({
      el,
      num,
      quando: m[1]!,
      cx: el.bounds!.x + el.bounds!.w / 2,
      y: el.bounds!.y,
    });
  }
  if (marcadores.length < 3) return elementos;

  // Agrupa marcadores na mesma faixa horizontal (|dy| <= 0.08).
  const bandas: Marcador[][] = [];
  for (const m of [...marcadores].sort((a, b) => a.y - b.y)) {
    const banda = bandas.find((b) => Math.abs(b[0]!.y - m.y) <= 0.08);
    if (banda) banda.push(m);
    else bandas.push([m]);
  }

  const bandaValida = bandas
    .map((b) => [...b].sort((a, c) => a.cx - c.cx))
    .find((b) => {
      if (b.length < 3) return false;
      return b.every((m, idx) => m.num === idx + 1);
    });
  if (!bandaValida) return elementos;

  const usados = new Set<ElementoSlide2D>(bandaValida.map((m) => m.el));
  const eventos: Array<{ quando: string; titulo: string }> = [];
  const participantes: ElementoSlide2D[] = bandaValida.map((m) => m.el);
  let yMinRotulo = 1;
  let yMaxMarcador = 0;

  for (const m of bandaValida) {
    yMaxMarcador = Math.max(yMaxMarcador, m.el.bounds!.y + m.el.bounds!.h);
    let melhor: ElementoSlide2D | null = null;
    let melhorDist = Infinity;
    for (const cand of elementos) {
      if (usados.has(cand) || !cand.bounds) continue;
      const txt = textoSimples(cand);
      if (!txt || txt.length < 2 || txt.length > 120) continue;
      // Ignora símbolos/ícones isolados de 1-2 caracteres (ex.: "?").
      if (/^[^\p{L}\p{N}]+$/u.test(txt)) continue;
      const cyCand = cand.bounds.y;
      if (cyCand <= m.el.bounds!.y + m.el.bounds!.h * 0.4) continue;
      const cxCand = cand.bounds.x + cand.bounds.w / 2;
      const dx = Math.abs(cxCand - m.cx);
      if (dx > 0.12) continue;
      const dist = dx * 2 + (cyCand - m.el.bounds!.y);
      if (dist < melhorDist) {
        melhorDist = dist;
        melhor = cand;
      }
    }
    if (melhor) {
      usados.add(melhor);
      participantes.push(melhor);
      yMinRotulo = Math.min(yMinRotulo, melhor.bounds!.y);
      eventos.push({ quando: m.quando, titulo: textoSimples(melhor)! });
    }
  }

  if (eventos.length < 3 || eventos.length < Math.ceil(bandaValida.length * 0.75)) return elementos;

  // Descarta micro-símbolos decorativos (ex.: "?" dentro do círculo) entre os números e os rótulos.
  for (const el of elementos) {
    if (usados.has(el) || !el.bounds) continue;
    const txt = textoSimples(el);
    if (txt && txt.length <= 2 && /^[^\p{L}\p{N}]+$/u.test(txt)) {
      const cy = el.bounds.y + el.bounds.h / 2;
      if (cy >= yMaxMarcador - 0.05 && cy <= yMinRotulo + 0.05) {
        usados.add(el);
      }
    }
  }

  const blocoTimeline: Block = {
    id: '',
    type: 'timeline',
    data: {
      ...PADROES_TIMELINE,
      orientacao: 'horizontal',
      escala: 'uniforme',
      detalhe: false,
      eventos,
    },
  };

  const boundsUnidos = unirBounds(participantes);
  const zMin = Math.min(...participantes.map((p) => p.zOrder));
  const restantes = elementos.filter((el) => !usados.has(el));
  restantes.push({
    blocos: [blocoTimeline],
    bounds: boundsUnidos,
    ehTituloPrincipal: false,
    zOrder: zMin,
  });
  return restantes;
}

/**
 * Agrupamento guloso vertical: funde caixas de texto consecutivas alinhadas na
 * mesma coluna e muito próximas (ex.: rótulo + descrição, ou metadados de capa),
 * reduzindo fragmentação excessiva de linhas na grade.
 */
function fundirTextosEmpilhados(elementos: ElementoSlide2D[]): ElementoSlide2D[] {
  const ordenados = [...elementos].sort((a, b) => {
    if (!a.bounds || !b.bounds) return a.zOrder - b.zOrder;
    if (Math.abs(a.bounds.x - b.bounds.x) > 0.08) return a.bounds.x - b.bounds.x;
    return a.bounds.y - b.bounds.y;
  });

  const podeFundirTexto = (el: ElementoSlide2D) =>
    !el.ehTituloPrincipal &&
    Boolean(el.bounds) &&
    el.blocos.length === 1 &&
    el.blocos[0]!.type === 'texto' &&
    !el.blocos[0]!.aparencia?.corFundo &&
    !el.blocos[0]!.aparencia?.borda;

  const resultado: ElementoSlide2D[] = [];
  for (const el of ordenados) {
    const anterior = resultado.at(-1);
    if (anterior && podeFundirTexto(anterior) && podeFundirTexto(el)) {
      const a = anterior.bounds!;
      const b = el.bounds!;
      const overlapX = sobreposicaoIntervalo(a.x, a.w, b.x, b.w);
      const minW = Math.max(0.01, Math.min(a.w, b.w));
      const gapY = b.y - (a.y + a.h);
      if (overlapX / minW >= 0.65 && gapY >= -0.02 && gapY <= 0.045) {
        const tAnt = (anterior.blocos[0] as Extract<Block, { type: 'texto' }>).data.texto;
        const tCur = (el.blocos[0] as Extract<Block, { type: 'texto' }>).data.texto;
        anterior.blocos = [
          {
            ...anterior.blocos[0]!,
            type: 'texto',
            data: { texto: `${tAnt}\n${tCur}` },
          },
        ];
        anterior.bounds = unirBounds([anterior, el]);
        continue;
      }
    }
    resultado.push(el);
  }
  return resultado;
}

// --- Particionamento 2D Recursivo (XY-Cut Guilhotina) -------------------------

type NoXY =
  | { tipo: 'folha'; elemento: ElementoSlide2D; bounds: BoundsSlide }
  | { tipo: 'split'; eixo: 'h' | 'v'; filhos: NoXY[]; pesos: number[]; bounds: BoundsSlide };

interface CandidatoCorte {
  eixo: 'h' | 'v';
  grupos: ElementoSlide2D[][];
  folgaMinima: number;
  score: number;
}

/**
 * Encontra todos os cortes guilhotina limpos (sem interceptar caixas) ao longo de
 * um eixo (`h` = corta entre faixas Y; `v` = corta entre colunas X).
 */
function encontrarCortesNoEixo(itens: readonly ElementoSlide2D[], eixo: 'h' | 'v'): CandidatoCorte | null {
  const comBounds = itens.filter((el): el is ElementoSlide2D & { bounds: BoundsSlide } => Boolean(el.bounds));
  if (comBounds.length < 2) return null;

  const inicio = (b: BoundsSlide) => (eixo === 'h' ? b.y : b.x);
  const fim = (b: BoundsSlide) => (eixo === 'h' ? b.y + b.h : b.x + b.w);

  // Ordena pelo início no eixo e funde intervalos que se sobrepõem (com tolerância de 1.5% para encosto).
  const ordenados = [...comBounds].sort((a, b) => inicio(a.bounds) - inicio(b.bounds));
  const grupos: ElementoSlide2D[][] = [];
  const intervalos: Array<{ ini: number; fim: number }> = [];

  for (const el of ordenados) {
    const ini = inicio(el.bounds);
    const end = fim(el.bounds);
    const ultimo = intervalos.at(-1);
    if (!ultimo) {
      grupos.push([el]);
      intervalos.push({ ini, fim: end });
      continue;
    }
    const tol = 0.015;
    if (ini >= ultimo.fim - tol) {
      grupos.push([el]);
      intervalos.push({ ini, fim: end });
    } else {
      grupos.at(-1)!.push(el);
      ultimo.fim = Math.max(ultimo.fim, end);
    }
  }

  if (grupos.length < 2) return null;

  // Limita a 4 colunas horizontais para manter legibilidade da grade Nuwell.
  if (eixo === 'v' && grupos.length > 4) {
    while (grupos.length > 4) {
      // Mescla o par adjacente com menor folga entre eles.
      let melhorPar = 0;
      let menorGap = Infinity;
      for (let i = 0; i < intervalos.length - 1; i += 1) {
        const gap = intervalos[i + 1]!.ini - intervalos[i]!.fim;
        if (gap < menorGap) {
          menorGap = gap;
          melhorPar = i;
        }
      }
      grupos[melhorPar]!.push(...grupos[melhorPar + 1]!);
      intervalos[melhorPar]!.fim = Math.max(intervalos[melhorPar]!.fim, intervalos[melhorPar + 1]!.fim);
      grupos.splice(melhorPar + 1, 1);
      intervalos.splice(melhorPar + 1, 1);
    }
  }

  let folgaMinima = Infinity;
  for (let i = 0; i < intervalos.length - 1; i += 1) {
    folgaMinima = Math.min(folgaMinima, intervalos[i + 1]!.ini - intervalos[i]!.fim);
  }

  // Pontuação: favorece separação de cabeçalho largo em H, ou separação limpa de colunas em V.
  let bonus = 0;
  if (eixo === 'h') {
    const primeiroGrupo = grupos[0]!;
    if (
      primeiroGrupo.length === 1 &&
      primeiroGrupo[0]!.ehTituloPrincipal &&
      (primeiroGrupo[0]!.bounds?.w ?? 0) >= 0.5
    ) {
      bonus += 0.5;
    }
  } else {
    // Favorece corte vertical quando um lado tem figura alta e o outro tem vários itens empilhados.
    const temColunaMultipla = grupos.some((g) => g.length >= 2);
    const temColunaUnicaAlta = grupos.some((g) => g.length === 1 && (g[0]!.bounds?.h ?? 0) >= 0.35);
    if (temColunaMultipla && temColunaUnicaAlta) bonus += 0.35;
  }

  return {
    eixo,
    grupos,
    folgaMinima,
    score: Math.max(0, folgaMinima) + bonus + (grupos.length >= 2 ? 0.05 : 0),
  };
}

function particionarXY(itens: ElementoSlide2D[], profundidade = 0, maxColsPermitidas = 4): NoXY {
  const bounds = unirBounds(itens);
  if (itens.length === 1) {
    return { tipo: 'folha', elemento: itens[0]!, bounds };
  }

  const corteH = encontrarCortesNoEixo(itens, 'h');
  const corteV = profundidade < 3 && maxColsPermitidas >= 2 ? encontrarCortesNoEixo(itens, 'v') : null;

  let escolhido: CandidatoCorte | null = null;
  if (corteH && corteV) {
    escolhido = corteH.score >= corteV.score ? corteH : corteV;
  } else {
    escolhido = corteH ?? corteV;
  }

  if (!escolhido) {
    // Fallback: sem corte limpo (elementos se sobrepõem em ambos os eixos) → empilha na ordem de leitura.
    const ordenados = [...itens].sort((a, b) => {
      if (!a.bounds || !b.bounds) return a.zOrder - b.zOrder;
      if (Math.abs(a.bounds.y - b.bounds.y) > 0.04) return a.bounds.y - b.bounds.y;
      return a.bounds.x - b.bounds.x;
    });
    const filhos = ordenados.map((el) => ({
      tipo: 'folha' as const,
      elemento: el,
      bounds: el.bounds ?? bounds,
    }));
    const pesosBrutos = filhos.map((f) => Math.max(0.08, f.bounds.h));
    return { tipo: 'split', eixo: 'h', filhos, pesos: normalizarPesos(pesosBrutos, 0.08), bounds };
  }

  // Se cortamos em V, garante que a soma de colunas dos filhos não estoure `maxColsPermitidas`.
  const grupos = escolhido.grupos;
  const cotasFilhos =
    escolhido.eixo === 'v'
      ? distribuirColunas(grupos.length, Math.max(grupos.length, maxColsPermitidas))
      : grupos.map(() => maxColsPermitidas);
  const filhos = grupos.map((g, i) => particionarXY(g, profundidade + 1, cotasFilhos[i]!));
  const pesosBrutos = filhos.map((f) => (escolhido.eixo === 'h' ? f.bounds.h : f.bounds.w));
  const minPeso = escolhido.eixo === 'h' ? 0.08 : 0.16;
  return {
    tipo: 'split',
    eixo: escolhido.eixo,
    filhos,
    pesos: normalizarPesos(pesosBrutos, minPeso),
    bounds,
  };
}

interface GradeMaterializada {
  colunas: number[];
  linhas: number[];
  areas: string[][];
}

function expandirTracks(grade: GradeMaterializada, alvoCols: number, alvoLinhas: number): GradeMaterializada {
  let { colunas, linhas, areas } = grade;

  // Expande colunas proporcionalmente quando uma faixa tem menos colunas que a grade global.
  if (colunas.length < alvoCols) {
    const spans = distribuirTracksPorPeso(colunas, alvoCols);
    const novasCols: number[] = [];
    for (let c = 0; c < colunas.length; c += 1) {
      const peso = colunas[c]! / spans[c]!;
      for (let s = 0; s < spans[c]!; s += 1) novasCols.push(peso);
    }
    areas = areas.map((linha) => {
      const novaLinha: string[] = [];
      for (let c = 0; c < linha.length; c += 1) {
        for (let s = 0; s < spans[c]!; s += 1) novaLinha.push(linha[c]!);
      }
      return novaLinha;
    });
    colunas = novasCols;
  }

  // Expande linhas proporcionalmente ao peso quando uma coluna tem menos linhas que a vizinha (rowspan).
  if (linhas.length < alvoLinhas) {
    const spans = distribuirTracksPorPeso(linhas, alvoLinhas);
    const novasLinhas: number[] = [];
    const novasAreas: string[][] = [];
    for (let r = 0; r < linhas.length; r += 1) {
      const peso = linhas[r]! / spans[r]!;
      for (let s = 0; s < spans[r]!; s += 1) {
        novasLinhas.push(peso);
        novasAreas.push([...areas[r]!]);
      }
    }
    linhas = novasLinhas;
    areas = novasAreas;
  }

  return { colunas, linhas, areas };
}

function materializarNoXY(no: NoXY): GradeMaterializada {
  if (no.tipo === 'folha') {
    const blocos = no.elemento.blocos;
    return {
      colunas: [1],
      linhas: Array<number>(blocos.length).fill(1 / blocos.length),
      areas: blocos.map((b) => [b.id]),
    };
  }

  const subGrades = no.filhos.map(materializarNoXY);

  if (no.eixo === 'h') {
    // Empilha verticalmente: harmoniza número de colunas entre os filhos.
    const maxCols = Math.max(1, ...subGrades.map((g) => g.colunas.length));
    const refCols = subGrades.find((g) => g.colunas.length === maxCols)!.colunas;
    const linhas: number[] = [];
    const areas: string[][] = [];
    for (let i = 0; i < subGrades.length; i += 1) {
      const expandida = expandirTracks(subGrades[i]!, maxCols, subGrades[i]!.linhas.length);
      const pesoFaixa = no.pesos[i]!;
      for (let r = 0; r < expandida.linhas.length; r += 1) {
        linhas.push(expandida.linhas[r]! * pesoFaixa);
        areas.push(expandida.areas[r]!);
      }
    }
    return {
      colunas: normalizarPesos(refCols, 0.16),
      linhas: normalizarPesos(linhas, 0.08),
      areas,
    };
  }

  // Lado a lado (eixo === 'v'): harmoniza número de linhas entre as colunas (rowspan automático!).
  const maxLinhas = Math.max(1, ...subGrades.map((g) => g.linhas.length));
  const refLinhas = subGrades.find((g) => g.linhas.length === maxLinhas)!.linhas;
  const colunas: number[] = [];
  const areas: string[][] = Array.from({ length: maxLinhas }, () => []);

  for (let i = 0; i < subGrades.length; i += 1) {
    const expandida = expandirTracks(subGrades[i]!, subGrades[i]!.colunas.length, maxLinhas);
    const pesoCol = no.pesos[i]!;
    for (const c of expandida.colunas) colunas.push(c * pesoCol);
    for (let r = 0; r < maxLinhas; r += 1) {
      areas[r]!.push(...expandida.areas[r]!);
    }
  }

  return {
    colunas: normalizarPesos(colunas, 0.16),
    linhas: normalizarPesos(refLinhas, 0.08),
    areas,
  };
}

function distribuirColunas(qtdItens: number, totalCols: number): number[] {
  const base = Math.floor(totalCols / qtdItens);
  const resto = totalCols % qtdItens;
  return Array.from({ length: qtdItens }, (_, i) => base + (i < resto ? 1 : 0));
}

/** Distribui `total` tracks proporcionalmente aos `pesos` (método D'Hondt, mínimo 1 por item). */
function distribuirTracksPorPeso(pesos: readonly number[], total: number): number[] {
  const spans = Array<number>(pesos.length).fill(1);
  let restante = Math.max(0, total - pesos.length);
  while (restante > 0) {
    let melhorIdx = 0;
    let melhorRazao = -1;
    for (let i = 0; i < pesos.length; i += 1) {
      const razao = (pesos[i] ?? 0) / spans[i]!;
      if (razao > melhorRazao) {
        melhorRazao = razao;
        melhorIdx = i;
      }
    }
    spans[melhorIdx]! += 1;
    restante -= 1;
  }
  return spans;
}

function coletarElementosEmOrdem(no: NoXY, out: ElementoSlide2D[] = []): ElementoSlide2D[] {
  if (no.tipo === 'folha') {
    out.push(no.elemento);
    return out;
  }
  for (const filho of no.filhos) coletarElementosEmOrdem(filho, out);
  return out;
}

export function montarSlideComGeometria(params: {
  id: number;
  elementos: ElementoSlide2D[];
  fundo?: FundoSlide;
  notas?: string;
}): Slide {
  const comTitulo = promoverTituloHeuristico(params.elementos);
  const temGeometria = comTitulo.some((el) => el.bounds !== null);
  if (!temGeometria) {
    const slide = montarSlideEmColuna({
      id: params.id,
      blocos: comTitulo.flatMap((el) => el.blocos),
      notas: params.notas,
    });
    return params.fundo ? { ...slide, fundo: params.fundo } : slide;
  }

  const comRoteiro = detectarRoteiroNumerado(comTitulo);
  const comTabelas = detectarPseudoTabelaEmElementos(comRoteiro);
  const agrupados = fundirTextosEmpilhados(comTabelas);
  const arvore = particionarXY(agrupados);
  const ordenados = coletarElementosEmOrdem(arvore);

  // Atribui IDs estáveis na ordem de leitura da árvore XY.
  let contadorBlocos = 0;
  const todosBlocos: Block[] = [];
  for (const el of ordenados) {
    el.blocos = el.blocos.map((b) => {
      contadorBlocos += 1;
      const bloco = { ...b, id: b.id || `b${contadorBlocos}` } as Block;
      todosBlocos.push(bloco);
      return bloco;
    });
  }

  const gradeMat = materializarNoXY(arvore);
  const maxCols = gradeMat.colunas.length;

  // Fase 3: Capa central (`ctrTitle` + opcionalmente apenas 1 texto curto de crédito) → layout 'center'.
  const ehCapa =
    maxCols === 1 &&
    agrupados.some((el) => el.ehCapaCentral) &&
    todosBlocos.length <= 2 &&
    todosBlocos[0]?.type === 'titulo';

  if (ehCapa) {
    const blocosCentralizados = todosBlocos.map((b) => aplicarAparenciaNoBloco(b, { alinhamento: 'center' }));
    return {
      id: params.id,
      number: String(params.id).padStart(2, '0'),
      category: '',
      footer: '',
      credit: '',
      square: false,
      layout: 'center',
      grid: gradeDoLayout(
        'center',
        blocosCentralizados,
        blocosCentralizados.map((b) => b.id),
      ),
      blocks: blocosCentralizados,
      ...(params.fundo ? { fundo: params.fundo } : {}),
      ...(params.notas?.trim() ? { notes: params.notas.trim() } : {}),
    };
  }

  // Slide em coluna única: layout 'stack' (Empilhado) com alturas proporcionais reais do PPTX.
  if (maxCols === 1) {
    const temTitulo = todosBlocos.some((b) => b.type === 'titulo');
    return {
      id: params.id,
      number: String(params.id).padStart(2, '0'),
      category: temTitulo ? '' : `Slide ${params.id}`,
      footer: '',
      credit: '',
      square: false,
      layout: 'stack',
      grid: {
        colunas: [1],
        linhas: gradeMat.linhas,
        areas: gradeMat.areas,
        rolagem: false,
      },
      blocks: todosBlocos,
      ...(params.fundo ? { fundo: params.fundo } : {}),
      ...(params.notas?.trim() ? { notes: params.notas.trim() } : {}),
    };
  }

  const layout: LayoutKey = maxCols === 2 ? 'split' : 'columns';
  const temTitulo = todosBlocos.some((b) => b.type === 'titulo');
  const category = temTitulo ? '' : `Slide ${params.id}`;

  return {
    id: params.id,
    number: String(params.id).padStart(2, '0'),
    category,
    footer: '',
    credit: '',
    square: false,
    layout,
    grid: {
      colunas: gradeMat.colunas,
      linhas: gradeMat.linhas,
      areas: gradeMat.areas,
      rolagem: false,
    },
    blocks: todosBlocos,
    ...(params.fundo ? { fundo: params.fundo } : {}),
    ...(params.notas?.trim() ? { notes: params.notas.trim() } : {}),
  };
}
