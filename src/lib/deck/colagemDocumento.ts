import type { BlockType } from '../types.ts';
import { classificarColagem } from './classificarColagem.ts';

export type BlocoDeDocumento = { type: BlockType; data: Record<string, unknown> };

/** Divide Markdown misto em blocos mantendo estruturas contíguas intactas. */
export function separarDocumento(texto: string): BlocoDeDocumento[] {
  const linhas = texto.replace(/\r\n?/g, '\n').split('\n');
  const trechos: string[] = [];
  let paragrafo: string[] = [];
  let estrutura: string[] = [];
  let modo: 'codigo' | 'equacao' | 'lista' | 'tabela' | null = null;
  function flushP() {
    let resto = paragrafo.join(' ').trim();
    while (resto.length > 700) {
      const espaco = resto.lastIndexOf(' ', 700);
      const fim = espaco > 350 ? espaco : 700;
      trechos.push(resto.slice(0, fim));
      resto = resto.slice(fim).trimStart();
    }
    if (resto) trechos.push(resto);
    paragrafo = [];
  }
  const flushS = () => { if (estrutura.length) trechos.push(estrutura.join('\n')); estrutura = []; modo = null; };
  for (const linha of linhas) {
    if (modo === 'equacao') {
      estrutura.push(linha);
      if (linha.trimEnd().endsWith('$$')) flushS();
      continue;
    }
    if (modo === 'codigo') {
      estrutura.push(linha);
      if (/^\s*```/.test(linha) && estrutura.length > 1) flushS();
      continue;
    }
    if (/^\s*```/.test(linha)) { flushP(); flushS(); modo = 'codigo'; estrutura = [linha]; continue; }
    if (/^\s*\$\$/.test(linha) && !linha.trim().slice(2).endsWith('$$')) {
      flushP(); flushS(); modo = 'equacao'; estrutura = [linha]; continue;
    }
    const lista = /^\s*(?:[-*+] |\d+[.)] )/.test(linha);
    const tabela = !lista && (/^\s*\|.*\|\s*$/.test(linha) || (linha.includes('\t') && linha.trim()));
    if (modo === 'lista' && lista) { estrutura.push(linha); continue; }
    if (modo === 'tabela' && tabela) { estrutura.push(linha); continue; }
    if (modo) flushS();
    if (!linha.trim()) { flushP(); continue; }
    if (/^#{1,6}\s+/.test(linha) || /^\$\$.*\$\$$/.test(linha)) { flushP(); trechos.push(linha); continue; }
    if (lista || tabela) { flushP(); modo = lista ? 'lista' : 'tabela'; estrutura = [linha]; continue; }
    paragrafo.push(linha.trim());
  }
  flushP(); flushS();
  if (trechos.length <= 1) return [];
  return trechos.map((trecho) => {
    const heading = trecho.match(/^#{1,6}\s+(.+)$/);
    if (heading) return { type: 'titulo', data: { titulo: heading[1], subtitulo: '' } };
    return classificarColagem(trecho);
  });
}
