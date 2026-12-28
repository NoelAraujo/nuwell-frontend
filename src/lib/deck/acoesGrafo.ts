import type { Block, Slide } from '../types.ts';
import type { DadosGrafos } from '../grafos/tipos.ts';
import { grafoDeTikz } from '../blocos/grafos/tikz.ts';
import { gabaritoDoAlgoritmo } from '../blocos/atividade/sequenciaGrafo.ts';
import { criarBloco } from './editar.ts';

export type AcaoGrafo = 'BFS' | 'DFS' | 'Dijkstra' | 'ordem' | 'trechos' | 'custo' | 'restaurar';

export function candidatoGrafo(b: Block) {
  if (b.type === 'grafos') return b.data;
  if (b.type !== 'figura' || !b.data.tikz || b.data.figuraModelo || b.data.imagem) return null;
  const { tikz, alt, legenda, tikzMotor, tikzBibliotecas } = b.data;
  return grafoDeTikz({
    tikz,
    alt,
    legenda,
    ...(tikzMotor && { tikzMotor }),
    ...(tikzBibliotecas && { tikzBibliotecas }),
  });
}

export function vinculado(slide: Slide, id: string) {
  return slide.blocks.some(
    (b) => b.type === 'atividade' && b.data.modalidade === 'sequencia-grafo' && b.data.referencias?.includes(id),
  );
}

export function aplicarAcaoGrafo(
  slide: Slide,
  id: string,
  acao: AcaoGrafo,
  origem: string,
  destino: string,
  en = false,
): Slide | null {
  const bloco = slide.blocks.find((b) => b.id === id);
  const base = bloco && candidatoGrafo(bloco);
  if (!bloco || !base) return null;
  const trocar = (novo: Block) => ({ ...slide, blocks: slide.blocks.map((b) => (b.id === id ? novo : b)) });
  if (acao === 'restaurar') {
    if (bloco.type !== 'grafos' || !base.figuraTikz || vinculado(slide, id)) return null;
    return trocar({ ...bloco, type: 'figura', data: { tipo: 'imagem', imagem: '', ...base.figuraTikz } });
  }
  const algoritmo = acao === 'custo' ? 'Dijkstra' : acao === 'ordem' || acao === 'trechos' ? 'BFS' : acao;
  if (algoritmo === 'Dijkstra' && base.arestas.some((a) => a.peso < 0)) return null;
  const nome = (v: string) => base.vertices.find((n) => n.id === v);
  const a = nome(origem),
    b = nome(destino);
  if (!a || !b || origem === destino) return null;
  const dados: DadosGrafos = {
    ...base,
    origem,
    destino,
    algoritmo,
    passo: 0,
    modoInicial: 'demonstrar',
    pesos: algoritmo === 'Dijkstra' || base.pesos,
  };
  const atualizado = trocar({ ...bloco, type: 'grafos', data: dados });
  if (acao === 'BFS' || acao === 'DFS' || acao === 'Dijkstra') return atualizado;
  const gabarito = gabaritoDoAlgoritmo(dados, algoritmo, acao === 'ordem' ? 'ordem' : 'caminho');
  if (!gabarito.length || gabarito.at(-1) !== destino) return null;
  const de = a.rotulo || origem,
    ate = b.rotulo || destino;
  const pergunta =
    acao === 'ordem'
      ? en
        ? 'Select the BFS visit order from ' + de + ' until ' + ate + '.'
        : 'Marque a ordem de visita da BFS de ' + de + ' até visitar ' + ate + '.'
      : acao === 'custo'
        ? en
          ? 'Select the cheapest path from ' + de + ' to ' + ate + '.'
          : 'Marque o caminho de menor custo de ' + de + ' até ' + ate + '.'
        : en
          ? 'Select the path with fewest edges from ' + de + ' to ' + ate + '.'
          : 'Marque o caminho com menos arestas de ' + de + ' até ' + ate + '.';
  const insercao = criarBloco(atualizado, 'atividade', id, {}, en ? 'en-US' : 'pt-BR');
  const atividade = insercao.slide.blocks.find((b) => b.id === insercao.id);
  if (atividade?.type !== 'atividade') return null;
  atividade.data = { modalidade: 'sequencia-grafo', referencias: [id], pergunta, gabarito };
  return insercao.slide;
}
