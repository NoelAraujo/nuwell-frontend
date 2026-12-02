import type { BlockId } from '../types';
import { sessaoEstudio } from '../block-studio/sessao.svelte';
import { catalogoDoTipo } from '../block-studio/catalogo';
import { registrarFigura } from '../block-studio/figura/registro';

export type VistaEstudio = 'bloco' | 'slide';

class EstadoEstudio {
  aberto = $state(false);
  vista = $state<VistaEstudio>('bloco');
  ferramentaAtiva = $state('');
  busca = $state('');
  comparar = $state(false);
  zoom = $state(100);
  mensagem = $state('');

  abrir(slideId: number, blockId: BlockId): boolean {
    const anterior = this.aberto ? { ...sessaoEstudio.endereco, tipo: sessaoEstudio.rascunho?.type } : null;
    if (!sessaoEstudio.abrir(slideId, blockId)) {
      registrarFigura('estado: bloco não encontrado no deck', { slideId, blockId });
      return false;
    }
    const tipo = sessaoEstudio.rascunho!.type;
    if (tipo === 'figura' || anterior?.tipo === 'figura') {
      registrarFigura('estado: abrir estúdio', { slideId, blockId, tipo, jaHaviaEstudioAberto: anterior });
    }
    // A primeira ferramenta do catálogo é a tarefa principal do bloco: o estúdio
    // abre direto nela, sem uma tela intermediária de escolha.
    this.ferramentaAtiva = catalogoDoTipo(tipo)?.tools[0]?.id ?? '';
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
    this.aberto = false;
    sessaoEstudio.fechar();
    this.ferramentaAtiva = '';
    this.mensagem = '';
  }
}

export const estadoEstudio = new EstadoEstudio();
