import type { DefinicaoPeca, Disciplina, Valores } from '../tipos';

export const items: Map<string, DefinicaoPeca>;
export function registrar(subject: Disciplina): Disciplina;
export function itemOf(o: { fixture: string } | null | undefined): DefinicaoPeca | undefined;
export function defaultsOf(def: DefinicaoPeca): Valores;
export function valuesOf(o: { fixture: string; params?: Valores }): Valores;
