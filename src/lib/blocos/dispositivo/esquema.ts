import {
  AJUSTES_TELA_DISPOSITIVO,
  APARELHOS_DISPOSITIVO,
  CORES_DISPOSITIVO,
  FUNDOS_DISPOSITIVO,
  LIMITES_DISPOSITIVO as L,
  ORIENTACOES_DISPOSITIVO,
} from './modelo.ts';

const numero = (minimum: number, maximum: number) => ({ type: 'number', minimum, maximum });
const extensaoImagem =
  '(?:[pP][nN][gG]|[jJ][pP][gG]|[jJ][pP][eE][gG]|[wW][eE][bB][pP]|[gG][iI][fF]|[sS][vV][gG]|[aA][vV][iI][fF])';
const arquivoImagem = `[A-Za-z0-9][A-Za-z0-9._-]*\\.${extensaoImagem}`;
const referencia = {
  type: 'string',
  pattern: `^(?:|(?:imagens/|/api/projetos/[a-z0-9][a-z0-9-]{0,59}/imagens/)${arquivoImagem})$`,
};
const tela = {
  type: 'object',
  additionalProperties: false,
  properties: { imagem: referencia, alt: { type: 'string' }, ajuste: { enum: [...AJUSTES_TELA_DISPOSITIVO] } },
};

/** Estado transitório (mouse, animação e seleção) não pertence ao contrato persistente. */
export const ESQUEMA_DADOS_DISPOSITIVO = {
  type: 'object',
  additionalProperties: false,
  properties: {
    aparelho: { enum: [...APARELHOS_DISPOSITIVO] },
    orientacao: { enum: [...ORIENTACOES_DISPOSITIVO] },
    cor: { enum: [...CORES_DISPOSITIVO] },
    telas: {
      type: 'object',
      additionalProperties: false,
      properties: { principal: tela, secundaria: tela },
    },
    pose: {
      type: 'object',
      additionalProperties: false,
      properties: {
        rotacao: numero(L.rotacaoMin, L.rotacaoMax),
        inclinacao: numero(L.inclinacaoMin, L.inclinacaoMax),
        abertura: numero(L.aberturaMin, L.aberturaMax),
      },
    },
    tamanho: numero(L.tamanhoMin, L.tamanhoMax),
    deslocamento: { type: 'object', additionalProperties: false, properties: { x: numero(-1, 1), y: numero(-1, 1) } },
    reflexo: numero(L.reflexoMin, L.reflexoMax),
    sombra: { type: 'boolean' },
    fundo: { enum: [...FUNDOS_DISPOSITIVO] },
    poster: {
      type: 'object',
      additionalProperties: false,
      required: ['imagem', 'proporcao'],
      properties: {
        imagem: {
          ...referencia,
          pattern: `^(?:imagens/|/api/projetos/[a-z0-9][a-z0-9-]{0,59}/imagens/)${arquivoImagem}$`,
        },
        proporcao: { type: 'number', exclusiveMinimum: 0 },
      },
    },
    comportamento: {
      type: 'object',
      additionalProperties: false,
      properties: { travar: { type: 'boolean' }, inclinarComMouse: { type: 'boolean' }, flutuar: { type: 'boolean' } },
    },
    sangria: { type: 'boolean' },
    rotulosSangria: { type: 'boolean' },
  },
} as const;
