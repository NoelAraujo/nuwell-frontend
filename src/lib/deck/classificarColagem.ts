import type { ListItem } from '../importacao/beamer-estrutura.ts';
import { importarMatrizTabular, parseTextoTabular } from '../blocos/tabela/dados.ts';
import { resolveVideoEmbed } from '../blocos/video/embed.ts';
import { detectarPrefixoBloco, type PosicaoLivre } from './layoutLivre.ts';

function tabelaHtml(html: string) {
  if (!/<table\b/i.test(html) || typeof document === 'undefined') return null;
  // O fragmento fica inerte. Só levamos o texto das células para o deck.
  const fragmento = document.createElement('template');
  fragmento.innerHTML = html;
  const tabela = fragmento.content.querySelector('table');
  if (!tabela || !tabela.rows.length) return null;
  const matriz = Array.from(tabela.rows, (linha) => Array.from(linha.cells, (celula) => {
    for (const br of celula.querySelectorAll('br')) br.replaceWith('\n');
    return (celula.textContent ?? '').replaceAll('\u00a0', ' ').trim();
  }));
  const largura = matriz.reduce((max, linha) => Math.max(max, linha.length), 0);
  if (!largura || (largura === 1 && matriz.length === 1)) return null;
  for (const linha of matriz) while (linha.length < largura) linha.push('');
  const [cabecalhos, ...linhas] = matriz;
  if (!linhas.length) linhas.push(Array(largura).fill(''));
  return { cabecalhos: cabecalhos!, linhas };
}

export function classificarColagem(texto: string, html = ''): {
  type: import('../types.ts').BlockType; data: Record<string, unknown>;
} {
  const limpo = texto.trim();
  const prefixo = detectarPrefixoBloco(limpo);
  if (prefixo?.type === 'codigo') {
    const cerca = limpo.match(/^```([^\r\n`]*)\r?\n([\s\S]*?)\r?\n?```$/);
    if (cerca && /^(mermaid|tikz|svg)$/i.test(cerca[1]!.trim())) return classificarColagem(cerca[2]!);
    if (cerca) return { type: 'codigo', data: { codigo: cerca[2]!, linguagem: cerca[1]!.trim() || 'texto' } } as const;
  }
  // O Excel pode fornecer simultaneamente TSV, HTML e uma imagem da seleção.
  const tabulada = texto.split(/\r?\n/, 1)[0]?.includes('\t') ? importarMatrizTabular(texto) : null;
  const tabela = tabulada && tabulada.cabecalhos.length > 1 ? tabulada : tabelaHtml(html);
  if (tabela) return { type: 'tabela', data: tabela } as const;
  const linhasMd = limpo.split(/\r?\n/);
  const celulas = (linha: string) => linha.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, '|'));
  if (linhasMd[0]?.includes('|') && linhasMd[1]?.includes('|') &&
      celulas(linhasMd[1]).every((c) => /^:?-{3,}:?$/.test(c))) {
    const cabecalhos = celulas(linhasMd[0]);
    const linhas = linhasMd.slice(2).map(celulas);
    if (linhas.length && linhas.every((l) => l.length === cabecalhos.length))
      return { type: 'tabela', data: { cabecalhos, linhas } };
  }
  if (linhasMd.length > 1 && !limpo.startsWith('\\') && !limpo.startsWith('$$')) {
    for (const sep of [';', ',']) {
      if (!linhasMd[0]?.includes(sep)) continue;
      const [cabecalhos, ...linhas] = parseTextoTabular(limpo, sep);
      if (cabecalhos && cabecalhos.length > 1 && linhas.length &&
          linhas.every((l) => l.length === cabecalhos.length) &&
          (cabecalhos.length >= 3 || !limpo.includes(sep + ' ') || /\d/.test(limpo))) {
        return { type: 'tabela', data: { cabecalhos, linhas } };
      }
    }
  }
  if (/^(?:graph|flowchart|sequenceDiagram|classDiagram|stateDiagram|erDiagram|journey|gantt|pie|gitGraph)\b/i.test(limpo))
    return { type: 'figura', data: { tipo: 'imagem', imagem: '', alt: 'Diagrama Mermaid', legenda: '', estiloLegenda: 'nenhuma', mermaid: limpo } } as const;
  if (/\\begin\{tikzpicture\}/.test(limpo))
    return { type: 'figura', data: { tipo: 'imagem', imagem: '', alt: 'Diagrama TikZ', legenda: '', estiloLegenda: 'nenhuma', tikz: limpo } } as const;
  if (/^<svg\b[\s\S]*<\/svg>\s*$/i.test(limpo))
    return { type: 'figura', data: { tipo: 'imagem', imagem: `data:image/svg+xml,${encodeURIComponent(limpo)}`, alt: 'Imagem SVG', legenda: '', estiloLegenda: 'nenhuma' } } as const;
  if (/^https?:\/\/\S+\.(?:png|jpe?g|gif|webp|svg)(?:[?#]\S*)?$/i.test(limpo))
    return { type: 'figura', data: { tipo: 'imagem', imagem: limpo, alt: 'Imagem copiada', legenda: '', estiloLegenda: 'nenhuma' } } as const;
  if (prefixo?.type === 'equacao' && prefixo.textoLimpo.endsWith('$$')) {
    return { type: 'equacao', data: { latex: prefixo.textoLimpo.slice(0, -2).trim(), legenda: '' } } as const;
  }
  if (/^\\[a-zA-Z]+/.test(limpo)) {
    return { type: 'equacao', data: { latex: limpo, legenda: '' } } as const;
  }
  const video = /\s/.test(limpo) ? null : resolveVideoEmbed(limpo);
  if (video?.provider === 'youtube' || video?.provider === 'vimeo') {
    return { type: 'video', data: { url: video.sourceUrl } } as const;
  }
  const linhas = limpo.split(/\r?\n/).filter((linha) => linha.trim());
  const citacao = limpo.match(/^(?:[“"])([\s\S]+?)[”"]\s*[—–-]\s*(.+)$/);
  if (citacao) return { type: 'citacao', data: { texto: citacao[1]!, fonte: citacao[2]! } } as const;
  if (/^>\s+/.test(limpo)) return { type: 'citacao', data: { texto: limpo.replace(/^>\s?/gm, '').trim(), fonte: '' } } as const;
  const linguagem = detectarLinguagem(limpo);
  if (linguagem) return { type: 'codigo', data: { codigo: limpo, linguagem } } as const;
  const marcador = /^(\s*)([-*+]|\d+[.)])\s+(.+)$/;
  if (linhas.length && linhas.every((linha) => marcador.test(linha))) {
    const estrutura: ListItem[] = [];
    const pilha: { nivel: number; item: ListItem }[] = [];
    for (const linha of linhas) {
      const partes = linha.match(marcador)!;
      const nivel = partes[1]!.replace(/\t/g, '    ').length;
      while (pilha.length && pilha.at(-1)!.nivel >= nivel) pilha.pop();
      const pai = pilha.at(-1)?.item;
      const item = { texto: partes[3]! };
      if (pai) {
        (pai.filhos ??= []).push(item);
        pai.ordenadaFilhos ??= /^\d/.test(partes[2]!);
      } else estrutura.push(item);
      pilha.push({ nivel, item });
    }
    const itens = estrutura.map((item) => item.texto);
    return { type: 'lista', data: { titulo: '', itens, ordenada: /^\d/.test(limpo),
      ...(estrutura.length < linhas.length && { estrutura }) } };
  }
  return { type: 'texto', data: { texto } } as const;
}

function detectarLinguagem(texto: string): string | null {
  if (/^(?:SELECT\s+.+\s+FROM|INSERT INTO|UPDATE\s+\w+\s+SET|CREATE TABLE)\b/is.test(texto)) return 'sql';
  if (/^(?:def\s+\w+\(|from \w+ import |print\(|import (?:numpy|pandas)\b)/m.test(texto)) return 'python';
  if (/^(?:const |let |var |function |console\.log\()/m.test(texto) && /[=;{}()]/.test(texto)) return 'javascript';
  if (/^#include\s*</m.test(texto)) return texto.includes('std::') ? 'cpp' : 'c';
  if (/^public (?:static |class )/m.test(texto)) return 'java';
  if (texto.includes('\n') && /\b(const|let|function|import)\b/.test(texto) && /[{};]/.test(texto)) return 'javascript';
  if (texto.includes('\n') && /\b(def|class|import|print)\b/.test(texto) && /:|\(|\)/.test(texto)) return 'python';
  if (texto.includes('\n') && /<\/?(?:html|div|p|svg)\b/i.test(texto)) return 'html';
  return null;
}

/** Procura pelas bordas das caixas e, se o slide estiver cheio, minimiza a sobreposição. */
export function posicaoParaColagem(tipo: string, ocupadas: PosicaoLivre[]): PosicaoLivre {
  const w = tipo === 'tabela' ? 54 : tipo === 'codigo' ? 58 : tipo === 'equacao' ? 46 : 40;
  const h = tipo === 'tabela' ? 36 : tipo === 'codigo' ? 28 : tipo === 'equacao' ? 16 : 20;
  const xs = [4, 0, 100 - w, ...ocupadas.flatMap(([x, , largura]) => [x + largura, x - w])];
  const ys = [4, 0, 100 - h, ...ocupadas.flatMap(([, y, , altura]) => [y + altura, y - h])];
  let melhor: PosicaoLivre = [4, 4, w, h];
  let minimo = Infinity;
  for (const y of ys) {
    if (y < 0 || y + h > 100) continue;
    for (const x of xs) {
      if (x < 0 || x + w > 100) continue;
      let area = 0;
      for (const [ox, oy, ow, oh] of ocupadas) {
        area += Math.max(0, Math.min(x + w, ox + ow) - Math.max(x, ox)) *
          Math.max(0, Math.min(y + h, oy + oh) - Math.max(y, oy));
        if (area >= minimo) break;
      }
      if (!area) return [x, y, w, h];
      if (area < minimo) {
        minimo = area;
        melhor = [x, y, w, h];
      }
    }
  }
  return melhor;
}
