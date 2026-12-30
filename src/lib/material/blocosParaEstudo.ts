import { NOME_DO_TIPO } from '../deck/catalogo';
import { readingOrder } from '../data/slides';
import { equationLatex } from '../math/equationLatex';
import type { Block, CategoriaComentarioMaterial, ComentarioMaterial, Slide } from '../types';

export const CATEGORIAS_COMENTARIO: Record<CategoriaComentarioMaterial, { pt: string; en: string }> = {
  explicacao: { pt: 'Explicação', en: 'Explanation' },
  exemplo: { pt: 'Exemplo', en: 'Example' },
  erro: { pt: 'Erro comum', en: 'Common pitfall' },
  cabecalho: { pt: 'Cabeçalho', en: 'Heading' },
  exercicio: { pt: 'Exercício', en: 'Exercise' },
  solucao: { pt: 'Solução', en: 'Solution' },
};

const TIPOS_VISUAIS = new Set<Block['type']>([
  'figura',
  'relogio',
  'grafos',
  'cena3d',
  'objeto3d',
  'formas',
  'movimento',
  'video',
  'dispositivo',
  'dinamico',
  'vazado',
  'timeline',
  'comparacao',
  'tabela',
  'codigo',
  'equacao',
  'atividade',
  'artigo',
]);

export function ehBlocoVisual(block: Block): boolean {
  return TIPOS_VISUAIS.has(block.type);
}

/** Blocos do slide na ordem visual de leitura (grade + livres), preservando ocultos ao final. */
export function blocosDoSlideEmOrdem(slide: Slide): Block[] {
  const ordem = readingOrder(slide);
  const porId = new Map(slide.blocks.map((b) => [b.id, b]));
  const vistos = new Set<string>();
  const resultado: Block[] = [];
  for (const id of ordem) {
    const bloco = porId.get(id);
    if (bloco) {
      resultado.push(bloco);
      vistos.add(id);
    }
  }
  for (const bloco of slide.blocks) {
    if (!vistos.has(bloco.id)) resultado.push(bloco);
  }
  return resultado;
}

export function rotuloTipoBloco(block: Block): string {
  if (block.type === 'caixa') {
    if (block.data.estilo === 'alerta') return 'Alerta';
    if (block.data.estilo === 'exemplo') return 'Exemplo';
    return 'Caixa';
  }
  return NOME_DO_TIPO[block.type] ?? block.type;
}

function cortar(texto: string, max = 46): string {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  if (!limpo) return '';
  return limpo.length > max ? `${limpo.slice(0, max)}…` : limpo;
}

/** Resumo curto de qualquer bloco do Nuwell para menus, seletores de vínculo e cards de notas. */
export function resumoCurtoBloco(block: Block): string {
  const tipo = rotuloTipoBloco(block);
  let trecho = '';
  switch (block.type) {
    case 'titulo':
      trecho = block.data.titulo || block.data.subtitulo;
      break;
    case 'texto':
      trecho = block.data.texto;
      break;
    case 'caixa':
      trecho = block.data.titulo || block.data.texto;
      break;
    case 'lista':
      trecho = block.data.titulo || block.data.itens[0] || '';
      break;
    case 'citacao':
      trecho = block.data.texto;
      break;
    case 'indicador':
      trecho = `${block.data.valor}${block.data.unidade} ${block.data.legenda}`.trim();
      break;
    case 'equacao':
      trecho = block.data.legenda || equationLatex(block.data);
      break;
    case 'codigo':
      trecho = block.data.titulo || block.data.linguagem || block.data.codigo.split('\n')[0] || '';
      break;
    case 'figura':
      trecho =
        block.data.legenda || block.data.alt || (block.data.tikz ? 'TikZ' : block.data.mermaid ? 'Mermaid' : 'Imagem');
      break;
    case 'tabela':
      trecho = `${block.data.cabecalhos.length}×${block.data.linhas.length}`;
      break;
    case 'artigo':
      trecho = block.data.titulo || '';
      break;
    case 'dinamico':
      trecho = block.data.titulo || block.data.subtitulo || '';
      break;
    default:
      trecho = '';
      break;
  }
  const curto = cortar(trecho, 34);
  return curto ? `${tipo} · ${curto}` : tipo;
}

/** Descrição legível de blocos ricos/visuais para exibição dentro do Documento corrido. */
export function descricaoBlocoVisual(block: Block): string {
  switch (block.type) {
    case 'figura':
      if (block.data.tikz) return block.data.legenda || 'Desenho TikZ projetado no slide';
      if (block.data.mermaid) return block.data.legenda || 'Diagrama Mermaid projetado no slide';
      return block.data.legenda || block.data.alt || 'Imagem projetada no slide';
    case 'tabela':
      return `Tabela · ${block.data.cabecalhos.length} colunas × ${block.data.linhas.length} linhas`;
    case 'relogio':
      return 'Relógio / temporizador interativo no slide';
    case 'grafos':
      return 'Grafo interativo projetado no slide';
    case 'timeline':
      return 'Linha do tempo projetada no slide';
    case 'comparacao':
      return 'Quadro comparativo projetado no slide';
    case 'atividade':
      return 'Atividade interativa com a turma';
    case 'video':
      return 'Vídeo embutido no slide';
    case 'cena3d':
    case 'objeto3d':
      return 'Objeto / cena 3D interativa no slide';
    case 'dispositivo':
      return 'Simulação em tela de dispositivo no slide';
    case 'artigo':
      return block.data.titulo || 'Artigo formatado no slide';
    default:
      return `${rotuloTipoBloco(block)} projetado no slide`;
  }
}

export function comentariosDoBloco(slide: Slide, blockId: string): ComentarioMaterial[] {
  return (slide.material ?? []).filter((item) => item.blockId === blockId);
}

export function comentariosLivresDoSlide(slide: Slide): ComentarioMaterial[] {
  const ids = new Set(slide.blocks.map((b) => b.id));
  return (slide.material ?? []).filter((item) => !item.blockId || !ids.has(item.blockId));
}
