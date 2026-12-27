import { LAYOUTS } from '../../data/layouts.ts';
import type { Block, LayoutKey, Slide } from '../../types.ts';
import { retangulos, type Grade } from '../grade.ts';
import { ordenarBlocosVisualmente } from '../layoutLivre.ts';
import { gradeDoLayout, paresDeLeitura } from '../presets.ts';
import { avaliarEntropiaSlide } from './index.ts';
import type { NivelAlertaEntropia } from './modelo.ts';

export interface LayoutRanqueado {
  key: LayoutKey;
  nome: string;
  score: number;
  nivel: NivelAlertaEntropia;
  recomendado: boolean;
}

const NOME_POR_LAYOUT = new Map<LayoutKey, string>(LAYOUTS.map((layout) => [layout.key, layout.name]));

const nivelSobControle = (nivel: NivelAlertaEntropia): boolean => nivel === 'simples' || nivel === 'ok';

/** Quanto a grade foge do que foi desenhado: posição e largura médias de cada bloco (0 = igual). */
function distanciaDoDesenho(grade: Grade, desenhados: readonly Block[]): number {
  const caixas = retangulos(grade);
  const ate = (pesos: number[], n: number) =>
    pesos.slice(0, n).reduce((a, v) => a + v, 0) / (pesos.reduce((a, v) => a + v, 0) || 1);
  let soma = 0;
  for (const bloco of desenhados) {
    const caixa = caixas.get(bloco.id);
    if (!caixa) return Infinity;
    const [x, y, w, h] = bloco.pos!;
    const esquerda = ate(grade.colunas, caixa.c0);
    const direita = ate(grade.colunas, caixa.c1);
    const meioY = (ate(grade.linhas, caixa.l0) + ate(grade.linhas, caixa.l1)) / 2;
    soma +=
      Math.abs((esquerda + direita) / 2 - (x + w / 2) / 100) +
      Math.abs(meioY - (y + h / 2) / 100) +
      Math.abs(direita - esquerda - w / 100) / 2;
  }
  return soma / desenhados.length;
}

/**
 * Simula cada layout candidato sobre os blocos do slide (sem mutar o slide original),
 * prioriza pares de leitura intactos, depois a semelhança com as posições desenhadas, e desempata pela menor entropia
 * (mais sob controle) e separa `top4` e `extras`.
 */
export function ranquearLayoutsPorEntropia(
  slide: Slide,
  opcoes?: { escalaConteudo?: number; idioma?: 'pt-BR' | 'en'; candidatos?: LayoutKey[] },
): { top4: LayoutRanqueado[]; extras: LayoutRanqueado[] } {
  const { visiveis, ocultos } = ordenarBlocosVisualmente(slide);
  const blocos = [...visiveis, ...ocultos].filter((b) => !b.pinned);
  const ordem = blocos.map((b) => b.id);
  const pares = paresDeLeitura(blocos, ordem);
  const idiomaAvaliacao = opcoes?.idioma === 'en' ? 'en-US' : 'pt-BR';
  // Só há desenho a respeitar quando o professor posicionou pelo menos dois blocos.
  const desenhados = blocos.filter((b) => b.pos);
  const chavesBrutas = opcoes?.candidatos ?? LAYOUTS.map((layout) => layout.key);

  const chavesUnicas: LayoutKey[] = [];
  const vistas = new Set<LayoutKey>();
  for (const key of chavesBrutas) {
    if (vistas.has(key)) continue;
    vistas.add(key);
    chavesUnicas.push(key);
  }

  const avaliados = chavesUnicas.map((key, indice) => {
    const gradeSimulada = gradeDoLayout(key, blocos, ordem, slide.grid.vagas !== undefined);
    const caixas = retangulos(gradeSimulada);
    const separados = pares.filter(([texto, formula]) => {
      const a = caixas.get(texto);
      const b = caixas.get(formula);
      if (!a || !b) return true;
      const lado = a.l0 === b.l0 && a.l1 === b.l1 && a.c1 === b.c0;
      const abaixo = a.c0 === b.c0 && a.c1 === b.c1 && a.l1 === b.l0;
      return !lado && !abaixo;
    }).length;
    const slideSimulado: Slide = {
      ...slide,
      layout: key,
      grid: gradeSimulada,
    };
    const resultado = avaliarEntropiaSlide(slideSimulado, {
      escalaConteudo: opcoes?.escalaConteudo,
      idioma: idiomaAvaliacao,
    });
    return {
      indice,
      key,
      nome: NOME_POR_LAYOUT.get(key) ?? key,
      score: resultado.score,
      separados,
      // Em faixas, para que layouts quase iguais ao desenho se decidam pela entropia.
      distancia: desenhados.length < 2 ? 0 : Math.round(distanciaDoDesenho(gradeSimulada, desenhados) * 20),
      nivel: resultado.nivel,
    };
  });

  avaliados.sort(
    (a, b) => a.separados - b.separados || a.distancia - b.distancia || a.score - b.score || a.indice - b.indice,
  );

  const top4: LayoutRanqueado[] = avaliados.slice(0, 4).map(({ key, nome, score, nivel, separados }) => ({
    key,
    nome,
    score,
    nivel,
    recomendado: separados === 0 && nivelSobControle(nivel),
  }));

  const extras: LayoutRanqueado[] = avaliados.slice(4).map(({ key, nome, score, nivel }) => ({
    key,
    nome,
    score,
    nivel,
    recomendado: false,
  }));

  return { top4, extras };
}
