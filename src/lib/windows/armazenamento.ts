/**
 * A costura entre a memória das janelas e o navegador. É o ÚNICO arquivo do
 * projeto que toca `localStorage`/`sessionStorage` — `npm run check:janelas`
 * reprova qualquer outro.
 *
 * Toda operação é best-effort: navegador em modo restrito, cota cheia ou
 * `SecurityError` NÃO podem derrubar o editor. Falha de gravação só significa
 * que a janela abre no lugar padrão na próxima visita.
 */

export interface AreaDeArmazenamento {
  getItem(chave: string): string | null;
  setItem(chave: string, valor: string): void;
  removeItem(chave: string): void;
}

export interface Armazenamento {
  ler(chave: string): string | null;
  gravar(chave: string, valor: string): void;
  remover(chave: string): void;
}

/** Envolve uma área (ou a ausência dela) numa interface que nunca lança. */
export function criarArmazenamento(area: AreaDeArmazenamento | null | undefined): Armazenamento {
  return {
    ler: (chave) => {
      try {
        return area?.getItem(chave) ?? null;
      } catch {
        return null;
      }
    },
    gravar: (chave, valor) => {
      try {
        area?.setItem(chave, valor);
      } catch {
        /* cota cheia ou modo restrito: a janela segue funcionando sem memória */
      }
    },
    remover: (chave) => {
      try {
        area?.removeItem(chave);
      } catch {
        /* idem */
      }
    },
  };
}

/** A área global pedida, ou `null` se o navegador não expõe ou não deixa acessar. */
function areaGlobal(nome: 'localStorage' | 'sessionStorage'): AreaDeArmazenamento | null {
  try {
    return (globalThis as unknown as Record<string, AreaDeArmazenamento | undefined>)[nome] ?? null;
  } catch {
    return null;
  }
}

/** Preferência de geometria: sobrevive a fechar o navegador. */
export function armazenamentoLocal(): Armazenamento {
  return criarArmazenamento(areaGlobal('localStorage'));
}

/** Sessão da aba: sobrevive ao F5, morre quando a aba fecha. */
export function armazenamentoDeSessao(): Armazenamento {
  return criarArmazenamento(areaGlobal('sessionStorage'));
}

/** Dublê para teste e depuração: um `Map` no lugar do navegador. */
export function armazenamentoEmMemoria(
  inicial: Record<string, string> = {},
): Armazenamento & { dados: Map<string, string> } {
  const dados = new Map(Object.entries(inicial));
  return {
    dados,
    ler: (chave) => dados.get(chave) ?? null,
    gravar: (chave, valor) => {
      dados.set(chave, valor);
    },
    remover: (chave) => {
      dados.delete(chave);
    },
  };
}
