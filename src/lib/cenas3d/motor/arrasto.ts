import type { Transformacao, Transformacoes } from './contrato.ts';

export const TAMANHO_MINIMO = 8;
export const TAMANHO_MAXIMO = 500;
/** Graus por pixel no Ctrl + arrastar. */
const GRAUS_POR_PIXEL = 0.5;
const PASSO_DO_GIRO = 15;
/** Cada unidade de roda multiplica o tamanho por `exp(-delta × isto)`. */
const INTENSIDADE_DA_RODA = 0.0015;

const arredondar = (n: number, casas = 1) => Math.round(n * 10 ** casas) / 10 ** casas;
const entre = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Mantém o giro na faixa aceita pelo bloco (−360 a 360). */
export function normalizarGiro(graus: number): number {
  let giro = graus;
  while (giro > 360) giro -= 360;
  while (giro < -360) giro += 360;
  return arredondar(giro);
}

/** Todas as peças andam o mesmo tanto que o ponto agarrado. */
export function moverJuntas(
  inicial: Transformacoes,
  agarre: [number, number],
  agora: [number, number],
): Transformacoes {
  const dx = agora[0] - agarre[0];
  const dy = agora[1] - agarre[1];
  return Object.fromEntries(
    Object.entries(inicial).map(([id, t]) => [
      id,
      { x: Math.round((t.x ?? 0) + dx), y: Math.round((t.y ?? 0) + dy) } satisfies Transformacao,
    ]),
  );
}

/** `dx` pixels de arraste giram todas; com `passos`, o giro da peça agarrada cai em múltiplos de 15°. */
export function girarJuntas(inicial: Transformacoes, agarrada: string, dx: number, passos: boolean): Transformacoes {
  const base = inicial[agarrada]?.giro ?? 0;
  const bruto = dx * GRAUS_POR_PIXEL;
  const delta = passos ? Math.round((base + bruto) / PASSO_DO_GIRO) * PASSO_DO_GIRO - base : bruto;
  return Object.fromEntries(
    Object.entries(inicial).map(([id, t]) => [id, { giro: normalizarGiro((t.giro ?? 0) + delta) }]),
  );
}

/** Roda para baixo (delta > 0) diminui; cada peça mantém a proporção entre elas. */
export function redimensionarJuntas(atual: Transformacoes, delta: number): Transformacoes {
  const fator = Math.exp(-delta * INTENSIDADE_DA_RODA);
  return Object.fromEntries(
    Object.entries(atual).map(([id, t]) => [
      id,
      { tamanho: arredondar(entre((t.tamanho ?? 80) * fator, TAMANHO_MINIMO, TAMANHO_MAXIMO)) },
    ]),
  );
}
