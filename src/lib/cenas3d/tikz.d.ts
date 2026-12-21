import type { Figura } from '../tikz/proprio/modelo';
import type { CenaMotor, ObjetoCena } from './tipos';

export type Ponto3 = [number, number, number];
export interface DesenhoTikz {
  curvas: { nome: string; cor: string; seta: boolean; pontos: Ponto3[] }[];
  pontos: { ponto: Ponto3; texto: string; raio: number }[];
}
export type LeituraTikz = { desenho: DesenhoTikz; erro?: undefined } | { erro: string; desenho?: undefined };

export function desenhoDaFigura(figura: Figura): DesenhoTikz;
export function leituraTikz(fonte: string): LeituraTikz | undefined;
export function guardarLeituraTikz(fonte: string, leitura: LeituraTikz): void;
export function usarLeitorTikz(compilar: (fonte: string) => Figura): void;
export function fontesTikz(cena: {
  objetos: Pick<ObjetoCena, 'id' | 'fixture' | 'params'>[];
  etapas: Pick<CenaMotor['etapas'][number], 'params'>[];
}): string[];
