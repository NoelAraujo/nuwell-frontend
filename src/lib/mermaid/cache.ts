/** Cache LRU simples. O valor é o SVG já sanitizado; strings são imutáveis. */
export class CacheMermaid {
  private readonly entradas = new Map<string, string>();
  private readonly limite: number;

  constructor(limite = 32) {
    if (!Number.isInteger(limite) || limite < 1) throw new Error('Limite de cache Mermaid inválido.');
    this.limite = limite;
  }

  obter(chave: string): string | undefined {
    const valor = this.entradas.get(chave);
    if (valor === undefined) return undefined;
    this.entradas.delete(chave);
    this.entradas.set(chave, valor);
    return valor;
  }

  guardar(chave: string, svg: string): void {
    if (!svg) return;
    this.entradas.delete(chave);
    this.entradas.set(chave, svg);
    if (this.entradas.size > this.limite) {
      const primeira = this.entradas.keys().next().value;
      if (primeira !== undefined) this.entradas.delete(primeira);
    }
  }

  limpar(): void {
    this.entradas.clear();
  }

  get tamanho(): number {
    return this.entradas.size;
  }
}
