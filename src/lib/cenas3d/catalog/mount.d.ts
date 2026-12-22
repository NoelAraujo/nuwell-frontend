import type { Group } from 'three';
import type { DefinicaoPeca, ObjetoCena } from '../tipos';

export interface PecaMontada {
  /** Avança a animação da peça até `agora` (segundos). Devolve true se algo mudou. */
  tick(agora: number): boolean;
  /** Refaz a geometria depois de mudar `o.params`. */
  refresh(): void;
  animated(): boolean;
  def: DefinicaoPeca;
  readonly kitRoot: Group | null;
}
/** `relogios`: tempo de cada peça por id. Omitido, vale o mapa global do editor do mockup. */
export function mountItem(
  rotor: Group,
  o: ObjetoCena,
  l: { visible: boolean },
  relogios?: Map<string, number>,
): PecaMontada;
export function restartItem(o: ObjetoCena, relogios?: Map<string, number>): void;
