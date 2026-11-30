/**
 * Preferências de exportação para PDF.
 * Por padrão normaliza a escala de conteúdo para 100% na impressão para evitar
 * cortes e barras de rolagem; o usuário pode desativar para imprimir no zoom atual.
 */
import { editorViewPreferences } from './editorViewPreferences';

const initialPreferences = editorViewPreferences.ler();

class PdfPreferencias {
  normalizarZoom = $state<boolean>(initialPreferences.pdfNormalizarZoom);

  setNormalizarZoom(value: boolean) {
    this.normalizarZoom = value;
    editorViewPreferences.atualizar({ pdfNormalizarZoom: value });
  }

  alternarNormalizarZoom() {
    this.setNormalizarZoom(!this.normalizarZoom);
  }
}

export const pdfPreferencias = new PdfPreferencias();
