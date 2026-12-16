import { detectarColunasNumericas } from '../../blocos/tabela/dados.ts';
import { contrastRatio } from '../../block-studio/cores.ts';
import { etapasEquacao } from '../../block-studio/equacao/etapas.ts';
import type { Block, BlockId, Slide } from '../../types.ts';
import { clonarJson } from '../clonarJson.ts';
import { dividirBlocoEmPartes } from '../dividirBloco.ts';
import { renumerar } from '../editar.ts';
import { VAZIO, ordemDeLeitura, remover, semVagas, simplificarGrade } from '../grade.ts';
import { gradeDoLayout } from '../presets.ts';
import { LIMIARES_POR_ARQUETIPO } from './modelo.ts';
import { avaliarEntropiaSlide, type OpcoesAvaliacaoEntropia } from './index.ts';

export type TipoAcaoOtimizacao =
  | 'limpar-vazios'
  | 'normalizar-cores'
  | 'reequilibrar-grade'
  | 'reduzir-colunas'
  | 'ativar-rolagem'
  | 'equacao-linha-a-linha'
  | 'ativar-fragmentacao'
  | 'ativar-mapa-calor'
  | 'converter-tabela-grafico'
  | 'quebrar-blocos-animados'
  | 'dividir-slide';

export interface PassoOtimizacao {
  slideOrigemId: number;
  acao: TipoAcaoOtimizacao;
  descricao: string;
  scoreAntes: number;
  scoreDepois: number;
  custo: number;
  slidesGerados: number;
}

export interface OpcoesOtimizacaoDeck {
  idioma?: 'pt-BR' | 'en-US';
  escalaConteudo?: number;
  /** Limite máximo de passos por slide para evitar loops (padrão: 8). */
  maxPassosPorSlide?: number;
  /** Fator máximo de multiplicação do número de slides (padrão: 2.5). */
  fatorMaxSlides?: number;
  /** Custos editoriais customizados por ação (quanto menor, mais preferida). */
  custos?: Partial<Record<TipoAcaoOtimizacao, number>>;
}

export interface ResultadoOtimizacaoDeck {
  slides: Slide[];
  passos: PassoOtimizacao[];
  resumo: {
    slidesAntes: number;
    slidesDepois: number;
    alertasAntes: number;
    alertasDepois: number;
    redFlagsAntes: number;
    redFlagsDepois: number;
    scoreMedioAntes: number;
    scoreMedioDepois: number;
  };
}

export const CUSTOS_PADRAO_OTIMIZACAO: Readonly<Record<TipoAcaoOtimizacao, number>> = {
  'limpar-vazios': 0.5,
  'normalizar-cores': 1.0,
  'reequilibrar-grade': 1.2,
  'ativar-rolagem': 1.6,
  'reduzir-colunas': 1.8,
  'equacao-linha-a-linha': 2.0,
  'ativar-fragmentacao': 2.0,
  'ativar-mapa-calor': 2.5,
  'converter-tabela-grafico': 3.0,
  'quebrar-blocos-animados': 4.0,
  'dividir-slide': 6.0,
};

interface CandidataAcao {
  acao: TipoAcaoOtimizacao;
  descricao: string;
  slidesResultantes: Slide[];
}

function ehNumerico(valor: string): boolean {
  const limpo = valor.trim().replace(/[%\s]/g, '').replace(',', '.');
  return limpo.length > 0 && Number.isFinite(Number(limpo));
}

function primeiraColunaNumerica(cabecalhos: readonly string[], linhas: readonly (readonly string[])[]): number {
  if (linhas.length === 0 || cabecalhos.length < 2) return -1;
  for (let c = 1; c < cabecalhos.length; c++) {
    const validos = linhas.filter((l) => ehNumerico(l[c] ?? '')).length;
    if (validos >= Math.ceil(linhas.length * 0.7)) return c;
  }
  return -1;
}

function proximoIdSlide(usados: Set<number>): number {
  let candidato = 1;
  while (usados.has(candidato)) candidato += 1;
  usados.add(candidato);
  return candidato;
}

function textoSemConteudo(valor: string | undefined): boolean {
  if (!valor) return true;
  const limpo = valor
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\u200B/g, '')
    .trim();
  return limpo.length === 0;
}

function blocoEstaVazio(block: Block): boolean {
  switch (block.type) {
    case 'titulo':
      return (
        textoSemConteudo(block.data.titulo) &&
        textoSemConteudo(block.data.subtitulo) &&
        textoSemConteudo(block.data.descricao)
      );
    case 'texto':
      return textoSemConteudo(block.data.texto);
    case 'lista':
      return textoSemConteudo(block.data.titulo) && !(block.data.itens ?? []).some((i) => !textoSemConteudo(i));
    case 'caixa':
      return textoSemConteudo(block.data.titulo) && textoSemConteudo(block.data.texto) && !block.data.conteudo?.length;
    case 'citacao':
      return textoSemConteudo(block.data.texto) && textoSemConteudo(block.data.fonte);
    case 'equacao':
      return (
        textoSemConteudo(block.data.latex) &&
        textoSemConteudo(block.data.numerador) &&
        textoSemConteudo(block.data.denominador) &&
        !block.data.grafico?.ativo &&
        !block.data.heatmap?.ativo
      );
    case 'codigo':
      return textoSemConteudo(block.data.codigo);
    case 'figura':
      return (
        !block.data.imagem?.trim() &&
        !block.data.tikz?.trim() &&
        !block.data.mermaid?.trim() &&
        !block.data.figuraModelo
      );
    case 'indicador':
      return textoSemConteudo(block.data.valor) && textoSemConteudo(block.data.legenda);
    case 'tabela':
      return (
        !(block.data.cabecalhos ?? []).some((c) => !textoSemConteudo(c)) &&
        !(block.data.linhas ?? []).some((r) => r.some((c) => !textoSemConteudo(c)))
      );
    default:
      return false;
  }
}

/**
 * Remove blocos vazios, vagas reservadas (`grid.vagas`), referências órfãs na grade
 * e colapsa linhas/colunas da grade compostas inteiramente por células vazias (`.`).
 */
function limparBlocosEFaixasVazias(slide: Slide): { slide: Slide; limpou: boolean } {
  let alterou = false;
  let copia = slide;

  const naoVazios = slide.blocks.filter((b) => !blocoEstaVazio(b));
  const vazios = slide.blocks.filter((b) => blocoEstaVazio(b));

  if (vazios.length > 0 && naoVazios.length > 0) {
    copia = clonarJson(slide);
    let grade = semVagas(copia.grid);
    for (const v of vazios) {
      grade = remover(grade, v.id);
    }
    copia.blocks = copia.blocks.filter((b) => !blocoEstaVazio(b));
    copia.grid = grade;
    alterou = true;
  }

  // Remove vagas reservadas (`grid.vagas`) quando já existe conteúdo no slide
  if (copia.blocks.length > 0 && (copia.grid?.vagas?.length ?? 0) > 0) {
    if (!alterou) copia = clonarJson(copia);
    copia.grid = semVagas(copia.grid);
    alterou = true;
  }

  // Limpa IDs órfãos na grade (células apontando para blocos inexistentes)
  const idsValidos = new Set(copia.blocks.map((b) => b.id));
  const temOrfao = (copia.grid?.areas ?? []).some((linha) =>
    linha.some((cel) => cel && cel !== VAZIO && !idsValidos.has(cel)),
  );
  if (temOrfao) {
    if (!alterou) copia = clonarJson(copia);
    copia.grid = {
      ...copia.grid,
      areas: copia.grid.areas.map((linha) => linha.map((cel) => (cel && idsValidos.has(cel) ? cel : VAZIO))),
    };
    alterou = true;
  }

  // Colapsa linhas ou colunas da grade que ficaram 100% vazias (`.`)
  const areas = copia.grid?.areas ?? [];
  if (areas.length > 1) {
    const linhasMantidas: number[] = [];
    for (let l = 0; l < areas.length; l++) {
      if ((areas[l] ?? []).some((cel) => cel && cel !== VAZIO)) linhasMantidas.push(l);
    }
    if (linhasMantidas.length > 0 && linhasMantidas.length < areas.length) {
      if (!alterou) copia = clonarJson(copia);
      copia.grid = {
        ...copia.grid,
        linhas: linhasMantidas.map((l) => copia.grid.linhas[l] ?? 1),
        areas: linhasMantidas.map((l) => [...(copia.grid.areas[l] ?? [])]),
      };
      alterou = true;
    }
  }

  const areasPosLinha = copia.grid?.areas ?? [];
  const numCols = copia.grid?.colunas?.length ?? 0;
  if (numCols > 1 && areasPosLinha.length > 0) {
    const colsMantidas: number[] = [];
    for (let c = 0; c < numCols; c++) {
      if (areasPosLinha.some((linha) => linha[c] && linha[c] !== VAZIO)) colsMantidas.push(c);
    }
    if (colsMantidas.length > 0 && colsMantidas.length < numCols) {
      if (!alterou) copia = clonarJson(copia);
      copia.grid = {
        ...copia.grid,
        colunas: colsMantidas.map((c) => copia.grid.colunas[c] ?? 1),
        areas: areasPosLinha.map((linha) => colsMantidas.map((c) => linha[c] ?? VAZIO)),
      };
      alterou = true;
    }
  }

  if (alterou) {
    if (copia.blocks.length === 1) {
      copia.grid = {
        colunas: [1],
        linhas: [1],
        areas: [[copia.blocks[0]!.id]],
        ...(copia.grid.rolagem ? { rolagem: true } : {}),
      };
    } else {
      copia.grid = simplificarGrade(copia.grid);
    }
  }

  return { slide: copia, limpou: alterou };
}

function criarSlideDerivado(origem: Slide, novoId: number, blocks: Block[], grid: Slide['grid']): Slide {
  return {
    ...clonarJson(origem),
    id: novoId,
    blocks,
    grid,
  };
}

function gerarCandidatas(
  slide: Slide,
  podeDividirMais: boolean,
  usados: Set<number>,
  idioma: 'pt-BR' | 'en-US',
): CandidataAcao[] {
  const en = idioma === 'en-US';
  const candidatas: CandidataAcao[] = [];

  // 1. Normalizar cores customizadas excessivas ou com baixo contraste WCAG (< 4.5:1)
  const cores = new Set<string>();
  let temBaixoContraste = false;
  for (const b of slide.blocks) {
    const cf = b.aparencia?.corFundo?.trim().toLowerCase();
    const ct = b.aparencia?.corTexto?.trim().toLowerCase();
    if (cf) cores.add(cf);
    if (ct) cores.add(ct);
    if (cf || ct) {
      const ratio = contrastRatio(ct || '#0f172a', cf || slide.fundo?.cor?.trim().toLowerCase() || '#ffffff');
      if (ratio < 4.5) temBaixoContraste = true;
    }
  }
  if (cores.size >= 3 || temBaixoContraste) {
    const copia = clonarJson(slide);
    for (const b of copia.blocks) {
      if (b.aparencia) {
        delete b.aparencia.corFundo;
        delete b.aparencia.corTexto;
      }
    }
    candidatas.push({
      acao: 'normalizar-cores',
      descricao: temBaixoContraste
        ? en
          ? 'Fix low text/background contrast (WCAG)'
          : 'Corrigir contraste baixo (WCAG)'
        : en
          ? 'Normalize custom block colors'
          : 'Normalizar cores customizadas',
      slidesResultantes: [copia],
    });
  }

  // 2. Reequilibrar colunas da grade (ex.: 25/75 → 50/50)
  const cols = slide.grid?.colunas ?? [];
  if (cols.length >= 2) {
    const minC = Math.min(...cols);
    const maxC = Math.max(...cols);
    if (maxC > minC * 1.15) {
      const copia = clonarJson(slide);
      copia.grid = { ...copia.grid, colunas: cols.map(() => 1) };
      candidatas.push({
        acao: 'reequilibrar-grade',
        descricao: en ? 'Rebalance grid columns' : 'Reequilibrar colunas da grade',
        slidesResultantes: [copia],
      });
    }
  }

  // 3. Reduzir 3+ colunas estreitas para pilha vertical (coluna)
  if (cols.length >= 3) {
    const copia = clonarJson(slide);
    const ordem = ordemDeLeitura(copia.grid);
    const ids = ordem.length > 0 ? ordem : copia.blocks.map((b) => b.id);
    copia.layout = 'coluna';
    copia.grid = gradeDoLayout('coluna', copia.blocks, ids);
    copia.grid.rolagem = true;
    candidatas.push({
      acao: 'reduzir-colunas',
      descricao: en ? 'Stack narrow columns vertically' : 'Converter colunas estreitas em pilha vertical',
      slidesResultantes: [copia],
    });
  }

  // 4. Ativar rolagem vertical
  if (slide.grid && !slide.grid.rolagem) {
    const copia = clonarJson(slide);
    copia.grid.rolagem = true;
    candidatas.push({
      acao: 'ativar-rolagem',
      descricao: en ? 'Enable vertical scroll' : 'Ativar rolagem vertical',
      slidesResultantes: [copia],
    });
  }

  // 5. Equação aligned linha por linha (linhasVisiveis: 1)
  for (const b of slide.blocks) {
    if (b.type !== 'equacao' || !b.data.latex) continue;
    const etapas = etapasEquacao(b.data.latex, b.data.linhasVisiveis ?? 999);
    if (etapas.temAligned && etapas.linhas.length >= 2 && (b.data.linhasVisiveis ?? etapas.linhas.length) > 1) {
      const copia = clonarJson(slide);
      const eqAlvo = copia.blocks.find((x) => x.id === b.id && x.type === 'equacao');
      if (eqAlvo && eqAlvo.type === 'equacao') {
        eqAlvo.data.linhasVisiveis = 1;
        candidatas.push({
          acao: 'equacao-linha-a-linha',
          descricao: en
            ? `Reveal equation line-by-line (1/${etapas.linhas.length})`
            : `Revelar equação linha a linha (1/${etapas.linhas.length})`,
          slidesResultantes: [copia],
        });
      }
    }
  }

  // 6. Ativar revelação progressiva (autoFragment ou timeline um-a-um)
  if (slide.autoFragment !== true) {
    const copia = clonarJson(slide);
    copia.autoFragment = true;
    candidatas.push({
      acao: 'ativar-fragmentacao',
      descricao: en ? 'Enable progressive reveal' : 'Ativar revelação progressiva',
      slidesResultantes: [copia],
    });
  } else {
    const temTimelineFoco = slide.blocks.some(
      (b) => b.type === 'timeline' && b.data.revelacao !== 'um-a-um' && (b.data.eventos?.length ?? 0) >= 2,
    );
    if (temTimelineFoco) {
      const copia = clonarJson(slide);
      for (const b of copia.blocks) {
        if (b.type === 'timeline' && (b.data.eventos?.length ?? 0) >= 2) b.data.revelacao = 'um-a-um';
      }
      candidatas.push({
        acao: 'ativar-fragmentacao',
        descricao: en ? 'Reveal timeline one-by-one' : 'Revelar linha do tempo um a um',
        slidesResultantes: [copia],
      });
    }
  }

  // 7 & 8. Tabelas densas: mapa de calor ou conversão em gráfico
  for (const b of slide.blocks) {
    if (b.type !== 'tabela') continue;
    const graf = b.data.grafico;
    const jaEhGrafico = Boolean(graf?.ativo && (graf.visao ?? 'grafico') === 'grafico');
    if (jaEhGrafico) continue;

    if (!detectarColunasNumericas(b.data.cabecalhos ?? [], b.data.linhas ?? []).length) continue;
    if (!b.data.mapaCalor?.ativo) {
      const copia = clonarJson(slide);
      const tab = copia.blocks.find((x) => x.id === b.id && x.type === 'tabela');
      if (tab && tab.type === 'tabela') {
        tab.data.mapaCalor = { ...tab.data.mapaCalor, ativo: true };
        candidatas.push({
          acao: 'ativar-mapa-calor',
          descricao: en ? 'Enable table heatmap' : 'Ativar mapa de calor na tabela',
          slidesResultantes: [copia],
        });
      }
    }

    const colNum = primeiraColunaNumerica(b.data.cabecalhos ?? [], b.data.linhas ?? []);
    if (colNum >= 1) {
      const copia = clonarJson(slide);
      const tab = copia.blocks.find((x) => x.id === b.id && x.type === 'tabela');
      if (tab && tab.type === 'tabela') {
        tab.data.grafico = {
          tipo: 'barras',
          ...tab.data.grafico,
          ativo: true,
          visao: 'grafico',
          colunaX: 0,
          series: [colNum],
          serie: colNum,
          titulo: tab.data.cabecalhos?.[colNum] ?? '',
        };
        candidatas.push({
          acao: 'converter-tabela-grafico',
          descricao: en ? 'Convert table to chart' : 'Converter tabela em gráfico',
          slidesResultantes: [copia],
        });
      }
    }
  }

  // 9. Quebrar 1 bloco longo em vários blocos animados no mesmo slide
  const idsExistentes = new Set<BlockId>(slide.blocks.map((b) => b.id));
  for (const b of slide.blocks) {
    if (b.type === 'titulo') continue;
    const partes = dividirBlocoEmPartes(b, { modo: 'animado', idioma, idsExistentes });
    if (!partes || partes.length < 2) continue;
    const copia = clonarJson(slide);
    const novosBlocos = copia.blocks.flatMap((item) => (item.id === b.id ? partes : [item]));
    copia.layout = 'coluna';
    copia.blocks = novosBlocos;
    copia.grid = gradeDoLayout(
      'coluna',
      novosBlocos,
      novosBlocos.map((x) => x.id),
    );
    if (slide.grid?.rolagem) copia.grid.rolagem = true;
    copia.autoFragment = true;
    candidatas.push({
      acao: 'quebrar-blocos-animados',
      descricao: en
        ? `Split ${b.type} into ${partes.length} animated blocks`
        : `Quebrar ${b.type} em ${partes.length} blocos animados`,
      slidesResultantes: [copia],
    });
  }

  // 10. Dividir em 2 slides (entre blocos ou quebrando bloco único)
  if (podeDividirMais) {
    const ordem = ordemDeLeitura(slide.grid);
    const naoTitulo = ordem.filter((id) => slide.blocks.find((b) => b.id === id)?.type !== 'titulo');

    if (naoTitulo.length >= 2) {
      // Separa metade dos blocos de conteúdo para o segundo slide (mantendo título no primeiro)
      const corte = Math.ceil(naoTitulo.length / 2);
      const idsSegundo = new Set(naoTitulo.slice(corte));
      const blocosPrimeiro = clonarJson(slide.blocks.filter((b) => !idsSegundo.has(b.id)));
      const blocosSegundo = clonarJson(slide.blocks.filter((b) => idsSegundo.has(b.id)));

      if (blocosPrimeiro.length > 0 && blocosSegundo.length > 0) {
        const gradePrimeiro = blocosSegundo.reduce((g, b) => remover(g, b.id), clonarJson(slide.grid));
        const gradeSegundo = gradeDoLayout(
          'coluna',
          blocosSegundo,
          blocosSegundo.map((b) => b.id),
        );
        const s1: Slide = { ...clonarJson(slide), blocks: blocosPrimeiro, grid: gradePrimeiro };
        const s2 = criarSlideDerivado(slide, proximoIdSlide(new Set(usados)), blocosSegundo, gradeSegundo);
        candidatas.push({
          acao: 'dividir-slide',
          descricao: en ? 'Split blocks into 2 slides' : 'Dividir blocos em 2 slides',
          slidesResultantes: [s1, s2],
        });
      }
    } else if (naoTitulo.length === 1) {
      const blocoAlvo = slide.blocks.find((b) => b.id === naoTitulo[0]);
      const partes = blocoAlvo ? dividirBlocoEmPartes(blocoAlvo, { modo: 'slides', idioma }) : null;
      if (blocoAlvo && partes && partes.length >= 2) {
        const [p1, p2] = partes;
        const blocosPrimeiro = clonarJson(slide.blocks).map((b) => (b.id === blocoAlvo.id ? p1! : b));
        const blocoSegundo = { ...p2!, id: blocoAlvo.id };
        const gradeSegundo = gradeDoLayout('coluna', [blocoSegundo], [blocoSegundo.id]);
        const s1: Slide = { ...clonarJson(slide), blocks: blocosPrimeiro };
        const s2 = criarSlideDerivado(slide, proximoIdSlide(new Set(usados)), [blocoSegundo], gradeSegundo);
        candidatas.push({
          acao: 'dividir-slide',
          descricao: en ? `Split ${blocoAlvo.type} into 2 slides` : `Dividir ${blocoAlvo.type} em 2 slides`,
          slidesResultantes: [s1, s2],
        });
      }
    }
  }

  return candidatas;
}

/**
 * Otimizador guloso por razão Ganho / Custo (Δscore / custo editorial).
 *
 * Para cada slide amarelo (`atencao`) ou vermelho (`red-flag`), simula todas as ações
 * válidas em memória e aplica a que maximiza `(scoreAntes - scoreDepois) / custo`,
 * repetindo inclusive nos slides filhos gerados por divisão, até atingir `ok` ou
 * esgotar os guardrails de passos/expansão.
 */
export function otimizarDeckGuloso(
  slidesOriginais: readonly Slide[],
  opcoes: OpcoesOtimizacaoDeck = {},
): ResultadoOtimizacaoDeck {
  const idioma = opcoes.idioma ?? 'pt-BR';
  const maxPassosPorSlide = opcoes.maxPassosPorSlide ?? 8;
  const fatorMaxSlides = opcoes.fatorMaxSlides ?? 2.5;
  const custos: Record<TipoAcaoOtimizacao, number> = {
    ...CUSTOS_PADRAO_OTIMIZACAO,
    ...(opcoes.custos ?? {}),
  };
  const opcoesAval: OpcoesAvaliacaoEntropia = {
    idioma,
    escalaConteudo: opcoes.escalaConteudo,
  };

  const maxSlidesTotal = Math.max(slidesOriginais.length + 10, Math.ceil(slidesOriginais.length * fatorMaxSlides));
  const usados = new Set<number>(slidesOriginais.map((s) => s.id));

  // Métricas iniciais
  let alertasAntes = 0;
  let redFlagsAntes = 0;
  let somaScoreAntes = 0;
  for (const s of slidesOriginais) {
    const r = avaliarEntropiaSlide(s, opcoesAval);
    somaScoreAntes += r.score;
    if (r.nivel === 'atencao' || r.nivel === 'red-flag') alertasAntes += 1;
    if (r.nivel === 'red-flag') redFlagsAntes += 1;
  }

  const saida: Slide[] = [];
  const passos: PassoOtimizacao[] = [];
  let totalSlidesAtual = slidesOriginais.length;

  for (const slideInicial of slidesOriginais) {
    const { slide: slideLimpo, limpou } = limparBlocosEFaixasVazias(clonarJson(slideInicial));
    if (limpou) {
      const scoreAntesLimpeza = avaliarEntropiaSlide(slideInicial, opcoesAval).score;
      const scoreDepoisLimpeza = avaliarEntropiaSlide(slideLimpo, opcoesAval).score;
      passos.push({
        slideOrigemId: slideInicial.id,
        acao: 'limpar-vazios',
        descricao: idioma === 'en-US' ? 'Remove empty blocks and blank grid tracks' : 'Remover blocos e faixas vazias',
        scoreAntes: scoreAntesLimpeza,
        scoreDepois: scoreDepoisLimpeza,
        custo: custos['limpar-vazios'],
        slidesGerados: 1,
      });
    }
    const fila: Array<{ slide: Slide; passosDados: number; profundidade: number }> = [
      { slide: slideLimpo, passosDados: 0, profundidade: 0 },
    ];

    while (fila.length > 0) {
      const atual = fila.shift()!;
      const evalAtual = avaliarEntropiaSlide(atual.slide, opcoesAval);

      // Não dividir nem reformatar conteúdo para tentar sanar um alerta de redação.
      const apenasRedacao =
        evalAtual.score < LIMIARES_POR_ARQUETIPO[evalAtual.arquetipo].atencao &&
        evalAtual.sugestoes.length > 0 &&
        evalAtual.sugestoes.every((s) =>
          [
            'explicitar-conclusao',
            'complementar-legenda',
            'resumir-texto',
            'explicar-termos',
            'priorizar-alerta',
          ].includes(s.codigo),
        );
      if (
        apenasRedacao ||
        (evalAtual.nivel !== 'atencao' && evalAtual.nivel !== 'red-flag') ||
        atual.passosDados >= maxPassosPorSlide
      ) {
        saida.push(atual.slide);
        continue;
      }

      const podeDividirMais = totalSlidesAtual < maxSlidesTotal && atual.profundidade < 4;
      const candidatas = gerarCandidatas(atual.slide, podeDividirMais, usados, idioma);

      let melhor: {
        cand: CandidataAcao;
        scoreDepois: number;
        razao: number;
        custo: number;
      } | null = null;

      for (const cand of candidatas) {
        const evals = cand.slidesResultantes.map((s) => avaliarEntropiaSlide(s, opcoesAval));
        const scoreDepois = Math.max(...evals.map((e) => e.score));
        const ganho = evalAtual.score - scoreDepois;
        if (ganho < 2) continue;

        let custo = Math.max(0.1, custos[cand.acao] ?? 1);
        // Guarda anti-'simples': evita dividir quando um dos slides filhos ficaria seco demais
        if (cand.slidesResultantes.length > 1 && evals.some((e) => e.nivel === 'simples')) {
          custo *= 1.8;
        }
        const razao = ganho / custo;
        if (!melhor || razao > melhor.razao) {
          melhor = { cand, scoreDepois, razao, custo };
        }
      }

      if (!melhor) {
        saida.push(atual.slide);
        continue;
      }

      const gerados = melhor.cand.slidesResultantes;
      if (gerados.length > 1) {
        // Garante IDs definitivos únicos para os novos slides
        for (let i = 1; i < gerados.length; i++) {
          gerados[i]!.id = proximoIdSlide(usados);
        }
        totalSlidesAtual += gerados.length - 1;
      }

      passos.push({
        slideOrigemId: atual.slide.id,
        acao: melhor.cand.acao,
        descricao: melhor.cand.descricao,
        scoreAntes: evalAtual.score,
        scoreDepois: melhor.scoreDepois,
        custo: melhor.custo,
        slidesGerados: gerados.length,
      });

      const proximaProfundidade = gerados.length > 1 ? atual.profundidade + 1 : atual.profundidade;
      for (let i = gerados.length - 1; i >= 0; i--) {
        fila.unshift({
          slide: gerados[i]!,
          passosDados: atual.passosDados + 1,
          profundidade: proximaProfundidade,
        });
      }
    }
  }

  const slidesFinais = renumerar(saida);

  let alertasDepois = 0;
  let redFlagsDepois = 0;
  let somaScoreDepois = 0;
  for (const s of slidesFinais) {
    const r = avaliarEntropiaSlide(s, opcoesAval);
    somaScoreDepois += r.score;
    if (r.nivel === 'atencao' || r.nivel === 'red-flag') alertasDepois += 1;
    if (r.nivel === 'red-flag') redFlagsDepois += 1;
  }

  return {
    slides: slidesFinais,
    passos,
    resumo: {
      slidesAntes: slidesOriginais.length,
      slidesDepois: slidesFinais.length,
      alertasAntes,
      alertasDepois,
      redFlagsAntes,
      redFlagsDepois,
      scoreMedioAntes: slidesOriginais.length > 0 ? Math.round(somaScoreAntes / slidesOriginais.length) : 0,
      scoreMedioDepois: slidesFinais.length > 0 ? Math.round(somaScoreDepois / slidesFinais.length) : 0,
    },
  };
}
