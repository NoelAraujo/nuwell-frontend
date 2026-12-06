import { BASES } from './geometria.ts';
import { LIMITES_FORMAS, PADRAO_COR_FORMA, PADRAO_ID_FORMA } from './modelo.ts';

const numero = { type: 'number' };
const booleano = { type: 'boolean' };
const cor = { type: 'string', pattern: PADRAO_COR_FORMA };
const rotulo = { type: 'string', maxLength: LIMITES_FORMAS.rotulo };
const id = { type: 'string', pattern: PADRAO_ID_FORMA };
const pontos = (n: number) => ({
  type: 'array',
  minItems: n,
  maxItems: n,
  items: { type: 'array', minItems: 2, maxItems: 2, items: numero },
});

const estadoForma = {
  type: 'object',
  additionalProperties: false,
  properties: {
    forma: { enum: [...Object.keys(BASES), 'livre'] },
    x: numero,
    y: numero,
    rx: numero,
    ry: numero,
    rot: numero,
    cor,
    op: numero,
    amorfo: numero,
    seed: numero,
    blur: numero,
    rotulo,
    lx: numero,
    ly: numero,
    defs: { oneOf: [{ const: null }, pontos(12)] },
    oculto: booleano,
    tam: numero,
    negrito: booleano,
    desenho: pontos(120),
  },
};
const estadoLigacao = {
  type: 'object',
  additionalProperties: false,
  properties: {
    cor,
    op: numero,
    esp: numero,
    ponta: { enum: ['fim', 'dupla', 'nenhuma'] },
    tracejado: booleano,
    curva: numero,
    rotulo,
    oculto: booleano,
  },
};
const elemento = (estado: object, ligacao: boolean) => ({
  type: 'object',
  required: ligacao ? ['id', 'de', 'para'] : ['id'],
  additionalProperties: false,
  properties: {
    id,
    ...(ligacao ? { de: id, para: id } : {}),
    nasce: { type: 'integer', minimum: 0 },
    base: estado,
    mud: { type: 'object', additionalProperties: estado },
  },
});

/** Referências entre ligações e formas e os índices de passo são conferidos pelo codec. */
export const ESQUEMA_DADOS_FORMAS = {
  type: 'object',
  additionalProperties: false,
  properties: {
    passos: { type: 'integer', minimum: 1, maximum: LIMITES_FORMAS.passos },
    formas: { type: 'array', maxItems: LIMITES_FORMAS.formas, items: elemento(estadoForma, false) },
    ligacoes: { type: 'array', maxItems: LIMITES_FORMAS.ligacoes, items: elemento(estadoLigacao, true) },
    misturar: booleano,
    fundo: { enum: ['transparente', 'claro', 'escuro'] },
    duracao: { type: 'number', minimum: LIMITES_FORMAS.duracao[0], maximum: LIMITES_FORMAS.duracao[1] },
  },
} as const;
