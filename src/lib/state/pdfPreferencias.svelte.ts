/**
 * Preferências de exportação para PDF da apresentação atual (salvas em `deck.ndjson` →
 * `cfg.pdfNormalizarZoom`). Por padrão normaliza a escala para 100% na impressão.
 */
class PdfPreferencias {
  normalizarZoom = $state<boolean>(true);

  setNormalizarZoom(value: boolean) {
    this.normalizarZoom = Boolean(value);
  }

  aplicarDoDeck(value?: boolean) {
    this.normalizarZoom = value ?? true;
  }

  alternarNormalizarZoom() {
    this.setNormalizarZoom(!this.normalizarZoom);
  }
}

export const pdfPreferencias = new PdfPreferencias();
