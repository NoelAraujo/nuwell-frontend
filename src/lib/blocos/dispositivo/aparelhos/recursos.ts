/** Qualquer recurso do Three.js que se libera com `dispose()` (geometria, material, textura). */
export interface Descartavel {
  dispose(): void;
}

/**
 * Registro dos recursos CRIADOS pelo builder. Só o que for adotado aqui é
 * descartado: texturas recebidas de fora pertencem ao motor e nunca entram.
 * Material.dispose() não descarta o `map`, então materiais de tela são seguros.
 */
export class Recursos {
  private readonly itens = new Set<Descartavel>();

  adotar<T extends Descartavel>(recurso: T): T {
    this.itens.add(recurso);
    return recurso;
  }

  get quantidade(): number {
    return this.itens.size;
  }

  /** Idempotente. */
  descartar(): void {
    for (const item of this.itens) item.dispose();
    this.itens.clear();
  }
}
