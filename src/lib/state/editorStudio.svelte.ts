import type { BlockId } from '../types';
import { sessaoEstudio } from '../block-studio/sessao.svelte';
import { catalogoDoTipo } from '../block-studio/catalogo';
import { armazenamentoLocal } from '../windows/armazenamento';
import { registrarFigura } from '../block-studio/figura/registro';

const armazenamento = armazenamentoLocal();

export type VistaEstudio = 'bloco' | 'slide';

class EstadoEstudio {
  aberto = $state(false);
  vista = $state<VistaEstudio>('bloco');
  modo = $state<'rapidos' | 'todas'>('rapidos');
  ferramentaAtiva = $state('');
  busca = $state('');
  categoria = $state('');
  comparar = $state(false);
  zoom = $state(100);
  fixadas = $state<string[]>([]);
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
    const chave = `nuwell:studio:pins:${tipo}`;
    const padrao = catalogoDoTipo(tipo)?.quickTools ?? [];
    try {
      const salvas = JSON.parse(armazenamento.ler(chave) ?? 'null');
      this.fixadas = Array.isArray(salvas) ? salvas : [...padrao];
    } catch {
      this.fixadas = [...padrao];
    }
    this.modo = 'rapidos';
    this.vista = 'bloco';
    this.comparar = false;
    this.zoom = 100;
    this.busca = '';
    this.categoria = '';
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

  definirFixadas(ids: string[]) {
    this.fixadas = ids;
    if (!sessaoEstudio.rascunho) return;
    armazenamento.gravar(`nuwell:studio:pins:${sessaoEstudio.rascunho.type}`, JSON.stringify(ids));
  }

  alternarFixada(id: string) {
    this.definirFixadas(this.fixadas.includes(id) ? this.fixadas.filter((item) => item !== id) : [...this.fixadas, id]);
  }
}

export const estadoEstudio = new EstadoEstudio();
