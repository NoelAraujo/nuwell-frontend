import type { PecaMontagem } from '../../../cenas3d/tipos.ts';

/** Id da peça de camada (folha para desenhar ou imagem), da disciplina `formas`. */
export const ID_CAMADA = 'for-camada';
const DISTANCIA_MINIMA = 70;
const ALTURA_ENTRE_CAMADAS = 30;
const RAIO_DA_BUSCA = 8;

type Lugar = { x: number; y: number; altura?: number };
type Ocupante = Pick<PecaMontagem, 'x' | 'y' | 'altura' | 'peca' | 'travada'>;

// Centros possíveis, do mais perto da origem para o mais longe. A ordem é fixa para o resultado ser previsível.
const GRADE = Array.from({ length: (2 * RAIO_DA_BUSCA + 1) ** 2 }, (_, n) => ({
  i: (n % (2 * RAIO_DA_BUSCA + 1)) - RAIO_DA_BUSCA,
  j: Math.floor(n / (2 * RAIO_DA_BUSCA + 1)) - RAIO_DA_BUSCA,
})).sort((a, b) => a.i ** 2 + a.j ** 2 - (b.i ** 2 + b.j ** 2) || a.j - b.j || a.i - b.i);

/** Primeiro centro da grade, a partir do meio da cena, que não encosta em nenhuma peça. */
export function posicaoLivre(ocupantes: Pick<PecaMontagem, 'x' | 'y'>[], distancia = DISTANCIA_MINIMA): Lugar {
  const livre = GRADE.find(
    ({ i, j }) => !ocupantes.some((o) => Math.hypot(o.x - i * distancia, o.y - j * distancia) < distancia),
  );
  return livre ? { x: livre.i * distancia, y: livre.j * distancia } : { x: 0, y: 0 };
}

/**
 * Onde entra uma peça nova. Bases travadas (mesas, bancadas) não contam como ocupantes: a peça nasce sobre elas.
 * Camadas se empilham no mesmo lugar, cada uma acima da anterior.
 */
export function lugarDaNovaPeca(pecas: Ocupante[], tipo: string, travada: (peca: Ocupante) => boolean): Lugar {
  if (tipo === ID_CAMADA) {
    const camadas = pecas.filter((p) => p.peca === ID_CAMADA);
    const ultima = camadas.at(-1);
    if (!ultima) return { x: 0, y: 0 };
    const topo = Math.max(...camadas.map((c) => c.altura ?? 0));
    return { x: ultima.x, y: ultima.y, altura: topo + ALTURA_ENTRE_CAMADAS };
  }
  return posicaoLivre(pecas.filter((p) => !travada(p)));
}
