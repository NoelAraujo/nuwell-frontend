import type { Block, BlockId, Slide } from '../../types.ts';
import { normalizarPalavraLexical, pesoLexicalPalavra } from './lexicoFrequencia.ts';
import { latexVisivelEquacao } from './modelo.ts';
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

function somarPalavrasPonderadas(slide: Slide, termosTitulo: ReadonlySet<string>): number {
  let soma = 0;
  for (const b of slide.blocks) {
    let raw = '';
    if (b.type === 'titulo') raw = [b.data.titulo, b.data.subtitulo, b.data.descricao].filter(Boolean).join(' ');
    else if (b.type === 'texto') raw = b.data.texto ?? '';
    else if (b.type === 'lista') raw = [b.data.titulo, ...(b.data.itens ?? [])].filter(Boolean).join(' ');
    else if (b.type === 'caixa') raw = [b.data.titulo, b.data.texto].filter(Boolean).join(' ');
    else if (b.type === 'citacao') raw = [b.data.texto, b.data.fonte].filter(Boolean).join(' ');
    else if (b.type === 'indicador') raw = [b.data.valor, b.data.unidade, b.data.legenda].filter(Boolean).join(' ');
    else if (b.type === 'equacao') raw = b.data.legenda ?? '';
    else if (b.type === 'codigo') raw = b.data.titulo ?? '';
    else if (b.type === 'figura') raw = b.data.legenda ?? '';
    else if (b.type === 'timeline') {
      raw = (b.data.eventos ?? []).map((e) => [e.quando, e.titulo, e.texto].filter(Boolean).join(' ')).join(' ');
    } else if (b.type === 'atividade') {
      raw = [b.data.titulo, b.data.pergunta, ...(b.data.opcoes ?? [])].filter(Boolean).join(' ');
    } else if (b.type === 'tabela') {
      const graf = b.data.grafico;
      const visaoGraf = graf?.ativo ? (graf.visao ?? 'grafico') : 'tabela';
      if (visaoGraf === 'grafico') raw = [graf?.titulo, graf?.fonte].filter(Boolean).join(' ');
      else if (b.data.mapaCalor?.ativo && b.data.mapaCalor?.ocultarValores) raw = (b.data.cabecalhos ?? []).join(' ');
      else raw = [...(b.data.cabecalhos ?? []), ...(b.data.linhas ?? []).flat()].join(' ');
    }
    if (!raw) continue;
    for (const w of extrairPalavras(raw)) {
      soma += pesoLexicalPalavra(w, b.type === 'titulo' ? undefined : termosTitulo);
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
  if (
    block.data.sangria === true &&
    !block.data.tikz?.trim() &&
    !block.data.mermaid?.trim() &&
    !block.data.figuraModelo &&
    !block.data.legenda?.trim()
  ) {
    return true;
  }
  return false;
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
      return latexVisivelEquacao(block).latex.trim().length >= 75;
    default:
      return false;
  }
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
  let palavrasTotais = 0;
  let palavrasTextoLista = 0;
  let celulasVisiveis = 0;
  let linhasCodigo = 0;
  let numEquacoes = 0;
  let objetosSimultaneos = 0;
  let creditoSinalizacaoBruto = 0;
  let numCaixas = 0;
  let numAlertas = 0;
  let temMultiplasEtapasLista = false;
  let itemLongo: BlockId | undefined;
  let temEvidenciaVisual = false;
  let tituloPrincipal = '';
  const conjuntosTextuais: Set<string>[] = [];
  const legendasNorm: string[] = [];

  const protagonistas: BlockId[] = [];
  const coresDistintas = new Set<string>();
  const autoFrag = slide.autoFragment === true;

  for (const block of slide.blocks) {
    // Coesão cromática (CRAP)
    const corFundo = block.aparencia?.corFundo?.trim().toLowerCase();
    const corTexto = block.aparencia?.corTexto?.trim().toLowerCase();
    if (corFundo) coresDistintas.add(corFundo);
    if (corTexto) coresDistintas.add(corTexto);

    if (block.type === 'figura' || block.type === 'tabela' || block.type === 'equacao' || block.type === 'indicador') {
      temEvidenciaVisual = true;
    }

    // Protagonistas visuais
    if (blocoEhProtagonista(block)) {
      protagonistas.push(block.id);
    }

    // Objetos simultâneos (blocos não-título + sub-unidades visíveis)
    if (block.type !== 'titulo') {
      objetosSimultaneos += 1;
    }

    switch (block.type) {
      case 'titulo': {
        if (!tituloPrincipal && block.data.titulo?.trim()) tituloPrincipal = block.data.titulo.trim();
        palavrasTotais += contarPalavras(
          [block.data.titulo, block.data.subtitulo, block.data.descricao].filter(Boolean).join(' '),
        );
        break;
      }

      case 'texto': {
        const pals = contarPalavras(block.data.texto);
        palavrasTotais += pals;
        palavrasTextoLista += pals;
        const toks = new Set(
          extrairPalavras(block.data.texto)
            .map(normalizarPalavraLexical)
            .filter((w) => w.length >= 4),
        );
        if (toks.size >= 4) conjuntosTextuais.push(toks);
        break;
      }

      case 'lista': {
        const itens = block.data.itens ?? [];
        const pals = contarPalavras([block.data.titulo, ...itens].filter(Boolean).join(' '));
        palavrasTotais += pals;
        palavrasTextoLista += pals;
        if (itens.length >= 2) temMultiplasEtapasLista = true;
        if (itens.length === 1 && extrairPalavras(itens[0]).length > 25) itemLongo ??= block.id;
        if (!autoFrag) {
          objetosSimultaneos += Math.max(0, itens.length - 1);
        }
        break;
      }

      case 'caixa': {
        numCaixas += 1;
        if (block.data.estilo === 'alerta') numAlertas += 1;
        palavrasTotais += contarPalavras([block.data.titulo, block.data.texto].filter(Boolean).join(' '));
        break;
      }

      case 'citacao': {
        palavrasTotais += contarPalavras([block.data.texto, block.data.fonte].filter(Boolean).join(' '));
        break;
      }

      case 'indicador': {
        palavrasTotais += contarPalavras(
          [block.data.valor, block.data.unidade, block.data.legenda].filter(Boolean).join(' '),
        );
        break;
      }

      case 'equacao': {
        numEquacoes += 1;
        palavrasTotais += contarPalavras(block.data.legenda);
        const frase = fraseNormalizada(block.data.legenda);
        if (frase) legendasNorm.push(frase);
        const toks = new Set(
          extrairPalavras(block.data.legenda)
            .map(normalizarPalavraLexical)
            .filter((w) => w.length >= 4),
        );
        if (toks.size >= 4) conjuntosTextuais.push(toks);
        break;
      }

      case 'codigo': {
        palavrasTotais += contarPalavras(block.data.titulo);
        if (block.data.compacto) break;
        const analise = analisarLinhasCodigo(block.data.codigo ?? '');
        linhasCodigo += analise.linhasEfetivas;
        const destaques = block.data.linhasDestacadas;
        if (
          analise.linhasBrutas >= 3 &&
          Array.isArray(destaques) &&
          destaques.length >= 1 &&
          destaques.length <= Math.ceil(analise.linhasBrutas * 0.45)
        ) {
          creditoSinalizacaoBruto += 12;
        }
        break;
      }

      case 'tabela': {
        const graf = block.data.grafico;
        const visaoGraf = graf?.ativo ? (graf.visao ?? 'grafico') : 'tabela';
        if (visaoGraf === 'grafico') {
          palavrasTotais += contarPalavras([graf?.titulo, graf?.fonte].filter(Boolean).join(' '));
        } else {
          const cabecalhos = block.data.cabecalhos ?? [];
          const linhas = block.data.linhas ?? [];
          const cols = cabecalhos.length;
          const rows = linhas.length;
          const celulas = rows * Math.max(cols, 1);
          const ocultarValores = Boolean(block.data.mapaCalor?.ativo && block.data.mapaCalor?.ocultarValores);
          if (ocultarValores) {
            celulasVisiveis += celulas * 0.35;
            palavrasTotais += contarPalavras(cabecalhos.join(' '));
          } else {
            celulasVisiveis += celulas;
            palavrasTotais += contarPalavras([...cabecalhos, ...linhas.flat()].join(' '));
          }
          const destaques = block.data.destaques;
          if (
            rows >= 3 &&
            Array.isArray(destaques) &&
            destaques.length >= 1 &&
            destaques.length <= Math.ceil(rows * 0.4)
          ) {
            creditoSinalizacaoBruto += 12;
          }
        }
        break;
      }

      case 'timeline': {
        const eventos = block.data.eventos ?? [];
        palavrasTotais += contarPalavras(
          eventos.map((e) => [e.quando, e.titulo, e.texto].filter(Boolean).join(' ')).join(' '),
        );
        if (block.data.revelacao !== 'um-a-um' && !autoFrag) {
          objetosSimultaneos += Math.max(0, eventos.length - 1);
        }
        break;
      }

      case 'atividade': {
        const opcoes = block.data.opcoes ?? [];
        palavrasTotais += contarPalavras([block.data.titulo, block.data.pergunta, ...opcoes].filter(Boolean).join(' '));
        objetosSimultaneos += Math.max(0, opcoes.length - 2);
        break;
      }

      case 'dinamico': {
        palavrasTotais += contarPalavras([block.data.titulo, block.data.subtitulo].filter(Boolean).join(' '));
        break;
      }

      case 'vazado': {
        palavrasTotais += contarPalavras(block.data.texto);
        break;
      }

      case 'figura': {
        if (block.data.estiloLegenda !== 'nenhuma') {
          palavrasTotais += contarPalavras(block.data.legenda);
          const frase = fraseNormalizada(block.data.legenda);
          if (frase) legendasNorm.push(frase);
          const toks = new Set(
            extrairPalavras(block.data.legenda)
              .map(normalizarPalavraLexical)
              .filter((w) => w.length >= 4),
          );
          if (toks.size >= 4) conjuntosTextuais.push(toks);
        }
        break;
      }

      case 'objeto3d': {
        palavrasTotais += contarPalavras(
          (block.data.rotulos ?? [])
            .map((r) => r.texto)
            .filter(Boolean)
            .join(' '),
        );
        break;
      }

      case 'comparacao': {
        palavrasTotais += contarPalavras(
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
      }

      case 'fonte': {
        linhasCodigo += (block.data.codigo ?? '').split('\n').filter((l) => l.trim().length > 0).length;
        break;
      }

      case 'dispositivo':
      default:
        break;
    }
  }

  // 1. Teste do Relance ponderado por frequência lexical (Duarte, Phillips, Rayner, Brysbaert)
  const termosTitulo = coletarTermosTitulo(slide);
  const palavrasPonderadas = somarPalavrasPonderadas(slide, termosTitulo);
  const cargaVerbalTempo = palavrasPonderadas > 0 ? palavrasPonderadas : palavrasTotais;
  const tempoVarreduraSeg = Number(
    (cargaVerbalTempo / 3.8 + celulasVisiveis * 0.35 + linhasCodigo * 0.55 + numEquacoes * 1.8).toFixed(1),
  );

  // 2. Canal Verbal: Teleprompter / Slidument (Duarte)
  const ehSlidument = palavrasTotais >= 75 || tempoVarreduraSeg >= 22;
  const sugerirMoverParaNotas = palavrasTotais >= 75 && !slide.notes?.trim();
  const bitsCanalVerbal =
    palavrasTotais > 55 && !(autoFrag && temMultiplasEtapasLista)
      ? Number(Math.min(55, (palavrasTotais - 55) * 0.65).toFixed(2))
      : 0;

  // 3. Regra dos 4–6 Objetos Simultâneos (Phillips / Cowan)
  const bitsExcessoObjetos = objetosSimultaneos > 6 ? Math.min(75, (objetosSimultaneos - 6) * 11) : 0;

  // 4. Guerra de Protagonistas (Alley Assertion-Evidence + Mayer Dual-Coding)
  let bitsGuerraProtagonistas = 0;
  if (protagonistas.length >= 2 && !autoFrag) {
    bitsGuerraProtagonistas = (protagonistas.length - 1) * 32;
    if (palavrasTextoLista >= 35) {
      bitsGuerraProtagonistas += 18;
    }
  }

  // 5. Sinalização Seletiva (Mayer), Coesão Cromática (CRAP), Redundância Verbal e Título-Tese (Alley)
  const creditoSinalizacao = Math.min(14, creditoSinalizacaoBruto);
  const bitsQuebraCoesao =
    coresDistintas.size >= 3 || numCaixas >= 3
      ? Math.max(0, coresDistintas.size - 2) * 14 + Math.max(0, numCaixas - 2) * 18
      : 0;

  // Redundância verbal (Jaccard >= 0.60 entre texto e legenda no mesmo slide)
  let maxJaccard = 0;
  for (let i = 0; i < conjuntosTextuais.length; i++) {
    for (let j = i + 1; j < conjuntosTextuais.length; j++) {
      const a = conjuntosTextuais[i]!;
      const b = conjuntosTextuais[j]!;
      let inter = 0;
      for (const w of a) if (b.has(w)) inter += 1;
      const uniao = a.size + b.size - inter;
      if (uniao > 0) maxJaccard = Math.max(maxJaccard, inter / uniao);
    }
  }
  const fraseTitulo = fraseNormalizada(tituloPrincipal);
  const redundanciaExata =
    fraseTitulo.split(' ').filter(Boolean).length >= 3 && legendasNorm.some((legenda) => legenda === fraseTitulo);
  const temRedundancia = maxJaccard >= 0.6 || redundanciaExata;
  const bitsRedundancia = temRedundancia ? 24 : 0;

  // Título vago de 1 palavra em slide com evidência (Alley Assertion-Evidence).
  // 56 bits, não 22: com o peso 0,65 da oratória, 22 deixava "Resultados" mais barato que a frase-tese.
  const palavrasTitulo = extrairPalavras(tituloPrincipal);
  const tituloVago =
    temEvidenciaVisual &&
    palavrasTitulo.length === 1 &&
    TITULOS_VAGOS.has(normalizarPalavraLexical(palavrasTitulo[0]!));
  const bitsTituloVago = tituloVago ? 56 : 0;
  const bitsRedundanciaETitulo = bitsRedundancia + bitsTituloVago;
  const alertasCompetindo = numAlertas >= 2;
  const bitsAlertasCompetindo = alertasCompetindo ? (numAlertas - 1) * 28 : 0;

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
      protagonistas: protagonistas.length,
      objetosSimultaneos,
      palavrasTotais,
      tempoVarreduraSeg,
      ehSlidument,
    },
    idioma,
  );

  return {
    tempoVarreduraSeg,
    palavrasTotais,
    objetosSimultaneos,
    protagonistas,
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
    bulletParagrafo: itemLongo !== undefined,
    itemLongo,
    listaComEtapas: temMultiplasEtapasLista,
    resumoMotivo,
  };
}
