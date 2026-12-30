import { completarDadosDinamico, dadosDeFundoDinamico, type DadosDinamico } from '../blocos/dinamico/modelo.ts';
import type { Block, BlockId, BlockType, Slide } from '../types.ts';
import { apagarBloco } from './editar.ts';
import { sangriaDoSlide } from './sangria.ts';

/**
 * O bloco Fundo dinâmico vira o fundo do slide, atrás de todos os blocos.
 * O texto visível dele continua no lugar como bloco Título; sem texto, o bloco sai da grade.
 * `null` quando o bloco não é um fundo dinâmico. Não altera a entrada.
 */
export function dinamicoComoFundo(slide: Slide, id: BlockId): Slide | null {
  const bloco = slide.blocks.find((item) => item.id === id);
  if (bloco?.type !== 'dinamico') return null;
  const dados = completarDadosDinamico({ ...bloco.data }) as unknown as DadosDinamico;
  const titulo = dados.tituloVisivel !== false ? dados.titulo.trim() : '';
  const subtitulo = dados.subtituloVisivel !== false ? dados.subtitulo.trim() : '';
  const comTexto = Boolean(titulo || subtitulo);
  const ocupavaATela = !bloco.pos && sangriaDoSlide(slide)?.id === id;

  let base: Slide;
  if (comTexto) {
    const { pos: _pos, aparencia: _aparencia, ...resto } = bloco;
    const novo = {
      ...resto,
      type: 'titulo',
      data: { titulo, subtitulo },
      ...(dados.alinhamento !== 'esquerda' && {
        aparencia: { alinhamento: dados.alinhamento === 'centro' ? 'center' : 'right' },
      }),
    } as Block;
    base = { ...slide, blocks: slide.blocks.map((item) => (item.id === id ? novo : item)) };
  } else {
    base = apagarBloco(slide, id).slide;
  }
  return {
    ...base,
    // Em tela cheia os rótulos do slide ficavam escondidos: continuam assim.
    ...(ocupavaATela && !dados.tela?.rotulos && { semRotulos: true }),
    fundo: {
      tipo: 'dinamico',
      dinamico: dadosDeFundoDinamico(bloco.data as unknown as Record<string, unknown>),
    },
  };
}

/** Bloco novo num slide que o Fundo dinâmico ocupa inteiro: ele passa para trás em vez de dividir a grade. */
export function abrirEspacoSobreDinamico(slide: Slide, tipo: BlockType): Slide {
  if (tipo === 'dinamico') return slide;
  const ocupa = sangriaDoSlide(slide);
  const bloco = ocupa && slide.blocks.find((item) => item.id === ocupa.id);
  return bloco && bloco.type === 'dinamico' && !bloco.pos ? (dinamicoComoFundo(slide, bloco.id) ?? slide) : slide;
}
