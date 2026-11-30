/**
 * Tamanho do conteúdo dos blocos: preferência de visualização, igual ao `slidesZoom`
 * do nuwell-frontend. Vale para o palco e a apresentação, não entra no deck.
 */
import { ZOOM_DEFAULT, ZOOM_STEP, clampZoom } from './zoomLimits';
import { editorViewPreferences } from '../state/editorViewPreferences';

const initialPreferences = editorViewPreferences.ler();

class ContentScale {
  value = $state(initialPreferences.contentScale);

  /** Permite crescimento vertical e rolagem. Desligada, limita todos os layouts
   * à área do slide, independentemente da escala global ou local do conteúdo.
   * A chave persistida é mantida para preservar a preferência existente.
   */
  alturaAcompanha = $state(initialPreferences.alturaAcompanha);

  /** Valor para a variável CSS `--deck-content-scale`. */
  get css(): string {
    return String(this.value);
  }

  set(value: number) {
    this.value = clampZoom(value);
    editorViewPreferences.atualizar({ contentScale: this.value });
  }

  zoomIn() {
    this.set(this.value + ZOOM_STEP);
  }

  zoomOut() {
    this.set(this.value - ZOOM_STEP);
  }

  reset() {
    this.set(ZOOM_DEFAULT);
  }

  toggleAltura() {
    this.alturaAcompanha = !this.alturaAcompanha;
    editorViewPreferences.atualizar({ alturaAcompanha: this.alturaAcompanha });
  }
}

export const contentScale = new ContentScale();
