import type { EtapaMotor, ObjetoCena } from './tipos';

/** Devolve avancar(t), com t de 0 a 1; `refazer(id)` redesenha a peça cujos parâmetros mudaram. */
export function transicaoDeParametros(
  objetos: ObjetoCena[],
  etapa: Pick<EtapaMotor, 'params'>,
  refazer: (id: string) => void,
): (t: number) => void;
