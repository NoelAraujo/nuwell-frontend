import { validarDadosArtigo } from '../blocos/artigo/modelo';
import { validarDadosAtividade } from '../blocos/atividade/modelo';
import { validarDadosDinamico } from '../blocos/dinamico/modelo';
import { validarDadosDispositivo } from '../blocos/dispositivo/modelo';
import { validarDadosFormas } from '../blocos/formas/modelo';
import { validarDadosGrafos } from '../blocos/grafos/modelo';
import { validarDadosObjeto3d } from '../blocos/objeto3d/modelo';
import { validarDadosTimeline } from '../blocos/timeline/modelo';
import { validarDadosVazado } from '../blocos/vazado/modelo';
import type { Block, BlockType } from '../types';

type ValidadorBloco = (bloco: Block) => string | null;

const VALIDADORES: Partial<Record<BlockType, ValidadorBloco>> = {
  grafos: (b) => (b.type === 'grafos' ? validarDadosGrafos(b.data) : null),
  formas: (b) => (b.type === 'formas' ? validarDadosFormas(b.data) : null),
  timeline: (b) => (b.type === 'timeline' ? validarDadosTimeline(b.data) : null),
  atividade: (b) => (b.type === 'atividade' ? validarDadosAtividade(b.data) : null),
  dinamico: (b) => (b.type === 'dinamico' ? validarDadosDinamico(b.data) : null),
  vazado: (b) => (b.type === 'vazado' ? validarDadosVazado(b.data) : null),
  artigo: (b) => (b.type === 'artigo' ? validarDadosArtigo(b.data) : null),
  dispositivo: (b) => (b.type === 'dispositivo' ? validarDadosDispositivo(b.data) : null),
  objeto3d: (b) => {
    if (b.type !== 'objeto3d') return null;
    const erro = validarDadosObjeto3d(b.data);
    if (erro) return erro;
    const credito = b.data.credito;
    if (
      b.data.modelo.arquivo &&
      credito.exigeAtribuicao &&
      (!credito.autor.trim() || !credito.licenca.trim() || !credito.fonte.trim())
    ) {
      return 'Preencha autor, licença e fonte do modelo.';
    }
    return null;
  },
};

/** Valida os dados de um bloco editado no estúdio antes de aplicar ao deck. */
export function validarBlocoDoEstudio(bloco: Block | null | undefined): string | null {
  if (!bloco) return null;
  return VALIDADORES[bloco.type]?.(bloco) ?? null;
}
