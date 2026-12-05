/**
 * Tema Claro / Escuro / Sistema da apresentação atual (salvo em `deck.ndjson` →
 * `cfg.tema`, isolado por apresentação). Aplicado em `<html data-theme="dark">`
 * por `App.svelte`.
 */
import type { TemaEditor } from './editorViewPreferences';

function normalizarTema(value?: TemaEditor): TemaEditor {
  if (value === 'dark' || value === 'system') return value;
  return 'light';
}

class Tema {
  /** Preferência configurada: `'light'`, `'dark'` ou `'system'`. */
  modo = $state<TemaEditor>('light');
  #sistemaEscuro = $state(false);

  constructor() {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      this.#sistemaEscuro = media.matches;
      media.addEventListener?.('change', (event) => {
        this.#sistemaEscuro = event.matches;
      });
    }
  }

  /** Tema efetivo aplicado na interface (`'light'` ou `'dark'`). */
  get value(): 'light' | 'dark' {
    if (this.modo === 'system') return this.#sistemaEscuro ? 'dark' : 'light';
    return this.modo;
  }

  set(value: TemaEditor) {
    this.modo = normalizarTema(value);
  }

  aplicarDoDeck(value?: TemaEditor) {
    this.modo = normalizarTema(value);
  }

  alternar() {
    this.set(this.value === 'dark' ? 'light' : 'dark');
  }
}

export const tema = new Tema();
