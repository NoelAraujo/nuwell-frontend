import type { BlockId } from '../types';
import { sessaoEstudio } from '../block-studio/sessao.svelte';
import { catalogoDoTipo } from '../block-studio/catalogo';
import { registrarFigura } from '../block-studio/figura/registro';
import { cameraDoPalco } from '../block-studio/equacao/cameraPalco';

export type VistaEstudio = 'bloco' | 'slide';

class EstadoEstudio {
  aberto = $state(false);
  vista = $state<VistaEstudio>('bloco');
  ferramentaAtiva = $state('');
  busca = $state('');
  comparar = $state(false);
  zoom = $state(100);
  mensagem = $state('');
  /** Última ferramenta de cada bloco: reabrir o estúdio devolve a pessoa à aba em que ela parou. */
  private ultimaFerramenta = new Map<string, string>();

  private chaveDoBloco(slideId: number, blockId: BlockId): string {
    return `${slideId}:${blockId}`;
  }

  /** Guarda a ferramenta do bloco aberto antes de trocar ou fechar a sessão. */
  private guardarFerramentaAtual() {
    const endereco = sessaoEstudio.endereco;
    if (endereco && this.ferramentaAtiva)
      this.ultimaFerramenta.set(this.chaveDoBloco(endereco.slideId, endereco.blockId), this.ferramentaAtiva);
  }

  abrir(slideId: number, blockId: BlockId): boolean {
    this.guardarFerramentaAtual();
    const camera = cameraDoPalco(slideId, blockId);
    const anterior = this.aberto ? { ...sessaoEstudio.endereco, tipo: sessaoEstudio.rascunho?.type } : null;
    if (!sessaoEstudio.abrir(slideId, blockId)) {
      registrarFigura('estado: bloco não encontrado no deck', { slideId, blockId });
      return false;
    }
    const tipo = sessaoEstudio.rascunho!.type;
    if (tipo === 'equacao' && camera && sessaoEstudio.rascunho?.data.grafico?.ativo) {
      const grafico = sessaoEstudio.rascunho.data.grafico;
      sessaoEstudio.atualizarDados({ grafico: { ...grafico, opcoes: { ...grafico.opcoes, camera3d: camera } } });
    }
    if (tipo === 'figura' || anterior?.tipo === 'figura') {
      registrarFigura('estado: abrir estúdio', { slideId, blockId, tipo, jaHaviaEstudioAberto: anterior });
    }
    // Sem escolha anterior, a primeira ferramenta do catálogo é a tarefa principal do bloco: o estúdio
    // abre direto nela, sem uma tela intermediária de escolha.
    const ferramentas = catalogoDoTipo(tipo)?.tools ?? [];
    const lembrada = this.ultimaFerramenta.get(this.chaveDoBloco(slideId, blockId));
    this.ferramentaAtiva =
      lembrada && ferramentas.some((ferramenta) => ferramenta.id === lembrada) ? lembrada : (ferramentas[0]?.id ?? '');
    this.vista = 'bloco';
    this.comparar = false;
    this.zoom = 100;
    this.busca = '';
    this.mensagem = '';
    this.aberto = true;
    return true;
  }

  fechar(motivo = '') {
    if (sessaoEstudio.rascunho?.type === 'figura')
      registrarFigura('estado: fechar estúdio', { motivo, blockId: sessaoEstudio.endereco?.blockId });
    this.guardarFerramentaAtual();
    this.aberto = false;
    sessaoEstudio.fechar();
    this.ferramentaAtiva = '';
    this.mensagem = '';
  }
}

export const estadoEstudio = new EstadoEstudio();
