import { marked, type Tokens } from 'marked';
import { segmentar, type Segmento } from './segmentos';

export function tabelas(texto: string) {
  const resultado: { inicio: number; fim: number; tabela: Tokens.Table }[] = [];
  if (!texto.includes('|') || !texto.includes('-')) return resultado;
  let pos = 0;
  for (const token of marked.lexer(texto, { gfm: true, breaks: true })) {
    const inicio = texto.indexOf(token.raw, pos);
    if (inicio < 0) continue;
    pos = inicio + token.raw.length;
    if (token.type === 'table')
      resultado.push({ inicio, fim: inicio + token.raw.trimEnd().length, tabela: token as Tokens.Table });
  }
  return resultado;
}

export type TrechoMaterial = Segmento & { tabela?: Tokens.Table };

export function segmentarMaterial(texto: string, markdown: boolean): TrechoMaterial[] {
  const blocos = markdown ? tabelas(texto) : [];
  if (!blocos.length) return segmentar(texto, markdown);
  let pos = 0;
  const partes: TrechoMaterial[] = [];
  function prosa(ate: number) {
    for (const s of segmentar(texto.slice(pos, ate), true)) {
      partes.push({ ...s, inicio: s.inicio + pos, fim: s.fim + pos });
    }
  }
  for (const bloco of blocos) {
    prosa(bloco.inicio);
    partes.push({ ...bloco, fonte: texto.slice(bloco.inicio, bloco.fim), classes: [] });
    pos = bloco.fim;
  }
  prosa(texto.length);
  return partes;
}

// Preserva espaços, alinhamento e o conteúdo Markdown das demais células.
export function mudarCelula(fonte: string, linha: number, coluna: number, valor: string) {
  const linhas = fonte.split('\n');
  const indice = linha === 0 ? 0 : linha + 1;
  const atual = linhas[indice]!;
  const campos = atual.split(/(?<!\\)\|/);
  const inicial = atual.trimStart().startsWith('|') ? 1 : 0;
  const pos = coluna + inicial;
  const final = atual.trimEnd().endsWith('|') && !atual.trimEnd().endsWith('\\|');
  if (final) campos.pop();
  while (campos.length <= pos) campos.push(' ');
  campos[pos] = ' ' + valor.replace(/(?<!\\)\|/g, '\\|') + ' ';
  linhas[indice] = campos.join('|') + (final ? '|' : '');
  return linhas.join('\n');
}
