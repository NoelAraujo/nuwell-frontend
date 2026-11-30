import type { PreparedTikzSource } from './source.ts';
import type { Camera, Figura } from './proprio/modelo.ts';

/** Cache limitado. Os consumidores decidem como copiar/liberar o valor armazenado. */
export class CacheLru<T> {
  private readonly entradas = new Map<string, T>();

  private readonly limite: number;
  private readonly liberar?: (valor: T) => void;

  constructor(limite = 40, liberar?: (valor: T) => void) {
    if (!Number.isInteger(limite) || limite < 1) throw new Error('Limite de cache inválido.');
    this.limite = limite;
    this.liberar = liberar;
  }

  obter(chave: string): T | undefined {
    const valor = this.entradas.get(chave);
    if (valor === undefined) return undefined;
    this.entradas.delete(chave);
    this.entradas.set(chave, valor);
    return valor;
  }

  guardar(chave: string, valor: T): void {
    const anterior = this.entradas.get(chave);
    this.entradas.delete(chave);
    if (anterior !== undefined && anterior !== valor) this.liberar?.(anterior);
    this.entradas.set(chave, valor);
    if (this.entradas.size > this.limite) {
      const primeira = this.entradas.keys().next().value;
      if (primeira !== undefined) {
        const removido = this.entradas.get(primeira);
        this.entradas.delete(primeira);
        if (removido !== undefined) this.liberar?.(removido);
      }
    }
  }

  limpar(): void {
    for (const valor of this.entradas.values()) this.liberar?.(valor);
    this.entradas.clear();
  }

  get tamanho(): number {
    return this.entradas.size;
  }
}

export function chaveCompilacaoTikz(fonte: PreparedTikzSource, versao: string): string {
  return JSON.stringify([versao, fonte.source, [...fonte.libraries].sort(), [...fonte.packages].sort()]);
}

/** Contrato da cache de imagens a ser consumida pelo desenho na etapa 3. */
export interface VistaImagemFigura {
  figura: Figura;
  aparencia: Readonly<Record<string, string | number>>;
  camera: Camera;
  largura: number;
  altura: number;
  resolucao: number;
  versaoDesenho: string;
}

export function chaveImagemFigura(vista: VistaImagemFigura): string {
  const { largura, altura, resolucao } = vista;
  if (![largura, altura, resolucao].every((v) => Number.isFinite(v) && v > 0)) {
    throw new Error('Dimensões da imagem inválidas.');
  }
  const aparencia = Object.entries(vista.aparencia).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([vista.versaoDesenho, vista.figura, aparencia, vista.camera, largura, altura, resolucao]);
}
