/** Primitivas de leitura da fonte Beamer: grupos e ambientes balanceados, caminhos do pacote,
 * overlays, numeração de flutuantes e especificações de tabela/colunas. Tudo puro, sem estado. */

import { colcheteOpcional, encontrarFimAmbiente } from './beamer-estrutura.ts';

export interface Grupo {
  valor: string;
  fim: number;
}
export interface Ambiente {
  nome: string;
  corpo: string;
  literal: string;
  fim: number;
}
const utf8 = new TextEncoder();
const bytesUtf8 = (s: string) => utf8.encode(s).byteLength;
const LIMITE_BYTES_ARQUIVO = 5_000_000;
const LIMITE_BYTES_PACOTE_EXPANDIDO = 20_000_000;
const LIMITE_PROFUNDIDADE_INCLUSAO = 24;

/** Lê o grupo balanceado `abre…fecha` que começa em `inicio` (espaços iniciais são ignorados;
 * `\x` escapa o caractere seguinte. Com `aceitaQuebraLinha: false`, uma quebra de linha
 * não escapada dentro do grupo faz a leitura falhar. */
function lerGrupo(s: string, inicio: number, abre: string, fecha: string, aceitaQuebraLinha: boolean): Grupo | null {
  let p = inicio;
  while (/\s/.test(s[p] ?? '') && p < s.length) p++;
  if (s[p] !== abre) return null;
  const comeco = ++p;
  let profundidade = 1;
  for (; p < s.length; p++) {
    if (s[p] === '\\') {
      p++;
      continue;
    }
    if (!aceitaQuebraLinha && s[p] === '\n') return null;
    if (s[p] === abre) profundidade++;
    if (s[p] === fecha && --profundidade === 0) return { valor: s.slice(comeco, p), fim: p + 1 };
  }
  return null;
}

function grupo(s: string, inicio: number, abre = '{', fecha = '}'): Grupo | null {
  return lerGrupo(s, inicio, abre, fecha, true);
}

function grupoLinhaUnica(s: string, inicio: number): Grupo | null {
  return lerGrupo(s, inicio, '{', '}', false);
}

function ambiente(s: string, inicio: number): Ambiente | null {
  const m = /^\\begin\{([^}]+)\}/.exec(s.slice(inicio));
  if (!m) return null;
  const nome = m[1]!;
  const inicioCorpo = inicio + m[0].length;
  const fecho = encontrarFimAmbiente(s, inicioCorpo, nome);
  if (!fecho) return null;
  return {
    nome,
    corpo: s.slice(inicioCorpo, fecho.inicioFechamento),
    literal: s.slice(inicio, fecho.fim),
    fim: fecho.fim,
  };
}

function caminho(nome: string, base = ''): string {
  const partes: string[] = [];
  for (const parte of `${base ? base + '/' : ''}${nome}`.replaceAll('\\', '/').split('/')) {
    if (!parte || parte === '.') continue;
    if (parte === '..') {
      if (!partes.length) throw new Error('Caminho fora do pacote.');
      partes.pop();
    } else partes.push(parte);
  }
  return partes.join('/');
}

/**
 * O modelo de tabela não tem célula mesclada: `\multicolumn` e `\multirow` são achatados.
 * Coluna mesclada deixa as células cobertas vazias (no cabeçalho repete o texto, para cada coluna continuar nomeada);
 * linha mesclada repete o valor nas linhas cobertas. Quando a primeira linha tem `\multirow`, as linhas que ela cobre
 * formam um cabeçalho de várias linhas, unido em um só.
 */
function achatarCelulasMescladas(linhas: string[][]): { linhas: string[][]; cabecalhoLinhas: number } {
  const lerMescla = (celula: string) => {
    const c = celula.trim();
    const col = /^\\multicolumn\s*(?=\{)/.exec(c);
    if (col) {
      const n = grupo(c, col[0].length);
      const spec = n && grupo(c, n.fim);
      const corpo = spec && grupo(c, spec.fim);
      if (n && corpo && spec && /^\d+$/.test(n.valor.trim()))
        return { tipo: 'col' as const, n: Number(n.valor), texto: corpo.valor };
    }
    const lin = /^\\multirow\s*(?=[{[])/.exec(c);
    if (lin) {
      let pos = lin[0].length;
      const opt = colcheteOpcional(c, pos);
      if (opt) pos = opt.fim;
      const n = grupo(c, pos);
      const larg = n && grupo(c, n.fim);
      let ap = larg ? larg.fim : 0;
      const opt2 = larg ? colcheteOpcional(c, ap) : null;
      if (opt2) ap = opt2.fim;
      const corpo = larg && grupo(c, ap);
      if (n && corpo && /^\d+$/.test(n.valor.trim()))
        return { tipo: 'lin' as const, n: Number(n.valor), texto: corpo.valor };
    }
    return null;
  };
  const saida: string[][] = [];
  const cabecalhoRepetido: boolean[][] = [];
  const preencher: Array<{ coluna: number; restantes: number; texto: string }> = [];
  let cabecalhoLinhas = 1;
  linhas.forEach((celulas, i) => {
    const nova: string[] = [];
    const repetida: boolean[] = [];
    for (const celula of celulas) {
      const pendente = preencher.find((p) => p.coluna === nova.length && p.restantes > 0 && celula.trim() === '');
      if (pendente) {
        nova.push(pendente.texto);
        repetida.push(false);
        pendente.restantes--;
        continue;
      }
      const m = lerMescla(celula);
      if (m?.tipo === 'col') {
        nova.push(m.texto);
        repetida.push(false);
        for (let k = 1; k < m.n; k++) {
          nova.push(m.texto);
          repetida.push(true);
        }
      } else if (m?.tipo === 'lin') {
        if (i === 0) cabecalhoLinhas = Math.max(cabecalhoLinhas, m.n);
        preencher.push({ coluna: nova.length, restantes: m.n - 1, texto: m.texto });
        nova.push(m.texto);
        repetida.push(false);
      } else {
        nova.push(celula);
        repetida.push(false);
      }
    }
    saida.push(nova);
    cabecalhoRepetido.push(repetida);
  });
  // Nas linhas que `\multicolumn` encolheu, o texto repetido só vale no cabeçalho; no corpo as células cobertas ficam vazias.
  saida.forEach((linha, i) => {
    if (i >= cabecalhoLinhas)
      linha.forEach((_, j) => {
        if (cabecalhoRepetido[i]![j]) linha[j] = '';
      });
  });
  if (cabecalhoLinhas > 1 && saida.length >= cabecalhoLinhas) {
    const largura = Math.max(...saida.slice(0, cabecalhoLinhas).map((l) => l.length));
    const unido = Array.from({ length: largura }, (_, j) => {
      const partes: string[] = [];
      for (let i = 0; i < cabecalhoLinhas; i++) {
        const v = (saida[i]![j] ?? '').trim();
        if (v && !partes.includes(v)) partes.push(v);
      }
      return partes.join(' ');
    });
    return { linhas: [unido, ...saida.slice(cabecalhoLinhas)], cabecalhoLinhas };
  }
  return { linhas: saida, cabecalhoLinhas };
}

/**
 * O modelo não tem etapa por bloco, então overlays viram conteúdo sempre visível: a especificação `<2->` some e
 * `\only<2>{X}`, `\uncover<2->{X}`, `\visible`, `\onslide`, `\invisible` e `\alt<2>{A}{B}` ficam com o texto (em `\alt`, o primeiro).
 */
function neutralizarOverlays(s: string): { texto: string; n: number } {
  let n = 0;
  let out = s;
  const spec = String.raw`\s*<[^<>]*>`;
  for (let rodada = 0; rodada < 12; rodada++) {
    const m = new RegExp(String.raw`\\(only|uncover|visible|invisible|onslide|alt|temporal)${spec}\s*`).exec(out);
    if (!m) break;
    n++;
    const ini = m.index + m[0].length;
    const nome = m[1]!;
    const primeiro = out[ini] === '{' ? grupo(out, ini) : null;
    if (!primeiro) {
      out = out.slice(0, m.index) + out.slice(ini);
      continue;
    }
    let fim = primeiro.fim;
    if (nome === 'alt') {
      const segundo = out[fim] === '{' ? grupo(out, fim) : null;
      if (segundo) fim = segundo.fim;
    }
    if (nome === 'temporal') {
      const a = out[fim] === '{' ? grupo(out, fim) : null;
      if (a) {
        fim = a.fim;
        const b = out[fim] === '{' ? grupo(out, fim) : null;
        if (b) fim = b.fim;
      }
    }
    out = out.slice(0, m.index) + primeiro.valor + out.slice(fim);
  }
  out = out.replace(new RegExp(String.raw`(\\item)${spec}`, 'g'), (_, c: string) => {
    n++;
    return c;
  });
  out = out.replace(
    new RegExp(String.raw`(\\(?:textbf|textit|emph|alert|structure|underline|textcolor|color|pause))${spec}`, 'g'),
    (_, c: string) => {
      n++;
      return c;
    },
  );
  out = out.replace(new RegExp(String.raw`(\\begin\{[A-Za-z*]+\})${spec}`, 'g'), (_, c: string) => {
    n++;
    return c;
  });
  out = out.replace(/(\\begin\{[A-Za-z*]+\})\s*\[\s*<[^\]]*>\s*\]/g, (_, c: string) => {
    n++;
    return c;
  });
  return { texto: out, n };
}

/** Rótulo de figura/tabela → número, na ordem em que os ambientes aparecem (como o LaTeX numera). */
function numerarFlutuantes(src: string): Map<string, { rotulo: string; numero: number }> {
  const mapa = new Map<string, { rotulo: string; numero: number }>();
  for (const [tipo, rotulo] of [
    ['figure', 'Figura'],
    ['table', 'Tabela'],
  ] as const) {
    let numero = 0;
    for (const m of src.matchAll(new RegExp(String.raw`\\begin\{${tipo}\*?\}([\s\S]*?)\\end\{${tipo}\*?\}`, 'g'))) {
      numero++;
      for (const l of m[1]!.matchAll(/\\label\s*\{([^{}]*)\}/g)) mapa.set(l[1]!.trim(), { rotulo, numero });
    }
  }
  return mapa;
}

export interface ColunaTabular {
  tipo: 'auto' | 'stretch' | 'fixed';
  alinhamento: 'l' | 'c' | 'r';
}

function parsearColSpecTabular(spec: string): { ok: boolean; colunas: ColunaTabular[] } {
  let s = spec.trim();
  // Expande *{n}{cols}
  for (let rodada = 0; rodada < 8; rodada++) {
    const m = /\*\s*\{(\d+)\}\s*/.exec(s);
    if (!m) break;
    const g = grupo(s, m.index + m[0].length);
    if (!g) return { ok: false, colunas: [] };
    s = s.slice(0, m.index) + g.valor.repeat(Math.min(24, Number(m[1]))) + s.slice(g.fim);
  }
  const colunas: ColunaTabular[] = [];
  let p = 0;
  let proximoAlinhamento: 'l' | 'c' | 'r' | null = null;
  while (p < s.length) {
    const ch = s[p]!;
    if (/\s|\|/.test(ch)) {
      p++;
      continue;
    }
    if (ch === '@' || ch === '!') {
      const g = grupo(s, p + 1);
      if (!g) return { ok: false, colunas: [] };
      p = g.fim;
      continue;
    }
    if (ch === '>' || ch === '<') {
      const g = grupo(s, p + 1);
      if (!g) return { ok: false, colunas: [] };
      if (ch === '>') {
        if (/\\centering\b/.test(g.valor)) proximoAlinhamento = 'c';
        else if (/\\raggedleft\b/.test(g.valor)) proximoAlinhamento = 'r';
        else if (/\\raggedright\b/.test(g.valor)) proximoAlinhamento = 'l';
      }
      p = g.fim;
      continue;
    }
    if (ch === 'l' || ch === 'c' || ch === 'r') {
      colunas.push({ tipo: 'auto', alinhamento: proximoAlinhamento ?? ch });
      proximoAlinhamento = null;
      p++;
      continue;
    }
    if (ch === 'X') {
      colunas.push({ tipo: 'stretch', alinhamento: proximoAlinhamento ?? 'l' });
      proximoAlinhamento = null;
      p++;
      continue;
    }
    if (ch === 'p' || ch === 'm' || ch === 'b') {
      const g = grupo(s, p + 1);
      if (!g) return { ok: false, colunas: [] };
      colunas.push({ tipo: 'fixed', alinhamento: proximoAlinhamento ?? 'l' });
      proximoAlinhamento = null;
      p = g.fim;
      continue;
    }
    return { ok: false, colunas: [] };
  }
  return { ok: colunas.length > 0, colunas };
}

function pesoColunaTex(spec: string): number {
  const limpo = spec.trim();
  const num = Number.parseFloat(limpo);
  // Larguras relativas (\textwidth etc.) e valores inválidos pesam 1.
  return Number.isFinite(num) && num > 0 ? num : 1;
}

/** Pula até 3 argumentos opcionais de `\begin{minipage}` e lê a largura; `pos` é onde os opcionais terminam. */
function cabecalhoMinipage(corpo: string): { largura: Grupo | null; pos: number } {
  let pos = 0;
  for (let i = 0; i < 3; i++) {
    const opt = colcheteOpcional(corpo, pos);
    if (opt) pos = opt.fim;
    else break;
  }
  return { largura: grupo(corpo, pos), pos };
}

/** Distribui as colunas na grade: replica as linhas já existentes em todas as colunas e acrescenta uma linha por índice de bloco. */
function distribuirEmColunas(linhas: string[][], cols: readonly { ids: string[] }[]): void {
  for (let i = 0; i < linhas.length; i++) linhas[i] = Array(cols.length).fill(linhas[i]![0]);
  for (let row = 0; row < Math.max(1, ...cols.map((c) => c.ids.length)); row++)
    linhas.push(cols.map((c) => c.ids[row] ?? '.'));
}

export {
  bytesUtf8,
  LIMITE_BYTES_ARQUIVO,
  LIMITE_BYTES_PACOTE_EXPANDIDO,
  LIMITE_PROFUNDIDADE_INCLUSAO,
  grupo,
  grupoLinhaUnica,
  ambiente,
  caminho,
  achatarCelulasMescladas,
  neutralizarOverlays,
  numerarFlutuantes,
  parsearColSpecTabular,
  pesoColunaTex,
  cabecalhoMinipage,
  distribuirEmColunas,
};
