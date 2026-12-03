// Tradução dos `outputs` de células Jupyter (`.ipynb`) em blocos Nuwell.
//
// Preserva a ordem em que a célula produziu cada saída:
// - `stream` e `error` → bloco `codigo` (`linguagem: 'text'`), sem escapes ANSI nem `\r`;
// - `image/png|jpeg|svg+xml` → asset extraído + bloco `figura`;
// - `text/html` com `<table>` (DataFrames pandas/Julia) → bloco `tabela` nativo;
// - `text/plain` (ou texto extraído do HTML sem tabela) → bloco `codigo` (`linguagem: 'text'`).

import type { Block } from '../types.ts';
import {
  base64ParaBytes,
  criarBlocoFigura,
  decodificarEntidades,
  extensaoDoMimeImagem,
  normalizarMatrizTabela,
} from './comum.ts';

export interface NotebookOutput {
  output_type?: string;
  text?: string | string[];
  data?: Record<string, string | string[]>;
  ename?: string;
  evalue?: string;
  traceback?: string | string[];
}

export interface EstadoImagensNotebook {
  contador: number;
  assetsExtraidos: Record<string, Uint8Array>;
}

const MIMES_SAIDA_IMAGEM = ['image/png', 'image/jpeg', 'image/svg+xml'] as const;
const MAX_LINHAS_TABELA_SAIDA = 50;
const MAX_CHARS_TEXTO_SAIDA = 6000;

/** Escapes ANSI CSI (`\u001b[1m`, `\u001b[90m`, etc.) comuns em `show()` e tracebacks. */
const ANSI_CSI_PATTERN = new RegExp(`${String.fromCharCode(27)}\\[[0-?]*[ -/]*[@-~]`, 'g');

export function unirLinhasNotebook(valor: string | string[] | undefined): string {
  if (!valor) return '';
  return Array.isArray(valor) ? valor.join('') : String(valor);
}

/** Remove escapes ANSI e colapsa `\r` (barras de progresso), limitando tamanho. */
export function limparTextoSaida(texto: string): string {
  const limpo = texto
    .replace(ANSI_CSI_PATTERN, '')
    .replace(/[^\n]*\r/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!limpo) return '';
  if (limpo.length > MAX_CHARS_TEXTO_SAIDA) {
    return `${limpo.slice(0, MAX_CHARS_TEXTO_SAIDA).trimEnd()}\n… (saída truncada)`;
  }
  return limpo;
}

function htmlParaTextoPlano(html: string): string {
  return decodificarEntidades(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function extrairLinhasTabelaHtml(html: string): string[][] {
  const linhas: string[][] = [];
  for (const rowMatch of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const celulas: string[] = [];
    for (const cellMatch of rowMatch[1]!.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)) {
      celulas.push(htmlParaTextoPlano(cellMatch[1]!));
    }
    if (celulas.length) linhas.push(celulas);
  }
  return linhas;
}

/**
 * Converte `text/html` contendo `<table>` (ex.: DataFrame do pandas ou Julia)
 * em bloco `tabela` nativo (+ legenda curta opcional e nota de truncamento).
 */
function extrairTabelaHtmlOutput(html: string): Block[] | null {
  const tableMatch = /<table\b[^>]*>[\s\S]*?<\/table>/i.exec(html);
  if (!tableMatch) return null;

  const tableHtml = tableMatch[0];
  const theadMatch = /<thead\b[^>]*>([\s\S]*?)<\/thead>/i.exec(tableHtml);
  const tbodyMatch = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i.exec(tableHtml);
  const todasLinhas = extrairLinhasTabelaHtml(tableHtml);

  // `<thead>` pode ter mais de uma linha (o `show(df)` do Julia coloca tipos sob os nomes).
  const theadLinhas = theadMatch ? extrairLinhasTabelaHtml(theadMatch[1]!) : [];
  const tbodyLinhas = tbodyMatch ? extrairLinhasTabelaHtml(tbodyMatch[1]!) : [];

  let cabecalho: string[] | undefined;
  let corpo: string[][];
  if (theadLinhas.length > 0) {
    cabecalho = theadLinhas[0];
    corpo = tbodyMatch ? tbodyLinhas : todasLinhas.slice(theadLinhas.length);
  } else if (tbodyLinhas.length > 0) {
    cabecalho = tbodyLinhas[0];
    corpo = tbodyLinhas.slice(1);
  } else {
    cabecalho = todasLinhas[0];
    corpo = todasLinhas.slice(1);
  }
  if (!cabecalho || corpo.length === 0) return null;

  const totalLinhas = corpo.length;
  const exibidas = corpo.slice(0, MAX_LINHAS_TABELA_SAIDA);
  const normalizada = normalizarMatrizTabela([cabecalho, ...exibidas]);
  if (!normalizada) return null;

  if (normalizada.cabecalhos.every((celula) => !celula.trim())) {
    normalizada.cabecalhos = normalizada.cabecalhos.map((_, idx) => `Coluna ${idx + 1}`);
  }

  const blocos: Block[] = [];
  const legenda = htmlParaTextoPlano(html.slice(0, tableMatch.index));
  if (legenda && legenda.length <= 60) {
    blocos.push({ id: '', type: 'texto', data: { texto: `*${legenda}*` } });
  }
  blocos.push({ id: '', type: 'tabela', data: normalizada });
  if (totalLinhas > exibidas.length) {
    blocos.push({
      id: '',
      type: 'texto',
      data: { texto: `*Tabela truncada: ${totalLinhas} linhas no total.*` },
    });
  }
  return blocos;
}

function extrairImagemOutput(data: Record<string, string | string[]>, estado: EstadoImagensNotebook): Block | null {
  for (const mime of MIMES_SAIDA_IMAGEM) {
    const bruto = data[mime];
    if (!bruto) continue;
    const ext = extensaoDoMimeImagem(mime);
    if (!ext) continue;
    const raw = unirLinhasNotebook(bruto).trim();
    if (!raw) continue;
    let bytes: Uint8Array;
    try {
      if (mime === 'image/svg+xml') {
        const pareceBase64 = /^[A-Za-z0-9+/=\s]+$/.test(raw) && !raw.includes('<svg');
        bytes = pareceBase64 ? base64ParaBytes(raw) : new TextEncoder().encode(raw);
      } else {
        bytes = base64ParaBytes(raw);
      }
    } catch {
      continue;
    }
    if (!bytes.byteLength) continue;
    estado.contador += 1;
    const caminho = `ipynb-output-${estado.contador}.${ext}`;
    estado.assetsExtraidos[caminho] = bytes;
    return criarBlocoFigura({
      imagem: caminho,
      alt: `Saída gráfica ${estado.contador}`,
    });
  }
  return null;
}

function criarBlocoSaidaTexto(texto: string): Block | null {
  const limpo = limparTextoSaida(texto);
  if (!limpo) return null;
  return { id: '', type: 'codigo', data: { codigo: limpo, linguagem: 'text' } };
}

/** Percorre os outputs de uma célula de código na ordem original. */
export function processarOutputsCelula(
  outputs: NotebookOutput[] | undefined,
  estadoImagens: EstadoImagensNotebook,
): Block[] {
  const blocos: Block[] = [];
  for (const out of outputs ?? []) {
    if (!out || typeof out !== 'object') continue;
    const tipo = String(out.output_type ?? '').toLowerCase();

    if (tipo === 'stream') {
      const bloco = criarBlocoSaidaTexto(unirLinhasNotebook(out.text));
      if (bloco) blocos.push(bloco);
      continue;
    }

    if (tipo === 'error') {
      const cabecalho = [out.ename, out.evalue].filter(Boolean).join(': ');
      const traceback = Array.isArray(out.traceback) ? out.traceback.join('\n') : String(out.traceback ?? '');
      const bloco = criarBlocoSaidaTexto([cabecalho, traceback].filter(Boolean).join('\n'));
      if (bloco) blocos.push(bloco);
      continue;
    }

    if (!out.data || typeof out.data !== 'object') continue;

    const imagem = extrairImagemOutput(out.data, estadoImagens);
    if (imagem) {
      blocos.push(imagem);
      continue;
    }

    const html = unirLinhasNotebook(out.data['text/html']);
    if (html.trim()) {
      const tabela = extrairTabelaHtmlOutput(html);
      if (tabela) {
        blocos.push(...tabela);
        continue;
      }
      const plain = unirLinhasNotebook(out.data['text/plain']);
      const bloco = criarBlocoSaidaTexto(plain.trim() ? plain : htmlParaTextoPlano(html));
      if (bloco) blocos.push(bloco);
      continue;
    }

    const plain = unirLinhasNotebook(out.data['text/plain']);
    if (plain.trim()) {
      const bloco = criarBlocoSaidaTexto(plain);
      if (bloco) blocos.push(bloco);
    }
  }
  return blocos;
}
