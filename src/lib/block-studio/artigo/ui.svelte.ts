class UiArtigo {
  paginaAtivaId = $state('');
  passoPreview = $state(0);
  editandoDestaqueId = $state<string | null>(null);
  ocupado = $state(false);
  progresso = $state('');
  progressoPercentual = $state<number | null>(null);
  erro = $state('');

  reiniciar() {
    this.paginaAtivaId = '';
    this.passoPreview = 0;
    this.editandoDestaqueId = null;
    this.ocupado = false;
    this.progresso = '';
    this.progressoPercentual = null;
    this.erro = '';
  }
}

export const uiArtigo = new UiArtigo();
