/**
 * Pasta do computador (`showDirectoryPicker` + IndexedDB), portada de
 * `meutemplate/frontend/src/ui/pasta-local.mts`.
 *
 * Quando uma pasta local é escolhida em navegadores compatíveis (Chrome/Edge),
 * o editor espelha e sincroniza `<pasta>/<nome>/deck.ndjson` diretamente na pasta escolhida
 * do computador, junto com o pacote do agente (AGENTS.md, SKILL.md, nuwell.py e
 * deck.schema.json), além de permitir configurar o caminho da pasta no servidor local.
 */

import { externalizarImagens, persistirUrlsLocais } from './imagensExternas.ts';
import { ARQUIVOS_DO_AGENTE, conteudoDoArquivoDoAgente } from './pacoteAgente.ts';

const BANCO = 'nuwell-pasta-local';
const LOJA = 'handles';
const CHAVE = 'pasta-projetos';

export interface ArquivoLocalEscrita {
  write(dados: string | Blob | BufferSource): Promise<void>;
  close(): Promise<void>;
}

export interface HandleArquivoLocal {
  getFile(): Promise<File>;
  createWritable(): Promise<ArquivoLocalEscrita>;
}

export interface HandlePastaLocal {
  readonly name: string;
  getDirectoryHandle(nome: string, opcoes?: { create?: boolean }): Promise<HandlePastaLocal>;
  getFileHandle(nome: string, opcoes?: { create?: boolean }): Promise<HandleArquivoLocal>;
  removeEntry(nome: string, opcoes?: { recursive?: boolean }): Promise<void>;
  queryPermission?(opcoes: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(opcoes: { mode: 'readwrite' }): Promise<PermissionState>;
}

type JanelaComDirectoryPicker = typeof globalThis & {
  showDirectoryPicker?(opcoes?: { id?: string; mode?: 'readwrite'; startIn?: string }): Promise<HandlePastaLocal>;
};

export function suportaPastaLocal(): boolean {
  return typeof (globalThis as JanelaComDirectoryPicker).showDirectoryPicker === 'function';
}

function abrirBanco(): Promise<IDBDatabase> {
  return new Promise((resolver, rejeitar) => {
    const pedido = indexedDB.open(BANCO, 1);
    pedido.onupgradeneeded = () => { pedido.result.createObjectStore(LOJA); };
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => rejeitar(pedido.error);
  });
}

async function naLoja<T>(modo: IDBTransactionMode, acao: (loja: IDBObjectStore) => IDBRequest): Promise<T> {
  const banco = await abrirBanco();
  try {
    return await new Promise<T>((resolver, rejeitar) => {
      const pedido = acao(banco.transaction(LOJA, modo).objectStore(LOJA));
      pedido.onsuccess = () => resolver(pedido.result as T);
      pedido.onerror = () => rejeitar(pedido.error);
    });
  } finally {
    banco.close();
  }
}

async function verificarPermissao(handle: HandlePastaLocal, pedir = false): Promise<boolean> {
  const opcoes = { mode: 'readwrite' } as const;
  try {
    if ((await handle.queryPermission?.(opcoes)) === 'granted') return true;
    if (!pedir || !handle.requestPermission) return false;
    return (await handle.requestPermission(opcoes)) === 'granted';
  } catch {
    return false;
  }
}

class ControlePastaLocal {
  handle = $state<HandlePastaLocal | null>(null);
  permissaoConcedida = $state(false);
  suportado = $derived(suportaPastaLocal());

  /**
   * Fila única das escritas: duas gravações do mesmo arquivo em paralelo podem fechar
   * fora de ordem (a antiga, maior, vence). Cada operação espera a anterior terminar.
   */
  #fila: Promise<void> = Promise.resolve();

  #enfileirar(operacao: () => Promise<void>): Promise<void> {
    const vez = this.#fila.then(operacao);
    this.#fila = vez.catch(() => {});
    return vez;
  }

  get ativa(): boolean {
    return this.handle !== null;
  }

  get nome(): string {
    return this.handle ? `${this.handle.name}/` : '';
  }

  async restaurar(): Promise<void> {
    if (!suportaPastaLocal() || typeof indexedDB === 'undefined') return;
    try {
      const salvo = (await naLoja<HandlePastaLocal | undefined>('readonly', loja => loja.get(CHAVE))) ?? null;
      if (!salvo) return;
      this.handle = salvo;
      this.permissaoConcedida = await verificarPermissao(salvo, false);
    } catch {
      this.handle = null;
      this.permissaoConcedida = false;
    }
  }

  async escolher(): Promise<boolean> {
    const seletor = (globalThis as JanelaComDirectoryPicker).showDirectoryPicker;
    if (!seletor) return false;
    try {
      const escolhido = await seletor({ id: 'nuwell-projetos', mode: 'readwrite', startIn: 'documents' });
      const permitido = await verificarPermissao(escolhido, true);
      this.handle = escolhido;
      this.permissaoConcedida = permitido;
      try {
        await naLoja('readwrite', loja => loja.put(escolhido, CHAVE));
      } catch { /* sem IndexedDB */ }
      return permitido;
    } catch (erro) {
      // Abortar é o gesto normal de cancelar; qualquer outra falha do seletor
      // (segurança, permissão) só desliga a pasta local, sem quebrar o chamador.
      if ((erro as Error)?.name !== 'AbortError') console.warn('[nuwell:pasta-local] Falha ao escolher pasta:', erro);
      return false;
    }
  }

  async pedirPermissao(): Promise<boolean> {
    if (!this.handle) return false;
    const ok = await verificarPermissao(this.handle, true);
    this.permissaoConcedida = ok;
    return ok;
  }

  async voltarParaServidor(): Promise<void> {
    this.handle = null;
    this.permissaoConcedida = false;
    if (typeof indexedDB !== 'undefined') {
      try { await naLoja('readwrite', loja => loja.delete(CHAVE)); } catch { /* ignora */ }
    }
  }

  espelharDeck(nomeProjeto: string, texto: string): Promise<void> {
    return this.#enfileirar(() => this.#espelharDeck(nomeProjeto, texto));
  }

  /** Grava (ou substitui) um arquivo dentro de um diretório já aberto. */
  async #gravarArquivo(diretorio: HandlePastaLocal, arquivo: string, conteudo: string | Blob): Promise<void> {
    const destino = await diretorio.getFileHandle(arquivo, { create: true });
    const writer = await destino.createWritable();
    await writer.write(conteudo);
    await writer.close();
  }

  async #espelharDeck(nomeProjeto: string, texto: string): Promise<void> {
    if (!this.handle || !this.permissaoConcedida || !nomeProjeto) return;
    try {
      const projeto = await this.handle.getDirectoryHandle(nomeProjeto, { create: true });
      // Imagens locais (`data:`) vão para `imagens/<hash>` e o deck do disco guarda só a referência:
      // legível para o nuwell.py e para agentes, e sem MBs de base64 a cada autosave.
      const textoComReferencias = await persistirUrlsLocais(texto, async (arquivo, blob) => {
        const chave = `${nomeProjeto}/${arquivo}`;
        if (this.#imagensEspelhadas.has(chave)) return;
        const pastaImagens = await projeto.getDirectoryHandle('imagens', { create: true });
        await this.#gravarArquivo(pastaImagens, arquivo, blob);
        this.#imagensEspelhadas.add(chave);
      });
      const { texto: textoDoDisco, novas } = await externalizarImagens(textoComReferencias, (arquivo) =>
        this.#imagensEspelhadas.has(`${nomeProjeto}/${arquivo}`),
      );
      if (novas.length) {
        const pastaImagens = await projeto.getDirectoryHandle('imagens', { create: true });
        for (const imagem of novas) {
          try {
            await pastaImagens.getFileHandle(imagem.arquivo);
          } catch (erro) {
            if ((erro as DOMException)?.name !== 'NotFoundError') throw erro;
            await this.#gravarArquivo(
              pastaImagens,
              imagem.arquivo,
              new Blob([imagem.bytes as BlobPart], { type: imagem.tipo }),
            );
          }
          this.#imagensEspelhadas.add(`${nomeProjeto}/${imagem.arquivo}`);
        }
      }
      await this.#gravarArquivo(projeto, 'deck.ndjson', textoDoDisco);
      await this.#completarPacoteDoAgente(projeto, nomeProjeto);
    } catch (erro) {
      console.warn(`[nuwell:pasta-local] Falha ao espelhar "${nomeProjeto}/deck.ndjson":`, erro);
    }
  }

  /** `projeto/arquivo` das imagens já gravadas na pasta nesta sessão. */
  #imagensEspelhadas = new Set<string>();

  /** Projetos cujo pacote do agente já foi conferido nesta sessão (evita reler a pasta a cada autosave). */
  #pacoteConferido = new Set<string>();

  /**
   * Cria `AGENTS.md`, `SKILL.md`, `nuwell.py` e `deck.schema.json` ao lado do deck. Só cria o
   * que falta: arquivo que já existe (inclusive editado pelo usuário) nunca é sobrescrito.
   * Uma falha aqui não pode impedir o espelho do deck, que já foi gravado.
   */
  async #completarPacoteDoAgente(projeto: HandlePastaLocal, nomeProjeto: string): Promise<void> {
    if (this.#pacoteConferido.has(nomeProjeto)) return;
    try {
      for (const arquivo of ARQUIVOS_DO_AGENTE) {
        try {
          await projeto.getFileHandle(arquivo);
        } catch (erro) {
          if ((erro as DOMException)?.name !== 'NotFoundError') throw erro;
          await this.#gravarArquivo(projeto, arquivo, await conteudoDoArquivoDoAgente(arquivo, nomeProjeto));
        }
      }
      this.#pacoteConferido.add(nomeProjeto);
    } catch (erro) {
      console.warn(`[nuwell:pasta-local] Falha ao gravar o pacote do agente em "${nomeProjeto}":`, erro);
    }
  }

  espelharImagem(nomeProjeto: string, arquivo: string, blob: Blob): Promise<void> {
    return this.#enfileirar(() => this.#espelharImagem(nomeProjeto, arquivo, blob));
  }

  espelharAsset(nomeProjeto: string, pasta: 'imagens' | 'modelos', arquivo: string, blob: Blob): Promise<void> {
    return this.#enfileirar(() => this.#espelharImagem(nomeProjeto, arquivo, blob, pasta));
  }

  async #espelharImagem(nomeProjeto: string, arquivo: string, blob: Blob, pasta = 'imagens'): Promise<void> {
    if (!this.handle || !this.permissaoConcedida || !nomeProjeto) return;
    try {
      const projeto = await this.handle.getDirectoryHandle(nomeProjeto, { create: true });
      const destino = await projeto.getDirectoryHandle(pasta, { create: true });
      await this.#gravarArquivo(destino, arquivo, blob);
    } catch (erro) {
      console.warn(`[nuwell:pasta-local] Falha ao espelhar "${nomeProjeto}/imagens/${arquivo}":`, erro);
    }
  }

  removerProjetoLocal(nomeProjeto: string): Promise<void> {
    return this.#enfileirar(() => this.#removerProjetoLocal(nomeProjeto));
  }

  async #removerProjetoLocal(nomeProjeto: string): Promise<void> {
    if (!this.handle || !this.permissaoConcedida || !nomeProjeto) return;
    try {
      await this.handle.removeEntry(nomeProjeto, { recursive: true });
    } catch (erro) {
      if ((erro as DOMException)?.name !== 'NotFoundError') {
        console.warn(`[nuwell:pasta-local] Falha ao remover "${nomeProjeto}":`, erro);
      }
    }
  }
}

export const pastaLocal = new ControlePastaLocal();
