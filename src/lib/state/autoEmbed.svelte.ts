/**
 * Preferência global para auto-embed de URLs soltas de imagem, GIF e vídeo
 * em blocos de texto. Padrão: ativado.
 */
import { editorViewPreferences } from './editorViewPreferences';

const initialPreferences = editorViewPreferences.ler();

class AutoEmbed {
  ativo = $state<boolean>(initialPreferences.autoEmbedUrls);

  setAtivo(value: boolean) {
    this.ativo = value;
    editorViewPreferences.atualizar({ autoEmbedUrls: value });
  }

  alternar() {
    this.setAtivo(!this.ativo);
  }
}

export const autoEmbed = new AutoEmbed();
