/**
 * Tamanho do conteúdo dos blocos da apresentação atual (salvo em `deck.ndjson` →
 * `cfg.escalaConteudo` e `cfg.alturaAcompanha`, isolado por apresentação).
 */
import { ZOOM_DEFAULT, ZOOM_STEP, clampZoom } from './zoomLimits';

class ContentScale {
  value = $state(ZOOM_DEFAULT);

  /** Permite crescimento vertical e rolagem. Desligada, limita todos os layouts
   * à área do slide, independentemente da escala global ou local do conteúdo.
   */
  alturaAcompanha = $state(true);

  /** Valor para a variável CSS `--deck-content-scale`. */
  get css(): string {
    return String(this.value);
  }

  set(value: number) {
    this.value = clampZoom(value);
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
  }

  aplicarDoDeck(escala?: number, alturaAcompanha?: boolean) {
    this.value = typeof escala === 'number' && Number.isFinite(escala) ? clampZoom(escala) : ZOOM_DEFAULT;
    this.alturaAcompanha = alturaAcompanha ?? true;
  }
}

export const contentScale = new ContentScale();
