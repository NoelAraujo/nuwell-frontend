/**
 * Persistência 100% no navegador via IndexedDB (`nuwell-workspace-db`).
 *
 * Funciona em Firefox, Chrome, Edge e Safari sem backend na nuvem e sem depender
 * da File System Access API (`showDirectoryPicker`). Implementa os mesmos contratos
 * da API do servidor local (`projetos/api.ts` e `workspace/api.ts`).
 */

import { abrir, paraNDJSON } from '../deck/ndjson.ts';
import { esquecerImagensDoProjeto, externalizarImagens, internalizarImagens, persistirUrlsLocais } from './imagensExternas.ts';
import {
  arquivoValido,
  assetValido,
  nomeValido,
  ROTA,
  slugDoTitulo,
  tipoDaImagem,
  tipoDoAsset,
  urlDoAsset,
  type PastaAsset,
  type ProjetoNoDisco,
  type ResumoDeProjeto,
} from '../deck/projetos.ts';
import type {
  WorkspaceCommand,
  WorkspacePresentation,
  WorkspaceProject,
  WorkspaceResult,
  WorkspaceSnapshot,
  WorkspaceStorage,
} from '../workspace/types';
import type { ListaDeProjetosComConfig, ResultadoDoSalvamento } from './api';

const NOME_BANCO = 'nuwell-workspace-db';
const VERSAO_BANCO = 2;
const STORE_META = 'meta';
const STORE_DECKS = 'decks';
const STORE_ASSETS = 'assets';
const STORE_ORIGENS = 'origens';
const CHAVE_WORKSPACE = 'workspace';
const LIMIAR_URLS_LOCAIS_EDITOR = 64 * 1024 * 1024;

export const PASTA_NAVEGADOR_ID = 'navegador';
export const PROJETO_GERAL_ID = 'geral';

export interface RegistroDeckNavegador {
  nome: string;
  titulo: string;
  texto: string;
  revisao: string;
  modificadoEm: string;
  slides: number;
}

export interface RegistroAssetNavegador {
  chave: string;
  projeto: string;
  pasta: PastaAsset;
  arquivo: string;
  tipo: string;
  blob: Blob;
}

/** Arquivo original do pacote importado (o equivalente ao diretório `origem/` do servidor). */
export interface RegistroOrigemNavegador {
  chave: string;
  projeto: string;
  caminho: string;
  tipo: string;
  blob: Blob;
}

export interface MetaWorkspaceNavegador {
  pastas: WorkspaceStorage[];
  projetos: WorkspaceProject[];
  pastaPadrao: string;
  vinculos: Record<string, { projetoId: string; pastaId: string }>;
}

export interface BackupWorkspacePayload {
  formato: 'nuwell-backup';
  versao: 1;
  exportadoEm: string;
  projetos: WorkspaceProject[];
  apresentacoes: Array<{
    id: string;
    titulo: string;
    projetoId: string;
    pastaId: string;
    texto: string;
    modificadoEm: string;
  }>;
}

export interface BackendBancoNavegador {
  lerMeta(): Promise<MetaWorkspaceNavegador | null>;
  gravarMeta(meta: MetaWorkspaceNavegador): Promise<void>;
  lerDeck(nome: string): Promise<RegistroDeckNavegador | null>;
  listarDecks(): Promise<RegistroDeckNavegador[]>;
  gravarDeck(deck: RegistroDeckNavegador): Promise<void>;
  excluirDeck(nome: string): Promise<void>;
  gravarAsset(asset: RegistroAssetNavegador): Promise<void>;
  lerAsset?(chave: string): Promise<RegistroAssetNavegador | null>;
  /** Assets de um projeto, sem cruzar com os demais (usado pelo autocomplete de mídia). */
  listarAssets?(projeto: string): Promise<RegistroAssetNavegador[]>;
  excluirAssetsDoProjeto(projeto: string): Promise<void>;
  gravarOrigem(origem: RegistroOrigemNavegador): Promise<void>;
  excluirOrigensDoProjeto(projeto: string): Promise<void>;
}

function hashTexto(texto: string): string {
  // FNV-1a 64-bit em duas metades de 32-bit: determinístico, síncrono e sem dependência de contexto seguro.
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}-${texto.length.toString(16)}`;
}

/** Caminho relativo de uma origem: nunca absoluto, nunca sai da pasta do projeto. */
function caminhoDeOrigemValido(caminho: string): string {
  const normalizado = caminho.replace(/\\/g, '/').replace(/^\.\//, '');
  if (
    !normalizado ||
    normalizado.startsWith('/') ||
    normalizado.split('/').some(segmento => !segmento || segmento === '..' || segmento === '.') ||
    /^[A-Za-z]:/.test(normalizado)
  ) {
    throw new Error(`Caminho de origem inválido: ${caminho}`);
  }
  return normalizado;
}

function metaInicial(): MetaWorkspaceNavegador {
  const pastaPadrao: WorkspaceStorage = {
    id: PASTA_NAVEGADOR_ID,
    nome: 'Navegador (IndexedDB)',
    caminho: `indexeddb://${NOME_BANCO}`,
    padrao: true,
  };
  const projetoPadrao: WorkspaceProject = {
    id: PROJETO_GERAL_ID,
    nome: 'Geral',
    pastaId: PASTA_NAVEGADOR_ID,
    caminho: `${pastaPadrao.caminho}/${PROJETO_GERAL_ID}`,
  };
  return {
    pastas: [pastaPadrao],
    projetos: [projetoPadrao],
    pastaPadrao: PASTA_NAVEGADOR_ID,
    vinculos: {},
  };
}

function deckEmBranco(titulo: string): string {
  return paraNDJSON({
    titulo: titulo.trim() || 'Nova apresentação',
    slides: [
      {
        id: 1,
        number: '01',
        category: '',
        footer: '',
        layout: 'stack',
        square: false,
        grid: { colunas: [1], linhas: [1], areas: [['.']] },
        blocks: [],
      },
    ],
  });
}

function resumirTextoDeck(nome: string, texto: string): { titulo: string; slides: number } {
  const aberto = abrir(texto);
  if (aberto.ok) {
    return {
      titulo: aberto.deck.titulo?.trim() || nome,
      slides: aberto.deck.slides.length,
    };
  }
  return { titulo: nome, slides: 0 };
}

function slugUnico(base: string, existentes: Set<string>): string {
  const raiz = slugDoTitulo(base);
  if (!existentes.has(raiz)) return raiz;
  let n = 2;
  while (existentes.has(`${raiz.slice(0, 54)}-${n}`)) n++;
  return `${raiz.slice(0, 54)}-${n}`;
}

function abrirBancoIndexedDB(): Promise<IDBDatabase> {
  return new Promise((resolver, rejeitar) => {
    const req = indexedDB.open(NOME_BANCO, VERSAO_BANCO);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META);
      if (!db.objectStoreNames.contains(STORE_DECKS)) db.createObjectStore(STORE_DECKS, { keyPath: 'nome' });
      if (!db.objectStoreNames.contains(STORE_ASSETS)) db.createObjectStore(STORE_ASSETS, { keyPath: 'chave' });
      if (!db.objectStoreNames.contains(STORE_ORIGENS)) db.createObjectStore(STORE_ORIGENS, { keyPath: 'chave' });
    };
    req.onsuccess = () => resolver(req.result);
    req.onerror = () => rejeitar(req.error ?? new Error('Não foi possível abrir o IndexedDB.'));
  });
}

async function transacaoIDB<T>(
  storeName: string,
  modo: IDBTransactionMode,
  exec: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await abrirBancoIndexedDB();
  try {
    return await new Promise<T>((resolver, rejeitar) => {
      const tx = db.transaction(storeName, modo);
      const req = exec(tx.objectStore(storeName));
      tx.oncomplete = () => resolver(req.result);
      tx.onabort = () => rejeitar(tx.error ?? new Error('Erro na transação do IndexedDB.'));
    });
  } finally {
    db.close();
  }
}

function criarBackendIndexedDB(): BackendBancoNavegador {
  return {
    async lerMeta() {
      return (await transacaoIDB<MetaWorkspaceNavegador | undefined>(STORE_META, 'readonly', s => s.get(CHAVE_WORKSPACE))) ?? null;
    },
    async gravarMeta(meta) {
      await transacaoIDB(STORE_META, 'readwrite', s => s.put(meta, CHAVE_WORKSPACE));
    },
    async lerDeck(nome) {
      return (await transacaoIDB<RegistroDeckNavegador | undefined>(STORE_DECKS, 'readonly', s => s.get(nome))) ?? null;
    },
    async listarDecks() {
      return (await transacaoIDB<RegistroDeckNavegador[]>(STORE_DECKS, 'readonly', s => s.getAll())) ?? [];
    },
    async gravarDeck(deck) {
      await transacaoIDB(STORE_DECKS, 'readwrite', s => s.put(deck));
    },
    async excluirDeck(nome) {
      await transacaoIDB(STORE_DECKS, 'readwrite', s => s.delete(nome));
    },
    async gravarAsset(asset) {
      await transacaoIDB(STORE_ASSETS, 'readwrite', s => s.put(asset));
    },
    async lerAsset(chave) {
      return (await transacaoIDB<RegistroAssetNavegador | undefined>(STORE_ASSETS, 'readonly', s => s.get(chave))) ?? null;
    },
    async listarAssets(projeto) {
      const prefixo = `${projeto}/`;
      const faixa = IDBKeyRange.bound(prefixo, `${prefixo}\uffff`);
      return (await transacaoIDB<RegistroAssetNavegador[]>(STORE_ASSETS, 'readonly', s => s.getAll(faixa))) ?? [];
    },
    async excluirAssetsDoProjeto(projeto) {
      // Só as chaves: `getAll()` trazia todos os blobs de todos os projetos para a memória.
      const prefixo = `${projeto}/`;
      const faixa = IDBKeyRange.bound(prefixo, `${prefixo}\uffff`);
      const chaves = (await transacaoIDB<IDBValidKey[]>(STORE_ASSETS, 'readonly', s => s.getAllKeys(faixa))) ?? [];
      for (const chave of chaves) await transacaoIDB(STORE_ASSETS, 'readwrite', s => s.delete(chave));
    },
    async gravarOrigem(origem) {
      await transacaoIDB(STORE_ORIGENS, 'readwrite', s => s.put(origem));
    },
    async excluirOrigensDoProjeto(projeto) {
      const todos = (await transacaoIDB<RegistroOrigemNavegador[]>(STORE_ORIGENS, 'readonly', s => s.getAll())) ?? [];
      const prefixo = `${projeto}/`;
      for (const item of todos) {
        if (item.chave.startsWith(prefixo)) {
          await transacaoIDB(STORE_ORIGENS, 'readwrite', s => s.delete(item.chave));
        }
      }
    },
  };
}

/** Backend em memória com a mesma semântica do IndexedDB (útil para testes no Node e fallback extremo). */
export function criarBackendMemoria(): BackendBancoNavegador {
  let meta: MetaWorkspaceNavegador | null = null;
  const decks = new Map<string, RegistroDeckNavegador>();
  const assets = new Map<string, RegistroAssetNavegador>();
  const origens = new Map<string, RegistroOrigemNavegador>();
  return {
    async lerMeta() { return meta ? structuredClone(meta) : null; },
    async gravarMeta(proximo) { meta = structuredClone(proximo); },
    async lerDeck(nome) { const d = decks.get(nome); return d ? { ...d } : null; },
    async listarDecks() { return [...decks.values()].map(d => ({ ...d })); },
    async gravarDeck(deck) { decks.set(deck.nome, { ...deck }); },
    async excluirDeck(nome) { decks.delete(nome); },
    async gravarAsset(asset) { assets.set(asset.chave, { ...asset }); },
    async lerAsset(chave) { const a = assets.get(chave); return a ? { ...a } : null; },
    async listarAssets(projeto) {
      const prefixo = `${projeto}/`;
      return [...assets.values()].filter(a => a.chave.startsWith(prefixo)).map(a => ({ ...a }));
    },
    async excluirAssetsDoProjeto(projeto) {
      const prefixo = `${projeto}/`;
      for (const chave of [...assets.keys()]) {
        if (chave.startsWith(prefixo)) assets.delete(chave);
      }
    },
    async gravarOrigem(origem) { origens.set(origem.chave, { ...origem }); },
    async excluirOrigensDoProjeto(projeto) {
      const prefixo = `${projeto}/`;
      for (const chave of [...origens.keys()]) {
        if (chave.startsWith(prefixo)) origens.delete(chave);
      }
    },
  };
}

/** Backend que guarda as imagens do deck como assets e devolve o texto com `data:` na leitura. */
export interface BackendComImagensExternas extends BackendBancoNavegador {
  /** O registro como está guardado (referências `imagens/<hash>`), sem embutir as imagens. */
  lerDeckBruto(nome: string): Promise<RegistroDeckNavegador | null>;
}

function comImagensExternas(base: BackendBancoNavegador): BackendComImagensExternas {
  /** Arquivos já gravados nesta sessão (`projeto/arquivo`): evita regravar a cada autosave. */
  const gravadas = new Set<string>();
  const lerAsset = base.lerAsset?.bind(base);
  return {
    ...base,
    lerDeckBruto: (nome) => base.lerDeck(nome),
    async lerDeck(nome) {
      const deck = await base.lerDeck(nome);
      if (!deck || !lerAsset) return deck;
      const texto = await internalizarImagens(nome, deck.texto, async (arquivo) => {
        const asset = await lerAsset(`${nome}/imagens/${arquivo}`);
        return asset?.blob ?? null;
      });
      return texto === deck.texto ? deck : { ...deck, texto };
    },
    async gravarDeck(deck) {
      const { texto, novas } = await externalizarImagens(deck.texto, (arquivo) =>
        gravadas.has(`${deck.nome}/${arquivo}`),
      );
      // Assets antes do deck: uma queda no meio deixa arquivo sobrando, nunca referência solta.
      for (const imagem of novas) {
        await base.gravarAsset({
          chave: `${deck.nome}/imagens/${imagem.arquivo}`,
          projeto: deck.nome,
          pasta: 'imagens',
          arquivo: imagem.arquivo,
          tipo: imagem.tipo,
          blob: new Blob([imagem.bytes as BlobPart], { type: imagem.tipo }),
        });
        gravadas.add(`${deck.nome}/${imagem.arquivo}`);
      }
      await base.gravarDeck(texto === deck.texto ? deck : { ...deck, texto });
    },
    async excluirAssetsDoProjeto(projeto) {
      await base.excluirAssetsDoProjeto(projeto);
      esquecerImagensDoProjeto(projeto);
      for (const chave of [...gravadas]) if (chave.startsWith(`${projeto}/`)) gravadas.delete(chave);
    },
  };
}

function blobParaDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolver, rejeitar) => {
    const reader = new FileReader();
    reader.onload = () => resolver(String(reader.result ?? ''));
    reader.onerror = () => rejeitar(reader.error ?? new Error('Não foi possível ler o arquivo.'));
    reader.readAsDataURL(blob);
  });
}

export class BancoNavegador {
  #backend: BackendComImagensExternas;

  constructor(backend?: BackendBancoNavegador) {
    this.#backend = comImagensExternas(
      backend ?? (typeof indexedDB !== 'undefined' ? criarBackendIndexedDB() : criarBackendMemoria()),
    );
  }

  async #garantirMeta(): Promise<MetaWorkspaceNavegador> {
    const atual = await this.#backend.lerMeta();
    if (atual && atual.pastas.length > 0 && atual.projetos.length > 0) {
      return atual;
    }
    const inicial = metaInicial();
    await this.#backend.gravarMeta(inicial);
    return inicial;
  }

  async #montarSnapshot(): Promise<WorkspaceSnapshot> {
    const meta = await this.#garantirMeta();
    const decks = await this.#backend.listarDecks();
    const pastaPadrao = meta.pastaPadrao || meta.pastas[0]?.id || PASTA_NAVEGADOR_ID;
    const projetoFallback = meta.projetos[0]?.id || PROJETO_GERAL_ID;
    const pastaPorId = new Map(meta.pastas.map(p => [p.id, p]));
    const projetoPorId = new Map(meta.projetos.map(p => [p.id, p]));

    const apresentacoes: WorkspacePresentation[] = decks
      .map(deck => {
        const vinculo = meta.vinculos[deck.nome];
        const projetoId = vinculo && projetoPorId.has(vinculo.projetoId) ? vinculo.projetoId : projetoFallback;
        const proj = projetoPorId.get(projetoId);
        const pastaId = (vinculo && pastaPorId.has(vinculo.pastaId) ? vinculo.pastaId : proj?.pastaId) || pastaPadrao;
        const pasta = pastaPorId.get(pastaId) ?? meta.pastas[0];
        return {
          id: deck.nome,
          titulo: deck.titulo || deck.nome,
          projetoId,
          pastaId,
          caminho: `${pasta?.caminho ?? `indexeddb://${NOME_BANCO}`}/${deck.nome}/deck.ndjson`,
          slides: deck.slides,
          modificadoEm: deck.modificadoEm,
          revisao: deck.revisao,
        };
      })
      .sort((a, b) => b.modificadoEm.localeCompare(a.modificadoEm));

    return {
      pastas: meta.pastas.map(p => ({ ...p, padrao: p.id === pastaPadrao })),
      projetos: meta.projetos,
      apresentacoes,
      pastaPadrao,
    };
  }

  async listarProjetos(): Promise<ResumoDeProjeto[]> {
    const decks = await this.#backend.listarDecks();
    return decks
      .map(d => ({ nome: d.nome, titulo: d.titulo, revisao: d.revisao, modificadoEm: d.modificadoEm }))
      .sort((a, b) => b.modificadoEm.localeCompare(a.modificadoEm));
  }

  async listarProjetosComConfig(): Promise<ListaDeProjetosComConfig> {
    const projetos = await this.listarProjetos();
    return {
      projetos,
      pasta: `indexeddb://${NOME_BANCO}`,
      pastaPadrao: `indexeddb://${NOME_BANCO}`,
      customizada: false,
    };
  }

  async lerProjeto(nome: string): Promise<ProjetoNoDisco | null> {
    if (!nomeValido(nome)) return null;
    const deck = await this.#backend.lerDeck(nome);
    if (!deck) return null;
    return { nome: deck.nome, revisao: deck.revisao, texto: deck.texto };
  }

  /** Abre decks com mídias grandes sem reconstruir todo o Base64 para o editor. */
  async lerProjetoParaEditor(nome: string): Promise<ProjetoNoDisco | null> {
    if (!nomeValido(nome)) return null;
    const deck = await this.#backend.lerDeckBruto(nome);
    if (!deck) return null;
    if (!deck.texto.includes('imagens/') || typeof URL.createObjectURL !== 'function') {
      return this.lerProjeto(nome);
    }
    const registros = (await this.#backend.listarAssets?.(nome))?.filter((asset) => asset.pasta === 'imagens') ?? [];
    // Base64 e parsing do deck criam várias cópias do volume de imagens.
    if (registros.reduce((total, asset) => total + asset.blob.size, 0) < LIMIAR_URLS_LOCAIS_EDITOR) {
      return this.lerProjeto(nome);
    }
    const imagens = new Map(registros.map(({ arquivo, blob }) => [arquivo, blob]));
    const texto = await internalizarImagens(nome, deck.texto, async (arquivo) => imagens.get(arquivo) ?? null, true);
    return { nome: deck.nome, revisao: deck.revisao, texto };
  }

  async salvarProjeto(nome: string, texto: string, revisao: string | null): Promise<ResultadoDoSalvamento> {
    if (!nomeValido(nome)) {
      return { ok: false, conflito: false, erro: `Nome de projeto inválido: "${nome}".`, revisao: null };
    }
    const existente = await this.#backend.lerDeckBruto(nome);
    if (revisao !== null && existente && existente.revisao !== revisao) {
      return {
        ok: false,
        conflito: true,
        erro: 'O projeto foi alterado por outra aba.',
        revisao: existente.revisao,
      };
    }
    texto = await persistirUrlsLocais(texto, async (arquivo, blob, origem) => {
      if (origem !== nome) await this.gravarImagem(nome, arquivo, blob);
    });
    const novaRevisao = hashTexto(texto);
    const resumo = resumirTextoDeck(nome, texto);
    const modificadoEm = new Date().toISOString();
    await this.#backend.gravarDeck({
      nome,
      titulo: resumo.titulo,
      texto,
      revisao: novaRevisao,
      modificadoEm,
      slides: resumo.slides,
    });
    const meta = await this.#garantirMeta();
    if (!meta.vinculos[nome]) {
      const proj = meta.projetos[0];
      meta.vinculos[nome] = {
        projetoId: proj?.id ?? PROJETO_GERAL_ID,
        pastaId: proj?.pastaId ?? meta.pastaPadrao ?? PASTA_NAVEGADOR_ID,
      };
      await this.#backend.gravarMeta(meta);
    }
    return { ok: true, revisao: novaRevisao };
  }

  async excluirProjeto(nome: string): Promise<{ ok: true } | { ok: false; erro: string }> {
    await this.#backend.excluirDeck(nome);
    await this.#backend.excluirAssetsDoProjeto(nome);
    await this.#backend.excluirOrigensDoProjeto(nome);
    const meta = await this.#garantirMeta();
    if (meta.vinculos[nome]) {
      delete meta.vinculos[nome];
      await this.#backend.gravarMeta(meta);
    }
    return { ok: true };
  }

  async renomearProjeto(
    nome: string,
    novoNome: string,
  ): Promise<{ ok: true; nome: string; revisao: string; texto: string } | { ok: false; erro: string }> {
    const slug = slugDoTitulo(novoNome);
    if (!nomeValido(slug)) return { ok: false, erro: 'Nome de projeto inválido.' };
    const atual = await this.#backend.lerDeck(nome);
    if (!atual) return { ok: false, erro: `Projeto "${nome}" não encontrado.` };
    if (slug !== nome && (await this.#backend.lerDeckBruto(slug))) {
      return { ok: false, erro: `Já existe uma apresentação com o identificador "${slug}".` };
    }
    let texto = atual.texto;
    if (slug !== nome) {
      const prefixo = `${ROTA}/${nome}/videos/`;
      const prefixoNovo = `${ROTA}/${slug}/videos/`;
      await this.#copiarVideos(nome, slug, texto);
      texto = texto.replaceAll(prefixo, prefixoNovo);
    }
    const modificadoEm = new Date().toISOString();
    const novoDeck: RegistroDeckNavegador = {
      ...atual,
      nome: slug,
      modificadoEm,
      texto,
      revisao: texto === atual.texto ? atual.revisao : hashTexto(texto),
    };
    await this.#backend.gravarDeck(novoDeck);
    if (slug !== nome) {
      await this.#backend.excluirDeck(nome);
      // O deck novo já regravou as imagens como assets de `slug`; as do nome antigo ficariam órfãs.
      await this.#backend.excluirAssetsDoProjeto(nome);
      const meta = await this.#garantirMeta();
      if (meta.vinculos[nome]) {
        meta.vinculos[slug] = meta.vinculos[nome];
        delete meta.vinculos[nome];
        await this.#backend.gravarMeta(meta);
      }
    }
    return { ok: true, nome: slug, revisao: novoDeck.revisao, texto: novoDeck.texto };
  }

  async #copiarVideos(origem: string, destino: string, texto: string): Promise<void> {
    if (!texto.includes('videos/')) return;
    const assets = await this.#backend.listarAssets?.(origem) ?? [];
    for (const video of assets) {
      if (video.pasta !== 'videos' || !texto.includes(`videos/${video.arquivo}`)) continue;
      await this.#backend.gravarAsset({
        ...video,
        projeto: destino,
        chave: `${destino}/videos/${video.arquivo}`,
      });
    }
  }

  async salvarAsset(
    projeto: string,
    pasta: PastaAsset,
    arquivo: string,
    blob: Blob,
    progresso?: (fracao: number) => void,
  ): Promise<string> {
    progresso?.(0.25);
    const tipo = pasta === 'imagens' ? (blob.type || 'image/png') : tipoDoAsset(pasta, arquivo)!;
    await this.#backend.gravarAsset({
      chave: `${projeto}/${pasta}/${arquivo}`,
      projeto,
      pasta,
      arquivo,
      tipo,
      blob,
    });
    if (pasta === 'videos') {
      progresso?.(1);
      return urlDoAsset(projeto, pasta, arquivo);
    }
    progresso?.(0.85);
    let url: string;
    if (pasta === 'imagens' && typeof FileReader !== 'undefined') {
      // Data URL sobrevive a reload, modo apresentação e exportação .ndjson sem servidor.
      url = await blobParaDataUrl(blob);
    } else if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      url = URL.createObjectURL(blob);
    } else {
      url = `indexeddb://${NOME_BANCO}/${projeto}/${pasta}/${arquivo}`;
    }
    progresso?.(1);
    return url;
  }

  /** O binário de um asset do projeto (imagem ou modelo), ou `null` quando não existe. */
  async lerAsset(projeto: string, pasta: PastaAsset, arquivo: string): Promise<Blob | null> {
    if (!nomeValido(projeto) || !assetValido(pasta, arquivo)) return null;
    return (await this.#backend.lerAsset?.(`${projeto}/${pasta}/${arquivo}`))?.blob ?? null;
  }

  /** O binário de uma imagem do projeto, ou `null` quando não existe. */
  async lerImagem(projeto: string, arquivo: string): Promise<Blob | null> {
    if (!nomeValido(projeto) || !assetValido('imagens', arquivo)) return null;
    return (await this.#backend.lerAsset?.(`${projeto}/imagens/${arquivo}`))?.blob ?? null;
  }

  /** Lista os assets já gravados do projeto com uma URL de leitura para cada um. */
  async listarAssets(projeto: string): Promise<Array<{ pasta: 'imagens' | 'modelos'; arquivo: string; url: string }>> {
    if (!nomeValido(projeto)) return [];
    const registros = (await this.#backend.listarAssets?.(projeto)) ?? [];
    const saida: Array<{ pasta: 'imagens' | 'modelos'; arquivo: string; url: string }> = [];
    for (const registro of registros) {
      if (!assetValido(registro.pasta, registro.arquivo)) continue;
      let url: string;
      if (registro.pasta === 'videos') continue;
      if (registro.pasta === 'imagens' && typeof FileReader !== 'undefined') {
        url = await blobParaDataUrl(registro.blob);
      } else if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        url = URL.createObjectURL(registro.blob);
      } else {
        url = `indexeddb://${NOME_BANCO}/${projeto}/${registro.pasta}/${registro.arquivo}`;
      }
      saida.push({ pasta: registro.pasta, arquivo: registro.arquivo, url });
    }
    return saida.sort(
      (a, b) => a.pasta.localeCompare(b.pasta) || a.arquivo.localeCompare(b.arquivo, undefined, { numeric: true }),
    );
  }

  /**
   * Grava o binário referenciado pelo deck importado sem gerar URL de leitura.
   */
  async gravarImagem(projeto: string, arquivo: string, blob: Blob): Promise<void> {
    if (!nomeValido(projeto)) throw new Error('Nome de projeto inválido.');
    if (!arquivoValido(arquivo)) throw new Error(`Arquivo de imagem inválido: ${arquivo}.`);
    const tipo = tipoDaImagem(arquivo) ?? blob.type ?? 'image/png';
    await this.#backend.gravarAsset({
      chave: `${projeto}/imagens/${arquivo}`,
      projeto,
      pasta: 'imagens',
      arquivo,
      tipo,
      blob,
    });
  }

  /** Grava um arquivo original do pacote em `origem/` (nunca sai da pasta do projeto). */
  async gravarOrigem(projeto: string, caminho: string, blob: Blob): Promise<void> {
    if (!nomeValido(projeto)) throw new Error('Nome de projeto inválido.');
    const limpo = caminhoDeOrigemValido(caminho);
    await this.#backend.gravarOrigem({
      chave: `${projeto}/origem/${limpo}`,
      projeto,
      caminho: limpo,
      tipo: blob.type || 'application/octet-stream',
      blob,
    });
  }

  async loadWorkspace(): Promise<WorkspaceSnapshot> {
    return this.#montarSnapshot();
  }

  async workspaceCommand(comando: WorkspaceCommand): Promise<WorkspaceResult> {
    const meta = await this.#garantirMeta();
    let idRetornado: string | undefined;

    switch (comando.acao) {
      case 'criar-projeto': {
        const nome = comando.nome.trim();
        if (!nome) throw new Error('Informe o nome do projeto.');
        const idsExistentes = new Set(meta.projetos.map(p => p.id));
        const id = slugUnico(nome, idsExistentes);
        const pastaId = meta.pastas.some(p => p.id === comando.pastaId) ? comando.pastaId : meta.pastaPadrao;
        const pasta = meta.pastas.find(p => p.id === pastaId) ?? meta.pastas[0];
        meta.projetos.push({
          id,
          nome,
          pastaId,
          caminho: `${pasta?.caminho ?? `indexeddb://${NOME_BANCO}`}/${id}`,
        });
        await this.#backend.gravarMeta(meta);
        idRetornado = id;
        break;
      }

      case 'renomear-projeto': {
        const proj = meta.projetos.find(p => p.id === comando.id);
        if (!proj) throw new Error('Projeto não encontrado.');
        const nome = comando.nome.trim();
        if (!nome) throw new Error('Informe o novo nome do projeto.');
        proj.nome = nome;
        await this.#backend.gravarMeta(meta);
        idRetornado = proj.id;
        break;
      }

      case 'excluir-projeto': {
        if (meta.projetos.length <= 1) {
          throw new Error('Mantenha pelo menos um projeto no espaço de trabalho.');
        }
        const idx = meta.projetos.findIndex(p => p.id === comando.id);
        if (idx < 0) throw new Error('Projeto não encontrado.');
        meta.projetos.splice(idx, 1);
        const fallback = meta.projetos[0]!;
        for (const [deckId, vinc] of Object.entries(meta.vinculos)) {
          if (vinc.projetoId === comando.id) {
            meta.vinculos[deckId] = { projetoId: fallback.id, pastaId: fallback.pastaId };
          }
        }
        await this.#backend.gravarMeta(meta);
        break;
      }

      case 'mover-projeto': {
        const proj = meta.projetos.find(p => p.id === comando.id);
        if (!proj) throw new Error('Projeto não encontrado.');
        const pasta = meta.pastas.find(p => p.id === comando.pastaId);
        if (!pasta) throw new Error('Pasta de armazenamento não encontrada.');
        proj.pastaId = pasta.id;
        proj.caminho = `${pasta.caminho}/${proj.id}`;
        await this.#backend.gravarMeta(meta);
        idRetornado = proj.id;
        break;
      }

      case 'adicionar-pasta': {
        const nome = comando.nome.trim();
        const caminho = comando.caminho.trim();
        if (!nome || !caminho) throw new Error('Informe o nome e o caminho da pasta.');
        const ids = new Set(meta.pastas.map(p => p.id));
        const id = slugUnico(nome, ids);
        meta.pastas.push({ id, nome, caminho, padrao: false });
        await this.#backend.gravarMeta(meta);
        idRetornado = id;
        break;
      }

      case 'pasta-padrao': {
        if (!meta.pastas.some(p => p.id === comando.id)) throw new Error('Pasta não encontrada.');
        meta.pastaPadrao = comando.id;
        meta.pastas = meta.pastas.map(p => ({ ...p, padrao: p.id === comando.id }));
        await this.#backend.gravarMeta(meta);
        idRetornado = comando.id;
        break;
      }

      case 'criar-apresentacao': {
        const titulo = comando.titulo.trim() || 'Nova apresentação';
        const decks = await this.#backend.listarDecks();
        const existentes = new Set(decks.map(d => d.nome));
        const id = slugUnico(titulo, existentes);
        let texto = comando.texto ?? '';
        if (!texto && comando.origemId) {
          const orig = await this.#backend.lerDeck(comando.origemId);
          if (orig) {
            const aberto = abrir(orig.texto);
            if (aberto.ok) {
              aberto.deck.titulo = titulo;
              texto = paraNDJSON(aberto.deck);
            } else {
              texto = orig.texto;
            }
            await this.#copiarVideos(comando.origemId, id, texto);
            texto = texto.replaceAll(`${ROTA}/${comando.origemId}/videos/`, `${ROTA}/${id}/videos/`);
          }
        }
        if (!texto) {
          texto = deckEmBranco(titulo);
        } else {
          const aberto = abrir(texto);
          if (aberto.ok && titulo && aberto.deck.titulo !== titulo) {
            aberto.deck.titulo = titulo;
            texto = paraNDJSON(aberto.deck);
          }
        }
        const projetoId = meta.projetos.some(p => p.id === comando.projetoId)
          ? comando.projetoId
          : (meta.projetos[0]?.id ?? PROJETO_GERAL_ID);
        const proj = meta.projetos.find(p => p.id === projetoId);
        const pastaId = (comando.pastaId && meta.pastas.some(p => p.id === comando.pastaId) ? comando.pastaId : proj?.pastaId)
          ?? meta.pastaPadrao;
        meta.vinculos[id] = { projetoId, pastaId };
        await this.#backend.gravarMeta(meta);
        const salvo = await this.salvarProjeto(id, texto, null);
        if (!salvo.ok) throw new Error(salvo.erro);
        idRetornado = id;
        break;
      }

      case 'renomear-apresentacao': {
        // Só o título muda: o texto guardado (com as referências de imagem) segue como está.
        const deck = await this.#backend.lerDeckBruto(comando.id);
        if (!deck) throw new Error('Apresentação não encontrada.');
        const novoTitulo = comando.titulo.trim();
        if (!novoTitulo) throw new Error('Informe o novo título.');
        let textoAtualizado = deck.texto;
        const aberto = abrir(deck.texto);
        if (aberto.ok) {
          aberto.deck.titulo = novoTitulo;
          textoAtualizado = paraNDJSON(aberto.deck);
        }
        await this.#backend.gravarDeck({
          ...deck,
          titulo: novoTitulo,
          texto: textoAtualizado,
          revisao: hashTexto(textoAtualizado),
          modificadoEm: new Date().toISOString(),
        });
        idRetornado = deck.nome;
        break;
      }

      case 'excluir-apresentacao': {
        await this.excluirProjeto(comando.id);
        idRetornado = comando.id;
        break;
      }

      case 'mover-apresentacao': {
        const deck = await this.#backend.lerDeckBruto(comando.id);
        if (!deck) throw new Error('Apresentação não encontrada.');
        const atual = meta.vinculos[comando.id] ?? {
          projetoId: meta.projetos[0]?.id ?? PROJETO_GERAL_ID,
          pastaId: meta.pastaPadrao,
        };
        const projetoId = comando.projetoId && meta.projetos.some(p => p.id === comando.projetoId)
          ? comando.projetoId
          : atual.projetoId;
        const proj = meta.projetos.find(p => p.id === projetoId);
        const pastaId = comando.pastaId && meta.pastas.some(p => p.id === comando.pastaId)
          ? comando.pastaId
          : (proj?.pastaId ?? atual.pastaId);
        meta.vinculos[comando.id] = { projetoId, pastaId };
        await this.#backend.gravarMeta(meta);
        idRetornado = comando.id;
        break;
      }

      case 'adotar-apresentacao': {
        const projetoId = meta.projetos.some(p => p.id === comando.projetoId)
          ? comando.projetoId
          : (meta.projetos[0]?.id ?? PROJETO_GERAL_ID);
        const proj = meta.projetos.find(p => p.id === projetoId);
        const pastaId = comando.pastaId && meta.pastas.some(p => p.id === comando.pastaId)
          ? comando.pastaId
          : (proj?.pastaId ?? meta.pastaPadrao);
        meta.vinculos[comando.id] = { projetoId, pastaId };
        await this.#backend.gravarMeta(meta);
        idRetornado = comando.id;
        break;
      }
    }

    return {
      workspace: await this.#montarSnapshot(),
      ...(idRetornado ? { id: idRetornado } : {}),
    };
  }
}

export const bancoNavegador = new BancoNavegador();
