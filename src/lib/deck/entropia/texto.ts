import type { Block } from '../../types.ts';
import { fatorDificuldadeLexical, normalizarPalavraLexical, pesoLexicalPalavra } from './lexicoFrequencia.ts';
import { entropiaShannon, latexVisivelEquacao } from './modelo.ts';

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

/**
 * Índice de legibilidade LIX (Björnsson, 1968): combina comprimento médio das frases
 * com a porcentagem de palavras longas (> 6 letras). Faixas: <40 fácil, 40–55 médio, >60 difícil/denso.
 */
export function calcularLixTexto(texto: string): number {
  const semMath = texto.replace(/\$[^$]+\$/g, ' ');
  const limpo = limparFormatacaoInline(semMath);
  const palavras = limpo
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^\d+$/.test(w));
  if (palavras.length === 0) return 0;
  const frases = limpo
    .split(/[.!?;:\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).filter(Boolean).length >= 2);
  const nFrases = Math.max(1, frases.length);
  const longas = palavras.filter((w) => w.length > 6).length;
  return Number((palavras.length / nFrases + (100 * longas) / palavras.length).toFixed(1));
}

const PALAVRAS_CHAVE_CODIGO = new Set([
  'for',
  'while',
  'if',
  'else',
  'elif',
  'def',
  'return',
  'import',
  'from',
  'class',
  'const',
  'let',
  'var',
  'function',
  'print',
  'true',
  'false',
  'none',
  'null',
  'undefined',
  'items',
  'keys',
  'values',
  'len',
  'range',
  'self',
  'this',
  'int',
  'float',
  'str',
  'string',
  'number',
  'boolean',
  'void',
  'public',
  'private',
  'async',
  'await',
  'try',
  'catch',
  'except',
  'finally',
  'break',
  'continue',
  'and',
  'or',
  'not',
  'in',
  'is',
  'as',
  'with',
  'pass',
  'lambda',
  'yield',
  'new',
  'export',
  'default',
  'switch',
  'case',
  'console',
  'log',
]);

const REGEX_CONTROLE_CODIGO =
  /\b(?:if|else|elif|for|while|def|function|class|return|import|from|try|except|catch|switch|case|match|await|yield|throw|raise)\b/;

/**
 * Classifica cada linha não vazia de um bloco de código para estimar as **linhas efetivas**
 * (compressibilidade estrutural / *chunking* de Miller & Sweller):
 * - Delimitador isolado (`}`, `]`, `)`): peso 0.20;
 * - Comentário isolado (`#`, `//`, `*`, `--`): peso 0.65;
 * - Entradas homogêneas de dados literais (ex.: `"Mercúrio": 0.387,`, `"Vênus": 0.723,`):
 *   1ª ocorrência do esqueleto sintático = 1.00; repetições idênticas = 0.35;
 * - Linhas de lógica/controle/expressão: peso integral 1.00.
 */
export function analisarLinhasCodigo(codigo: string): {
  linhasBrutas: number;
  linhasEfetivas: number;
  linhasDadosRepetidas: number;
} {
  const linhas = codigo
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const esqueletosDados = new Map<string, number>();
  let efetivas = 0;
  let dadosRepetidas = 0;

  for (const linha of linhas) {
    if (/^[}\])]+[,;]?$/.test(linha)) {
      efetivas += 0.2;
      continue;
    }
    if (/^(?:#|\/\/|\/\*|\*|--)/.test(linha)) {
      efetivas += 0.65;
      continue;
    }
    // Entrada literal de dados (dicionário/JSON/array/tupla sem controle de fluxo nem atribuição `=`)
    const ehEntradaDados =
      !REGEX_CONTROLE_CODIGO.test(linha) &&
      !linha.includes('=') &&
      !/[a-zA-Z_]\w*\s*\(/.test(linha) &&
      /^(?:(?:"[^"]*"|'[^']*'|[a-zA-Z_]\w*)\s*:\s*)?(?:"[^"]*"|'[^']*'|-?\d+(?:\.\d+)?|true|false|null|None|\[[^\]]*\]|\([^)]*\))[,;]?$/.test(
        linha,
      );

    if (ehEntradaDados) {
      const esqueleto = linha
        .replace(/"[^"]*"|'[^']*'/g, 'S')
        .replace(/-?\d+(?:\.\d+)?/g, 'N')
        .replace(/\b(?:true|false|null|None)\b/g, 'B')
        .replace(/[a-zA-Z_]\w*/g, 'I')
        .replace(/\s+/g, '');
      const qtd = esqueletosDados.get(esqueleto) ?? 0;
      esqueletosDados.set(esqueleto, qtd + 1);
      if (qtd === 0) {
        efetivas += 1;
      } else if (qtd <= 7) {
        efetivas += 0.45;
        dadosRepetidas += 1;
      } else {
        // Acima de 8 entradas literais, o bloco volta a crescer como parede de dados em projeção
        efetivas += 0.75;
        dadosRepetidas += 1;
      }
      continue;
    }

    efetivas += 1;
  }

  return {
    linhasBrutas: linhas.length,
    linhasEfetivas: Number(efetivas.toFixed(2)),
    linhasDadosRepetidas: dadosRepetidas,
  };
}

/**
 * Calcula o modulador de familiaridade semântica e *priming* (0.78..1.08) para um bloco de código
 * a partir das palavras extraídas de identificadores (`snake_case`/`camelCase`) e literais de texto:
 * - Termos já introduzidos na aula (`termosFamiliares`: slides anteriores + título/contexto do slide) → 0.62;
 * - Vocabulário comum PT/EN (`pesoLexicalPalavra <= 0.85`) → 0.80;
 * - Identificador padrão curto/médio → 1.00;
 * - Identificador técnico longo ou alfanumérico críptico (ex.: `rk4`, `jacobian`) → 1.12.
 */
export function fatorFamiliaridadeCodigo(
  codigo: string,
  termosFamiliares?: ReadonlySet<string>,
): { fator: number; taxaFamiliares: number; totalPalavras: number } {
  const semComentarios = codigo.replace(/(?:#|\/\/).*$/gm, ' ');
  const brutos = semComentarios.replace(/([a-zà-öø-ÿ])([A-ZÀ-ÖØ-Þ])/g, '$1 $2').match(/[\p{L}]+[\p{L}\d]*/gu);
  if (!brutos || brutos.length === 0) return { fator: 1, taxaFamiliares: 0, totalPalavras: 0 };

  let soma = 0;
  let total = 0;
  let familiares = 0;

  for (const raw of brutos) {
    const temDigito = /\d/.test(raw);
    const norm = normalizarPalavraLexical(raw);
    if (norm.length < 3 || PALAVRAS_CHAVE_CODIGO.has(norm)) continue;

    total += 1;
    if (termosFamiliares?.has(norm)) {
      soma += 0.62;
      familiares += 1;
    } else if (!temDigito && pesoLexicalPalavra(norm) <= 0.85) {
      soma += 0.8;
      familiares += 1;
    } else if (temDigito || norm.length >= 9) {
      soma += 1.12;
    } else {
      soma += 1.0;
    }
  }

  if (total < 3) return { fator: 1, taxaFamiliares: 0, totalPalavras: total };
  const media = soma / total;
  return {
    fator: Number(Math.max(0.86, Math.min(1.08, media)).toFixed(3)),
    taxaFamiliares: Number((familiares / total).toFixed(2)),
    totalPalavras: total,
  };
}

/** Estima a carga textual/simbólica de um bloco individual em nuwell-bits. */
export function calcularEntropiaTextoBloco(
  block: Block,
  termosFamiliares?: ReadonlySet<string>,
): ResultadoEntropiaTextoBloco {
  switch (block.type) {
    case 'titulo': {
      const texto = [block.data.titulo, block.data.subtitulo, block.data.descricao].filter(Boolean).join(' ');
      const tokens = tokenizarTexto(texto);
      // Títulos são âncoras visuais (Alley Assertion-Evidence): teto suave para não punir títulos-tese
      const { h, bits: bitsBruto } = informacaoDeTokens(tokens, 0.55);
      const bits = tokens.length <= 14 ? Math.min(10, bitsBruto) : bitsBruto;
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
      // Penalidade de complexidade sintática + jargão (LIX > 60 em textos com >= 12 palavras)
      const lix = tokens.length >= 12 ? calcularLixTexto(bruto) : 0;
      const penalidadeLix = lix > 60 ? Math.min(34, (lix - 60) * 0.85) : 0;
      const total = bits + mathInline * 0.8 + excesso + penalidadeLix;
      const sufixoLix = lix > 65 ? ` · LIX ${Math.round(lix)}` : '';
      return {
        shannonPorToken: h,
        tokens: tokens.length,
        bits: total,
        detalhe: `${tokens.length} palavras${sufixoLix}`,
      };
    }

    case 'lista': {
      const itens = block.data.itens ?? [];
      const texto = [block.data.titulo, ...itens].filter(Boolean).join(' ');
      const tokens = tokenizarTexto(texto);
      const { h, bits } = informacaoDeTokens(tokens, 1.25);
      const custoItens = itens.length * 4.5 + (itens.length > 5 ? (itens.length - 5) * 10 : 0);
      // Penalidade por bullets longos (média > 18 ou bullet-parágrafo isolado > 25 palavras)
      const contagens = itens.map((item) => tokenizarTexto(item).length);
      const palavrasNosItens = contagens.reduce((acc, n) => acc + n, 0);
      const mediaPalavrasItem = itens.length > 0 ? palavrasNosItens / itens.length : 0;
      const maxPalavrasItem = contagens.reduce((m, n) => Math.max(m, n), 0);
      const penalidadeMedia = mediaPalavrasItem > 18 ? (mediaPalavrasItem - 18) * itens.length * 1.1 : 0;
      const penalidadeMax = maxPalavrasItem > 25 ? (maxPalavrasItem - 25) * 1.45 : 0;
      const penalidadeBulletsLongos = Math.max(penalidadeMedia, penalidadeMax);
      const detalheMedia =
        maxPalavrasItem > 25
          ? ` · máx ${maxPalavrasItem} pal/item`
          : mediaPalavrasItem > 18
            ? ` · ~${Math.round(mediaPalavrasItem)} pal/item`
            : '';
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
      const visivel = latexVisivelEquacao(block);
      const linhas = visivel.linhasVisiveis;
      const complexidade = contarComandosLatex(visivel.latex);
      const legendaTokens = tokenizarTexto(block.data.legenda ?? '');
      const { h, bits: bitsLegenda } = informacaoDeTokens(legendaTokens, 0.9);
      const bitsEq = complexidade * 0.9 + Math.max(0, linhas - 1) * 12;
      const rotuloLinhas = visivel.truncada
        ? `${linhas}/${visivel.totalLinhas} linhas`
        : `${linhas} linha${linhas > 1 ? 's' : ''}`;
      return {
        shannonPorToken: h,
        tokens: complexidade + legendaTokens.length,
        bits: bitsEq + bitsLegenda,
        detalhe: `equação (${rotuloLinhas}, ${complexidade} símbolos)`,
      };
    }

    case 'codigo': {
      const codigo = block.data.codigo ?? '';
      const linhas = codigo.split('\n').filter((l) => l.trim().length > 0);
      // Código compactado (`compacto: true`) fica oculto sob demanda (ex.: solução de exercício);
      // apenas o cabeçalho do cartão entra na carga de leitura instantânea.
      if (block.data.compacto) {
        const tokensTitulo = tokenizarTexto(block.data.titulo ?? '');
        const { h: hTitulo, bits: bitsTitulo } = informacaoDeTokens(tokensTitulo, 0.7);
        return {
          shannonPorToken: hTitulo,
          tokens: tokensTitulo.length,
          bits: bitsTitulo + 6,
          detalhe: `código compactado (${linhas.length} linhas ocultas)`,
        };
      }
      const tokens = codigo.split(/[^a-zA-Z0-9_]+/).filter(Boolean);
      const h = entropiaDosTokens(tokens);
      const analiseLinhas = analisarLinhasCodigo(codigo);
      const linhasEf = analiseLinhas.linhasEfetivas;
      const excessoLinhas = linhasEf > 14 ? (linhasEf - 14) * 11 : 0;
      const maxComprimentoLinha = linhas.reduce((m, l) => Math.max(m, l.length), 0);
      const linhasLongas = linhas.filter((l) => l.length > 65).length;
      const penalidadeLargura = maxComprimentoLinha > 65 ? (maxComprimentoLinha - 65) * 0.45 + linhasLongas * 2.5 : 0;
      const familiaridade = fatorFamiliaridadeCodigo(codigo, termosFamiliares);
      let bits = (linhasEf * 7.5 + Math.min(40, h * 5) + excessoLinhas + penalidadeLargura) * familiaridade.fator;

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
      if (analiseLinhas.linhasDadosRepetidas > 0) extras.push(`${linhasEf.toFixed(1)} efetivas`);
      if (maxComprimentoLinha > 65) extras.push(`máx ${maxComprimentoLinha} col`);
      if (qtdDestaques > 0) extras.push(`${qtdDestaques} destaque${qtdDestaques > 1 ? 's' : ''}`);
      if (familiaridade.fator <= 0.9) extras.push('termos familiares');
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
      const destaquesTab = block.data.destaques;
      const fatorSinalizacaoTab =
        rows >= 3 &&
        Array.isArray(destaquesTab) &&
        destaquesTab.length >= 1 &&
        destaquesTab.length <= Math.ceil(rows * 0.4)
          ? 0.85
          : 1;
      const bitsTotal = (bitsTexto + custoGrade) * fatorHeatmapVisivel * fatorSinalizacaoTab;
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
