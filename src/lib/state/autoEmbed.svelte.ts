/**
 * Preferência da apresentação atual para auto-embed de URLs soltas de imagem,
 * GIF e vídeo em blocos de texto (salva em `deck.ndjson` → `cfg.autoEmbed`).
 */
class AutoEmbed {
  ativo = $state<boolean>(true);

  setAtivo(value: boolean) {
    this.ativo = Boolean(value);
  }

  aplicarDoDeck(value?: boolean) {
    this.ativo = value ?? true;
  }

  alternar() {
    this.setAtivo(!this.ativo);
  }
}

export const autoEmbed = new AutoEmbed();
