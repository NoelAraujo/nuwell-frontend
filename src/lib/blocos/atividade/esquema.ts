import { LIMITES_ATIVIDADE, MODALIDADES_ATIVIDADE } from './modelo.ts';

const texto = (maxLength: number) => ({ type: 'string', maxLength });

/** Regras entre campos (opções só em quiz/votação, índice só no quiz) são conferidas pelo codec. */
export const ESQUEMA_DADOS_ATIVIDADE = {
  type: 'object',
  required: ['modalidade', 'pergunta'],
  additionalProperties: false,
  properties: {
    modalidade: { enum: [...MODALIDADES_ATIVIDADE] },
    titulo: texto(LIMITES_ATIVIDADE.titulo),
    pergunta: texto(LIMITES_ATIVIDADE.pergunta),
    referencias: { type: 'array', uniqueItems: true, items: { type: 'string', pattern: '^[a-z][a-z0-9-]*$' } },
    opcoes: {
      type: 'array',
      minItems: LIMITES_ATIVIDADE.opcoes.min,
      maxItems: LIMITES_ATIVIDADE.opcoes.max,
      items: { type: 'string', minLength: 1, maxLength: LIMITES_ATIVIDADE.opcao, pattern: '\\S' },
    },
    indiceCorreto: { type: 'integer', minimum: 0, maximum: LIMITES_ATIVIDADE.opcoes.max - 1 },
    permiteTexto: { type: 'boolean' },
    permiteImagem: { type: 'boolean' },
    maxCaracteres: {
      type: 'integer',
      minimum: LIMITES_ATIVIDADE.maxCaracteres.min,
      maximum: LIMITES_ATIVIDADE.maxCaracteres.max,
    },
    gabarito: {
      type: 'array',
      maxItems: LIMITES_ATIVIDADE.gabarito.max,
      items: { type: 'string', minLength: 1, maxLength: 64, pattern: '\\S' },
    },
    durationSeconds: {
      type: 'integer',
      minimum: LIMITES_ATIVIDADE.duracao.min,
      maximum: LIMITES_ATIVIDADE.duracao.max,
    },
    maxStudents: { type: 'integer', minimum: LIMITES_ATIVIDADE.alunos.min, maximum: LIMITES_ATIVIDADE.alunos.max },
  },
} as const;
