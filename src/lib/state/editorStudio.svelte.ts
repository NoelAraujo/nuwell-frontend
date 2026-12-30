import type { BlockId } from '../types';
import { sessaoEstudio } from '../block-studio/sessao.svelte';
import { catalogoDoTipo } from '../block-studio/catalogo';
import { registrarFigura } from '../block-studio/figura/registro';
import { cameraDoPalco } from '../block-studio/equacao/cameraPalco';
import { armazenamentoLocal } from '../windows/armazenamento';

const armazenamento = armazenamentoLocal();
const CHAVE_ULTIMAS_FERRAMENTAS = 'nuwell-novo-frontend:estudio-ultimas-ferramentas';
/** Blocos guardados; passando disso, os mais antigos saem. */
const LIMITE_ULTIMAS_FERRAMENTAS = 300;
/** Tipos em que um bloco ainda não visitado abre na última seção usada em outro do mesmo tipo. */
const TIPOS_QUE_HERDAM_A_SECAO: ReadonlySet<string> = new Set(['dinamico']);

function lerUltimasFerramentas(): Map<string, string> {
  try {
    const lido: unknown = JSON.parse(armazenamento.ler(CHAVE_ULTIMAS_FERRAMENTAS) ?? '[]');
    if (!Array.isArray(lido)) return new Map();
    return new Map(
      lido.filter(
        (par): par is [string, string] =>
          Array.isArray(par) && par.length === 2 && par.every((valor) => typeof valor === 'string'),
      ),
    );
  } catch {
    return new Map();
  }
}

export type VistaEstudio = 'bloco' | 'slide';

class EstadoEstudio {
  aberto = $state(false);
  vista = $state<VistaEstudio>('bloco');
  ferramentaAtiva = $state('');
  busca = $state('');
  comparar = $state(false);
  zoom = $state(100);
  mensagem = $state('');
  /** Última ferramenta de cada bloco, também depois de recarregar a página: reabrir devolve a pessoa à aba em que parou. */
  private ultimaFerramenta = lerUltimasFerramentas();

  private chaveDoBloco(slideId: number, blockId: BlockId): string {
    const projeto = typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('projeto');
    return `${projeto ?? ''}/${slideId}:${blockId}`;
  }

  /** Guarda a ferramenta do bloco aberto antes de trocar ou fechar a sessão. */
  private guardarFerramentaAtual() {
    const endereco = sessaoEstudio.endereco;
    if (!endereco || !this.ferramentaAtiva) return;
    const tipo = sessaoEstudio.rascunho?.type;
    const chaves = [this.chaveDoBloco(endereco.slideId, endereco.blockId)];
    if (tipo && TIPOS_QUE_HERDAM_A_SECAO.has(tipo)) chaves.push(`tipo:${tipo}`);
    for (const chave of chaves) {
      this.ultimaFerramenta.delete(chave);
      this.ultimaFerramenta.set(chave, this.ferramentaAtiva);
    }
    for (const antiga of this.ultimaFerramenta.keys()) {
      if (this.ultimaFerramenta.size <= LIMITE_ULTIMAS_FERRAMENTAS) break;
      this.ultimaFerramenta.delete(antiga);
    }
    armazenamento.gravar(CHAVE_ULTIMAS_FERRAMENTAS, JSON.stringify([...this.ultimaFerramenta]));
  }

  /** Troca de seção feita pela pessoa: guarda na hora, para sobreviver a um recarregar com o estúdio aberto. */
  escolherFerramenta(id: string) {
    this.ferramentaAtiva = id;
    this.guardarFerramentaAtual();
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
    const lembrada =
      this.ultimaFerramenta.get(this.chaveDoBloco(slideId, blockId)) ?? this.ultimaFerramenta.get(`tipo:${tipo}`);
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
