export type ModoArmazenamento = 'servidor' | 'navegador';

class EstadoModoArmazenamento {
  modo = $state<ModoArmazenamento>(import.meta.env.DEV ? 'servidor' : 'navegador');
  persistente = $state<boolean | null>(null);
  usoBytes = $state<number | null>(null);
  cotaBytes = $state<number | null>(null);

  get ehServidor(): boolean {
    return this.modo === 'servidor';
  }

  get ehNavegador(): boolean {
    return this.modo === 'navegador';
  }

  definirModo(proximo: ModoArmazenamento) {
    this.modo = proximo;
    if (proximo === 'navegador') {
      void this.garantirPersistencia();
    }
  }

  async garantirPersistencia(): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.storage) return;
    try {
      const jaPersistente = await navigator.storage.persisted?.();
      if (jaPersistente) {
        this.persistente = true;
      } else if (typeof navigator.storage.persist === 'function') {
        this.persistente = await navigator.storage.persist();
      }
    } catch {
      // Alguns navegadores ou contextos inseguros recusam `storage.persist()`.
    }
    await this.atualizarCota();
  }

  async atualizarCota(): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return;
    try {
      const est = await navigator.storage.estimate();
      this.usoBytes = typeof est.usage === 'number' ? est.usage : null;
      this.cotaBytes = typeof est.quota === 'number' ? est.quota : null;
    } catch {
      // Ignora ambientes sem `storage.estimate()`.
    }
  }
}

export const modoArmazenamento = new EstadoModoArmazenamento();
