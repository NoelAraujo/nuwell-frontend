/**
 * Utilitários textuais do parser Markdown estendido: normalização de quebras e
 * chaves, conversão inline para LaTeX, leitura de valores, tabelas e listas aninhadas.
 */
import { parseMathText } from '../math/mathText.ts';
import type { ListItem } from '../importacao/beamer-estrutura.ts';

export const SEPARADOR_TABELA = /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*)?$/;
export const IMAGEM_MARKDOWN = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"((?:\\.|[^"])*)")?\)\s*$/;
export const ABERTURA_CERCA = /^(`{3,}|~{3,})\s*([a-zA-Z0-9_-]*)\s*$/;

export const normalizarQuebras = (texto: string) => String(texto || '').replace(/\r\n?/g, '\n');

export const normalizarChave = (chave: string) =>
  chave
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_\s-]+/g, '');

/**
 * Converte marcação inline Markdown (`**negrito**`, `*itálico*`) para LaTeX do deck
 * (`\textbf{...}`, `\emph{...}`), preservando `$...$` intacto.
 */
export function converterInlineEstendido(texto: string): string {
  if (!texto) return '';
  return parseMathText(texto)
    .map((parte) => {
      if (parte.latex !== undefined) return parte.text;
      return parte.text
        .replace(/\*\*([^*\n{}]+)\*\*/g, '\\textbf{$1}')
        .replace(/(?<!\*)\*([^*\n{}]+)\*(?!\*)/g, '\\emph{$1}');
    })
    .join('');
}

export function ehFechamentoCerca(linhaTrimmed: string, cerca: string): boolean {
  const ch = cerca[0]!;
  return (
    linhaTrimmed.startsWith(ch.repeat(cerca.length)) && linhaTrimmed.replace(new RegExp(`\\${ch}`, 'g'), '') === ''
  );
}

export function lerBool(valor: string | undefined): boolean | undefined {
  if (valor === undefined) return undefined;
  const v = valor.trim().toLowerCase();
  if (v === 'true' || v === 'sim' || v === 'yes' || v === '1') return true;
  if (v === 'false' || v === 'nao' || v === 'não' || v === 'no' || v === '0') return false;
  return undefined;
}

export function lerNum(valor: string | undefined): number | undefined {
  if (valor === undefined) return undefined;
  const n = Number(valor.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

export function lerListaNumeros(valor: string | undefined): number[] | undefined {
  if (!valor) return undefined;
  const itens = valor
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number);
  return itens.length && itens.every(Number.isFinite) ? itens : undefined;
}

function desescaparCelulaTabela(celula: string): string {
  return converterInlineEstendido(
    celula
      .trim()
      .replace(/\\\|/g, '|')
      .replace(/<br\s*\/?>/gi, '\n'),
  );
}

export function dividirLinhaTabela(linha: string): string[] {
  const limpa = linha
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '');
  const celulas: string[] = [];
  let atual = '';
  for (let i = 0; i < limpa.length; i += 1) {
    if (limpa[i] === '\\' && limpa[i + 1] === '|') {
      atual += '\\|';
      i += 1;
    } else if (limpa[i] === '|') {
      celulas.push(desescaparCelulaTabela(atual));
      atual = '';
    } else {
      atual += limpa[i]!;
    }
  }
  celulas.push(desescaparCelulaTabela(atual));
  return celulas;
}

export function ehLinhaTabela(linha: string): boolean {
  const t = linha.trim();
  return t.includes('|') && !t.startsWith('```') && !t.startsWith('$$') && !t.startsWith(':::');
}

/** Parseia lista Markdown (com aninhamento por indentação de 2+ espaços) em `ListItem[]`. */
export function parsearListaAninhada(linhas: readonly string[]): {
  ordenada: boolean;
  itens: string[];
  estrutura: ListItem[];
} {
  const itensPlano: string[] = [];
  let ordenadaRaiz = false;
  let definiuRaiz = false;

  interface Nivel {
    indent: number;
    lista: ListItem[];
    pai?: ListItem;
  }
  const raiz: ListItem[] = [];
  const pilha: Nivel[] = [{ indent: -1, lista: raiz }];

  for (const linha of linhas) {
    const m = /^(\s*)(?:([-*])|(\d+)\.)\s+(.*)$/.exec(linha);
    if (!m) continue;
    const indent = m[1]!.length;
    const ordenada = Boolean(m[3]);
    const texto = converterInlineEstendido(m[4]!.trim());
    if (!definiuRaiz && indent === 0) {
      ordenadaRaiz = ordenada;
      definiuRaiz = true;
    }
    const item: ListItem = { texto };
    while (pilha.length > 1 && indent <= pilha[pilha.length - 1]!.indent) {
      pilha.pop();
    }
    const topo = pilha[pilha.length - 1]!;
    if (topo.indent < indent && topo.lista.length > 0 && indent > 0) {
      const pai = topo.lista[topo.lista.length - 1]!;
      pai.filhos = pai.filhos ?? [];
      if (pai.filhos.length === 0) pai.ordenadaFilhos = ordenada;
      pai.filhos.push(item);
      pilha.push({ indent, lista: pai.filhos, pai });
    } else {
      topo.lista.push(item);
      if (pilha.length === 1) itensPlano.push(texto);
    }
  }

  return { ordenada: ordenadaRaiz, itens: itensPlano, estrutura: raiz };
}
