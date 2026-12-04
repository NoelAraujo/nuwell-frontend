/**
 * Tema Claro / Escuro da apresentação atual (salvo em `deck.ndjson` → `cfg.tema`,
 * isolado por apresentação). Aplicado em `<html data-theme="dark">` por `App.svelte`.
 */
import type { TemaEditor } from './editorViewPreferences';

class Tema {
  value = $state<TemaEditor>('light');

  set(value: TemaEditor) {
    this.value = value === 'dark' ? 'dark' : 'light';
  }

  aplicarDoDeck(value?: TemaEditor) {
    this.value = value === 'dark' ? 'dark' : 'light';
  }

  alternar() {
    this.set(this.value === 'dark' ? 'light' : 'dark');
  }
}

export const tema = new Tema();
