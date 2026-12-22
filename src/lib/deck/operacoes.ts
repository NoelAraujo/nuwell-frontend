/** Operações canônicas: JSON puro, transações atômicas e IDs estáveis. */
import { CAMPOS_DE_APARENCIA, idDeSlide, validar, validarAparencia, type Deck } from './ndjson.ts';
import { clonarJson as clone } from './clonarJson.ts';
import { limparReferenciasAtividade } from '../blocos/atividade/ligacao.ts';
import { renumerar } from './editar.ts';
import { remover, type Grade } from './grade.ts';
import { ajustarFormatacao } from '../blocos/titulo/texto.ts';
import type { Block, BlockAppearance, Slide } from '../types.ts';
import { reconciliarDocumentoAnotacoes } from '../math/annotations/reconcile.ts';

export type Operacao =
  | { op: 'set'; s?: string; i?: string; d: Record<string, unknown>; unset?: string[] }
  | { op: 'set-block'; s: string; i: string; d: { aparencia?: BlockAppearance | null }; unset?: string[] }
  | { op: 'replace-block'; s: string; i: string; bloco: Block }
  | { op: 'replace-slide'; s: string; slide: Slide }
  | { op: 'grid'; s: string; g: Grade }
  | { op: 'insert'; s: string; bloco: Block; depois?: string | null }
  | { op: 'remove'; s: string; i: string }
  | { op: 'move'; s: string; i: string; depois: string | null }
  | { op: 'insert-slide'; slide: Slide; depois?: string | null }
  | { op: 'remove-slide'; s: string }
  | { op: 'move-slide'; s: string; depois: string | null };
export type ResultadoTransacao = { ok: true; deck: Deck } | { ok: false; erro: string };
const objeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);
// Tabelas, e não listas, para o TypeScript acusar um campo novo de Slide ou Deck que falte aqui: sem ele,
// o servidor recusa a gravação e o editor para de salvar.
const CAMPOS_EDITAVEIS_DO_SLIDE = Object.keys({
  category: true,
  footer: true,
  credit: true,
  spacing: true,
  contentScale: true,
  autoFragment: true,
  semRotulos: true,
  notes: true,
  hidden: true,
  marked: true,
  subslide: true,
  square: true,
  layout: true,
  secao: true,
  subsecao: true,
  origem: true,
  referencias: true,
  motion: true,
  fundo: true,
} satisfies Record<keyof Omit<Slide, 'id' | 'number' | 'blocks' | 'grid'>, true>);
const CAMPOS_EDITAVEIS_DO_DECK = Object.keys({
  titulo: true,
  metadados: true,
  slideSize: true,
  aparencia: true,
  config: true,
} satisfies Record<keyof Omit<Deck, 'slides'>, true>);
const forbidden = new Set(['__proto__', 'prototype', 'constructor']);
/** O formato de qualquer `set`: `d` objeto e `unset` lista de nomes. */
function validarDelta(data: unknown, unset: unknown) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('d precisa ser objeto.');
  if (!Array.isArray(unset) || unset.some((k) => typeof k !== 'string'))
    throw Error('unset precisa ser lista de campos.');
}
function atualizar(target: object, data: Record<string, unknown>, unset: string[] = []) {
  validarDelta(data, unset);
  const record = target as Record<string, unknown>;
  for (const key of [...Object.keys(data), ...unset]) if (forbidden.has(key)) throw Error('Campo reservado.');
  for (const key of unset) delete record[key];
  Object.assign(record, clone(data));
}
function inserirApos<T>(items: T[], item: T, depois: string | null | undefined, id: (v: T) => string) {
  if (depois === undefined) {
    items.push(item);
    return;
  }
  const position = depois === null ? -1 : items.findIndex((v) => id(v) === depois);
  if (depois !== null && position < 0) throw Error(`Destino inexistente: ${depois}.`);
  items.splice(position + 1, 0, item);
}
function aplicarSetBlock(slide: Slide, op: Extract<Operacao, { op: 'set-block' }>) {
  const block = slide.blocks.find((b) => b.id === op.i);
  if (!block) throw Error(`Bloco inexistente: ${op.i}.`);
  const unset = op.unset ?? [];
  validarDelta(op.d, unset);
  const campos = [...Object.keys(op.d), ...unset];
  if (campos.some((k) => k !== 'aparencia')) throw Error('Campo não editável neste endereço.');
  if (unset.includes('aparencia') || op.d.aparencia === null) {
    delete block.aparencia;
    return;
  }
  if (!('aparencia' in op.d)) return;
  if (!objeto(op.d.aparencia)) throw Error('aparencia precisa ser um objeto.');
  const extra = Object.keys(op.d.aparencia).find((k) => !(CAMPOS_DE_APARENCIA as readonly string[]).includes(k));
  if (extra) throw Error(`Campo de aparência desconhecido: "${extra}".`);
  const definidos = Object.fromEntries(Object.entries(op.d.aparencia).filter(([, valor]) => valor !== undefined));
  const erroAparencia = validarAparencia(definidos);
  if (erroAparencia) throw Error(erroAparencia);
  const mesclada = { ...(block.aparencia ?? {}) } as Record<string, unknown>;
  for (const [campo, valor] of Object.entries(op.d.aparencia)) {
    if (valor === undefined) delete mesclada[campo];
    else mesclada[campo] = valor;
  }
  if (Object.keys(mesclada).length) block.aparencia = clone(mesclada) as BlockAppearance;
  else delete block.aparencia;
}
/** `set` no deck usa titulo/metadados/slideSize/aparencia/config; no slide usa nomes de Slide;
 * no bloco altera data. `set-block` altera a aparência no nível do bloco.
 * Arrays são substituídos inteiros; unset remove campos. insert/move bloco
 * alteram ordem lógica. Use grid na mesma transação para composição visual;
 * remove limpa referências de grade automaticamente. */
export function transacao(original: Deck, operacoes: readonly Operacao[]): ResultadoTransacao {
  try {
    if (!Array.isArray(operacoes) || operacoes.length > 1000) throw Error('Transação deve ter até 1000 operações.');
    const deck = clone(original);
    for (const [index, operation] of operacoes.entries()) {
      try {
        const op = operation;
        if (op.op === 'insert-slide') {
          if (deck.slides.some((s) => s.id === op.slide.id)) throw Error('ID de slide já existe.');
          inserirApos(deck.slides, clone(op.slide), op.depois, (s) => idDeSlide(s.id));
          continue;
        }
        const slide = 's' in op && op.s ? deck.slides.find((s) => idDeSlide(s.id) === op.s) : undefined;
        if ('s' in op && op.s && !slide) throw Error(`Slide inexistente: ${op.s}.`);
        if (op.op === 'set') {
          if (op.i) {
            if (!slide) throw Error('Bloco precisa de slide.');
            const block = slide.blocks.find((b) => b.id === op.i);
            if (!block) throw Error(`Bloco inexistente: ${op.i}.`);
            const dados = { ...op.d };
            if (
              block.type === 'equacao' &&
              block.data.anotacoesEquacao &&
              typeof dados.latex === 'string' &&
              (!Object.hasOwn(dados, 'anotacoesEquacao') ||
                JSON.stringify(dados.anotacoesEquacao) === JSON.stringify(block.data.anotacoesEquacao)) &&
              !(op.unset ?? []).includes('anotacoesEquacao')
            ) {
              dados.anotacoesEquacao = reconciliarDocumentoAnotacoes(
                block.data.anotacoesEquacao,
                block.data.latex ?? '',
                dados.latex,
              );
            }
            atualizar(
              block.data,
              block.type === 'titulo' && !(op.unset ?? []).includes('formatacao')
                ? ajustarFormatacao(block.data, dados)
                : dados,
              op.unset,
            );
          } else {
            const allowed = slide ? CAMPOS_EDITAVEIS_DO_SLIDE : CAMPOS_EDITAVEIS_DO_DECK;
            if ([...Object.keys(op.d), ...(op.unset ?? [])].some((k) => !allowed.includes(k)))
              throw Error('Campo não editável neste endereço.');
            atualizar(slide ?? deck, op.d, op.unset);
          }
          continue;
        }
        if (!slide) throw Error('Operação precisa de slide.');
        if (op.op === 'set-block') {
          aplicarSetBlock(slide, op);
          continue;
        }
        if (op.op === 'replace-block') {
          const position = slide.blocks.findIndex((block) => block.id === op.i);
          if (position < 0) throw Error(`Bloco inexistente: ${op.i}.`);
          if (!op.bloco || op.bloco.id !== op.i) throw Error('replace-block deve preservar o ID.');
          slide.blocks[position] = clone(op.bloco);
          continue;
        }
        if (op.op === 'replace-slide') {
          if (idDeSlide(op.slide.id) !== op.s) throw Error('replace-slide deve preservar ID.');
          deck.slides[deck.slides.indexOf(slide)] = clone(op.slide);
        } else if (op.op === 'grid') slide.grid = clone(op.g);
        else if (op.op === 'insert') {
          if (slide.blocks.some((b) => b.id === op.bloco.id)) throw Error('ID de bloco já existe.');
          inserirApos(slide.blocks, clone(op.bloco), op.depois, (b) => b.id);
        } else if (op.op === 'remove' || op.op === 'move') {
          const position = slide.blocks.findIndex((b) => b.id === op.i);
          if (position < 0) throw Error(`Bloco inexistente: ${op.i}.`);
          if (op.op === 'move' && op.depois === op.i) throw Error('Destino igual à origem.');
          const [block] = slide.blocks.splice(position, 1);
          if (op.op === 'move') inserirApos(slide.blocks, block!, op.depois, (b) => b.id);
          else {
            slide.blocks = limparReferenciasAtividade(slide.blocks, op.i);
            slide.grid = remover(slide.grid, op.i);
          }
        } else if (op.op === 'remove-slide' || op.op === 'move-slide') {
          if (op.op === 'move-slide' && op.depois === op.s) throw Error('Destino igual à origem.');
          deck.slides.splice(deck.slides.indexOf(slide), 1);
          if (op.op === 'move-slide') inserirApos(deck.slides, slide, op.depois, (s) => idDeSlide(s.id));
        } else throw Error('Operação desconhecida.');
      } catch (error) {
        throw new Error(`Operação ${index + 1}: ${(error as Error).message}`, { cause: error });
      }
    }
    deck.slides = renumerar(deck.slides);
    const result = validar(deck);
    return result.ok ? { ok: true, deck } : { ok: false, erro: result.erros.join('\n') };
  } catch (error) {
    return { ok: false, erro: (error as Error).message };
  }
}

const iguais = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
type Delta = { d: Record<string, unknown>; unset: string[] };
function camposAlterados(a: object, b: object): Delta {
  const old = a as Record<string, unknown>,
    next = b as Record<string, unknown>;
  return {
    d: Object.fromEntries(
      Object.entries(next).filter(([key, value]) => value !== undefined && !iguais(value, old[key])),
    ),
    unset: Object.keys(old).filter((key) => old[key] !== undefined && next[key] === undefined),
  };
}
const houveMudanca = (delta: Delta) => Object.keys(delta.d).length || delta.unset.length;

/** Aparência: remoção de campo exige zerar antes de reaplicar. */
function diferenciarAparencia(s: string, antes: Block, depois: Block, ops: Operacao[]) {
  if (iguais(antes.aparencia, depois.aparencia)) return;
  const zerar: Operacao = { op: 'set-block', s, i: depois.id, d: { aparencia: null } };
  if (!depois.aparencia) {
    ops.push(zerar);
    return;
  }
  const removidas = antes.aparencia && Object.keys(antes.aparencia).some((key) => !(key in (depois.aparencia ?? {})));
  if (removidas) ops.push(zerar);
  ops.push({ op: 'set-block', s, i: depois.id, d: { aparencia: clone(depois.aparencia) } });
}

/** Blocos de mesma estrutura: dados e aparência, bloco a bloco. */
function diferenciarBlocos(s: string, previous: Slide, slide: Slide, ops: Operacao[]) {
  slide.blocks.forEach((block, n) => {
    const previousBlock = previous.blocks[n]!;
    const delta = camposAlterados(previousBlock.data, block.data);
    if (houveMudanca(delta)) ops.push({ op: 'set', s, i: block.id, ...delta });
    diferenciarAparencia(s, previousBlock, block, ops);
  });
}

/** Slide já existente com mesmos blocos/tipos: campos, grade e blocos. */
function diferenciarSlide(s: string, previous: Slide, slide: Slide, ops: Operacao[]) {
  const { blocks: _oldBlocks, grid: _oldGrid, id: _oldId, number: _oldNumber, ...oldData } = previous;
  const { blocks: _newBlocks, grid: _newGrid, id: _newId, number: _newNumber, ...newData } = slide;
  const delta = camposAlterados(oldData, newData);
  if (houveMudanca(delta)) ops.push({ op: 'set', s, ...delta });
  if (!iguais(previous.grid, slide.grid)) ops.push({ op: 'grid', s, g: clone(slide.grid) });
  diferenciarBlocos(s, previous, slide, ops);
}

/** Diff de registros estáveis. Texto editado envia só os campos alterados;
 * mudanças estruturais do slide usam replace-slide, sem reenviar outros slides. */
export function diferenciarDecks(before: Deck, after: Deck): Operacao[] {
  const ops: Operacao[] = [];
  const { slides: _a, ...headA } = before,
    { slides: _b, ...headB } = after;
  const header = camposAlterados(headA, headB);
  if (houveMudanca(header)) ops.push({ op: 'set', ...header });
  const original = new Map(before.slides.map((slide) => [slide.id, slide]));
  for (const slide of before.slides)
    if (!after.slides.some((next) => next.id === slide.id)) ops.push({ op: 'remove-slide', s: idDeSlide(slide.id) });
  const ordering = before.slides
    .filter((slide) => after.slides.some((next) => next.id === slide.id))
    .map((slide) => slide.id);
  for (const [index, slide] of after.slides.entries()) {
    const s = idDeSlide(slide.id),
      depois = index ? idDeSlide(after.slides[index - 1]!.id) : null;
    const previous = original.get(slide.id);
    if (!previous) {
      ops.push({ op: 'insert-slide', slide: clone(slide), depois });
      ordering.splice(index, 0, slide.id);
      continue;
    }
    const position = ordering.indexOf(slide.id);
    if (position !== index) {
      ops.push({ op: 'move-slide', s, depois });
      ordering.splice(position, 1);
      ordering.splice(index, 0, slide.id);
    }
    const structural = !iguais(
      previous.blocks.map((b) => [b.id, b.type]),
      slide.blocks.map((b) => [b.id, b.type]),
    );
    if (structural) {
      ops.push({ op: 'replace-slide', s, slide: clone(slide) });
      continue;
    }
    diferenciarSlide(s, previous, slide, ops);
  }
  return ops;
}
