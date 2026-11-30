/**
 * Cor de destaque do editor: preferência de visualização, como o zoom — vale
 * para o chrome inteiro (botões, seleção, foco, medição), não entra no deck.
 * As escalas são as do nuwell-frontend; `App.svelte` aplica `data-accent` no
 * `<html>` e o `tokens.css` resolve o resto.
 */
import { editorViewPreferences, type AcentoEditor } from './editorViewPreferences';

const initialPreferences = editorViewPreferences.ler();

class Accent {
  value = $state<AcentoEditor>(initialPreferences.acento);

  set(value: AcentoEditor) {
    this.value = value;
    editorViewPreferences.atualizar({ acento: value });
  }
}

export const accent = new Accent();
