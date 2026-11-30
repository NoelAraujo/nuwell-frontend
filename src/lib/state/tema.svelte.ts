/**
 * Tema Claro / Escuro global do editor e dos slides: preferência de visualização
 * persistida em `editorViewPreferences`, aplicada em `<html data-theme="dark">`
 * por `App.svelte` e resolvida pelos tokens de `src/styles/tokens.css`.
 */
import { editorViewPreferences, type TemaEditor } from './editorViewPreferences';

const initialPreferences = editorViewPreferences.ler();

class Tema {
  value = $state<TemaEditor>(initialPreferences.tema);

  set(value: TemaEditor) {
    this.value = value;
    editorViewPreferences.atualizar({ tema: value });
  }

  alternar() {
    this.set(this.value === 'dark' ? 'light' : 'dark');
  }
}

export const tema = new Tema();
