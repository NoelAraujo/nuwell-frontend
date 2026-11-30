import { LIMITES_COMPARACAO as L, PADRAO_IMAGEM_COMPARACAO, PADRAO_ID_ANOTACAO_COMPARACAO } from './modelo.ts';
const texto = (maxLength: number) => ({ type: 'string', maxLength });
const numero = (minimum: number, maximum: number) => ({ type: 'number', minimum, maximum });
const ponto = (min = 0, max = 1, obrigatorio = true) => ({
  type: 'object',
  ...(obrigatorio ? { required: ['x', 'y'] } : {}),
  properties: { x: numero(min, max), y: numero(min, max) },
  additionalProperties: false,
});
const camada = {
  type: 'object',
  additionalProperties: false,
  properties: {
    imagem: { ...texto(L.imagem), pattern: PADRAO_IMAGEM_COMPARACAO },
    nome: texto(L.nome),
    descricao: texto(L.descricao),
    credito: texto(L.credito),
    transformacao: {
      type: 'object',
      additionalProperties: false,
      properties: {
        encaixe: { enum: ['conter', 'cobrir'] },
        ampliacao: numero(L.ampliacaoMin, L.ampliacaoMax),
        deslocamento: ponto(-L.deslocamento, L.deslocamento, false),
      },
    },
  },
};
/** Campos omitidos são completados pelo codec. Anotações existentes devem ser completas. */
export const ESQUEMA_DADOS_COMPARACAO = {
  type: 'object',
  additionalProperties: false,
  properties: {
    inicial: camada,
    revelada: camada,
    anotacoes: {
      type: 'array',
      maxItems: L.anotacoes,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'camada', 'texto', 'ponto', 'caixa'],
        properties: {
          id: { type: 'string', pattern: PADRAO_ID_ANOTACAO_COMPARACAO },
          camada: { enum: ['inicial', 'revelada'] },
          texto: { ...texto(L.texto), pattern: '\\S' },
          ponto: ponto(),
          caixa: ponto(),
        },
      },
    },
    revelacao: {
      type: 'object',
      additionalProperties: false,
      properties: {
        direcao: { enum: ['vertical', 'horizontal'] },
        posicaoInicial: numero(0, 100),
        modo: { enum: ['manual', 'automatico'] },
        duracao: numero(L.duracaoMin, L.duracaoMax),
      },
    },
  },
};
