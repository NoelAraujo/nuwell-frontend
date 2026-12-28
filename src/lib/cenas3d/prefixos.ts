import type { IdDisciplina } from './tipos.ts';

/** O id de cada peça e cena começa com o prefixo da disciplina: basta ele para saber o que baixar. */
export const DISCIPLINA_DO_PREFIXO: Readonly<Record<string, IdDisciplina>> = {
  fis: 'fisica',
  cam: 'campos',
  qui: 'quimica',
  pro: 'processos',
  mec: 'mecanica',
  ele: 'eletrica',
  opt: 'optica',
  elx: 'eletronica',
  cpt: 'computacao',
  mat: 'matematica',
  for: 'formas',
};

export const disciplinaDe = (id: string): IdDisciplina | undefined => DISCIPLINA_DO_PREFIXO[id.split('-')[0]!];
