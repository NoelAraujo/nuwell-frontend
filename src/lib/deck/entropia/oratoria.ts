import type { Block, BlockId, Slide } from '../../types.ts';
import { normalizarPalavraLexical, pesoLexicalPalavra } from './lexicoFrequencia.ts';
import { comprimentoEquacaoVisivel } from './modelo.ts';
import { analisarLinhasCodigo, limparFormatacaoInline } from './texto.ts';

const TITULOS_VAGOS = new Set([
  'resultados',
  'results',
  'resumo',
  'summary',
  'outline',
  'introducao',
  'introduction',
  'overview',
  'dados',
  'data',
  'conclusao',
  'conclusion',
  'metodologia',
  'methodology',
  'exemplo',
  'example',
]);

export interface ResultadoOratoriaDesign {
  /** Estimativa do Teste do Relance (Glance Test, Duarte & Phillips) em segundos. */
  tempoVarreduraSeg: number;
  /** Contagem de palavras efetivas (sem marcação inline LaTeX/Markdown). */
  palavrasTotais: number;
  /** Contagem de objetos cognitivos simultâneos (regra dos 4–6 objetos de Phillips / Cowan). */
  objetosSimultaneos: number;
  /** Ids dos blocos visualmente protagonistas que disputam foco no slide. */
  protagonistas: BlockId[];
  /** Indica quando o slide funciona como documento/teleprompter (slidument). */
  ehSlidument: boolean;
  /** Indica que vale sugerir mover o texto excedente para as Anotações do slide (`slide.notes`). */
  sugerirMoverParaNotas: boolean;
  /** Soma total das penalidades de oratória e design gráfico (nuwell-bits). */
  bitsOratoria: number;
  /** Crédito leve (até 14 bits) por sinalização seletiva (Signaling de Mayer). */
  creditoSinalizacao: number;
  /** Penalidade por 2+ blocos protagonistas competindo simultaneamente (nuwell-bits). */
  bitsGuerraProtagonistas: number;
  /** Penalidade por exceder 6 objetos cognitivos simultâneos (nuwell-bits). */
  bitsExcessoObjetos: number;
  /** Penalidade progressiva por excesso no canal verbal (> 55 palavras, nuwell-bits). */
  bitsCanalVerbal: number;
  /** Penalidade por quebra de coesão cromática ou excesso de caixas (CRAP, nuwell-bits). */
  bitsQuebraCoesao: number;
  /** Penalidade por redundância verbal (Mayer: texto repetindo legenda) ou título vago (Alley). */
  bitsRedundanciaETitulo: number;
  /** Título de uma palavra genérica sobre evidência visual (Alley). */
  tituloVago: boolean;
  /** Título e legenda da figura ou da equação são a mesma frase. */
  redundanciaExata: boolean;
  /** Dois ou mais cartões de alerta disputam o destaque. */
  alertasCompetindo: boolean;
  /** Um único item de lista com mais de 25 palavras (parágrafo disfarçado). */
  bulletParagrafo: boolean;
  itemLongo?: BlockId;
  /** Lista com dois ou mais itens: o slide tem etapas, não é vazio. */
  listaComEtapas: boolean;
  /** Motivo principal legível quando há penalidade de oratória/design. */
  resumoMotivo?: string;
}

interface AcumuladorOratoria {
  palavrasTotais: number;
  palavrasTextoLista: number;
  celulasVisiveis: number;
  linhasCodigo: number;
  numEquacoes: number;
  objetosSimultaneos: number;
  creditoSinalizacaoBruto: number;
  numCaixas: number;
  numAlertas: number;
  temMultiplasEtapasLista: boolean;
  itemLongo?: BlockId;
  temEvidenciaVisual: boolean;
  tituloPrincipal: string;
  conjuntosTextuais: Set<string>[];
  legendasNorm: string[];
  protagonistas: BlockId[];
  coresDistintas: Set<string>;
}

function extrairPalavras(texto: string | undefined): string[] {
  if (!texto) return [];
  const semMath = texto.replace(/\$[^$]+\$/g, ' ');
  const limpo = limparFormatacaoInline(semMath)
    .replace(/[^\p{L}\p{N}_]+/gu, ' ')
    .trim();
  return limpo ? limpo.split(/\s+/) : [];
}

function contarPalavras(texto: string | undefined): number {
  return extrairPalavras(texto).length;
}

function fraseNormalizada(texto: string | undefined): string {
  return extrairPalavras(texto).map(normalizarPalavraLexical).filter(Boolean).join(' ');
}

function registrarConjuntoLexical(texto: string | undefined, conjuntos: Set<string>[]): void {
  const toks = new Set(
    extrairPalavras(texto)
      .map(normalizarPalavraLexical)
      .filter((w) => w.length >= 4),
  );
  if (toks.size >= 4) conjuntos.push(toks);
}

function coletarTermosTitulo(slide: Slide): Set<string> {
  const termos = new Set<string>();
  for (const b of slide.blocks) {
    if (b.type !== 'titulo') continue;
    const raw = [b.data.titulo, b.data.subtitulo, b.data.descricao].filter(Boolean).join(' ');
    for (const w of extrairPalavras(raw)) {
      const norm = normalizarPalavraLexical(w);
      if (norm.length >= 4) termos.add(norm);
    }
  }
  return termos;
}

function textoBrutoDoBlocoParaPeso(b: Block): string {
  switch (b.type) {
    case 'titulo':
      return [b.data.titulo, b.data.subtitulo, b.data.descricao].filter(Boolean).join(' ');
    case 'texto':
      return b.data.texto ?? '';
    case 'lista':
      return [b.data.titulo, ...(b.data.itens ?? [])].filter(Boolean).join(' ');
    case 'caixa':
      return [b.data.titulo, b.data.texto].filter(Boolean).join(' ');
    case 'citacao':
      return [b.data.texto, b.data.fonte].filter(Boolean).join(' ');
    case 'indicador':
      return [b.data.valor, b.data.unidade, b.data.legenda].filter(Boolean).join(' ');
    case 'equacao':
      return b.data.legenda ?? '';
    case 'codigo':
      return b.data.titulo ?? '';
    case 'figura':
      return b.data.legenda ?? '';
    case 'timeline':
      return (b.data.eventos ?? []).map((e) => [e.quando, e.titulo, e.texto].filter(Boolean).join(' ')).join(' ');
    case 'atividade':
      return [b.data.titulo, b.data.pergunta, ...(b.data.opcoes ?? [])].filter(Boolean).join(' ');
    case 'tabela': {
      const graf = b.data.grafico;
      const visaoGraf = graf?.ativo ? (graf.visao ?? 'grafico') : 'tabela';
      if (visaoGraf === 'grafico') return [graf?.titulo, graf?.fonte].filter(Boolean).join(' ');
      if (b.data.mapaCalor?.ativo && b.data.mapaCalor?.ocultarValores) return (b.data.cabecalhos ?? []).join(' ');
      return [...(b.data.cabecalhos ?? []), ...(b.data.linhas ?? []).flat()].join(' ');
    }
    default:
      return '';
  }
}

function somarPalavrasPonderadas(slide: Slide, termosTitulo: ReadonlySet<string>): number {
  let soma = 0;
  for (const b of slide.blocks) {
    const raw = textoBrutoDoBlocoParaPeso(b);
    if (!raw) continue;
    const referencia = b.type === 'titulo' ? undefined : termosTitulo;
    for (const w of extrairPalavras(raw)) {
      soma += pesoLexicalPalavra(w, referencia);
    }
  }
  return soma;
}

function figuraEhDecorativa(block: Extract<Block, { type: 'figura' }>): boolean {
  const temConteudoVisual = Boolean(
    block.data.imagem?.trim() || block.data.tikz?.trim() || block.data.mermaid?.trim() || block.data.figuraModelo,
  );
  if (!temConteudoVisual) return true;
  // Foto em sangria sem diagrama/legenda atua como pano de fundo decorativo
  return (
    block.data.sangria === true &&
    !block.data.tikz?.trim() &&
    !block.data.mermaid?.trim() &&
    !block.data.figuraModelo &&
    !block.data.legenda?.trim()
  );
}

function blocoEhProtagonista(block: Block): boolean {
  switch (block.type) {
    case 'objeto3d':
    case 'dispositivo':
    case 'comparacao':
    case 'tabela':
    case 'atividade':
      return true;
    case 'codigo':
      return !block.data.compacto;
    case 'figura':
      return !figuraEhDecorativa(block);
    case 'equacao':
      return comprimentoEquacaoVisivel(block) >= 75;
    default:
      return false;
  }
}

function acumularTabelaOratoria(block: Extract<Block, { type: 'tabela' }>, acc: AcumuladorOratoria): void {
  const graf = block.data.grafico;
  const visaoGraf = graf?.ativo ? (graf.visao ?? 'grafico') : 'tabela';
  if (visaoGraf === 'grafico') {
    acc.palavrasTotais += contarPalavras([graf?.titulo, graf?.fonte].filter(Boolean).join(' '));
    return;
  }
  const cabecalhos = block.data.cabecalhos ?? [];
  const linhas = block.data.linhas ?? [];
  const celulas = linhas.length * Math.max(cabecalhos.length, 1);
  const ocultarValores = Boolean(block.data.mapaCalor?.ativo && block.data.mapaCalor?.ocultarValores);
  if (ocultarValores) {
    acc.celulasVisiveis += celulas * 0.35;
    acc.palavrasTotais += contarPalavras(cabecalhos.join(' '));
  } else {
    acc.celulasVisiveis += celulas;
    acc.palavrasTotais += contarPalavras([...cabecalhos, ...linhas.flat()].join(' '));
  }
  const destaques = block.data.destaques;
  if (
    linhas.length >= 3 &&
    Array.isArray(destaques) &&
    destaques.length >= 1 &&
    destaques.length <= Math.ceil(linhas.length * 0.4)
  ) {
    acc.creditoSinalizacaoBruto += 12;
  }
}

function acumularBlocoOratoria(block: Block, autoFrag: boolean, acc: AcumuladorOratoria): void {
  const corFundo = block.aparencia?.corFundo?.trim().toLowerCase();
  const corTexto = block.aparencia?.corTexto?.trim().toLowerCase();
  if (corFundo) acc.coresDistintas.add(corFundo);
  if (corTexto) acc.coresDistintas.add(corTexto);

  if (block.type === 'figura' || block.type === 'tabela' || block.type === 'equacao' || block.type === 'indicador') {
    acc.temEvidenciaVisual = true;
  }
  if (blocoEhProtagonista(block)) acc.protagonistas.push(block.id);
  if (block.type !== 'titulo') acc.objetosSimultaneos += 1;

  switch (block.type) {
    case 'titulo':
      if (!acc.tituloPrincipal && block.data.titulo?.trim()) acc.tituloPrincipal = block.data.titulo.trim();
      acc.palavrasTotais += contarPalavras(
        [block.data.titulo, block.data.subtitulo, block.data.descricao].filter(Boolean).join(' '),
      );
      break;
    case 'texto': {
      const pals = contarPalavras(block.data.texto);
      acc.palavrasTotais += pals;
      acc.palavrasTextoLista += pals;
      registrarConjuntoLexical(block.data.texto, acc.conjuntosTextuais);
      break;
    }
    case 'lista': {
      const itens = block.data.itens ?? [];
      const pals = contarPalavras([block.data.titulo, ...itens].filter(Boolean).join(' '));
      acc.palavrasTotais += pals;
      acc.palavrasTextoLista += pals;
      if (itens.length >= 2) acc.temMultiplasEtapasLista = true;
      if (itens.length === 1 && extrairPalavras(itens[0]).length > 25) acc.itemLongo ??= block.id;
      if (!autoFrag) acc.objetosSimultaneos += Math.max(0, itens.length - 1);
      break;
    }
    case 'caixa':
      acc.numCaixas += 1;
      if (block.data.estilo === 'alerta') acc.numAlertas += 1;
      acc.palavrasTotais += contarPalavras([block.data.titulo, block.data.texto].filter(Boolean).join(' '));
      break;
    case 'citacao':
      acc.palavrasTotais += contarPalavras([block.data.texto, block.data.fonte].filter(Boolean).join(' '));
      break;
    case 'indicador':
      acc.palavrasTotais += contarPalavras(
        [block.data.valor, block.data.unidade, block.data.legenda].filter(Boolean).join(' '),
      );
      break;
    case 'equacao': {
      acc.numEquacoes += 1;
      acc.palavrasTotais += contarPalavras(block.data.legenda);
      const frase = fraseNormalizada(block.data.legenda);
      if (frase) acc.legendasNorm.push(frase);
      registrarConjuntoLexical(block.data.legenda, acc.conjuntosTextuais);
      break;
    }
    case 'codigo': {
      acc.palavrasTotais += contarPalavras(block.data.titulo);
      if (block.data.compacto) break;
      const analise = analisarLinhasCodigo(block.data.codigo ?? '');
      acc.linhasCodigo += analise.linhasEfetivas;
      const destaques = block.data.linhasDestacadas;
      if (
        analise.linhasBrutas >= 3 &&
        Array.isArray(destaques) &&
        destaques.length >= 1 &&
        destaques.length <= Math.ceil(analise.linhasBrutas * 0.45)
      ) {
        acc.creditoSinalizacaoBruto += 12;
      }
      break;
    }
    case 'tabela':
      acumularTabelaOratoria(block, acc);
      break;
    case 'timeline': {
      const eventos = block.data.eventos ?? [];
      acc.palavrasTotais += contarPalavras(
        eventos.map((e) => [e.quando, e.titulo, e.texto].filter(Boolean).join(' ')).join(' '),
      );
      if (block.data.revelacao !== 'um-a-um' && !autoFrag) {
        acc.objetosSimultaneos += Math.max(0, eventos.length - 1);
      }
      break;
    }
    case 'atividade': {
      const opcoes = block.data.opcoes ?? [];
      acc.palavrasTotais += contarPalavras([block.data.titulo, block.data.pergunta, ...opcoes].filter(Boolean).join(' '));
      acc.objetosSimultaneos += Math.max(0, opcoes.length - 2);
      break;
    }
    case 'dinamico':
      acc.palavrasTotais += contarPalavras([block.data.titulo, block.data.subtitulo].filter(Boolean).join(' '));
      break;
    case 'vazado':
      acc.palavrasTotais += contarPalavras(block.data.texto);
      break;
    case 'figura': {
      if (block.data.estiloLegenda !== 'nenhuma') {
        acc.palavrasTotais += contarPalavras(block.data.legenda);
        const frase = fraseNormalizada(block.data.legenda);
        if (frase) acc.legendasNorm.push(frase);
        registrarConjuntoLexical(block.data.legenda, acc.conjuntosTextuais);
      }
      break;
    }
    case 'objeto3d':
      acc.palavrasTotais += contarPalavras(
        (block.data.rotulos ?? [])
          .map((r) => r.texto)
          .filter(Boolean)
          .join(' '),
      );
      break;
    case 'comparacao':
      acc.palavrasTotais += contarPalavras(
        [
          block.data.inicial?.nome,
          block.data.inicial?.descricao,
          block.data.revelada?.nome,
          block.data.revelada?.descricao,
          ...(block.data.anotacoes ?? []).map((a) => a.texto),
        ]
          .filter(Boolean)
          .join(' '),
      );
      break;
    case 'fonte':
      acc.linhasCodigo += (block.data.codigo ?? '').split('\n').filter((l) => l.trim().length > 0).length;
      break;
    default:
      break;
  }
}

function coletarMetricasOratoria(slide: Slide, autoFrag: boolean): AcumuladorOratoria {
  const acc: AcumuladorOratoria = {
    palavrasTotais: 0,
    palavrasTextoLista: 0,
    celulasVisiveis: 0,
    linhasCodigo: 0,
    numEquacoes: 0,
    objetosSimultaneos: 0,
    creditoSinalizacaoBruto: 0,
    numCaixas: 0,
    numAlertas: 0,
    temMultiplasEtapasLista: false,
    temEvidenciaVisual: false,
    tituloPrincipal: '',
    conjuntosTextuais: [],
    legendasNorm: [],
    protagonistas: [],
    coresDistintas: new Set<string>(),
  };
  for (const block of slide.blocks) acumularBlocoOratoria(block, autoFrag, acc);
  return acc;
}

function calcularMaiorJaccard(conjuntos: readonly Set<string>[]): number {
  let maxJaccard = 0;
  for (let i = 0; i < conjuntos.length; i++) {
    for (let j = i + 1; j < conjuntos.length; j++) {
      const a = conjuntos[i]!;
      const b = conjuntos[j]!;
      let inter = 0;
      for (const w of a) if (b.has(w)) inter += 1;
      const uniao = a.size + b.size - inter;
      if (uniao > 0) maxJaccard = Math.max(maxJaccard, inter / uniao);
    }
  }
  return maxJaccard;
}

function gerarResumoMotivo(
  partes: {
    bitsGuerraProtagonistas: number;
    bitsExcessoObjetos: number;
    bitsCanalVerbal: number;
    bitsQuebraCoesao: number;
    bitsRedundanciaETitulo: number;
    bitsAlertasCompetindo: number;
    temRedundancia: boolean;
    protagonistas: number;
    objetosSimultaneos: number;
    palavrasTotais: number;
    tempoVarreduraSeg: number;
    ehSlidument: boolean;
  },
  idioma: 'pt-BR' | 'en-US',
): string | undefined {
  const candidatas: { bits: number; pt: string; en: string }[] = [
    {
      bits: partes.bitsRedundanciaETitulo,
      pt: partes.temRedundancia
        ? 'Texto repete legenda da figura/equação (redundância)'
        : 'Título genérico de 1 palavra (prefira frase-tese)',
      en: partes.temRedundancia
        ? 'Body text duplicates caption (verbal redundancy)'
        : 'Generic 1-word topic header (use an assertion title)',
    },
    {
      bits: partes.bitsGuerraProtagonistas,
      pt: `${partes.protagonistas} blocos protagonistas competindo pelo foco`,
      en: `${partes.protagonistas} focal blocks competing for attention`,
    },
    {
      bits: partes.bitsExcessoObjetos,
      pt: `${partes.objetosSimultaneos} objetos simultâneos (ideal: até 6)`,
      en: `${partes.objetosSimultaneos} simultaneous objects (ideal: up to 6)`,
    },
    {
      bits: partes.bitsCanalVerbal,
      pt: partes.ehSlidument
        ? `Texto de documento (${partes.palavrasTotais} palavras · ~${partes.tempoVarreduraSeg}s de leitura)`
        : `Excesso verbal simultâneo (${partes.palavrasTotais} palavras)`,
      en: partes.ehSlidument
        ? `Slideument text density (${partes.palavrasTotais} words · ~${partes.tempoVarreduraSeg}s scan)`
        : `High simultaneous verbal load (${partes.palavrasTotais} words)`,
    },
    {
      bits: partes.bitsQuebraCoesao,
      pt: 'Muitas caixas ou cores competindo no mesmo slide',
      en: 'Too many boxes or colors competing on the same slide',
    },
    {
      bits: partes.bitsAlertasCompetindo,
      pt: 'Dois alertas competindo pelo destaque',
      en: 'Two warnings competing for emphasis',
    },
  ];

  candidatas.sort((a, b) => b.bits - a.bits);
  const topo = candidatas[0];
  if (!topo || topo.bits <= 0) return undefined;
  return idioma === 'en-US' ? topo.en : topo.pt;
}

/**
 * Avalia princípios determinísticos de design gráfico e oratória para um slide:
 * - Teste do Relance (Duarte & Phillips)
 * - Conflito de canal verbal / Slidument (Nancy Duarte)
 * - Regra dos 4–6 objetos simultâneos (Phillips / Cowan)
 * - Guerra de protagonistas (Alley Assertion-Evidence + Mayer Dual-Coding)
 * - Sinalização seletiva (Mayer) e Coesão cromática (CRAP, Robin Williams)
 */
export function avaliarOratoriaEDesign(slide: Slide, idioma: 'pt-BR' | 'en-US' = 'pt-BR'): ResultadoOratoriaDesign {
  const autoFrag = slide.autoFragment === true;
  const acc = coletarMetricasOratoria(slide, autoFrag);

  // 1. Teste do Relance ponderado por frequência lexical (Duarte, Phillips, Rayner, Brysbaert)
  const palavrasPonderadas = somarPalavrasPonderadas(slide, coletarTermosTitulo(slide));
  const cargaVerbalTempo = palavrasPonderadas > 0 ? palavrasPonderadas : acc.palavrasTotais;
  const tempoVarreduraSeg = Number(
    (cargaVerbalTempo / 3.8 + acc.celulasVisiveis * 0.35 + acc.linhasCodigo * 0.55 + acc.numEquacoes * 1.8).toFixed(1),
  );

  // 2. Canal Verbal: Teleprompter / Slidument (Duarte)
  const ehSlidument = acc.palavrasTotais >= 75 || tempoVarreduraSeg >= 22;
  const sugerirMoverParaNotas = acc.palavrasTotais >= 75 && !slide.notes?.trim();
  const bitsCanalVerbal =
    acc.palavrasTotais > 55 && !(autoFrag && acc.temMultiplasEtapasLista)
      ? Number(Math.min(55, (acc.palavrasTotais - 55) * 0.65).toFixed(2))
      : 0;

  // 3. Regra dos 4–6 Objetos Simultâneos (Phillips / Cowan)
  const bitsExcessoObjetos = acc.objetosSimultaneos > 6 ? Math.min(75, (acc.objetosSimultaneos - 6) * 11) : 0;

  // 4. Guerra de Protagonistas (Alley Assertion-Evidence + Mayer Dual-Coding)
  let bitsGuerraProtagonistas = 0;
  if (acc.protagonistas.length >= 2 && !autoFrag) {
    bitsGuerraProtagonistas = (acc.protagonistas.length - 1) * 32;
    if (acc.palavrasTextoLista >= 35) bitsGuerraProtagonistas += 18;
  }

  // 5. Sinalização Seletiva (Mayer), Coesão Cromática (CRAP), Redundância Verbal e Título-Tese (Alley)
  const creditoSinalizacao = Math.min(14, acc.creditoSinalizacaoBruto);
  const bitsQuebraCoesao =
    acc.coresDistintas.size >= 3 || acc.numCaixas >= 3
      ? Math.max(0, acc.coresDistintas.size - 2) * 14 + Math.max(0, acc.numCaixas - 2) * 18
      : 0;

  const fraseTitulo = fraseNormalizada(acc.tituloPrincipal);
  const redundanciaExata =
    fraseTitulo.split(' ').filter(Boolean).length >= 3 && acc.legendasNorm.some((legenda) => legenda === fraseTitulo);
  const temRedundancia = calcularMaiorJaccard(acc.conjuntosTextuais) >= 0.6 || redundanciaExata;
  const bitsRedundancia = temRedundancia ? 24 : 0;

  // Título vago de 1 palavra em slide com evidência (Alley Assertion-Evidence).
  // 56 bits, não 22: com o peso 0,65 da oratória, 22 deixava "Resultados" mais barato que a frase-tese.
  const palavrasTitulo = extrairPalavras(acc.tituloPrincipal);
  const tituloVago =
    acc.temEvidenciaVisual &&
    palavrasTitulo.length === 1 &&
    TITULOS_VAGOS.has(normalizarPalavraLexical(palavrasTitulo[0]!));
  const bitsRedundanciaETitulo = bitsRedundancia + (tituloVago ? 56 : 0);
  const alertasCompetindo = acc.numAlertas >= 2;
  const bitsAlertasCompetindo = alertasCompetindo ? (acc.numAlertas - 1) * 28 : 0;

  const bitsOratoria = Number(
    (
      bitsCanalVerbal +
      bitsExcessoObjetos +
      bitsGuerraProtagonistas +
      bitsQuebraCoesao +
      bitsRedundanciaETitulo +
      bitsAlertasCompetindo
    ).toFixed(2),
  );

  const resumoMotivo = gerarResumoMotivo(
    {
      bitsGuerraProtagonistas,
      bitsExcessoObjetos,
      bitsCanalVerbal,
      bitsQuebraCoesao,
      bitsRedundanciaETitulo,
      bitsAlertasCompetindo,
      temRedundancia,
      protagonistas: acc.protagonistas.length,
      objetosSimultaneos: acc.objetosSimultaneos,
      palavrasTotais: acc.palavrasTotais,
      tempoVarreduraSeg,
      ehSlidument,
    },
    idioma,
  );

  return {
    tempoVarreduraSeg,
    palavrasTotais: acc.palavrasTotais,
    objetosSimultaneos: acc.objetosSimultaneos,
    protagonistas: acc.protagonistas,
    ehSlidument,
    sugerirMoverParaNotas,
    bitsOratoria,
    creditoSinalizacao,
    bitsGuerraProtagonistas,
    bitsExcessoObjetos,
    bitsCanalVerbal,
    bitsQuebraCoesao,
    bitsRedundanciaETitulo,
    tituloVago,
    redundanciaExata,
    alertasCompetindo,
    bulletParagrafo: acc.itemLongo !== undefined,
    itemLongo: acc.itemLongo,
    listaComEtapas: acc.temMultiplasEtapasLista,
    resumoMotivo,
  };
}
