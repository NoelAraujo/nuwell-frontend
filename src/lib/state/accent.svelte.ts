/**
 * Cor de destaque da apresentação atual (salva em `deck.ndjson` → `cfg.acento`,
 * isolada por apresentação). `App.svelte` aplica `data-accent` no `<html>`.
 */
import { ACENTO_OPCOES, type AcentoEditor } from './editorViewPreferences';

function validarAcento(value: unknown): AcentoEditor {
  return value === 'petroleo' || ACENTO_OPCOES.some((opcao) => opcao.value === value)
    ? (value as AcentoEditor)
    : 'petroleo';
}

class Accent {
  value = $state<AcentoEditor>('petroleo');

  set(value: AcentoEditor) {
    this.value = validarAcento(value);
  }

  aplicarDoDeck(value?: string) {
    this.value = validarAcento(value);
  }
}

export const accent = new Accent();
