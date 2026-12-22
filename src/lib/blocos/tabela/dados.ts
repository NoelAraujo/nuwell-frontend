import type { OperacaoResumoTabela } from './modelo.ts';

/** O laço repete porque os invólucros se aninham (ex.: `$\textbf{1.234}$`); 6 cobre os casos reais. */
const MAX_NIVEIS_FORMATACAO = 6;

function desembrulharFormatacaoNumerica(bruto: string): string {
  let texto = bruto.trim();
  for (let i = 0; i < MAX_NIVEIS_FORMATACAO; i++) {
    const anterior = texto;
    if (texto.length >= 2 && texto.startsWith('$') && texto.endsWith('$')) {
      texto = texto.slice(1, -1).trim();
    } else if (texto.startsWith('\\(') && texto.endsWith('\\)')) {
      texto = texto.slice(2, -2).trim();
    }
    const md = texto.match(/^(\*\*|__|~~|\*|_|`)(.+)\1$/);
    if (md) texto = md[2]!.trim();
    const cor = texto.match(/^\\(?:textcolor|colorbox)(?:\[[^\]]*\])?\{[^{}]*\}\{(.+)\}$/);
    if (cor) texto = cor[1]!.trim();
    const macro = texto.match(
      /^\\(?:textbf|textit|textrm|textsf|texttt|text|emph|underline|mathbf|mathit|mathrm|mathsf|mathtt|boldsymbol|bm|num)\{(.+)\}$/,
    );
    if (macro) texto = macro[1]!.trim();
    if (texto.startsWith('{') && texto.endsWith('}')) {
      texto = texto.slice(1, -1).trim();
    }
    if (texto === anterior) break;
  }
  return texto
    .replace(/\\%/g, '%')
    .replace(/\\[,;:! ]|~/g, '')
    .replace(/[\u2212\u2013]/g, '-')
    .trim();
}

/**
 * Converte texto tabular em número aceitando formato PT-BR (`1.234,56`, `1.234.567`),
 * formato EN (`1,234.56`, `1,234,567`), percentuais (`45,2%`), sinais, espaços
 * e formatação inline de LaTeX/Markdown (`\textbf{120}`, `**120**`, `$45\%$`).
 */
export function numerico(valor: unknown): number {
  let texto = desembrulharFormatacaoNumerica(String(valor ?? ''));
  if (!texto) return NaN;
  if (texto.endsWith('%')) texto = texto.slice(0, -1).trim();
  const limpo = texto.replace(/\s/g, '');
  if (!limpo) return NaN;

  let resultado: number;
  const temVirgula = limpo.includes(',');
  const temPonto = limpo.includes('.');
  if (temVirgula && temPonto) {
    const posVirgula = limpo.lastIndexOf(',');
    const posPonto = limpo.lastIndexOf('.');
    resultado =
      posVirgula > posPonto ? Number(limpo.replace(/\./g, '').replace(',', '.')) : Number(limpo.replace(/,/g, ''));
  } else if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(limpo)) {
    resultado = Number(limpo.replace(/\./g, ''));
  } else if (/^[+-]?\d{1,3}(,\d{3})+$/.test(limpo)) {
    resultado = Number(limpo.replace(/,/g, ''));
  } else if (temVirgula) {
    resultado = Number(limpo.replace(',', '.'));
  } else {
    resultado = Number(limpo);
  }
  return Number.isFinite(resultado) ? resultado : NaN;
}

export function clonarLinhas(linhas: string[][]): string[][] {
  return linhas.map((linha) => [...(linha ?? [])]);
}

export function normalizarTexto(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function compararCelulas(a: string | undefined, b: string | undefined, direcao: 1 | -1): number {
  const va = numerico(a);
  const vb = numerico(b);
  if (Number.isFinite(va) && Number.isFinite(vb)) return (va - vb) * direcao;
  return String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true }) * direcao;
}

export function proximoEstadoOrdenacao(
  atual: { coluna: number; direcao: 1 | -1 } | null,
  coluna: number,
): { coluna: number; direcao: 1 | -1 } | null {
  if (!atual || atual.coluna !== coluna) return { coluna, direcao: 1 };
  if (atual.direcao === 1) return { coluna, direcao: -1 };
  return null;
}

/** Detecta índices de colunas que possuem maioria (>= 50%) de valores numéricos válidos. */
export function detectarColunasNumericas(cabecalhos: string[], linhas: string[][]): number[] {
  let largura = cabecalhos.length;
  for (const l of linhas) if (l.length > largura) largura = l.length;

  const numericas: number[] = [];
  for (let col = 0; col < largura; col++) {
    let validos = 0;
    let naoVazios = 0;
    for (const linha of linhas) {
      const cel = String(linha[col] ?? '').trim();
      if (!cel) continue;
      naoVazios++;
      if (Number.isFinite(numerico(cel))) validos++;
    }
    if (naoVazios > 0 && validos / naoVazios >= 0.5) {
      numericas.push(col);
    }
  }
  return numericas;
}

/** Detecta colunas não numéricas com valores repetidos (até 50 opções distintas). */
export function detectarColunasCategoricas(
  cabecalhos: string[],
  linhas: string[][],
  colunasNumericas: number[],
): Record<number, string[]> {
  const numSet = new Set(colunasNumericas);
  const resultado: Record<number, string[]> = {};
  for (let col = 0; col < cabecalhos.length; col++) {
    if (numSet.has(col)) continue;
    const distintos = new Set<string>();
    let naoVazios = 0;
    let estourou = false;
    for (const linha of linhas) {
      const v = String(linha[col] ?? '').trim();
      if (!v) continue;
      naoVazios++;
      distintos.add(v);
      if (distintos.size > 50) {
        estourou = true;
        break;
      }
    }
    if (!estourou && distintos.size >= 2 && distintos.size < naoVazios) {
      resultado[col] = [...distintos].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }),
      );
    }
  }
  return resultado;
}

/** Corresponde filtro numérico: intervalo (`20-40`), comparação (`>=30`, `<10`) ou valor exato. */
export function matchesNumericFilter(valor: string | undefined, filtroBruto: string): boolean {
  const filtro = String(filtroBruto || '')
    .replace(',', '.')
    .trim();
  if (!filtro) return true;
  const num = numerico(valor);
  if (!Number.isFinite(num)) return false;

  const faixa = filtro.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/);
  if (faixa) {
    const a = Number(faixa[1]);
    const b = Number(faixa[2]);
    return num >= Math.min(a, b) && num <= Math.max(a, b);
  }
  const comp = filtro.match(/^(<=|>=|=|<|>)\s*(-?\d+(?:\.\d+)?)$/);
  if (comp) {
    const op = comp[1];
    const alvo = Number(comp[2]);
    if (op === '<') return num < alvo;
    if (op === '<=') return num <= alvo;
    if (op === '>') return num > alvo;
    if (op === '>=') return num >= alvo;
    return num === alvo;
  }
  const exato = Number(filtro);
  return Number.isFinite(exato) ? num === exato : false;
}

/** Corresponde busca textual normalizada (case-insensitive e sem acentos). */
export function matchesTextFilter(valor: string | undefined, filtroBruto: string): boolean {
  const filtro = normalizarTexto(String(filtroBruto || '').trim());
  if (!filtro) return true;
  return normalizarTexto(String(valor ?? '')).includes(filtro);
}

export interface LinhaFiltrada {
  linha: string[];
  indice: number;
}

/** Filtra e ordena linhas do corpo de forma não destrutiva, preservando `indice` original. */
export function filtrarEOrdenarCorpo(params: {
  linhas: string[][];
  buscaGlobal?: string;
  filtrosColuna?: Record<number, string>;
  colunasNumericas?: number[];
  ordenacao?: { coluna: number; direcao: 1 | -1 } | null;
}): LinhaFiltrada[] {
  const numSet = new Set(params.colunasNumericas ?? []);
  const buscaNorm = normalizarTexto((params.buscaGlobal ?? '').trim());
  const filtrosAtivos = Object.entries(params.filtrosColuna ?? {})
    .filter(([, expr]) => Boolean(expr?.trim()))
    .map(([colStr, expr]) => ({ col: Number(colStr), expr }));

  const filtradas: LinhaFiltrada[] = [];
  for (let i = 0; i < params.linhas.length; i++) {
    const linha = params.linhas[i]!;
    if (buscaNorm && !linha.some((cel) => normalizarTexto(String(cel ?? '')).includes(buscaNorm))) continue;

    let passouColunas = true;
    for (const { col, expr } of filtrosAtivos) {
      const cel = linha[col];
      const ok = numSet.has(col) ? matchesNumericFilter(cel, expr) : matchesTextFilter(cel, expr);
      if (!ok) {
        passouColunas = false;
        break;
      }
    }
    if (passouColunas) filtradas.push({ linha, indice: i });
  }

  if (params.ordenacao) {
    const { coluna, direcao } = params.ordenacao;
    filtradas.sort((a, b) => compararCelulas(a.linha[coluna], b.linha[coluna], direcao));
  }

  return filtradas;
}

export function ordenarCorpo(linhas: string[][], coluna: number, direcao: 1 | -1): string[][] {
  const copia = clonarLinhas(linhas);
  copia.sort((a, b) => compararCelulas(a[coluna], b[coluna], direcao));
  return copia;
}

/** Calcula linha de resumo (`soma`, `media`, `min`, `max`) por coluna numérica. */
export function calcularLinhaResumo(
  cabecalhos: string[],
  linhas: string[][],
  operacao: OperacaoResumoTabela,
  colunasNumericas?: number[],
  locale = 'pt-BR',
): string[] {
  const numericas = new Set(colunasNumericas ?? detectarColunasNumericas(cabecalhos, linhas));
  return cabecalhos.map((_, col) => {
    if (col === 0 && !numericas.has(0)) {
      return { soma: 'Soma', media: 'Média', min: 'Mín', max: 'Máx' }[operacao];
    }
    if (!numericas.has(col)) return '';
    let soma = 0;
    let min = Infinity;
    let max = -Infinity;
    let count = 0;
    for (const l of linhas) {
      const n = numerico(l[col]);
      if (!Number.isFinite(n)) continue;
      soma += n;
      if (n < min) min = n;
      if (n > max) max = n;
      count++;
    }
    if (!count) return '—';
    const res = operacao === 'soma' ? soma : operacao === 'media' ? soma / count : operacao === 'min' ? min : max;
    return Number(res.toPrecision(5)).toLocaleString(locale);
  });
}

/** Transpõe cabeçalhos e linhas mantendo matriz retangular. */
export function transporTabela(
  cabecalhos: string[],
  linhas: string[][],
): {
  cabecalhos: string[];
  linhas: string[][];
} {
  const matriz = [cabecalhos, ...linhas];
  const rows = matriz.length;
  let cols = 0;
  for (const r of matriz) if (r.length > cols) cols = r.length;
  if (!rows || !cols) return { cabecalhos: [], linhas: [] };
  const transposta = Array.from({ length: cols }, (_, c) =>
    Array.from({ length: rows }, (__, r) => matriz[r]?.[c] ?? ''),
  );
  return {
    cabecalhos: transposta[0] ?? [],
    linhas: transposta.slice(1),
  };
}

/** Faz parse de texto colado em TSV (Excel/Sheets) ou CSV com suporte a aspas. */
export function parseTextoTabular(texto: string, delimitador?: string): string[][] {
  const limpo = texto.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trimEnd();
  if (!limpo) return [];
  const primeiraLinha = limpo.split('\n')[0] ?? '';
  const separador = delimitador ?? (primeiraLinha.includes('\t') ? '\t' : ',');

  const linhas: string[][] = [];
  let linhaAtual: string[] = [];
  let campo = '';
  let emAspas = false;

  for (let i = 0; i < limpo.length; i++) {
    const ch = limpo[i]!;
    if (emAspas) {
      if (ch === '"' && limpo[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (ch === '"') {
        emAspas = false;
      } else {
        campo += ch;
      }
    } else if (ch === '"') {
      emAspas = true;
    } else if (ch === separador) {
      linhaAtual.push(campo);
      campo = '';
    } else if (ch === '\n') {
      linhaAtual.push(campo);
      linhas.push(linhaAtual);
      linhaAtual = [];
      campo = '';
    } else {
      campo += ch;
    }
  }
  linhaAtual.push(campo);
  linhas.push(linhaAtual);
  return linhas;
}

/** Importa texto TSV/CSV para `{ cabecalhos, linhas }` retangular. */
export function importarMatrizTabular(texto: string): { cabecalhos: string[]; linhas: string[][] } | null {
  const matriz = parseTextoTabular(texto);
  if (!matriz.length || !matriz[0]?.length) return null;
  let largura = 0;
  for (const l of matriz) if (l.length > largura) largura = l.length;
  const cabecalhos = Array.from({ length: largura }, (_, c) => matriz[0]?.[c] ?? `Coluna ${c + 1}`);
  const linhasRaw = matriz.length > 1 ? matriz.slice(1) : [Array.from({ length: largura }, () => '')];
  const linhas = linhasRaw.map((l) => Array.from({ length: largura }, (_, c) => l[c] ?? ''));
  return { cabecalhos, linhas };
}

function serializar(linhas: string[][], separadorCampo: string, separadorLinha: string): string {
  return linhas
    .map((linha) => linha.map((valor) => `"${String(valor).replaceAll('"', '""')}"`).join(separadorCampo))
    .join(separadorLinha);
}

export function dadosParaTsv(linhas: string[][]): string {
  return serializar(linhas, '\t', '\n');
}

export function dadosParaCsv(linhas: string[][]): string {
  return serializar(linhas, ',', '\r\n');
}
