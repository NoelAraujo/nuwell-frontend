import type { BlockId, Slide } from '../../types.ts';
import { avaliarEstadosFragmentacao, calcularEntropiaEstrutura, calcularGeometriaGrade } from './estrutura.ts';
import { calcularEntropiaVisualBloco } from './imagem.ts';
import { avaliarOratoriaEDesign } from './oratoria.ts';
import {
  classificarArquetipoSlide,
  LIMIARES_POR_ARQUETIPO,
  slideTemAncoraVisual,
  type ContribuicaoBloco,
  type MetricasImagemEntropia,
  type NivelAlertaEntropia,
  type ResultadoEntropiaSlide,
} from './modelo.ts';
import { gerarSugestoes } from './sugestoes.ts';
import { calcularEntropiaTextoBloco } from './texto.ts';

export * from './modelo.ts';
export * from './texto.ts';
export * from './imagem.ts';
export * from './estrutura.ts';
export * from './lexicoFrequencia.ts';
export * from './oratoria.ts';
export * from './sugestoes.ts';

export interface OpcoesAvaliacaoEntropia {
  idioma?: 'pt-BR' | 'en-US';
  /**
   * Métricas visuais de imagem (via canvas) indexadas por `block.id`
   * (ou `${block.id}:antes` / `${block.id}:depois` para blocos `comparacao`).
   */
  metricasImagem?: ReadonlyMap<BlockId, MetricasImagemEntropia>;
  /** Escala de conteúdo ativa (ex.: 1.5 = 150%). Ampliação reduz o respiro disponível. */
  escalaConteudo?: number;
  /** Quando true (Modo Fonte ao Vivo), sugestões orientam edições diretas em Markdown/LaTeX. */
  somenteLeitura?: boolean;
}

/**
 * Avalia a `nuwell-entropy` de um slide completo, retornando pontuação em escala aberta,
 * nível de alerta, decomposição por dimensão, ranking completo de contribuintes (somando ~100%)
 * e sugestões acionáveis.
 */
export function avaliarEntropiaSlide(slide: Slide, opcoes: OpcoesAvaliacaoEntropia = {}): ResultadoEntropiaSlide {
  const idioma = opcoes.idioma ?? 'pt-BR';
  const en = idioma === 'en-US';
  const arquetipo = classificarArquetipoSlide(slide);
  const limiares = LIMIARES_POR_ARQUETIPO[arquetipo];
  const escalaGlobal =
    opcoes.escalaConteudo !== undefined && Number.isFinite(opcoes.escalaConteudo) ? opcoes.escalaConteudo : 1;
  const escalaLocal = slide.contentScale !== undefined && Number.isFinite(slide.contentScale) ? slide.contentScale : 1;
  const escala = Math.max(0.5, Math.min(2.5, escalaGlobal * escalaLocal));
  const geometria = calcularGeometriaGrade(slide);

  let somaTexto = 0;
  let somaImagem = 0;
  const bitsPorBloco = new Map<BlockId, number>();
  const contribuicoesBrutas: Array<Omit<ContribuicaoBloco, 'percentual'>> = [];

  // Imagem sozinha (capa ou foco-unico) tem peso visual reduzido porque é o único foco de atenção
  const fatorImagemFocoUnico = arquetipo === 'capa' || arquetipo === 'foco-unico' ? 0.55 : 1.0;

  for (const bloco of slide.blocks) {
    const areaRelativa = geometria.areaPorBloco.get(bloco.id);
    const resTexto = calcularEntropiaTextoBloco(bloco);
    const metricasMapa = opcoes.metricasImagem;
    const metricasAntes =
      bloco.type === 'comparacao'
        ? (metricasMapa?.get(`${bloco.id}:antes`) ?? metricasMapa?.get(`${bloco.id}:inicial`))
        : undefined;
    const metricasDepois =
      bloco.type === 'comparacao'
        ? (metricasMapa?.get(`${bloco.id}:depois`) ?? metricasMapa?.get(`${bloco.id}:revelada`))
        : undefined;
    const resVisual = calcularEntropiaVisualBloco(bloco, metricasMapa?.get(bloco.id), {
      areaRelativa,
      metricasAntes,
      metricasDepois,
    });
    const bitsImg = resVisual.bits * fatorImagemFocoUnico;

    somaTexto += resTexto.bits;
    somaImagem += bitsImg;
    bitsPorBloco.set(bloco.id, resTexto.bits + bitsImg);

    if (resTexto.bits > 0) {
      contribuicoesBrutas.push({
        blockId: bloco.id,
        tipo: bloco.type,
        dimensao: 'texto',
        bits: resTexto.bits,
        detalhe: resTexto.detalhe,
        areaRelativa: areaRelativa !== undefined ? Math.round(areaRelativa * 100) / 100 : undefined,
      });
    }
    if (bitsImg > 0) {
      contribuicoesBrutas.push({
        blockId: bloco.id,
        tipo: bloco.type,
        dimensao: 'imagem',
        bits: bitsImg,
        detalhe: resVisual.detalhe,
        areaRelativa: areaRelativa !== undefined ? Math.round(areaRelativa * 100) / 100 : undefined,
      });
    }
  }

  const est = calcularEntropiaEstrutura(slide, { bitsPorBloco, geometria });
  const orat = avaliarOratoriaEDesign(slide, idioma);

  // Crédito de sinalização seletiva (Mayer): reduz levemente o custo de leitura
  if (orat.creditoSinalizacao > 0 && somaTexto > 0) {
    somaTexto = Math.max(0, somaTexto - orat.creditoSinalizacao);
  }

  // Conflito adicional: imagem de alta complexidade dividindo espaço com texto substancial
  let conflitoExtra = 0;
  if (somaImagem >= 65 && somaTexto >= 75) {
    conflitoExtra = 28;
  }

  // Integra penalidades de oratória/design (guerra de protagonistas, >6 objetos, slidument, coesão)
  const bitsOratoriaPonderado = orat.bitsOratoria * 0.65;
  const bitsConflito = est.bitsConflito + conflitoExtra + bitsOratoriaPonderado;

  // Atribuição completa: inclui estrutura e conflito para os percentuais fecharem em ~100%
  if (est.bitsEstrutura > 0) {
    const detalheAperto =
      est.bitsDesequilibrio >= 15
        ? en
          ? ', unbalanced layout'
          : ', grade desequilibrada'
        : est.blocosEspremidos.length > 0
          ? en
            ? `, ${est.blocosEspremidos.length} cramped`
            : `, ${est.blocosEspremidos.length} espremido${est.blocosEspremidos.length > 1 ? 's' : ''}`
          : '';
    contribuicoesBrutas.push({
      blockId: '',
      tipo: 'estrutura',
      dimensao: 'estrutura',
      bits: est.bitsEstrutura,
      detalhe: en
        ? `layout (${slide.blocks.length} blocks · ${est.tiposDistintos} types${detalheAperto})`
        : `grade (${slide.blocks.length} blocos · ${est.tiposDistintos} tipos${detalheAperto})`,
    });
  }

  if (bitsConflito > 0) {
    const detalheConflito =
      orat.resumoMotivo && bitsOratoriaPonderado >= est.bitsConflito
        ? orat.resumoMotivo
        : conflitoExtra > 0 && est.blocosPesados >= 2
          ? en
            ? 'dense blocks + busy visual competing'
            : 'blocos densos e visual competindo'
          : conflitoExtra > 0
            ? en
              ? 'busy visual competing with dense text'
              : 'imagem densa competindo com texto'
            : en
              ? `${est.blocosPesados} dense blocks competing`
              : `${est.blocosPesados} blocos densos competindo`;
    contribuicoesBrutas.push({
      blockId: '',
      tipo: 'conflito',
      dimensao: 'conflito',
      bits: bitsConflito,
      detalhe: detalheConflito,
    });
  }

  const frag = avaliarEstadosFragmentacao(slide, bitsPorBloco, est.bitsEstrutura, bitsConflito);
  // Curva em U para escala tipográfica efetiva (global × slide.contentScale):
  // - 0.90..1.10: faixa neutra (1.0)
  // - > 1.10: ampliação consome respiro e aperta a grade (+26% em 150%)
  // - < 0.90: fonte reduzida demais compromete leitura em projeção (+18% em 70%)
  let fatorEscala = 1;
  if (escala > 1.1) {
    fatorEscala = 1 + (escala - 1.1) * 0.65;
  } else if (escala < 0.9) {
    fatorEscala = 1 + (0.9 - escala) * 0.9;
  }
  const bitsTotais = (somaTexto + somaImagem + est.bitsEstrutura + bitsConflito) * fatorEscala;
  const bitsInstantaneos = frag.bitsPico * fatorEscala;
  const bitsMediaEtapas = frag.bitsMedia * fatorEscala;

  // Escala aberta (sem truncamento rígido em 120) para preservar ordenação nos extremos
  const score = Math.round((bitsInstantaneos / limiares.bitsReferencia) * 100);
  const temAncoraVisual = slideTemAncoraVisual(slide);
  const nivel: NivelAlertaEntropia =
    score >= limiares.redFlag
      ? 'red-flag'
      : score >= limiares.atencao
        ? 'atencao'
        : limiares.minimo > 0 && score < limiares.minimo && !temAncoraVisual && slide.blocks.length > 0
          ? 'simples'
          : 'ok';

  const denominador = Math.max(1, somaTexto + somaImagem + est.bitsEstrutura + bitsConflito);
  const contribuintes: ContribuicaoBloco[] = contribuicoesBrutas
    .sort((a, b) => b.bits - a.bits)
    .map((item) => ({
      ...item,
      bits: Math.round(item.bits * 10) / 10,
      percentual: Math.round((item.bits / denominador) * 100),
    }));

  const sugestoes = gerarSugestoes(slide, contribuintes, nivel, est.bitsEstrutura, bitsConflito, {
    idioma,
    somenteLeitura: opcoes.somenteLeitura,
    blocosEspremidos: est.blocosEspremidos,
    score,
    sugerirMoverParaNotas: orat.sugerirMoverParaNotas,
    tempoVarreduraSeg: orat.tempoVarreduraSeg,
    objetosSimultaneos: orat.objetosSimultaneos,
    protagonistas: orat.protagonistas,
    bitsDesequilibrio: est.bitsDesequilibrio,
  });

  return {
    arquetipo,
    score,
    bitsTotais: Math.round(bitsTotais * 10) / 10,
    bitsInstantaneos: Math.round(bitsInstantaneos * 10) / 10,
    etapasFragmentacao: frag.etapas,
    bitsMediaEtapas: Math.round(bitsMediaEtapas * 10) / 10,
    respiroGrade: Math.round(est.respiroGrade * 100) / 100,
    tempoVarreduraSeg: orat.tempoVarreduraSeg,
    objetosSimultaneos: orat.objetosSimultaneos,
    ehSlidument: orat.ehSlidument,
    temAncoraVisual,
    nivel,
    componentes: {
      texto: Math.round(somaTexto * 10) / 10,
      imagem: Math.round(somaImagem * 10) / 10,
      estrutura: Math.round(est.bitsEstrutura * 10) / 10,
      conflito: Math.round(bitsConflito * 10) / 10,
    },
    contribuintes,
    sugestoes,
  };
}
