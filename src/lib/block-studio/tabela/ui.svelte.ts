/** Estado de visualização do estúdio de tabela (não persiste no deck). */
class TabelaUi {
  buscaGlobal = $state('');
  filtrosColuna = $state<Record<number, string>>({});
  ordenacao = $state<{ coluna: number; direcao: 1 | -1 } | null>(null);
  linhaSelecionada = $state(0);
  colunaSelecionada = $state(0);
  modoPrevia = $state<'auto' | 'tabela' | 'heatmap' | 'grafico' | 'ambos'>('auto');
  mostrarCriador = $state(false);

  limparFiltros() {
    this.buscaGlobal = '';
    this.filtrosColuna = {};
  }

  reiniciar() {
    this.limparFiltros();
    this.ordenacao = null;
    this.linhaSelecionada = 0;
    this.colunaSelecionada = 0;
    this.modoPrevia = 'auto';
    this.mostrarCriador = false;
  }
}

export const tabelaUi = new TabelaUi();
