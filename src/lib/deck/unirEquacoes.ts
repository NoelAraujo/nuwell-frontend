import type { Block, BlockId, Slide } from '../types';
import { substituirReferenciaAtividade } from '../blocos/atividade/ligacao.ts';
import { ordemDeLeitura, retangulos, type Retangulo } from './grade.ts';
import { equationLatex } from '../math/equationLatex.ts';
import { LIMITES_ANOTACOES, validarDocumentoAnotacoes } from '../math/annotations/document.ts';
import type { AlvoEquacao, DocumentoAnotacoesEquacao, SeletorEquacao } from '../math/annotations/types.ts';

type Equacao = Extract<Block, { type: 'equacao' }>;
type Ambiente = { nome: string; inicio: number; fim: number; fechar: boolean };
type Controle = { nome: string; fim: number };
interface LinhaTransformada {
  latex: string;
  corpo: string;
  inicioFonte: number;
  fimFonte: number;
  inserirEm?: number;
}

function simples(block: Block): block is Equacao {
  return block.type === 'equacao' && !block.data.grafico?.ativo && !block.data.heatmap?.ativo && !block.data.label;
}

/** Vizinhos cuja união continua sendo uma célula retangular da grade. */
export function equacoesParaUnir(slide: Slide, id: BlockId): Equacao[] {
  const source = slide.blocks.find((block) => block.id === id);
  if (!source || !simples(source)) return [];
  const rects = retangulos(slide.grid),
    a = rects.get(id);
  if (!a) return [];
  const order = ordemDeLeitura(slide.grid);
  return slide.blocks
    .filter((block): block is Equacao => {
      if (block.id === id || !simples(block)) return false;
      const left = source.data.anotacoesEquacao,
        right = block.data.anotacoesEquacao;
      if ((left?.comentarios.length ?? 0) + (right?.comentarios.length ?? 0) > LIMITES_ANOTACOES.comentarios)
        return false;
      if ((left?.alvos.length ?? 0) + (right?.alvos.length ?? 0) > LIMITES_ANOTACOES.alvos) return false;
      if ((left?.marcas?.length ?? 0) + (right?.marcas?.length ?? 0) > LIMITES_ANOTACOES.marcas) return false;
      const b = rects.get(block.id);
      return Boolean(b && (empilhados(a, b) || ladoALado(a, b)));
    })
    .sort(porOrdemDeLeitura(order));
}

function empilhados(a: Retangulo, b: Retangulo): boolean {
  return a.c0 === b.c0 && a.c1 === b.c1 && (a.l1 === b.l0 || b.l1 === a.l0);
}
function ladoALado(a: Retangulo, b: Retangulo): boolean {
  return a.l0 === b.l0 && a.l1 === b.l1 && (a.c1 === b.c0 || b.c1 === a.c0);
}
function porOrdemDeLeitura(order: readonly BlockId[]) {
  return (a: { id: BlockId }, b: { id: BlockId }) => order.indexOf(a.id) - order.indexOf(b.id);
}

function controle(chars: readonly string[], inicio: number): Controle | undefined {
  if (chars[inicio] !== '\\' || inicio + 1 >= chars.length) return undefined;
  let fim = inicio + 2;
  if (/[A-Za-z]/.test(chars[inicio + 1]!)) while (fim < chars.length && /[A-Za-z]/.test(chars[fim]!)) fim++;
  return { nome: chars.slice(inicio + 1, fim).join(''), fim };
}

function ambiente(chars: readonly string[], inicio: number): Ambiente | undefined {
  const command = controle(chars, inicio);
  if (!command || (command.nome !== 'begin' && command.nome !== 'end') || chars[command.fim] !== '{') return undefined;
  let fim = command.fim + 1;
  while (fim < chars.length && chars[fim] !== '}') fim++;
  if (fim >= chars.length) return undefined;
  return { nome: chars.slice(command.fim + 1, fim).join(''), inicio, fim: fim + 1, fechar: command.nome === 'end' };
}

function tamanhoDelimitador(chars: readonly string[], inicio: number): number {
  if (chars[inicio] !== '\\') return inicio < chars.length ? 1 : 0;
  return controle(chars, inicio)?.fim ?? inicio + 1;
}

function proximaDelimitacao(chars: readonly string[], inicio: number): number {
  let cursor = inicio;
  while (cursor < chars.length && /\s/.test(chars[cursor]!)) cursor++;
  return Math.min(chars.length, cursor + tamanhoDelimitador(chars, cursor));
}

function fimComentario(chars: readonly string[], inicio: number): number {
  let fim = inicio;
  while (fim < chars.length && chars[fim] !== '\n' && chars[fim] !== '\r') fim++;
  return fim;
}

/** Retorna o corpo apenas quando um único ambiente aligned cobre a fonte toda. */
function corpoAligned(chars: readonly string[]): { inicio: number; fim: number } | undefined {
  const open = ambiente(chars, 0);
  if (!open || open.fechar || open.nome !== 'aligned') return undefined;
  const stack = [open.nome];
  for (let i = open.fim; i < chars.length;) {
    if (chars[i] === '%') {
      i = fimComentario(chars, i);
      continue;
    }
    const token = ambiente(chars, i);
    if (token) {
      if (token.fechar) {
        if (stack.at(-1) !== token.nome) return undefined;
        stack.pop();
        if (!stack.length) return token.fim === chars.length ? { inicio: open.fim, fim: token.inicio } : undefined;
      } else stack.push(token.nome);
      i = token.fim;
      continue;
    }
    if (chars[i] === '\\') {
      i = controle(chars, i)?.fim ?? i + 1;
      continue;
    }
    i++;
  }
  return undefined;
}

function faixaUtil(source: string): { chars: string[]; inicio: number; fim: number } {
  const chars = Array.from(source);
  let inicio = 0,
    fim = chars.length;
  const aparar = () => {
    while (inicio < fim && /\s/.test(chars[inicio]!)) inicio++;
    while (fim > inicio && /\s/.test(chars[fim - 1]!)) fim--;
  };
  const combina = (pos: number, token: readonly string[]) =>
    token.every((value, offset) => chars[pos + offset] === value);
  aparar();
  const delimitadores = [
    { aberto: ['$', '$'], fechado: ['$', '$'] },
    { aberto: ['\\', '['], fechado: ['\\', ']'] },
    { aberto: ['\\', '('], fechado: ['\\', ')'] },
    { aberto: ['$'], fechado: ['$'] },
  ];
  for (const { aberto, fechado } of delimitadores) {
    if (
      fim - inicio < aberto.length + fechado.length ||
      !combina(inicio, aberto) ||
      !combina(fim - fechado.length, fechado)
    )
      continue;
    inicio += aberto.length;
    fim -= fechado.length;
    aparar();
    break;
  }
  const aligned = corpoAligned(chars.slice(inicio, fim));
  if (aligned) {
    const start = inicio + aligned.inicio;
    fim = inicio + aligned.fim;
    inicio = start;
    aparar();
  }
  return { chars, inicio, fim };
}

function primeiroAlinhamento(chars: readonly string[]): number | undefined {
  const commands = new Set([
    'le',
    'leq',
    'ge',
    'geq',
    'approx',
    'equiv',
    'neq',
    'ne',
    'sim',
    'simeq',
    'cong',
    'propto',
    'in',
    'notin',
    'to',
    'gets',
    'rightarrow',
    'leftarrow',
    'leftrightarrow',
    'Rightarrow',
    'Leftarrow',
    'Leftrightarrow',
  ]);
  const environments: string[] = [];
  let braces = 0,
    parentheses = 0,
    brackets = 0,
    leftRight = 0;
  const isExternal = () => !braces && !parentheses && !brackets && !leftRight && !environments.length;
  for (let i = 0; i < chars.length;) {
    if (chars[i] === '%') {
      i = fimComentario(chars, i);
      continue;
    }
    const env = ambiente(chars, i);
    if (env) {
      if (env.fechar) {
        if (environments.at(-1) === env.nome) environments.pop();
      } else environments.push(env.nome);
      i = env.fim;
      continue;
    }
    if (chars[i] === '\\') {
      const token = controle(chars, i);
      if (!token) {
        i++;
        continue;
      }
      if (token.nome === 'left' || token.nome === 'right') {
        leftRight = Math.max(0, leftRight + (token.nome === 'left' ? 1 : -1));
        i = proximaDelimitacao(chars, token.fim);
        continue;
      }
      if (isExternal() && commands.has(token.nome)) return i;
      i = token.fim;
      continue;
    }
    if (isExternal() && chars[i] === '&') return undefined;
    if (isExternal() && '=<>'.includes(chars[i]!)) return i;
    if (chars[i] === '{') braces++;
    else if (chars[i] === '}') braces = Math.max(0, braces - 1);
    else if (chars[i] === '(') parentheses++;
    else if (chars[i] === ')') parentheses = Math.max(0, parentheses - 1);
    else if (chars[i] === '[') brackets++;
    else if (chars[i] === ']') brackets = Math.max(0, brackets - 1);
    i++;
  }
  return -1;
}

function transformarLinha(source: string): LinhaTransformada {
  const { chars, inicio, fim } = faixaUtil(source);
  const body = chars.slice(inicio, fim),
    anchor = primeiroAlinhamento(body);
  const output = [...body];
  if (anchor !== undefined) output.splice(anchor === -1 ? 0 : anchor, 0, '&');
  return {
    latex: output.join(''),
    corpo: body.join(''),
    inicioFonte: inicio,
    fimFonte: fim,
    ...(anchor !== undefined && { inserirEm: anchor === -1 ? 0 : anchor }),
  };
}

/** Adds an alignment marker at the first relation outside groups, delimiters and environments. */
export function linhaAligned(latex: string): string {
  return transformarLinha(latex).latex;
}

function terminaEmComentario(latex: string): boolean {
  const chars = Array.from(latex);
  let comment = false;
  for (let i = 0; i < chars.length; i++) {
    if (comment) {
      if (chars[i] === '\n' || chars[i] === '\r') comment = false;
      continue;
    }
    if (chars[i] === '\\') {
      const token = controle(chars, i);
      if (token) {
        i = token.fim - 1;
        continue;
      }
    }
    if (chars[i] === '%') comment = true;
  }
  return comment;
}

function mapearFaixa(
  selector: Extract<SeletorEquacao, { tipo: 'trecho' | 'matriz' }>,
  line: LinhaTransformada,
  offset: number,
): SeletorEquacao | undefined {
  if (selector.inicio < line.inicioFonte || selector.fim > line.fimFonte || selector.fim <= selector.inicio)
    return undefined;
  let start = selector.inicio - line.inicioFonte,
    end = selector.fim - line.inicioFonte;
  if (line.inserirEm !== undefined) {
    const marker = line.inserirEm;
    const wholeLine = start === 0 && end === Array.from(line.corpo).length;
    if (wholeLine && marker === 0) end++;
    else if (start >= marker) {
      start++;
      end++;
    } else if (start < marker && end > marker) end++;
  }
  const latex = Array.from(line.latex).slice(start, end).join('');
  return { tipo: selector.tipo, inicio: offset + start, fim: offset + end, latex };
}

function reescreverAnterior(selector: SeletorEquacao, ids: Map<string, string>): SeletorEquacao {
  if (selector.tipo !== 'pendente' || !selector.anterior || typeof selector.anterior !== 'object') return selector;
  const previous = selector.anterior as SeletorEquacao;
  return previous.tipo === 'regiaoMatriz'
    ? { ...selector, anterior: { ...previous, matriz: ids.get(previous.matriz) ?? 'a-pendente' } }
    : selector;
}

function idCompacto(prefix: 'a' | 'c' | 'm', index: number) {
  return `${prefix}${index}`;
}

function combinarAnotacoes(
  blocos: Equacao[],
  linhas: LinhaTransformada[],
  offsets: number[],
  latex: string,
): DocumentoAnotacoesEquacao | null | undefined {
  const originals = blocos.map((block) => block.data.anotacoesEquacao);
  if (!originals.some(Boolean)) return undefined;
  const sources = blocos.map((block) =>
    block.data.latex !== undefined ? block.data.latex : equationLatex(block.data),
  );
  if (originals.some((doc, index) => doc && validarDocumentoAnotacoes(doc, sources[index]!) !== null)) return null;

  let targetCount = 0,
    commentCount = 0,
    markCount = 0;
  const result: DocumentoAnotacoesEquacao = {
    estilo: originals.find(Boolean)?.estilo ?? 'proximos',
    alvos: [],
    comentarios: [],
  };
  originals.forEach((original, blockIndex) => {
    if (!original) return;
    const idMap = new Map((original.alvos ?? []).map((target) => [target.id, idCompacto('a', targetCount++)]));
    const line = linhas[blockIndex]!,
      offset = offsets[blockIndex]!;
    const targets: AlvoEquacao[] = original.alvos.map((target) => {
      const id = idMap.get(target.id)!;
      const selector = target.seletor;
      if (selector.tipo === 'trecho' || selector.tipo === 'matriz') {
        const mapped = mapearFaixa(selector, line, offset);
        return {
          id,
          seletor: mapped ?? {
            tipo: 'pendente',
            motivo: 'A ocorrência não pôde ser remapeada sem ambiguidade durante a união.',
            anterior: selector,
          },
        };
      }
      if (selector.tipo === 'regiaoMatriz')
        return { id, seletor: { ...selector, matriz: idMap.get(selector.matriz) ?? 'a-pendente' } };
      return { id, seletor: reescreverAnterior(selector, idMap) };
    });
    const targetIndex = new Map(targets.map((target) => [target.id, target]));
    targets.forEach((target) => {
      if (target.seletor.tipo !== 'regiaoMatriz') return;
      if (targetIndex.get(target.seletor.matriz)?.seletor.tipo !== 'matriz')
        target.seletor = {
          tipo: 'pendente',
          motivo: 'A matriz base não pôde ser remapeada durante a união.',
          anterior: target.seletor,
        };
    });
    result.alvos.push(...targets);
    result.comentarios.push(
      ...original.comentarios.map((comment) => ({
        ...comment,
        id: idCompacto('c', commentCount++),
        alvo: idMap.get(comment.alvo)!,
      })),
    );
    if (original.marcas?.length)
      result.marcas = [
        ...(result.marcas ?? []),
        ...original.marcas.map((mark) => ({ ...mark, id: idCompacto('m', markCount++), alvo: idMap.get(mark.alvo)! })),
      ];
  });

  for (let retry = 0; retry <= result.alvos.length; retry++) {
    const error = validarDocumentoAnotacoes(result, latex);
    if (!error) return result;
    const match = /^alvos\[(\d+)\]/.exec(error);
    if (!match) return null;
    const target = result.alvos[Number(match[1])];
    if (!target || target.seletor.tipo === 'pendente') return null;
    target.seletor = {
      tipo: 'pendente',
      motivo: 'A estrutura do alvo mudou durante a união; reassocie manualmente.',
      anterior: target.seletor,
    };
  }
  return validarDocumentoAnotacoes(result, latex) === null ? result : null;
}

export function unirEquacoes(slide: Slide, selectedId: BlockId, otherId: BlockId): Slide | null {
  if (!equacoesParaUnir(slide, selectedId).some((block) => block.id === otherId)) return null;
  const selected = slide.blocks.find((block) => block.id === selectedId) as Equacao;
  const order = ordemDeLeitura(slide.grid);
  const pair = slide.blocks
    .filter((block): block is Equacao => block.id === selectedId || block.id === otherId)
    .sort(porOrdemDeLeitura(order));
  const lines = pair.map((block) =>
    transformarLinha(block.data.latex !== undefined ? block.data.latex : equationLatex(block.data)),
  );
  const separators = lines.slice(0, -1).map((line) => (terminaEmComentario(line.latex) ? '\n \\\\\n' : ' \\\\\n'));
  const prefix = '\\begin{aligned}\n';
  const offsets: number[] = [];
  let offset = Array.from(prefix).length;
  lines.forEach((line, index) => {
    offsets.push(offset);
    offset += Array.from(line.latex).length + (separators[index] ? Array.from(separators[index]!).length : 0);
  });
  const latex = `${prefix}${lines.map((line, index) => line.latex + (separators[index] ?? '')).join('')}\n\\end{aligned}`;
  const data = {
    ...selected.data,
    latex,
    legenda: pair
      .map((block) => block.data.legenda.trim())
      .filter(Boolean)
      .join('\n'),
    anotacoes:
      pair
        .map((block) => block.data.anotacoes?.trim())
        .filter(Boolean)
        .join('\n') || undefined,
  };
  const annotations = combinarAnotacoes(pair, lines, offsets, latex);
  if (annotations === null) return null;
  if (annotations) data.anotacoesEquacao = annotations;
  else delete data.anotacoesEquacao;
  delete data.numerador;
  delete data.denominador;
  delete data.resultado;
  delete data.grafico;
  delete data.heatmap;
  const blocks = substituirReferenciaAtividade(
    slide.blocks
      .filter((block) => block.id !== otherId)
      .map((block) => (block.id === selectedId ? { ...selected, data } : block)),
    otherId,
    selectedId,
  );
  return {
    ...slide,
    blocks,
    grid: { ...slide.grid, areas: slide.grid.areas.map((row) => row.map((id) => (id === otherId ? selectedId : id))) },
  };
}
