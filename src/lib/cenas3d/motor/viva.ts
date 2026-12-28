import type { Group } from 'three';
import type { SistemaDeCircuito } from '../circuits/system.js';
import type { SistemaOptico } from '../optics/system.js';
import type { CenaMotor } from '../tipos.ts';
import { liberarArvore } from './liberar.ts';
import type { Pecas } from './pecas.ts';

/** A cena que está na tela: peças, óptica, circuito e os dados com que foram montadas. */
export interface Viva {
  cena: CenaMotor;
  grupo: Group;
  pecas: Pecas;
  optica: SistemaOptico | null;
  circuito?: SistemaDeCircuito | null;
}

/** Cópia que o motor pode alterar (os parâmetros mudam durante as transições). */
export const clonarCena = (cena: CenaMotor): CenaMotor => ({
  ...cena,
  objetos: cena.objetos.map((o) => ({ ...o, params: { ...o.params } })),
});

export function descartar({ optica, circuito, grupo }: Pick<Viva, 'optica' | 'circuito' | 'grupo'>) {
  optica?.dispose();
  circuito?.dispose();
  liberarArvore(grupo);
  grupo.removeFromParent();
}
