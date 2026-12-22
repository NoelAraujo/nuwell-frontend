import type { Block } from '../types.ts';
import { classificarColagem } from './classificarColagem.ts';
import { separarDocumento, type BlocoDeDocumento } from './colagemDocumento.ts';
import { colagemRica } from './colagemRica.ts';
import { detectarColunasNumericas } from '../blocos/tabela/dados.ts';
import type { PosicaoLivre } from './layoutLivre.ts';

export type Entrada = BlocoDeDocumento & { original?: Block; pos?: PosicaoLivre };
export type Opcao = { nome: string; blocos: Entrada[]; destino?: string; slides?: boolean };
export const MIME_BLOCOS = 'application/x-nuwell-blocks+json';

export function deslocarGrupo(blocos: Block[], repeticao: number): Entrada[] {
  const posicoes = blocos.map((b) => b.pos!);
  const deslocar = (eixo: 0 | 1) => {
    const inicio = Math.min(...posicoes.map((p) => p[eixo]));
    const fim = Math.max(...posicoes.map((p) => p[eixo] + p[eixo + 2]!));
    const passo = 3 * repeticao;
    return fim + passo <= 100 ? passo : inicio >= passo ? -passo : Math.max(0, 100 - fim);
  };
  const dx = deslocar(0), dy = deslocar(1);
  return blocos.map((original) => {
    const [x, y, w, h] = original.pos!;
    return { original, type: original.type, data: {}, pos: [x + dx, y + dy, w, h] };
  });
}

function serieNumerica(texto: string): Entrada | null {
  const pares = [...texto.matchAll(/\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/g)];
  let linhas: string[][];
  if (pares.length >= 2 && !texto.replace(/\([^()]+\)|[\s,;]+/g, '')) {
    linhas = pares.map((m) => [m[1]!, m[2]!]);
  } else {
    const valores = texto.trim().split(/[,;\s]+/);
    if (valores.length < 3 || !valores.every((v) => /^-?\d+(?:\.\d+)?$/.test(v))) return null;
    linhas = valores.map((v, i) => [String(i + 1), v]);
  }
  return { type: 'tabela', data: { cabecalhos: ['x', 'y'], linhas } };
}

export function opcoesColagem(texto: string, html: string, alvo?: Block, imagem?: Entrada): Opcao[] {
  const simples: Entrada = { type: 'texto', data: { texto } };
  // O chat pode entregar o Markdown como <pre><code> ou incluir a própria cerca.
  const cerca = texto.trim().match(/^```(?:markdown|md)[ \t]*\r?\n([\s\S]*?)\r?\n```$/i);
  const fonte = cerca?.[1] ?? texto;
  const markdown = Boolean(cerca) || /^(?:#{1,6}[ \t]+|[ \t]*\$\$)/m.test(fonte);
  const base = classificarColagem(fonte, html);
  const rica = markdown ? null : colagemRica(texto, html || (/^\s*<(?:math|m:omath)\b/i.test(texto) ? texto : ''));
  const principal: Entrada = base.type === 'tabela' ? base :
    rica?.type === 'equacao' ? rica : imagem ?? (base.type === 'texto' && rica ? rica : base);
  const opcoes: Opcao[] = [];
  const adicionar = (nome: string, bloco: Entrada, destino?: string) =>
    opcoes.push({ nome, blocos: [bloco], destino });
  const documento = !imagem && !rica && base.type !== 'tabela' && !/^\s*<(svg|math)\b/i.test(texto) &&
    (base.type === 'texto' || markdown ||
      (base.type !== 'codigo' && base.type !== 'figura' && /\n\s*\n/.test(texto))) ? separarDocumento(fonte) : [];
  if (documento.length > 1 && !(/^\s*\\begin\{tikzpicture\}/.test(texto))) {
    opcoes.push({ nome: 'Blocos', blocos: documento });
    if (documento.length > 4 || texto.length > 700)
      opcoes.push({ nome: 'Dividir em slides', blocos: documento, slides: true });
  }
  const destino = alvo && alvo.type === principal.type && ['figura', 'equacao', 'tabela'].includes(alvo.type)
    ? alvo.id : undefined;
  if (destino && alvo) {
    const dados = { ...alvo.data, ...principal.data } as Record<string, unknown>;
    if (alvo.type === 'figura') {
      for (const chave of ['mermaid', 'tikz', 'tikzBibliotecas', 'curvasExtraidas', 'edicaoFigura', 'figuraModelo', 'tikzMotor'])
        if (!(chave in principal.data)) delete dados[chave];
      dados.legenda = alvo.data.legenda;
      dados.estiloLegenda = alvo.data.estiloLegenda;
    }
    if (alvo.type === 'equacao') dados.legenda = alvo.data.legenda;
    adicionar(alvo.type === 'tabela' && alvo.data.grafico?.ativo ? 'Atualizar gráfico' : 'Substituir',
      { type: principal.type, data: dados }, destino);
    if (alvo.type === 'tabela') {
      const cab = principal.data.cabecalhos as string[];
      const linhas = principal.data.linhas as string[][];
      if (cab.length === alvo.data.cabecalhos.length) {
        const iguais = cab.every((v, i) => v === alvo.data.cabecalhos[i]);
        const corpo = linhas.filter((l) => l.some(Boolean));
        adicionar('Acrescentar linhas', { type: 'tabela', data: { ...alvo.data,
          linhas: [...alvo.data.linhas, ...(iguais ? [] : [cab]), ...corpo] } }, destino);
      }
    }
    adicionar('Novo bloco', principal);
  } else if (!documento.length || principal.type !== 'texto') {
    adicionar(principal.type === 'texto' && rica ? 'Formatado' : '', principal);
  }
  const tabela = principal.type === 'tabela' ? principal : serieNumerica(texto);
  if (tabela) {
    const cab = tabela.data.cabecalhos as string[];
    const linhas = tabela.data.linhas as string[][];
    if (detectarColunasNumericas(cab, linhas).some((c) => c > 0)) {
      adicionar('Gráfico', { type: 'tabela', data: { ...tabela.data,
        grafico: { tipo: principal.type === 'tabela' ? 'barras' : 'linhas', ativo: true, visao: 'grafico' } } }, destino);
    }
    if (principal.type === 'tabela') adicionar('Imagem', imagem ?? imagemDaTabela([cab, ...linhas]));
  }
  if (/^\s*(?:y|f\(x\))\s*=\s*.+$/i.test(texto) || principal.type === 'equacao') {
    const latex = String(principal.data.latex ?? texto.trim()).replace(/\b(sin|cos|tan|log|ln|exp)\b(?=\s*\()/g,
      (nome, i, fonte) => fonte[i - 1] === '\\' ? nome : '\\' + nome);
    adicionar('Gráfico', { type: 'equacao', data: { latex, legenda: '', grafico: { ativo: true } } }, destino);
  }
  if (texto.trim() && (principal.type !== 'texto' || rica || documento.length)) adicionar('Texto', simples);
  return opcoes;
}

/** Alternativa vetorial quando a planilha oferece apenas texto tabulado. */
function imagemDaTabela(matriz: string[][]): Entrada {
  const larguras = matriz[0]!.map((_, c) =>
    matriz.reduce((w, linha) => Math.max(w, (linha[c]?.length ?? 0) * 9 + 28), 72));
  const largura = larguras.reduce((a, b) => a + b, 0);
  const altura = matriz.length * 34;
  const elementos = matriz.map((linha, i) => {
    let x = 0;
    const textos = linha.map((valor, c) => {
      const texto = valor.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      const elemento = `<text x="${x + 12}" y="${i * 34 + 22}">${texto}</text>`;
      x += larguras[c]!;
      return elemento;
    });
    const fundo = i === 0 ? '#253552' : i % 2 ? '#ffffff' : '#edf2fa';
    return `<rect y="${i * 34}" width="100%" height="34" fill="${fundo}"/><g fill="${i ? '#17233a' : 'white'}">${textos.join('')}</g>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${altura}" font-family="sans-serif" font-size="14">${elementos.join('')}</svg>`;
  return { type: 'figura', data: { imagem: 'data:image/svg+xml,' + encodeURIComponent(svg), alt: 'Tabela', legenda: '' } };
}
