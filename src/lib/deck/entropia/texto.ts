import type { Block } from '../../types.ts';
import { fatorDificuldadeLexical } from './lexicoFrequencia.ts';
import { entropiaShannon } from './modelo.ts';

export interface ResultadoEntropiaTextoBloco {
  /** Entropia média de Shannon por token (bits/token). */
  shannonPorToken: number;
  /** Número de tokens/unidades informacionais efetivas. */
  tokens: number;
  /** Informação total ponderada (nuwell-bits). */
  bits: number;
  /** Descrição legível para diagnóstico. */
  detalhe: string;
}

/**
 * Remove wrappers de formatação inline LaTeX e Markdown (\textbf{}, \emph{}, **...**, *...*, etc.)
 * preservando apenas o conteúdo textual para não inflar tokens nem entropia.
 */
export function limparFormatacaoInline(texto: string): string {
  let limpo = texto;
  // Desembrulha comandos LaTeX de formatação inline (suporta até 3 níveis de aninhamento)
  const regexLatex =
    /\\(?:textbf|textit|emph|texttt|underline|textrm|textsf|textsc|text|mathrm|mathbf|mathit|operatorname)\{([^{}]*)\}|\\textcolor\{[^{}]*\}\{([^{}]*)\}/g;
  for (let i = 0; i < 3; i++) {
    const proximo = limpo.replace(regexLatex, (_m, a: string | undefined, b: string | undefined) => a ?? b ?? '');
    if (proximo === limpo) break;
    limpo = proximo;
  }
  // Desembrulha formatação inline Markdown (links, negrito, itálico, código inline, tachado)
  limpo = limpo
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/(^|[\s(])_([^_]+)_(?=$|[\s).,;:!?])/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1');
  return limpo;
}

function tokenizarTexto(texto: string): string[] {
  const semMath = texto.replace(/\$[^$]+\$/g, ' __math__ ');
  return limparFormatacaoInline(semMath)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Proxy leve de compressibilidade estilo LZ78 sobre a sequência de tokens.
 * Textos altamente repetitivos produzem poucas frases novas (fator ~0.70);
 * textos com alta novidade lexical ficam próximos de 1.0–1.06.
 */
export function fatorCompressibilidadeLz(tokens: readonly string[]): number {
  const n = tokens.length;
  if (n < 8) return 1;
  const dicionario = new Set<string>();
  let frase = '';
  let frasesUnicas = 0;
  for (const tk of tokens) {
    const candidata = frase ? `${frase} ${tk}` : tk;
    if (!dicionario.has(candidata)) {
      dicionario.add(candidata);
      frasesUnicas += 1;
      frase = '';
    } else {
      frase = candidata;
    }
  }
  if (frase) frasesUnicas += 1;
  const razao = frasesUnicas / n;
  return Math.max(0.68, Math.min(1.06, 0.58 + razao * 0.55));
}

function contarComandosLatex(latex: string): number {
  const comandos = latex.match(/\\[a-zA-Z]+/g)?.length ?? 0;
  const operadores = latex.match(/[=+\-*/^_{}()[\]]/g)?.length ?? 0;
  const simbolos = latex.replace(/\\[a-zA-Z]+/g, '').replace(/\s+/g, '').length;
  return comandos * 2 + Math.ceil(operadores * 0.6) + Math.ceil(simbolos * 0.5);
}

/** Entropia de Shannon da distribuição de tokens (bits/token); 0 para lista vazia. */
function entropiaDosTokens(tokens: readonly string[]): number {
  if (tokens.length === 0) return 0;
  const freq = new Map<string, number>();
  for (const tk of tokens) freq.set(tk, (freq.get(tk) ?? 0) + 1);
  return entropiaShannon(freq.values());
}

/**
 * Calcula informação total: Shannon por token modulada por compressibilidade LZ e
 * dificuldade lexical:
 *   I = N * clamp(H_shannon, 1.5, 6.5) / 3.0 * fatorLZ * fatorLexical * multiplicador
 * com fatorLexical = fatorDificuldadeLexical(tokens) ** 0.55.
 */
function informacaoDeTokens(tokens: string[], multiplicador = 1): { h: number; bits: number } {
  const n = tokens.length;
  const h = entropiaDosTokens(tokens);
  if (n === 0) return { h, bits: 0 };
  // Para textos muito curtos (1-3 palavras), H pode ser 0–1.5; usamos piso de 1.5 bits/token
  const hEfetivo = Math.max(1.5, Math.min(6.5, h));
  const fatorLz = fatorCompressibilidadeLz(tokens);
  const fatorLexical = Math.pow(fatorDificuldadeLexical(tokens), 0.55);
  const bits = n * (hEfetivo / 3.0) * fatorLz * fatorLexical * multiplicador;
  return { h, bits };
}

/** Estima a carga textual/simbólica de um bloco individual em nuwell-bits. */
export function calcularEntropiaTextoBloco(block: Block): ResultadoEntropiaTextoBloco {
  switch (block.type) {
    case 'titulo': {
      const texto = [block.data.titulo, block.data.subtitulo, block.data.descricao].filter(Boolean).join(' ');
      const tokens = tokenizarTexto(texto);
      // Títulos são âncoras visuais: peso reduzido (0.55x)
      const { h, bits } = informacaoDeTokens(tokens, 0.55);
      return { shannonPorToken: h, tokens: tokens.length, bits, detalhe: `${tokens.length} palavras no título` };
    }

    case 'texto': {
      const bruto = block.data.texto ?? '';
      const tokens = tokenizarTexto(bruto);
      const mathInline =
        bruto.match(/\$[^$]+\$/g)?.reduce((acc, m) => acc + contarComandosLatex(m.slice(1, -1)), 0) ?? 0;
      const { h, bits } = informacaoDeTokens(tokens, 1.35);
      // Penalidade progressiva para "paredão de texto" (> 45 palavras em um único bloco)
      const excesso = tokens.length > 45 ? (tokens.length - 45) * 1.4 : 0;
      const total = bits + mathInline * 0.8 + excesso;
      return {
        shannonPorToken: h,
        tokens: tokens.length,
        bits: total,
        detalhe: `${tokens.length} palavras`,
      };
    }

    case 'lista': {
      const itens = block.data.itens ?? [];
      const texto = [block.data.titulo, ...itens].filter(Boolean).join(' ');
      const tokens = tokenizarTexto(texto);
      const { h, bits } = informacaoDeTokens(tokens, 1.25);
      const custoItens = itens.length * 4.5 + (itens.length > 5 ? (itens.length - 5) * 10 : 0);
      // Penalidade por bullets longos (média > 18 palavras por item)
      const palavrasNosItens = itens.reduce((acc, item) => acc + tokenizarTexto(item).length, 0);
      const mediaPalavrasItem = itens.length > 0 ? palavrasNosItens / itens.length : 0;
      const penalidadeBulletsLongos = mediaPalavrasItem > 18 ? (mediaPalavrasItem - 18) * itens.length * 1.1 : 0;
      const detalheMedia = mediaPalavrasItem > 18 ? ` · ~${Math.round(mediaPalavrasItem)} pal/item` : '';
      return {
        shannonPorToken: h,
        tokens: tokens.length,
        bits: bits + custoItens + penalidadeBulletsLongos,
        detalhe: `${itens.length} itens · ${tokens.length} palavras${detalheMedia}`,
      };
    }

    case 'caixa': {
      const texto = [block.data.titulo, block.data.texto].filter(Boolean).join(' ');
      const tokens = tokenizarTexto(texto);
      const { h, bits } = informacaoDeTokens(tokens, 1.25);
      return {
        shannonPorToken: h,
        tokens: tokens.length,
        bits: bits + 10,
        detalhe: `caixa (${tokens.length} palavras)`,
      };
    }

    case 'citacao': {
      const texto = [block.data.texto, block.data.fonte].filter(Boolean).join(' ');
      const tokens = tokenizarTexto(texto);
      const { h, bits } = informacaoDeTokens(tokens, 1.0);
      return {
        shannonPorToken: h,
        tokens: tokens.length,
        bits,
        detalhe: `citação (${tokens.length} palavras)`,
      };
    }

    case 'indicador': {
      const texto = [block.data.valor, block.data.unidade, block.data.legenda].filter(Boolean).join(' ');
      const tokens = tokenizarTexto(texto);
      const { h, bits } = informacaoDeTokens(tokens, 0.7);
      return {
        shannonPorToken: h,
        tokens: tokens.length,
        bits: bits + 6,
        detalhe: `indicador (${block.data.valor}${block.data.unidade})`,
      };
    }

    case 'equacao': {
      const latex = block.data.latex ?? '';
      const linhas = latex.split(/\\\\|\n/).filter((l) => l.trim()).length;
      const complexidade = contarComandosLatex(latex);
      const legendaTokens = tokenizarTexto(block.data.legenda ?? '');
      const { h, bits: bitsLegenda } = informacaoDeTokens(legendaTokens, 0.9);
      const bitsEq = complexidade * 0.9 + Math.max(0, linhas - 1) * 12;
      return {
        shannonPorToken: h,
        tokens: complexidade + legendaTokens.length,
        bits: bitsEq + bitsLegenda,
        detalhe: `equação (${linhas} linha${linhas > 1 ? 's' : ''}, ${complexidade} símbolos)`,
      };
    }

    case 'codigo': {
      const codigo = block.data.codigo ?? '';
      const linhas = codigo.split('\n').filter((l) => l.trim().length > 0);
      const tokens = codigo.split(/[^a-zA-Z0-9_]+/).filter(Boolean);
      const h = entropiaDosTokens(tokens);
      const excessoLinhas = linhas.length > 14 ? (linhas.length - 14) * 11 : 0;
      const maxComprimentoLinha = linhas.reduce((m, l) => Math.max(m, l.length), 0);
      const linhasLongas = linhas.filter((l) => l.length > 65).length;
      const penalidadeLargura = maxComprimentoLinha > 65 ? (maxComprimentoLinha - 65) * 0.45 + linhasLongas * 2.5 : 0;
      let bits = linhas.length * 7.5 + Math.min(40, h * 5) + excessoLinhas + penalidadeLargura;

      // Crédito leve (sinalização / Mayer) quando há linhas destacadas seletivamente.
      // `destaques` é o nome legado do campo: decks antigos ainda podem trazê-lo.
      const destaquesRaw = block.data.linhasDestacadas ?? (block.data as { destaques?: number[] }).destaques;
      const qtdDestaques = Array.isArray(destaquesRaw) ? destaquesRaw.length : 0;
      if (qtdDestaques > 0 && linhas.length > 0) {
        const fracao = qtdDestaques / linhas.length;
        const fatorCredito = fracao <= 0.6 ? 0.12 : Math.max(0, 0.12 * (1 - (fracao - 0.6) / 0.4));
        bits *= 1 - fatorCredito;
      }

      const extras: string[] = [];
      if (maxComprimentoLinha > 65) extras.push(`máx ${maxComprimentoLinha} col`);
      if (qtdDestaques > 0) extras.push(`${qtdDestaques} destaque${qtdDestaques > 1 ? 's' : ''}`);
      return {
        shannonPorToken: h,
        tokens: tokens.length,
        bits,
        detalhe: `código (${linhas.length} linhas${extras.length ? `, ${extras.join(', ')}` : ''})`,
      };
    }

    case 'tabela': {
      const graf = block.data.grafico;
      const visaoGraf = graf?.ativo ? (graf.visao ?? 'grafico') : 'tabela';
      // Quando a tabela foi convertida em gráfico exclusivo, o público não lê as células brutas:
      // só entra aqui o texto efetivamente exibido (título/fonte do gráfico).
      if (visaoGraf === 'grafico') {
        const textoGraf = [graf?.titulo, graf?.fonte].filter(Boolean).join(' ');
        const tokens = tokenizarTexto(textoGraf);
        const { h, bits } = informacaoDeTokens(tokens, 0.7);
        return {
          shannonPorToken: h,
          tokens: tokens.length,
          bits,
          detalhe: tokens.length ? `rótulos do gráfico (${tokens.length} palavras)` : '',
        };
      }
      const cols = block.data.cabecalhos?.length ?? 0;
      const rows = block.data.linhas?.length ?? 0;
      const celulas = rows * Math.max(cols, 1);
      const mapaCalorAtivo = Boolean(block.data.mapaCalor?.ativo);
      const ocultarValores = Boolean(mapaCalorAtivo && block.data.mapaCalor?.ocultarValores);
      const texto = ocultarValores
        ? (block.data.cabecalhos ?? []).join(' ')
        : [...(block.data.cabecalhos ?? []), ...(block.data.linhas ?? []).flat()].join(' ');
      const tokens = tokenizarTexto(texto);
      const { h, bits: bitsTexto } = informacaoDeTokens(tokens, ocultarValores ? 0.75 : 0.9);
      const custoGrade = ocultarValores ? celulas * 1.4 : celulas * 4.2 + (celulas > 16 ? (celulas - 16) * 4.5 : 0);
      // Mapa de calor com valores visíveis melhora a escaneabilidade (~24% de alívio tabular)
      // sem dupla contagem na dimensão visual (imagem.ts retorna 0 nesse caso).
      const fatorHeatmapVisivel = mapaCalorAtivo && !ocultarValores ? 0.76 : 1;
      const bitsTotal = (bitsTexto + custoGrade) * fatorHeatmapVisivel;
      return {
        shannonPorToken: h,
        tokens: tokens.length,
        bits: bitsTotal,
        detalhe: ocultarValores
          ? `mapa de calor ${rows}×${cols}`
          : mapaCalorAtivo
            ? `tabela com mapa de calor ${rows}×${cols} (${celulas} células)`
            : `tabela ${rows}×${cols} (${celulas} células)`,
      };
    }

    case 'timeline': {
      const eventos = block.data.eventos ?? [];
      const texto = eventos.map((e) => [e.quando, e.titulo, e.texto].filter(Boolean).join(' ')).join(' ');
      const tokens = tokenizarTexto(texto);
      const { h, bits } = informacaoDeTokens(tokens, 0.9);
      // Timeline destaca um evento por vez no painel de detalhe; peso moderado
      const custoMarcos = eventos.length * 6;
      return {
        shannonPorToken: h,
        tokens: tokens.length,
        bits: bits * 0.75 + custoMarcos,
        detalhe: `linha do tempo (${eventos.length} eventos)`,
      };
    }

    case 'atividade': {
      const texto = [block.data.titulo, block.data.pergunta, ...(block.data.opcoes ?? [])].filter(Boolean).join(' ');
      const tokens = tokenizarTexto(texto);
      const { h, bits } = informacaoDeTokens(tokens, 1.0);
      return {
        shannonPorToken: h,
        tokens: tokens.length,
        bits: bits + (block.data.opcoes?.length ?? 0) * 5,
        detalhe: `atividade (${tokens.length} palavras)`,
      };
    }

    case 'dinamico': {
      const texto = [block.data.titulo, block.data.subtitulo].filter(Boolean).join(' ');
      const tokens = tokenizarTexto(texto);
      const { h, bits } = informacaoDeTokens(tokens, 0.55);
      return { shannonPorToken: h, tokens: tokens.length, bits, detalhe: `fundo dinâmico (${tokens.length} palavras)` };
    }

    case 'vazado': {
      const tokens = tokenizarTexto(block.data.texto ?? '');
      const { h, bits } = informacaoDeTokens(tokens, 0.5);
      return { shannonPorToken: h, tokens: tokens.length, bits, detalhe: `texto vazado (${tokens.length} palavras)` };
    }

    case 'figura': {
      const tokens = tokenizarTexto(block.data.legenda ?? '');
      const { h, bits } = informacaoDeTokens(tokens, 0.7);
      return {
        shannonPorToken: h,
        tokens: tokens.length,
        bits,
        detalhe: tokens.length ? `legenda (${tokens.length} palavras)` : '',
      };
    }

    default:
      return { shannonPorToken: 0, tokens: 0, bits: 0, detalhe: '' };
  }
}
