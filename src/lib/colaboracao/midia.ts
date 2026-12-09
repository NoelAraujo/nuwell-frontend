// Imagens `data:` não entram no documento da sala: vai só `sala-img:<sha256>`. O arquivo
// sobe à parte (com consentimento) e cada navegador remonta o próprio `data:`.
import { sha256 } from './sha256';

const REFERENCIA = 'sala-img:';
const QUADRO =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"%3E%3Crect width="4" height="3" fill="%23ccc"/%3E%3C/svg%3E#';

export interface Imagem {
  tipo: string;
  bytes: Uint8Array;
}

export class Midia {
  /** hash -> `data:` URL conhecida neste navegador. */
  readonly conhecidas = new Map<string, string>();
  /** hashes que o documento cita e que este navegador ainda não tem. */
  readonly faltando = new Set<string>();
  readonly #hashes = new Map<string, string>();

  paraSala = (valor: string): string => {
    if (valor.startsWith(QUADRO)) return valor.slice(QUADRO.length);
    const partes = /^data:(image\/[\w+.-]+);base64,(.*)$/s.exec(valor);
    if (!partes) return valor;
    let hash = this.#hashes.get(valor);
    if (!hash) {
      hash = sha256(Uint8Array.from(atob(partes[2]!), (c) => c.charCodeAt(0)));
      this.#hashes.set(valor, hash);
      this.conhecidas.set(hash, valor);
    }
    return REFERENCIA + hash;
  };

  daSala = (valor: string): string => {
    if (!valor.startsWith(REFERENCIA)) return valor;
    const hash = valor.slice(REFERENCIA.length);
    const dados = this.conhecidas.get(hash);
    if (dados) return dados;
    this.faltando.add(hash);
    return QUADRO + valor;
  };

  arquivo(hash: string): Imagem | null {
    const partes = /^data:([^;]+);base64,(.*)$/s.exec(this.conhecidas.get(hash) ?? '');
    if (!partes) return null;
    return { tipo: partes[1]!, bytes: Uint8Array.from(atob(partes[2]!), (c) => c.charCodeAt(0)) };
  }

  receber(hash: string, { tipo, bytes }: Imagem): void {
    let binario = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const url = `data:${tipo};base64,${btoa(binario)}`;
    this.conhecidas.set(hash, url);
    this.#hashes.set(url, hash);
    this.faltando.delete(hash);
  }

  /** Aplica `f` a todo texto de um valor JSON. */
  mapear<T>(valor: T, f: (texto: string) => string): T {
    if (typeof valor === 'string') return f(valor) as T;
    if (Array.isArray(valor)) return valor.map((item) => this.mapear(item, f)) as T;
    if (valor && typeof valor === 'object')
      return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, this.mapear(v, f)])) as T;
    return valor;
  }
}
