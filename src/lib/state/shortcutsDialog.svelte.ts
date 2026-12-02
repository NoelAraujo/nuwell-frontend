/**
 * Cheatsheet de atalhos: um único dono do "aberto" para o Editor e a
 * Apresentação. A tecla `?` alterna; o diálogo lê o estado.
 */
class ShortcutsDialogState {
  aberto = $state(false);

  abrir() {
    this.aberto = true;
  }

  fechar() {
    this.aberto = false;
  }

  alternar() {
    this.aberto = !this.aberto;
  }
}

export const atalhosDaAjuda = new ShortcutsDialogState();
