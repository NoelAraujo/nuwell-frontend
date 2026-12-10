// A cópia de cada pessoa: o documento Yjs do grupo, o deck no fim da última sessão e o
// histórico de sessões. Fica no navegador e dentro do `.nuwell.zip`, em `colaboracao/`.
import * as Y from 'yjs';
import { abrirDocumento, type Deck } from '../deck/ndjson';
import type { Block } from '../types';
import { canonico, escrever, idsAleatorios, lerDeck, type Contexto } from './documento';
import { sha256 } from './sha256';

export interface RegistroDeSessao {
  numero: number;
  data: string;
  hash: string;
  apelidos: string[];
}

export interface Copia {
  grupoId: string;
  estado: Uint8Array;
  base: Deck;
  sessoes: RegistroDeSessao[];
}

/** Hash igual = conteúdo igual. Preferências de exibição não contam. */
export function hashDoDeck(deck: Deck): string {
  const { config: _, ...conteudo } = normalizar(deck);
  return sha256(new TextEncoder().encode(canonico(conteudo)));
}

/** A forma que o deck toma ao passar pelo arquivo: compara sem diferenças de escrita. */
export function normalizar(deck: Deck): Deck {
  const lido = abrirDocumento(deck);
  return lido.ok ? lido.deck : deck;
}

export function documentoDoEstado(estado: Uint8Array): Y.Doc {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, estado);
  return doc;
}

/**
 * Aplica sobre o estado gravado o que a pessoa mudou sozinha (de `base` para o deck
 * atual). Nunca recria o documento a partir do JSON, o que duplicaria o texto.
 */
export function prepararDocumento(copia: Copia, atual: Deck, ctx: Contexto): { doc: Y.Doc; deck: Deck } {
  const doc = documentoDoEstado(copia.estado);
  const antes = normalizar(copia.base);
  const meu = normalizar(atual);
  // As imagens deste computador ficam conhecidas: sem isso, ao ler o documento
  // elas voltariam como o quadro cinza de "ainda não chegou".
  ctx.midia.mapear([antes, meu], ctx.midia.paraSala);
  const renomeado = idsAleatorios(doc, antes, meu) ?? meu;
  doc.transact(() => escrever(doc, antes, renomeado, ctx));
  return { doc, deck: lerDeck(doc, renomeado, ctx) };
}

export interface Conflito {
  slideId: number;
  blocoId: string;
  base?: Block;
  meu?: Block;
  sala?: Block;
}

const blocos = (deck: Deck) =>
  new Map(deck.slides.flatMap((s) => s.blocks.map((b) => [`${s.id}/${b.id}`, b] as const)));

/** Blocos que os dois lados mudaram (ou um excluiu e o outro editou) desde a base. */
export function conflitos(base: Deck, meu: Deck, sala: Deck): Conflito[] {
  const [a, b, c] = [base, meu, sala].map((d) => blocos(normalizar(d))) as [
    Map<string, Block>,
    Map<string, Block>,
    Map<string, Block>,
  ];
  const saida: Conflito[] = [];
  for (const [chave, original] of a) {
    const x = b.get(chave);
    const y = c.get(chave);
    const [de, xx, yy] = [original, x, y].map(canonico);
    if (xx === de || yy === de || xx === yy) continue;
    const [slideId, blocoId] = chave.split('/') as [string, string];
    saida.push({ slideId: Number(slideId), blocoId, base: original, meu: x, sala: y });
  }
  return saida;
}

/** O deck com a versão escolhida do bloco (ou sem ele, se aquele lado o excluiu). */
export function comEscolha(deck: Deck, conflito: Conflito, lado: 'meu' | 'sala'): Deck {
  const escolhido = conflito[lado];
  return {
    ...deck,
    slides: deck.slides.map((slide) => {
      if (slide.id !== conflito.slideId) return slide;
      const existe = slide.blocks.some((b) => b.id === conflito.blocoId);
      if (!escolhido) {
        return {
          ...slide,
          blocks: slide.blocks.filter((b) => b.id !== conflito.blocoId),
          grid: {
            ...slide.grid,
            areas: slide.grid.areas.map((l) => l.map((n) => (n === conflito.blocoId ? '.' : n))),
          },
        };
      }
      if (existe) return { ...slide, blocks: slide.blocks.map((b) => (b.id === conflito.blocoId ? escolhido : b)) };
      return {
        ...slide,
        blocks: [...slide.blocks, escolhido],
        grid: {
          ...slide.grid,
          linhas: [...slide.grid.linhas, 1],
          areas: [...slide.grid.areas, slide.grid.colunas.map(() => escolhido.id)],
        },
      };
    }),
  };
}

// --- no navegador -------------------------------------------------------------

function banco(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const pedido = indexedDB.open('nuwell-colab', 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore('copias');
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

async function operar<T>(modo: IDBTransactionMode, acao: (loja: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await banco();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transacao = db.transaction('copias', modo);
      const pedido = acao(transacao.objectStore('copias'));
      transacao.oncomplete = () => resolve(pedido.result);
      transacao.onerror = () => reject(transacao.error);
    });
  } finally {
    db.close();
  }
}

export const gravarCopia = (projeto: string, copia: Copia) =>
  operar('readwrite', (loja) => loja.put(copia, projeto)).then(() => {});
export const lerCopia = (projeto: string) =>
  operar<Copia | undefined>('readonly', (loja) => loja.get(projeto) as IDBRequest<Copia | undefined>);

// --- no pacote ----------------------------------------------------------------

const texto = new TextEncoder();
const ler = <T>(bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes)) as T;

export function arquivosDaCopia(copia: Copia): Record<string, Uint8Array> {
  const { grupoId, sessoes, base, estado } = copia;
  return {
    'colaboracao/meta.json': texto.encode(JSON.stringify({ grupoId, sessoes, hash: hashDoDeck(base) }, null, 2)),
    'colaboracao/base.json': texto.encode(JSON.stringify(base)),
    'colaboracao/estado.yjs': estado,
  };
}

export function copiaDosArquivos(arquivos: Record<string, Uint8Array>): Copia | null {
  const meta = arquivos['colaboracao/meta.json'];
  const base = arquivos['colaboracao/base.json'];
  const estado = arquivos['colaboracao/estado.yjs'];
  if (!meta || !base || !estado) return null;
  try {
    const { grupoId, sessoes } = ler<Pick<Copia, 'grupoId' | 'sessoes'>>(meta);
    documentoDoEstado(estado).destroy();
    return { grupoId, sessoes, base: ler<Deck>(base), estado };
  } catch {
    return null;
  }
}
