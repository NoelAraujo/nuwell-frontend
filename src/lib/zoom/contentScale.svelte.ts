/**
 * Tamanho do conteúdo dos blocos da apresentação atual (salvo em `deck.ndjson` →
 * `cfg.escalaConteudo`, `cfg.alturaAcompanha` e `cfg.conteudoPodePassar`, isolado por apresentação).
 */
import { ZOOM_DEFAULT, ZOOM_STEP, clampZoom } from './zoomLimits';

class ContentScale {
  value = $state(ZOOM_DEFAULT);

  /** Permite crescimento vertical e rolagem. Desligada, limita todos os layouts
   * à área do slide, independentemente da escala global ou local do conteúdo.
   */
  alturaAcompanha = $state(true);

  /** O texto pode passar do tamanho do bloco: o de posição livre cresce e cobre os vizinhos; o de altura
   * própria (fundo dinâmico, relógio, vazado…) corta. Desligada (padrão), o texto cresce só até encher o bloco.
   */
  conteudoPodePassar = $state(false);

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

  toggleConteudoPodePassar() {
    this.conteudoPodePassar = !this.conteudoPodePassar;
  }

  aplicarDoDeck(escala?: number, alturaAcompanha?: boolean, conteudoPodePassar?: boolean) {
    this.value = typeof escala === 'number' && Number.isFinite(escala) ? clampZoom(escala) : ZOOM_DEFAULT;
    this.alturaAcompanha = alturaAcompanha ?? true;
    this.conteudoPodePassar = conteudoPodePassar ?? false;
  }
}

export const contentScale = new ContentScale();
