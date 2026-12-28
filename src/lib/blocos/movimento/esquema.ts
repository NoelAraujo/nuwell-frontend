import { CENAS_MOVIMENTO } from './modelo.ts';

export const ESQUEMA_DADOS_MOVIMENTO = {
  type: 'object',
  additionalProperties: false,
  required: ['cena'],
  properties: {
    cena: { enum: [...CENAS_MOVIMENTO] },
    titulo: { type: 'string', maxLength: 120 },
    v0: { type: 'number', minimum: 0, maximum: 100 },
    aceleracao: { type: 'number', minimum: -40, maximum: 40 },
    angulo: { type: 'number', minimum: 5, maximum: 85 },
    raio: { type: 'number', minimum: 60, maximum: 200 },
    gravidade: { type: 'number', minimum: 1, maximum: 25 },
    passos: { type: 'integer', minimum: 2, maximum: 12 },
    mostrarTrajetoria: { type: 'boolean' },
    mostrarVetores: { type: 'boolean' },
    mostrarGrade: { type: 'boolean' },
    mostrarRotulos: { type: 'boolean' },
    corCorpo: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
    corVelocidade: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
    corAceleracao: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
    fundo: { enum: ['transparente', 'claro', 'escuro'] },
    duracao: { type: 'integer', minimum: 100, maximum: 5000 },
  },
} as const;
