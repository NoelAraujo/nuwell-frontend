/**
 * SVGs já compilados, guardados no navegador para sobreviver ao recarregamento da página.
 * É só um atalho: qualquer falha (modo privado, cota cheia, banco indisponível) vira "não achei" e a figura compila.
 */

export interface ArmazemSvg {
  obter(chave: string): Promise<string | undefined>;
  /** Grava (ou renova o uso) e descarta as menos usadas além do limite. */
  guardar(chave: string, svg: string, limite: number): Promise<void>;
  limpar(): Promise<void>;
  medir(): Promise<{ itens: number; bytes: number }>;
}

const BANCO = 'nuwell-tikz';
const TABELA = 'svg';

function pedido<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function armazemIndexedDB(): ArmazemSvg {
  let banco: Promise<IDBDatabase> | undefined;
  const abrir = () =>
    (banco ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(BANCO, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(TABELA).createIndex('usado', 'usado');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Banco de figuras bloqueado.'));
    }).catch((erro) => {
      banco = undefined;
      throw erro;
    }));
  const tabela = async (modo: IDBTransactionMode) => (await abrir()).transaction(TABELA, modo).objectStore(TABELA);

  return {
    async obter(chave) {
      const salvo = await pedido<{ svg: string } | undefined>((await tabela('readonly')).get(chave));
      return salvo?.svg;
    },
    async guardar(chave, svg, limite) {
      const loja = await tabela('readwrite');
      await pedido(loja.put({ svg, usado: Date.now() }, chave));
      let excesso = (await pedido(loja.count())) - limite;
      if (excesso <= 0) return;
      await new Promise<void>((resolve, reject) => {
        const cursor = loja.index('usado').openKeyCursor();
        cursor.onerror = () => reject(cursor.error);
        cursor.onsuccess = () => {
          const atual = cursor.result;
          if (!atual || excesso-- <= 0) return resolve();
          loja.delete(atual.primaryKey);
          atual.continue();
        };
      });
    },
    async limpar() {
      await pedido((await tabela('readwrite')).clear());
    },
    async medir() {
      const salvos = await pedido<{ svg: string }[]>((await tabela('readonly')).getAll());
      return { itens: salvos.length, bytes: salvos.reduce((n, s) => n + s.svg.length, 0) };
    },
  };
}

export function criarCacheEmDisco(armazem: ArmazemSvg | null, limite = 400) {
  return {
    async obter(chave: string): Promise<string | null> {
      try {
        const svg = await armazem?.obter(chave);
        if (!svg) return null;
        // Renova o uso sem atrasar a figura.
        void armazem!.guardar(chave, svg, limite).catch(() => {});
        return svg;
      } catch {
        return null;
      }
    },
    async guardar(chave: string, svg: string): Promise<void> {
      try {
        await armazem?.guardar(chave, svg, limite);
      } catch {
        /* sem disco, fica só a memória */
      }
    },
    async limpar(): Promise<void> {
      try {
        await armazem?.limpar();
      } catch {
        /* idem */
      }
    },
    async medir(): Promise<{ itens: number; bytes: number }> {
      try {
        return (await armazem?.medir()) ?? { itens: 0, bytes: 0 };
      } catch {
        return { itens: 0, bytes: 0 };
      }
    },
  };
}

export const svgsEmDisco = criarCacheEmDisco(typeof indexedDB === 'undefined' ? null : armazemIndexedDB());
