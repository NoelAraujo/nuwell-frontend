import type { Disciplina, IdDisciplina } from './tipos';

export function carregarDisciplina(id: IdDisciplina): Promise<Disciplina>;
export function carregarDisciplinas(ids: Iterable<IdDisciplina>): Promise<Disciplina[]>;
